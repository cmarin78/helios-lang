<p align="center">
  <img src="assets/helios-hero.png" alt="Helios Lang — Safe, Deterministic Systems Language · SI Units &amp; seccomp-BPF" width="100%">
</p>

<p align="center">
  <a href="https://github.com/cmarin78/helios-lang/releases/tag/v4.24.2"><img src="https://img.shields.io/badge/release-v4.24.2-0f172a?style=flat-square" alt="v4.24.2"></a>
  <img src="https://img.shields.io/badge/stdlib-159_modules_%C2%B7_2%2C262_rules-0284c7?style=flat-square" alt="159 modules, 2,262 rules">
  <img src="https://img.shields.io/badge/license-MIT%20%2F%20Apache--2.0-334155?style=flat-square" alt="MIT / Apache-2.0">
  <img src="https://img.shields.io/badge/C_deps-0-16a34a?style=flat-square" alt="0 C deps">
  <img src="https://img.shields.io/badge/tests-9%2C888-2563eb?style=flat-square" alt="9,888 tests">
  <img src="https://img.shields.io/badge/parity-661_cases_(17%2F17)-7c3aed?style=flat-square" alt="661 parity cases">
  <img src="https://img.shields.io/badge/Rust-1.98%2B-ea580c?style=flat-square" alt="Rust 1.98+">
  <img src="https://img.shields.io/badge/platform-Linux_%C2%B7_macOS_(ARM64)_%C2%B7_Windows_(x64)-475569?style=flat-square" alt="Linux, macOS ARM64, Windows x64">
</p>

<p align="center">
  <a href="#quick-start-v4241">Quick Start</a> ·
  <a href="docs/getting-started.md">Getting Started</a> ·
  <a href="ARCHITECTURE.md">Architecture</a> ·
  <a href="docs/benchmarks.md">Benchmarks</a> ·
  <a href="docs/honest-limits.md">Honest Limits</a> ·
  <a href="examples/">Examples</a> ·
  <a href="https://github.com/cmarin78/helios-flight-twin">FlightTwin Showcase</a> ·
  <a href="https://github.com/cmarin78/helios-edge-gate">EdgeGate Showcase</a> ·
  <a href="https://github.com/cmarin78/helios-lang/releases/tag/v4.24.2">Download v4.24.2</a>
</p>

---

## Key Features

<table>
<tr>
<td width="33%" valign="top">

**SI Units in Types**
Physical dimensions (`meter`, `second`, `kilowatt`, `watt`) are verified at compile time (`DIM001`) and erased to raw `f64` at runtime.

</td>
<td width="33%" valign="top">

**Sandboxed by Default**
A bidirectional 7-effect law (`cloud`, `fs`, `net`, `time`, `sys`, `io`, `rand`) compiles directly into Linux `seccomp-BPF` kernel filters.

</td>
<td width="33%" valign="top">

**Zero-Overhead &amp; Deterministic**
One canonical MIR lowers to interpreter, Cranelift JIT, native AOT, WASM, ARM, and RISC-V with byte-identical parity (`652/652`) and `0` C dependencies.

</td>
</tr>
</table>

---

## Live CLI Demo (12s)

<p align="center">
  <img src="assets/helios-demo.gif" alt="Helios CLI Live Demo — SI Units, seccomp-BPF, and 4.5 MB Parquet Streaming" width="100%">
</p>

---

## Code Example &amp; Terminal Preview

<table>
<tr>
<td width="50%" valign="top">

```rust
// examples/04_si_units.hl
fn main() {
    let power_ratio = 5.0kilowatt / 500.0watt;
    let inferred: Real = 5.0kilowatt / 500.0watt;
    let speed = 120.0meter / 4.0second;

    print(power_ratio);
    print(inferred);
    print(speed);
}

// examples/02_sandbox_eperm.hl
fn main() with sys {
    // `fs` omitted -> kernel denies statx with EPERM
    match std::process::run_input("cat", "hello\n") {
        case Ok(out): print(out);
        case Error(reason): print(reason);
    }
}
```

</td>
<td width="50%" valign="middle" align="center">
  <img src="assets/terminal-preview.svg" alt="Helios CLI Terminal Preview" width="100%">
</td>
</tr>
</table>

