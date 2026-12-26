// tests/ai_assistant.test.js — the tests of the assistant of the platform.
//
// The suite runs in Node, outside the editor: the module of the
// assistant never requires `vscode`, so it can be tested without an
// instance of the editor.
//
//     node --test editors/vscode/tests/
//
// The tests assert five things:
//
//  1. the **switch**: the assistant is off by default, and the status
//     bar says so;
//  2. the **silence**: an assistant that is off makes no request at all,
//     and the inline completion answers `null`;
//  3. the **toggle**: one click flips the state of the configuration and
//     the text of the status bar;
//  4. the **prompts**: the parser of the diagnostics formats the prompt
//     that goes to the endpoint;
//  5. the **providers**: the ghost text, the two actions of a
//     diagnostic, and the panel of the chat.

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const ai = require("../ai_assistant");

/**
 * A configuration of the editor, in memory.
 *
 * @param {object} values The values of the keys.
 * @returns {object} The configuration: a `get` and an `update`.
 */
function fakeConfig(values) {
  const state = Object.assign({}, values || {});
  return {
    state,
    get(key, fallback) {
      return Object.prototype.hasOwnProperty.call(state, key) ? state[key] : fallback;
    },
    async update(key, value) {
      state[key] = value;
    },
  };
}

/**
 * A transport that counts the requests it receives.
 *
 * @param {string} answer The text of the answer of the endpoint.
 * @returns {object} The transport: a `post` and the requests.
 */
function fakeTransport(answer) {
  const requests = [];
  return {
    requests,
    async post(request) {
      requests.push(request);
      return {
        choices: [{ message: { role: "assistant", content: answer || "let x = 1;" } }],
      };
    },
  };
}

/**
 * The status bar of the editor, in memory.
 *
 * @returns {object} The item of the status bar.
 */
function fakeStatus() {
  return {
    text: "",
    tooltip: "",
    shown: false,
    show() {
      this.shown = true;
    },
  };
}

/**
 * The API of the editor, in memory: the classes the providers use.
 *
 * @returns {object} The API.
 */
function fakeVscode() {
  return {
    CodeAction: class {
      constructor(title, kind) {
        this.title = title;
        this.kind = kind;
      }
    },
    CodeActionKind: { QuickFix: "quickfix" },
    Range: class {
      constructor(start, end) {
        this.start = start;
        this.end = end;
      }
    },
    InlineCompletionItem: class {
      constructor(text, range) {
        this.text = text;
        this.range = range;
      }
    },
    ConfigurationTarget: { Global: 1 },
  };
}

/**
 * A document of the editor, in memory.
 *
 * @param {string} text The text of the document.
 * @returns {object} The document.
 */
function fakeDocument(text) {
  return {
    uri: { toString: () => "file:///program.hl", fsPath: "/program.hl" },
    languageId: "helios",
    getText: () => text,
  };
}

/**
 * A diagnostic of the editor, in memory.
 *
 * @param {object} values The values of the diagnostic.
 * @returns {object} The diagnostic.
 */
function fakeDiagnostic(values) {
  return Object.assign(
    {
      severity: 0,
      source: "helios",
      message: "error: the unit of the length is not the unit of the area",
      range: { start: { line: 3, character: 0 }, end: { line: 3, character: 8 } },
    },
    values || {}
  );
}

// ---------------------------------------------------------------------------
// The switch
// ---------------------------------------------------------------------------

test("the assistant is off by default", () => {
  const settings = ai.readSettings(fakeConfig());
  assert.equal(settings.enabled, false);
  assert.equal(settings.endpoint, "http://127.0.0.1:8000/v1");
  assert.equal(settings.inlineCompletion, true);
  assert.equal(settings.model, "helios_llm_v0.2");
});

test("the status bar names the state of the assistant", () => {
  const off = ai.readSettings(fakeConfig());
  const on = ai.readSettings(fakeConfig({ "helios.ai.enabled": true }));
  assert.equal(ai.statusText(off), "$(sparkle) Helios-LLM: OFF");
  assert.equal(ai.statusText(on), "$(sparkle) Helios-LLM: ON");
});

