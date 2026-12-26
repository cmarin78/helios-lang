// extension.js — Helios Platform VS Code Extension
//
// Capabilities:
// - Language Server Protocol (LSP) client for diagnostics, go-to-def, completion
// - TextMate syntax highlighting for keywords, standard library, and physical dimensions
// - Native Notebook support (.hlnb) via VS Code NotebookSerializer & Controller
// - Interactive Run button in editor title bar
// - Contextual menus (editor & file explorer) for run, check, plan, fmt, and build
// - Rich hover provider for standard library docs, effect laws, and physical units
// - Contextual completion: the modules and the rules of the standard library,
//   the SI dimensional units and the scaffolding snippets
// - Debug Adapter Protocol client: the `helios` debugger runs `helios dap`
// - AI context: the canonical context of the platform goes to the
//   clipboard, and the rules of Cursor or the instructions of Copilot are
//   written in the root of the workspace
// - Code review: the findings of `helios lint` in the Problems panel,
//   the quick fixes of the findings, and the audit of the workspace

const vscode = require("vscode");
const { LanguageClient, TransportKind } = require("vscode-languageclient/node");
const { spawn } = require("child_process");
const path = require("path");
const { HeliosHoverProvider } = require("./hover");
const { HeliosCompletionProvider } = require("./completion");
const { HeliosNotebookSerializer, HeliosNotebookController } = require("./notebook");
const repl = require("./repl");
const aiContext = require("./ai_context");
const ai = require("./ai_assistant");
const review = require("./review");

/** The language client, while it runs. */
let client = null;
let notebookController = null;

/** The findings of the review, in the Problems panel. */
let reviewDiagnostics = null;

/** The controller of the assistant: the switch, the status bar, the server. */
let aiController = null;

/** The panel of the chat of the assistant. */
let aiChat = null;

/**
 * The quick fixes of the findings of the linter.
 *
 * The provider asks the linter for the findings of the document, and
 * turns the actionable ones into the quick fixes of the editor.
 */
class HeliosCodeActionProvider {
  /**
   * A provider of quick fixes.
   *
   * @param {string} cli The path of the command line of the platform.
   */
  constructor(cli) {
    this.cli = cli;
  }

  /**
   * The quick fixes of the range the cursor is on.
   *
   * @param {vscode.TextDocument} document The document of the editor.
   * @param {vscode.Range} range The range the cursor is on.
   * @returns {Promise<vscode.CodeAction[]>} The quick fixes.
   */
  async provideCodeActions(document, range) {
    const file = document.uri.fsPath;
    const findings = await review.findingsOf(this.cli, file);
    const text = document.getText();
    const actions = [];
    for (const finding of findings) {
      const place = review.rangeOf(finding);
      const overlaps =
        place.start.line <= range.end.line && range.start.line <= place.end.line;
      if (!overlaps) continue;
      for (const fix of review.quickFixes(finding, text, { cli: this.cli, file })) {
        actions.push(toCodeAction(fix, document.uri));
      }
    }
    return actions;
  }
}

/**
 * Turn a quick fix of the review into the action of the editor.
 *
 * @param {object} fix The quick fix of the review.
 * @param {vscode.Uri} uri The document the fix belongs to.
 * @returns {vscode.CodeAction} The action of the editor.
 */
function toCodeAction(fix, uri) {
  const action = new vscode.CodeAction(fix.title, vscode.CodeActionKind.QuickFix);
  if (fix.edit) {
    const edit = new vscode.WorkspaceEdit();
    edit.replace(
      uri,
      new vscode.Range(
        fix.edit.range.start.line,
        fix.edit.range.start.character,
        fix.edit.range.end.line,
        fix.edit.range.end.character
      ),
      fix.edit.newText
    );
    action.edit = edit;
  }
  if (fix.command) {
    action.command = fix.command;
  }
  return action;
}

/**
 * Activate the extension: starts LSP, registers notebook provider, hover, and commands.
 *
 * @param {vscode.ExtensionContext} context
 */
