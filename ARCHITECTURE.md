# Architecture — Helios Lang (`v4.13.1`)

Helios Lang uses a single canonical pipeline from source to every backend, guaranteeing **byte-identical parity** across interpretation, JIT, and native execution (`652` parity cases, `17/17`).

```mermaid
flowchart LR
    Src[".hl Source"] --> Syn["Syntax & Parser (1 frozen grammar)"]
    Syn --> Ty["Typeck + SI Dimensional Units + 7-Effect Law"]
    Ty --> MIR["Canonical MIR"]
    MIR --> Opt["MIR Opts (loop_arena, BCE, scalar ABI)"]
    Opt --> B1["Interpreter (reference)"]
    Opt --> B2["Cranelift JIT (helios run)"]
    Opt --> B3["Native Binary (helios build)"]
    Opt --> B4["WASM / ARM / RISC-V"]
    B3 --> Sec["Linux seccomp-BPF Sandbox + Region Arena"]
```

## Core Design Principles

1. **One language, one canonical IR (`MIR`)**: every backend executes the same lowered representation, so `helios run --interp`, `helios run`, and `helios build` produce identical bytes.
2. **Zero-cost dimensional physics**: SI units (`meter`, `second`, `watt`, `kilowatt`, ...) are verified statically during type checking (`DIM001` on mismatch) and erased before runtime.
3. **7-effect capability law enforced by the kernel**: functions declare side effects from `{cloud, fs, net, time, sys, io, rand}`. On Linux, the compiled binary installs a `seccomp-BPF` filter (`TSYNC`, `x32` ABI blocked, `fchmodat2` gated by `fs`, `io_uring` gated by `sys && fs && net`) before running user code.
4. **Region-based arena allocation**: tight loops with proven-safe scalar returns (such as `DataFrameRowCount` in `loop_arena`) reclaim temporary iteration allocations automatically (`Parquet 5M Text E2E`: `309 MB → 4.5 MB` RSS).
5. **Pure-Rust runtime (`0` external C dependencies)**: core runtime relies only on pure Rust (`regex`, `fast-float`, `libc`); GPU compute loads `libvulkan.so.1` dynamically at runtime with fail-closed fallback.