test("a key of the wrong kind keeps its default", () => {
  const settings = ai.readSettings(
    fakeConfig({ "helios.ai.endpoint": 42, "helios.ai.model": "" })
  );
  assert.equal(settings.endpoint, "http://127.0.0.1:8000/v1");
  assert.equal(settings.model, "helios_llm_v0.2");
});

// ---------------------------------------------------------------------------
// The silence
// ---------------------------------------------------------------------------

test("an assistant that is off makes no request", async () => {
  const transport = fakeTransport("let x = 1;");
  const provider = new ai.HeliosInlineCompletionProvider({
    settings: () => ai.readSettings(fakeConfig()),
    transport,
    vscode: fakeVscode(),
  });
  const items = await provider.provideInlineCompletionItems(
    fakeDocument("fn main() {"),
    { line: 0, character: 10 },
    {},
    { isCancellationRequested: false }
  );
  assert.equal(items, null);
  assert.equal(transport.requests.length, 0);
});

test("the ghost text is the answer of the endpoint", async () => {
  const transport = fakeTransport("    print(1);");
  const provider = new ai.HeliosInlineCompletionProvider({
    settings: () => ai.readSettings(fakeConfig({ "helios.ai.enabled": true })),
    transport,
    vscode: fakeVscode(),
    debounceMs: 0,
  });
  const items = await provider.provideInlineCompletionItems(
    fakeDocument("fn main() {"),
    { line: 0, character: 10 },
    {},
    { isCancellationRequested: false }
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].text, "    print(1);");
  assert.equal(transport.requests.length, 1);
  assert.equal(transport.requests[0].url, "http://127.0.0.1:8000/v1/chat/completions");
  assert.equal(transport.requests[0].body.model, "helios_llm_v0.2");
});

test("the ghost text is off when the reader turns it off", async () => {
  const transport = fakeTransport("let x = 1;");
  const provider = new ai.HeliosInlineCompletionProvider({
    settings: () =>
      ai.readSettings(
        fakeConfig({ "helios.ai.enabled": true, "helios.ai.inlineCompletion": false })
      ),
    transport,
    vscode: fakeVscode(),
    debounceMs: 0,
  });
  const items = await provider.provideInlineCompletionItems(
    fakeDocument("fn main() {"),
    { line: 0, character: 10 },
    {},
    { isCancellationRequested: false }
  );
  assert.equal(items, null);
  assert.equal(transport.requests.length, 0);
});

// ---------------------------------------------------------------------------
// The toggle
// ---------------------------------------------------------------------------

test("the toggle flips the state and the status bar", async () => {
  const config = fakeConfig();
  const status = fakeStatus();
  const controller = new ai.HeliosAiController({
    config,
    status,
    vscode: fakeVscode(),
  });
  assert.equal(controller.refresh(), "$(sparkle) Helios-LLM: OFF");
  const state = await controller.toggle();
  assert.equal(state, true);
  assert.equal(config.state["helios.ai.enabled"], true);
  assert.equal(status.text, "$(sparkle) Helios-LLM: ON");
  await controller.toggle();
  assert.equal(config.state["helios.ai.enabled"], false);
  assert.equal(status.text, "$(sparkle) Helios-LLM: OFF");
});

test("the server of the model is started and stopped", async () => {
  const spawned = [];
  const controller = new ai.HeliosAiController({
    config: fakeConfig(),
    status: fakeStatus(),
    vscode: fakeVscode(),
    extensionPath: "/workspace/editors/vscode",
    spawn: (command, args) => {
      spawned.push({ command, args });
      return { kill() { this.killed = true; } };
    },
  });
  await controller.startServer();
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0].command, "python3");
  assert.match(spawned[0].args[0], /helios_llm[/\\]server[/\\]openai_api\.py$/);
  assert.equal(controller.stopServer(), true);
  assert.equal(controller.stopServer(), false);
});

// ---------------------------------------------------------------------------
// The prompts
// ---------------------------------------------------------------------------

