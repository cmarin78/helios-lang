// notebook.js — Native VS Code Notebook Provider for Helios (.hlnb)
const vscode = require("vscode");
const path = require("path");
const { renderFrameOf } = require("./frame");
const { HeliosSession } = require("./session");

/**
 * The markers of rich content produced by Helios:
 * - SVG graphics (std::chart, std::chart3d, std::graph, std::schematic)
 * - Micro-HMI interactive widgets (std::widget::slider, dropdown, panel, etc.)
 * - Audio player figures (std::audio::to_html_player)
 */
const SVG_MARKER = "<svg";
const SVG_CLOSE = "</svg>";
const WIDGET_MARKER = '<div class="helios-widget-root';
const AUDIO_MARKER = '<div class="helios-audio-player';
const TENSOR_MARKER = '<div class="helios-tensor-viewer';

/**
 * Find the end of a balanced HTML div container starting at startIndex.
 */
function findBalancedDiv(text, startIndex) {
  let depth = 0;
  let i = startIndex;
  const len = text.length;
  while (i < len) {
    if (text.startsWith("<div", i) && (i + 4 >= len || /[\s>]/.test(text[i + 4]))) {
      depth++;
      i += 4;
    } else if (text.startsWith("</div>", i)) {
      depth--;
      i += 6;
      if (depth === 0) {
        if (text[i] === "\r" && text[i + 1] === "\n") i += 2;
        else if (text[i] === "\n") i += 1;
        return i;
      }
    } else {
      i++;
    }
  }
  return -1;
}

/**
 * Split cell output into plain text and rich visual items (SVG, widgets, audio).
 */
function splitRichOutputs(text) {
  const chunks = [];
  let cursor = 0;
  const len = text.length;

  while (cursor < len) {
    const svgIdx = text.indexOf(SVG_MARKER, cursor);
    const widgetIdx = text.indexOf(WIDGET_MARKER, cursor);
    const audioIdx = text.indexOf(AUDIO_MARKER, cursor);
    const tensorIdx = text.indexOf(TENSOR_MARKER, cursor);

    const candidates = [svgIdx, widgetIdx, audioIdx, tensorIdx].filter((idx) => idx !== -1);
    if (candidates.length === 0) {
      const remaining = text.slice(cursor);
      if (remaining) {
        chunks.push({ type: "plain", text: remaining });
      }
      break;
    }

    const nextIdx = Math.min(...candidates);
    if (nextIdx > cursor) {
      chunks.push({ type: "plain", text: text.slice(cursor, nextIdx) });
    }

    if (nextIdx === svgIdx) {
      const closeIdx = text.indexOf(SVG_CLOSE, nextIdx);
      if (closeIdx !== -1) {
        const end = closeIdx + SVG_CLOSE.length;
        chunks.push({ type: "svg", text: text.slice(nextIdx, end) });
        cursor = end;
      } else {
        chunks.push({ type: "plain", text: text.slice(nextIdx) });
        break;
      }
    } else if (nextIdx === widgetIdx || nextIdx === audioIdx || nextIdx === tensorIdx) {
      const end = findBalancedDiv(text, nextIdx);
      if (end !== -1) {
        const kind = nextIdx === widgetIdx ? "widget" : (nextIdx === audioIdx ? "audio" : "tensor");
        chunks.push({
          type: kind,
          text: text.slice(nextIdx, end),
        });
        cursor = end;
      } else {
        chunks.push({ type: "plain", text: text.slice(nextIdx) });
        break;
      }
    }
  }

  return chunks;
}

/**
 * The markup of a component that carries its own scripts, inside a
 * frame of its own.
 *
 * The editor strips the scripts of an output, and a widget that cannot
 * run its script cannot move its readout. The frame keeps them: the
 * sandbox allows the scripts of the component, and the component lives
 * in the frame alone.
 */
