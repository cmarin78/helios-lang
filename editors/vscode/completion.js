// completion.js — the contextual completion of the Helios extension.
//
// The provider answers four questions, and it reads them from the text
// that precedes the cursor:
//
//  1. after `std:` — the modules of the standard library;
//  2. after `std::<module>:` — the rules of that module, with their
//     signature, their effect law and their summary;
//  3. inside `Real<...>` — the units of the platform, with their
//     dimension and their formula;
//  4. anywhere else — the snippets that scaffold the shapes of the
//     language: a struct and its behavior, a nursery of structured
//     concurrency, a non-blocking HTTP server and a match arm with a
//     guard.
//
// The data is read from `data/`, which is generated from the catalogue of
// the command line, the pages of the standard library, the effect law of
// the checker and the registry of the units — the same authorities the
// index of the runtime is generated from.

"use strict";

const vscode = require("vscode");
const catalog = require("./catalog");

/** The kind of every kind of candidate. */
const KINDS = {
  module: vscode.CompletionItemKind.Module,
  function: vscode.CompletionItemKind.Function,
  unit: vscode.CompletionItemKind.Unit,
  snippet: vscode.CompletionItemKind.Snippet,
};

/**
 * The completion provider of the language.
 */
class HeliosCompletionProvider {
  /**
   * The candidates that answer the position of the cursor.
   *
   * @param {vscode.TextDocument} document The document of the editor.
   * @param {vscode.Position} position The position of the cursor.
   * @returns {vscode.CompletionItem[]}
   */
  provideCompletionItems(document, position) {
    const line = document.lineAt(position).text.slice(0, position.character);
    return catalog.complete(line).map((candidate) => {
      const item = new vscode.CompletionItem(candidate.label, KINDS[candidate.kind]);
      item.detail = candidate.detail;
      const documentation = new vscode.MarkdownString(candidate.documentation);
      documentation.isTrusted = false;
      item.documentation = documentation;
      item.insertText = new vscode.SnippetString(candidate.insertText);
      item.filterText = candidate.label;
      item.sortText = (candidate.kind === "function" ? "0:" : "1:") + candidate.label;
      return item;
    });
  }
}

module.exports = { HeliosCompletionProvider };
