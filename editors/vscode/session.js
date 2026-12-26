// session.js — the session of the platform, driven over its cell protocol.
//
// The kernel of the notebook drives `helios repl --protocol cells`: the
// very engine the notebook runner and the Jupyter kernel drive, so the
// three cannot disagree about what a cell does.
//
// The protocol is a framing of the standard streams:
//
//   * the **input** of a cell is its source, and the line that holds the
//     control character `U+001D` ends it;
//   * the **output** of a cell is what the cell printed, then the control
//     character `U+001E`, then the diagnostic that stopped it, and then
//     the control character `U+001F` that ends the cell.
//
// The session keeps the child process alive between the cells, so the
// bindings of one cell are the bindings of the next.
//
// The module never requires `vscode`, and the process it spawns can be
// replaced, so the tests of the framing run outside the editor.

"use strict";

const { spawn } = require("child_process");

/** The line that ends the input of a cell. */
const CELL_INPUT_END = "\x1d";

/** The marker that ends the output of a cell. */
const CELL_OUTPUT_END = "\x1e";

/** The marker that ends a cell. */
const CELL_END = "\x1f";

/**
 * The session of the platform.
 */
class HeliosSession {
  /**
   * @param {string} cli The path of the `helios` binary.
   * @param {{cwd?: string, spawn?: Function}} [options] The directory of
   *   the session, and the spawner of the process — the tests replace the
   *   spawner.
   */
  constructor(cli, options = {}) {
    this.cli = cli;
    this.cwd = options.cwd || process.cwd();
    this._spawn = options.spawn || spawn;
    this._process = null;
    this._buffer = "";
    this._pending = null;
  }

  /** True when the session holds a live process. */
  get alive() {
    return this._process !== null;
  }

  /**
   * Start the process of the session, when it is not running.
   *
   * @returns {object} The process of the session.
   */
  _start() {
    if (this._process) return this._process;

    const child = this._spawn(this.cli, ["repl", "--protocol", "cells"], {
      cwd: this.cwd,
      stdio: ["pipe", "pipe", "ignore"],
    });
    this._process = child;
    this._buffer = "";

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => this._onData(chunk));
    child.on("close", () => {
      this._process = null;
      this._settle({ cancelled: true, output: "", failure: "" });
    });
    child.on("error", (error) => {
      this._process = null;
      this._settle({ cancelled: false, output: "", failure: error.message });
    });
    return child;
  }

  /**
   * Read what the process writes, and settle the cell when it ends.
   *
   * @param {string} chunk The text the process wrote.
   */
  _onData(chunk) {
    this._buffer += chunk;
    const end = this._buffer.indexOf(CELL_END);
    if (end < 0) return;

    const response = this._buffer.slice(0, end);
    this._buffer = this._buffer.slice(end + CELL_END.length);
    const marker = response.indexOf(CELL_OUTPUT_END);
    this._settle({
      cancelled: false,
      output: marker < 0 ? response : response.slice(0, marker),
      failure: marker < 0 ? "" : response.slice(marker + CELL_OUTPUT_END.length),
    });
  }

  /**
   * Settle the cell that is waiting, if any.
   *
   * @param {{cancelled: boolean, output: string, failure: string}} answer
   */
  _settle(answer) {
    const pending = this._pending;
    if (!pending) return;
    this._pending = null;
    pending.resolve(answer);
  }

  /**
   * Evaluate a cell.
   *
   * @param {string} code The source of the cell.
   * @returns {Promise<{cancelled: boolean, output: string, failure: string}>}
   *   What the cell printed and the diagnostic that stopped it.
   */
  run(code) {
    return new Promise((resolve) => {
      const child = this._start();
      this._pending = { resolve };
      child.stdin.write(code + "\n" + CELL_INPUT_END + "\n");
    });
  }

  /**
   * Stop the cell that runs, and the session with it.
   *
   * The process is killed, so no orphan is left behind, and the session
   * is dead: the next cell starts a fresh one.
   */
  cancel() {
    const child = this._process;
    this._process = null;
    this._buffer = "";
    if (!child) {
      this._settle({ cancelled: true, output: "", failure: "" });
      return;
    }
    try {
      child.kill("SIGTERM");
    } catch (_) {
      // The process is already gone: nothing to stop.
    }
    this._settle({ cancelled: true, output: "", failure: "" });
  }

  /**
   * End the session.
   */
  dispose() {
    this.cancel();
  }
}

module.exports = {
  CELL_INPUT_END,
  CELL_OUTPUT_END,
  CELL_END,
  HeliosSession,
};
