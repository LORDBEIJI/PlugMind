# LOCAL.AI · A portable AI workspace for Windows

Run local chat, read documents and analyze screenshots from a USB drive or a local folder. The Windows x64 package includes llama.cpp with CPU and Vulkan support and all web assets. **Bring your own GGUF model.**

[Download the portable ZIP](https://github.com/LORDBEIJI/Local-ai-project/releases/latest/download/LocalAI-win64-portable.zip) · [中文说明](README.md)

![Paper theme showing a sample conversation in Chinese](docs/paper.png)

The Chinese interface is shown with simulated responses and speed figures.

## Get started

1. Extract the ZIP on a Windows x64 computer that allows local programs and Windows PowerShell 5.1.
2. Download `Qwen3.5-2B-Q4_K_M.gguf` from [Unsloth’s Qwen3.5-2B files](https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/tree/main) into `models/`. For vision, also download `mmproj-F16.gguf` from the same page and rename it to `Qwen3.5-2B-mmproj-F16.gguf`.
3. Double-click `启动AI.bat` and press Enter. The workspace opens in your browser. Once the engine and model are in place, you can work offline.

Use the top-left menu to switch models. The router keeps one model resident at a time. Other GGUF files in the top level of `models/` are detected automatically. Compatibility depends on the bundled engine and available memory.

## Moving between computers

Chats stay in the browser profile for the current origin. Export all chats as JSON in settings before moving, then import them on the other computer. If the launcher switches ports, the browser will use separate storage.

## Local API

Use the OpenAI-compatible endpoint at `http://127.0.0.1:8080/v1` with the model ID shown in the UI. Check the launcher for the actual port. If your client requires a key, enter `local`.

[MIT](LICENSE) covers the project code. Third-party software and models retain their own licenses.
