# Changelog (Public Mirror)

## [4.25.0] - 2027-01-01

### Added
- **In-process TLS 1.3 HTTP client (`HELIOS-HTTP-01`):** replaced all 4 `Command::new("curl")` subprocess paths in `std::http` (`body_stream`, `live_https`, `download_hop_https`, `request_stream_hop_https`) and temporary PEM handling in `request_mtls` with TCP + `tls_wire::TlsClientStream`, `TlsVerify::VerifyFull`, fail-closed system trust store, DNS/IP SAN verification, truncation detection (`close_notify`), and in-memory Ed25519 PKCS#8 mTLS (**100** HTTP tests, **29** TLS 1.3 loopback tests, zero `curl`).
- **Stdlib & lexer helpers (`TEXT-01`, `TERM-01`, `UI-07`):** `\uXXXX` Unicode escapes, `std::text::byte_at`, `std::json::array_items`, `std::term::term_to_html`, and `std::ui::ui_empty_state_heading`.
- **Rootless OCI container runtime:** private `devpts` at `/dev/pts` + `/dev/ptmx -> pts/ptmx` (`ORCH-BUG-03`), and `MAX_EXEC_TIMEOUT_MS` raised to 24 h (`ORCH-FEAT-04`).

### Fixed
- **`std::container` seccomp allowlist:** added `epoll_wait` (`x86_64`), `epoll_pwait2`, `clone3`, `execveat`, `fork` (`x86_64`), and `vfork` (`x86_64`).

## [4.24.2] - 2026-12-31

### Added
- **`std::container` shared network namespace joining:** `container_start` now reads `linux.namespaces` from the bundle `config.json` and joins an existing network namespace via `setns(CLONE_NEWNET)` when a `{"type":"network","path":"/proc/<pid>/ns/net"}` entry is present.

### Fixed
- **`std::oci::runtime_spec_validate`:** preserved optional non-empty `linux.namespaces[].path` entries (rejecting non-strings, NUL bytes, relative paths, and `..` components) instead of silently stripping them to `{"type": name}`.
- **`std::container` rootless shared-namespace pods:** automatically joined the leader's user namespace (`/proc/<pid>/ns/user` or explicit `{"type":"user","path":"..."}`) via `setns(CLONE_NEWUSER)` before `setns(CLONE_NEWNET)`, skipping `unshare(CLONE_NEWUSER)` and `setgroups`/`uid_map`/`gid_map` writes.
- **`std::container` seccomp allowlist & loopback:** added `connect`, `getpeername`, `getsockopt`, `recvmsg`, `sendmsg`, and `shutdown` to `SECCOMP_ALLOW`, and brought `lo` up (`IFF_UP | IFF_RUNNING`) inside newly created `CLONE_NEWNET` namespaces.
- **`std::net::udp_send_bytes`:** included the underlying OS error detail in the failure message.

## [4.24.1] - 2026-12-31

### Fixed
- **`std::container` seccomp allowlist:** added `bind`, `fchmodat`, `listen`, `getsockname`, `setsockopt`, and (`x86_64`) `accept`/`chmod` (`accept4` and `fchmod` were already allowed) so rootless HTTP/TCP services can bind and listen inside containers.
- **`std::container::container_start` (rootless shim stdio leak):** detached the shim parent's `stdin`/`stdout`/`stderr` (`dup2` to `/dev/null`, or `close` on failure) before `waitpid(grandchild)` so callers with piped stdout/stderr receive EOF as soon as `start` returns.
- **`std::toml::is_valid`:** fell back to `parse_nested_document` so valid multiline arrays (e.g. `copy = [\n  "dir:/",\n]`) and nested TOML documents return `true`, matching `std::toml::parse_nested`.

## [4.24.0] - 2026-12-31

