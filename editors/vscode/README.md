# Helios for VS Code, Cursor and Antigravity

<p align="center">
  <img src="assets/helios-hero.png" alt="Helios — Safe, Deterministic Systems Language · SI Units & seccomp-BPF" width="760">
</p>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=helios.helios"><img alt="Marketplace" src="https://img.shields.io/badge/Marketplace-VS%20Code-007ACC?style=flat-square&logo=visualstudiocode"></a>
  <a href="https://open-vsx.org/"><img alt="Open VSX" src="https://img.shields.io/badge/Open%20VSX-007ACC?style=flat-square"></a>
  <img alt="Version" src="https://img.shields.io/badge/Helios-v4.13.1-e6a94a?style=flat-square">
  <img alt="Stdlib" src="https://img.shields.io/badge/stdlib-158%20modules%20%C2%B7%202%2C015%20rules-f6d07a?style=flat-square">
  <img alt="Units" src="https://img.shields.io/badge/SI%20units-114%20dimensions-38bdf8?style=flat-square">
  <img alt="Language" src="https://img.shields.io/badge/.hl%20%20%7C%20%20.hlnb-0b0f14?style=flat-square">
</p>

Official language support for the [Helios](https://github.com/cmarin78/helios-lang) `v4.13.1` platform across **VS Code**, **Cursor**, and **Antigravity IDE**. It connects to `helios-lsp`, `helios` CLI, `helios dap`, and interactive `.hlnb` notebooks in one VSIX package.

<p align="center">
  <img src="assets/helios-demo.gif" alt="Helios extension demo: SI unit completion, three-part diagnostics, helios test, and .hlnb notebooks" width="800">
</p>

## What it gives the editor

* **Three-part diagnostics** from `helios-lsp`: the rule, the exact place, and the fix — including dimensional unit mismatches and the 7 algebraic effects (`Cloud`, `Fs`, `Net`, `Time`, `Sys`, `Io`, `Rand`).
* **Hover, Go to Definition & References**: symbol types, SI dimensional formulas, and qualified standard-library paths.
* **Instant offline completion**: **158 modules**, **2,015 rules**, and **114 SI units** shipped inside the extension, plus scaffolding and `test_`/`prop_` snippets.
* **Native Formatting**: `Shift+Alt+F` (and `Helios: Format File`) formats buffers using `helios fmt`.
* **Interactive Notebooks (`.hlnb`)**: execute cells via `helios repl --protocol cells`, render `std::chart` / `std::chart3d` SVGs, interactive widgets, audio players, and columnar DataFrame/SQL tables.
* **Unit & Property Testing**: run `test_*` and `prop_*` deterministic tests (`SplitMix64` + shrinking) with `Helios: Run Tests`.
* **Integrated Debugger**: launch and step through `.hl` programs via `helios dap`.
* **Commands**: `Helios: Run File`, `Helios: Run in Terminal`, `Helios: Check Syntax & Types`, `Helios: Run Tests`, `Helios: Show MIR Plan`, `Helios: Format File`, and `Helios: Build Native Binary`.

## What it needs

The platform binaries on `PATH` (or configured via `helios.lspPath` and `helios.cliPath`):

```bash
cargo install --path tooling/helios-lsp
cargo install --path tooling/helios-cli
```

## Installing it

From sources:

```bash
cd editors/vscode
npm install
npx vsce package
code --install-extension helios-4.13.1.vsix
```

For **Cursor** or **Antigravity IDE**, install the exact same VSIX:

```bash
cursor --install-extension helios-4.13.1.vsix
antigravity --install-extension helios-4.13.1.vsix
```

## Instant completion

The extension completes Helios as you type **without waiting for the language server**, using `data/library.json` and `data/units.json` generated directly from the compiler's canonical catalogue and verified by CI guards:

* after **`std::`** — offers all **158 modules** of the standard library;
* after **`std::<module>::`** — offers all **2,015 rules** with signatures, effect laws, summaries, and parameter tab stops;
* inside **`Real<…>`** — offers all **114 SI units** with dimensional formulas (e.g. `newton = kg * m / s^2`, `watt = kg * m^2 / s^3`);
* anywhere else — scaffolds `fn main() with ...`, `struct` + `behavior`, `test_` unit tests, `prop_` property tests, `std::signal`, `std::sql`, and `std::state` blocks.

## Interactive REPL (`Shift+Enter`)

**`Shift+Enter`** sends the current selection — or the line under the cursor — to a persistent `Helios REPL` terminal running `helios repl`. Bindings persist across lines, and without a selection the cursor advances to the next non-empty line. Inside `.hlnb` notebooks, `Shift+Enter` runs the active cell.

## Interactive Notebooks (`.hlnb`)

The notebook controller drives `helios repl --protocol cells` so cell semantics match `helios notebook` and the Jupyter kernel:

* **Rich visual outputs**: `std::chart`, `std::chart3d`, `std::graph`, and `std::schematic` SVGs, `std::widget` micro-HMIs, `std::tensor` viewers, and `std::audio` players render natively.
* **Columnar DataFrame & SQL tables**: aligned columns, row counters, and alternating row shading.
* **Microsecond timing & clean cancellation**: exact cell duration in the cell status bar, and instant process cleanup on stop.

## Code review & quality (`helios lint`)

`helios lint` checks your code against the six platform rules and reports findings in the **Problems** panel (on save or via `Helios: Review Active File` / `Helios: Audit Workspace Quality`):

| Rule | What it enforces |
|---|---|
| `HL001` | Physical quantities carry their SI unit (`Real<meter>`, not naked `Real`) |
| `HL002` | Declared effects (`fs`, `net`, `time`, `cloud`, `sys`, `io`, `rand`) must be used |
| `HL003` | Naming conventions (`PascalCase` types, `snake_case` functions, `SCREAMING_SNAKE_CASE` constants) |
| `HL004` | Oversized or overly branchy functions belong in a `behavior for` block |
| `HL005` | Unused bindings are flagged and can be prefixed with `_` via Quick Fix (`Ctrl+.`) |
| `HL006` | Secrets belong in the encrypted vault (`std::secrets`), never in source literals |

## AI context & optional local copilot

* **Helios: Copy AI Prompt & Knowledge Context** copies `helios ai-context` (syntax, dimensional algebra, 7-effect law, and stdlib index) to the clipboard.
* **Helios: Generate AI Rules** writes `.cursorrules`, `.github/copilot-instructions.md`, or `HELIOS_AI_CONTEXT.md` in the workspace root.
* **Local Copilot (`Helios-LLM`, off by default)**: when `helios.ai.enabled` is toggled on from the status bar, connects to an OpenAI-compatible local endpoint (`http://127.0.0.1:8000/v1`) for ghost-text completions, diagnostic explanations (`Ctrl+.`), and sidebar chat.

## Visual identity

The extension carries the **official Helios branding**: a golden flame-ray solar ring on deep obsidian (`#0b0f14`).

<p align="center">
  <img src="icon.png" alt="Helios extension icon" width="96" height="96">
  <img src="icons/helios-file.png" alt="Helios .hl source file icon" width="96" height="96">
  <img src="icons/helios-notebook.png" alt="Helios .hlnb notebook icon" width="96" height="96">
</p>

* **Extension & Activity Bar**: the golden flame-ray solar ring on deep obsidian (`icon.png` / `icons/helios-activity.svg`).
* **Source Files (`.hl`)**: obsidian document badge with the golden solar emblem and high-contrast `HL` label.
* **Notebooks (`.hlnb`)**: spiral-bound obsidian notebook badge with the golden solar emblem and `HLNB` label.

Select the **Helios** file icon theme anytime via **Preferences: File Icon Theme** (`Ctrl+K Ctrl+T` / `Cmd+K Cmd+T`).
