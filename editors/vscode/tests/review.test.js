// tests/review.test.js — the tests of the code review.
//
// The suite runs in Node, outside the editor: the module of the review
// never requires `vscode`, so it can be tested without an instance of the
// editor.
//
//     node --test editors/vscode/tests/
//
// The tests assert four things:
//
//  1. the **reading**: the JSON of the linter is read as the findings of
//     the editor;
//  2. the **mapping**: a finding becomes a diagnostic with its place, its
//     severity and its rule;
//  3. the **quick fixes**: the unused binding prefixed with an underscore,
//     the redundant effect removed from the signature, and the formatter
//     of the platform;
//  4. the **report**: the audit of a workspace is a document a human
//     reads.

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const review = require("../review");

/** The answer of the linter, with one finding of each kind. */
const FINDINGS = [
  {
    file: "/work/main.hl",
    line: 4,
    col: 5,
    end_line: 4,
    end_col: 11,
    rule: "HL001",
    name: "dimensionless-physics",
    severity: "warning",
    message: "the quantity `speed` is a naked `Real`",
    fix: "declare it as `Real<meter / second>`",
  },
  {
    file: "/work/main.hl",
    line: 8,
    col: 9,
    end_line: 8,
    end_col: 15,
    rule: "HL005",
    name: "unused-bindings",
    severity: "warning",
    message: "the binding `unused` is never read",
    fix: "prefix `unused` with an underscore, or remove it",
  },
  {
    file: "/work/main.hl",
    line: 6,
    col: 1,
    end_line: 8,
    end_col: 2,
    rule: "HL002",
    name: "unnecessary-effects",
    severity: "warning",
    message: "the function `compute` declares the effect `fs` and never performs it",
    fix: "remove `with fs` from the signature of `compute`",
  },
];

/** The document the findings belong to. */
const SOURCE = [
  "fn main() {",
  "    let x = 1;",
  "    print(x);",
  "}",
  "",
  "fn compute(a: Real) -> Real with fs {",
  "    return a;",
  "}",
].join("\n");

// ---------------------------------------------------------------------------
// The reading
// ---------------------------------------------------------------------------

test("the findings of the linter are read", () => {
  const findings = review.parseFindings(JSON.stringify(FINDINGS));
  assert.equal(findings.length, 3);
  assert.equal(findings[0].rule, "HL001");
  assert.equal(findings[2].name, "unnecessary-effects");
});

test("an answer that is not JSON is not a finding", () => {
  assert.deepEqual(review.parseFindings("not json"), []);
  assert.deepEqual(review.parseFindings(""), []);
  assert.deepEqual(review.parseFindings("{}"), []);
});

test("a finding without a place is not a finding", () => {
  const findings = review.parseFindings(JSON.stringify([{ rule: "HL001" }]));
  assert.deepEqual(findings, []);
});

// ---------------------------------------------------------------------------
// The mapping
// ---------------------------------------------------------------------------

test("a finding becomes a diagnostic of the editor", () => {
  const diagnostic = review.toDiagnostic(FINDINGS[0]);
  assert.deepEqual(diagnostic.range.start, { line: 3, character: 4 });
  assert.deepEqual(diagnostic.range.end, { line: 3, character: 10 });
  assert.equal(diagnostic.severity, review.SEVERITY.warning);
  assert.equal(diagnostic.code, "HL001");
  assert.equal(diagnostic.source, "helios");
  assert.match(diagnostic.message, /declare it as/);
});

test("the severity of a finding is the severity of the editor", () => {
  assert.equal(review.severityOf({ severity: "error" }), 0);
  assert.equal(review.severityOf({ severity: "warning" }), 1);
  assert.equal(review.severityOf({ severity: "info" }), 2);
  assert.equal(review.severityOf({ severity: "unknown" }), 1);
});

// ---------------------------------------------------------------------------
// The quick fixes
// ---------------------------------------------------------------------------

test("the unused binding is prefixed with an underscore", () => {
  const fixes = review.quickFixes(FINDINGS[1], SOURCE);
  const underscore = fixes.find((fix) => fix.edit && fix.edit.newText === "_");
  assert.ok(underscore, "the quick fix is missing");
  assert.deepEqual(underscore.edit.range.start, { line: 7, character: 8 });
  assert.deepEqual(underscore.edit.range.end, { line: 7, character: 8 });
});

