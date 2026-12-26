// tests/catalog.test.js — the tests of the catalogue of the completions.
//
// The suite runs in Node, outside the editor: the catalogue never requires
// `vscode`, so it can be tested without an instance of the editor.
//
//     node --test editors/vscode/tests/
//
// The tests assert three things:
//
//  1. the **data** of the completions holds every rule of the standard
//     library and every unit of the platform;
//  2. the **context** of the completion is read correctly from the text
//     that precedes the cursor;
//  3. the **candidates** of every context are the ones the developer
//     expects — with their signatures, their documentation and their
//     formulas.

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const catalog = require("../catalog");

/**
 * The `vscode` module does not exist outside the editor, so the provider
 * is loaded against a stub of it: the stub holds the three classes the
 * provider uses, and nothing else.
 *
 * @returns {{CompletionItem: Function, MarkdownString: Function, SnippetString: Function, CompletionItemKind: object}}
 */
function stubVscode() {
  class CompletionItem {
    constructor(label, kind) {
      this.label = label;
      this.kind = kind;
    }
  }
  class MarkdownString {
    constructor(value) {
      this.value = value;
      this.isTrusted = false;
    }
  }
  class SnippetString {
    constructor(value) {
      this.value = value;
    }
  }
  return {
    CompletionItem,
    MarkdownString,
    SnippetString,
    CompletionItemKind: {
      Text: 0,
      Method: 1,
      Function: 2,
      Class: 5,
      Module: 8,
      Unit: 10,
      Value: 11,
      Snippet: 14,
    },
  };
}

/**
 * Load the provider against the stub of the editor.
 *
 * @returns {object} The provider.
 */
function loadProvider() {
  const stub = stubVscode();
  const loader = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === "vscode") return stub;
    return loader.call(this, request, parent, isMain);
  };
  try {
    delete require.cache[require.resolve("../completion")];
    return require("../completion");
  } finally {
    Module._load = loader;
  }
}

/** The number of the rules of the standard library. */
const RULES = 2015;

/** The units the platform must always offer. */
const SI_BASE = [
  "meter",
  "second",
  "kilogram",
  "ampere",
  "kelvin",
  "mole",
  "candela",
  "radian",
];

const SI_DERIVED = [
  "newton",
  "joule",
  "watt",
  "pascal",
  "volt",
  "hertz",
  "coulomb",
  "ohm",
  "tesla",
];

// ---------------------------------------------------------------------------
// The data
// ---------------------------------------------------------------------------

test("the index holds every rule of the standard library", () => {
  const library = catalog.library();
  assert.equal(library.ruleCount, RULES);
  assert.equal(library.rules.length, RULES);
  assert.equal(library.modules.length, library.moduleCount);
});

test("every rule carries a signature, a summary and its effect law", () => {
  for (const rule of catalog.library().rules) {
    assert.ok(rule.name.length > 0, "a rule has no name");
    assert.ok(rule.signature.includes("->"), rule.path + " has no return type");
    assert.ok(rule.summary.length > 0, rule.path + " has no summary");
    assert.ok(rule.effects.length > 0, rule.path + " has no effect law");
    assert.equal(rule.path, "std::" + rule.module + "::" + rule.name);
  }
});

test("every rule of the catalogue is indexed under its module", () => {
  const library = catalog.library();
  let counted = 0;
  for (const module of library.modules) {
    const rules = library.byModule.get(module.name);
    assert.ok(rules, "the module " + module.name + " holds no rules");
    assert.equal(rules.length, module.rules);
    counted += rules.length;
  }
  assert.equal(counted, RULES);
});

test("the registry holds every unit of the platform", () => {
  const units = catalog.units();
  assert.ok(units.length >= SI_BASE.length + SI_DERIVED.length);
  const names = units.map((unit) => unit.name);
  for (const unit of SI_BASE.concat(SI_DERIVED)) {
    assert.ok(names.includes(unit), "the unit " + unit + " is not registered");
  }
});