async function activate(context) {
  let channel;
  try {
    channel = vscode.window.createOutputChannel("Helios", { log: true });
  } catch (_) {
    channel = vscode.window.createOutputChannel("Helios");
  }
  if (channel) {
    if (typeof channel.error !== "function") channel.error = (msg) => channel.appendLine(`[ERROR] ${msg}`);
    if (typeof channel.warn !== "function") channel.warn = (msg) => channel.appendLine(`[WARN] ${msg}`);
    if (typeof channel.info !== "function") channel.info = (msg) => channel.appendLine(`[INFO] ${msg}`);
    if (typeof channel.debug !== "function") channel.debug = (msg) => channel.appendLine(`[DEBUG] ${msg}`);
    if (typeof channel.trace !== "function") channel.trace = (msg) => channel.appendLine(`[TRACE] ${msg}`);
    if (typeof channel.onDidChangeLogLevel !== "function") {
      channel.onDidChangeLogLevel = () => ({ dispose: () => {} });
    }
    if (channel.logLevel === undefined) {
      channel.logLevel = 3;
    }
    context.subscriptions.push(channel);
  }

  // 1. Hover Provider (tooltips / notas emergentes)
  context.subscriptions.push(
    vscode.languages.registerHoverProvider("helios", new HeliosHoverProvider())
  );

  // 2. Completion Provider: the modules of the standard library, the
  //    rules of a module, the SI units and the scaffolding snippets.
  //    The provider is registered for the language `helios`, so it serves
  //    the cells of the notebooks too — their language is `helios`.
  context.subscriptions.push(
    vscode.languages.registerCompletionItemProvider(
      "helios",
      new HeliosCompletionProvider(),
      ":",
      "<"
    )
  );

  // 3. Native Notebook Support (.hlnb)
  context.subscriptions.push(
    vscode.workspace.registerNotebookSerializer(
      "helios-notebook",
      new HeliosNotebookSerializer()
    )
  );
  notebookController = new HeliosNotebookController();
  context.subscriptions.push(notebookController);

  // 4. Command registrations
  context.subscriptions.push(
    vscode.commands.registerCommand("helios.run", (uri) => runCli("run", channel, uri)),
    vscode.commands.registerCommand("helios.runTerminal", (uri) => runInTerminal(uri)),
    vscode.commands.registerCommand("helios.check", (uri) => runCli("check", channel, uri)),
    vscode.commands.registerCommand("helios.test", (uri) => runCli("test", channel, uri)),
    vscode.commands.registerCommand("helios.plan", (uri) => runCli("plan", channel, uri)),
    vscode.commands.registerCommand("helios.fmt", (uri) => {
      const file = resolveTargetFile(uri);
      if (file && vscode.window.visibleTextEditors.some((e) => e.document.uri.fsPath === file)) {
        return formatDocument(file);
      }
      return runCli("fmt", channel, uri);
    }),
    vscode.commands.registerCommand("helios.build", (uri) => runCli("build", channel, uri)),
    vscode.commands.registerCommand("helios.notebook.runAll", (uri) => runNotebookAll(channel, uri)),
    vscode.commands.registerCommand("helios.sendToTerminal", () => sendToRepl()),
    // The context of the assistants: the compressed context goes to the
    // clipboard, and the instructions are written in the root of the
    // workspace.
    vscode.commands.registerCommand("helios.copyAiPrompt", () => copyAiPrompt()),
    vscode.commands.registerCommand("helios.generateAiRules", () => generateAiRules()),
    // The code review: the findings of the linter in the Problems panel,
    // and the audit of the workspace.
    vscode.commands.registerCommand("helios.reviewFile", () => reviewActiveFile()),
    vscode.commands.registerCommand("helios.auditWorkspace", () => auditWorkspace()),
    vscode.commands.registerCommand("helios.fmtDocument", (file) => formatDocument(file)),
    // The assistant of the platform: the switch, the local model, and
    // the two actions of the diagnostics.
    vscode.commands.registerCommand("helios.ai.toggle", async () => {
      await aiController.toggle();
    }),
    vscode.commands.registerCommand("helios.ai.startServer", () => startModelServer(channel)),
    vscode.commands.registerCommand("helios.ai.stopServer", () => stopModelServer(channel)),
    vscode.commands.registerCommand("helios.ai.explain", (payload) => explainDiagnostic(payload, channel)),
    vscode.commands.registerCommand("helios.ai.apply", (payload) => applySuggestion(payload, channel))
  );

  // The switch of the assistant follows the configuration: the reader
  // may turn it on in the settings of the editor.
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("helios.ai.enabled") || event.affectsConfiguration("helios.ai.language")) {
        aiController.refresh();
        if (aiChat) aiChat.refresh();
      }
    })
  );

  // The panel of the chat follows the selection of the editor: the two
  // gestures work on the code the reader selected.
  context.subscriptions.push(
    vscode.window.onDidChangeTextEditorSelection(() => {
      if (aiChat) aiChat.setSelection(currentSelection());
    })
  );

  // 5. The assistant of the platform: the switch in the status bar, the
  //    ghost text of the inline completion, the actions of the
  //    diagnostics, and the panel of the chat.
  //
  //    The assistant is **off by default**: it makes no request and
  //    spends no token until the reader turns it on.
  aiController = new ai.HeliosAiController({
    config: () => vscode.workspace.getConfiguration(),
    status: aiStatusBar(vscode, context),
    vscode,
    extensionPath: context.extensionPath,
    onToggle: () => {
      if (aiChat) aiChat.refresh();
    },
  });
  aiController.refresh();
  aiChat = new ai.HeliosChatViewProvider({
    settings: aiSettings,
    transport: { post: ai.postJson },
    onToggle: () => aiController.toggle(),
    onApplyCode: (code, mode) => applyCodeToEditor(code, mode),
    onShowDiff: (orig, mod) => showCodeDiff(orig, mod, "helios-diff:proposed-fix"),
    onSetLanguage: async (lang) => {
      const cfg = vscode.workspace.getConfiguration("helios");
      await cfg.update("ai.language", lang, vscode.ConfigurationTarget.Global);
      if (aiChat) aiChat.refresh();
    },
  });
  context.subscriptions.push(
    aiController.status,
    vscode.window.registerWebviewViewProvider("helios.chat", aiChat),
    vscode.languages.registerInlineCompletionItemProvider(
      [{ language: "helios" }, { language: "helios-notebook" }],
      new ai.HeliosInlineCompletionProvider({
        settings: aiSettings,
        transport: { post: ai.postJson },
        vscode,
      })
    )
  );

  // 6. The code review: the quick fixes of the findings of the linter,
  //    enriched by the actions of the assistant.
  const cli = vscode.workspace.getConfiguration("helios").get("cliPath", "helios");
  context.subscriptions.push(
    vscode.languages.registerCodeActionsProvider(
      "helios",
      new ai.HeliosAICodeActionProvider({
        settings: aiSettings,
        vscode,
        base: new HeliosCodeActionProvider(cli),
      }),
      { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }
    )
  );
  reviewDiagnostics = vscode.languages.createDiagnosticCollection("helios-review");
  context.subscriptions.push(reviewDiagnostics);

  // Native Document Formatting Provider (`Shift+Alt+F` / format-on-save)
  context.subscriptions.push(
    vscode.languages.registerDocumentFormattingEditProvider("helios", {
      async provideDocumentFormattingEdits(document) {
        if (document.isDirty) {
          await document.save();
        }
        const result = await review.runCommand(review.formatCommand(cli, document.uri.fsPath));
        if (result.code !== 0 || !result.stdout) {
          return [];
        }
        const last = document.lineAt(document.lineCount - 1);
        return [
          vscode.TextEdit.replace(
            new vscode.Range(new vscode.Position(0, 0), last.range.end),
            result.stdout
          ),
        ];
      },
    })
  );

  // The review follows the saves: the findings of the file that is
  // saved are shown in the Problems panel.
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument((document) => {
      const onSave = vscode.workspace
        .getConfiguration("helios")
        .get("reviewOnSave", true);
      if (!onSave || document.languageId !== "helios") return;
      reviewDocument(document, cli);
    })
  );

  // The session of a notebook ends with the notebook.
  context.subscriptions.push(
    vscode.workspace.onDidCloseNotebookDocument((notebook) => {
      if (notebookController) notebookController.disposeSession(notebook);
    })
  );

  // 6. Debug Adapter: the `helios` debugger runs `helios dap` over stdio
  context.subscriptions.push(
    vscode.debug.registerDebugAdapterDescriptorFactory("helios", {
      createDebugAdapterDescriptor: function () {
        const cli = vscode.workspace.getConfiguration("helios").get("cliPath", "helios");
        return new vscode.DebugAdapterExecutable(cli, ["dap"]);
      },
    })
  );
  context.subscriptions.push(
    vscode.debug.registerDebugConfigurationProvider("helios", {
      resolveDebugConfiguration: function (folder, configuration) {
        // The adapter needs the path of the program: a relative path is
        // resolved against the folder of the workspace.
        if (configuration && configuration.program && !path.isAbsolute(configuration.program)) {
          const root = folder ? folder.uri.fsPath : process.cwd();
          configuration.program = path.resolve(root, configuration.program);
        }
        return configuration;
      },
    })
  );

  // 7. Start Language Server (best effort, graceful fallback)
  const serverPath = vscode.workspace
    .getConfiguration("helios")
    .get("lspPath", "helios-lsp");
  const serverOptions = {
    run: { command: serverPath, transport: TransportKind.stdio },
    debug: { command: serverPath, transport: TransportKind.stdio },
  };

  try {
    client = new LanguageClient(
      "helios",
      "Helios Language Server",
      serverOptions,
      {
        documentSelector: [
          { scheme: "file", language: "helios" },
        ],
        outputChannel: channel,
      }
    );
    await client.start();
  } catch (err) {
    channel.appendLine(`Notice: Helios LSP could not be started: ${err.message}`);
  }
}

