# Changelog (Public Mirror)

## [4.13.1] - 2026-12-24
- **Parquet Text E2E `2.2×` faster & `−98.5%` RSS**: single-pass `HLDF1` row-count validation and `DataFrameRowCount` trusted in `loop_arena` (`0.58 → 0.26–0.27 s`, Max RSS **`309 MB → 4.5 MB`**).

## [4.13.0] - 2026-12-24
- **`gateway_policy_100k`**: `61.94 → 43.46 ms` (**`−69.6%` / `3.29×` cumulative from `v4.10.0`**).
- **`blake3` fast path**: short keys `16–64 B` **`−38.4%` to `−39.6%`** (`32 B`: `45.19 ns`), constant-time, no `unsafe`, no lookup tables.
- **Parquet Handle E2E 5M**: `0.43/0.44 → 0.20–0.21 s` (**`25.0M rows/s`**, `2.12×`, RSS `−18.8%`); `recv_only` `45.5M rows/s`.
- Fixed `list_with_capacity` overflow guard (`GiveUp` trap instead of `0`) and `embedded-static` chunk check.

## [4.12.0] - 2026-12-24
- Zero-Rc `std::json::get*`, single-pass SWAR `text::concat`, relaxed arena range bounds (`gateway_policy_100k` → `61.36 ms`).
- Direct canonical streaming serialization in `parquet::scan_stream` (`1.43×–2.11×`, up to `20.7M rows/s`).
- Documented all 6 `KRONOS-001` ABI symbols.

## [4.11.0] - 2026-12-24
- Zero-copy JSON borrowing and single-alloc arena concat (`gateway_policy_100k`: `137.0 → 86.5 ms`).
- Register-cached scalar `ListPush` loops and loop versioning (`list_growth_100k`: `0.714 → 0.624 ms`, faster than Rust & Go).

## [4.10.0] - 2026-12-24
- Kronos `ADR-0006` prereqs: `std::socket::tls_accept` (with mTLS bypass fix), `std::tls::wire_ready`, `0600 O_NOFOLLOW` filesystem helpers, lazy `std::objectstore`.
- Deterministic property-based testing (`prop_*`) with shrinking and `--replay` in `helios test`.
- Multi-GPU Vulkan surface: `std::gpu::matmul_multi_device` (verified RTX 4060 Ti + RX 6700 XT).
- Register-based scalar fast-path ABI (`fib(40)` `−36.7%` cumulative from `v4.9.0`).
