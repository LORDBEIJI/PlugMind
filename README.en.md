![PLUGMIND. — Plug in. Think anywhere. Your AI. Your drive. Your rules.](docs/cover.png)

# PLUGMIND.

**Plug in. Think anywhere.** · **Your AI. Your drive. Your rules.**  
A portable, offline AI workspace that fits on a USB drive.

Run local chat, read PDF/DOCX documents, render math & diagrams, analyze screenshots, and generate or edit images locally on Windows x64 — built with a Swiss Modernist monochrome & signal-red interface, `llama.cpp` (CPU + Vulkan), `stable-diffusion.cpp` (Vulkan + CPU), and zero cloud dependencies. **Bring your own models.**

[**Download Latest `PlugMind-win64-portable.zip`**](https://github.com/LORDBEIJI/PlugMind/releases/latest/download/PlugMind-win64-portable.zip) · [All Releases](https://github.com/LORDBEIJI/PlugMind/releases) · [Image Studio](#image-studio-local-image-generation--reference-editing) · [中文说明](README.md) · [Agent Tuning Guide](AGENT_ADAPT_GUIDE.md)

> Includes `llama.cpp` Windows x64 CPU + Vulkan engines, `stable-diffusion.cpp` Vulkan + CPU image engine, and all offline WebUI dependencies (KaTeX, PDF.js, Mermaid). **No models bundled.** The download link always resolves to the latest stable release via automated GitHub Actions builds.

## Live Demo

![PLUGMIND live demo: USB launch, hot-switching local models, screenshot OCR, and streaming response](docs/demo.gif)

*Captured live 100% offline on Windows x64 from a USB drive: launcher startup, hot-switching to `Qwen3.5-2B (VISION)`, attaching a screenshot, and streaming a structured Markdown table.*

---

## Image Studio: Local Image Generation & Reference Editing

![PLUGMIND Image Studio offline samples: Z-Image-Turbo bilingual Swiss poster, FLUX.2-klein-4B photorealistic orbital spacecraft, and Z-Image-Turbo classical dancer](docs/image-studio-showcase.png)

*All three plates above were rendered 100% offline on an integrated AMD Radeon 880M iGPU (Vulkan) — zero cloud APIs, zero server-side filters.*

PLUGMIND integrates **Image Studio** directly into the same zero-build Swiss Modernist interface via a lightweight built-in PowerShell/.NET bridge (`scripts/sd-bridge.ps1`) — no Python, no ComfyUI, no extra runtime needed:

- **Zero Idle RAM (On-Demand Execution)**: Image models stay at `STANDBY` using **0 MB RAM / VRAM** while you chat. Clicking Generate automatically unloads any resident LLM from `llama-server`, runs `sd-cli.exe`, and immediately releases 100% of memory when finished or cancelled.
- **Complementary Apache 2.0 Models + One-Click Handoff**:
  - **`FLUX.2-klein-4B` (`IMAGE · EDIT`)**: Fast 4-step photorealistic text-to-image plus native **reference-image editing** (`Ctrl+V` a reference image or click **`EDIT REF`** beneath any generated image to refine details, swap backgrounds, or add objects).
  - **`Z-Image-Turbo` (`IMAGE · 中文`)**: Stroke-accurate bilingual Chinese & English typography for posters and graphic design (4-step fast / 8-step refined). Generated posters can be sent directly into `FLUX.2-klein-4B` via `EDIT REF`.
- **Single-Row Hardware Controls**: Switching to an image model adapts the composer bar to `Reference Image`, `SIZE (512 / 768 / 1024 / 3:4 / 4:3)`, and `STEP (4 / 8)`, with live sampling step progress, instant `STOP` cancellation, Lightbox zoom, lossless PNG download, and automatic `--vae-tiling` for `>= 1024×1024` on UMA iGPUs.

### Dedicated `image_models/` Directory

Keep image weights cleanly separated from LLMs by placing them in `image_models/`. Both `FLUX.2-klein-4B` and `Z-Image-Turbo` share the exact same `Qwen3-4B` text encoder (saving ~2.4 GB):

| Filename in `image_models/` | Size | Used By | Source |
| --- | --- | --- | --- |
| `Qwen3-4B-Instruct-2507-Q4_K_M.gguf` | ~2.3 GB | **Shared text encoder (both)** | [HuggingFace](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/tree/main) |
| `flux-2-klein-4b-Q4_K_M.gguf` | ~2.4 GB | `FLUX.2-klein-4B` diffusion | [HuggingFace](https://huggingface.co/unsloth/FLUX.2-klein-4B-GGUF/tree/main) |
| `flux2-vae.safetensors` | ~321 MB | `FLUX.2-klein-4B` VAE | [HuggingFace](https://huggingface.co/Comfy-Org/flux2-dev/tree/main/split_files/vae) |
| `z_image_turbo-Q4_K.gguf` | ~3.6 GB | `Z-Image-Turbo` diffusion | [HuggingFace](https://huggingface.co/leejet/Z-Image-Turbo-GGUF/tree/main) |
| `ae.safetensors` | ~320 MB | `Z-Image-Turbo` VAE | [HuggingFace](https://huggingface.co/Comfy-Org/z_image_turbo/tree/main/split_files/vae) |

> Standalone single-file `.safetensors` / `.gguf` checkpoints (such as SDXL community fine-tunes) dropped into `image_models/` are also auto-discovered. If `image_models/` is empty, PLUGMIND runs cleanly as a pure chat/vision workbench with zero errors.

<details>
<summary>View Paper, Ink, and Image Studio UI screenshots</summary>

![Paper theme real conversation with table and KaTeX math](docs/paper.png)

![Ink theme real model switcher showing local USB models](docs/ink.png)

![Image Studio output and LLM chat coexisting seamlessly in one thread](docs/image-studio-ui.png)

</details>

---

## Get started

1. Extract `PlugMind-win64-portable.zip` onto a USB drive or any local folder on a Windows x64 PC (PowerShell 5.1 enabled).
2. Download `Qwen3.5-2B-Q4_K_M.gguf` from [Unsloth's Qwen3.5-2B GGUF](https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/tree/main) into `models/`. For vision, also download `mmproj-F16.gguf` from the same repo and rename it to `Qwen3.5-2B-mmproj-F16.gguf`.
3. *(Optional)* Drop image generation weights into `image_models/` following the table above to enable local Image Studio.
4. Double-click `启动AI.bat` and press Enter. PLUGMIND opens in your browser and runs 100% offline.

Use the top-left menu to hot-switch between `TEXT & VISION` models (Router mode keeps one LLM resident in RAM) and `IMAGE STUDIO` models (zero idle RAM, on-demand execution). Any other `.gguf` file placed at the top level of `models/` is discovered automatically.

## Moving between computers

Chats (including generated image plates) are stored in the current browser profile's IndexedDB per origin. Export all chats as JSON in Settings before moving to another PC, then import them there. If port `8080` is occupied and the launcher picks another port, the browser treats it as a separate origin.

## Build from source & automated releases

```powershell
git clone https://github.com/LORDBEIJI/PlugMind.git
cd PlugMind
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-engine.ps1
```

Pushing any `v*` tag triggers `.github/workflows/release.yml` on `windows-latest` to fetch the latest `llama.cpp` (CPU + Vulkan) and `stable-diffusion.cpp` (Vulkan + CPU) binaries and publish both the version-agnostic `PlugMind-win64-portable.zip` and `PlugMind-<tag>-win64.zip` along with `SHA256SUMS.txt`.

## Local APIs

- **OpenAI-compatible Chat API**: `http://127.0.0.1:8080/v1` (check the launcher window for the active port), Model = exact model ID in top-left switcher, API Key = any non-empty string (e.g. `local`).
- **Local Image Bridge API**: auto-started on `http://127.0.0.1:8081` (or next free port) when `image_models/` contains supported weights (`/api/sd/status`, `/api/sd/generate`, `/api/sd/jobs/{id}`, `/cancel`).

## License

[MIT](LICENSE) for PLUGMIND project code. `llama.cpp`, `stable-diffusion.cpp`, `KaTeX`, `PDF.js`, `Mermaid`, and user-supplied models retain their own licenses.