### Added
- **Storage, HA, Container & TOML-first IaC Wave (`STORE-002`, `HA-002`, `CTR-002`, `IAC-002`):** `+15` additive stdlib rules, `+21` tests, `+1` parity case (**`2,262` rules / `159` modules**, **`9,888` production tests**, **`661` parity cases**, **`FROZEN_SURFACE = 13_325_483_175_111_647_685`**), zero breaking changes, zero C dependencies:
  - `std::objectstore` (`STORE-002`, +7): `obj_bucket_set_versioning`, `obj_list_versions`, `obj_set_retention` (WORM `governance`/`compliance`/`legal_hold`), `obj_multipart_{init,upload_part,complete,abort}`.
  - `std::ha` (`HA-002`, +3): `ha_constraint_order`, `ha_constraint_colocate` (affinity / anti-colocation), `ha_constraints_list` with conflict detection and topological ordering in `ha_tick`.
  - `std::container` (`CTR-002`, +2): `container_volume_validate` (TOML `[[mounts]]` with sensitive-host guards and `mount_digest`), `container_stats` (live cgroup v2 stats, `with sys, fs`).
  - `std::state` & `std::system` (`IAC-002`, +3): `import_plan_json` (Terraform plan JSON migrator with secret redaction), `inventory_parse` (TOML inventory), `inventory_from_ini` (Ansible INI → canonical TOML migrator).

## [4.23.0] - 2026-12-31

### Added
- **Modern Zero-JS Web UI (`UI-002`) & Agent-Style TUI (`TERM-002` + `TERM-003`):** `+20` new stdlib rules, `+30` tests (**`2,247` rules / `159` modules**, **`9,867` production tests**, **`660` parity cases**, **`FROZEN_SURFACE = 5_381_471_040_794_120_490`**), zero C dependencies, zero external JS/frameworks:
  - `std::ui` (`UI-002`): `ui_zero_js_drawer`, `ui_zero_js_popover`, `ui_zero_js_tabs`, `ui_zero_js_theme_toggle`, `ui_zero_js_shell`, `ui_zero_js_form` (native HTML5/CSS3, 0 `<script>`, 0 external URLs, strict XSS/action gate).
  - `std::term` (`TERM-002`): `term_theme_style` (5 palettes), `term_input_box`, `term_select_list`, `term_tabs`, `term_modal`, `term_status_bar`, `term_enable_mouse`, `term_disable_mouse` (`with io`), and SGR 1006 mouse parsing in `term_parse_event`.
  - `std::term` (`TERM-003`): `term_markdown`, `term_diff_view`, `term_tool_card`, `term_spinner_frame`, `term_box_rounded`, `term_progress_bar` (rounded boxes, subtle theme roles, ESC/CSI/OSC sanitization).

### Documentation
- `docs/std/mcp.md`: cross-referenced `std::sandbox::jail_create` and `std::sandbox::jail_close` in *The jail gates every method*.

## [4.22.0] - 2026-12-31

### Added
- **Command-Buffer Built-in GPU Recording (`GPU-013`):** `+4` new rules in `std::gpu` (`with sys, fs`, zero JSON, zero C dependencies — **`2,227` rules / `159` modules**, **`9,837` production tests**, **`FROZEN_SURFACE = 10_825_812_867_095_868_610`**) amortizing one `vkQueueSubmit + fence` across chained kernels:
  - `cmd_matmul(cmd, a, b, out)` (reuses `MATMUL_TILED_SPIRV` / fallback `MATMUL_SPIRV`).
  - `cmd_elementwise(cmd, a, b, out, op)` (`add`/`sub`/`mul`/`div`/`relu`/`gelu`/`silu`, supports in-place aliasing).
  - `cmd_softmax(cmd, input, out)` (stable row-wise softmax).
  - `cmd_conv2d(cmd, input, kernel, out, ...)` (direct `CHW` convolution).
- **Amortized RTX 4060 Ti latency:** `elementwise add 1024×1024` `0.1319 → 0.0206 ms/op` (**`6.42×`**), `softmax 1024×1024` `0.1729 → 0.0271 ms/op` (**`6.39×`**), `conv2d 2048×2048` `0.3991 → 0.1540 ms/op` (**`2.59×`**).

## [4.21.0] - 2026-12-31

### Added
- **Persistent Zero-JSON GPU Primitives (`GPU-012`):** `+4` new rules in `std::gpu` (`with sys, fs`, pure `vulkan1.0` SPIR-V validated with `spirv-val`, zero C dependencies — **`2,223` rules / `159` modules**, **`9,832` production tests**, **`FROZEN_SURFACE = 14_311_592_695_288_941_022`**):
  - `buffer_elementwise(a, b, op)` (`add`/`sub`/`mul`/`div`/`relu`/`gelu`/`silu`, `0–1.51e-7` diff, `0.08–0.18 ms`).
  - `buffer_reduce(handle, op)` (`sum`/`max`/`min`/`mean`, shared-memory reduction, `0–2.14e-7` mean diff, `0.02–0.14 ms`).
  - `buffer_softmax(handle)` (stable row-wise softmax, `2×600` `8.91e-10` diff, `0.104 ms`).
  - `buffer_conv2d(...)` (direct `CHW` convolution with grid-stride loop, `2048×2048` `0` diff, `0.393 ms`).

