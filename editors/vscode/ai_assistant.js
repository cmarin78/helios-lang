// ai_assistant.js — the native copilot of the platform.
//
// The assistant speaks to the **local model** — `helios_llm` — over its
// OpenAI-compatible endpoint, and it does it only when the user turns it
// on: the switch `helios.ai.enabled` is **false** by default, and a
// disabled assistant touches no network, spends no token and costs
// nothing. The switch is in the status bar, and one click turns it on.
//
// The module **never requires `vscode`**: the editor is injected, and
// the assistant is therefore testable in Node, outside the editor.
//
//     node --test editors/vscode/tests/
//
// The module holds four things:
//
//  1. the **switch**: the four settings of the assistant, the text of
//     the status bar, and the toggle that flips the state;
//  2. the **transport**: the request to the endpoint, and the answer of
//     the endpoint read;
//  3. the **providers**: the inline completion — the ghost text —, the
//     code actions of the diagnostics, and the chat of the sidebar;
//  4. the **prompts**: the text sent to the model for a completion, for
//     a diagnostic, for the selected code and for a refactoring.

"use strict";

const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const path = require("path");
const { spawn } = require("child_process");

/** The defaults of the settings of the assistant. */
const DEFAULTS = {
  enabled: false,
  endpoint: "http://127.0.0.1:8000/v1",
  inlineCompletion: true,
  model: "helios_llm_v0.2",
  language: "es",
};

/** The pause of the debounce of the inline completion, in milliseconds. */
const DEBOUNCE_MS = 250;

/** The timeout of a request to the endpoint, in milliseconds. */
const REQUEST_TIMEOUT_MS = 30000;

/** The number of lines of the program that the prompts carry. */
const CONTEXT_LINES = 40;

/**
 * The number of the **turns** the conversation keeps.
 *
 * The window slides: the turns that fall out of it are forgotten, and
 * the prompt of the model never grows without a bound.
 */
const MAX_TURNS = 10;

/** The titles of the two actions of the assistant. */
const EXPLAIN_TITLE = "⚡ Explicar error con Helios-LLM";
const APPLY_TITLE = "⚡ Aplicar sugerencia de Helios-LLM";

/** The two one-click gestures of the chat of the sidebar. */
const EXPLAIN_SELECTION = "Explicar código seleccionado";
const REFACTOR_CANONICAL = "Refactorizar a Helios canónico";

/**
 * The settings of the assistant, read from the configuration.
 *
 * The four keys are `helios.ai.enabled`, `helios.ai.endpoint`,
 * `helios.ai.inlineCompletion` and `helios.ai.model`; a key that is
 * missing, or of the wrong kind, keeps its default.
 *
 * @param {object} config The configuration of the editor: a `get` that
 *   answers the value of a key.
 * @returns {{enabled: boolean, endpoint: string, inlineCompletion: boolean, model: string}}
 *   The settings of the assistant.
 */
function readSettings(config) {
  // The getter is called with the configuration as its receiver: the
  // configuration of the editor is an object, and its methods are its
  // own.
  const get = (key, fallback) =>
    config && typeof config.get === "function" ? config.get(key, fallback) : fallback;
  const enabled = get("helios.ai.enabled", DEFAULTS.enabled);
  const endpoint = get("helios.ai.endpoint", DEFAULTS.endpoint);
  const inline = get("helios.ai.inlineCompletion", DEFAULTS.inlineCompletion);
  const model = get("helios.ai.model", DEFAULTS.model);
  const language = get("helios.ai.language", DEFAULTS.language);
  return {
    enabled: enabled === true,
    endpoint: typeof endpoint === "string" && endpoint.trim() ? endpoint.trim() : DEFAULTS.endpoint,
    inlineCompletion: inline !== false,
    model: typeof model === "string" && model.trim() ? model.trim() : DEFAULTS.model,
    language: language === "en" ? "en" : "es",
  };
}

/**
 * The text of the status bar: the state of the assistant.
 *
 * @param {object} settings The settings of the assistant.
 * @returns {string} The text of the status bar.
 */
function statusText(settings) {
  return settings.enabled ? "$(sparkle) Helios-LLM: ON" : "$(sparkle) Helios-LLM: OFF";
}

/**
 * The state of the assistant after the toggle.
 *
 * @param {object} settings The settings of the assistant.
 * @returns {boolean} The new state.
 */
function toggled(settings) {
  return !settings.enabled;
}

/**
 * The request of a **completion** to the endpoint.
 *
 * @param {object} settings The settings of the assistant.
 * @param {string} prompt The prompt of the completion.
 * @returns {{url: string, body: object}} The request.
 */
function completionRequest(settings, prompt) {
  return {
    url: chatUrl(settings),
    body: {
      model: settings.model,
      messages: [{ role: "user", content: prompt }],
      max_tokens: 256,
      temperature: 0.2,
      stream: false,
    },
  };
}

/**
 * The request of a **chat** to the endpoint.
 *
 * The history is **structured**: every turn of the conversation is a
 * message with its role — the reader or the model — and its content.
 * The request carries the turns that came before, and the question of
 * the reader at the end.
 *
 * @param {object} settings The settings of the assistant.
 * @param {string} prompt The prompt of the question.
 * @param {Array<{role: string, content: string}>} [messages] The turns
 *   that came before.
 * @returns {{url: string, body: object}} The request.
 */
function chatRequest(settings, prompt, messages) {
  const history = Array.isArray(messages)
    ? messages.filter((message) => message && typeof message.content === "string")
    : [];
  return {
    url: chatUrl(settings),
    body: {
      model: settings.model,
      messages: history.concat([{ role: "user", content: prompt }]),
      max_tokens: 512,
      temperature: 0.2,
      stream: false,
    },
  };
}