> *(Code blocks use `rust` syntax highlighting on GitHub since GitHub Linguist does not yet ship a native `.hl` grammar.)*

---

## Architecture Flow

```mermaid
flowchart LR
    A["Source (.hl)"] --> B["Lexer / Parser"]
    B --> C["Type Checker<br/>(SI Dimensions &amp; 7 Effects)"]
    C --> D["Canonical MIR"]
    D --> E["Interpreter / Cranelift JIT /<br/>Native AOT / WASM"]
    E --> F["Native Binary +<br/>seccomp-BPF Sandbox"]
```

---

<p align="center">
  <img src="docs/v425-runtime-architecture.svg" alt="Helios v4.24.2 Sovereign Runtime Architecture" width="100%">
</p>

## Quick Start (`v4.24.2`)

**Linux (`x86_64`):**
```bash
curl -fsSLO https://github.com/cmarin78/helios-lang/releases/download/v4.24.2/helios-v4.24.2-x86_64-unknown-linux-gnu.tar.gz \
  && mkdir -p "$HOME/.helios" && tar -xzf helios-v4.24.2-x86_64-unknown-linux-gnu.tar.gz --strip-components=1 -C "$HOME/.helios"
export PATH="$HOME/.helios/bin:$PATH"
helios --version
```

Verify checksums with the `.sha256` file from the [v4.24.2 Release](https://github.com/cmarin78/helios-lang/releases/tag/v4.24.2).

> **macOS (`ARM64`), Windows (`x64`), and VS Code `.vsix`:** the latest prebuilt installers are currently on the [v4.14.1 Release](https://github.com/cmarin78/helios-lang/releases/tag/v4.14.1) until rebuilt for `v4.24.2`:

**macOS (`Apple Silicon / ARM64`, `v4.14.1`):**
- Download and run [`helios-v4.14.1-aarch64-apple-darwin.pkg`](https://github.com/cmarin78/helios-lang/releases/download/v4.14.1/helios-v4.14.1-aarch64-apple-darwin.pkg) (installs to `/usr/local/helios` and registers `/etc/paths.d/helios`), or extract `helios-v4.14.1-aarch64-apple-darwin.tar.gz`.

**Windows (`x86_64`, MSI wizard with offline docs & `man`, `v4.14.1`):**
- Download and run [`helios-v4.14.1-x86_64-pc-windows-msvc.msi`](https://github.com/cmarin78/helios-lang/releases/download/v4.14.1/helios-v4.14.1-x86_64-pc-windows-msvc.msi) (includes `helios.exe`, `helios-lsp.exe`, `helios-dap.exe`, `helios_rt.lib`, EN/ES books, `man` pages, and adds `bin` to system `PATH`). Requires Visual Studio Build Tools (`link.exe`) for native `helios build`.

**VS Code Extension (`v4.14.1`):**
- Install [`helios-4.14.1.vsix`](https://github.com/cmarin78/helios-lang/releases/download/v4.14.1/helios-4.14.1.vsix) via `code --install-extension helios-4.14.1.vsix`.

Full guide in [`docs/getting-started.md`](docs/getting-started.md).

---

## What Is Helios Lang — And Why Does It Exist?

**Helios Lang** is a statically typed, deterministic programming language built in pure Rust (`0` external C libraries) for **scientific computing, systems engineering, data streaming, and agent-era software**.

It was built to solve four practical gaps that show up when you combine legacy ecosystems for real-world engineering and autonomous workloads:

| Problem we kept hitting | How Helios Lang solves it |
|---|---|
| **Memory bugs, silent integer overflow & raw-number unit mistakes** (C/C++) | Checked arithmetic, length-tracked `Text` buffers, region-arena bounds, and **compile-time SI units** erased to raw `f64` at runtime (`DIM001` on mismatch). |
| **Lifetime & borrow-checker friction for scientists and operators** (Rust) | Static **region-arena inference** with zero `'a` lifetime annotations in surface syntax. |
| **Unpredictable GC pauses & hidden global I/O** (Go / JVM) | **Loop-iteration arena reclamation** (`0 ms` GC pauses) and a **bidirectional 7-effect law** (`cloud`, `fs`, `net`, `time`, `sys`, `io`, `rand`) compiled to Linux `seccomp-BPF`. |
| **Slow interpreted loops & fragile C/CUDA dependency trees** (Python) | Single **canonical MIR** lowering to interpreter, Cranelift JIT, native AOT, WASM, ARM, and RISC-V with **byte-identical parity** (`652/652`) and zero C dependencies. |

> **What it is *not*:** Helios Lang does not try to replace firewalls, cloud IAM, SIEMs, or PyTorch/CUDA training stacks. It is the **small, deterministic, kernel-confined language and runtime** you put *inside* hosts and containers so untrusted or autonomous logic cannot exceed the capabilities it declared.

---

### More Syntax Highlights (All Verified with `v4.13.1`)

<table>
<tr>
<td width="50%" valign="top">

**Property-Based Testing (`prop_*`)**

```rust
// helios test --cases 500 --seed 42
fn prop_add_commutative(
    a: Integer,
    b: Integer,
) -> Boolean {
    return a + b == b + a;
}

fn prop_double_even(n: Integer) -> Boolean {
    return (n * 2) % 2 == 0;
}
```

</td>
<td width="50%" valign="top">

**Native SVG + Fast BLAKE3**

```rust
fn main() with fs {
    let svg = std::chart::to_svg_line_decimated(
        series, 80, "Damped Wave",
    );
    match std::filesystem::write_text("wave.svg", svg) {
        case Ok(bytes): print(bytes);
        case Error(err): print(err);
    }
}

let digest = std::crypto::blake3("helios-lang-v4.13.1");
```

</td>
</tr>
</table>

---

## Why Helios Lang?

| Feature | Python + NumPy | Julia | Rust | **Helios Lang (`v4.13.1`)** |
|---|---|---|---|---|
| **Units of measure** | Libraries (runtime) | Libraries | Libraries (complex) | **Native, zero-cost at compile time** |
| **Effect / syscall sandbox** | External container | External container | External crates | **7-effect law → Linux `seccomp-BPF`** |
| **Determinism** | Partial | Hard to guarantee | High | **Core invariant (canonical MIR, 652/652)** |
| **Execution model** | Interpreted | JIT (warmup) | Native AOT | **Dual: Cranelift JIT + Native AOT** |
| **Memory management** | GC | GC | Borrow checker | **Region-based arena allocation** |
| **External C dependencies** | Heavy | Heavy | Ecosystem-dependent | **`0` (pure Rust + `regex`/`fast-float`/`libc`)** |

---

## Built-In Agentic &amp; AI Capabilities (Model-Agnostic)

Helios Lang does **not** bake a proprietary LLM into the core runtime. Instead, it ships the **governed runtime primitives** you need to run agents, tools, and MCP servers safely — without Python frameworks or external containers:

| Module / Command | Built-in capability (`v4.13.1`) |
|---|---|
| **`std::agent`** | Fail-closed agent loop in the runtime: **hard token/step budgets** enforced before each call, in-process **guardrails** (prompt-injection screening + secret redaction), **nano-jail** capability gating (`std::sandbox`), bounded audit trails (`1,024` events / `1,024` spans), deterministic checkpoints (`256`), and MCP client (`agent_mcp_discover`, `agent_mcp_call`). |
| **`std::mcp`** | JSON-RPC 2.0 **Model Context Protocol** server over stdio — gated on both sides by the tenant's per-invocation nano-jail, input/output guardrails, and audit logging (refusals included). |
| **`helios --agent` / `helios learn`** | Offline machine contract (`helios.learn.v1`) embedded in the binary: 10-line bootstrap hook, one-page summary (`--summary`), and canonical JSON bundle (`--emit` / `--verify`) so coding agents learn the language without internet access. |
| **`std::ml` / `std::tensor` + `std::gpu`** | Pure-Rust ML and tensor primitives, plus dynamic Vulkan compute (`elementwise` &amp; tiled `matmul` `f32` on NVIDIA and AMD). *(Honest limit: not a PyTorch/CUDA training replacement.)* |

---

## Security by Construction (7-Effect Law → `seccomp-BPF`)

<p align="center">
  <img src="assets/effects-sandbox.svg" alt="Helios Lang 7-effect law compiled to Linux seccomp-BPF sandbox" width="100%">
</p>

---

## Built-in Book, Manual & Developer Tools

No separate docs site required — the book, manual, and agent contract ship **inside the binary**, offline:

| Command | What it opens |
|---|---|
| `helios doc` | Browse the stdlib reference (`158` modules, `2,015` rules) and the book |
| `helios man` | Read the platform & system manual |
| `helios explain <code>` | Explain compiler diagnostics or library rules |
| `helios --agent` | 10-line machine bootstrap contract (`helios.learn.v1`, offline) |
| `helios learn --summary` | The whole language in one page |
| `helios repl` / `helios notebook` | Interactive REPL and notebook runner/exporter |
| `helios doctor` | Audit toolchain and machine workspace |

---

## Benchmarks — Wins, Ties & Honest Losses

<p align="center">
  <img src="assets/benchmarks-hero.svg" alt="Helios Lang v4.13.1 verified benchmark charts" width="100%">
</p>

Reference runs: **Rust `1.98.0`**, **Go `1.27.0`**, **C/GCC `16.2.0`**, **Python `3.15.3`**. Full tables & methodology in [`docs/benchmarks.md`](docs/benchmarks.md).

| Workload | Helios Lang (`v4.13.1`) | Rust `1.98.0` | Go `1.27.0` | C/GCC `16.2.0` | Python `3.15.3` | Honest Outcome |
|---|---:|---:|---:|---:|---:|---|
| **`list_growth_100k`** | **`0.624 ms`** (min `0.524`) | `0.725 ms` | `1.109 ms` | **`0.569 ms`** | — | **Faster than Rust & Go**; `9.7%` behind C |
| **`gateway_policy_100k`** | `43.46 ms` (**`3.29×`** vs `v4.10.0`) | **`~38.16 ms`** | `~45.25 ms` | — | — | **Loss vs Rust** (`~13.9%`); ahead of Go |
| **`pi_integration_50m`** | `38.05 ms` | parity | parity | **`37.77 ms`** | `~148×` slower | Parity with Rust/Go; `~0.7%` behind C |

| Streaming Data & Crypto | Before | **`v4.13.1`** | Delta |
|---|---:|---:|---:|
| **Parquet 5M Text E2E** | `0.58 s` / `309 MB` RSS | **`0.26–0.27 s`** (`18.5–19.2M rows/s`) / **`4.36–4.58 MB` RSS** | **`2.2×` faster, `−98.5%` RAM** |
| **Parquet 5M Handle E2E** | `0.43–0.44 s` / `300 MB` RSS | **`0.20–0.21 s`** (`23.8–25.0M rows/s`) / `242.8 MB` RSS | **`2.12×` faster, `−18.8%` RAM** |
| **Parquet 5M `recv_only`** | `0.14 s` | **`0.11 s`** (`45.5M rows/s`) / **`4.4 MB` RSS** | Flat streaming memory |
| **`blake3` short keys (32 B)** | `74.85 ns` | **`45.19 ns`** | **`−39.6%`** (constant-time, no `unsafe`) |
| **`fib(40)`** | `456.9 ms` (`v4.9.0`) | **`289.3 ms`** | **`−36.7%`** (overflow/depth checks intact) |

---

## Native Accessible SVG Chart Output

Generated directly by Helios Lang with zero external libraries — decimated line plot (`examples/05_native_svg_chart.hl`, `19.9 KB`) and multidimensional Kalman covariance confidence ellipses (`examples/08_kalman_ekf_ukf_svg.hl`, `4.0 KB`):

<table>
<tr>
<td width="50%"><img src="assets/wave.svg" alt="Helios Lang Native SVG — Damped Wave" width="100%"></td>
<td width="50%"><img src="assets/kalman_ellipse.svg" alt="Helios Lang Native SVG — Kalman Covariance Ellipses" width="100%"></td>
</tr>
<tr>
<td width="50%"><img src="assets/helios_2d_radar.svg" alt="Helios Lang Native 2D Radar — Runtime Profile" width="100%"></td>
<td width="50%"><img src="assets/helios_3d_native.svg" alt="Helios Lang Native 3D Surface — Pure .hl to SVG" width="100%"></td>
</tr>
</table>

<p align="center">
  2D Radar (<a href="examples/11_rich_2d_charts.hl"><code>examples/11_rich_2d_charts.hl</code></a>) &amp; 3D Isometric Surface (<a href="examples/10_3d_surface_svg.hl"><code>examples/10_3d_surface_svg.hl</code></a>) — both compiled and rendered natively by <code>helios v4.13.1</code> with zero external dependencies.
</p>

### 3D Surface Projection &amp; Interactive Viewer

<p align="center">
  <img src="assets/helios-3d-surface.gif" alt="Helios 3D Damped Surface Projection" width="85%">
</p>

<p align="center">
  <em><a href="https://cmarin78.github.io/helios-lang/interactive-3d.html">Open Live Interactive 3D Viewer (drag to rotate · scroll to zoom)</a> — hosted via GitHub Pages since GitHub READMEs strip interactive JS/WebGL.</em>
</p>

---

## Verified Examples (`examples/`)

Every example below was executed against **`helios v4.13.1`**:

| File | Demonstrates | Verified Output |
|---|---|---|
| [`01_hello.hl`](examples/01_hello.hl) | Minimal program | `Hello from Helios Lang v4.13.1!` |
| [`02_sandbox_eperm.hl`](examples/02_sandbox_eperm.hl) | `with sys` (no `fs`) blocked by Linux `seccomp-BPF` | `denies newfstatat/statx` (`EPERM`) |
| [`03_property_test.hl`](examples/03_property_test.hl) | `prop_*` property-based testing with shrinking | `2 tests, 2 passed, 0 failed` |
| [`04_si_units.hl`](examples/04_si_units.hl) | Zero-cost SI dimensional units | `10` / `10` / `30 meter/second` |
| [`05_native_svg_chart.hl`](examples/05_native_svg_chart.hl) | Decimated accessible SVG chart generation | Wrote `19,963 B` `wave.svg` |
| [`06_blake3_hash.hl`](examples/06_blake3_hash.hl) | Fast constant-time pure-Rust BLAKE3 | `6616d202a98dde42…75f24f` |
| [`07_policy_gateway.hl`](examples/07_policy_gateway.hl) | Multi-tenant API gateway (BLAKE3 auth, token bucket `429`, quota `403`, `404`, OTel JSON) | `200 / 401 / 429 / 403 / 404` + OTel |
| [`08_kalman_ekf_ukf_svg.hl`](examples/08_kalman_ekf_ukf_svg.hl) | 1D Kalman, EKF, UKF, Mahalanobis gating &amp; covariance ellipse SVG | `0.077` vs `16.92` + `4,002 B` SVG |
| [`09_private_secret_vault.hl`](examples/09_private_secret_vault.hl) | Exclusive `0600 O_NOFOLLOW` secret create/read + overwrite refusal | `8 B` · second write refused |
| [`10_3d_surface_svg.hl`](examples/10_3d_surface_svg.hl) | Pure Helios 3D isometric damped surface projection to native SVG | Wrote `147,712 B` `helios_3d_native.svg` |
| [`11_rich_2d_charts.hl`](examples/11_rich_2d_charts.hl) | Dark-themed 2D radar chart via `std::chart::radar` + `apply_theme` | Wrote `6,962 B` `helios_2d_radar.svg` |

---

## Roadmap (Short & Honest)

- [x] Canonical MIR + byte-identical parity (`652/652`, `17/17`)
- [x] 7-effect law compiled to Linux `seccomp-BPF` (`TSYNC`, `x32` blocked, `io_uring` gated)
- [x] Zero-cost SI units checked at compile time (`DIM001`)
- [x] Pure-Rust Vulkan compute + multi-GPU `matmul_multi_device` (RTX 4060 Ti + RX 6700 XT)
- [x] `helios test` property-based shrinking (`prop_*`) & offline `helios --agent`
- [x] Parquet 5M Text E2E at `4.5 MB` RSS (`loop_arena` + single-pass `HLDF1`)
- [ ] Close remaining `~5.5 ms` gap vs Rust on `gateway_policy_100k`
- [ ] Public Getting Started → Advanced PDF guide
- [ ] Signed release manifests & public package registry
- [ ] `v5.0`: `Result` unification across remaining `-1` sentinel APIs & general TCO

Read [`docs/honest-limits.md`](docs/honest-limits.md) for what Helios Lang is **not** yet (CUDA discovery-only, Rust/C leads, pre-1.0 preview).

---

## License

Dual-licensed under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option.