test("the parser of the diagnostics formats the prompt", () => {
  const diagnostic = fakeDiagnostic({ code: "E0142" });
  const prompt = ai.diagnosticPrompt(diagnostic, "fn main() {\n    let a = 1;\n}\n");
  assert.match(prompt, /E0142/);
  assert.match(prompt, /the unit of the length is not the unit of the area/);
  assert.match(prompt, /line 4/);
  assert.match(prompt, /let a = 1;/);
});

test("the prompt of the diagnostics carries the model and the endpoint", () => {
  const settings = ai.readSettings(fakeConfig());
  const request = ai.completionRequest(settings, "the prompt");
  assert.equal(request.url, "http://127.0.0.1:8000/v1/chat/completions");
  assert.equal(request.body.model, "helios_llm_v0.2");
  assert.equal(request.body.messages[0].content, "the prompt");
  assert.equal(request.body.stream, false);
});

test("the answer of the endpoint is read", () => {
  assert.equal(
    ai.answerText({ choices: [{ message: { content: "  the answer  " } }] }),
    "the answer"
  );
  assert.equal(ai.answerText({ choices: [{ text: "the answer" }] }), "the answer");
  assert.equal(ai.answerText({ choices: [] }), "");
  assert.equal(ai.answerText(null), "");
});

test("the code of an answer loses its fence", () => {
  assert.equal(ai.extractCode("```helios\nlet x = 1;\n```"), "let x = 1;");
  assert.equal(ai.extractCode("```\nlet x = 1;\n```"), "let x = 1;");
  assert.equal(ai.extractCode("```\r\nlet x = 1;\r\n```"), "let x = 1;");
  assert.equal(ai.extractCode("```helios\nlet x = 1;"), "let x = 1;");
  assert.equal(ai.extractCode("```\nlet x = 1;\n```\n"), "let x = 1;");
  assert.equal(ai.extractCode("let x = 1;"), "let x = 1;");
});

test("cleanCompletion strips fences and stray backticks while preserving indentation", () => {
  assert.equal(
    ai.cleanCompletion("```helios\n    print(\"Bienvenido al curso de Helios.\");\n```"),
    "    print(\"Bienvenido al curso de Helios.\");"
  );
  assert.equal(
    ai.cleanCompletion("```\nprint(\"Hola\");\n```"),
    "print(\"Hola\");"
  );
  assert.equal(
    ai.cleanCompletion("    ```\nprint(\"Hola\");\n    ```"),
    "print(\"Hola\");"
  );
  assert.equal(
    ai.cleanCompletion("    print(\"Hola\");"),
    "    print(\"Hola\");"
  );
});

test("the ghost text cleanly strips markdown fences returned by the model", async () => {
  const transport = fakeTransport("```helios\n    print(\"Bienvenido al curso de Helios.\");\n```");
  const provider = new ai.HeliosInlineCompletionProvider({
    settings: () => ai.readSettings(fakeConfig({ "helios.ai.enabled": true })),
    transport,
    vscode: fakeVscode(),
    debounceMs: 0,
  });
  const items = await provider.provideInlineCompletionItems(
    fakeDocument("fn saludo() {"),
    { line: 0, character: 13 },
    {},
    { isCancellationRequested: false }
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].text, "    print(\"Bienvenido al curso de Helios.\");");
  assert.ok(!items[0].text.includes("```"));
});

// ---------------------------------------------------------------------------
// The providers
// ---------------------------------------------------------------------------

test("the actions of a diagnostic are offered", async () => {
  const provider = new ai.HeliosAICodeActionProvider({
    settings: () => ai.readSettings(fakeConfig({ "helios.ai.enabled": true })),
    transport: fakeTransport(""),
    vscode: fakeVscode(),
  });
  const actions = await provider.provideCodeActions(
    fakeDocument("fn main() {"),
    { start: { line: 3, character: 0 }, end: { line: 3, character: 8 } },
    { diagnostics: [fakeDiagnostic({ code: "E0142" })] }
  );
  assert.equal(actions.length, 2);
  assert.equal(actions[0].title, ai.EXPLAIN_TITLE);
  assert.equal(actions[0].command.command, "helios.ai.explain");
  assert.equal(actions[1].title, ai.APPLY_TITLE);
  assert.equal(actions[1].command.command, "helios.ai.apply");
  assert.match(actions[0].command.arguments[0].prompt, /E0142/);
});