/**
 * The **lines** of a text, without their terminators.
 *
 * The last line of a text that ends with a newline is the line before
 * the newline: the newline is the delimiter of the lines.
 *
 * @param {string} text The text.
 * @returns {Array<string>} The lines.
 */
function splitLines(text) {
  const lines = String(text === undefined || text === null ? "" : text).split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }
  return lines;
}

/**
 * The **edit script** of two texts: the lines of the difference, each
 * one with its sign — ` ` for a line that stays, `-` for a line that is
 * removed, and `+` for a line that is added.
 *
 * The walk is the dynamic programming of the longest common
 * subsequence: the table of the lengths answers the lines that stay.
 *
 * @param {string} left The first text.
 * @param {string} right The second text.
 * @returns {Array<[string, string]>} The script of the difference.
 */
function diffLines(left, right) {
  const first = splitLines(left);
  const second = splitLines(right);
  const table = [];
  for (let i = 0; i <= first.length; i++) {
    table.push(new Array(second.length + 1).fill(0));
  }
  for (let i = first.length - 1; i >= 0; i--) {
    for (let j = second.length - 1; j >= 0; j--) {
      table[i][j] =
        first[i] === second[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const script = [];
  let i = 0;
  let j = 0;
  while (i < first.length && j < second.length) {
    if (first[i] === second[j]) {
      script.push([" ", first[i]]);
      i++;
      j++;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      // The tie is broken towards the removal: the line that is removed
      // comes before the line that is added.
      script.push(["-", first[i]]);
      i++;
    } else {
      script.push(["+", second[j]]);
      j++;
    }
  }
  while (i < first.length) {
    script.push(["-", first[i]]);
    i++;
  }
  while (j < second.length) {
    script.push(["+", second[j]]);
    j++;
  }
  return script;
}

/**
 * The **diff** of two texts: the lines of the edit script, prefixed by
 * their sign.
 *
 * @param {string} left The first text.
 * @param {string} right The second text.
 * @returns {string} The diff.
 */
function diffText(left, right) {
  return diffLines(left, right)
    .map(([sign, line]) => sign + " " + line)
    .join("\n");
}

/**
 * The **preview** of a repair: the diff of the original and of the
 * repair, and the script that the panel draws.
 *
 * @param {string} original The text before the repair.
 * @param {string} suggested The text of the repair.
 * @returns {{original: string, modified: string, script: Array, text: string}}
 *   The preview.
 */
function repairDiff(original, suggested) {
  const before = String(original === undefined || original === null ? "" : original);
  const after = String(suggested === undefined || suggested === null ? "" : suggested);
  return {
    original: before,
    modified: after,
    script: diffLines(before, after),
    text: diffText(before, after),
  };
}

/**
 * The address of the **chat** of the endpoint.
 *
 * @param {object} settings The settings of the assistant.
 * @returns {string} The address.
 */
function chatUrl(settings) {
  const endpoint = settings.endpoint.replace(/\/+$/, "");
  return `${endpoint}/chat/completions`;
}

/**
 * The text of the answer of the endpoint.
 *
 * The endpoint answers the shape of OpenAI: the text is in the first
 * choice, in the message or in the text of the choice.
 *
 * @param {object} answer The answer of the endpoint.
 * @returns {string} The text of the answer, empty when there is none.
 */
function answerText(answer) {
  return rawText(answer).trim();
}

/**
 * The text of the answer of the endpoint, with its indentation.
 *
 * The ghost text of the inline completion keeps the spaces of the model:
 * the indentation of a line is part of the code of Helios.
 *
 * @param {object} answer The answer of the endpoint.
 * @returns {string} The text of the answer.
 */
function rawText(answer) {
  if (!answer || typeof answer !== "object") return "";
  const choices = Array.isArray(answer.choices) ? answer.choices : [];
  for (const choice of choices) {
    if (!choice || typeof choice !== "object") continue;
    if (choice.message && typeof choice.message.content === "string") {
      return choice.message.content;
    }
    if (typeof choice.text === "string") {
      return choice.text;
    }
  }
  return "";
}

/**
 * The prompt of the **completion**: the model answers the code that
 * follows the cursor.
 *
 * @param {string} before The program before the cursor.
 * @returns {string} The prompt.
 */
function completionPrompt(before) {
  return [
    "You are the copilot of the Helios Programming Language.",
    "Continue the program below. Answer ONLY with raw Helios code. NEVER output markdown code fences, backticks (```), comments, or explanations.",
    "",
    before,
  ].join("\n");
}

/**
 * The prompt of a **diagnostic**: the model explains the error of the
 * checker and proposes the fix.
 *
 * @param {object} diagnostic The diagnostic of the editor.
 * @param {string} source The program the diagnostic points at.
 * @returns {string} The prompt.
 */
function diagnosticPrompt(diagnostic, source) {
  const lines = [
    "You are the copilot of the Helios Programming Language.",
    "Explain the diagnostic of the checker below, and propose the fix in canonical Helios.",
    "",
    `Diagnostic: ${diagnosticCode(diagnostic)}`,
    `Message: ${diagnosticMessage(diagnostic)}`,
  ];
  const place = diagnosticLine(diagnostic);
  if (place !== null) {
    lines.push(`Place: line ${place}`);
  }
  const around = contextAround(source, diagnostic);
  if (around) {
    lines.push("");
    lines.push("The program around the diagnostic:");
    lines.push(around);
  }
  lines.push("");
  lines.push("Answer with the explanation first, then the fixed program.");
  return lines.join("\n");
}

/**
 * The prompt of the **fix**: the model answers the program that is
 * correct, and the editor applies it.
 *
 * @param {object} diagnostic The diagnostic of the editor.
 * @param {string} source The program the diagnostic points at.
 * @returns {string} The prompt.
 */
function fixPrompt(diagnostic, source) {
  return [
    "You are the copilot of the Helios Programming Language.",
    "Rewrite the Helios program below so that the diagnostic of the checker disappears.",
    `The diagnostic: ${diagnosticCode(diagnostic)} — ${diagnosticMessage(diagnostic)}`,
    "Answer ONLY with raw Helios code: never include markdown code fences (no ```), no explanation.",
    "",
    source,
  ].join("\n");
}

/**
 * The code of an answer: the fence of the answer, when it holds one,
 * is removed.
 *
 * @param {string} text The answer of the model.
 * @returns {string} The code of the answer.
 */
function extractCode(text) {
  if (!text) return "";
  let clean = text.trim();
  const fenced = clean.match(/```(?:[a-zA-Z0-9_+-]*)[ \t]*\r?\n([\s\S]*?)```/);
  if (fenced) {
    clean = fenced[1];
  } else {
    const openFenced = clean.match(/^\s*```(?:[a-zA-Z0-9_+-]*)[ \t]*\r?\n([\s\S]*)$/);
    if (openFenced) {
      clean = openFenced[1];
    }
  }
  clean = clean.replace(/^[ \t]*```[a-zA-Z0-9_+-]*[ \t]*\r?\n?/gm, "");
  clean = clean.replace(/^[ \t]*```[ \t]*\r?$/gm, "");
  clean = clean.replace(/`{3,}/g, "");
  return clean.trim();
}

/**
 * Clean inline ghost text completion: strip markdown fences while preserving
 * code indentation, and guarantee that backticks never leak into the editor buffer.
 *
 * @param {string} text The raw text from the model.
 * @returns {string} The cleaned completion string.
 */
function cleanCompletion(text) {
  if (!text) return "";
  let clean = text.replace(/\r\n/g, "\n");
  const fenced = clean.match(/```(?:[a-zA-Z0-9_+-]*)[ \t]*\n([\s\S]*?)```/);
  if (fenced) {
    clean = fenced[1];
  } else {
    const openFenced = clean.match(/^\s*```(?:[a-zA-Z0-9_+-]*)[ \t]*\n([\s\S]*)$/);
    if (openFenced) {
      clean = openFenced[1];
    }
  }
  clean = clean.replace(/^[ \t]*```[a-zA-Z0-9_+-]*[ \t]*\n?/gm, "");
  clean = clean.replace(/^[ \t]*```[ \t]*$/gm, "");
  clean = clean.replace(/`{3,}/g, "");
  return clean.replace(/\s+$/, "");
}

/**
 * The prompt of the **selected code**: the model explains it.
 *
 * @param {string} selection The code the reader selected.
 * @param {string} [language] "es" | "en"
 * @returns {string} The prompt.
 */
function explainSelectionPrompt(selection, language = "es") {
  const intro = language === "en"
    ? "Explain the Helios code below in English: what it computes, what it costs, and what the platform would write instead."
    : "Explica en español el siguiente código de Helios: qué calcula, cuál es su costo y cómo se escribiría canónicamente en la plataforma.";
  return [
    "You are the copilot of the Helios Programming Language.",
    intro,
    "",
    selection,
  ].join("\n");
}

/**
 * The prompt of the **refactoring**: the model rewrites the code in
 * canonical Helios.
 *
 * @param {string} selection The code the reader selected.
 * @param {string} [language] "es" | "en"
 * @returns {string} The prompt.
 */
function refactorPrompt(selection, language = "es") {
  const intro = language === "en"
    ? "Rewrite the Helios code below in canonical Helios: the rules of the platform, the units on the quantities, and the idioms of the standard library.\nAnswer with the rewritten program only: no fence, no explanation."
    : "Reescribe el código Helios en Helios canónico: las reglas de la plataforma, las unidades físicas sobre las cantidades y los modismos de la biblioteca estándar.\nResponde únicamente con el programa reescrito: sin cercas de código ni explicaciones adicionales.";
  return [
    "You are the copilot of the Helios Programming Language.",
    intro,
    "",
    selection,
  ].join("\n");
}

/**
 * The prompt of a **question** of the chat.
 *
 * @param {string} question The question of the reader.
 * @param {string} selection The code the reader selected, when there is one.
 * @param {string} [language] "es" | "en"
 * @returns {string} The prompt.
 */
function chatPrompt(question, selection, language = "es") {
  const intro = language === "en"
    ? "Answer about the program of the reader in English: the rules of the platform, the units, and the standard library."
    : "Responde sobre el programa del lector en español: las reglas de la plataforma, el sistema de unidades y la biblioteca estándar.";
  const lines = [
    "You are the copilot of the Helios Programming Language.",
    intro,
  ];
  if (selection && selection.trim()) {
    lines.push("");
    lines.push(language === "en" ? "The selected code:" : "Código seleccionado:");
    lines.push(selection);
  }
  lines.push("");
  lines.push(language === "en" ? `The question: ${question}` : `Pregunta: ${question}`);
  return lines.join("\n");
}

/**
 * The code of a diagnostic, as a string.
 *
 * @param {object} diagnostic The diagnostic of the editor.
 * @returns {string} The code, empty when the diagnostic has none.
 */
function diagnosticCode(diagnostic) {
  if (!diagnostic || diagnostic.code === undefined || diagnostic.code === null) return "";
  if (typeof diagnostic.code === "object") {
    return String(diagnostic.code.value || "");
  }
  return String(diagnostic.code);
}

/**
 * The message of a diagnostic, as a string.
 *
 * @param {object} diagnostic The diagnostic of the editor.
 * @returns {string} The message.
 */
function diagnosticMessage(diagnostic) {
  if (!diagnostic) return "";
  return String(diagnostic.message || "");
}

/**
 * The line a diagnostic points at.
 *
 * @param {object} diagnostic The diagnostic of the editor.
 * @returns {number|null} The line, counted from one; null when the
 *   diagnostic has no place.
 */
function diagnosticLine(diagnostic) {
  if (!diagnostic || !diagnostic.range) return null;
  const start = diagnostic.range.start;
  if (!start || typeof start.line !== "number") return null;
  return start.line + 1;
}

/**
 * Whether a diagnostic is one the assistant answers.
 *
 * Two kinds of diagnostic are answered: the **errors** of the checker —
 * their code is an `E` and their digits — and the **incoherences of the
 * units**, the rule `HL001` of the linter and the messages that speak
 * of a dimension or of a unit.
 *
 * @param {object} diagnostic The diagnostic of the editor.
 * @returns {boolean} True when the assistant answers the diagnostic.
 */
function isActionable(diagnostic) {
  if (!diagnostic) return false;
  const code = diagnosticCode(diagnostic);
  if (/^E\d+/.test(code)) return true;
  if (code === "HL001") return true;
  // The severity of the editor: zero is an error.
  if (diagnostic.severity === 0) return true;
  return /dimension|unit|incoheren/i.test(diagnosticMessage(diagnostic));
}

/**
 * The lines of the program around a diagnostic.
 *
 * @param {string} source The program.
 * @param {object} diagnostic The diagnostic of the editor.
 * @returns {string} The lines around the diagnostic, empty when there
 *   are none.
 */
function contextAround(source, diagnostic) {
  if (!source) return "";
  const lines = source.split("\n");
  const line = diagnosticLine(diagnostic);
  if (line === null || lines.length === 0) return "";
  const first = Math.max(0, line - 1 - 3);
  const last = Math.min(lines.length, line + 3);
  return lines.slice(first, last).join("\n");
}

/**
 * The lines of the program before the cursor.
 *
 * @param {string} source The program.
 * @param {number} line The line of the cursor, counted from zero.
 * @returns {string} The lines before the cursor.
 */
function linesBefore(source, line) {
  if (!source) return "";
  const lines = source.split("\n");
  const last = Math.max(0, Math.min(lines.length, line));
  return lines.slice(Math.max(0, last - CONTEXT_LINES), last).join("\n");
}

/**
 * Send a request to the endpoint and read its answer.
 *
 * The transport is the default one: an HTTP POST of a JSON body, and
 * the JSON of the answer.
 *
 * @param {{url: string, body: object}} request The request.
 * @param {object} options The options: the timeout, in milliseconds.
 * @returns {Promise<object>} The answer of the endpoint.
 */
function postJson(request, options) {
  const timeout = (options && options.timeoutMs) || REQUEST_TIMEOUT_MS;
  const body = JSON.stringify(request.body);
  const url = new URL(request.url);
  const agent = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const call = agent.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || (url.protocol === "https:" ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method: "POST",
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(body),
        },
      },
      (response) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          const status = response.statusCode || 0;
          if (status >= 400) {
            reject(new Error(`the endpoint answered ${status}`));
            return;
          }
          try {
            resolve(JSON.parse(text));
          } catch (_) {
            reject(new Error("the answer of the endpoint is not JSON"));
          }
        });
      }
    );
    call.setTimeout(timeout, () => {
      call.destroy(new Error("the endpoint did not answer"));
    });
    call.on("error", reject);
    call.write(body);
    call.end();
  });
}

