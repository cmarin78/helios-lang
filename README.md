<p align="center">
  <img src="assets/banner.jpg" alt="Helios Lang — Science, Engineering, Security & Simulation" width="100%">
</p>

<h1 align="center">Helios Lang</h1>

<p align="center">
  <strong>A lightweight, deterministic, safe, compiled Swiss Army knife — with zero-cost SI units and kernel-enforced effects.</strong>
</p>

<p align="center">
  <a href="https://github.com/cmarin78/helios-lang/releases/tag/v4.13.1"><img src="https://img.shields.io/badge/release-v4.13.1-0f172a?style=flat-square" alt="v4.13.1"></a>
  <img src="https://img.shields.io/badge/C_deps-0-16a34a?style=flat-square" alt="0 C deps">
  <img src="https://img.shields.io/badge/tests-9%2C195-2563eb?style=flat-square" alt="9,195 tests">
  <img src="https://img.shields.io/badge/parity-652_cases_(17%2F17)-7c3aed?style=flat-square" alt="652 parity cases">
  <img src="https://img.shields.io/badge/license-MIT%20%2F%20Apache--2.0-334155?style=flat-square" alt="MIT / Apache-2.0">
</p>

<p align="center">
  <a href="docs/getting-started.md">Getting Started</a> ·
  <a href="docs/benchmarks.md">Benchmarks</a> ·
  <a href="docs/honest-limits.md">Honest Limits</a> ·
  <a href="examples/">Examples</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="https://github.com/cmarin78/helios-lang/releases/tag/v4.13.1">Download v4.13.1</a>
</p>

---

## Why Helios Lang?

In the era of AI agents and automated workflows, **permissions should not live in a prompt or a YAML file — they belong in the compiler and the kernel.**

- **7-effect law (`Cloud, Fs, Net, Time, Sys, Io, Rand`) compiled to Linux `seccomp-BPF`** — `TSYNC`, `x32` ABI blocked, `fchmodat2` gated by `fs`, `io_uring` gated by `sys && fs && net`. Undeclared syscalls fail with real **`EPERM`** from the kernel.
- **Zero-cost dimensional physics (SI units)** — `5.0kilowatt / 500.0watt == 10`, `120.0meter / 4.0second == 30 meter/second`, and unit mismatches fail at compile time (`DIM001`).
- **Byte-identical determinism** — interpreter, JIT, and native Cranelift binaries produce the exact same bytes across **`652` parity cases (`17/17`)**.
- **Hardened stdlib primitives** — exclusive `0600 O_NOFOLLOW | O_CLOEXEC` files with same-fd `fstat`, key zeroization, native TLS 1.3 / mTLS, and constant-time fast `blake3`.
- **Pure-Rust multi-GPU Vulkan compute** — dynamic `dlopen("libvulkan.so.1")` with `0` C build deps, including weighted `std::gpu::matmul_multi_device` verified on **NVIDIA RTX 4060 Ti + AMD Radeon RX 6700 XT**.
- **Offline agent contract & property testing** — `helios --agent` / `helios learn --summary` work completely offline; `helios test` runs deterministic `prop_*` shrinking with `--replay <seed>`.

---

## Snapshot — `v4.13.1`

| Metric | Value |
|---|---|
| Production tests | `9,195` (`140` experimental) |
| Stdlib modules / rules | `158` modules · `2,015` rules |
| Byte-identical parity cases | `652` (`17/17` suites) |
| External C dependencies | `0` (pure Rust + `regex`, `fast-float`, `libc`) |

---

## Benchmarks — Wins, Ties & Honest Losses

Reference polyglot runs: **Rust `1.98.0`**, **Go `1.27.0`**, **C/GCC `16.2.0`**, **Python `3.15.3`**. Full methodology and optimization trajectory in [`docs/benchmarks.md`](docs/benchmarks.md).

