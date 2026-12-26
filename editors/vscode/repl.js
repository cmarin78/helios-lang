// repl.js — the REPL of the editor: the terminal, and what is sent to it.
//
// The developer writes a line, presses `Shift+Enter`, and the line is
// evaluated by the **interactive session of the platform** — the very
// engine `helios repl` is — in a terminal of the editor. The session
// keeps the bindings of the lines it evaluated, so the REPL is a session
// and not a pile of runs.
//
// The module holds the logic of the command, and it never requires
// `vscode`: the editor is given to it, so the tests of the extraction and
// of the advance run outside the editor.

"use strict";

/** The name of the terminal of the REPL. */
const REPL_NAME = "Helios REPL";

/**
 * The text of a line of the document.
 *
 * @param {string[]} lines The lines of the document.
 * @param {number} line The index of the line, zero-based.
 * @returns {string}
 */
function lineText(lines, line) {
  return lines[line] === undefined ? "" : lines[line];
}

/**
 * The index of the next line that holds something, after the line
 * `fromLine`.
 *
 * The cursor advances to the next line that is not empty, so a block of
 * blank lines between two blocks of code is skipped in one step. When no
 * such line is left, the cursor advances to the line that follows, or
 * stays where it is when it is the last one.
 *
 * @param {string[]} lines The lines of the document.
 * @param {number} fromLine The index of the line the cursor is on.
 * @returns {number}
 */
function nextNonEmptyLine(lines, fromLine) {
  for (let index = fromLine + 1; index < lines.length; index++) {
    if (lines[index].trim().length > 0) return index;
  }
  return Math.min(fromLine + 1, Math.max(lines.length - 1, 0));
}

/**
 * The text that the command sends to the REPL.
 *
 * The selection is sent when there is one — the developer may select a
 * block that is not a line. Without a selection, the line the cursor is
 * on is sent.
 *
 * @param {string[]} lines The lines of the document.
 * @param {{start: number, end: number}|null} selection The selection of
 *   the editor, in lines, or null when there is none.
 * @param {number} cursorLine The index of the line the cursor is on.
 * @returns {string}
 */
function textToSend(lines, selection, cursorLine) {
  if (selection && !selection.isEmpty && selection.start !== selection.end) {
    const first = selection.start < selection.end ? selection.start : selection.end;
    const last = selection.start < selection.end ? selection.end : selection.start;
    if (first === last) {
      return lineText(lines, first);
    }
    return lines.slice(first, last + 1).join("\n");
  }
  return lineText(lines, cursorLine);
}

/**
 * The terminal of the REPL, created when it does not exist yet.
 *
 * A terminal whose process has ended is not reused: the session of the
 * platform is gone, and a new one is started in a fresh terminal.
 *
 * @param {object} vscode The API of the editor.
 * @param {string} cli The path of the `helios` binary.
 * @param {string} cwd The directory the session runs in.
 * @returns {object} The terminal of the REPL.
 */
function ensureReplTerminal(vscode, cli, cwd) {
  const existing = vscode.window.terminals.find((terminal) => terminal.name === REPL_NAME);
  if (existing && existing.exitStatus === undefined) return existing;

  const terminal = vscode.window.createTerminal({ name: REPL_NAME, cwd });
  // The terminal is shown without taking the focus: the developer writes
  // the next line in the editor, and the keybinding belongs to the
  // editor.
  terminal.show(true);
  terminal.sendText(`${cli} repl`);
  return terminal;
}

/**
 * Send the selection — or the line of the cursor — to the REPL.
 *
 * @param {object} vscode The API of the editor.
 * @param {object} editor The active editor.
 * @param {string} cli The path of the `helios` binary.
 * @param {string} cwd The directory the session runs in.
 * @returns {{sent: string, advanced: boolean}}
 */
function sendToTerminal(vscode, editor, cli, cwd) {
  const document = editor.document;
  const lines = document.getText().split("\n");
  const selection = editor.selection;
  const cursorLine = selection.active.line;

  const sent = textToSend(lines, selection, cursorLine);
  const terminal = ensureReplTerminal(vscode, cli, cwd);
  // The terminal is shown without taking the focus, so the next line is
  // written in the editor and sent with the same key.
  terminal.show(true);
  terminal.sendText(sent);

  // The cursor advances only when a whole line was sent: a selection is
  // the developer's own, and the cursor must stay where it is.
  const advanced =
    !selection || selection.isEmpty || selection.start.line === selection.end.line;
  if (advanced) {
    const line = nextNonEmptyLine(lines, cursorLine);
    const position = new vscode.Position(line, 0);
    editor.selection = new vscode.Selection(position, position);
  }

  return { sent, advanced };
}

module.exports = {
  REPL_NAME,
  lineText,
  nextNonEmptyLine,
  textToSend,
  ensureReplTerminal,
  sendToTerminal,
};
