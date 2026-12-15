# LOCAL.AI — 便携离线多模型本地 AI 工作台

> **纯离线 · 零硬编码盘符 · 放入任意 GGUF 模型即插即用 · Swiss Modernist 离线 WebUI**

`LOCAL.AI` 是一套专为 **U 盘随身携带** 或 **本机离线部署** 打造的 Windows 本地大模型工作台。底层基于 `llama.cpp` Router 单模型驻留模式与 CPU/Vulkan 双后端自动适配，前端采用零构建、零外网 CDN 的 **Swiss Modernist Motion Design** 极简纸/墨双主题界面。

---

## 核心特性

- **放入任意 `.gguf` 模型开箱即用**：自动扫描 `models/` 目录下的所有 `.gguf` 模型（并自动配对同前缀的 `*mmproj*.gguf` 视觉投影文件），同时为 `Qwen3.5-2B`、`Qwen3.5-4B`、`Qwen3-30B-A3B-Instruct-2507`、`Qwen3-Coder-30B-A3B-Instruct` 内置了实测调优参数。
- **网页内一键热切换模型**：`llama-server` Router 模式最多同时驻留 1 款模型，切换时自动卸载旧模型释放内存，并支持一键 `UNLOAD RAM`。
- **硬件自适应引擎调优**：
  - 自动区分物理核（解码 `-t`）与逻辑批处理线程（预填充 `-tb`）；
  - 独立显卡自动启用 Vulkan GPU 加速，核显（UMA）自动优选 CPU 推理；
  - 内存充裕时自动使用原生 `f16` KV Cache 显著提速长上下文，低内存设备自动降级 `q8_0` 并隐藏超大模型防卡死；
  - 默认 `-lm none -lzm off` 顺序全量载入内存，消除 U 盘随机缺页卡顿。
- **100% 离线 Swiss Modernist 网页工作台**：
  - 暖米白印刷纸（`PAPER`）与暗室碳黑（`INK`）双主题，100% 实色不透明浮层；
  - 四档深度思考强度步进器 `THINK [ 关 | 低 | 中 | 高 ]`（基于 `reasoning_budget_tokens` 精确控预算 + 思考用时/字数统计）；
  - **纯离线文档与视觉能力**：直接 `Ctrl+V` 粘贴截图识图、拖入 **`.pdf`**（离线文本提取，扫描版自动转图片识图）、**`.docx`**（纯前端提取正文与表格）、**UTF-8 / GB18030** 中文文本及各类源码；
  - **纯离线排版与图表**：内置本地 **KaTeX 数学公式**、**Mermaid 流程图一键预览**、代码高亮、任务列表、嵌套列表与印刷级 `@media print` 另存 PDF；
  - **流畅长文交互**：流式输出可随时上翻不回弹（`↓ 回到底部`）、跨会话隔离不串台、会话搜索与双击重命名、编辑历史提问重发、实时上下文估算与超限拦截、IndexedDB 持久化 + JSON 跨电脑导入导出。
- **内置跨设备 AI Agent 调优协议（[AGENT_ADAPT_GUIDE.md](AGENT_ADAPT_GUIDE.md)）**：换到任意新电脑后，直接让当地 AI Agent 阅读该文档即可自动探测硬件、实测线程/KV 甜点值并完成全链路验收。

---

## 快速开始（两种方式）

### 方式 A（推荐 · 真正离线开箱即用）
1. 前往本仓库右侧 **[Releases](../../releases)** 下载最新的 **`LocalAI-win64-portable.zip`**（已内置 `bin/cpu` 与 `bin/vulkan` 双推理引擎）。
2. 解压到 U 盘或本地任意目录（支持随时换盘符）。
3. 将任意 `.gguf` 模型文件放入 `models/` 目录（若需识图，将对应的 `mmproj-*.gguf` 一并放入）。
4. 双击 **`启动AI.bat`**，直接按回车启动全能工作台，浏览器会自动打开本机离线网页。

### 方式 B（开发者 `git clone`）
```bash
git clone https://github.com/LORDBEIJI/Local-ai-project.git
cd Local-ai-project
```
1. 将任意 `.gguf` 模型放入 `models/` 目录。
2. 双击 **`启动AI.bat`**——首次运行若检测到缺少 `bin/` 推理引擎，会提示一键自动下载官方 `llama.cpp` Windows x64（CPU + Vulkan）引擎；也可提前运行：
   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-engine.ps1
   ```

---

## 推荐四模型全能组合（已内置实测调优参数）

你也可以放入任何自己喜欢的 GGUF 模型（如 Llama / DeepSeek / Gemma / Qwen 系列），`launch.ps1` 会自动发现并加入网页切换列表。以下四款已内置专属采样与上下文预设：

| 模型 ID | 推荐文件名（放入 `models/`） | 体积 | 擅长场景 |
|---|---|---:|---|
| `Qwen3.5-2B` | `Qwen3.5-2B-Q4_K_M.gguf` + `Qwen3.5-2B-mmproj-F16.gguf` | 1.2 + 0.6 GB | 秒开轻量问答、极速截图 OCR、低配电脑主力 |
| `Qwen3.5-4B` | `Qwen3.5-4B-Q4_K_M.gguf` + `Qwen3.5-4B-mmproj-F16.gguf` | 2.6 + 0.6 GB | 高精度识图/表格提取、深度推理、64K 长文 |
| `Qwen3-30B-A3B-Instruct-2507` | `Qwen3-30B-A3B-Instruct-2507-Q4_K_M.gguf` | 17.3 GB MoE | 长文档润色改写、精准中英双向翻译（32K） |
| `Qwen3-Coder-30B-A3B-Instruct` | `Qwen3-Coder-30B-A3B-Instruct-Q4_K_M.gguf` | 17.3 GB MoE | 代码编写、重构、排错调试（32K） |

---

## 目录结构

```text
Local-ai-project/
├── 启动AI.bat                 # 主启动入口（纯 ASCII，兼容任意 Windows 区域）
├── 一键测速自检.bat            # 全模型速度与识图自检入口
├── README.md                  # 项目简介与快速上手
├── 使用说明.md                # 详细中文使用手册
├── AGENT_ADAPT_GUIDE.md       # 跨设备 AI Agent 自适应调优协议
├── scripts/
│   ├── launch.ps1             # 核心启动器（自动发现 GGUF + 硬件自适应 + Router）
│   ├── benchmark.ps1          # 自动化测速与识图验证脚本
│   └── install-engine.ps1     # 一键下载官方 llama.cpp (CPU + Vulkan) 引擎
├── webui/
│   ├── index.html / styles.css / app.js
│   └── vendor/                # 离线 KaTeX 0.19.1 + PDF.js 3.11.174 + Mermaid 12.4.1
├── bin/                       # llama.cpp 引擎目录（Release 包内已附带）
└── models/                    # 放置任意 .gguf 模型文件
```

---

## OpenAI 兼容 API

服务启动后默认提供本机 OpenAI 兼容接口（仅监听 `127.0.0.1`）：
- **Base URL**：`http://127.0.0.1:8080/v1`
- **API Key**：任意非空字符串（如 `local`）
- **Model**：网页左上角模型列表中的完整模型 ID

## License

[MIT](LICENSE)（第三方推理引擎 `llama.cpp` 及前端离线库 `KaTeX`、`PDF.js`、`Mermaid` 分别遵循各自开源许可）