## [4.20.1] - 2026-12-30

### Performance
- **`std::gpu::buffer_matmul` (`GPU-011`):** added `MATMUL_TILED_SPIRV` (`vulkan1.0`, `64×64` workgroup tile, `8×4` register micro-tile, `vec4` loads/stores, `fma`, shared-memory padding) with exact fallback to `MATMUL_SPIRV` `16×16`:
  - **RTX 4060 Ti kernel:** `512×512` `0.157 → 0.033 ms` (**`4.76×`**, tied with cuBLAS `0.031 ms`), `1024×1024` `1.121 → 0.217 ms` (**`5.17×`**), `2048×2048` `8.910 → 1.543 ms` (**`5.77×`**, `1.9×` faster than TF CUDA kernel, `1.18×` of cuBLAS).
  - **API end-to-end:** `2048×2048` `9.761 → 1.822 ms` (**`5.36×`**).
  - **Exactness:** `max_abs_diff = 0.000e0` vs fallback on `512`/`1024`/`2048`, identical across RTX 4060 Ti and RX 6700 XT (`66/66` GPU tests).

## [4.20.0] - 2026-12-30

### Added
- **Pure Scientific & Vision Completion Wave (`DS-018`..`DS-024`):** `+23` new stdlib rules, `+100` tests, `+5` parity cases (**`2,219` rules / `159` modules**, **`9,824` production tests**, **`660` parity cases**), pure Rust with zero C dependencies:
  - `std::image` (`DS-018`): `read_jpeg` (`with fs`, baseline SOF0 decoder with YCbCr 4:4:4/4:2:2/4:2:0, DQT/DHT/DRI/SOS, IDCT 8x8, `O_NOFOLLOW`), `rgb_to_bgr`, `rgb_to_hsv`, `bgr_to_rgb`.
  - `std::image` (`DS-019`): `describe_brief`, `match_descriptors`, `homography_ransac`, `stitch_pair`, `graph_cut_segment`, `spectral_cluster_colors`.
  - `std::dl` (`DS-020`): `sequential_*` extended with `avg_pool2d`, `global_avg_pool2d`, `depthwise_conv2d`, `lr_schedule` (`constant`/`cosine`/`step`), and `val_split` (validation early stopping + best checkpoint tracking).
  - `std::image` (`DS-022`): `camera_project`, `camera_calibrate_dlt`, `fundamental_8point`, `triangulate_point`, `stereo_disparity_bm`.
  - `std::image` (`DS-023`): `optical_flow_lk`, `track_template_ncc`, `mjpeg_split_frames` (`with fs`), `camera_v4l2_probe` (`with sys, fs`).
  - `std::image` & `std::onnx` (`DS-024`): `ocr_segment_lines`, `ocr_segment_chars`, `ocr_match_templates`, `onnx_check_compat` (`with fs`).

### Fixed
- **Clippy & Parity Hygiene (`DS-021`):** fixed 2 pre-existing clippy warnings in `runtime/helios-rt/tests/ml.rs`, 2 `needless_range_loop` warnings in `runtime/helios-rt/src/nlp_struct.rs`, 1 `cargo fmt` line in `compiler/helios-typeck/src/lower/builtins_data_ml.rs`, repaired unclosed raw string in `tests/parity/src/cases.rs` (`dl_rnn_cnn_sequential`), and refreshed 7 drifted parity expectations.

## [4.19.0] - 2026-12-30

