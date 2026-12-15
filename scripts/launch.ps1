$ErrorActionPreference = 'Stop'
$RootDir = Split-Path -Parent $PSScriptRoot
$PresetCatalog = @(
    [pscustomobject]@{ Id='Qwen3.5-2B'; File='Qwen3.5-2B-Q4_K_M.gguf'; Mmproj='Qwen3.5-2B-mmproj-F16.gguf'; Label='约 1.2GB + 识图 | 秒开超轻'; LongCtx=$true; MinRamGB=4; Temp=0.7; TopP=0.8; TopK=20; MinP=0.0; RepeatPenalty=1.0; CacheReuse=0 }
    [pscustomobject]@{ Id='Qwen3.5-4B'; File='Qwen3.5-4B-Q4_K_M.gguf'; Mmproj='Qwen3.5-4B-mmproj-F16.gguf'; Label='约 2.6GB + 识图 | 全能识图/推理'; LongCtx=$true; MinRamGB=6; Temp=0.7; TopP=0.8; TopK=20; MinP=0.0; RepeatPenalty=1.0; CacheReuse=0 }
    [pscustomobject]@{ Id='Qwen3-30B-A3B-Instruct-2507'; File='Qwen3-30B-A3B-Instruct-2507-Q4_K_M.gguf'; Mmproj=$null; Label='约 17.3GB | 长文翻译 MoE'; LongCtx=$false; MinRamGB=20; Temp=0.6; TopP=0.8; TopK=20; MinP=0.0; RepeatPenalty=1.0; CacheReuse=256 }
    [pscustomobject]@{ Id='Qwen3-Coder-30B-A3B-Instruct'; File='Qwen3-Coder-30B-A3B-Instruct-Q4_K_M.gguf'; Mmproj=$null; Label='约 17.3GB | 专业编码 MoE'; LongCtx=$false; MinRamGB=20; Temp=0.4; TopP=0.8; TopK=20; MinP=0.0; RepeatPenalty=1.05; CacheReuse=256 }
)
function Get-DiscoveredModels {
    $modelsDir = Join-Path $RootDir 'models'
    $list = New-Object System.Collections.ArrayList
    $usedFiles = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    $usedIds = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)

    # 1. Include matched tuned presets first
    foreach ($preset in $PresetCatalog) {
        $pPath = Join-Path $modelsDir $preset.File
        if ([IO.File]::Exists($pPath) -and [IO.FileInfo]::new($pPath).Length -gt 0) {
            [void]$list.Add($preset)
            [void]$usedFiles.Add($preset.File)
            [void]$usedIds.Add($preset.Id)
            if ($preset.Mmproj) { [void]$usedFiles.Add($preset.Mmproj) }
        }
    }

    # 2. Auto-discover any additional .gguf models dropped into models/
    if (Test-Path -LiteralPath $modelsDir) {
        $allGguf = @(Get-ChildItem -LiteralPath $modelsDir -Filter '*.gguf' -File -ErrorAction SilentlyContinue | Sort-Object Name)
        $mmprojs = @($allGguf | Where-Object { $_.Name -match '(?i)mmproj' -and !$usedFiles.Contains($_.Name) })
        $customModels = @($allGguf | Where-Object { $_.Name -notmatch '(?i)mmproj' -and !$usedFiles.Contains($_.Name) -and $_.Length -gt 0 })
        foreach ($f in $customModels) {
            $base = [IO.Path]::GetFileNameWithoutExtension($f.Name)
            $cleanId = $base -replace '(?i)[-_](?:IQ\d+_[A-Z0-9_]+|Q\d+_[A-Z0-9_]+|F16|BF16|FP16)$', ''
            if ([string]::IsNullOrWhiteSpace($cleanId) -or $usedIds.Contains($cleanId)) { $cleanId = $base }
            [void]$usedIds.Add($cleanId)

            $matchedMm = $null
            foreach ($mm in $mmprojs) {
                $prefix = ($cleanId -split '[-_]')[0]
                if ($mm.Name -like "*$cleanId*" -or ($prefix.Length -ge 4 -and $mm.Name -like "*$prefix*")) {
                    $matchedMm = $mm.Name
                    break
                }
            }
            if (!$matchedMm -and $customModels.Count -eq 1 -and $mmprojs.Count -eq 1) {
                $matchedMm = $mmprojs[0].Name
            }

            $sizeGB = [Math]::Round($f.Length / 1GB, 1)
            $minRam = [int][Math]::Max(4, [Math]::Ceiling($sizeGB * 1.35 + 2.0))
            $labelTxt = if ($matchedMm) { "约 ${sizeGB}GB + 识图 | 自定义模型" } else { "约 ${sizeGB}GB | 自定义模型" }
            [void]$list.Add([pscustomobject]@{
                Id = $cleanId
                File = $f.Name
                Mmproj = $matchedMm
                Label = $labelTxt
                LongCtx = ($sizeGB -lt 6.0)
                MinRamGB = $minRam
                Temp = 0.7
                TopP = 0.85
                TopK = 40
                MinP = 0.05
                RepeatPenalty = 1.0
                CacheReuse = 0
            })
        }
    }

    if ($list.Count -eq 0) {
        return @()
    }
    return @($list.ToArray())
}
$ModelCatalog = Get-DiscoveredModels
$Names = @($ModelCatalog | ForEach-Object { $_.Id })
$WebDir = Join-Path $RootDir 'webui'
$Logical = [Environment]::ProcessorCount
$Physical = 0
try {
    $Physical = [int]((Get-CimInstance Win32_Processor -ErrorAction Stop | Measure-Object -Property NumberOfCores -Sum).Sum)
} catch {}
if ($Physical -lt 1) {
    $Physical = [int][Math]::Max(1.0, [Math]::Floor($Logical / 2.0))
}
$Threads = [int][Math]::Min([double]$Logical, [Math]::Max(1.0, [double]$Physical))
$BatchThreads = [int][Math]::Min([double]$Logical, [Math]::Max([double]$Threads, [Math]::Round($Logical * 0.8)))