test("the quick fixes of the linter stay when the assistant is on", async () => {
  const base = {
    provideCodeActions: async () => ["the quick fix of the linter"],
  };
  const provider = new ai.HeliosAICodeActionProvider({
    settings: () => ai.readSettings(fakeConfig({ "helios.ai.enabled": true })),
    transport: fakeTransport(""),
    vscode: fakeVscode(),
    base,
  });
  const actions = await provider.provideCodeActions(
    fakeDocument("fn main() {"),
    { start: { line: 3, character: 0 }, end: { line: 3, character: 8 } },
    { diagnostics: [fakeDiagnostic({ code: "E0142" })] }
  );
  assert.equal(actions.length, 3);
  assert.equal(actions[2], "the quick fix of the linter");
});

test("an assistant that is off offers the actions of the linter alone", async () => {
  const base = {
    provideCodeActions: async () => ["the quick fix of the linter"],
  };
  const provider = new ai.HeliosAICodeActionProvider({
    settings: () => ai.readSettings(fakeConfig()),
    transport: fakeTransport(""),
    vscode: fakeVscode(),
    base,
  });
  const actions = await provider.provideCodeActions(
    fakeDocument("fn main() {"),
    { start: { line: 3, character: 0 }, end: { line: 3, character: 8 } },
    { diagnostics: [fakeDiagnostic({ code: "E0142" })] }
  );
  assert.deepEqual(actions, ["the quick fix of the linter"]);
});

test("the incoherence of the units is answered", () => {
  assert.equal(ai.isActionable(fakeDiagnostic({ code: "E0142" })), true);
  assert.equal(ai.isActionable(fakeDiagnostic({ code: "HL001" })), true);
  assert.equal(
    ai.isActionable(
      fakeDiagnostic({ code: "HL005", severity: 1, message: "the binding is never used" })
    ),
    false
  );
  assert.equal(
    ai.isActionable(
      fakeDiagnostic({ code: "W0001", severity: 1, message: "the unit is missing" })
    ),
    true
  );
});

test("the panel of the chat follows the selection of the editor", async () => {
  const posted = [];
  const provider = new ai.HeliosChatViewProvider({
    settings: () => ai.readSettings(fakeConfig({ "helios.ai.enabled": true })),
    transport: fakeTransport("the answer"),
  });
  provider.post = (message) => posted.push(message);
  provider.setSelection("let x = 1;");
  assert.equal(posted[0].type, "selection");
  assert.equal(posted[0].text, "let x = 1;");
  await provider.handle({ type: "explain" });
  const request = provider.transport.requests[0];
  assert.match(request.body.messages[0].content, /let x = 1;/);
});

test("the panel of the chat holds the two gestures", () => {
  const html = ai.chatHtml();
  assert.match(html, /Explicar código seleccionado/);
  assert.match(html, /Refactorizar a Helios canónico/);
  assert.match(html, /acquireVsCodeApi/);
});

test("the chat of an assistant that is off says so", async () => {
  const posted = [];
  const provider = new ai.HeliosChatViewProvider({
    settings: () => ai.readSettings(fakeConfig()),
    transport: fakeTransport("the answer"),
    vscode: fakeVscode(),
  });
  provider.post = (message) => posted.push(message);
  await provider.handle({ type: "ask", question: "what does this do?" });
  assert.equal(posted.length, 1);
  assert.equal(posted[0].type, "notice");
});

test("the chat panel handles toggle gestures", async () => {
  let toggledState = false;
  const provider = new ai.HeliosChatViewProvider({
    settings: () => ai.readSettings(fakeConfig({ "helios.ai.enabled": toggledState })),
    transport: fakeTransport("the answer"),
    onToggle: async () => {
      toggledState = !toggledState;
    },
  });
  await provider.handle({ type: "toggle" });
  assert.equal(toggledState, true);
});

