// tests/repl.test.js — the tests of the REPL of the editor.
//
// The suite runs in Node, outside the editor: the module of the REPL
// never requires `vscode`, so it can be tested without an instance of the
// editor.
//
//     node --test editors/vscode/tests/
//
// The tests assert three things:
//
//  1. the **extraction**: the text that the command sends to the session;
//  2. the **advance**: the line the cursor lands on after the command;
//  3. the **terminal**: the terminal of the session is reused, and a new
//     one is created when the session of the old one has ended.

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const repl = require("../repl");

/** The lines of a document. */
const LINES = ["fn main() {", "    let x = 1;", "", "    let y = 2;", "}"];
const EMPTY = ["let x = 1;", "", "", "let y = 2;"];

// ---------------------------------------------------------------------------
// The extraction
// ---------------------------------------------------------------------------

test("without a selection the line of the cursor is sent", () => {
  assert.equal(repl.textToSend(LINES, null, 1), "    let x = 1;");
  assert.equal(repl.textToSend(LINES, { start: 1, end: 1 }, 1), "    let x = 1;");
});

test("a selection of one line is sent as it is", () => {
  assert.equal(repl.textToSend(LINES, { start: 3, end: 3 }, 3), "    let y = 2;");
});

test("a selection of many lines is sent as the block it is", () => {
  const sent = repl.textToSend(LINES, { start: 1, end: 3 }, 1);
  assert.equal(sent, "    let x = 1;\n\n    let y = 2;");
});

test("a selection that goes backwards is sent in the order of the document", () => {
  const sent = repl.textToSend(LINES, { start: 3, end: 1 }, 3);
  assert.equal(sent, "    let x = 1;\n\n    let y = 2;");
});

test("an empty selection is not a selection", () => {
  assert.equal(repl.textToSend(LINES, { start: 2, end: 2 }, 2), "");
});

// ---------------------------------------------------------------------------
// The advance
// ---------------------------------------------------------------------------

test("the cursor advances to the next line that holds something", () => {
  assert.equal(repl.nextNonEmptyLine(LINES, 0), 1);
  assert.equal(repl.nextNonEmptyLine(LINES, 1), 3);
  assert.equal(repl.nextNonEmptyLine(EMPTY, 0), 3);
});

test("the cursor stops at the last line when nothing follows", () => {
  assert.equal(repl.nextNonEmptyLine(LINES, 4), 4);
  assert.equal(repl.nextNonEmptyLine(["let x = 1;"], 0), 0);
});

// ---------------------------------------------------------------------------
// The terminal
// ---------------------------------------------------------------------------

/**
 * A stub of the API of the editor, with the terminals it holds.
 *
 * @param {object[]} existing The terminals that already exist.
 * @returns {object}
 */
function stubEditor(existing) {
  const created = [];
  return {
    created,
    terminals: existing,
    window: {
      terminals: existing,
      createTerminal(options) {
        const terminal = {
          name: options.name,
          cwd: options.cwd,
          exitStatus: undefined,
          sent: [],
          show() {},
          sendText(text) {
            this.sent.push(text);
          },
        };
        created.push(terminal);
        existing.push(terminal);
        return terminal;
      },
    },
  };
}

test("the terminal of the session is reused", () => {
  const existing = [{ name: repl.REPL_NAME, exitStatus: undefined, sent: [], show() {}, sendText() {} }];
  const vscode = stubEditor(existing);
  const terminal = repl.ensureReplTerminal(vscode, "helios", "/tmp");
  assert.equal(terminal, existing[0]);
  assert.equal(vscode.created.length, 0);
});

test("a terminal whose session has ended is not reused", () => {
  const existing = [{ name: repl.REPL_NAME, exitStatus: { code: 0 }, sent: [], show() {}, sendText() {} }];
  const vscode = stubEditor(existing);
  const terminal = repl.ensureReplTerminal(vscode, "helios", "/tmp");
  assert.equal(vscode.created.length, 1);
  assert.notEqual(terminal, existing[0]);
  assert.deepEqual(terminal.sent, ["helios repl"]);
});

test("the session is started in a terminal that does not exist yet", () => {
  const vscode = stubEditor([]);
  const terminal = repl.ensureReplTerminal(vscode, "/usr/bin/helios", "/tmp");
  assert.equal(terminal.name, repl.REPL_NAME);
  assert.equal(terminal.cwd, "/tmp");
  assert.deepEqual(terminal.sent, ["/usr/bin/helios repl"]);
});