### Added
- **Full Python Ecosystem Parity Wave (`DS-011`..`DS-017`):** `+50` new stdlib rules, `+201` tests, `+3` parity cases (**`2,196` rules / `159` modules**, **`9,724` production tests**, **`655` parity cases**), pure Rust with zero C dependencies:
  - `std::http` (`DS-011`): `url_join`, `url_parse_query`, `url_encode`, `url_decode`, `robots_allowed`, `cookie_jar_parse`, `cookie_jar_header`, `html_parse`, `html_select`, `html_text`, `xml_parse`, `xml_select`.
  - `std::filesystem` (`DS-012`): `pdf_extract_text`, `docx_extract_text`, `xlsx_read_sheet` (`with fs`, pure-Rust zlib/ZIP).
  - `std::text` (`DS-013`): `sentence_split`, `remove_stopwords`, `stem_porter`, `ngrams`, `tfidf_fit_transform`, `cosine_similarity`.
  - `std::agent` (`DS-014`): `lda_fit`, `nmf_fit`, `ngram_lm_generate`, `pos_tag_simple`, `ner_extract_simple`, `intent_match`.
  - `std::dl` (`DS-015`): `rnn_cell_forward`, `lstm_cell_forward`, `gru_cell_forward`, `rnn_fit_bptt`, `batch_norm2d_backward`, plus `dropout`/`batch_norm`/`conv2d`/`max_pool2d`/`batch_size`/`patience` in `sequential_*`.
  - `std::ml` (`DS-016`): `gmm_fit_predict`, `isolation_forest_score`, `adaboost_fit_predict`, `voting_predict`, `tsne_embed`, `hierarchical_cluster`, `collab_recommend`, `q_learning_train`.
  - `std::image` & `std::onnx` (`DS-017`): `resize`, `rotate90`, `flip`, `median_filter`, `equalize_hist`, `harris_corners`, `homography_dlt`, `warp_perspective`, `read_png`, `write_png`, plus ONNX forward operators `Pad`, `Resize`, `LeakyRelu`, `Elu`, `Gather`, `Slice`.

### Fixed
- `std::oci::oci_runtime_spec_build`: accepts `env` in `overrides_json` alongside `env_extra`.
- `std::filesystem::copy_file`: preserves Unix permissions (`+x` / `0755`) from the source file.
- `std::http::download_file`: returns `Ok({status, headers, size: 0, sha256: ""})` on HTTP `401`/`403` without creating the destination file so private registries can read `WWW-Authenticate`.

## [4.18.0] - 2026-12-30

### Added
- **Streaming HTTP Client (`HTTP-CLIENT-STREAM-001`):** `std::http::{request_stream_open, request_stream_read, request_stream_close}` (`with net`) with incremental chunked/SSE decoding, safe redirects (stripping auth headers cross-origin), and hardened HTTPS/curl path.
- **Data Science & ML Final Parity (`DS-010a/b/c`):** `2,146` stdlib rules / `159` modules, `9,523` production tests:
  - `std::ml`: `count_vectorizer_matrix`, `column_transformer_fit_transform`, `pipeline_fit`, `pipeline_predict`.
  - `std::dl` / `std::tensor`: `mnist_extract`, `csv_batches`, `image_dir_manifest`, and Vulkan-backed `autograd_backward_gpu` (verified `max_abs_diff = 0` vs CPU).
  - `std::dataframe`: `dt_parse_epoch_days`, `dt_cast_date`, `handle_dt_cast_date`, `dt_sort`, `dt_resample_agg`.

### Changed
- `std::gpu` (Vulkan): raised `MAX_PERSISTENT_HANDLES` and `MAX_COMMAND_DESCRIPTOR_SETS` from `1,024` to `16,384` (zero extra overhead on `slim_leaf`).

### Fixed
- `std::container::container_start` (rootless Linux): verified end-to-end with `alpine:3.20` (no Docker, no `sudo`, no `tar`, no `gunzip`):
  - `chdir(canonical_rootfs)` after `MS_BIND|MS_REC` before `pivot_root`.
  - Mount `/proc`, `/dev`, and `/sys` before `umount2("/.pivot_root", MNT_DETACH)` (satisfies kernel `mount_too_revealing()`).
  - Bind-mount `/dev/{null,zero,full,random,urandom,tty}` from `/.pivot_root/dev/*` instead of `mknod` in rootless user namespaces.

## [4.17.1] - 2026-12-30

### Fixed
- `std::container::container_start` (rootless Linux): performed a second `fork()` after `unshare(CLONE_NEWPID)` + `setgroups`/`uid_map`/`gid_map` (with `pid_pipe`/`err_pipe` `O_CLOEXEC` to avoid `Command::pre_exec` pipe deadlocks and return the real PID 1 in the new PID namespace) so `/proc` mounts succeed without `EPERM`, and bind-mounted the canonical absolute rootfs path onto itself before `fchdir`/`pivot_root` to avoid `EINVAL`.

