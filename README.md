# LOCAL.AI · 把你的 AI 装进 U 盘

在 Windows x64 电脑上，用自己的 GGUF 模型离线聊天、读文档、看截图。把工作台和模型放在同一个文件夹里，换台电脑也能直接启动。

[**下载 Windows 便携版**](https://github.com/LORDBEIJI/Local-ai-project/releases/latest/download/LocalAI-win64-portable.zip) · [快速开始](#快速开始) · [使用说明](使用说明.md) · [English](README.en.md)

> 便携包已含 llama.cpp CPU / Vulkan 引擎和网页依赖，**不含模型**。只需准备一个兼容模型即可使用。

![纸白主题下的星轨摄影问答和参数表](docs/paper.png)

<details>
<summary>查看墨黑主题与模型切换菜单</summary>

![墨黑主题下的模型选择菜单](docs/ink.png)

</details>

截图使用实际网页和模拟接口，示例对话及速度数字仅用于展示界面。

## 快速开始

1. **解压便携包**到本机或 U 盘。电脑需允许运行本地程序和 Windows PowerShell 5.1。
2. **下载一个模型**。初次使用可从 [Qwen3.5-2B 文件列表](https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/tree/main) 选择 `Qwen3.5-2B-Q4_K_M.gguf`，直接放进 `models/`，保留文件名。
3. **双击 `启动AI.bat`，按回车**。浏览器会打开本机工作台。首次提问需要等待模型载入。

要识图，请从**同一模型仓库**下载 `mmproj-F16.gguf`，按下表改名后放进同一个目录并重启。只做文字问答可以跳过这一步。

## 选择模型

| 模型与下载 | 主文件 | 可选视觉投影文件 | 适合用途 |
| --- | --- | --- | --- |
| [Qwen3.5-2B](https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/tree/main) | `Qwen3.5-2B-Q4_K_M.gguf` | `Qwen3.5-2B-mmproj-F16.gguf` | 日常问答、截图文字提取 |
| [Qwen3.5-4B](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/tree/main) | `Qwen3.5-4B-Q4_K_M.gguf` | `Qwen3.5-4B-mmproj-F16.gguf` | 推理、表格与图像分析 |
| [Qwen3-30B-A3B-Instruct-2507](https://huggingface.co/unsloth/Qwen3-30B-A3B-Instruct-2507-GGUF/tree/main) | `Qwen3-30B-A3B-Instruct-2507-Q4_K_M.gguf` | — | 长文改写、翻译 |
| [Qwen3-Coder-30B-A3B-Instruct](https://huggingface.co/unsloth/Qwen3-Coder-30B-A3B-Instruct-GGUF/tree/main) | `Qwen3-Coder-30B-A3B-Instruct-Q4_K_M.gguf` | — | 编程、调试 |

> 国内网络不便访问 Hugging Face 时，可在 [ModelScope（魔搭社区）](https://modelscope.cn/models/unsloth/Qwen3.5-2B-GGUF/files) 搜索同名 `unsloth/*-GGUF` 仓库下载。

启动器按文件名匹配这四套预设，也会扫描 `models/` 顶层的其他 GGUF 文件。能否加载取决于引擎版本、模型架构和可用内存。模型许可请查看各自的发布页。

**内存参考**　工作台对上表四款预设的总内存筛选门槛依次为 4、6、20、20 GB。实际占用还受上下文长度、图像和其他程序影响。两款 30B 建议至少 24 GB 内存，单个模型文件约 17 GB，放入 U 盘前请确认支持大文件。

## 在工作台里可以做什么

- **切换模型**　左上角选择模型。Router 同时只保留一个模型，点击 `UNLOAD RAM` 可主动卸载。
- **阅读资料**　拖入 PDF、DOCX、中文文本或源码。扫描件和粘贴的截图需要视觉模型，查看模型旁的 `VISION` 标记。
- **整理结果**　支持 KaTeX 公式、Mermaid 流程图、代码高亮和表格。点击打印可另存为 PDF。
- **调整性能**　启动菜单按 `M` 切换 CPU / Vulkan，按 `T` 测速。启动器会根据硬件调整线程数与 KV 缓存。详见[调优指南](AGENT_ADAPT_GUIDE.md)。

## 换电脑时，聊天记录也会跟着走吗？

聊天记录保存在当前浏览器的 IndexedDB 中，复制 U 盘不会自动带走记录。换电脑前在设置中导出全部会话为 JSON，到新电脑后再导入。导出文件可能包含私人内容，请妥善保管。

如果打开工作台后看不到旧记录，先核对浏览器配置文件和地址栏端口。默认端口 8080 被占用时，启动器会另选端口，浏览器会把它当成另一个站点。

## 从源码运行

```powershell
git clone https://github.com/LORDBEIJI/Local-ai-project.git
cd Local-ai-project
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-engine.ps1
```

安装脚本需联网获取 llama.cpp，版本可能与便携包不同。完成后按[快速开始](#快速开始)放入模型并启动。网页位于 `webui/`，无需构建。

## OpenAI 兼容 API

服务只监听本机。客户端的 Base URL 默认填 `http://127.0.0.1:8080/v1`，端口以启动窗口为准。Model 填网页中的完整模型 ID。若客户端要求 API Key，可填 `local`。

## 许可

项目代码采用 [MIT](LICENSE) 许可。llama.cpp、KaTeX、PDF.js、Mermaid 及模型分别遵循各自许可。
