# Honest Limits (`v4.13.1`)

Helios Lang is in **public preview (pre-1.0)**. We believe publishing real limits builds more trust than marketing claims.

## Performance
- **`gateway_policy_100k`** (`43.46 ms`) is `~3.29×` faster than `v4.10.0`, but still trails the Rust reference (`~38.16 ms`).
- **`list_growth_100k`** (`0.624 ms`) beats Rust (`0.725 ms`) and Go (`1.109 ms`), but trails C (`0.569 ms`).
- **`pi_integration_50m`** (`38.05 ms`) is parity with Rust/Go and slightly behind C (`37.77 ms`).

## GPU & ML
- **Vulkan (real hardware):** pure-Rust dynamic `dlopen("libvulkan.so.1")` currently dispatches **`elementwise` (`add`/`mul` `f32`)**, **tiled `16×16` `matmul` (`f32`)**, and **weighted multi-GPU `std::gpu::matmul_multi_device`** (verified on NVIDIA RTX 4060 Ti + AMD Radeon RX 6700 XT).
- **CUDA:** discovery/probe only (`libcuda.so.1` + `cuInit`); no CUDA kernel dispatch yet.
- **Other GPU ops** (`reduce`, `conv2d`, `softmax`) execute on the deterministic CPU `wgsl_simd` backend.
- **Not a PyTorch/TensorFlow/CUDA training replacement.**

## Ecosystem & Distribution
- No public package registry yet.
- Signed release tarballs and the full Getting Started → Advanced PDF guide are coming soon.
- **Scope clarity:** Helios Lang does not replace cloud IAM, WAFs, or SIEM/AIDR platforms. It is a deterministic, kernel-sandboxed language and runtime designed to complement them.

## API Evolution
- Minor breaking cleanups (e.g., unifying `-1` sentinel returns in `hal` into `Result`) are deferred to `v5.0`.