/**
 * Stop the extension.
 */
function deactivate() {
  if (notebookController) {
    notebookController.dispose();
  }
  return client ? client.stop() : undefined;
}

/**
 * The **status bar** of the assistant: the switch is one click away.
 *
 * @param {vscode} api The API of the editor.
 * @param {vscode.ExtensionContext} context The context of the extension.
 * @returns {vscode.StatusBarItem} The item of the status bar.
 */
function aiStatusBar(api, context) {
  const status = api.window.createStatusBarItem(api.StatusBarAlignment.Right, 100);
  status.command = "helios.ai.toggle";
  status.tooltip = "Helios-LLM: the assistant of the platform";
  context.subscriptions.push(status);
  return status;
}

/**
 * The code the reader selected, in the editor of Helios.
 *
 * @returns {string} The selection, empty when there is none.
 */
function currentSelection() {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !editor.document || editor.document.languageId !== "helios") {
    return "";
  }
  return editor.document.getText(editor.selection);
}

/**
 * The settings of the assistant, read from the configuration of the editor.
 *
 * @returns {object} The settings.
 */
function aiSettings() {
  return ai.readSettings(vscode.workspace.getConfiguration());
}

/**
 * Ask the local model, and answer with its text.
 *
 * A model that is off, or that does not answer, answers with the empty
 * text: the reader is told, and the program continues.
 *
 * @param {string} prompt The prompt of the question.
 * @param {string} history The answers that came before.
 * @returns {Promise<string>} The answer of the model.
 */
