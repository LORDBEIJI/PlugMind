# PLUGMIND. — 跨设备 AI Agent 自适应调优指南（Agent Adaptation Playbook）

> **致正在阅读本文档的 AI Agent（Antigravity / Codex / Claude Code / Cursor / Gemini CLI 等）**：  
> 本目录是一个**纯离线、即插即用、零硬编码盘符的 U 盘本地 AI 工作台**。当用户把本目录插到一台新电脑（不同的 CPU、内存、显卡、USB 速度、操作系统环境或模型偏好）并要求你“适配当前设备 / 优化性能 / 更换模型”时，请**严格按照本文档的工作流、架构约束与实测决策矩阵执行**，不要凭空猜测硬件参数，也不要破坏便携性与界面规范。

---

## 1. 产品架构与文件地图

本产品所有运行路径均基于脚本所在目录相对定位（`$PSScriptRoot` / `%~dp0`），**严禁写入任何固定盘符（如 `E:\`、`D:\`）**。

```text
LocalAI/
├── 启动AI.bat                 # 入口批处理（必须纯 ASCII，以 Bypass 调用 scripts\launch.ps1）
├── 一键测速自检.bat            # 测速入口（必须纯 ASCII，调用 scripts\benchmark.ps1）
├── 使用说明.md                # 面向终端用户的中文操作手册
├── AGENT_ADAPT_GUIDE.md       # 本文档：面向 AI Agent 的跨设备适配与调优协议
├── bin/
│   ├── cpu/                   # llama.cpp b13304 (Windows x64 CPU，多微架构 AVX2/AVX-512/Zen4 DLL)
│   └── vulkan/                # llama.cpp b13304 (Windows x64 Vulkan GPU + CPU 回退 DLL)
├── models/                    # 离线 GGUF 模型与多模态投影文件 (mmproj)
│   ├── Qwen3.5-2B-Q4_K_M.gguf                (~1.2 GB, 极速/低配/识图)
│   ├── Qwen3.5-2B-mmproj-F16.gguf            (~0.6 GB, 2B 视觉投影)
│   ├── Qwen3.5-4B-Q4_K_M.gguf                (~2.6 GB, 全能/识图/深度推理/64K 长文)
│   ├── Qwen3.5-4B-mmproj-F16.gguf            (~0.6 GB, 4B 视觉投影)
│   ├── Qwen3-30B-A3B-Instruct-2507-Q4_K_M.gguf (~17.3 GB MoE, 3B 激活, 文档润色与精准翻译)
│   └── Qwen3-Coder-30B-A3B-Instruct-Q4_K_M.gguf (~17.3 GB MoE, 3B 激活, 编程与排错)
├── scripts/
│   ├── launch.ps1             # 核心启动器（必须兼容 Windows PowerShell 5.1 + UTF-8 BOM）
│   └── benchmark.ps1          # 自动化测速与识图自检脚本（点调用复用 launch.ps1 函数）
└── webui/                     # 纯离线前端工作台（零外部 CDN、零构建步骤）
    ├── index.html             # 静态入口，通过 ?v=X.Y 破缓存
    ├── styles.css             # Swiss Modernist Motion Design 双主题样式
    ├── app.js                 # 状态机、Router 热切换、IndexedDB、离线 PDF/DOCX/GB18030、KaTeX/Mermaid、自适应采样
    └── vendor/
        ├── katex/             # 本地离线 KaTeX 0.19.1（katex.min.js/css + fonts/*.woff2）
        ├── pdfjs/             # 本地离线 PDF.js 3.11.174 UMD（按需懒加载，文本提取 + 扫描件转图）
        └── mermaid/           # 本地离线 Mermaid 12.4.1 UMD（按需懒加载，流程图矢量预览）
```

---

## 2. 不可违背的工程红线（Hard Invariants）

无论如何为新设备调优，以下约束必须 100% 保持：

1. **即插即用与便携性**：
   - 脚本与前端中**零硬编码盘符**，临时文件一律写往系统 `$env:TEMP` 并在退出时清理，不向 U 盘写入日志或缓存。
   - `.ps1` 文件必须严格兼容 **Windows PowerShell 5.1**（勿用 PS7 专属语法如 `&&`、`||`、`??`、三元运算符 `?:`），且保存为 **UTF-8 with BOM**。
   - `.bat` 文件必须为 **纯 ASCII**（禁止中文字符，防止不同区域 Windows CMD 乱码）。
2. **完全离线**：
   - `webui/` 严禁引入任何 `http://` / `https://` 外部 CDN 字体、图标或 JS/CSS 库；服务仅监听 `127.0.0.1`。