/**
 * The command that starts the local server of the model.
 *
 * The server is the `helios_llm` of the repository: the OpenAI
 * compatible endpoint of the model.
 *
 * @param {string} extensionPath The path of the extension.
 * @returns {{command: string, args: string[]}} The command.
 */
function serverCommand(extensionPath) {
  const script = path.join(extensionPath, "..", "..", "helios_llm", "server", "openai_api.py");
  return { command: "python3", args: [script] };
}

/**
 * The **inline completion** of the assistant: the ghost text.
 *
 * The provider is registered for the language `helios` and for the cells
 * of the notebooks. A disabled assistant answers `null` at once, and it
 * touches no network.
 */
class HeliosInlineCompletionProvider {
  /**
   * A provider of the ghost text.
   *
   * @param {object} options The options: the `settings` that read the
   *   configuration, the `transport` that sends the requests, the
   *   `vscode` of the editor, and the pause of the debounce.
   */
  constructor(options) {
    const opts = options || {};
    this.settings = opts.settings || (() => readSettings(null));
    this.transport = opts.transport || { post: postJson };
    this.vscode = opts.vscode;
    this.debounceMs = typeof opts.debounceMs === "number" ? opts.debounceMs : DEBOUNCE_MS;
  }

  /**
   * The ghost text of the cursor.
   *
   * @param {vscode.TextDocument} document The document of the editor.
   * @param {vscode.Position} position The position of the cursor.
   * @param {object} context The context of the request.
   * @param {object} token The token of the cancellation.
   * @returns {Promise<vscode.InlineCompletionItem[]|null>} The ghost text,
   *   or `null` when there is none.
   */
  async provideInlineCompletionItems(document, position, context, token) {
    const settings = this.settings();
    if (!settings.enabled || !settings.inlineCompletion) return null;
    const source = document.getText();
    const before = linesBefore(source, position.line);
    await this.pause(token);
    if (token && token.isCancellationRequested) return null;
    let answer;
    try {
      answer = await this.transport.post(completionRequest(settings, completionPrompt(before)));
    } catch (_) {
      return null;
    }
    // The ghost text keeps the indentation of the model: the spaces of a
    // line are part of the code of Helios, but markdown fences must never leak.
    const text = cleanCompletion(rawText(answer));
    if (!text.trim()) return null;
    const range = new this.vscode.Range(position, position);
    return [new this.vscode.InlineCompletionItem(text, range)];
  }