async function askModel(prompt, history) {
  const settings = aiSettings();
  if (!settings.enabled) {
    vscode.window.showWarningMessage(
      "Helios: the assistant is off — turn it on in the status bar."
    );
    return "";
  }
  try {
    const answer = await ai.postJson(ai.chatRequest(settings, prompt, history));
    return ai.answerText(answer);
  } catch (error) {
    vscode.window.showWarningMessage(`Helios: the model did not answer: ${error.message}`);
    return "";
  }
}

/**
 * Explain a diagnostic with the local model.
 *
 * The explanation goes to the channel of the platform and to the panel
 * of the chat.
 *
 * @param {object} payload The payload of the action.
 * @param {vscode.OutputChannel} channel The channel of the platform.
 * @returns {Promise<void>} The promise of the explanation.
 */
async function explainDiagnostic(payload, channel) {
  if (!payload) return;
  const answer = await askModel(payload.prompt);
  if (!answer) return;
  channel.appendLine(`\n--- the explanation of ${payload.code} ---`);
  channel.appendLine(answer);
  channel.show(true);
  if (aiChat) aiChat.post({ type: "answer", text: answer });
}

/**
 * Apply the suggestion of the model to the document of the editor.
 *
 * The model answers the whole program, and the document takes those
 * bytes.
 *
 * @param {object} payload The payload of the action.
 * @param {vscode.OutputChannel} channel The channel of the platform.
 * @returns {Promise<void>} The promise of the edit.
 */