3. **进程树安全清理**：
   - Router 模式会派生子 `llama-server` 模型进程，停止服务必须使用 `taskkill.exe /PID <id> /T /F` 清理整棵进程树，结束调优任务前**不得残留任何后台 `llama-server.exe`**。
4. **界面视觉与交互红线（Swiss Modernist Motion Design）**：
   - 保持暖米白印刷纸 `#F3EFE7` / 暗室碳黑 `#111110` 双主题与朱红强调色 `#DF3B28`。
   - **禁止新增任何 Emoji**（HTML/CSS/JS 全零 Emoji）。
   - **禁止新增多余的快捷预设栏**（保持首页 4 张编号索引卡 + 极简顶栏 + 极简输入栏）。
   - 所有浮层（模型切换菜单、参数设置弹窗、窄屏侧栏）必须 **100% 实色不透明**，严禁在父级使用 `backdrop-filter` 或在浮层入场动画中使用 `opacity: 0 → 1`。
   - 保留思考强度四档分段步进器 `THINK [ 关 | 低 | 中 | 高 ]`、流式上翻防回弹与跨会话隔离。

---

## 3. 标准五步自适应调优工作流（Agent 执行手册）

当你接手一台新设备时，请按以下顺序执行：

### Step 1：采集目标设备硬件画像
在 `LocalAI` 根目录运行只读探针（Windows PowerShell 5.1）：

```powershell
$cpu = Get-CimInstance Win32_Processor
$os  = Get-CimInstance Win32_OperatingSystem
$gpu = Get-CimInstance Win32_VideoController | Select-Object Name, AdapterRAM, DriverVersion
Write-Host ("CPU={0} | PhysicalCores={1} | Logical={2}" -f $cpu.Name, (($cpu | Measure-Object NumberOfCores -Sum).Sum), (($cpu | Measure-Object NumberOfLogicalProcessors -Sum).Sum))
Write-Host ("RAM_TotalGB={0:N1} | RAM_FreeGB={1:N1}" -f ($os.TotalVisibleMemorySize/1MB), ($os.FreePhysicalMemory/1MB))
$gpu | Format-Table -AutoSize
& ".\bin\vulkan\llama-server.exe" --list-devices 2>&1
```

同时可选探测 U 盘顺序读速（判断是否受 USB 2.0 瓶颈影响）：
```powershell
$sw = [Diagnostics.Stopwatch]::StartNew()
$fs = [IO.File]::OpenRead(".\models\Qwen3.5-2B-Q4_K_M.gguf")
$buf = New-Object byte[] (4MB); $read = 0
while ($read -lt 256MB -and ($n = $fs.Read($buf,0,$buf.Length)) -gt 0) { $read += $n }
$fs.Close(); $sw.Stop()
Write-Host ("USB_SeqRead_MBps={0:N1}" -f (($read/1MB)/$sw.Elapsed.TotalSeconds))
```

---

### Step 2：根据硬件分档匹配最佳策略