## [4.17.0] - 2026-12-30

### Added
- **Data Science & ML (`DS-001`..`DS-009`):** Complete functional parity across pandas, Polars, matplotlib/seaborn, scikit-learn, and Keras-style sequential models (`2,130` stdlib rules / `159` modules):
  - `std::dataframe` (`DS-001`, `DS-003`, `DS-009a`, handle plan polish): `show`, `to_markdown`, `fill_null`, `fill_null_stat`, `fill_null_text`, `is_null`, `rename_column`, `drop_column`, `value_counts`, `crosstab`, `str_transform`, `str_contains`, `str_extract`, `str_regex_replace`, `dt_part`, `dt_trunc`, `with_column_expr`, `when_then_otherwise`, `cast_column`, `describe_by_group`, `lazy_with_column_expr`, `plan_with_column_expr`, plus typed handle parity (`handle_with_column_expr`, `handle_when_then_otherwise`, `handle_cast_column`, `handle_fill_null_text`, `handle_dt_trunc`, `handle_str_extract`, `handle_str_regex_replace`).
  - `std::ml` (`DS-002`, `DS-004`, `DS-005`, `DS-008`): `knn_predict`, `gaussian_nb_train`, `gaussian_nb_predict`, `ridge_regression`, `lasso_regression`, `cross_val_score`, `permutation_importance`, `precision_recall_curve`, `count_vectorizer`, `multinomial_nb_train`, `multinomial_nb_predict`, `bernoulli_nb_train`, `bernoulli_nb_predict`, `grid_search`, `randomized_search`.
  - `std::dl` (`DS-006`, `DS-007`): `embedding_lookup`, `sequential_summary`, `sequential_fit`, `sequential_predict`, `sequential_evaluate`, `tokenize`.
  - `std::chart` (`DS-009b`): `scatter_grouped`, `bar_labeled`, `line_with_trend` (deterministic XML-escaped SVG).
- **HTTP Streaming & UI (`UI-NATIVE-001`):**
  - `std::http::{respond_stream_begin, respond_stream_chunk, respond_stream_end}` (`with net`, chunked HTTP/1.1 streaming with immediate flush).
  - `std::ui::{ui_multi_line_chart, ui_stacked_bar_chart}`, `data-hl-trigger="load"`, keyed focus/selection/scroll restoration, and opt-in `ui_zero_js` / `ui_native` (Wayland + Vulkan quad rasterizer) modules.
- **Compiler & Tooling Ergonomics (`DX-001`..`DX-004`):**
  - Rust-style raw string literals (`r"..."`, `r#"..."#`, up to 255 `#`) in lexer and grammar (`1,872` lines).
  - Multi-diagnostic `helios check` across imported files (`MAX_CHECK_DIAGNOSTICS = 64`).
  - `docs/adr/ADR-0014-named-and-default-args.md` (named and default arguments design ADR).

### Fixed
- `tooling/helios-density`: stopped rewriting qualified `show`/`print` after `::` or `.` and removed the `std::dataframe::print` workaround alias (`DX-001`).

## [4.16.1] - 2026-12-29

### Added
- `std::autodiff::synthesize_adjoint(function, num_inputs) -> Result<Text, Text>`: AOT reverse-mode adjoint GLSL 450 compute shader generator supporting both scalar expressions (bindings `0..2`) and semicolon-separated multi-output VJP expressions (adding binding `3` for `cotangents`), verified live on NVIDIA RTX 4060 Ti via `std::gpu` (`err < 1e-5`).
- `std::http::download_file(url, headers, dest_path, max_bytes) -> Result<Text, Text>` (`with net, fs`): streaming binary download to disk (`O_NOFOLLOW`, atomic rename, max 5 redirects, strips `Authorization`/`Proxy-Authorization`/`Cookie` cross-origin, streaming SHA-256).
- `std::http::respond_async_bytes(server, request, status, headers, body) -> Result<Boolean, Text>` (`with net`): binary-safe async HTTP responses preserving embedded NUL bytes.
- `std::compress::{gorilla_decode_checked, snappy_decompress_checked}`: explicit `Result<..., Text>` decoders alongside existing total decoders (`K2H-004`).
- `docs/adr/ADR-0013-modeling-ergonomics-roadmap.md`: evaluation of multiple dispatch, affine handle checks, and content-addressed MIR caching under Helios core invariants.

