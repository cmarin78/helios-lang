# Getting Started — Helios Lang `v4.13.1`

## 1. Install (Linux `x86_64`)

Download the `v4.13.1` release tarball and verify its SHA-256 digest:

```bash
curl -fsSLO https://github.com/cmarin78/helios-lang/releases/download/v4.13.1/helios-v4.13.1-linux-x86_64.tar.gz
curl -fsSLO https://github.com/cmarin78/helios-lang/releases/download/v4.13.1/SHA256SUMS.txt
sha256sum -c --ignore-missing SHA256SUMS.txt

mkdir -p "$HOME/.helios/bin" "$HOME/.helios/lib"
tar -xzf helios-v4.13.1-linux-x86_64.tar.gz -C "$HOME/.helios"
export PATH="$HOME/.helios/bin:$PATH"
helios --version
```

> **Static / fast runtime archives:** `libhelios_rt.a`, `libhelios_rt_fast.a`, `libhelios_rt_musl.a`, and `libhelios_rt_musl_fast.a` are included inside `$HOME/.helios/lib/`.

## 2. Offline Agent Bootstrap

Helios Lang ships its machine-readable contract inside the binary — no internet or external documentation required:

```bash
helios --agent           # 10-line contract bootstrap for AI coding agents
helios learn --summary   # the whole language in one page
helios learn --emit      # canonical JSON bundle of modules, effects, diagnostics
```

## 3. Core Workflow

```bash
helios check examples/01_hello.hl
helios run   examples/01_hello.hl
helios run --interp examples/01_hello.hl   # reference interpreter (byte-identical)
helios build --opt-speed examples/01_hello.hl -o hello && ./hello
helios test  examples/03_property_test.hl  # runs test_* and prop_* with shrinking
```

## 4. Effect Law & Kernel Sandbox

Every side effect must be declared in the function signature using one or more of the 7 primitives:
`cloud`, `fs`, `net`, `time`, `sys`, `io`, `rand`.

- On Linux, declared effects compile into a **`seccomp-BPF`** filter before `main` runs (`TSYNC`, `x32` ABI blocked, `fchmodat2` gated by `fs`, `io_uring` gated by `sys && fs && net`).
- Undeclared syscalls fail with real **`EPERM`** from the kernel. See [`examples/02_sandbox_eperm.hl`](../examples/02_sandbox_eperm.hl).

## 5. Property-Based Testing (`prop_*`)

Write `prop_*` functions returning `Boolean` over scalar parameters (`Integer`, `Real`, `Boolean`, `Text`):

```bash
helios test --cases 500 --seed 42 examples/03_property_test.hl
helios test --replay <seed> examples/03_property_test.hl
```
