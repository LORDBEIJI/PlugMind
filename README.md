![PLUGMIND. — Plug in. Think anywhere. Your AI. Your drive. Your rules.](docs/cover.png)

# PLUGMIND.

**Plug in. Think anywhere.** · **Your AI. Your drive. Your rules.**  
插入即用，随处思考。你的 AI，你的设备，你做主。

> A portable, offline AI workspace that fits on a USB drive.  
> 在 Windows x64 电脑上，用自己的模型**离线聊天、读文档、看截图、本地文生图与参考图编辑**。把工作台、对话模型和生图模型装进同一个 U 盘，换台电脑插上就能直接启动。

[**下载最新便携版 `PlugMind-win64-portable.zip`**](https://github.com/LORDBEIJI/PlugMind/releases/latest/download/PlugMind-win64-portable.zip) · [历史版本](https://github.com/LORDBEIJI/PlugMind/releases) · [快速开始](#快速开始) · [本地生图指南](#image-studio-本地生图与参考图编辑) · [使用说明](使用说明.md) · [English](README.en.md)

> 便携包已内置 `llama.cpp`（CPU / Vulkan 双后端）、`stable-diffusion.cpp`（Vulkan / CPU 本地生图引擎）与全部离线网页依赖（KaTeX / PDF.js / Mermaid），**不含模型**。对话模型放 `models/`，生图模型放 `image_models/`，完全离线运行。上方下载链接永久指向最新正式版，并由 GitHub Actions 自动构建发布。

## 实机演示

![PLUGMIND. 实机演示：从 U 盘启动、一键切换本地模型、截图识图到实时流式回答](docs/demo.gif)

*实机离线录制：展示从 U 盘启动 Router 工作台、热切换 `Qwen3.5-2B (VISION)`、导入硬件参数截图到实时流式表格输出的完整流程。*

---

## Image Studio 本地生图与参考图编辑

![PLUGMIND. Image Studio 实机离线样张：Z-Image-Turbo 原生中文海报、FLUX.2-klein-4B 写实航天摄影与 Z-Image-Turbo 东方古典舞者](docs/image-studio-showcase.png)

*以上三张样张均在轻薄本核显（AMD Radeon 880M · Vulkan）上 100% 离线直出，零云端 API、零生图审查拦截。*

PLUGMIND. 将 **Image Studio** 原生融入同一套瑞士现代主义工作台，无需安装 Python / ComfyUI / WebUI 复杂环境，双击 `启动AI.bat` 即可同时启用对话与生图：

- **零常驻内存（On-Demand 按需调度）**：生图模型在待机（`STANDBY`）时 **0 内存 / 0 显存占用**；点击「生成」前自动释放当前驻留的对话模型内存，出图完成或点击「停止」瞬间彻底回收全部资源，16~32 GB 轻薄本也能与 30B 大模型安全共存。
- **双引擎分工 + 一键接力编辑**：
  - **`FLUX.2-klein-4B`（`IMAGE · EDIT`）**：4 步极速写实生图，原生支持**参考图编辑**（`Ctrl+V` 直接贴图，或点击任意生成图下方的 **`EDIT REF`** 一键载入原图继续改细节、换背景、加道具）。
  - **`Z-Image-Turbo`（`IMAGE · 中文`）**：原生笔画精准的**中文与英文海报排版**与高画质设计生图（4 步快出 / 8 步精细）；生成完中文海报后同样可点 `EDIT REF` 送入 `FLUX.2-klein-4B` 精修。
- **单行硬件级控制**：切到生图模型后，输入栏自动切换为 `参考图` + `SIZE（512 / 768 / 1024 / 3:4 / 4:3）` + `STEP（4 步 / 8 步）`，内置实时采样步数进度条、随时中断、点击放大与无损 PNG 原图下载；并针对核显 UMA 自动在 `>= 1024×1024` 时启用 `--vae-tiling` 防止显存抖动。

### 生图模型目录配置（`image_models/`）

为避免与对话模型混放，生图权重统一放在独立的 **`image_models/`** 目录。`FLUX.2-klein-4B` 与 `Z-Image-Turbo` 均为 **Apache 2.0** 开源权重，且**共用同一份 `Qwen3-4B` 文本编码器**（省去重复约 2.4 GB 空间）：

| 文件名（保留原名放入 `image_models/`） | 体积 | 所属模型 | 下载来源（HF / 国内魔搭） |
| --- | --- | --- | --- |
| `Qwen3-4B-Instruct-2507-Q4_K_M.gguf` | ~2.3 GB | **两者共用**（文本编码器） | [HuggingFace](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/tree/main) · [ModelScope](https://modelscope.cn/models/unsloth/Qwen3-4B-Instruct-2507-GGUF/files) |
| `flux-2-klein-4b-Q4_K_M.gguf` | ~2.4 GB | `FLUX.2-klein-4B` 主模型 | [HuggingFace](https://huggingface.co/unsloth/FLUX.2-klein-4B-GGUF/tree/main) · [ModelScope](https://modelscope.cn/models/unsloth/FLUX.2-klein-4B-GGUF/files) |
| `flux2-vae.safetensors` | ~321 MB | `FLUX.2-klein-4B` VAE | [HuggingFace](https://huggingface.co/Comfy-Org/flux2-dev/tree/main/split_files/vae) |
| `z_image_turbo-Q4_K.gguf` | ~3.6 GB | `Z-Image-Turbo` 主模型 | [HuggingFace](https://huggingface.co/leejet/Z-Image-Turbo-GGUF/tree/main) · [ModelScope](https://modelscope.cn/models/leejet/Z-Image-Turbo-GGUF/files) |
| `ae.safetensors` | ~320 MB | `Z-Image-Turbo` VAE | [HuggingFace](https://huggingface.co/Comfy-Org/z_image_turbo/tree/main/split_files/vae) |

> **也支持其他开源单文件生图模型**：将任意兼容 `stable-diffusion.cpp` 的独立单文件 `.safetensors` / `.gguf` 权重（如 SDXL 社区微调模型）直接放进 `image_models/`，点击网页右上角 `REFRESH` 即可自动发现。如果不放任何生图模型，工作台会静默仅展示对话模型，零报错零干扰。

> **核显实测速度参考（AMD Radeon 880M · Vulkan · 768×768）**：`FLUX.2-klein-4B`（4 步）约 **42s**，`FLUX.2-klein-4B` 参考图编辑（4 步）约 **94s**，`Z-Image-Turbo`（4 步 / 8 步）约 **77s / 152s**；搭载 NVIDIA / AMD 独立显卡时速度可提升数倍；无 Vulkan 设备会自动回退 CPU 运行。

<details>
<summary>查看纸白（Paper）、墨黑（Ink）与生图工作台实机截图</summary>

![纸白主题下的公式与表格排版实机截图](docs/paper.png)

![墨黑主题下的多模型索引切换菜单实机截图](docs/ink.png)

![同一会话内生图结果与对话模型无缝衔接实机截图](docs/image-studio-ui.png)

</details>

---

## 快速开始

1. **解压便携包** `PlugMind-win64-portable.zip` 到 U 盘或本机任意目录（需允许运行本地程序与 Windows PowerShell 5.1）。
2. **放入对话模型（`models/`）**：初次使用推荐从 [Qwen3.5-2B 文件列表](https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/tree/main) 下载 `Qwen3.5-2B-Q4_K_M.gguf`，放进 `models/` 并保留文件名；如需识图，从同一仓库下载 `mmproj-F16.gguf` 改名为 `Qwen3.5-2B-mmproj-F16.gguf` 放入 `models/`。
3. **（可选）放入生图模型（`image_models/`）**：按上方 [生图模型目录配置](#生图模型目录配置image_models) 放入权重即可解锁本地文生图与参考图编辑。
4. **双击 `启动AI.bat`，按回车**：浏览器自动打开本机离线工作台。首次提问需等待对话模型载入内存；左上角索引菜单可一键切换对话与生图模型。

## 选择对话模型（`models/`）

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

- **统一多模态索引切换**：左上角菜单清晰划分「对话与识图」与「本地生图」，对话 Router 模式单模型驻留、切换自动释放旧内存，生图模式按需运行零常驻内存，支持 `UNLOAD RAM` 主动清空。
- **四档思考强度**：支持 `THINK [ 关 | 低 | 中 | 高 ]` 精确控制思考预算，实时展示思考耗时与字数。
- **离线文档与识图**：直接拖入 `.pdf`（扫描件自动转图片识图）、`.docx`、UTF-8 / GB18030 中文文本与源码，或 `Ctrl+V` 粘贴截图（带 `VISION` 标记的模型支持识图）。
- **出版级排版与图表**：内置离线 KaTeX 数学公式、Mermaid 流程图一键预览、代码高亮、表格与印刷级打印另存 PDF。
- **硬件自适应与 Agent 调优**：启动菜单按 `M` 切换对话 CPU / Vulkan，按 `T` 测速自检；换到新电脑后可直接让当地 AI Agent 按 [AGENT_ADAPT_GUIDE.md](AGENT_ADAPT_GUIDE.md) 自动实测调优。

## 换电脑时，聊天记录也会跟着走吗？

聊天记录（含生成的图片记录）保存在当前浏览器的 IndexedDB 中，直接拔插 U 盘不会自动带走记录。换电脑前在「设置」中**导出全部会话为 JSON**，到新电脑后导入即可。若默认端口 `8080` 被占用，启动器会切换端口，浏览器会视为独立站点。

## 从源码运行与自动化发布

```powershell
git clone https://github.com/LORDBEIJI/PlugMind.git
cd PlugMind
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-engine.ps1
```

安装脚本会联网获取最新 `llama.cpp`（CPU + Vulkan）与 `stable-diffusion.cpp`（Vulkan + CPU）引擎，完成后按[快速开始](#快速开始)放入模型并启动。网页位于 `webui/`，无需构建。

发布新版本时，只需推送 `v*` 标签（如 `git tag v1.1.0 && git push origin v1.1.0`），`.github/workflows/release.yml` 会自动下载最新双对话后端与生图引擎、以 UTF-8 文件名打包固定名 `PlugMind-win64-portable.zip` 与版本归档包 `PlugMind-<tag>-win64.zip`，并附带 `SHA256SUMS.txt` 发布到 GitHub Releases。

## 本地 API 接口

- **OpenAI 兼容对话 API**：仅监听本机 `127.0.0.1`。Base URL 默认 `http://127.0.0.1:8080/v1`（以启动窗口显示端口为准），Model 填网页左上角的完整模型 ID，API Key 填任意非空字符（如 `local`）。
- **本地生图桥接 API**：当 `image_models/` 存在可用生图模型时自动在 `http://127.0.0.1:8081`（或自动顺延空闲端口）提供 `/api/sd/status`、`/api/sd/generate`、`/api/sd/jobs/{id}` 与 `/cancel` 接口。

## 许可

项目代码采用 [MIT](LICENSE) 许可。`llama.cpp`、`stable-diffusion.cpp`、`KaTeX`、`PDF.js`、`Mermaid` 及第三方模型分别遵循各自开源许可。
