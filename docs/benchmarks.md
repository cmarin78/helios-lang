# Benchmarks — Helios Lang `v4.13.1`

All Helios Lang figures below are verified release measurements (`--opt-speed`) with checksum/determinism parity across `--interp`, JIT, and native binaries. Reference polyglot runs compare against **Rust `1.98.0`**, **Go `1.27.0`**, **C/GCC `16.2.0`**, and **Python `3.15.3`**.

We publish **wins, ties, and honest losses**.

## 1. Polyglot Comparison (Lower Is Better)

| Workload | Helios Lang (`v4.13.1`) | Rust `1.98.0` | Go `1.27.0` | C/GCC `16.2.0` | Python `3.15.3` | Honest Outcome |
|---|---:|---:|---:|---:|---:|---|
| **`list_growth_100k`** | **`0.624 ms`** (min `0.524`) | `0.725 ms` | `1.109 ms` | **`0.569 ms`** | — | **Faster than Rust & Go**; `9.7%` behind C |
| **`gateway_policy_100k`** | `43.46 ms` | **`~38.16 ms`** | `~45.25 ms` | — | — | **Loss vs Rust** (`~13.9%` behind); ahead of Go |
| **`pi_integration_50m`** | `38.05 ms` | parity | parity | **`37.77 ms`** | `~148×` slower | Parity with Rust/Go; `~0.7%` behind C |

## 2. Internal Optimization Trajectory (`v4.10.0 → v4.13.1`)

### `gateway_policy_100k` (checksum `6,800,000` identical)

| Version / Step | Before → After (ms) | Step Delta | Cumulative vs `v4.10.0` |
|---|---:|---:|---:|
| `v4.11.0` (zero-copy JSON + single-alloc concat) | `137.021 → 86.525` | `−36.9%` | `−39.5%` |
| `v4.12.0` (zero-Rc JSON + ASCII fast path) | `89.769 → 74.394` | `−17.1%` | `−48.0%` |
| `v4.12.0` (SWAR single-pass concat + arena bounds) | `74.931 → 61.357` | `−18.1%` | `−57.1%` |
| `v4.13.0` (coalesced list/JSON allocs) | `61.940 → 45.670` | `−26.3%` | `−68.1%` |
| `v4.13.0` (fast constant-time `blake3`) | `45.285 → 43.456` | `−4.0%` | **`−69.6%` (`3.29×`)** |

### Streaming Data & Crypto

| Workload | Before | **`v4.13.1`** | Delta |
|---|---:|---:|---:|
| **Parquet 5M Text E2E** | `0.58 s` / `309 MB` RSS | **`0.26–0.27 s`** (`18.5–19.2M rows/s`) / **`4.36–4.58 MB` RSS** | **`2.2×` faster, `−98.5%` RAM** |
| **Parquet 5M Handle E2E** | `0.43–0.44 s` / `300 MB` RSS | **`0.20–0.21 s`** (`23.8–25.0M rows/s`) / `242.8 MB` RSS | **`2.12×` faster, `−18.8%` RAM** |
| **Parquet 5M `recv_only`** | `0.14 s` | **`0.11 s`** (`45.5M rows/s`) / **`4.4 MB` RSS** | Streaming flat memory |
| **Parquet Rust `scan_stream` 5M** | `0.40–0.57 s` | **`0.24–0.27 s`** (up to `20.74M rows/s`) | **`1.43×–2.11×`**, 1M RSS `−27.4%` |
| **`blake3` 16–64 B** (`32 B`) | `74.85 ns` | **`45.19 ns`** | **`−39.6%`** (constant-time, no `unsafe`) |
| **`policy_eval` 100k** | `15.19 ms` | **`11.11 ms`** | **`−26.9%`** |
| **`auth_verify` 1M** | `117.3 ms` | **`82.6 ms`** | **`−29.6%`** |
| **`fib(40)`** | `456.9 ms` (`v4.9.0`) | **`289.3 ms`** | **`−36.7%`** (overflow/depth checks intact) |

## 3. Multi-GPU Vulkan (Real Hardware, Pure Rust)

`std::gpu::matmul_multi_device` (dynamic `dlopen("libvulkan.so.1")`, `0` C build deps, tiled `16×16` SPIR-V, persistent `SESSION_POOL`):

- **1024×1024** RTX 4060 Ti + RX 6700 XT: `208.37 ms → 8.64 ms` (**`24.1×`** after persistent pool).
- **2048×2048** weighted `65/35`: **`35.996 ms`** vs `40.485 ms` (`50/50`), `max_abs_err = 0`.