| Workload | Helios Lang (`v4.13.1`) | Rust `1.98.0` | Go `1.27.0` | C/GCC `16.2.0` | Python `3.15.3` | Honest Outcome |
|---|---:|---:|---:|---:|---:|---|
| **`list_growth_100k`** | **`0.624 ms`** (min `0.524`) | `0.725 ms` | `1.109 ms` | **`0.569 ms`** | — | **Faster than Rust & Go**; `9.7%` behind C |
| **`gateway_policy_100k`** | `43.46 ms` (**`3.29×`** vs `v4.10.0`) | **`~38.16 ms`** | `~45.25 ms` | — | — | **Loss vs Rust** (`~13.9%`); ahead of Go |
| **`pi_integration_50m`** | `38.05 ms` | parity | parity | **`37.77 ms`** | `~148×` slower | Parity with Rust/Go; `~0.7%` behind C |

### Streaming Data & Crypto Highlights

| Workload | Before | **`v4.13.1`** | Delta |
|---|---:|---:|---:|
| **Parquet 5M Text E2E** | `0.58 s` / `309 MB` RSS | **`0.26–0.27 s`** (`18.5–19.2M rows/s`) / **`4.36–4.58 MB` RSS** | **`2.2×` faster, `−98.5%` RAM** |
| **Parquet 5M Handle E2E** | `0.43–0.44 s` / `300 MB` RSS | **`0.20–0.21 s`** (`23.8–25.0M rows/s`) / `242.8 MB` RSS | **`2.12×` faster, `−18.8%` RAM** |
| **Parquet 5M `recv_only`** | `0.14 s` | **`0.11 s`** (`45.5M rows/s`) / **`4.4 MB` RSS** | Flat streaming memory |
| **`blake3` short keys (32 B)** | `74.85 ns` | **`45.19 ns`** | **`−39.6%`** (constant-time, no `unsafe`) |
| **`fib(40)`** | `456.9 ms` (`v4.9.0`) | **`289.3 ms`** | **`−36.7%`** (overflow/depth checks intact) |

---

## Native Accessible SVG Chart Output

Generated directly by Helios Lang (`examples/05_native_svg_chart.hl`) with zero external libraries — decimated, accessible (`role="img"`, `<title>`, `aria-label`), `19.9 KB`:

<p align="center">
  <img src="assets/wave.svg" alt="Helios Lang Native SVG — Damped Wave" width="80%">
</p>

---

## Install Sealed Release (`v4.13.1`, Linux `x86_64`)

```bash
curl -fsSLO https://github.com/cmarin78/helios-lang/releases/download/v4.13.1/helios-v4.13.1-linux-x86_64.tar.gz
curl -fsSLO https://github.com/cmarin78/helios-lang/releases/download/v4.13.1/SHA256SUMS.txt
sha256sum -c --ignore-missing SHA256SUMS.txt

mkdir -p "$HOME/.helios"
tar -xzf helios-v4.13.1-linux-x86_64.tar.gz -C "$HOME/.helios"
export PATH="$HOME/.helios/bin:$PATH"
helios --version
```

### Point Any AI Agent at Helios Offline

```bash
helios --agent          # 10-line machine contract (no network)
helios learn --summary  # the whole language in one page
```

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

---

## Honest Limits

Helios Lang is **pre-1.0 public preview**. It is not a universal replacement for C, Rust, Go, Python, or PyTorch/CUDA:

- **CUDA is discovery-only** (`libcuda.so.1` probe). Real GPU execution runs on pure-Rust **Vulkan** (`elementwise` `add`/`mul` `f32`, tiled `matmul` `f32`, weighted multi-GPU `matmul_multi_device`). Other ops run on CPU `wgsl_simd`.
- **Rust and C still lead** on several workloads (e.g., `gateway_policy_100k`: `43.46` vs `~38.16 ms`).
- **No public package registry yet.**

Full breakdown in [`docs/honest-limits.md`](docs/honest-limits.md).

---

## License

Dual-licensed under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option.