  /**
   * The pause of the debounce: the editor asks again and again while the
   * reader types, and the model answers once the reader rests.
   *
   * @param {object} token The token of the cancellation.
   * @returns {Promise<void>} The promise of the pause.
   */
  pause(token) {
    if (this.debounceMs <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        clearTimeout(timer);
        resolve();
      }, this.debounceMs);
      if (token && typeof token.onCancellationRequested === "function") {
        token.onCancellationRequested(() => {
          clearTimeout(timer);
          resolve();
        });
      }
    });
  }
}

/**
 * The **code actions** of the assistant: the explanation of an error and
 * the suggestion of the model, applied to the editor.
 */
class HeliosAICodeActionProvider {
  /**
   * A provider of the actions of the assistant.
   *
   * The actions are **commands**: the model is asked when the reader
   * picks the action, and not before.
   *
   * @param {object} options The options: the `settings` that read the
   *   configuration, the `vscode` of the editor, and the `base`
   *   provider of the quick fixes of the linter.
   */
  constructor(options) {
    const opts = options || {};
    this.settings = opts.settings || (() => readSettings(null));
    this.vscode = opts.vscode;
    this.base = opts.base || null;
  }

  /**
   * The actions of the range of the cursor.
   *
   * @param {vscode.TextDocument} document The document of the editor.
   * @param {vscode.Range} range The range of the cursor.
   * @param {object} context The context of the request: the
   *   diagnostics of the range.
   * @returns {Promise<vscode.CodeAction[]>} The actions.
   */
  async provideCodeActions(document, range, context) {
    const settings = this.settings();
    // The quick fixes of the linter are always there: the assistant
    // enriches them, it never replaces them.
    const base = this.base ? await this.base.provideCodeActions(document, range, context) : [];
    if (!settings.enabled) return base;
    const diagnostics = (context && context.diagnostics) || [];
    const actions = [];
    for (const diagnostic of diagnostics) {
      if (!isActionable(diagnostic)) continue;
      actions.push(this.explainAction(document, diagnostic));
      actions.push(this.applyAction(document, diagnostic));
    }
    return actions.concat(base);
  }

