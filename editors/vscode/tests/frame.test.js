// tests/frame.test.js — the tests of the frames of the notebook.
//
// The suite runs in Node, outside the editor: the module of the frames
// never requires `vscode`.
//
//     node --test editors/vscode/tests/
//
// The tests assert that a **columnar frame** — the text the platform
// prints for the answer of a query or for the summary of a frame — is
// detected, and that it is rendered as a table: the columns with their
// alignment, the rows with their counter, and the shading that separates
// them.

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const frame = require("../frame");

/** The table the platform prints for the summary of a frame. */
const SUMMARY = [
  "column               count           mean            min            max",
  "------------------------------------------------------------------------",
  "x                       3          2.0000        1.0000        3.0000",
  "y                       2         10.5000        9.0000       12.0000",
].join("\n");

// ---------------------------------------------------------------------------
// The detection
// ---------------------------------------------------------------------------

test("a frame is detected in the table of the platform", () => {
  const detected = frame.detectFrame(SUMMARY);
  assert.ok(detected, "the frame was not detected");
  assert.deepEqual(detected.columns, ["column", "count", "mean", "min", "max"]);
  assert.equal(detected.rows.length, 2);
  assert.deepEqual(detected.rows[0], ["x", "3", "2.0000", "1.0000", "3.0000"]);
});

test("a text that holds no frame is no frame", () => {
  assert.equal(frame.detectFrame("hello"), null);
  assert.equal(frame.detectFrame(""), null);
  assert.equal(frame.detectFrame(null), null);
  assert.equal(frame.detectFrame("a  b\n--------\n"), null);
});

test("a table whose rows do not match its header is no frame", () => {
  const broken = ["a       b", "--------", "1"];
  assert.equal(frame.detectFrame(broken.join("\n")), null);
});

test("the text around the frame does not hide it", () => {
  const text = "loading the frame\n" + SUMMARY + "\ndone";
  const detected = frame.detectFrame(text);
  assert.ok(detected);
  assert.equal(detected.columns.length, 5);
});

// ---------------------------------------------------------------------------
// The rendering
// ---------------------------------------------------------------------------

test("the frame is rendered as a table with a row counter", () => {
  const html = frame.renderFrameOf(SUMMARY);
  assert.ok(html.startsWith("<table"), "the table is missing");
  assert.ok(html.includes("<thead>") && html.includes("<tbody>"));
  assert.ok(html.includes(">column</th>"), "the header is missing");
  assert.ok(html.includes(">x</td>"), "the row is missing");
  assert.ok(html.includes(">1</td>"), "the counter of the first row is missing");
  assert.ok(html.includes(">2</td>"), "the counter of the second row is missing");
});

test("the rows of the frame are shaded by turns", () => {
  const html = frame.renderFrameOf(SUMMARY);
  const body = html.slice(html.indexOf("<tbody>"), html.indexOf("</tbody>"));
  const rows = body.match(/<tr style="[^"]*">/g) || [];
  assert.equal(rows.length, 2, "the frame holds two rows");
  const shaded = rows.filter((row) => row.includes("background-color"));
  assert.equal(shaded.length, 1, "exactly one row of two is shaded");
  assert.ok(rows[0].includes("background-color"), "the first row is shaded");
  assert.ok(!rows[1].includes("background-color"), "the second row is not shaded");
});

test("the numbers are aligned to the right and the texts to the left", () => {
  const html = frame.renderFrameOf(SUMMARY);
  assert.ok(html.includes('text-align:left;padding:2px 8px;font-weight:600;">column</th>'));
  assert.ok(html.includes('text-align:right;padding:2px 8px;font-weight:600;">count</th>'));
});

test("the cells of the frame are escaped", () => {
  const html = frame.renderFrameOf("name            value\n----------------------------\n<b>            1");
  assert.ok(html.includes("&lt;b&gt;"), "the cell was not escaped");
  assert.ok(!html.includes("<b>"), "the cell carries its markup");
});

test("a text that holds no frame renders no table", () => {
  assert.equal(frame.renderFrameOf("hello"), null);
});