test("the chat panel delegates applyCode and showDiff actions", async () => {
  let applied = null;
  let diffed = null;
  const provider = new ai.HeliosChatViewProvider({
    settings: () => ai.readSettings(fakeConfig({ "helios.ai.enabled": true })),
    transport: fakeTransport("the answer"),
    onApplyCode: async (code, mode) => {
      applied = { code, mode };
    },
    onShowDiff: async (original, modified) => {
      diffed = { original, modified };
    },
  });
  await provider.handle({ type: "applyCode", code: "let y = 2;", mode: "replace" });
  assert.deepEqual(applied, { code: "let y = 2;", mode: "replace" });

  await provider.handle({ type: "showDiff", original: "let x = 1;", modified: "let x = 2;" });
  assert.deepEqual(diffed, { original: "let x = 1;", modified: "let x = 2;" });
});

test("the language setting customizes prompts in Spanish and English", async () => {
  const promptEs = ai.explainSelectionPrompt("fn add() = 1;", "es");
  assert.match(promptEs, /Explica en español/);

  const promptEn = ai.explainSelectionPrompt("fn add() = 1;", "en");
  assert.match(promptEn, /Explain the Helios code below in English/);

  let updatedLang = null;
  const provider = new ai.HeliosChatViewProvider({
    settings: () => ai.readSettings(fakeConfig({ "helios.ai.enabled": true, "helios.ai.language": "en" })),
    transport: fakeTransport("the answer"),
    onSetLanguage: async (lang) => {
      updatedLang = lang;
    },
  });
  await provider.handle({ type: "setLanguage", language: "es" });
  assert.equal(updatedLang, "es");
});

test("the request of the chat carries the structured turns of the conversation", () => {
  const request = ai.chatRequest(
    { model: "helios", endpoint: "http://localhost:8080/v1" },
    "and now?",
    [
      { role: "user", content: "what does this do?" },
      { role: "assistant", content: "it prints a number" },
    ]
  );
  assert.equal(request.body.messages.length, 3);
  assert.deepEqual(request.body.messages[0], {
    role: "user",
    content: "what does this do?",
  });
  assert.deepEqual(request.body.messages[1], {
    role: "assistant",
    content: "it prints a number",
  });
  assert.deepEqual(request.body.messages[2], { role: "user", content: "and now?" });
});

test("the request of the chat with no history carries the question alone", () => {
  const request = ai.chatRequest(
    { model: "helios", endpoint: "http://localhost:8080/v1" },
    "what does this do?",
    []
  );
  assert.equal(request.body.messages.length, 1);
  assert.equal(request.body.messages[0].role, "user");
});

test("the panel remembers the turns of the conversation", async () => {
  const provider = new ai.HeliosChatViewProvider({
    settings: () => ai.readSettings(fakeConfig({ "helios.ai.enabled": true })),
    transport: fakeTransport("the answer"),
  });
  provider.post = () => {};
  await provider.handle({ type: "ask", question: "the first question" });
  await provider.handle({ type: "ask", question: "the second question" });
  const history = provider.history();
  assert.equal(history.length, 4);
  assert.deepEqual(history[0], { role: "user", content: "the first question" });
  assert.deepEqual(history[1], { role: "assistant", content: "the answer" });
  assert.equal(history[2].content, "the second question");
  // The second request carries the first turn.
  assert.equal(provider.transport.requests[1].body.messages.length, 3);
});

test("the window of the conversation slides and forgets the old turns", async () => {
  const provider = new ai.HeliosChatViewProvider({
    settings: () => ai.readSettings(fakeConfig({ "helios.ai.enabled": true })),
    transport: fakeTransport("the answer"),
  });
  provider.post = () => {};
  for (let index = 0; index < ai.MAX_TURNS + 3; index++) {
    await provider.handle({ type: "ask", question: `question ${index}` });
  }
  const history = provider.history();
  assert.equal(history.length, ai.MAX_TURNS * 2);
  assert.equal(history[0].content, "question 3");
  assert.equal(history[history.length - 2].content, `question ${ai.MAX_TURNS + 2}`);
});

