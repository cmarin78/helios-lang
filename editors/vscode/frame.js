// frame.js — the columnar frames of the platform, and their rendering.
//
// The frames of the platform — the answer of a query of `std::sql`, the
// table of a `std::dataframe` — reach the editor as **text**: the
// platform prints a fixed-width table, and the notebook shows it as a
// block of monospaced text.
//
// This module reads that table and renders it as a **table**: the columns
// with their alignment, the rows with their counter, and the shading
// that separates them.
//
// The module never requires `vscode`, so the tests of the rendering run
// outside the editor.

"use strict";

// The line that separates the header of a table from its rows.
const SEPARATOR = /^-{3,}$/;

// The cells of a table are separated by two spaces or more: the platform
// pads every cell to its width, and the padding is the separator.
const CELLS = /\s{2,}/;

// A value of a number: the sign, the digits, the fraction and the
// exponent.
const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

/**
 * The cells of a line of a table.
 *
 * @param {string} line The line of the table.
 * @returns {string[]}
 */
function splitCells(line) {
  const trimmed = line.trim();
  if (!trimmed) return [];
  return trimmed
    .split(CELLS)
    .map((cell) => cell.trim())
    .filter((cell) => cell.length > 0);
}

/**
 * True when the cell holds a number.
 *
 * @param {string} cell The cell of the table.
 * @returns {boolean}
 */
function isNumber(cell) {
  return NUMBER.test(cell.trim());
}

/**
 * The alignment of a column: the numbers are aligned to the right, the
 * texts to the left.
 *
 * @param {string[]} rows The rows of the table.
 * @param {number} index The index of the column.
 * @returns {string} `right` or `left`.
 */
function alignmentOf(rows, index) {
  let numbers = 0;
  let values = 0;
  for (const row of rows) {
    const cell = row[index];
    if (cell === undefined || cell.trim() === "") continue;
    values += 1;
    if (isNumber(cell)) numbers += 1;
  }
  return values > 0 && numbers === values ? "right" : "left";
}

/**
 * The frame of a text, when the text holds one.
 *
 * A frame is a header, the line of dashes that separates it from its
 * rows, and the rows themselves. Every row must carry as many cells as
 * the header, or the table ends there.
 *
 * @param {string} text The text the program printed.
 * @returns {{columns: string[], rows: string[][]}|null}
 */
function detectFrame(text) {
  if (typeof text !== "string" || !text.trim()) return null;
  const lines = text.replace(/\r\n/g, "\n").split("\n");

  for (let index = 0; index + 1 < lines.length; index++) {
    if (!SEPARATOR.test(lines[index + 1].trim())) continue;

    const columns = splitCells(lines[index]);
    if (columns.length < 2) continue;

    const rows = [];
    for (let row = index + 2; row < lines.length; row++) {
      const cells = splitCells(lines[row]);
      if (cells.length !== columns.length) break;
      rows.push(cells);
    }
    if (!rows.length) continue;

    return { columns, rows };
  }
  return null;
}

/**
 * The HTML of a frame: the table of its columns and of its rows.
 *
 * @param {{columns: string[], rows: string[][]}} frame The frame.
 * @returns {string}
 */
function renderFrame(frame) {
  const alignments = frame.columns.map((_, index) => alignmentOf(frame.rows, index));
  const head = frame.columns
    .map(
      (column, index) =>
        `<th style="text-align:${alignments[index]};padding:2px 8px;font-weight:600;">${escapeHtml(
          column
        )}</th>`
    )
    .join("");

  const body = frame.rows
    .map((row, index) => {
      const shade =
        index % 2 === 0 ? "background-color:rgba(127,127,127,0.10);" : "";
      const counter = `<td style="text-align:right;padding:2px 8px;opacity:0.6;">${index + 1}</td>`;
      const cells = row
        .map(
          (cell, column) =>
            `<td style="text-align:${alignments[column]};padding:2px 8px;">${escapeHtml(cell)}</td>`
        )
        .join("");
      return `<tr style="${shade}">${counter}${cells}</tr>`;
    })
    .join("");

  return (
    '<table style="border-collapse:collapse;font-family:var(--vscode-editor-font-family,monospace);' +
    'font-size:12px;margin:4px 0;border:1px solid var(--vscode-editorWidget-border,#8888);">' +
    `<thead><tr style="border-bottom:1px solid var(--vscode-editorWidget-border,#8888);">` +
    `<th style="text-align:right;padding:2px 8px;font-weight:600;opacity:0.6;">#</th>${head}</tr></thead>` +
    `<tbody>${body}</tbody>` +
    "</table>"
  );
}

/**
 * The HTML of a frame, when the text holds one.
 *
 * @param {string} text The text the program printed.
 * @returns {string|null}
 */
function renderFrameOf(text) {
  const frame = detectFrame(text);
  return frame ? renderFrame(frame) : null;
}

/**
 * Escape the characters of a cell that the HTML must not carry.
 *
 * @param {string} value The value of the cell.
 * @returns {string}
 */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

module.exports = {
  splitCells,
  isNumber,
  alignmentOf,
  detectFrame,
  renderFrame,
  renderFrameOf,
  escapeHtml,
};