async function applySuggestion(payload, channel) {
  if (!payload) return;
  const editor = vscode.window.activeTextEditor;
  if (!editor || !editor.document) {
    vscode.window.showWarningMessage("Helios: open the program to fix first.");
    return;
  }
  const document = editor.document;
  const diagnostic = { code: payload.code, message: payload.message };
  const answer = await askModel(ai.fixPrompt(diagnostic, document.getText()));
  const code = ai.extractCode(answer);
  if (!code) return;
  // The **preview** of the repair: the diff of the document and of the
  // repair. The reader accepts it or rejects it — the program is never
  // changed without the reader.
  const preview = ai.repairDiff(document.getText(), `${code}\n`);
  if (aiChat) {
    aiChat.proposeDiff(preview.original, preview.modified, "🔍 La reparación propuesta", "file");
  }
  await showCodeDiff(preview.original, preview.modified, "helios-diff:proposed-fix");
  channel.appendLine(`\n--- the suggestion of ${payload.code} is ready: review the diff ---`);
}

/**
 * Apply code from the chat to the active editor.
 *
 * @param {string} code The code to apply.
 * @param {string} mode 'replace' | 'insert'
 * @returns {Promise<void>}
 */
async function applyCodeToEditor(code, mode) {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !editor.document) {
    vscode.window.showWarningMessage("Helios: open an active editor first.");
    return;
  }
  const cleanCode = ai.extractCode(code) || code;
  if (mode === "file") {
    // The repair of a diagnostic: the whole program is the answer of the
    // model, and the program is replaced by it.
    const last = editor.document.lineAt(editor.document.lineCount - 1);
    await editor.edit((builder) => {
      builder.replace(
        new vscode.Range(new vscode.Position(0, 0), last.range.end),
        `${cleanCode}\n`
      );
    });
    vscode.window.showInformationMessage("Helios: the program was repaired.");
  } else if (mode === "replace" && !editor.selection.isEmpty) {
    await editor.edit((builder) => {
      builder.replace(editor.selection, cleanCode);
    });
    vscode.window.showInformationMessage("Helios: selection replaced with suggested code.");
  } else {
    await editor.edit((builder) => {
      builder.insert(editor.selection.active, cleanCode);
    });
    vscode.window.showInformationMessage("Helios: code inserted at cursor.");
  }
}

/**
 * Show a side-by-side diff comparing the original selection with the suggested code.
 *
 * @param {string} originalCode The original code.
 * @param {string} suggestedCode The suggested code.
 * @returns {Promise<void>}
 */
async function showCodeDiff(originalCode, suggestedCode, title) {
  const cleanSuggested = ai.extractCode(suggestedCode) || suggestedCode;
  const docOriginal = await vscode.workspace.openTextDocument({
    content: originalCode || "",
    language: "helios",
  });
  const docModified = await vscode.workspace.openTextDocument({
    content: cleanSuggested || "",
    language: "helios",
  });
  await vscode.commands.executeCommand(
    "vscode.diff",
    docOriginal.uri,
    docModified.uri,
    title || "Original Selection ↔ Helios-LLM Suggestion"
  );
}

