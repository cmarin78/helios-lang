// review.js — the code review of the platform, inside the editor.
//
// The module **never requires `vscode`**: the editor is injected, and the
// review is therefore testable in Node, outside the editor.
//
//     node --test editors/vscode/tests/
//
// The module holds three things:
//
//  1. the **findings** of the linter — `helios lint --json` — read and
//     mapped to the model of the editor;
//  2. the **quick fixes**: an unused binding prefixed with an underscore,
//     a redundant effect removed from a signature, and the formatter of
//     the platform;
//  3. the **report** of the audit of a workspace, in Markdown.
//
// The linter is the single authority: the editor shows what
// `helios lint` says, and the quick fixes answer what it says.

"use strict";

const path = require("path");
const { spawn } = require("child_process");

/** The severities of the editor, in the order it numbers them. */
const SEVERITY = {
  error: 0,
  warning: 1,
  info: 2,
  hint: 3,
};

/** The source of the findings, in the Problems panel. */
const SOURCE = "helios";

/**
 * The command that reviews a path.
 *
 * @param {string} cli The path of the command line of the platform.
 * @param {string} target The file or the directory to review.
 * @returns {{command: string, args: string[]}} The command to run.
 */
function lintCommand(cli, target) {
  return { command: cli, args: ["lint", target, "--json"] };
}

/**
 * The command that formats a file.
 *
 * @param {string} cli The path of the command line of the platform.
 * @param {string} file The file to format.
 * @returns {{command: string, args: string[]}} The command to run.
 */
function formatCommand(cli, file) {
  return { command: cli, args: ["fmt", file] };
}

/**
 * Read the findings of the linter.
 *
 * The answer of the linter is a JSON array of findings; a document that
 * does not parse, or a linter that is not installed, answers with
 * nothing, and the review shows nothing.
 *
 * @param {string} text The standard output of the linter.
 * @returns {object[]} The findings of the linter.
 */
function parseFindings(text) {
  if (!text || !text.trim()) return [];
  let document;
  try {
    document = JSON.parse(text);
  } catch (_) {
    return [];
  }
  if (!Array.isArray(document)) return [];
  return document.filter(
    (finding) =>
      finding &&
      typeof finding.rule === "string" &&
      typeof finding.line === "number" &&
      typeof finding.col === "number"
  );
}

/**
 * The range of a finding, in the model of the editor.
 *
 * The editor counts the lines and the columns from zero, and the linter
 * counts them from one.
 *
 * @param {object} finding The finding of the linter.
 * @returns {object} The range of the finding.
 */
function rangeOf(finding) {
  const line = Math.max(0, (finding.line || 1) - 1);
  const character = Math.max(0, (finding.col || 1) - 1);
  const endLine = Math.max(line, (finding.end_line || finding.line || 1) - 1);
  const endCharacter = Math.max(
    character,
    (finding.end_col || finding.col || 1) - 1
  );
  return {
    start: { line, character },
    end: { line: endLine, character: endCharacter },
  };
}

/**
 * The severity of a finding, in the model of the editor.
 *
 * @param {object} finding The finding of the linter.
 * @returns {number} The severity of the editor.
 */
function severityOf(finding) {
  const severity = SEVERITY[String(finding.severity || "warning").toLowerCase()];
  return severity === undefined ? SEVERITY.warning : severity;
}

/**
 * The diagnostic of a finding, in the model of the editor.
 *
 * @param {object} finding The finding of the linter.
 * @returns {object} The diagnostic of the editor.
 */
function toDiagnostic(finding) {
  const message = finding.fix
    ? `${finding.message} — ${finding.fix}`
    : finding.message;
  return {
    range: rangeOf(finding),
    message,
    severity: severityOf(finding),
    code: finding.rule,
    source: SOURCE,
  };
}

