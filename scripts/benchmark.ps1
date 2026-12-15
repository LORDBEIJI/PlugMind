param(
    [string]$ModelFilter = '*',
    [ValidateSet('auto','vulkan','cpu')][string]$Backend = 'auto',
    [string]$JsonOut,
    [switch]$TestVision
)
. "$PSScriptRoot\launch.ps1"
$RootDir = Split-Path -Parent $PSScriptRoot
if ($Backend -eq 'auto') {
    $Backend = (Get-DefaultBackend).Backend
}
function Invoke-ChatTest($url,$payload,$timer) {
    $client = New-Object Net.WebClient
    try {
        $client.Proxy = $null
        $client.Encoding = [Text.Encoding]::UTF8
        $client.Headers['Content-Type'] = 'application/json; charset=utf-8'
        $timer.Restart()
        $task = $client.UploadStringTaskAsync([uri]"$url/v1/chat/completions",'POST',$payload)
        while (!$task.IsCompleted) {
            if ($timer.Elapsed.TotalSeconds -gt 600) { $client.CancelAsync(); throw '生成超时' }
            Start-Sleep -Milliseconds 50
        }
        $timer.Stop()
        $task.GetAwaiter().GetResult() | ConvertFrom-Json
    } finally { $client.Dispose() }
}

function New-RedImageUrl {
    Add-Type -AssemblyName System.Drawing
    $bitmap = [Drawing.Bitmap]::new(64,64)
    $stream = [IO.MemoryStream]::new()
    try {
        $graphics = [Drawing.Graphics]::FromImage($bitmap)
        try { $graphics.Clear([Drawing.Color]::Red) } finally { $graphics.Dispose() }
        $bitmap.Save($stream,[Drawing.Imaging.ImageFormat]::Png)
        return 'data:image/png;base64,' + [Convert]::ToBase64String($stream.ToArray())
    } finally {
        $stream.Dispose()
        $bitmap.Dispose()
    }
}

$results = @()
$failed = $false
foreach ($entry in $ModelCatalog) {
    $name = $entry.Id
    $file = Get-ModelPath $name
    if ([IO.Path]::GetFileName($file) -notlike "*$ModelFilter*") { continue }
    if (!(Test-ModelFile $file)) {
        Write-Warning "跳过缺失模型：$name"
        continue
    }
    Write-Host "正在测试 $name ($Backend)"
    $row = [pscustomobject][ordered]@{
        Model=$name; Backend=$Backend; LoadSec=$null; 'Prompt t/s'=$null
        'Gen t/s'=$null; Status='FAIL'; Vision='SKIP'; Estimated=$false; Text=''; Error=''
    }
    $vision = $TestVision -and $entry.Mmproj -and (Test-ModelFile (Get-MmprojPath $name))
    if ($vision) { $row.Vision = 'FAIL' }
    $server = $null
    $log = Join-Path $env:TEMP ([IO.Path]::GetRandomFileName())
    $stopFailed = $false
    try {
        $port = Get-FreePort 18080
        $url = "http://127.0.0.1:$port"
        $timer = [Diagnostics.Stopwatch]::StartNew()
        $server = Start-LocalServer $name $Backend $port 4096 $log
        Wait-LocalServer $server $url $timer
        $row.LoadSec = [Math]::Round($timer.Elapsed.TotalSeconds,2)
        $payload = @{
            model=$name; max_tokens=128; temperature=0.6; stream=$false
            messages=@(@{role='user';content='请用中文简短列出三点，解释 U 盘的工作原理。每点一句话。'})
            chat_template_kwargs=@{enable_thinking=$false}
        } | ConvertTo-Json -Depth 6 -Compress
        $reply = Invoke-ChatTest $url $payload $timer
        $row.Text = $reply.choices[0].message.content
        if ([string]::IsNullOrWhiteSpace($row.Text)) { throw '未收到有效回答' }
        if ($reply.timings.prompt_per_second -gt 0) {
            $row.'Prompt t/s' = [Math]::Round([double]$reply.timings.prompt_per_second,2)
        }
        $speed = $reply.timings.predicted_per_second
        if (!$speed -or $speed -le 0) {
            if (!$reply.usage.completion_tokens) { throw '缺少生成速度与输出词元数' }
            $speed = $reply.usage.completion_tokens / $timer.Elapsed.TotalSeconds
            $row.Estimated = $true
        }
        $row.'Gen t/s' = [Math]::Round([double]$speed,2)
        if ($vision) {
            $payload = @{
                model=$name; max_tokens=32; temperature=0; stream=$false
                chat_template_kwargs=@{enable_thinking=$false}
                messages=@(@{role='user'; content=@(
                    @{type='image_url'; image_url=@{url=(New-RedImageUrl)}}
                    @{type='text'; text='图片是什么颜色？只回答颜色名称。'}
                )})
            } | ConvertTo-Json -Depth 10 -Compress
            $answer = (Invoke-ChatTest $url $payload $timer).choices[0].message.content
            if ($answer -notmatch '^\s*(纯?红色?|純?紅色?|red)[。.!！]?\s*$') {
                throw "识图回答不符合预期：$answer"
            }
            $row.Vision = 'OK'
        }
        $row.Status = 'OK'
    } catch {
        $row.Error = $_.Exception.Message
    } finally {
        try { Stop-LocalServer $server } catch {
            $stopFailed = $true
            $row.Status = 'FAIL'
            $row.Error += " 停止失败：$($_.Exception.Message)"
        }
        if ($row.Status -eq 'FAIL') {
            Write-Warning "$name $($row.Error)"
            Get-Content -LiteralPath "$log.err" -Tail 4 -ErrorAction SilentlyContinue | Out-Host
            $failed = $true
        }
        Remove-Item -LiteralPath "$log.out","$log.err" -ErrorAction SilentlyContinue
    }
    $results += $row
    if ($stopFailed) { break }
}
$results | Format-Table Model,Backend,LoadSec,'Prompt t/s','Gen t/s',Vision,Status -AutoSize | Out-String -Width 140 | Write-Host
if ($results.Estimated -contains $true) { Write-Host '缺少生成计时时，按整次请求耗时估算生成速度。' }
if ($JsonOut) { ConvertTo-Json -InputObject $results -Depth 5 | Set-Content -LiteralPath $JsonOut -Encoding UTF8 }
if (!$results.Count) { Write-Warning '没有可测试的模型。'; exit 1 }
if ($failed) { exit 1 }
exit 0