test("the redundant effect is removed from the signature", () => {
  const fixes = review.quickFixes(FINDINGS[2], SOURCE);
  const effect = fixes.find(
    (fix) => fix.edit && fix.edit.newText === "" && fix.edit.range
  );
  assert.ok(effect, "the quick fix is missing");
  const line = SOURCE.split("\n")[FINDINGS[2].line - 1];
  assert.equal(line.slice(effect.edit.range.start.character, effect.edit.range.end.character), "with fs ");
  assert.equal(
    line.slice(0, effect.edit.range.start.character) +
      line.slice(effect.edit.range.end.character),
    "fn compute(a: Real) -> Real {"
  );
});

test("the secret is read from the vault", () => {
  // The finding of the rule `HL006` carries the exact text that
  // answers it: the read of the vault that replaces the literal.
  const finding = {
    file: "/work/main.hl",
    line: 4,
    col: 14,
    end_line: 4,
    end_col: 30,
    rule: "HL006",
    name: "hardcoded-secrets",
    severity: "error",
    message: "the secret `api_key` is written in the source code",
    fix: "seal it into `vault.json` with `helios seal`",
    replacement: 'std::secrets::vault_get("api_key")',
  };
  const fixes = review.quickFixes(finding, SOURCE);
  const vault = fixes.find((fix) => fix.edit && fix.edit.newText.includes("vault_get"));
  assert.ok(vault, "the quick fix is missing");
  assert.equal(vault.edit.newText, 'std::secrets::vault_get("api_key")');
  assert.deepEqual(vault.edit.range.start, { line: 3, character: 13 });
});

test("the formatter of the platform is offered", () => {
  const fixes = review.quickFixes(FINDINGS[0], SOURCE, {
    cli: "helios",
    file: "/work/main.hl",
  });
  const format = fixes.find((fix) => fix.command);
  assert.ok(format, "the quick fix is missing");
  assert.equal(format.command.command, "helios.fmtDocument");
  assert.deepEqual(format.command.arguments, ["/work/main.hl"]);
});

test("a finding without a fix offers nothing", () => {
  assert.deepEqual(review.quickFixes(FINDINGS[0], SOURCE), []);
});

// ---------------------------------------------------------------------------
// The report
// ---------------------------------------------------------------------------

test("the report of the audit names every rule and every finding", () => {
  const document = review.report(FINDINGS, { generated: "2026-01-01" });
  assert.match(document, /# The code review of the workspace/);
  assert.match(document, /\| `HL001` \| dimensionless-physics \| 1 \|/);
  assert.match(document, /\| `HL002` \| unnecessary-effects \| 1 \|/);
  assert.match(document, /\*\*3 finding\(s\)\*\*/);
  assert.match(document, /`4:5` \*\*HL001\*\*/);
  assert.match(document, /fix: declare it as/);
});

test("the report of a clean workspace says that it is clean", () => {
  const document = review.report([]);
  assert.match(document, /follows every rule of the platform/);
});

// ---------------------------------------------------------------------------
// The commands
// ---------------------------------------------------------------------------

test("the command of the linter asks for the JSON", () => {
  const command = review.lintCommand("helios", "/work");
  assert.deepEqual(command.args, ["lint", "/work", "--json"]);
});

test("the findings are read from the linter", async () => {
  const findings = await review.findingsOf("helios", "/work", {
    run: async () => ({ code: 1, stdout: JSON.stringify(FINDINGS), stderr: "" }),
  });
  assert.equal(findings.length, 3);
});

test("a linter that fails shows nothing", async () => {
  const findings = await review.findingsOf("helios", "/work", {
    run: async () => ({ code: 127, stdout: "", stderr: "not found" }),
  });
  assert.deepEqual(findings, []);
});

test("the audit writes the report in the root of the workspace", async () => {
  const written = [];
  const api = {
    workspace: { workspaceFolders: [{ uri: { fsPath: "/work" } }] },
    window: {
      showWarningMessage: (message) => written.push(message),
      showInformationMessage: (message) => written.push(message),
    },
  };
  const target = await review.auditWorkspace(api, {
    cli: "helios",
    run: async () => ({ code: 1, stdout: JSON.stringify(FINDINGS), stderr: "" }),
    write: async (path, contents) => written.push({ path, contents }),
  });
  assert.equal(target, path.join("/work", "HELIOS_CODE_REVIEW.md"));
  const report = written.find((entry) => typeof entry === "object");
  assert.ok(report, "the report was not written");
  assert.match(report.contents, /# The code review of the workspace/);
});