test("every unit carries its dimension and its formula", () => {
  for (const unit of catalog.units()) {
    assert.ok(unit.name.length > 0);
    assert.ok(unit.dimension.length > 0, unit.name + " has no dimension");
    assert.ok(unit.formula.length > 0, unit.name + " has no formula");
    assert.ok(["base", "derived"].includes(unit.kind));
    if (unit.kind === "derived") {
      assert.ok(Object.keys(unit.exponents).length > 0, unit.name + " has no exponents");
    }
  }
});

test("the formulas of the derived units are the SI ones", () => {
  const formulas = {};
  for (const unit of catalog.units()) formulas[unit.name] = unit.formula;
  assert.equal(formulas["newton"], "kg * m / s^2");
  assert.equal(formulas["joule"], "kg * m^2 / s^2");
  assert.equal(formulas["watt"], "kg * m^2 / s^3");
  assert.equal(formulas["pascal"], "kg / m / s^2");
  assert.equal(formulas["volt"], "kg * m^2 / s^3 / A");
  assert.equal(formulas["hertz"], "1 / s");
  assert.equal(formulas["coulomb"], "s * A");
  assert.equal(formulas["ohm"], "kg * m^2 / s^3 / A^2");
  assert.equal(formulas["tesla"], "kg / s^2 / A");
  assert.equal(formulas["meter"], "m");
  assert.equal(formulas["second"], "s");
  assert.equal(formulas["kilogram"], "kg");
});

// ---------------------------------------------------------------------------
// The context
// ---------------------------------------------------------------------------

test("the context of the completion is read from the text of the line", () => {
  assert.equal(catalog.detectContext("let x = std::").kind, "modules");
  assert.equal(catalog.detectContext("let x = std:").kind, "modules");
  assert.equal(catalog.detectContext("let x = std::mat").kind, "modules");
  assert.equal(catalog.detectContext("std::mat").prefix, "mat");

  assert.equal(catalog.detectContext("let x = std::math::").kind, "rules");
  assert.equal(catalog.detectContext("let x = std::math::").module, "math");
  assert.equal(catalog.detectContext("let x = std::math::sq").kind, "rules");
  assert.equal(catalog.detectContext("let x = std::math::sq").prefix, "sq");

  assert.equal(catalog.detectContext("let v: Real<").kind, "units");
  assert.equal(catalog.detectContext("let v: Real<met").kind, "units");
  assert.equal(catalog.detectContext("let v: Real<met").prefix, "met");
  assert.equal(catalog.detectContext("let v: Real<meter/").kind, "units");
  assert.equal(catalog.detectContext("let v: Real<meter/sec").prefix, "sec");

  assert.equal(catalog.detectContext("let x = 1;").kind, "root");
  assert.equal(catalog.detectContext("").kind, "root");
});

test("a path that is not the standard library is not a context of the library", () => {
  assert.equal(catalog.detectContext("let x = mypkg::math::").kind, "root");
  assert.equal(catalog.detectContext("let x = mypkg::").kind, "root");
});

// ---------------------------------------------------------------------------
// The candidates
// ---------------------------------------------------------------------------

test("the modules of the standard library are the candidates of `std::`", () => {
  const candidates = catalog.complete("let x = std::");
  assert.equal(candidates.length, catalog.library().moduleCount);
  const labels = candidates.map((candidate) => candidate.label);
  for (const module of ["math", "http", "task", "text", "tensor"]) {
    assert.ok(labels.includes(module), "the module " + module + " is missing");
  }
  for (const candidate of candidates) {
    assert.equal(candidate.kind, "module");
    assert.ok(candidate.detail.startsWith("std::"));
    assert.ok(candidate.documentation.includes("Module"));
  }
});

test("the prefix narrows the modules", () => {
  const candidates = catalog.complete("let x = std::mat");
  const labels = candidates.map((candidate) => candidate.label);
  assert.deepEqual(labels, ["math", "matrix"]);
});