function Get-SystemMemoryInfo {
    try {
        $os = Get-CimInstance Win32_OperatingSystem -ErrorAction Stop
        return [pscustomobject]@{
            TotalGB = [double]$os.TotalVisibleMemorySize / 1MB
            FreeGB  = [double]$os.FreePhysicalMemory / 1MB
        }
    } catch {
        Add-Type -AssemblyName Microsoft.VisualBasic
        $info = New-Object Microsoft.VisualBasic.Devices.ComputerInfo
        return [pscustomobject]@{
            TotalGB = [double]$info.TotalPhysicalMemory / 1GB
            FreeGB  = [double]$info.AvailablePhysicalMemory / 1GB
        }
    }
}
$HostMem = Get-SystemMemoryInfo

function Get-ServerPath($Mode) {
    Join-Path $RootDir "bin\$Mode\llama-server.exe"
}
function Get-SdCliPath {
    Join-Path $RootDir 'bin\sd\sd-cli.exe'
}
function Get-SdBridgeScript {
    Join-Path $PSScriptRoot 'sd-bridge.ps1'
}
function Get-DiscoveredImageModelNames {
    $dir = Join-Path $RootDir 'image_models'
    if (!(Test-Path -LiteralPath $dir)) { return @() }
    $files = @(Get-ChildItem -LiteralPath $dir -File -ErrorAction SilentlyContinue | Where-Object { $_.Length -gt 0 })
    if ($files.Count -eq 0) { return @() }
    $names = New-Object System.Collections.ArrayList
    $hasLlm = [bool]($files | Where-Object { $_.Name -match '(?i)qwen.*4b.*\.gguf$' })
    $hasFlux2Vae = [bool]($files | Where-Object { $_.Name -match '(?i)flux2[-_]?vae\.(safetensors|sft|gguf)$' })
    $hasAeVae = [bool]($files | Where-Object { $_.Name -match '(?i)(^ae\.|flux[-_]?ae\.).*(safetensors|sft|gguf)$' })
    if ($hasLlm -and $hasFlux2Vae -and ($files | Where-Object { $_.Name -match '(?i)flux[-_]?2[-_]?klein.*\.(gguf|safetensors|sft)$' })) {
        [void]$names.Add('FLUX.2-klein-4B')
    }
    if ($hasLlm -and $hasAeVae -and ($files | Where-Object { $_.Name -match '(?i)z[-_]?image[-_]?turbo.*\.(gguf|safetensors|sft)$' })) {
        [void]$names.Add('Z-Image-Turbo')
    }
    foreach ($f in $files) {
        if ($f.Extension -notmatch '(?i)^\.(gguf|safetensors|sft)$') { continue }
        if ($f.Name -match '(?i)(flux[-_]?2[-_]?klein|z[-_]?image[-_]?turbo|vae|^ae\.|clip|t5xxl|umt5|mmproj|lora|llm|qwen3[-_]?4b)') { continue }
        [void]$names.Add([IO.Path]::GetFileNameWithoutExtension($f.Name))
    }
    return @($names.ToArray())
}
function Start-SdBridge($SdPort, $LlamaPort) {
    $sdCli = Get-SdCliPath
    $bridgeScript = Get-SdBridgeScript
    if (![IO.File]::Exists($sdCli) -or ![IO.File]::Exists($bridgeScript)) { return $null }
    $psExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $args = '-NoLogo -NoProfile -ExecutionPolicy Bypass -File "{0}" -Port {1} -LlamaPort {2} -RootDir "{3}" -Backend auto' -f $bridgeScript, $SdPort, $LlamaPort, $RootDir
    $logBase = Join-Path $env:TEMP ("plugmind-sd-bridge-{0}-{1}" -f $PID, $SdPort)
    Start-ServerProcess $psExe $args $logBase
}
function Get-ModelEntry($Name) {
    foreach ($entry in $ModelCatalog) {
        if ($entry.Id -eq $Name) { return $entry }
    }
    throw "未知模型：$Name"
}
function Get-ModelPath($Name) {
    Join-Path $RootDir "models\$((Get-ModelEntry $Name).File)"
}
function Get-MmprojPath($Name) {
    $projector = (Get-ModelEntry $Name).Mmproj
    if ($projector) { Join-Path $RootDir "models\$projector" }
}
function Test-ModelFile($Path) {
    return ($Path -and [IO.File]::Exists($Path) -and [IO.FileInfo]::new($Path).Length -gt 0)
}
function Get-ModelContext($Entry,$BaseContext) {
    if ($Entry.LongCtx -and $BaseContext -ge 32768) { return 65536 }
    if ($Entry.LongCtx -and $BaseContext -ge 16384) { return 32768 }
    return $BaseContext
}
function Get-KvCacheType($Entry,$Mode,$RamGB = $HostMem.TotalGB) {
    if ($Mode -eq 'vulkan') { return 'q8_0' }
    if ($Entry.LongCtx) {
        if ($RamGB -ge 12) { return 'f16' }
        return 'q8_0'
    }
    if ($RamGB -ge 26) { return 'f16' }
    return 'q8_0'
}
function New-RouterPresetFile($Mode,$Context,$Port,$RamGB = $HostMem.TotalGB) {
    $path = Join-Path $env:TEMP ("localai-preset-{0}-{1}.ini" -f $PID,$Port)
    $lines = @(
        'version = 1'
        ''
        '[*]'
        'load-mode = none'
        'lazy-mode = off'
        'flash-attn = on'
        'parallel = 1'
        "ctx-size = $Context"
        "threads = $Threads"
        "threads-batch = $BatchThreads"
        'jinja = true'
        'metrics = true'
        if ($Mode -eq 'vulkan') {
            'n-gpu-layers = auto'
            'fit = on'
        } else { 'n-gpu-layers = 0' }
        foreach ($entry in $ModelCatalog) {
            $file = Get-ModelPath $entry.Id
            if (!(Test-ModelFile $file)) { continue }
            if ($RamGB -lt $entry.MinRamGB) { continue }
            $kvType = Get-KvCacheType $entry $Mode $RamGB
            ''
            "[$($entry.Id)]"
            "model = $file"
            $mCtx = Get-ModelContext $entry $Context
            if ($mCtx -ne $Context) { "ctx-size = $mCtx" }
            "cache-type-k = $kvType"
            "cache-type-v = $kvType"
            "temp = $($entry.Temp)"
            "top-p = $($entry.TopP)"
            "top-k = $($entry.TopK)"
            "min-p = $($entry.MinP)"
            "repeat-penalty = $($entry.RepeatPenalty)"
            if ($entry.CacheReuse -gt 0) { "cache-reuse = $($entry.CacheReuse)" }
            $mm = Get-MmprojPath $entry.Id
            if (Test-ModelFile $mm) { "mmproj = $mm" }
        }
    )
    [IO.File]::WriteAllLines($path,[string[]]$lines,[Text.UTF8Encoding]::new($false))
    return $path
}
function Get-VulkanInfo {
    $info = [pscustomobject]@{ Available = $false; Devices = @() }
    $exe = Get-ServerPath vulkan
    if (!(Test-Path -LiteralPath "$env:SystemRoot\System32\vulkan-1.dll") -or ![IO.File]::Exists($exe)) { return $info }
    $p = New-Object System.Diagnostics.Process
    try {
        $p.StartInfo.FileName = $exe
        $p.StartInfo.Arguments = '--list-devices'
        $p.StartInfo.UseShellExecute = $false
        $p.StartInfo.RedirectStandardOutput = $true
        $p.StartInfo.RedirectStandardError = $true
        $p.StartInfo.CreateNoWindow = $true
        [void]$p.Start()
        $outTask = $p.StandardOutput.ReadToEndAsync()
        $errTask = $p.StandardError.ReadToEndAsync()
        if (!$p.WaitForExit(15000)) { return $info }
        if ($p.ExitCode -ne 0) { return $info }
        $output = $outTask.Result + [Environment]::NewLine + $errTask.Result
        $info.Devices = @(foreach ($line in $output -split '\r?\n') {
            if ($line -match '^\s*Vulkan\d+\s*:\s*(\S.*)$') {
                $Matches[1].Trim() -replace '\s+\(\d+ MiB.*$',''
            }
        })
        $info.Available = $info.Devices.Count -gt 0
        return $info
    } catch { return $info }
    finally {
        try { Stop-LocalServer $p } catch {}
    }
}
function Test-Vulkan {
    return (Get-VulkanInfo).Available
}
function Get-DefaultBackend($VulkanInfo = (Get-VulkanInfo)) {
    $backend = 'cpu'
    $reason = '未检测到 Vulkan 显卡，使用纯 CPU'
    if ($VulkanInfo.Available) {
        $reason = '检测到核显(UMA)，默认使用 CPU 推理以获得更高生成速度（按 6 可切换 Vulkan）'
        $discrete = 'NVIDIA|GeForce|RTX|GTX|Quadro|Tesla|Radeon\s+(RX|Pro)|Arc(?:\(TM\))?\s+[AB]\d'
        $integrated = '780M|880M|890M|680M|Vega|Radeon\(TM\) Graphics|UHD|Iris|Intel\(R\) Graphics'
        foreach ($device in $VulkanInfo.Devices) {
            if ($device -match $discrete -and $device -notmatch $integrated) {
                $backend = 'vulkan'
                $reason = '检测到独立显卡，启用 Vulkan GPU 加速'
                break
            }
        }
    }
    return [pscustomobject]@{ Backend = $backend; Reason = $reason }
}
function Get-FreePort([int]$First) {
    foreach ($port in $First..($First+19)) {
        $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,$port)
        try {
            $listener.ExclusiveAddressUse = $true
            $listener.Start()
            return $port
        } catch [Net.Sockets.SocketException] { continue }
        finally { $listener.Stop() }
    }
    throw "端口 $First 至 $($First+19) 均不可用。"
}
function Start-LocalServer($Name,$Mode,$Port,$Context,$Log) {
    $file = Get-ModelPath $Name
    $exe = Get-ServerPath $Mode
    if ([IO.FileInfo]::new($file).Exists -eq $false -or (Get-Item -LiteralPath $file).Length -le 0) { throw "模型缺失或为空：$file" }
    if (![IO.File]::Exists($exe)) { throw "缺少程序：$exe" }
    $gpuArgs = '-ngl 0'
    if ($Mode -eq 'vulkan') { $gpuArgs = '-ngl auto --fit on' }
    $entry = Get-ModelEntry $Name
    $mCtx = Get-ModelContext $entry $Context
    $kvType = Get-KvCacheType $entry $Mode $HostMem.TotalGB
    $arguments = ('--host 127.0.0.1 --port {0} -m "{1}" --alias {2} -c {3} -np 1 -ctk {4} -ctv {4} -fa on {5} -lm none -lzm off -t {6} -tb {7} --temp {8} --top-p {9} --top-k {10} --min-p {11} --repeat-penalty {12} --jinja --metrics' -f $Port,$file,$Name,$mCtx,$kvType,$gpuArgs,$Threads,$BatchThreads,$entry.Temp,$entry.TopP,$entry.TopK,$entry.MinP,$entry.RepeatPenalty)
    if ($entry.CacheReuse -gt 0) { $arguments += ' --cache-reuse {0}' -f $entry.CacheReuse }
    $mm = Get-MmprojPath $Name
    if (Test-ModelFile $mm) { $arguments += ' -mm "{0}"' -f $mm }
    if ([IO.File]::Exists("$WebDir\index.html")) { $arguments += ' --path "{0}"' -f $WebDir }
    Start-ServerProcess $exe $arguments $Log
}
function Start-RouterServer($Mode,$Port,$Context,$PresetPath,$Log) {
    $arguments = '--host 127.0.0.1 --port {0} --models-preset "{1}" --models-max 1 --path "{2}"' -f $Port,$PresetPath,$WebDir
    Start-ServerProcess (Get-ServerPath $Mode) $arguments $Log
}
function Start-ServerProcess($exe,$arguments,$Log) {
    $options = @{
        FilePath = $exe
        WorkingDirectory = Split-Path -Parent $exe
        ArgumentList = $arguments
        NoNewWindow = $true
        PassThru = $true
    }
    if ($Log) {
        $options.RedirectStandardOutput = "$Log.out"
        $options.RedirectStandardError = "$Log.err"
    }
    $child = Start-Process @options
    try { [void]$child.Handle } catch {}
    return $child
}
function Stop-LocalServer($Process) {
    if (!$Process) { return }
    try {
        if (!$Process.HasExited) {
            try { & taskkill.exe /PID $Process.Id /T /F 2>$null | Out-Null } catch {}
            if (!$Process.HasExited) {
                try { $Process.Kill() } catch { if (!$Process.HasExited) { throw } }
            }
        }
        if (!$Process.WaitForExit(5000)) { throw "服务进程未退出，PID $($Process.Id)" }
    } finally { $Process.Dispose() }
}
function Wait-RouterServer($Process,$Url,$Timer) {
    Wait-LocalServer $Process $Url $Timer '/v1/models'
}
function Wait-LocalServer($Process,$Url,$Timer,$Endpoint='/health') {
    while ($Timer.Elapsed.TotalSeconds -lt 300) {
        if ($Process.HasExited) { throw "服务提前退出，退出码 $($Process.ExitCode)" }
        $response = $null
        try {
            $request = [Net.HttpWebRequest]::Create("$Url$Endpoint")
            $request.Proxy = $null
            $request.Timeout = 1000
            $request.AllowAutoRedirect = $false
            $response = $request.GetResponse()
            if ([int]$response.StatusCode -eq 200 -and !$Process.HasExited) { return }
        } catch [Net.WebException] {
            if ($_.Exception.Response) { $_.Exception.Response.Close() }
        } finally { if ($response) { $response.Close() } }
        Start-Sleep -Milliseconds 250
    }
    throw '加载超时（300 秒）。'
}