/**
 * Start the local server of the model.
 *
 * @param {vscode.OutputChannel} channel The channel of the platform.
 * @returns {Promise<void>} The promise of the start.
 */
async function startModelServer(channel) {
  const process = await aiController.startServer();
  channel.appendLine(
    process
      ? "helios: the local model server is starting."
      : "helios: the local model server is already running."
  );
}

/**
 * Stop the local server of the model.
 *
 * @param {vscode.OutputChannel} channel The channel of the platform.
 * @returns {void}
 */
function stopModelServer(channel) {
  const stopped = aiController.stopServer();
  channel.appendLine(
    stopped
      ? "helios: the local model server is stopped."
      : "helios: no local model server was running."
  );
}

/**
 * Resolve target file path from URI or active text editor.
 */
function resolveTargetFile(uri) {
  if (uri && uri.fsPath) {
    return uri.fsPath;
  }
  const editor = vscode.window.activeTextEditor;
  if (editor && editor.document) {
    return editor.document.uri.fsPath;
  }
  return null;
}

/**
 * Run a Helios CLI command on the target file and stream output to the channel.
 */
async function runCli(command, channel, uri) {
  const file = resolveTargetFile(uri);
  if (!file) {
    vscode.window.showWarningMessage("Helios: open a program or select a file first.");
    return;
  }

  // Save document if modified
  const editor = vscode.window.activeTextEditor;
  if (editor && editor.document.uri.fsPath === file && editor.document.isDirty) {
    await editor.document.save();
  }

  const cli = vscode.workspace.getConfiguration("helios").get("cliPath", "helios");
  const folder = vscode.workspace.workspaceFolders?.[0];
  const cwd = folder ? folder.uri.fsPath : path.dirname(file);

  channel.show(true);
  channel.appendLine(`\n--------------------------------------------------`);
  channel.appendLine(`$ ${cli} ${command} ${file}`);
  channel.appendLine(`--------------------------------------------------`);

  const child = spawn(cli, [command, file], { cwd });
  child.stdout.on("data", (data) => channel.append(data.toString()));
  child.stderr.on("data", (data) => channel.append(data.toString()));
  child.on("error", (error) => {
    channel.appendLine(`helios error: ${error.message}`);
  });
  child.on("close", (code) => {
    channel.appendLine(`\n[Process completed with exit code ${code}]`);
  });
}

/**
 * Run program in an integrated VS Code terminal for interactive testing.
 */
async function runInTerminal(uri) {
  const file = resolveTargetFile(uri);
  if (!file) {
    vscode.window.showWarningMessage("Helios: open a program first.");
    return;
  }

  const editor = vscode.window.activeTextEditor;
  if (editor && editor.document.uri.fsPath === file && editor.document.isDirty) {
    await editor.document.save();
  }

  const cli = vscode.workspace.getConfiguration("helios").get("cliPath", "helios");
  const terminal =
    vscode.window.terminals.find((t) => t.name === "Helios") ||
    vscode.window.createTerminal("Helios");

  terminal.show();
  terminal.sendText(`${cli} run "${file}"`);
}

/**
 * Run all cells in the active Helios notebook.
 */
async function runNotebookAll(channel, uri) {
  const file = resolveTargetFile(uri);
  if (!file || !file.endsWith(".hlnb")) {
    vscode.window.showWarningMessage("Helios: select a .hlnb notebook file.");
    return;
  }

  const cli = vscode.workspace.getConfiguration("helios").get("cliPath", "helios");
  const folder = vscode.workspace.workspaceFolders?.[0];
  const cwd = folder ? folder.uri.fsPath : path.dirname(file);

  channel.show(true);
  channel.appendLine(`$ ${cli} notebook run ${file}`);
  const child = spawn(cli, ["notebook", "run", file], { cwd });
  child.stdout.on("data", (data) => channel.append(data.toString()));
  child.stderr.on("data", (data) => channel.append(data.toString()));
  child.on("close", (code) => {
    channel.appendLine(`[Notebook run finished: exit ${code}]`);
    vscode.window.showInformationMessage(`Helios: Notebook executed successfully.`);
  });
}