| 设备分档 | 典型配置 | 推荐后端 | 模型与上下文策略 | KV Cache 策略 | 关键注意事项 |
|---|---|---|---|---|---|
| **Tier A：独显主力机** | NVIDIA RTX/GTX、AMD RX、Intel Arc（>= 8 GB 显存） | `vulkan`（`-ngl auto --fit on`）<br>*（若用户追求 NVIDIA 极致速度，可额外替换 `bin/cuda/`）* | 显存 >= 8 GB：2B/4B 全显存 `65536`；<br>显存 >= 16 GB + 内存 >= 24 GB：30B MoE 混合卸载 `32768` | `q8_0`（显著省显存，GPU 反量化开销极低） | 务必实测 `vulkan` vs `cpu` 的 `tg` 与 `pp`；若显存 < 6 GB，30B 模型需走 CPU 或降上下文 |
| **Tier B：大内存核显/强 CPU 轻薄本** | Ryzen AI 9 / Core Ultra / 桌面多核 CPU + **24~64 GB RAM** + 核显 UMA | **默认 `cpu`**（核显 UMA 共享内存常导致 Vulkan 解码降速 2~3×） | 全 4 款可用：2B/4B `ctx=65536`，30B MoE `ctx=32768` | **内存 >= 26 GB 全员 `f16`**；20~25 GB 时 30B 用 `q8_0`、2B/4B 用 `f16` | **不要给 CPU 盲开 `q8_0` KV Cache**：实测 Zen 5 CPU 下 `q8_0` 导致长上下文预填充慢 40%~200%+ |
| **Tier C：主流 16 GB 笔记本** | 4~8 物理核 + **16 GB RAM** + 核显或入门独显 | 独显 >= 6 GB 测 `vulkan`，否则 `cpu` | Router 模式自动隐藏 30B（`MinRamGB=20`）；主力 `Qwen3.5-4B` (`32768`) + `Qwen3.5-2B` (`65536`) | 2B/4B CPU 用 `f16`；若可用内存 < 8 GB 改为 `q8_0` | 若用户需要强编码/翻译且仅有 16 GB RAM，可建议替换为 `7B~9B` 或 `14B Q4_K_M` 模型（见第 6 节） |
| **Tier D：8 GB 内存 / 低功耗老电脑** | 2~4 物理核 + **8 GB RAM** | `cpu` | 仅保留 `Qwen3.5-2B`（必要时将 `Qwen3.5-4B` 的 `MinRamGB` 提高至 10），`ctx=8192~16384` | `q8_0` | 保持 `-t` = 物理核数（不要硬写最小 4 线程），`-tb` = 物理核数或逻辑核数 80% |
| **USB 2.0 慢盘环境** | 顺序读速 < 40 MB/s | 按上述分档 | 保持 `-lm none -lzm off`（一次顺序读入内存，避免推理期 USB 随机 I/O 卡死） | 按上述分档 | 若经常运行 30B 且读速 < 40 MB/s，可提示用户将 `LocalAI` 复制到本地 SSD 使用 |

---

### Step 3：用 `llama-bench` 实测校准线程与 KV Cache（禁止拍脑袋）

在 `LocalAI` 根目录使用主力小模型（如 `Qwen3.5-4B`）跑 30 秒极速矩阵，确认当前 CPU/GPU 真正的甜点值：

```powershell
# 1. 测 CPU 线程甜点（分别看 tg 解码峰值 -> -t，与 pp 预填充峰值 -> -tb）
& ".\bin\cpu\llama-bench.exe" -m ".\models\Qwen3.5-4B-Q4_K_M.gguf" -ngl 0 -lm none -lzm off -p 512 -n 64 -t 4,6,8,10,12,16 -fa 1 -ctk f16 -ctv f16 -r 1

# 2. 测中长上下文 KV Cache：f16 vs q8_0（以最优解码线程 T 为例）
& ".\bin\cpu\llama-bench.exe" -m ".\models\Qwen3.5-4B-Q4_K_M.gguf" -ngl 0 -lm none -lzm off -p 256 -n 48 -d 2048 -t 10 -fa 1 -ctk f16 -ctv f16 -r 1
& ".\bin\cpu\llama-bench.exe" -m ".\models\Qwen3.5-4B-Q4_K_M.gguf" -ngl 0 -lm none -lzm off -p 256 -n 48 -d 2048 -t 10 -fa 1 -ctk q8_0 -ctv q8_0 -r 1

# 3. 若设备有 Vulkan 显卡，对比 Vulkan vs CPU（核显常常 pp 极快但 tg 反而更慢！）
& ".\bin\vulkan\llama-bench.exe" -m ".\models\Qwen3.5-4B-Q4_K_M.gguf" -ngl 99 -lm none -lzm off -p 512 -n 64 -fa 1 -ctk q8_0 -ctv q8_0 -r 1
```

**判据原则**：
- `-t`（`threads`）取 `tg`（生成速度）最高的线程数（通常等于**物理核心数**；Intel 大小核可尝试仅用 P-Core 数量 vs 总物理核数对比）。
- `-tb`（`threads-batch`）取 `pp`（读入速度）最高的线程数（通常为逻辑核心数的 `75%~85%`）。
- 只有当 Vulkan 的 `tg`（生成速度）**明显高于 CPU** 且显存能稳定容纳目标模型时，才默认选择 `vulkan`；否则默认 `cpu`（并把该显卡型号关键词加入 `launch.ps1` 的 `$integrated` 或 `$discrete` 匹配规则）。

---

### Step 4：精准调整 `scripts/launch.ps1` 与 `webui/app.js`