/**
 * The edit that prefixes an unused binding with an underscore.
 *
 * The range of the finding is the name itself: the edit writes the
 * underscore right before it.
 *
 * @param {object} finding The finding of the linter.
 * @returns {object|null} The edit, or null when the finding has no name.
 */
function prefixUnderscoreEdit(finding) {
  if (finding.rule !== "HL005") return null;
  const range = rangeOf(finding);
  return {
    range: {
      start: range.start,
      end: { line: range.start.line, character: range.start.character },
    },
    newText: "_",
  };
}

/**
 * The edit that removes a redundant effect from a signature.
 *
 * The signature is the first line of the function, and the clause of the
 * effects is the text between `with` and the brace of the body.
 *
 * @param {object} finding The finding of the linter.
 * @param {string} text The text of the document.
 * @returns {object|null} The edit, or null when the clause is not there.
 */
function removeEffectEdit(finding, text) {
  if (finding.rule !== "HL002") return null;
  const lines = String(text || "").split("\n");
  const line = lines[finding.line - 1];
  if (line === undefined) return null;
  const match = /\bwith\s+[A-Za-z_,\s]+?(\{)/.exec(line);
  if (!match) return null;
  const start = match.index;
  const end = start + match[0].length - 1;
  return {
    range: {
      start: { line: finding.line - 1, character: start },
      end: { line: finding.line - 1, character: end },
    },
    newText: "",
  };
}

/**
 * The edit that reads the secret from the vault.
 *
 * The finding of the rule `HL006` carries the exact text that answers
 * it: the read of the vault that replaces the literal of the secret.
 *
 * @param {object} finding The finding of the linter.
 * @returns {object|null} The edit, or null when the finding has no
 *   replacement.
 */
function vaultReadEdit(finding) {
  if (finding.rule !== "HL006") return null;
  if (!finding.replacement) return null;
  return { range: rangeOf(finding), newText: finding.replacement };
}

/**
 * The quick fixes of a finding.
 *
 * Four answers are offered: the unused binding prefixed with an
 * underscore, the redundant effect removed from the signature, the secret
 * read from the vault, and the formatter of the platform.
 *
 * @param {object} finding The finding of the linter.
 * @param {string} text The text of the document.
 * @param {{cli?: string, file?: string}} options The path of the command
 *   line and the file of the document.
 * @returns {object[]} The quick fixes of the finding.
 */
function quickFixes(finding, text, options = {}) {
  const fixes = [];
  const underscore = prefixUnderscoreEdit(finding);
  if (underscore) {
    fixes.push({
      title: "Prefix the unused binding with an underscore",
      kind: "quickfix",
      edit: underscore,
    });
  }
  const effect = removeEffectEdit(finding, text);
  if (effect) {
    fixes.push({
      title: "Remove the redundant effect of the signature",
      kind: "quickfix",
      edit: effect,
    });
  }
  const vault = vaultReadEdit(finding);
  if (vault) {
    fixes.push({
      title: "Read the secret from the vault",
      kind: "quickfix",
      edit: vault,
    });
  }
  if (options.cli && options.file) {
    fixes.push({
      title: "Format the document with helios fmt",
      kind: "quickfix",
      command: {
        command: "helios.fmtDocument",
        arguments: [options.file],
        title: "Format the document with helios fmt",
      },
    });
  }
  return fixes;
}

/**
 * The report of the audit of a workspace, in Markdown.
 *
 * The report names every rule that fired, the number of its findings and
 * every finding with its place and its fix.
 *
 * @param {object[]} findings The findings of the linter.
 * @param {{root?: string, generated?: string}} options The root of the
 *   workspace and the moment of the audit.
 * @returns {string} The report.
 */
function report(findings, options = {}) {
  const rules = new Map();
  const files = new Map();
  for (const finding of findings) {
    const key = `${finding.rule} ${finding.name || ""}`.trim();
    rules.set(key, (rules.get(key) || 0) + 1);
    const file = finding.file || "";
    if (!files.has(file)) files.set(file, []);
    files.get(file).push(finding);
  }
  const lines = [];
  lines.push("# The code review of the workspace");
  lines.push("");
  lines.push(
    "_The findings of `helios lint`: the code is correct when the checker is happy, and idiomatic when the linter is._"
  );
  if (options.generated) {
    lines.push("");
    lines.push(`Generated the ${options.generated}.`);
  }
  lines.push("");
  lines.push("## The summary");
  lines.push("");
  if (findings.length === 0) {
    lines.push("The workspace follows every rule of the platform.");
  } else {
    lines.push("| rule | name | findings |");
    lines.push("|---|---|---|");
    for (const [key, count] of [...rules.entries()].sort()) {
      const [rule, name] = key.split(" ");
      lines.push(`| \`${rule}\` | ${name} | ${count} |`);
    }
    lines.push("");
    lines.push(
      `**${findings.length} finding(s)** in ${files.size} file(s).`
    );
  }
  lines.push("");
  lines.push("## The findings");
  lines.push("");
  for (const [file, findings] of files) {
    lines.push(`### ${file}`);
    lines.push("");
    for (const finding of findings) {
      lines.push(
        `- \`${finding.line}:${finding.col}\` **${finding.rule}** — ${finding.message}`
      );
      if (finding.fix) {
        lines.push(`  - fix: ${finding.fix}`);
      }
    }
    lines.push("");
  }
  return lines.join("\n");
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
    const child = spawn(command.command, command.args, { cwd: options.cwd });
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
 * The findings of a path, read from the linter.
 *
 * @param {string} cli The path of the command line of the platform.
 * @param {string} target The file or the directory to review.
 * @param {{run?: Function, cwd?: string}} [options] The runner of the
 *   commands and the directory of the run.
 * @returns {Promise<object[]>} The findings of the linter.
 */
async function findingsOf(cli, target, options = {}) {
  const run = options.run || runCommand;
  const result = await run(lintCommand(cli, target), { cwd: options.cwd });
  if (result.code !== 0 && !result.stdout) return [];
  return parseFindings(result.stdout);
}

/**
 * The root of the workspace, from the folders of the editor.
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
 * The report of the audit, written in the root of the workspace.
 *
 * @param {object} api The API of the editor.
 * @param {{cli: string, run?: Function}} options The path of the command
 *   line and the runner of the commands.
 * @returns {Promise<string|null>} The path of the report, or null.
 */
async function auditWorkspace(api, options) {
  const run = options.run || runCommand;
  const write = options.write || defaultWrite;
  const root = workspaceRoot(api);
  if (!root) {
    api.window.showWarningMessage("Helios: open a workspace to audit it.");
    return null;
  }
  const findings = await findingsOf(options.cli, root, { run });
  const document = report(findings, {
    root,
    generated: new Date().toISOString().slice(0, 10),
  });
  const target = path.join(root, "HELIOS_CODE_REVIEW.md");
  try {
    await write(target, document);
  } catch (error) {
    api.window.showWarningMessage(`Helios: the report could not be written: ${error.message}`);
    return null;
  }
  api.window.showInformationMessage(
    `Helios: the review of the workspace is in ${path.basename(target)} (${findings.length} finding(s)).`
  );
  return target;
}

/**
 * Write a file of the disk.
 *
 * @param {string} target The path of the file.
 * @param {string} contents The bytes of the file.
 */
function defaultWrite(target, contents) {
  require("fs").writeFileSync(target, contents, "utf8");
}

module.exports = {
  SEVERITY,
  SOURCE,
  auditWorkspace,
  findingsOf,
  formatCommand,
  lintCommand,
  parseFindings,
  prefixUnderscoreEdit,
  quickFixes,
  rangeOf,
  removeEffectEdit,
  report,
  runCommand,
  severityOf,
  toDiagnostic,
  workspaceRoot,
};
