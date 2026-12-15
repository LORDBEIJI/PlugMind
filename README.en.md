# PLUGMIND.

**Plug in. Think anywhere.**  
A portable, offline AI workspace that fits on a USB drive.

Run local chat, read PDF/DOCX documents, render math & diagrams, and analyze screenshots on Windows x64 — built with a Swiss Modernist monochrome & signal-red interface, `llama.cpp` (CPU + Vulkan), and zero cloud dependencies. **Bring your own GGUF model.**

[**Download `PlugMind-v1.0.1-win64.zip`**](https://github.com/LORDBEIJI/PlugMind/releases/latest/download/PlugMind-v1.0.1-win64.zip) · [中文说明](README.md) · [Agent Tuning Guide](AGENT_ADAPT_GUIDE.md)

![Paper theme showing a sample conversation in Chinese](docs/paper.png)

*The screenshot uses the real WebUI with a mocked backend; sample dialogue and speed figures are for visual preview.*

## Get started

1. Extract `PlugMind-v1.0.1-win64.zip` onto a USB drive or any local folder on a Windows x64 PC (PowerShell 5.1 enabled).
2. Download `Qwen3.5-2B-Q4_K_M.gguf` from [Unsloth's Qwen3.5-2B GGUF](https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/tree/main) into `models/`. For vision, also download `mmproj-F16.gguf` from the same repo and rename it to `Qwen3.5-2B-mmproj-F16.gguf`.
3. Double-click `启动AI.bat` and press Enter. PLUGMIND opens in your browser and runs 100% offline.

Use the top-left menu to hot-switch models (Router mode keeps one model resident in RAM at a time). Any other `.gguf` file placed at the top level of `models/` is discovered automatically.

## Moving between computers

Chats are stored in the current browser profile's IndexedDB per origin. Export all chats as JSON in Settings before moving to another PC, then import them there. If port `8080` is occupied and the launcher picks another port, the browser treats it as a separate origin.

## Build from source (no build step)

```powershell
git clone https://github.com/LORDBEIJI/PlugMind.git
cd PlugMind
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-engine.ps1
```

## Local OpenAI-compatible API

- Base URL: `http://127.0.0.1:8080/v1` (check the launcher window for the active port)
- Model: the exact model ID shown in the top-left switcher
- API Key: any non-empty string (e.g. `local`)

## License

[MIT](LICENSE) for PLUGMIND project code. `llama.cpp`, `KaTeX`, `PDF.js`, `Mermaid`, and user-supplied models retain their own licenses.