  /**
   * The action that **explains** a diagnostic.
   *
   * @param {vscode.TextDocument} document The document of the editor.
   * @param {object} diagnostic The diagnostic of the editor.
   * @returns {vscode.CodeAction} The action.
   */
  explainAction(document, diagnostic) {
    const action = new this.vscode.CodeAction(EXPLAIN_TITLE, this.vscode.CodeActionKind.QuickFix);
    action.command = {
      command: "helios.ai.explain",
      title: EXPLAIN_TITLE,
      arguments: [this.payload(document, diagnostic)],
    };
    return action;
  }

  /**
   * The action that **applies** the suggestion of the model.
   *
   * @param {vscode.TextDocument} document The document of the editor.
   * @param {object} diagnostic The diagnostic of the editor.
   * @returns {vscode.CodeAction} The action.
   */
  applyAction(document, diagnostic) {
    const action = new this.vscode.CodeAction(APPLY_TITLE, this.vscode.CodeActionKind.QuickFix);
    action.command = {
      command: "helios.ai.apply",
      title: APPLY_TITLE,
      arguments: [this.payload(document, diagnostic)],
    };
    return action;
  }

  /**
   * The payload of an action: what the command needs to ask the model.
   *
   * @param {vscode.TextDocument} document The document of the editor.
   * @param {object} diagnostic The diagnostic of the editor.
   * @returns {{uri: string, code: string, message: string, prompt: string}}
   *   The payload.
   */
  payload(document, diagnostic) {
    const source = document.getText();
    return {
      uri: document.uri ? document.uri.toString() : "",
      code: diagnosticCode(diagnostic),
      message: diagnosticMessage(diagnostic),
      prompt: diagnosticPrompt(diagnostic, source),
    };
  }
}

/**
 * The **chat** of the assistant: the panel of the sidebar.
 *
 * The panel chats with the model, and it holds the two one-click
 * gestures: the explanation of the selected code and the refactoring to
 * canonical Helios.
 */
class HeliosChatViewProvider {
  /**
   * The provider of the panel.
   *
   * @param {object} options The options: the `settings` that read the
   *   configuration and the `transport` that sends the requests.
   */
  constructor(options) {
    const opts = options || {};
    this.settings = opts.settings || (() => readSettings(null));
    this.transport = opts.transport || { post: postJson };
    this.onToggle = opts.onToggle || null;
    this.onApplyCode = opts.onApplyCode || null;
    this.onShowDiff = opts.onShowDiff || null;
    this.onSetLanguage = opts.onSetLanguage || null;
    this.messages = [];
    this.selection = "";
    this.view = null;
  }

  /**
   * The **turns** of the conversation, in order.
   *
   * Every turn is a message with its role — the reader or the model —
   * and its content. The window slides: the turns that fall out of it
   * are forgotten.
   *
   * @returns {Array<{role: string, content: string}>} The turns.
   */
  history() {
    return this.messages.slice();
  }

