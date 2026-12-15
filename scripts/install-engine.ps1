$ErrorActionPreference = 'Stop'
$RootDir = Split-Path -Parent $PSScriptRoot
$CpuDir = Join-Path $RootDir 'bin\cpu'
$VulkanDir = Join-Path $RootDir 'bin\vulkan'
$SdDir = Join-Path $RootDir 'bin\sd'

Write-Host '正在从 GitHub 获取最新 llama.cpp (Windows x64 CPU + Vulkan) 与 stable-diffusion.cpp (Vulkan + CPU) 引擎...' -ForegroundColor Cyan
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$headers = @{ 'User-Agent' = 'PlugMind-Installer' }
if ($env:GITHUB_TOKEN) {
    $headers['Authorization'] = "Bearer $($env:GITHUB_TOKEN)"
}

$releases = Invoke-RestMethod -Uri 'https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=12' -Headers $headers
$targetRelease = $null
$cpuAsset = $null
$vulkanAsset = $null
foreach ($rel in $releases) {
    $c = $rel.assets | Where-Object { $_.name -match 'bin-win-cpu-x64\.zip$' } | Select-Object -First 1
    $v = $rel.assets | Where-Object { $_.name -match 'bin-win-vulkan-x64\.zip$' } | Select-Object -First 1
    if ($c -and $v) {
        $targetRelease = $rel
        $cpuAsset = $c
        $vulkanAsset = $v
        break
    }
}
if (!$targetRelease) {
    throw '未在近期 llama.cpp Releases 中找到 Windows x64 CPU/Vulkan 压缩包，请稍后重试或手动下载。'
}
Write-Host ("找到版本：{0}" -f $targetRelease.tag_name) -ForegroundColor Green

$sdReleases = Invoke-RestMethod -Uri 'https://api.github.com/repos/leejet/stable-diffusion.cpp/releases?per_page=12' -Headers $headers
$sdRelease = $null
$sdAsset = $null
foreach ($rel in $sdReleases) {
    $s = $rel.assets | Where-Object { $_.name -match 'bin-win-vulkan-x64\.zip$' } | Select-Object -First 1
    if ($s) {
        $sdRelease = $rel
        $sdAsset = $s
        break
    }
}
if (!$sdRelease) {
    throw '未在近期 stable-diffusion.cpp Releases 中找到 Windows x64 Vulkan 压缩包，请稍后重试或手动下载。'
}
Write-Host ("找到生图引擎版本：{0}" -f $sdRelease.tag_name) -ForegroundColor Green

$tmpDir = Join-Path $env:TEMP ("plugmind-engine-{0}" -f $PID)
New-Item -ItemType Directory -Path $tmpDir -Force | Out-Null
try {
    foreach ($item in @(
        @{ Name='CPU'; Asset=$cpuAsset; Dest=$CpuDir; Required='llama-server.exe' },
        @{ Name='Vulkan'; Asset=$vulkanAsset; Dest=$VulkanDir; Required='llama-server.exe' },
        @{ Name='Image Studio (SD Vulkan+CPU)'; Asset=$sdAsset; Dest=$SdDir; Required='sd-cli.exe' }
    )) {
        $zipPath = Join-Path $tmpDir $item.Asset.name
        Write-Host ("正在下载 {0} 引擎 ({1})..." -f $item.Name, $item.Asset.name)
        Invoke-WebRequest -Uri $item.Asset.browser_download_url -OutFile $zipPath -Headers $headers -UseBasicParsing
        if (Test-Path -LiteralPath $item.Dest) { Remove-Item -LiteralPath $item.Dest -Recurse -Force }
        New-Item -ItemType Directory -Path $item.Dest -Force | Out-Null
        Expand-Archive -LiteralPath $zipPath -DestinationPath $item.Dest -Force
        if (![IO.File]::Exists((Join-Path $item.Dest $item.Required))) {
            throw ("解压后未找到 {0}\{1}" -f $item.Dest, $item.Required)
        }
        Write-Host ("{0} 引擎安装完成：{1}" -f $item.Name, $item.Dest) -ForegroundColor Green
    }
} finally {
    Remove-Item -LiteralPath $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Host '对话与生图引擎已全部就绪！' -ForegroundColor Cyan