function framed(markup, height) {
  const srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:transparent;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;}</style></head><body>${markup}</body></html>`
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;");
  return `<iframe srcdoc="${srcdoc}" sandbox="allow-scripts" style="width:100%;max-width:680px;min-height:${height}px;height:${height}px;border:none;border-radius:8px;background:transparent;display:block;margin:12px auto;overflow:auto;"></iframe>`;
}

/**
 * The output of a plain text.
 *
 * A text that holds a **columnar frame** — the answer of a query of
 * `std::sql`, the table of a `std::dataframe` — is rendered as a table:
 * the columns with their alignment, the rows with their counter, and the
 * shading that separates them. The text itself stays as the fallback, so
 * the editor shows the table and the file keeps the exact bytes.
 *
 * @param {string} text The text the cell printed.
 * @returns {vscode.NotebookCellOutput}
 */
function outputOfText(text) {
  const items = [];
  const table = renderFrameOf(text);
  if (table) items.push(vscode.NotebookCellOutputItem.text(table, "text/html"));
  items.push(vscode.NotebookCellOutputItem.text(text, "text/plain"));
  return new vscode.NotebookCellOutput(items, { helios_text: text });
}

/**
 * Build the outputs of a cell from the text it printed.
 *
 * Rich items (SVG charts, Micro-HMI widgets, audio players) are emitted
 * with the `text/html` mime type so VS Code renders them visually and
 * interactively. We intentionally omit `text/plain` from rich items so
 * VS Code never falls back to displaying raw HTML/SVG markup strings.
 *
 * The whole original text is kept in the metadata of the output: the
 * serializer writes it back to the `.hlnb` file, so the file on disk
 * keeps the exact output of the cell — the graphics and the text — and
 * the notebook stays lossless.
 */
function buildCellOutputs(text) {
  const chunks = splitRichOutputs(text);
  const hasRich = chunks.some((c) => c.type !== "plain");

  if (!hasRich) {
    return [outputOfText(text)];
  }

  const outputs = [];

  for (const chunk of chunks) {
    if (chunk.type === "plain") {
      const plain = chunk.text.trim();
      if (plain) {
        outputs.push(outputOfText(chunk.text));
      }
    } else if (chunk.type === "svg") {
      let htmlContent;
      if (chunk.text.includes("<script")) {
        const srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;overflow:hidden;background:transparent;display:flex;justify-content:center;align-items:center;height:100%;user-select:none;}svg{width:100%;height:100%;max-width:640px;max-height:480px;}</style></head><body>${chunk.text}</body></html>`
          .replace(/&/g, "&amp;")
          .replace(/"/g, "&quot;");
        htmlContent = `<iframe srcdoc="${srcdoc}" sandbox="allow-scripts" style="width:100%;max-width:680px;height:500px;border:none;border-radius:8px;box-shadow:0 2px 8px rgba(0,0,0,0.12);background:transparent;display:block;margin:12px auto;"></iframe>`;
      } else {
        htmlContent = `<div class="helios-graphic" style="display:flex;justify-content:center;margin:12px 0;background:transparent;border-radius:8px;padding:12px;box-shadow:0 2px 8px rgba(0,0,0,0.12);overflow:auto;">${chunk.text}</div>`;
      }
      outputs.push(
        new vscode.NotebookCellOutput(
          [
            vscode.NotebookCellOutputItem.text(htmlContent, "text/html"),
            vscode.NotebookCellOutputItem.text(chunk.text, "image/svg+xml"),
          ],
          { helios_text: chunk.text }
        )
      );
    } else if (chunk.type === "widget") {
      const isPanel = chunk.text.includes("helios-widget-panel");
      const height = isPanel ? 360 : 160;
      const widgetHtml = framed(chunk.text, height);
      outputs.push(
        new vscode.NotebookCellOutput(
          [
            vscode.NotebookCellOutputItem.text(widgetHtml, "text/html"),
          ],
          { helios_text: chunk.text }
        )
      );
    } else if (chunk.type === "audio") {
      const audioHtml = framed(chunk.text, 240);
      outputs.push(
        new vscode.NotebookCellOutput(
          [
            vscode.NotebookCellOutputItem.text(audioHtml, "text/html"),
          ],
          { helios_text: chunk.text }
        )
      );
    } else if (chunk.type === "tensor") {
      // The viewer of a tensor: the badges of its statistics, the
      // heatmap of its matrix and the sliders of its slices. The
      // widget carries its own script, and the frame keeps it.
      const tensorHtml = framed(chunk.text, 320);
      outputs.push(
        new vscode.NotebookCellOutput(
          [
            vscode.NotebookCellOutputItem.text(tensorHtml, "text/html"),
          ],
          { helios_text: chunk.text }
        )
      );
    }
  }

  return outputs.length > 0
    ? outputs
    : [
        new vscode.NotebookCellOutput(
          [vscode.NotebookCellOutputItem.text(text, "text/plain")],
          { helios_text: text }
        ),
      ];
}