test("the rules of a module are the candidates of `std::<module>::`", () => {
  const candidates = catalog.complete("let x = std::math::");
  const library = catalog.library();
  assert.equal(candidates.length, library.byModule.get("math").length);
  const square = candidates.find((candidate) => candidate.label === "sqrt");
  assert.ok(square, "the square root is missing");
  assert.equal(square.kind, "function");
  assert.ok(square.detail.includes("->"), "the signature carries no return type");
  assert.ok(square.documentation.includes("Effect law"));
  assert.ok(square.documentation.includes("```helios"));
});

test("the rules of a module carry the names of their parameters", () => {
  const candidates = catalog.complete("let x = std::audio::");
  const sine = candidates.find((candidate) => candidate.label === "sine_wave");
  assert.ok(sine, "the sine wave is missing");
  assert.equal(sine.insertText, "sine_wave(${1:freq}, ${2:duration}, ${3:sample_rate})");
  assert.equal(catalog.parameterNames(sine.detail).length, 3);
});

test("a rule without a parameter is completed with its empty call", () => {
  const candidates = catalog.complete("let x = std::task::");
  const nursery = candidates.find((candidate) => candidate.label === "nursery_open");
  assert.ok(nursery, "the nursery is missing");
  assert.equal(nursery.insertText, "nursery_open()");
});

test("a module that does not exist has no candidate", () => {
  assert.deepEqual(catalog.complete("let x = std::nowhere::"), []);
});

test("the units are the candidates inside the brackets of a dimension", () => {
  const candidates = catalog.complete("let v: Real<");
  assert.equal(candidates.length, catalog.units().length);
  for (const candidate of candidates) {
    assert.equal(candidate.kind, "unit");
    assert.ok(candidate.detail.startsWith("Real<"));
    assert.ok(candidate.documentation.includes("Formula"));
  }
});

test("the documentation of a unit carries its dimension and its formula", () => {
  const candidates = catalog.complete("let v: Real<new");
  assert.equal(candidates.length, 1);
  const newton = candidates[0];
  assert.equal(newton.label, "newton");
  assert.ok(newton.documentation.includes("mass, length, time"));
  assert.ok(newton.documentation.includes("newton = kg * m / s^2"));
});

test("the prefix narrows the units", () => {
  const candidates = catalog.complete("let v: Real<met");
  const labels = candidates.map((candidate) => candidate.label);
  assert.ok(labels.includes("meter"));
  assert.ok(labels.includes("meter_per_second") === false);
  assert.ok(!labels.includes("newton"));
});

test("the units of a denominator are the units too", () => {
  const candidates = catalog.complete("let v: Real<meter/");
  assert.equal(candidates.length, catalog.units().length);
});

test("the builtins and snippets are the candidates of the root", () => {
  const candidates = catalog.complete("let x = 1;");
  const labels = candidates.map((candidate) => candidate.label);
  assert.ok(labels.includes("print"), "the print builtin is missing");
  assert.ok(labels.includes("now"), "the now builtin is missing");
  assert.ok(labels.includes("struct"), "the struct snippet is missing");
  assert.ok(labels.includes("main"), "the main snippet is missing");
  assert.ok(labels.includes("fn"), "the fn snippet is missing");
  assert.ok(labels.includes("let"), "the let snippet is missing");
});

test("the print builtin completes print(value) and prioritizes over foreign functions", () => {
  const candidates = catalog.complete("pr");
  const print = candidates.find((candidate) => candidate.label === "print");
  assert.ok(print, "the print candidate is missing");
  assert.equal(print.kind, "function");
  assert.equal(print.insertText, "print(${1:value});");

  const println = candidates.find((candidate) => candidate.label === "println");
  assert.ok(println, "the println defensive candidate is missing");
  assert.equal(println.insertText, "print(${1:value});");
});

test("the main snippet scaffolds the main entry point", () => {
  const candidates = catalog.complete("main");
  const main = candidates.find((candidate) => candidate.label === "main");
  assert.ok(main, "the main snippet is missing");
  assert.ok(main.insertText.includes("fn main()"));
  assert.ok(main.insertText.includes("print("));
});