### Fixed
- `compiler/helios-typeck/src/project.rs`: self-qualified calls and constants inside imported modules (`K2H-002`) and module file attribution for merged-pass diagnostics naming qualified symbols (`K2H-001`).
- `runtime/helios-rt/src/autodiff.rs`: corrected `tanh` first and second derivatives (`1 - tanh²(x)` and `-2·tanh(x)(1 - tanh²(x))` instead of using the raw input `x`).
- `runtime/helios-rt/src/ui.rs`: removed extra closing brace in `ui_canvas_svg` pan/zoom controller script (`});}}})();` → `});}})();`).

## [4.16.0] - 2026-12-28

### Added
- **Push constants, specialization constants & batch command buffers (`GPU-008`)**: `std::gpu::{shader_load_spirv_ext, cmd_begin, cmd_dispatch, cmd_barrier, cmd_submit_wait, cmd_free}` (`with sys, fs`). On RTX 4060 Ti: 250 dispatches + 250 barriers + 1 submit/wait in **`801.462 µs`** (**`3.206 µs/dispatch`**, **~8.2–8.6×** faster than `GPU-007`).
- **Async GPU command submit & per-binding descriptor offsets (`GPU-010`)**: `std::gpu::{cmd_submit, cmd_poll, cmd_wait, cmd_dispatch_offsets}` (`with sys, fs`), verified live in parallel across **RTX 4060 Ti + RX 6700 XT** with `minStorageBufferOffsetAlignment` validation and `in_flight` UAF guards.
- **Compact `std::bytes` fast primitives (`BYTES-004`, `GPU-009`)**: `std::bytes::{write_u32_le, copy_range, repack_strided, to_text}` (`repack_strided` 1M blocks 34→36 B in **`13.45 ms`** `--opt-speed`) and `std::gpu::{buffer_write_bytes, buffer_download_bytes_into}` for in-place VRAM updates and partial downloads.
- **Orchestrator Tier 1 (`ORCH-001`, `ORCH-002`)**: `std::toml::{parse_nested, get_nested}` (canonical JSON with nested tables, `[[array_of_tables]]`, inline tables) and `std::oci::oci_layer_pack` (deterministic streaming `.tar.gz` writer with `openat`/`O_NOFOLLOW`, `diff_id`/`digest` SHA-256).
- **Orchestrator Tier 2 (`ORCH-003`, `ORCH-004`, `ORCH-005`)**: `std::container` (`pivot_root`, `seccomp-BPF`, `userns`, `/proc`/`/dev`/`/sys`, `O_NOFOLLOW` logs, `container_exec`, `container_logs`, `container_overlay_mount`), `std::netlink` (`bridge_create`, `veth_create`, `link_move_netns`, `nat_plan_rule`, `nat_apply_rule`), and `std::cluster_transport::{bind_mtls, peer_identity}` (Ed25519 mTLS, strict CIDR allowlist, `ZeroizingBytes`).
- **Orchestrator Tier 3 & E2E (`ORCH-006`, `ORCH-006B`, `ORCH-007`)**: `std::hypervisor::{vm_boot_plan, vm_boot_linux}` (`bzImage` HdrS, e820, `COM1`, `virtio-mmio` blk/net incl. non-blocking RX queue 0, KVM long mode, watchdog `SIGALRM`) and [`examples/18_orchestra/`](examples/18_orchestra/) E2E pipeline (byte-identical interpreter vs native ×4).

### Changed / Fixed
- **GPU & bytes 64-bit caps raised**: `MAX_PERSISTENT_BUFFER_BYTES` `1 → 32 GiB`, `MAX_SHADER_BINDINGS` `16 → 32`, `MAX_BYTES` (`std::bytes::new`) `256 MiB → 2 GiB`, `MAX_MMAP_BYTES` `64 GiB`.
- **Effect-law parity with `seccomp-bpf`**: Vulkan hardware rules (`buffer_*`, `shader_*`, `cmd_*`) declare `&[Effect::Sys, Effect::Fs]`, enabling `helios run` and `--interp` against real GPUs; `std::cluster_transport::{bind, bind_mtls}` declare `Effect::Sys` alongside `net` / `net, fs` for their listener thread (`clone`).
- **Docs**: fixed `std::fs::read_text` → `std::filesystem::read_text` in `docs/std/raft.md`.