/**
 * Serializer that converts between Helios .hlnb JSON and VS Code NotebookData.
 */
class HeliosNotebookSerializer {
  async deserializeNotebook(content, _token) {
    let str = "";
    try {
      str = new TextDecoder().decode(content);
    } catch {
      str = "";
    }

    if (!str.trim()) {
      return new vscode.NotebookData([]);
    }

    let parsed;
    try {
      parsed = JSON.parse(str);
    } catch (err) {
      throw new Error(`Failed to parse Helios notebook: ${err.message}`);
    }

    const rawCells = Array.isArray(parsed.cells) ? parsed.cells : [];
    const cells = rawCells.map((cell, idx) => {
      const isMarkup = cell.type === "md" || cell.type === "markdown";
      const kind = isMarkup
        ? vscode.NotebookCellKind.Markup
        : vscode.NotebookCellKind.Code;
      const languageId = isMarkup ? "markdown" : "helios";
      const source = typeof cell.source === "string" ? cell.source : "";

      const cellData = new vscode.NotebookCellData(kind, source, languageId);
      cellData.metadata = { id: cell.id || `cell-${idx}` };

      if (Array.isArray(cell.outputs) && cell.outputs.length > 0) {
        cellData.outputs = cell.outputs.flatMap((out) => {
          const text = typeof out.text === "string" ? out.text : "";
          return buildCellOutputs(text);
        });
      }

      return cellData;
    });

    const notebookData = new vscode.NotebookData(cells);
    notebookData.metadata = parsed.metadata || { helios_version: "0.4.0" };
    return notebookData;
  }

  async serializeNotebook(data, _token) {
    const cells = data.cells.map((cell, idx) => {
      const isMarkup = cell.kind === vscode.NotebookCellKind.Markup;
      const type = isMarkup ? "md" : "code";
      const id = (cell.metadata && cell.metadata.id) || `cell-${idx}`;
      const source = cell.value;

      const outputs = [];
      if (cell.outputs) {
        for (const out of cell.outputs) {
          // The output keeps the whole text of the cell in its metadata:
          // the file on disk is the lossless one, graphics and text.
          const preserved =
            out.metadata && typeof out.metadata.helios_text === "string"
              ? out.metadata.helios_text
              : null;
          if (preserved !== null) {
            outputs.push({
              type: "stream",
              name: "stdout",
              text: preserved,
            });
            continue;
          }
          for (const item of out.items) {
            try {
              const text = new TextDecoder().decode(item.data);
              outputs.push({
                type: "stream",
                name: "stdout",
                text,
              });
            } catch {
              // ignore binary items
            }
          }
        }
      }

      return {
        id,
        type,
        source,
        outputs,
      };
    });

    const payload = {
      version: "1.0",
      cells,
      metadata: data.metadata || { helios_version: "0.4.0" },
    };

    return new TextEncoder().encode(JSON.stringify(payload, null, 2));
  }
}

/**
 * Controller providing cell execution via the Helios engine.
 */
class HeliosNotebookController {
  constructor() {
    this.controllerId = "helios-notebook-controller";
    this.notebookType = "helios-notebook";
    this.label = "Helios Platform Kernel";
    this.supportedLanguages = ["helios"];

    // The session of every notebook: the cells of a notebook share the
    // state of one session of the platform, and the state of a notebook
    // is the state of its own session.
    this._sessions = new Map();

    this._controller = vscode.notebooks.createNotebookController(
      this.controllerId,
      this.notebookType,
      this.label
    );

    this._controller.supportedLanguages = this.supportedLanguages;
    this._controller.supportsExecutionOrder = true;
    this._controller.executeHandler = this._execute.bind(this);
    this._controller.interruptHandler = this._interrupt.bind(this);
  }

  dispose() {
    for (const session of this._sessions.values()) {
      session.dispose();
    }
    this._sessions.clear();
    this._controller.dispose();
  }

