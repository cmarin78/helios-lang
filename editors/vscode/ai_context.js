// ai_context.js — the context of the assistants, inside the editor.
//
// The module **never requires `vscode`**: the editor is injected, and the
// commands are therefore testable in Node, outside the editor.
//
//     node --test editors/vscode/tests/
//
// The two commands of the module are:
//
//  1. `Helios: Copy AI Prompt & Knowledge Context` — the compressed
//     canonical context of the platform goes to the clipboard of the
//     developer, ready to be pasted into the assistant of their choice;
//  2. `Helios: Generate AI Rules` — the instructions are written in the
//     root of the workspace: `.cursorrules`,
//     `.github/copilot-instructions.md` or `HELIOS_AI_CONTEXT.md`.
//
// The content of every file is written by the platform itself: the
// command `helios ai-context` reads the catalogue of the standard
// library and the registry of the units, so the instructions cannot
// drift from the code they describe.

"use strict";

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

/**
 * The kinds of the instructions, and the file each one writes.
 *
 * The `cursor` and the `copilot` kinds are the files their tools read
 * without being asked; the `markdown` kind is the reference the
 * developer reads.
 */
const KINDS = {
  cursor: {
    file: ".cursorrules",
    format: "cursor",
    label: ".cursorrules — the rules of Cursor",
  },
  copilot: {
    file: path.join(".github", "copilot-instructions.md"),
    format: "copilot",
    label: ".github/copilot-instructions.md — the instructions of GitHub Copilot",
  },
  markdown: {
    file: "HELIOS_AI_CONTEXT.md",
    format: "markdown",
    label: "HELIOS_AI_CONTEXT.md — the reference of the developer",
  },
};

/** The kinds of the instructions, in the order of the picker. */
const ORDER = ["cursor", "copilot", "markdown"];

/**
 * The command that prints the compressed prompt of the platform.
 *
 * @param {string} cli The path of the command line of the platform.
 * @returns {{command: string, args: string[]}} The command to run.
 */
function promptCommand(cli) {
  return { command: cli, args: ["ai-context"] };
}

/**
 * The command that writes the instructions of a kind.
 *
 * @param {string} cli The path of the command line of the platform.
 * @param {string} kind The kind of the instructions.
 * @param {string} [target] The path of the file to write; without it,
 *   the command writes the file of the kind in the working directory.
 * @returns {{command: string, args: string[]}} The command to run.
 */
function rulesCommand(cli, kind, target) {
  const args = ["ai-context", `--format=${KINDS[kind].format}`];
  if (target) {
    args.push("--out", target);
  }
  return { command: cli, args };
}

/**
 * Run a command and collect what it writes.
 *
 * @param {{command: string, args: string[]}} command The command to run.
 * @param {{cwd?: string}} [options] The directory of the run.
 * @returns {Promise<{code: number, stdout: string, stderr: string}>}
 */
function runCommand(command, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command.command, command.args, {
      cwd: options.cwd,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (data) => {
      stdout += data.toString();
    });
    child.stderr.on("data", (data) => {
      stderr += data.toString();
    });
    child.on("error", (error) => {
      resolve({ code: 127, stdout, stderr: error.message });
    });
    child.on("close", (code) => {
      resolve({ code: code === null ? 1 : code, stdout, stderr });
    });
  });
}

/**
 * The root of the workspace of the developer.
 *
 * @param {object} api The API of the editor.
 * @returns {string|null} The root, or null when no workspace is open.
 */
function workspaceRoot(api) {
  const folders = api.workspace && api.workspace.workspaceFolders;
  if (!folders || !folders.length) return null;
  return folders[0].uri.fsPath;
}

/**
 * Copy the compressed context of the platform to the clipboard.
 *
 * @param {object} api The API of the editor.
 * @param {{cli: string, run?: Function}} options The path of the
 *   command line, and the runner of the commands.
 * @returns {Promise<string|null>} The text that was copied, or null.
 */
async function copyPrompt(api, options) {
  const run = options.run || runCommand;
  const result = await run(promptCommand(options.cli));
  if (result.code !== 0 || !result.stdout) {
    api.window.showWarningMessage(
      "Helios: the context of the assistants could not be read. Is the platform installed?"
    );
    return null;
  }
  await api.env.clipboard.writeText(result.stdout);
  api.window.showInformationMessage(
    `Helios: the AI context was copied (${result.stdout.length} characters).`
  );
  return result.stdout;
}

/**
 * Write the instructions of a kind in the root of the workspace.
 *
 * The developer chooses the kind in the picker, unless the caller names
 * it. A file that exists is not overwritten without the agreement of
 * the developer.
 *
 * @param {object} api The API of the editor.
 * @param {{cli: string, kind?: string, root?: string, run?: Function, fs?: object}} options
 *   The path of the command line, the kind of the instructions, the root
 *   of the workspace, the runner of the commands and the file system.
 * @returns {Promise<string|null>} The path of the file that was written.
 */
async function generateRules(api, options) {
  const run = options.run || runCommand;
  const files = options.fs || fs;
  let kind = options.kind;
  if (!kind) {
    const items = ORDER.map((name) => ({ label: KINDS[name].label, kind: name }));
    const chosen = await api.window.showQuickPick(items, {
      placeHolder: "Helios: which instructions do you want to write?",
    });
    if (!chosen) return null;
    kind = chosen.kind || chosen;
  }
  const target = path.join(options.root || workspaceRoot(api) || process.cwd(), KINDS[kind].file);
  if (files.existsSync(target)) {
    const answer = await api.window.showWarningMessage(
      `Helios: ${KINDS[kind].file} exists already. Do you want to overwrite it?`,
      { modal: true },
      "Overwrite"
    );
    if (answer !== "Overwrite") {
      api.window.showInformationMessage("Helios: the instructions were not written.");
      return null;
    }
  }
  const result = await run(rulesCommand(options.cli, kind, target));
  if (result.code !== 0) {
    api.window.showWarningMessage(
      "Helios: the instructions could not be written. Is the platform installed?"
    );
    return null;
  }
  api.window.showInformationMessage(`Helios: the instructions were written in ${KINDS[kind].file}.`);
  // The file opens in the editor: the developer reads it at once.
  try {
    const document = await api.workspace.openTextDocument(target);
    await api.window.showTextDocument(document);
  } catch (_) {
    // The editor that does not open a document is not a failure: the
    // file is written, and that is what matters.
  }
  return target;
}

module.exports = {
  KINDS,
  ORDER,
  copyPrompt,
  generateRules,
  promptCommand,
  rulesCommand,
  runCommand,
  workspaceRoot,
};