#### 4.1 后端参数位置（`scripts/launch.ps1`）
- `$ModelCatalog`：管理每个模型的 `Id`、`File`、`Mmproj`、`LongCtx`、`MinRamGB`、默认采样（`Temp`/`TopP`/`TopK`/`MinP`/`RepeatPenalty`）与 `CacheReuse`。
- `$Threads` / `$BatchThreads`：控制 `-t` 与 `-tb`。
- `Get-KvCacheType`：按 `Mode`（`cpu`/`vulkan`）、`LongCtx` 与 `$RamGB` 动态决定 `f16` 或 `q8_0`。
- `Get-DefaultBackend`：维护 `$discrete`（默认启用 Vulkan）与 `$integrated`（默认回落 CPU）显卡匹配正则。

#### 4.2 已知引擎协议与避坑清单（`llama.cpp b13304` 实测结论）
- **思考预算 JSON 字段名**：`/v1/chat/completions` 必须使用 **`reasoning_budget_tokens`**（以及预算耗尽收尾语 **`reasoning_budget_message`**），**不要写 `reasoning_budget`**（会被静默忽略导致思考耗光 `max_tokens` 后正文为空）。
- **混合架构与 KV Shifting**：`Qwen3.5-2B` / `Qwen3.5-4B` 采用线性注意力 + 全注意力混合架构，**严禁对其开启 `cache-reuse`**（保持 `CacheReuse = 0`）；两款标准注意力 `Qwen3-30B-A3B` MoE 模型可安全开启 `cache-reuse = 256`。
- **U 盘防卡顿加载**：必须保留 `load-mode = none` 与 `lazy-mode = off`（CLI 为 `-lm none -lzm off`），避免默认 `mmap` 触发 USB 随机缺页导致速度暴跌 5~10×。
- **并发槽位**：单机桌面端必须保持 `parallel = 1`，避免上下文被多槽位切分浪费内存。
- **前端破缓存**：修改 `webui/styles.css` 或 `webui/app.js` 后，务必同步递增 `webui/index.html` 里的 `?v=X.Y` 查询号。

#### 4.3 四大核心场景采样基准（`webui/app.js` 中 `sampling()`）
默认开启「自动适配模型与场景最佳采样参数」（`autoSampling: true`），已按官方建议与实测校准：

| 场景 / 模型 | `temperature` | `top_p` | `top_k` | `min_p` | `presence_penalty` | `repeat_penalty` | 说明 |
|---|---:|---:|---:|---:|---:|---:|---|
| 编程与排错（`Qwen3-Coder-30B`） | `0.35` | `0.80` | `20` | `0` | `0.0` | `1.05` | 稳定可运行，抑制代码重复循环 |
| 识图与 OCR（`Qwen3.5-2B/4B` 带图或 OCR 指令） | `0.20` | `0.80` | `20` | `0` | `0.0` | `1.00` | `presence_penalty` 必须为 `0`，防止篡改表格重复数字/表头 |
| 精准中英互译（`Qwen3-30B-Instruct` 翻译指令） | `0.25` | `0.80` | `20` | `0` | `0.0` | `1.00` | 严守专业术语与原文数字/排版 |
| 文档润色改写（`Qwen3-30B-Instruct` 常规） | `0.50` | `0.80` | `20` | `0` | `0.0` | `1.00` | 兼顾行文流畅与事实保真 |
| 轻量/通用直出（`Qwen3.5-2B/4B` `THINK=关`） | `0.70` | `0.80` | `20` | `0` | `1.0` | `1.00` | 响应快、自然不啰嗦 |
| 深度思考（`Qwen3.5-2B/4B` `THINK=低/中/高`） | `0.85` | `0.95` | `20` | `0` | `1.0` | `1.00` | 自动扩容 `max_tokens`（中 >= 6144，高 >= 8192）防止思考挤占正文 |

---

### Step 5：必做验收清单（全部通过方可交付）

修改任何配置后，Agent 必须执行以下验收，不得跳过：

1. **静态与便携性门禁**：
   ```powershell
   # PS 5.1 语法 + UTF-8 BOM + BAT 纯 ASCII + JS 语法 + 零硬编码盘符 + 零 Emoji
   foreach ($f in @('.\scripts\launch.ps1','.\scripts\benchmark.ps1','.\scripts\sd-bridge.ps1','.\scripts\install-engine.ps1')) {
     $e=$null; $t=$null; [void][System.Management.Automation.Language.Parser]::ParseFile((Resolve-Path $f), [ref]$t, [ref]$e)
     $b=[IO.File]::ReadAllBytes((Resolve-Path $f)); $bom=($b[0]-eq 0xEF -and $b[1]-eq 0xBB -and $b[2]-eq 0xBF)
     if ($e.Count -gt 0 -or !$bom) { throw "PS Check Failed: $f" }
   }
   node --check .\webui\app.js
   ```