test("the clear of the panel forgets the turns of the conversation", async () => {
  const provider = new ai.HeliosChatViewProvider({
    settings: () => ai.readSettings(fakeConfig({ "helios.ai.enabled": true })),
    transport: fakeTransport("the answer"),
  });
  provider.post = () => {};
  await provider.handle({ type: "ask", question: "a question" });
  assert.equal(provider.history().length, 2);
  provider.clearHistory();
  assert.equal(provider.history().length, 0);
});

test("the diff of two texts names the lines that change", () => {
  const script = ai.diffLines("one\ntwo\n", "one\nthree\n");
  assert.deepEqual(script, [
    [" ", "one"],
    ["-", "two"],
    ["+", "three"],
  ]);
  assert.equal(ai.diffText("one\ntwo\n", "one\nthree\n"), "  one\n- two\n+ three");
});

test("the diff of two equal texts is empty", () => {
  assert.deepEqual(ai.diffLines("one\n", "one\n"), [[" ", "one"]]);
});

test("the preview of a repair carries the script and the two texts", () => {
  const preview = ai.repairDiff("let x = 1;\n", "let x = 2;\n");
  assert.equal(preview.original, "let x = 1;\n");
  assert.equal(preview.modified, "let x = 2;\n");
  assert.equal(preview.script.length, 2);
  assert.deepEqual(preview.script[0], ["-", "let x = 1;"]);
  assert.deepEqual(preview.script[1], ["+", "let x = 2;"]);
});

test("the panel shows the preview of a repair with the two gestures", async () => {
  const posted = [];
  const provider = new ai.HeliosChatViewProvider({
    settings: () => ai.readSettings(fakeConfig({ "helios.ai.enabled": true })),
    transport: fakeTransport("the answer"),
  });
  provider.post = (message) => posted.push(message);
  provider.proposeDiff("let x = 1;\n", "let x = 2;\n", "the repair");
  const preview = posted[posted.length - 1];
  assert.equal(preview.type, "diff");
  assert.equal(preview.script.length, 2);
  assert.equal(preview.modified, "let x = 2;\n");
});

test("the panel applies the repair that the reader accepts", async () => {
  let applied = null;
  const provider = new ai.HeliosChatViewProvider({
    settings: () => ai.readSettings(fakeConfig({ "helios.ai.enabled": true })),
    transport: fakeTransport("the answer"),
    onApplyCode: async (code, mode) => {
      applied = { code, mode };
    },
  });
  provider.post = () => {};
  await provider.handle({ type: "acceptDiff", code: "let x = 2;" });
  assert.deepEqual(applied, { code: "let x = 2;", mode: "replace" });
});

test("the panel applies the repair of a diagnostic to the whole program", async () => {
  let applied = null;
  const provider = new ai.HeliosChatViewProvider({
    settings: () => ai.readSettings(fakeConfig({ "helios.ai.enabled": true })),
    transport: fakeTransport("the answer"),
    onApplyCode: async (code, mode) => {
      applied = { code, mode };
    },
  });
  provider.post = () => {};
  provider.proposeDiff("fn main() {}\n", "fn main() { print(1); }\n", "the repair", "file");
  await provider.handle({ type: "acceptDiff", code: "fn main() { print(1); }\n", mode: "file" });
  assert.deepEqual(applied, { code: "fn main() { print(1); }\n", mode: "file" });
});

test("the panel refuses the repair that the reader rejects", async () => {
  const posted = [];
  let applied = null;
  const provider = new ai.HeliosChatViewProvider({
    settings: () => ai.readSettings(fakeConfig({ "helios.ai.enabled": true })),
    transport: fakeTransport("the answer"),
    onApplyCode: async (code) => {
      applied = code;
    },
  });
  provider.post = (message) => posted.push(message);
  await provider.handle({ type: "rejectDiff" });
  assert.equal(applied, null);
  assert.equal(posted[posted.length - 1].type, "notice");
});