  /**
   * **Forget** the turns of the conversation.
   *
   * @returns {void}
   */
  clearHistory() {
    this.messages = [];
  }

  /**
   * **Remember** a turn of the conversation.
   *
   * The question of the reader and the answer of the model are the two
   * messages of the turn, and the window of the conversation slides when
   * it is full.
   *
   * @param {string} question The question of the reader.
   * @param {string} answer The answer of the model.
   * @returns {void}
   */
  pushHistory(question, answer) {
    this.messages.push({ role: "user", content: question || "" });
    this.messages.push({ role: "assistant", content: answer || "" });
    const limit = MAX_TURNS * 2;
    if (this.messages.length > limit) {
      this.messages = this.messages.slice(this.messages.length - limit);
    }
  }

  /**
   * Refresh the state text in the panel.
   *
   * @returns {void}
   */
  refresh() {
    const text = statusText(this.settings()).replace("$(sparkle)", "✨");
    this.post({
      type: "state",
      text,
      enabled: this.settings().enabled,
      language: this.settings().language || "es",
    });
  }

  /**
   * The selection of the editor: the panel sends it to the reader, and
   * the two gestures work on it.
   *
   * @param {string} text The text the reader selected.
   * @returns {void}
   */
  setSelection(text) {
    this.selection = text || "";
    this.post({ type: "selection", text: this.selection });
  }

  /**
   * The panel of the sidebar.
   *
   * @param {vscode.WebviewView} view The view of the panel.
   * @returns {void}
   */
  resolveWebviewView(view) {
    this.view = view;
    view.webview.options = { enableScripts: true };
    view.webview.html = chatHtml();
    view.webview.onDidReceiveMessage((message) => {
      this.handle(message);
    });
    this.refresh();
  }

  /**
   * The answer of the panel to a gesture of the reader.
   *
   * @param {object} message The message of the panel.
   * @returns {Promise<void>} The promise of the answer.
   */
  async handle(message) {
    if (!message || typeof message !== "object") return;
    if (message.type === "toggle") {
      if (typeof this.onToggle === "function") {
        await this.onToggle();
      }
      return;
    }
    if (message.type === "setLanguage") {
      if (typeof this.onSetLanguage === "function") {
        await this.onSetLanguage(message.language);
      }
      return;
    }
    if (message.type === "clear") {
      this.clearHistory();
      this.post({ type: "clear" });
      return;
    }
    if (message.type === "acceptDiff") {
      // The reader accepts the repair: the code of the diff is the code
      // that the editor takes.
      if (typeof this.onApplyCode === "function") {
        await this.onApplyCode(message.code || "", message.mode || "replace");
      }
      this.post({ type: "notice", text: "the repair was applied" });
      return;
    }
    if (message.type === "rejectDiff") {
      this.post({ type: "notice", text: "the repair was rejected" });
      return;
    }
    if (message.type === "applyCode") {
      if (typeof this.onApplyCode === "function") {
        await this.onApplyCode(message.code, message.mode || "replace");
      }
      return;
    }
    if (message.type === "showDiff") {
      if (typeof this.onShowDiff === "function") {
        await this.onShowDiff(message.original || this.selection, message.modified || message.code);
      }
      return;
    }
    const settings = this.settings();
    if (message.type === "state") {
      this.refresh();
      return;
    }
    if (!settings.enabled) {
      this.post({ type: "notice", text: "the assistant is off: turn it on in the status bar or with the button above" });
      return;
    }
    const lang = message.language || settings.language || "es";
    if (message.type === "explain") {
      const sel = message.selection || this.selection;
      await this.ask(explainSelectionPrompt(sel, lang), { gesture: "explain", selection: sel });
      return;
    }
    if (message.type === "refactor") {
      const sel = message.selection || this.selection;
      await this.ask(refactorPrompt(sel, lang), { gesture: "refactor", selection: sel });
      return;
    }
    if (message.type === "ask") {
      const sel = message.selection || this.selection;
      const question = message.question || "";
      await this.ask(chatPrompt(question, sel, lang), {
        gesture: "ask",
        selection: sel,
        question,
      });
    }
  }

  /**
   * Ask the model, and show its answer in the panel.
   *
   * @param {string} prompt The prompt of the question.
   * @param {object} [options] Context options for the prompt.
   * @returns {Promise<string>} The answer of the model.
   */
  async ask(prompt, options = {}) {
    const settings = this.settings();
    this.post({ type: "pending", text: "the model is thinking…" });
    let answer;
    try {
      answer = await this.transport.post(chatRequest(settings, prompt, this.messages));
    } catch (error) {
      this.post({ type: "notice", text: `the model did not answer: ${error.message}` });
      return "";
    }
    const text = answerText(answer);
    if (text) {
      // The turn of the conversation is the question of the reader and
      // the answer of the model — not the prompt that carries them.
      this.pushHistory(options.question || prompt, text);
      this.post({
        type: "answer",
        text,
        gesture: options.gesture || null,
        selection: options.selection || this.selection || null,
      });
    }
    return text;
  }

  /**
   * Show the **preview** of a repair in the panel: the diff of the
   * original and of the repair, and the two gestures that accept it or
   * reject it.
   *
   * @param {string} original The text before the repair.
   * @param {string} modified The text of the repair.
   * @param {string} [title] The title of the preview.
   * @returns {object} The preview.
   */
  proposeDiff(original, modified, title, mode) {
    const preview = repairDiff(original, modified);
    this.post({
      type: "diff",
      title: title || "🔍 La reparación propuesta",
      original: preview.original,
      modified: preview.modified,
      script: preview.script,
      text: preview.text,
      mode: mode || "replace",
    });
    return preview;
  }