test("the struct snippet scaffolds the behavior of the struct", () => {
  const candidates = catalog.complete("st");
  const struct = candidates.find((candidate) => candidate.label === "struct");
  assert.ok(struct, "the struct snippet is missing");
  assert.ok(struct.insertText.includes("struct ${1:Name}"));
  assert.ok(struct.insertText.includes("behavior for ${1:Name}"));
  assert.ok(struct.insertText.includes("${1:Name}") === struct.insertText.includes("behavior for ${1:Name}"));
});

test("the nursery snippet opens a nursery of structured concurrency", () => {
  const candidates = catalog.complete("nur");
  const nursery = candidates.find((candidate) => candidate.label === "nursery");
  assert.ok(nursery, "the nursery snippet is missing");
  assert.ok(nursery.insertText.includes("std::task::nursery_open()"));
  assert.ok(nursery.insertText.includes("std::task::spawn"));
});

test("the http snippet serves without blocking", () => {
  const candidates = catalog.complete("http");
  const server = candidates.find((candidate) => candidate.label === "http_server");
  assert.ok(server, "the http snippet is missing");
  assert.ok(server.insertText.includes("std::http::serve_init"));
  assert.ok(server.insertText.includes("std::http::serve_step"));
  assert.ok(server.insertText.includes("with net"));
});

test("the match snippet carries a guard", () => {
  const candidates = catalog.complete("mat");
  const match = candidates.find((candidate) => candidate.label === "match");
  assert.ok(match, "the match snippet is missing");
  assert.ok(match.insertText.includes("case ${1:value} if ${2:condition}:"));
});

// ---------------------------------------------------------------------------
// The provider
// ---------------------------------------------------------------------------

/**
 * The items the provider answers for a line, with the cursor at its end.
 *
 * @param {string} line The text of the line.
 * @returns {object[]}
 */
function complete(line) {
  const { HeliosCompletionProvider } = loadProvider();
  const provider = new HeliosCompletionProvider();
  const document = { lineAt: () => ({ text: line }) };
  return provider.provideCompletionItems(document, { character: line.length });
}

test("the provider answers the modules of the standard library", () => {
  const items = complete("let x = std::");
  assert.equal(items.length, catalog.library().moduleCount);
  const math = items.find((item) => item.label === "math");
  assert.ok(math, "the module math is missing");
  assert.equal(math.kind, 8, "the module is not a module");
  assert.equal(math.insertText.value, "math");
  assert.ok(math.documentation.value.includes("Module: `std::math`"));
  assert.ok(math.detail.startsWith("std::math"));
});

test("the provider answers the rules of a module with their signature", () => {
  const items = complete("let x = std::math::");
  const sine = items.find((item) => item.label === "sin");
  assert.ok(sine, "the sine is missing");
  assert.equal(sine.kind, 2, "the rule is not a function");
  assert.equal(sine.detail, "sin(x: Real<radian>) -> Real");
  assert.ok(sine.documentation.value.includes("Effect law"));
  assert.ok(sine.documentation.value.includes("```helios"));
});

test("the provider answers the units with their formula", () => {
  const items = complete("let v: Real<new");
  assert.equal(items.length, 1);
  const newton = items[0];
  assert.equal(newton.label, "newton");
  assert.equal(newton.kind, 10, "the unit is not a unit");
  assert.equal(newton.detail, "Real<newton>");
  assert.ok(newton.documentation.value.includes("newton = kg * m / s^2"));
  assert.ok(newton.documentation.value.includes("mass, length, time"));
  assert.equal(newton.insertText.value, "newton");
});

test("the provider answers the scaffolding snippets", () => {
  const items = complete("str");
  assert.equal(items.length, 1);
  const struct = items[0];
  assert.equal(struct.label, "struct");
  assert.equal(struct.kind, 14, "the snippet is not a snippet");
  assert.ok(struct.insertText.value.includes("behavior for ${1:Name}"));
  assert.ok(struct.documentation.value.includes("Scaffolding"));
});