### Surface & Tests
- **`2,066` rules** of **`159` modules** (`FROZEN_SURFACE = 202_208_847_211_913_050`), **`9,302` production tests**, **`652` parity cases** (`17/17`).

## [4.15.0] - 2026-12-28

### Added
- **Persistent VRAM GPU buffers (`GPU-006`)**: `std::gpu::{buffer_upload, buffer_matmul, buffer_download, buffer_free}` over `SESSION_POOL` (`f32`, monotonic `BTreeMap` handles, max `1024` handles / `1 GiB`). On RTX 4060 Ti (Vulkan): 5-matmul chain **`512³` `0.238 ms/call`**, **`1024³` `1.329 ms/call`** (`7.14×` vs Helios CPU, `14.99×` vs NumPy OpenBLAS `1t`), **`2048³` `9.75 ms/call`**.
- **Raw GPU byte buffers & custom SPIR-V (`GPU-007`)**: `std::gpu::{buffer_upload_bytes, buffer_download_bytes, shader_load_spirv, shader_dispatch, shader_free}` (`0x07230203` magic/alignment checks, zero JSON, `gpu::reset_state()` wired globally). On RTX 4060 Ti: 1,000 chained `shader_dispatch` calls at **`26.4–27.6 µs/dispatch`**.
- **Compact mutable `std::bytes` (`BYTES-001`, `BYTES-002`)**: `std::bytes::{new, len, get, set, count, free}` (`1 B/elem`, `0` grammar changes) with inline Cranelift `load8`/`store8` fast-path. `sieve_1m`: **`28.959 ms → 1.362 ms`** (`21.3×`), **`2,764 KB` RSS** (`3.5×` less than `List<Integer>`, ahead of Go `u8` `2.021 ms`).
- **Zero-copy `mmap` & typed views (`BYTES-003`)**: `std::bytes::{from_mmap, read_u32_le, read_f16, read_f32, write_f32}` reusing `O_NOFOLLOW` + `MADV_RANDOM` (64 MiB / 1,000 random reads: `+13.0 MB` native / `+4.1 MB` interp RSS, read-only guard on `set`/`write_f32`).
- **Windows x64 MSVC & branded WiX v5 MSI (`WIN-001`, `PKG-001`)**: `link_windows_msvc` (`link.exe` + `vswhere.exe` discovery + CRT libs), `helios_rt.lib` resolution, `Target::Native::triple()` unified with `host_triple()`, `WixUI_FeatureTree` wizard with Helios logo/license/books/man pages, and `doc.rs`/`viewer.rs` Windows browser discovery.
- **macOS `arm64` packaging & `kqueue` watcher (`MACOS-002`)**: real `kqueue` watcher and `packaging/macos/build_pkg.sh` bundling man pages and EN/ES offline books.

### Performance
- **Text/CSV parsing (`PERF-016`)**: fused arena allocations in `prearch_text_split`, `answer_error`, `answer_number`, strict ASCII `trim` fast-path, and `fast_num` decimal exact parsing. `text_parse_20k`: **`41.972 → 19.696 ms` slim** / **`14.843 ms` `--opt-speed`** (`1.76–2.42×` faster than Python, `0.00e+00` agreement).
- **Recursive scalar specialization (`PERF-017`)**: base-case unrolling in `codegen.rs` preserving `MAX_RECURSION_DEPTH = 1024`, `exit 71`, and checked arithmetic. `fib_40`: **`291.575 → 121.713 ms`** (`2.40×`, ahead of Rust `167.9 ms`, Blood `169.6 ms`, Go `291.3 ms`).
- **Vulkan `SESSION_POOL` reuse in `matmul_f32_on`**: `dispatch_pipeline` `2×2` probe **`110.549 → 0.023 ms`** (`4,725×`), `512³` **`149.852 → 32.752 ms`** (`4.58×`).

### Surface & Tests
- **`2,035` rules** of **`159` modules** (`FROZEN_SURFACE = 11_103_107_872_981_022_811`), **`9,226` production tests**, **`652` parity cases** (`17/17`).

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
