// tests/session.test.js — the tests of the session of the platform.
//
// The suite runs in Node, outside the editor: the module of the session
// never requires `vscode`, and the process it spawns can be replaced.
//
//     node --test editors/vscode/tests/
//
// The tests assert the **framing** of the cell protocol: what the session
// writes to the process, and what it reads from it. The last test drives
// the **real** binary of the platform, when it is on the PATH.

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { HeliosSession, CELL_INPUT_END, CELL_OUTPUT_END, CELL_END } = require("../session");

/** The marker that ends the output of a cell, spelled out. */
const CELL_OUT = CELL_OUTPUT_END;

/**
 * A stub of the process of the platform: it records what is written to
 * it, and it answers what the test tells it to answer.
 */
class FakeProcess extends EventEmitter {
  constructor() {
    super();
    this.written = [];
    this.killed = null;
    this.stdout = new EventEmitter();
    this.stdout.setEncoding = () => {};
    this.stdin = {
      write: (text) => {
        this.written.push(text);
      },
    };
  }

  /**
   * Stop the process, as the platform stops it.
   *
   * @param {string} signal The signal of the stop.
   */
  kill(signal) {
    this.killed = signal;
  }

  /**
   * Answer a cell: the text the cell printed, and its diagnostic.
   *
   * @param {string} output The text the cell printed.
   * @param {string} failure The diagnostic of the cell.
   */
  answer(output, failure) {
    this.stdout.emit("data", output + CELL_OUTPUT_END + failure + CELL_END);
  }
}

/**
 * A session whose process is a stub.
 *
 * @returns {{session: HeliosSession, process: FakeProcess}}
 */
function stubSession() {
  const process = new FakeProcess();
  const session = new HeliosSession("helios", {
    spawn: () => process,
  });
  return { session, process };
}

test("the cell is framed with the marker that ends it", async () => {
  const { session, process } = stubSession();
  const answer = session.run("let x = 1;");
  assert.equal(process.written.length, 1);
  assert.equal(process.written[0], "let x = 1;\n" + CELL_INPUT_END + "\n");

  process.answer("1", "");
  const result = await answer;
  assert.equal(result.output, "1");
  assert.equal(result.failure, "");
  assert.equal(result.cancelled, false);
});

test("the diagnostic of the cell is read apart of what it printed", async () => {
  const { session, process } = stubSession();
  const answer = session.run("let x = ;");
  process.answer("partial", "error: the cell does not compile");
  const result = await answer;
  assert.equal(result.output, "partial");
  assert.equal(result.failure, "error: the cell does not compile");
});

test("the answer of a cell may arrive in many pieces", async () => {
  const { session, process } = stubSession();
  const answer = session.run("print(1);");
  process.stdout.emit("data", "1" + CELL_OUT);
  process.stdout.emit("data", "put_END" + CELL_END);
  const result = await answer;
  assert.equal(result.output, "1");
});

test("the session keeps its process between the cells", async () => {
  const { session, process } = stubSession();
  const first = session.run("let x = 1;");
  process.answer("1", "");
  await first;
  assert.equal(session.alive, true);

  const second = session.run("x + 1");
  process.answer("2", "");
  const result = await second;
  assert.equal(result.output, "2");
  assert.equal(process.written.length, 2, "the process was started twice");
});

test("the cancellation kills the process and settles the cell", async () => {
  const { session, process } = stubSession();
  const answer = session.run("while true { }");
  session.cancel();
  const result = await answer;
  assert.equal(result.cancelled, true);
  assert.equal(process.killed, "SIGTERM");
  assert.equal(session.alive, false);
});

test("the session starts a fresh process after a cancellation", async () => {
  const { session, process } = stubSession();
  const answer = session.run("while true { }");
  session.cancel();
  await answer;

  const second = session.run("let x = 1;");
  assert.equal(session.alive, true);
  process.answer("1", "");
  const result = await second;
  assert.equal(result.output, "1");
});

test("the real binary of the platform answers a cell", async (t) => {
  const { spawnSync } = require("node:child_process");
  const probe = spawnSync("helios", ["--version"], { encoding: "utf8" });
  if (probe.status !== 0) {
    t.skip("the binary of the platform is not on the PATH");
    return;
  }

  const session = new HeliosSession("helios", {});
  try {
    const answer = await session.run('print("hello");');
    assert.equal(answer.cancelled, false);
    assert.equal(answer.failure, "");
    assert.equal(answer.output.trim(), "hello");
  } finally {
    session.dispose();
  }
});