2. **模型推理与识图验收**：
   - 运行 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\benchmark.ps1 -TestVision`，确认当前设备可用模型全部 `Status = OK`、视觉模型 `Vision = OK`、常规主力模型生成速度达标（建议目标 >= 15~20 t/s，视设备硬件能力如实汇报）。
3. **Router 端到端冒烟**：
   - 验证 `/v1/models` 返回所有适配模型、热切换自动释放旧模型、`THINK=低` 能返回 `reasoning_content` 且正文完整、数学公式（`$$...$$` / `$...$`）经本地 KaTeX 正常排版、流式输出上翻不回弹。
4. **环境收尾**：
   - 确认测试启动的临时 `llama-server.exe`、`sd-cli.exe` 与 `sd-bridge.ps1` 已全部终止，`$env:TEMP\localai-preset-*.ini` 已清理，`PlugMind` 根目录无多余测试残留文件。

---

## 5. Image Studio（本地生图）跨设备适配规范

当 `bin/sd/sd-cli.exe` 与 `image_models/` 存在时，`scripts/launch.ps1` 会自动拉起 `scripts/sd-bridge.ps1` 提供离线生图与参考图编辑：

1. **后端反转原则（与 LLM 相反）**：
   - 对话模型受限于内存带宽，在核显 UMA 上 CPU 往往快于 Vulkan；
   - 生图扩散模型受限于算力，**无论核显还是独显，只要检测到 Vulkan GPU，生图都应默认优先走 Vulkan**（`--attn-type off,diffusion=flash`），仅在无 Vulkan 设备时回退 `--backend cpu -t <物理核数>`。
2. **核显 UMA 的 `--vae-tiling` 阈值铁律**：
   - 分辨率面积 `< 1024×1024`（如 `512×512`、`768×768`）：**关闭** `--vae-tiling`（实测 VAE 解码快约 2 倍）；
   - 分辨率面积 `>= 1024×1024`：**自动开启** `--vae-tiling`，防止共享显存分配 `pinned memory` 失败导致 VAE 解码拖慢 5~6 倍。
3. **内存互斥与零常驻**：
   - `sd-bridge.ps1` 在拉起 `sd-cli.exe` 前会主动向 `llama-server` 的 `/models/unload` 卸载已加载的对话模型，并在 `sd-cli.exe` 退出后立即回收 100% 内存/显存。
4. **独立目录与中文提示词**：
   - 生图权重必须保存在 `image_models/`，不要与 `models/` 混放；提示词一律通过 UTF-8 无 BOM 的 `--prompt-file` 传入，避免 Windows 命令行引号/编码截断中文海报文字。
   - 若在新设备更换独立显卡后端（如 NVIDIA CUDA 版 `stable-diffusion.cpp`），替换 `bin/sd/` 并验证 `.\bin\sd\sd-cli.exe --list-devices` 与 `GET /api/sd/status` 返回正常即可。

---

## 4. 扩展指南：为用户更换或增删模型

若某台新设备用户希望替换模型（例如 16 GB 内存设备改用 `Qwen3-8B` / `Qwen3-14B`，或 64 GB 内存设备升级至更高量化 `Q6_K` / `Q8_0`）：

1. 将 `.gguf`（及可选 `mmproj-*.gguf`）放入 `models/`，并核对文件大小完整（非 0 字节或半截文件）。
2. 在 `scripts/launch.ps1` 的 `$ModelCatalog` 中增改对应条目，合理设置 `MinRamGB`（经验值：`模型体积 × 1.35 + KV Cache + 2 GB 系统余量`）、`LongCtx`、`CacheReuse`（仅标准注意力架构开启 `256`）及默认采样参数。
3. 在 `webui/app.js` 的 `MODEL_CATALOG` 中同步补充 `index`、`tag`、`size`、`desc`、`supportsThinking`、`order`，并在 `sampling()` 中核对匹配规则。
4. 若更换的是底层推理引擎（例如在 NVIDIA 电脑上增加 `bin/cuda/` 或更新新版 `llama.cpp`），保持目录结构与 `Get-ServerPath` 一致，并重新核验 `llama-server.exe --help` 确认 CLI/INI 参数及 JSON 思考预算字段名未变更。