/**
 * Send the selection — or the line of the cursor — to the REPL.
 *
 * The REPL is the interactive session of the platform, in a terminal of
 * the editor named `Helios REPL`. The session is created when it does not
 * exist yet, and it is reused afterwards: the bindings of the lines the
 * developer sent are the bindings of the next line.
 */
function sendToRepl() {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.languageId !== "helios") {
    vscode.window.showWarningMessage("Helios: open a Helios file first.");
    return;
  }

  const cli = vscode.workspace.getConfiguration("helios").get("cliPath", "helios");
  const folder = vscode.workspace.workspaceFolders?.[0];
  const cwd = folder ? folder.uri.fsPath : path.dirname(editor.document.uri.fsPath);

  repl.sendToTerminal(vscode, editor, cli, cwd);
}

/**
 * Copy the compressed context of the platform to the clipboard.
 *
 * The context is the canonical knowledge an assistant needs to write
 * valid Helios: the syntax, the dimensional algebra, the effect law and
 * the index of the standard library.
 */
function copyAiPrompt() {
  const cli = vscode.workspace.getConfiguration("helios").get("cliPath", "helios");
  return aiContext.copyPrompt(vscode, { cli });
}

/**
 * Write the instructions of an assistant in the root of the workspace.
 *
 * The developer chooses the kind: the rules of Cursor, the instructions
 * of GitHub Copilot, or the reference of the developer.
 */
function generateAiRules() {
  const cli = vscode.workspace.getConfiguration("helios").get("cliPath", "helios");
  return aiContext.generateRules(vscode, { cli });
}

/**
 * Review the file that is open, and show the findings in the Problems
 * panel.
 *
 * The linter is the authority: the editor shows what `helios lint` says
 * about the file, and nothing more.
 */
async function reviewActiveFile() {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.languageId !== "helios") {
    vscode.window.showWarningMessage("Helios: open a Helios file first.");
    return;
  }
  const cli = vscode.workspace.getConfiguration("helios").get("cliPath", "helios");
  const findings = await reviewDocument(editor.document, cli);
  vscode.window.showInformationMessage(
    `Helios: the review found ${findings.length} finding(s).`
  );
}

/**
 * Review a document, and show its findings in the Problems panel.
 *
 * @param {vscode.TextDocument} document The document to review.
 * @param {string} cli The path of the command line of the platform.
 * @returns {Promise<object[]>} The findings of the linter.
 */
async function reviewDocument(document, cli) {
  const findings = await review.findingsOf(cli, document.uri.fsPath);
  if (reviewDiagnostics) {
    reviewDiagnostics.set(
      document.uri,
      findings.map((finding) => review.toDiagnostic(finding))
    );
  }
  return findings;
}

/**
 * Audit the quality of the workspace, and write the report in its root.
 */
function auditWorkspace() {
  const cli = vscode.workspace.getConfiguration("helios").get("cliPath", "helios");
  return review.auditWorkspace(vscode, { cli });
}

/**
 * Format a document with the formatter of the platform.
 *
 * The formatter prints the program in the canonical style, and the
 * document takes those bytes.
 */
async function formatDocument(file) {
  const cli = vscode.workspace.getConfiguration("helios").get("cliPath", "helios");
  const result = await review.runCommand(review.formatCommand(cli, file));
  if (result.code !== 0) {
    vscode.window.showWarningMessage("Helios: the document could not be formatted.");
    return;
  }
  const editor = vscode.window.visibleTextEditors.find(
    (candidate) => candidate.document.uri.fsPath === file
  );
  if (!editor) {
    return;
  }
  const document = editor.document;
  const last = document.lineAt(document.lineCount - 1);
  const edit = new vscode.WorkspaceEdit();
  edit.replace(
    document.uri,
    new vscode.Range(new vscode.Position(0, 0), last.range.end),
    result.stdout
  );
  await vscode.workspace.applyEdit(edit);
}

module.exports = { activate, deactivate };