# 测速脚本通过点调用复用以上函数。
if ($MyInvocation.InvocationName -eq '.') { return }

if (![IO.File]::Exists((Get-ServerPath 'cpu')) -and ![IO.File]::Exists((Get-ServerPath 'vulkan'))) {
    Write-Warning '未检测到推理引擎 (bin\cpu\llama-server.exe)。'
    $instScript = Join-Path $PSScriptRoot 'install-engine.ps1'
    if ([IO.File]::Exists($instScript)) {
        $ans = Read-Host '是否自动下载官方 llama.cpp Windows x64 (CPU + Vulkan) 推理引擎？输入 Y 确认'
        if ($ans -eq 'Y' -or $ans -eq 'y') {
            & powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File $instScript
            if ($LASTEXITCODE -ne 0) { exit 1 }
        } else {
            Write-Host '你也可以从 GitHub Releases 下载包含 bin/ 的完整便携包后直接解压使用。'
            exit 1
        }
    } else {
        throw '缺少 bin\cpu\llama-server.exe，请先下载 llama.cpp 引擎。'
    }
}

$ram = $HostMem.TotalGB
$gpu = (Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue).Name -join '、'
if (!$gpu) {
    $gpu = (Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\0*' -Name DriverDesc -ErrorAction SilentlyContinue).DriverDesc -join '、'
}
if (!$gpu) { $gpu = '无法读取显卡名称' }
Write-Host ('CPU {0} 物理核 / {1} 线程（解码 {2} / 预填充 {3}）| 内存共 {4:N1} GB，可用 {5:N1} GB | 显卡 {6}' -f $Physical,$Logical,$Threads,$BatchThreads,$ram,$HostMem.FreeGB,$gpu)
if ($ram -lt 20) {
    Write-Host '提示：当前电脑内存低于 20 GB，工作台将自动隐藏需大内存的 30B 级模型以防内存溢出。' -ForegroundColor Yellow
}
$contextSize = 32768
if ($ram -lt 22) { $contextSize = 16384 }
if ($ram -lt 12) { $contextSize = 8192 }
$vulkanInfo = Get-VulkanInfo
$available = $vulkanInfo.Available
$selection = Get-DefaultBackend $vulkanInfo
$mode = $selection.Backend
Write-Host $selection.Reason -ForegroundColor Cyan
$label = '自动选择'
while ($true) {
    $ModelCatalog = Get-DiscoveredModels
    $Names = @($ModelCatalog | ForEach-Object { $_.Id })
    if ($ModelCatalog.Count -eq 0) {
        Write-Host ""
        Write-Warning ("models 目录暂无可用 .gguf 模型：{0}" -f (Join-Path $RootDir 'models'))
        Write-Host '请将任意 .gguf 模型（及可选 mmproj-*.gguf 识图投影文件）放入 models 目录，然后按回车重新扫描，或输入 0 退出。'
        $emptyAct = Read-Host '回车重扫 / 0 退出'
        if ($emptyAct -eq '0') { exit 0 }
        continue
    }
    $imgModels = Get-DiscoveredImageModelNames
    $sdReady = [IO.File]::Exists((Get-SdCliPath)) -and [IO.File]::Exists((Get-SdBridgeScript)) -and ($imgModels.Count -gt 0)
    $display = '纯 CPU'
    if ($mode -eq 'vulkan') { $display = 'Vulkan GPU' }
    Write-Host ""
    if ($sdReady) {
        Write-Host ("生图工作台：已就绪（检测到 {0} 款生图模型：{1}）" -f $imgModels.Count, ($imgModels -join '、')) -ForegroundColor Green
    }
    Write-Host ("[1] 启动全能工作台（推荐 · 网页内一键切换已检测到的 {0} 款对话模型{1}）" -f $ModelCatalog.Count, $(if ($sdReady) { " + $($imgModels.Count) 款生图模型" } else { ' + 极简 UI' })) -ForegroundColor Cyan
    for ($i=0; $i -lt $ModelCatalog.Count; $i++) {
        Write-Host ('[{0}] 直启 {1} ({2})' -f ($i+2),$Names[$i],$ModelCatalog[$i].Label)
    }
    Write-Host "[M] 切换加速模式 (当前${label}：$display)"
    Write-Host '[T] 运行全模型一键测速自检'
    Write-Host '[0] 退出'
    $choice = Read-Host '请选择（回车启动工作台）'
    if ($choice -eq '') { $choice = '1' }
    if ($choice -eq '0') { exit 0 }
    if ($choice -match '^[Mm]$') {
        if ($mode -eq 'vulkan') { $mode = 'cpu' }
        elseif ($available) { $mode = 'vulkan' }
        else { Write-Warning '未检测到可用的 Vulkan 设备。' }
        $label = '选择'
        continue
    }
    if ($choice -match '^[Tt]$') {
        & powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "$PSScriptRoot\benchmark.ps1" -Backend $mode
        continue
    }
    if ($choice -notmatch '^\d+$') { continue }
    $choiceNum = [int]$choice
    if ($choiceNum -lt 1 -or $choiceNum -gt ($ModelCatalog.Count + 1)) { continue }
    $router = $choiceNum -eq 1
    if (!$router) {
        $entry = $ModelCatalog[($choiceNum - 2)]
        $name = $entry.Id
        if (!(Test-ModelFile (Get-ModelPath $name))) {
            Write-Warning "模型缺失或为空：$(Get-ModelPath $name)"
            continue
        }
        if ($ram -lt $entry.MinRamGB) {
            Write-Warning ("当前内存 ({0:N1} GB) 低于 {1} 建议值 ({2} GB)，运行可能导致卡顿或失败。" -f $ram,$name,$entry.MinRamGB)
            if ((Read-Host '确认继续？输入 Y') -ne 'Y') { continue }
        }
    }
    $port = Get-FreePort 8080
    $url = "http://127.0.0.1:$port"
    while ($true) {
        $server = $preset = $sdBridge = $null
        $sdPort = 0
        try {
            $timer = [Diagnostics.Stopwatch]::StartNew()
            if ($router) {
                $preset = New-RouterPresetFile $mode $contextSize $port
                $server = Start-RouterServer $mode $port $contextSize $preset
                Wait-RouterServer $server $url $timer
            } else {
                $server = Start-LocalServer $name $mode $port $contextSize
                Wait-LocalServer $server $url $timer
            }
            $openUrl = $url
            if ([IO.File]::Exists((Get-SdCliPath)) -and [IO.File]::Exists((Get-SdBridgeScript)) -and (Get-DiscoveredImageModelNames).Count -gt 0) {
                try {
                    $sdPort = Get-FreePort ($port + 1)
                    $sdBridge = Start-SdBridge $sdPort $port
                    if ($sdBridge) {
                        $sdTimer = [Diagnostics.Stopwatch]::StartNew()
                        Wait-LocalServer $sdBridge "http://127.0.0.1:$sdPort" $sdTimer '/api/sd/status'
                        $openUrl = "$url/?sd=$sdPort"
                    }
                } catch {
                    Write-Warning ("生图服务启动失败（不影响对话模型使用）：{0}" -f $_.Exception.Message)
                    try { Stop-LocalServer $sdBridge } catch {}
                    $sdBridge = $null
                    $sdPort = 0
                }
            }
            if ($sdPort -gt 0) {
                Write-Host "网页：$openUrl   OpenAI API：$url/v1   生图 API：http://127.0.0.1:$sdPort   按 Ctrl+C 停止服务"
            } else {
                Write-Host "网页：$url   OpenAI API：$url/v1   按 Ctrl+C 停止服务"
            }
            try { Start-Process $openUrl } catch { Write-Warning '请手动打开上面的网址。' }
            while (!$server.WaitForExit(300)) { Start-Sleep -Milliseconds 50 }
            if ($server.ExitCode -ne 0) { throw "服务异常退出，退出码 $($server.ExitCode)" }
            break
        } catch {
            Write-Warning $_.Exception.Message
            if ($mode -eq 'cpu') { exit 1 }
            Write-Warning '正在切换至纯 CPU 重试。'
            $mode = 'cpu'
            $label = '选择'
        } finally {
            try { Stop-LocalServer $sdBridge } catch {}
            try { Stop-LocalServer $server }
            finally { if ($preset) { Remove-Item -LiteralPath $preset -ErrorAction SilentlyContinue } }
        }
    }
}