  /**
   * The session of a notebook, created when it does not exist yet.
   *
   * @param {vscode.NotebookDocument} notebook The notebook of the cells.
   * @param {string} cli The path of the `helios` binary.
   * @param {string} cwd The directory the session runs in.
   * @returns {HeliosSession}
   */
  _sessionFor(notebook, cli, cwd) {
    const key = notebook.uri.toString();
    let session = this._sessions.get(key);
    if (!session) {
      session = new HeliosSession(cli, { cwd });
      this._sessions.set(key, session);
    }
    return session;
  }

  /**
   * End the session of a notebook that is closed.
   *
   * @param {vscode.NotebookDocument} notebook The closed notebook.
   */
  disposeSession(notebook) {
    const key = notebook.uri.toString();
    const session = this._sessions.get(key);
    if (!session) return;
    session.dispose();
    this._sessions.delete(key);
  }

  /**
   * Stop the cell that runs, when the developer interrupts the notebook.
   *
   * @param {vscode.NotebookDocument} notebook The notebook of the cell.
   */
  _interrupt(notebook) {
    const session = this._sessions.get(notebook.uri.toString());
    if (session) session.cancel();
  }

  async _execute(cells, notebook, _controller) {
    for (const cell of cells) {
      await this._executeCell(cell, notebook);
    }
  }

  async _executeCell(cell, notebook) {
    const execution = this._controller.createNotebookCellExecution(cell);
    execution.executionOrder = ++HeliosNotebookController.executionOrder;

    const cli = vscode.workspace
      .getConfiguration("helios")
      .get("cliPath", "helios");

    const notebookPath = notebook.uri.fsPath;
    const folder = vscode.workspace.getWorkspaceFolder(notebook.uri);
    const cwd = folder ? folder.uri.fsPath : path.dirname(notebookPath);

    const session = this._sessionFor(notebook, cli, cwd);

    // The clock of the cell: the editor shows the duration of the
    // execution in the status bar of the cell, and the measurement below
    // is the exact one, to the microsecond.
    const startedAt = Date.now();
    const startedTick = process.hrtime.bigint();
    execution.start(startedAt);
    execution.clearOutput();

    let cancelled = false;
    const cancellation = execution.token.onCancellationRequested(() => {
      cancelled = true;
      // The process of the session is killed: no orphan is left behind.
      session.cancel();
    });

    let answer;
    try {
      answer = await session.run(cell.document.getText());
    } finally {
      cancellation.dispose();
    }

    const endedAt = Date.now();
    const micros = Number(process.hrtime.bigint() - startedTick) / 1000;
    const timing = {
      startedAt,
      endedAt,
      durationMs: micros / 1000,
      durationMicros: Math.round(micros),
    };

    if (cancelled || answer.cancelled) {
      await execution.replaceOutput([
        new vscode.NotebookCellOutput([
          vscode.NotebookCellOutputItem.text(
            "The cell was cancelled.",
            "text/plain"
          ),
        ]),
      ]);
      execution.end(false, endedAt);
      return;
    }

    const outputs = [];
    if (answer.output && answer.output.trim()) {
      outputs.push(...buildCellOutputs(answer.output));
    }
    if (answer.failure && answer.failure.trim()) {
      outputs.push(
        new vscode.NotebookCellOutput([
          vscode.NotebookCellOutputItem.error(new Error(answer.failure)),
        ])
      );
    }
    if (outputs.length) {
      // The exact measurement travels with the outputs: the editor shows
      // the rounded duration in the status bar of the cell, and the
      // microsecond is there for whoever reads the cell.
      for (const output of outputs) {
        output.metadata = { ...(output.metadata || {}), helios_timing: timing };
      }
      await execution.replaceOutput(outputs);
    }
    execution.end(!answer.failure, endedAt);

    // The notebook is saved, so the file on disk keeps the outputs of the
    // cell — the graphics, the tables and the text, byte for byte.
    try {
      await notebook.save();
    } catch (error) {
      // The notebook could not be saved: the outputs are in the editor,
      // and the user saves the document when it is ready.
    }
  }
}

HeliosNotebookController.executionOrder = 0;

module.exports = {
  HeliosNotebookSerializer,
  HeliosNotebookController,
  buildCellOutputs,
};
