# Helios Lang

**A lightweight, deterministic, safe, compiled Swiss Army knife — with zero-cost SI units and kernel-enforced effects.**

Helios Lang is a compiled language and deterministic pure-Rust runtime (`0` external C dependencies) built for scientific computing, systems engineering, data streaming, and agent-era software.

> **Status:** Public preview (`v4.13.1`, pre-1.0) · Dual-licensed MIT / Apache-2.0.

---

## Why Helios Lang?

In the era of AI agents and automated workflows, **permissions should not live in a prompt or a YAML file — they belong in the compiler and the kernel.**

- **Kernel-enforced 7-effect law (`Cloud, Fs, Net, Time, Sys, Io, Rand`)**: compiled directly to Linux `seccomp-BPF` (with `TSYNC`, `x32` ABI blocked, `fchmodat2` in `fs`, and `io_uring` gated on `sys && fs && net`). Undeclared syscalls fail with real `EPERM` from the kernel.
- **Zero-cost dimensional physics (SI units)**: catch unit mismatches (`DIM001`) at compile time without runtime overhead.
- **Deterministic by construction**: byte-identical parity across interpreter, JIT, and native Cranelift binaries (`652` parity cases, `17/17`).
- **Hardened primitives in stdlib**: exclusive `0600 O_NOFOLLOW | O_CLOEXEC` files with same-fd `fstat`, key zeroization, native TLS 1.3 / mTLS, and constant-time comparisons.
- **Built-in agent contract & property testing**: `helios --agent` and `helios learn --summary` work 100% offline; `helios test` supports deterministic `prop_*` shrinking and `--replay <seed>`.
- **Multi-GPU Vulkan in pure Rust**: `dlopen("libvulkan.so.1")` with `0` C build dependencies, including weighted `std::gpu::matmul_multi_device` verified across NVIDIA RTX 4060 Ti + AMD Radeon RX 6700 XT.

---

## Snapshot — `v4.13.1`

| Metric | Value |
|---|---|
| Production tests | `9,195` (`140` experimental) |
| Stdlib modules / rules | `158` modules · `2,015` rules |
| Byte-identical parity cases | `652` (`17/17` suites) |
| External C dependencies | `0` (pure Rust + `regex`, `fast-float`, `libc`) |

---

## Verified Benchmarks (Wins, Ties & Honest Losses)

Reference polyglot runs: Rust `1.98.0`, Go `1.27.0`, C/GCC `16.2.0`, Python `3.15.3`.

| Workload | Helios Lang (`v4.13.1`) | Reference / Notes |
|---|---:|---|
| **`list_growth_100k`** | **`0.624 ms`** (min `0.524`) | Faster than Rust (`0.725 ms`) and Go (`1.109 ms`); within `9.7%` of C (`0.569 ms`) |
| **`gateway_policy_100k`** | **`43.46 ms`** (`142.98 → 43.46`, **`3.29×`**) | Still `~13.9%` behind Rust (`~38.16 ms`) — ahead of Go (`~45.25 ms`) |
| **`pi_integration_50m`** | **`38.05 ms`** | Parity with Rust/Go; `~0.7%` behind C; `~148×` faster than Python |
| **`blake3` short keys (32 B)** | **`45.19 ns`** (`−39.6%`) | Constant-time, no `unsafe`, no lookup tables |
| **Parquet 5M Text E2E** | **`0.26–0.27 s`** (`18.5–19.2M rows/s`) | Max RSS **`4.36–4.58 MB`** (down from `309 MB`, **`−98.5%`**) |
| **Parquet 5M Handle E2E** | **`0.20–0.21 s`** (`25.0M rows/s`) | `recv_only`: `45.5M rows/s` at `4.4 MB` RSS |
| **`fib(40)`** | **`289.3 ms`** (`−36.7%` from `v4.9.0`) | Checked overflow + `MAX_RECURSION_DEPTH` intact |

---

## Try It in 60 Seconds

Once `helios` is installed on your machine, point any AI coding agent or terminal straight at the offline bootstrap contract:

```bash
helios --version
helios --agent          # 10-line machine contract (offline)
helios learn --summary  # the whole language in one page
helios run examples/01_hello.hl
helios build examples/01_hello.hl -o hello && ./hello
```

### Kernel-Enforced Effect Sandbox Demo (`examples/02_sandbox_eperm.hl`)

A program declaring only `sys, io` can spawn processes but does **not** hold the `fs` capability — the Linux kernel denies `newfstatat`/`statx` with `EPERM`:

```bash
helios run examples/02_sandbox_eperm.hl
```

See all verified examples in [`examples/`](examples/).

---

## Honest Limits

Read [`docs/honest-limits.md`](docs/honest-limits.md) for the full list of what Helios Lang is **not** yet:

- **CUDA is discovery-only** (`libcuda.so.1` probe). Real GPU execution runs on pure-Rust **Vulkan** (`elementwise` `add`/`mul` `f32`, tiled `matmul` `f32`, and multi-GPU `matmul_multi_device`). Other ops (`reduce`, `conv2d`, `softmax`) run on deterministic CPU `wgsl_simd`.
- **Rust and C remain faster** on several workloads (e.g., `gateway_policy_100k`: `43.46` vs `~38.16 ms`).
- **No public package registry yet.**
- **Pre-1.0 preview:** signed release binaries and the full PDF guide are being prepared.

---

## License

Dual-licensed under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option.
