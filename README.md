![PLUGMIND. — Plug in. Think anywhere. Your AI. Your drive. Your rules.](docs/cover.png)

# PLUGMIND.

**Plug in. Think anywhere.** · **Your AI. Your drive. Your rules.**  
插入即用，随处思考。你的 AI，你的设备，你做主。

> A portable, offline AI workspace that fits on a USB drive.  
> 在 Windows x64 电脑上，用自己的 GGUF 模型离线聊天、读文档、看截图。把工作台和模型装进同一个 U 盘，换台电脑也能直接启动。

[**下载最新便携版 `PlugMind-win64-portable.zip`**](https://github.com/LORDBEIJI/PlugMind/releases/latest/download/PlugMind-win64-portable.zip) · [历史版本](https://github.com/LORDBEIJI/PlugMind/releases) · [快速开始](#快速开始) · [使用说明](使用说明.md) · [English](README.en.md)

> 便携包已内置 `llama.cpp` CPU / Vulkan 双后端引擎与全部离线网页依赖，**不含模型**。放入任意兼容 `.gguf` 模型即可离线运行。上方下载链接永久指向最新正式版，并由 GitHub Actions 自动同步发布。

## 实机演示

![PLUGMIND. 实机演示：从 U 盘启动、一键切换本地模型、截图识图到实时流式回答](docs/demo.gif)

*实机离线录制：展示从 U 盘启动 Router 工作台、热切换 `Qwen3.5-2B (VISION)`、导入硬件参数截图到实时流式表格输出的完整流程。*

<details>
<summary>查看纸白（Paper）与墨黑（Ink）双主题实机截图</summary>

![纸白主题下的公式与表格排版实机截图](docs/paper.png)

![墨黑主题下的多模型索引切换菜单实机截图](docs/ink.png)

</details>

---

## 快速开始

1. **解压便携包** `PlugMind-win64-portable.zip` 到 U 盘或本机任意目录（需允许运行本地程序与 Windows PowerShell 5.1）。
2. **放入一个模型**：初次使用推荐从 [Qwen3.5-2B 文件列表](https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/tree/main) 下载 `Qwen3.5-2B-Q4_K_M.gguf`，放进 `models/` 并保留文件名。
3. **双击 `启动AI.bat`，按回车**：浏览器自动打开本机离线工作台。首次提问需等待模型载入内存。

如需识图，请从**同一模型仓库**下载 `mmproj-F16.gguf`，按下表改名后放进 `models/` 并重启；只做文字对话可跳过。

## 选择模型

| 模型与下载 | 主文件 | 可选视觉投影文件 | 适合用途 |
| --- | --- | --- | --- |
| [Qwen3.5-2B](https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/tree/main) | `Qwen3.5-2B-Q4_K_M.gguf` | `Qwen3.5-2B-mmproj-F16.gguf` | 日常问答、极速截图文字提取 |
| [Qwen3.5-4B](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/tree/main) | `Qwen3.5-4B-Q4_K_M.gguf` | `Qwen3.5-4B-mmproj-F16.gguf` | 深度推理、表格与图像分析 |
| [Qwen3-30B-A3B-Instruct-2507](https://huggingface.co/unsloth/Qwen3-30B-A3B-Instruct-2507-GGUF/tree/main) | `Qwen3-30B-A3B-Instruct-2507-Q4_K_M.gguf` | — | 长文改写、润色、精准中英互译 |
| [Qwen3-Coder-30B-A3B-Instruct](https://huggingface.co/unsloth/Qwen3-Coder-30B-A3B-Instruct-GGUF/tree/main) | `Qwen3-Coder-30B-A3B-Instruct-Q4_K_M.gguf` | — | 代码编写、重构、排错调试 |

> 国内网络不便访问 Hugging Face 时，可在 [ModelScope（魔搭社区）](https://modelscope.cn/models/unsloth/Qwen3.5-2B-GGUF/files) 搜索同名 `unsloth/*-GGUF` 仓库下载。

启动器会按文件名自动套用这四套调优预设，也会自动扫描 `models/` 顶层的其他任意 `.gguf` 文件。能否加载取决于引擎版本、模型架构与可用内存。

**内存参考**：工作台对上表四款预设的总内存门槛依次为 4 / 6 / 20 / 20 GB。两款 30B 建议至少 24 GB 内存；单个模型约 17 GB，放入 U 盘前请确认文件系统支持大文件（推荐 `exFAT` / `NTFS`）。

## 视觉与核心体验

**PLUGMIND.** 采用**瑞士现代主义（Swiss Modernist）**黑白双色网格排版 + 信号红点缀，100% 离线零构建：

- **一键热切换模型**：左上角切换模型，Router 模式单模型驻留，切模型自动释放旧内存，支持 `UNLOAD RAM` 主动清空。
- **四档思考强度**：支持 `THINK [ 关 | 低 | 中 | 高 ]` 精确控制思考预算，实时展示思考耗时与字数。
- **离线文档与识图**：直接拖入 `.pdf`（扫描件自动转图片识图）、`.docx`、UTF-8 / GB18030 中文文本与源码，或 `Ctrl+V` 粘贴截图（带 `VISION` 标记的模型支持识图）。
- **出版级排版与图表**：内置离线 KaTeX 数学公式、Mermaid 流程图一键预览、代码高亮、表格与印刷级打印另存 PDF。
- **硬件自适应与 Agent 调优**：启动菜单按 `M` 切换 CPU / Vulkan，按 `T` 测速自检；换到新电脑后可直接让当地 AI Agent 按 [AGENT_ADAPT_GUIDE.md](AGENT_ADAPT_GUIDE.md) 自动实测调优。

## 换电脑时，聊天记录也会跟着走吗？

聊天记录保存在当前浏览器的 IndexedDB 中，直接拔插 U 盘不会自动带走记录。换电脑前在「设置」中**导出全部会话为 JSON**，到新电脑后导入即可。若默认端口 `8080` 被占用，启动器会切换端口，浏览器会视为独立站点。

## 从源码运行与自动化发布

```powershell
git clone https://github.com/LORDBEIJI/PlugMind.git
cd PlugMind
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-engine.ps1
```

安装脚本需联网获取最新 `llama.cpp`（CPU + Vulkan）引擎，完成后按[快速开始](#快速开始)放入模型并启动。网页位于 `webui/`，无需构建。

发布新版本时，只需推送 `v*` 标签（如 `git tag v1.1.0 && git push origin v1.1.0`），`.github/workflows/release.yml` 会自动下载最新双后端引擎、以 UTF-8 文件名打包固定名 `PlugMind-win64-portable.zip` 与版本归档包 `PlugMind-<tag>-win64.zip`，并附带 `SHA256SUMS.txt` 发布到 GitHub Releases。

## OpenAI 兼容 API

服务仅监听本机 `127.0.0.1`。客户端 Base URL 默认填 `http://127.0.0.1:8080/v1`（以启动窗口显示端口为准），Model 填网页左上角的完整模型 ID，API Key 填任意非空字符（如 `local`）。

## 许可

项目代码采用 [MIT](LICENSE) 许可。`llama.cpp`、`KaTeX`、`PDF.js`、`Mermaid` 及第三方模型分别遵循各自开源许可。
