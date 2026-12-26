// tests/ai_context.test.js — the tests of the context of the assistants.
//
// The suite runs in Node, outside the editor: the module of the context
// never requires `vscode`, so it can be tested without an instance of
// the editor.
//
//     node --test editors/vscode/tests/
//
// The tests assert four things:
//
//  1. the **kinds**: the file every kind writes, and the format it asks
//     the platform for;
//  2. the **copy**: the compressed context reaches the clipboard, and a
//     failure of the platform is reported instead of copied;
//  3. the **generation**: the file is written in the root of the
//     workspace, and an existing file is not overwritten without the
//     agreement of the developer;
//  4. the **picker**: the developer chooses the kind of the instructions.

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const aiContext = require("../ai_context");

// ---------------------------------------------------------------------------
// The kinds
// ---------------------------------------------------------------------------

test("every kind names a file and a format", () => {
  assert.deepEqual(Object.keys(aiContext.KINDS).sort(), ["copilot", "cursor", "markdown"]);
  assert.equal(aiContext.KINDS.cursor.file, ".cursorrules");
  assert.equal(aiContext.KINDS.cursor.format, "cursor");
  assert.equal(
    aiContext.KINDS.copilot.file,
    path.join(".github", "copilot-instructions.md")
  );
  assert.equal(aiContext.KINDS.copilot.format, "copilot");
  assert.equal(aiContext.KINDS.markdown.file, "HELIOS_AI_CONTEXT.md");
  assert.equal(aiContext.KINDS.markdown.format, "markdown");
});

test("the prompt is printed by the platform, without a format", () => {
  const command = aiContext.promptCommand("helios");
  assert.equal(command.command, "helios");
  assert.deepEqual(command.args, ["ai-context"]);
});

test("the instructions are written into the file the kind names", () => {
  const command = aiContext.rulesCommand("helios", "copilot", "/tmp/x/rules.md");
  assert.deepEqual(command.args, [
    "ai-context",
    "--format=copilot",
    "--out",
    "/tmp/x/rules.md",
  ]);
});

// ---------------------------------------------------------------------------
// The copy
// ---------------------------------------------------------------------------

/**
 * A stub of the API of the editor.
 *
 * @param {object} options What the editor answers.
 * @returns {{api: object, clipboard: string[], messages: string[]}}
 */
function stubEditor(options = {}) {
  const clipboard = [];
  const messages = [];
  const api = {
    env: {
      clipboard: {
        writeText: async (text) => {
          clipboard.push(text);
        },
      },
    },
    window: {
      showInformationMessage: (message) => {
        messages.push(message);
      },
      showWarningMessage: (message) => {
        messages.push(message);
      },
      showQuickPick: async () => options.chosen,
      showTextDocument: async (document) => document,
    },
    workspace: {
      workspaceFolders: options.folders
        ? options.folders.map((fsPath) => ({ uri: { fsPath } }))
        : undefined,
      openTextDocument: async (target) => ({ target }),
    },
  };
  return { api, clipboard, messages };
}

test("the compressed context reaches the clipboard", async () => {
  const { api, clipboard, messages } = stubEditor();
  const copied = await aiContext.copyPrompt(api, {
    cli: "helios",
    run: async () => ({ code: 0, stdout: "the pack", stderr: "" }),
  });
  assert.equal(copied, "the pack");
  assert.deepEqual(clipboard, ["the pack"]);
  assert.match(messages[0], /copied/);
});

test("a failure of the platform is reported, and nothing is copied", async () => {
  const { api, clipboard, messages } = stubEditor();
  const copied = await aiContext.copyPrompt(api, {
    cli: "helios",
    run: async () => ({ code: 127, stdout: "", stderr: "not found" }),
  });
  assert.equal(copied, null);
  assert.deepEqual(clipboard, []);
  assert.match(messages[0], /could not be read/);
});

// ---------------------------------------------------------------------------
// The generation
// ---------------------------------------------------------------------------

test("the instructions are written in the root of the workspace", async () => {
  const { api, messages } = stubEditor({ folders: ["/work"] });
  const written = [];
  const target = await aiContext.generateRules(api, {
    cli: "helios",
    kind: "cursor",
    run: async (command) => {
      written.push(command);
      return { code: 0, stdout: "", stderr: "" };
    },
    fs: { existsSync: () => false },
  });
  assert.equal(target, path.join("/work", ".cursorrules"));
  assert.deepEqual(written[0].args, [
    "ai-context",
    "--format=cursor",
    "--out",
    path.join("/work", ".cursorrules"),
  ]);
  assert.match(messages[0], /\.cursorrules/);
});

test("an existing file is not overwritten without the agreement", async () => {
  const { api } = stubEditor({ folders: ["/work"], chosen: "Overwrite" });
  let ran = false;
  await aiContext.generateRules(api, {
    cli: "helios",
    kind: "copilot",
    run: async () => {
      ran = true;
      return { code: 0, stdout: "", stderr: "" };
    },
    fs: { existsSync: () => true },
  });
  assert.equal(ran, false);
});

test("the developer chooses the kind of the instructions", async () => {
  const { api } = stubEditor({
    folders: ["/work"],
    chosen: { label: "the rules of Cursor", kind: "cursor" },
  });
  const written = [];
  const target = await aiContext.generateRules(api, {
    cli: "helios",
    run: async (command) => {
      written.push(command);
      return { code: 0, stdout: "", stderr: "" };
    },
    fs: { existsSync: () => false },
  });
  assert.equal(target, path.join("/work", ".cursorrules"));
  assert.equal(written[0].args[1], "--format=cursor");
});

test("a picker that is dismissed writes nothing", async () => {
  const { api } = stubEditor({ folders: ["/work"], chosen: undefined });
  let ran = false;
  const target = await aiContext.generateRules(api, {
    cli: "helios",
    run: async () => {
      ran = true;
      return { code: 0, stdout: "", stderr: "" };
    },
    fs: { existsSync: () => false },
  });
  assert.equal(target, null);
  assert.equal(ran, false);
});

test("a failure of the platform is reported, and nothing is written", async () => {
  const { api, messages } = stubEditor({ folders: ["/work"] });
  const target = await aiContext.generateRules(api, {
    cli: "helios",
    kind: "markdown",
    run: async () => ({ code: 127, stdout: "", stderr: "not found" }),
    fs: { existsSync: () => false },
  });
  assert.equal(target, null);
  assert.match(messages[0], /could not be written/);
});