  /**
   * Send a message to the panel.
   *
   * @param {object} message The message.
   * @returns {void}
   */
  post(message) {
    if (this.view && this.view.webview) {
      this.view.webview.postMessage(message);
    }
  }
}

/**
 * The **switch** of the assistant: the state, the status bar, and the
 * server of the local model.
 */
class HeliosAiController {
  /**
   * The controller of the assistant.
   *
   * @param {object} options The options: the `config` of the editor, the
   *   `status` of the status bar, the `vscode` of the editor, the
   *   `extensionPath`, and the `spawn` of the process.
   */
  constructor(options) {
    const opts = options || {};
    this.config = opts.config || null;
    this.status = opts.status || null;
    this.vscode = opts.vscode;
    this.extensionPath = opts.extensionPath || "";
    this.spawn = opts.spawn || spawn;
    this.onToggle = opts.onToggle || null;
    this.process = null;
  }

  /**
   * The active configuration of the editor.
   *
   * Re-queries the editor if possible so that changes are immediately visible.
   *
   * @returns {object} The configuration.
   */
  getConfig() {
    if (typeof this.config === "function") {
      return this.config();
    }
    if (this.vscode && this.vscode.workspace && typeof this.vscode.workspace.getConfiguration === "function") {
      return this.vscode.workspace.getConfiguration();
    }
    return this.config;
  }

  /**
   * The settings of the assistant.
   *
   * @returns {object} The settings.
   */
  settings() {
    return readSettings(this.getConfig());
  }

  /**
   * The text of the status bar, for the current state.
   *
   * @returns {string} The text.
   */
  text() {
    return statusText(this.settings());
  }

  /**
   * Show the state of the assistant in the status bar.
   *
   * @returns {string} The text of the status bar.
   */
  refresh() {
    const text = this.text();
    if (this.status) {
      this.status.text = text;
      if (typeof this.status.show === "function") this.status.show();
    }
    return text;
  }

  /**
   * Turn the assistant on, or off.
   *
   * @returns {Promise<boolean>} The new state.
   */
  async toggle() {
    const current = this.settings();
    const next = toggled(current);
    const cfg = this.getConfig();
    if (cfg && typeof cfg.update === "function") {
      const target =
        this.vscode && this.vscode.ConfigurationTarget
          ? this.vscode.ConfigurationTarget.Global
          : true;
      await cfg.update("helios.ai.enabled", next, target);
    }
    this.refresh();
    if (typeof this.onToggle === "function") {
      this.onToggle(next);
    }
    return next;
  }

  /**
   * Start the local server of the model.
   *
   * @returns {Promise<object|null>} The process of the server, null when
   *   it is already running.
   */
  async startServer() {
    if (this.process) return null;
    const command = serverCommand(this.extensionPath);
    this.process = this.spawn(command.command, command.args, { stdio: "ignore" });
    if (this.process && typeof this.process.on === "function") {
      this.process.on("error", () => {
        this.process = null;
      });
    }
    return this.process;
  }

  /**
   * Stop the local server of the model.
   *
   * @returns {boolean} True when a server was running.
   */
  stopServer() {
    if (!this.process) return false;
    if (typeof this.process.kill === "function") this.process.kill();
    this.process = null;
    return true;
  }
}

/**
 * The script of the chat webview, loaded from chat_webview.js.
 *
 * @returns {string} The script.
 */
function chatScript() {
  const file = path.join(__dirname, "chat_webview.js");
  try {
    return fs.readFileSync(file, "utf8");
  } catch (_e) {
    return "";
  }
}

/**
 * The HTML of the panel of the chat.
 *
 * The panel holds the question, the answer, and the two one-click
 * gestures.
 *
 * @returns {string} The HTML of the panel.
 */
function chatHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Helios Copilot</title>
<style>
  :root {
    --copilot-bg: var(--vscode-sideBar-background, #1e1e2e);
    --copilot-fg: var(--vscode-sideBar-foreground, #cdd6f4);
    --card-bg: var(--vscode-editor-background, #181825);
    --border: var(--vscode-widget-border, rgba(255, 255, 255, 0.1));
    --accent: var(--vscode-button-background, #3b82f6);
    --accent-hover: var(--vscode-button-hoverBackground, #2563eb);
    --code-bg: var(--vscode-textCodeBlock-background, #11111b);
  }
  body {
    font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto);
    color: var(--copilot-fg);
    background-color: var(--copilot-bg);
    margin: 0;
    padding: 10px;
    display: flex;
    flex-direction: column;
    height: 100vh;
    box-sizing: border-box;
  }
  #header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--border);
    margin-bottom: 8px;
  }
  #state-badge {
    font-size: 0.85em;
    font-weight: 600;
    padding: 2px 6px;
    border-radius: 4px;
    background: var(--card-bg);
    border: 1px solid var(--border);
  }
  #selection-indicator {
    display: none;
    font-size: 0.8em;
    padding: 4px 8px;
    margin-bottom: 8px;
    border-radius: 4px;
    background: rgba(59, 130, 246, 0.15);
    color: var(--vscode-textLink-foreground, #6ea8fe);
    border: 1px solid rgba(59, 130, 246, 0.3);
  }
  #chat-stream {
    flex: 1;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding-right: 4px;
    margin-bottom: 8px;
  }
  .msg-card {
    padding: 8px 10px;
    border-radius: 6px;
    font-size: 0.9em;
    line-height: 1.45;
    background: var(--card-bg);
    border: 1px solid var(--border);
  }
  .msg-user {
    border-left: 3px solid var(--accent);
  }
  .msg-assistant {
    border-left: 3px solid #10b981;
  }
  .msg-title {
    font-size: 0.75em;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-bottom: 4px;
    opacity: 0.7;
  }
  .msg-body {
    word-break: break-word;
  }
  .msg-pending {
    font-style: italic;
    opacity: 0.8;
    color: #eab308;
    animation: pulse 1.5s infinite;
  }
  .msg-notice {
    color: #f87171;
    background: rgba(239, 68, 68, 0.1);
  }
  @keyframes pulse {
    0%, 100% { opacity: 0.6; }
    50% { opacity: 1; }
  }
  /* Code blocks with actions */
  .code-container {
    margin: 8px 0;
    border-radius: 6px;
    border: 1px solid var(--border);
    overflow: hidden;
    background: var(--code-bg);
  }
  .code-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: rgba(255, 255, 255, 0.04);
    padding: 3px 8px;
    font-size: 0.75em;
    border-bottom: 1px solid var(--border);
  }
  .code-lang {
    font-weight: 600;
    color: #a6adc8;
  }
  .code-actions {
    display: flex;
    gap: 4px;
  }
  .code-actions button {
    background: transparent;
    color: var(--copilot-fg);
    border: 1px solid var(--border);
    border-radius: 3px;
    padding: 2px 6px;
    font-size: 0.75em;
    cursor: pointer;
  }
  .code-actions button:hover {
    background: var(--accent);
    color: #ffffff;
  }
  pre {
    margin: 0;
    padding: 8px;
    overflow-x: auto;
    font-family: var(--vscode-editor-font-family, "JetBrains Mono", Consolas, monospace);
    font-size: 0.85em;
    line-height: 1.4;
  }
  code.inline {
    background: rgba(255, 255, 255, 0.1);
    padding: 2px 4px;
    border-radius: 3px;
    font-family: var(--vscode-editor-font-family, monospace);
    font-size: 0.9em;
  }
  /* Syntax token colors */
  .token-kw { color: #c586c0; font-weight: 600; }
  .token-effect { color: #4ec9b0; font-weight: 600; }
  .token-type { color: #4fc1ff; }
  .token-str { color: #ce9178; }
  .token-num { color: #b5cea8; }
  .token-comment { color: #6a9955; font-style: italic; }
  .token-fn { color: #dcdcaa; }
  /* Controls */
  #input-box {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  textarea {
    width: 100%;
    box-sizing: border-box;
    min-height: 55px;
    max-height: 120px;
    padding: 6px 8px;
    border-radius: 4px;
    border: 1px solid var(--border);
    background: var(--vscode-input-background, #11111b);
    color: var(--vscode-input-foreground, #cdd6f4);
    font-family: inherit;
    font-size: 0.9em;
    resize: vertical;
  }
  textarea:focus {
    outline: 1px solid var(--accent);
  }
  .btn-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  button.action-btn {
    background: var(--vscode-button-secondaryBackground, rgba(255, 255, 255, 0.08));
    color: var(--vscode-button-secondaryForeground, var(--copilot-fg));
    border: 1px solid var(--border);
    border-radius: 4px;
    padding: 4px 8px;
    font-size: 0.8em;
    cursor: pointer;
    font-family: inherit;
  }
  button.action-btn:hover {
    background: var(--vscode-button-secondaryHoverBackground, rgba(255, 255, 255, 0.15));
  }
  button.primary-btn {
    background: var(--accent);
    color: #ffffff;
    border: none;
    font-weight: 600;
  }
  button.primary-btn:hover {
    background: var(--accent-hover);
  }
</style>
</head>
<body>
<div id="header">
  <span id="state-badge">✨ Helios-LLM: OFF</span>
  <div style="display:flex;gap:4px;align-items:center;">
    <select id="lang-select" class="action-btn" title="Idioma de respuesta / Response language" style="padding:3px 6px;">
      <option value="es">ES</option>
      <option value="en">EN</option>
    </select>
    <button id="toggle" class="action-btn">Switch ON/OFF</button>
    <button id="clear" class="action-btn" title="Clear chat history">Clear</button>
  </div>
</div>
<div id="selection-indicator">📌 0 lines selected in editor</div>
<div id="chat-stream"></div>
<div id="input-box">
  <textarea id="question" placeholder="Ask about the program of the reader… (Ctrl+Enter to send)"></textarea>
  <div class="btn-bar">
    <button id="send" class="action-btn primary-btn">Send</button>
    <button id="explain" class="action-btn">${EXPLAIN_SELECTION}</button>
    <button id="refactor" class="action-btn">${REFACTOR_CANONICAL}</button>
  </div>
</div>
<script>
${chatScript()}
</script>
</body>
</html>`;
}

module.exports = {
  APPLY_TITLE,
  CONTEXT_LINES,
  DEBOUNCE_MS,
  DEFAULTS,
  MAX_TURNS,
  EXPLAIN_SELECTION,
  EXPLAIN_TITLE,
  REFACTOR_CANONICAL,
  HeliosAICodeActionProvider,
  HeliosAiController,
  HeliosChatViewProvider,
  HeliosInlineCompletionProvider,
  answerText,
  chatHtml,
  chatPrompt,
  chatRequest,
  cleanCompletion,
  diffLines,
  diffText,
  completionPrompt,
  completionRequest,
  contextAround,
  diagnosticCode,
  diagnosticLine,
  diagnosticMessage,
  diagnosticPrompt,
  explainSelectionPrompt,
  extractCode,
  fixPrompt,
  isActionable,
  linesBefore,
  postJson,
  rawText,
  readSettings,
  refactorPrompt,
  repairDiff,
  serverCommand,
  statusText,
  toggled,
};
