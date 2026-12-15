param(
    [int]$Port = 8081,
    [int]$LlamaPort = 8080,
    [string]$RootDir = '',
    [ValidateSet('auto', 'vulkan', 'cpu')]
    [string]$Backend = 'auto'
)

$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($RootDir)) {
    $RootDir = Split-Path -Parent $PSScriptRoot
}

$SdExe = Join-Path $RootDir 'bin\sd\sd-cli.exe'
$ImageModelsDir = Join-Path $RootDir 'image_models'
if (![IO.File]::Exists($SdExe)) {
    throw "缺少生图引擎：$SdExe"
}

$Logical = [Environment]::ProcessorCount
$Physical = 0
try {
    $Physical = [int]((Get-CimInstance Win32_Processor -ErrorAction Stop | Measure-Object -Property NumberOfCores -Sum).Sum)
} catch {}
if ($Physical -lt 1) {
    $Physical = [int][Math]::Max(1.0, [Math]::Floor($Logical / 2.0))
}
$CpuThreads = [int][Math]::Min([double]$Logical, [Math]::Max(1.0, [double]$Physical))

Add-Type -AssemblyName System.Web.Extensions

$csharpCode = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace PlugMind.SdBridge
{
    public class ImageModelInfo
    {
        public string id;
        public string kind = "image";
        public string family;
        public string tag;
        public string size;
        public string desc;
        public bool supportsEdit;
        public int defaultSteps;
        public int[] stepOptions;
        public double cfgScale;
        public int order;
        public string diffusionPath;
        public string vaePath;
        public string llmPath;
        public string fullModelPath;
    }

    public class JobRecord
    {
        public string id;
        public string state; // queued | running | done | error | cancelled
        public string stage; // unload | loading | encoding | sampling | decoding | done | error | cancelled
        public string stageText;
        public int step;
        public int totalSteps;
        public int progress;
        public long elapsedMs;
        public string model;
        public int width;
        public int height;
        public int steps;
        public long seed;
        public bool isEdit;
        public string imageDataUrl;
        public string error;
        public DateTime startedUtc;
        public DateTime finishedUtc;
        public int processId;
        public bool cancelRequested;
        public string tempDir;
    }

    public class BridgeServer
    {
        private readonly string _sdExe;
        private readonly string _sdWorkDir;
        private readonly string _modelsDir;
        private readonly int _port;
        private readonly int _llamaPort;
        private readonly int _cpuThreads;
        private readonly string _preferredBackend;
        private string _activeBackend = "cpu";
        private string _deviceName = "CPU";
        private readonly HttpListener _listener = new HttpListener();
        private readonly object _jobLock = new object();
        private readonly Dictionary<string, JobRecord> _jobs = new Dictionary<string, JobRecord>(StringComparer.OrdinalIgnoreCase);
        private readonly List<string> _jobOrder = new List<string>();
        private JobRecord _activeJob = null;
        private volatile bool _stopping = false;

        public BridgeServer(string sdExe, string modelsDir, int port, int llamaPort, int cpuThreads, string preferredBackend)
        {
            _sdExe = sdExe;
            _sdWorkDir = Path.GetDirectoryName(sdExe);
            _modelsDir = modelsDir;
            _port = port;
            _llamaPort = llamaPort;
            _cpuThreads = Math.Max(1, cpuThreads);
            _preferredBackend = string.IsNullOrEmpty(preferredBackend) ? "auto" : preferredBackend.ToLowerInvariant();
            DetectBackend();
        }

        private JavaScriptSerializer NewJson()
        {
            var js = new JavaScriptSerializer();
            js.MaxJsonLength = Int32.MaxValue;
            return js;
        }

        private void DetectBackend()
        {
            string vulkanName = null;
            string cpuName = "CPU";
            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = _sdExe,
                    Arguments = "--list-devices",
                    WorkingDirectory = _sdWorkDir,
                    UseShellExecute = false,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    CreateNoWindow = true,
                    StandardOutputEncoding = Encoding.UTF8,
                    StandardErrorEncoding = Encoding.UTF8
                };
                using (var p = Process.Start(psi))
                {
                    var stdoutTask = p.StandardOutput.ReadToEndAsync();
                    var stderrTask = p.StandardError.ReadToEndAsync();
                    if (p.WaitForExit(15000))
                    {
                        var combined = stdoutTask.Result + "\n" + stderrTask.Result;
                        foreach (var rawLine in combined.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
                        {
                            var line = rawLine.Trim();
                            var mV = Regex.Match(line, @"^Vulkan\d+\s+(.+)$");
                            if (mV.Success && vulkanName == null)
                            {
                                vulkanName = mV.Groups[1].Value.Trim();
                            }
                            var mC = Regex.Match(line, @"^CPU\s+(.+)$");
                            if (mC.Success)
                            {
                                cpuName = mC.Groups[1].Value.Trim();
                            }
                        }
                    }
                    else
                    {
                        try { KillProcessTree(p.Id); } catch { }
                    }
                }
            }
            catch { }

            if (_preferredBackend == "cpu" || string.IsNullOrEmpty(vulkanName))
            {
                _activeBackend = "cpu";
                _deviceName = cpuName;
            }
            else
            {
                _activeBackend = "vulkan";
                _deviceName = vulkanName;
            }
        }

        private static string FormatSizeGB(params string[] paths)
        {
            long total = 0;
            foreach (var p in paths)
            {
                if (!string.IsNullOrEmpty(p) && File.Exists(p))
                {
                    total += new FileInfo(p).Length;
                }
            }
            return string.Format("{0:0.0} GB", total / (1024.0 * 1024.0 * 1024.0));
        }

        public List<ImageModelInfo> DiscoverModels()
        {
            var result = new List<ImageModelInfo>();
            if (!Directory.Exists(_modelsDir)) return result;

            var files = Directory.GetFiles(_modelsDir)
                .Select(f => new FileInfo(f))
                .Where(f => f.Length > 0)
                .OrderBy(f => f.Name, StringComparer.OrdinalIgnoreCase)
                .ToList();

            var used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            var llmFile = files.FirstOrDefault(f => Regex.IsMatch(f.Name, @"(?i)^qwen3[-_]?4b.*\.gguf$"))
                       ?? files.FirstOrDefault(f => Regex.IsMatch(f.Name, @"(?i)qwen.*4b.*\.gguf$"));
            var flux2Vae = files.FirstOrDefault(f => Regex.IsMatch(f.Name, @"(?i)flux2[-_]?vae\.(safetensors|sft|gguf)$"));
            var aeVae = files.FirstOrDefault(f => Regex.IsMatch(f.Name, @"(?i)^ae\.(safetensors|sft|gguf)$"))
                     ?? files.FirstOrDefault(f => Regex.IsMatch(f.Name, @"(?i)flux[-_]?ae\.(safetensors|sft|gguf)$"));

            if (llmFile != null) used.Add(llmFile.Name);
            if (flux2Vae != null) used.Add(flux2Vae.Name);
            if (aeVae != null) used.Add(aeVae.Name);

            var flux2Diff = files.FirstOrDefault(f => Regex.IsMatch(f.Name, @"(?i)flux[-_]?2[-_]?klein.*\.(gguf|safetensors|sft)$"));
            if (flux2Diff != null && flux2Vae != null && llmFile != null)
            {
                used.Add(flux2Diff.Name);
                result.Add(new ImageModelInfo
                {
                    id = "FLUX.2-klein-4B",
                    family = "flux2-klein",
                    tag = "IMAGE · EDIT",
                    size = FormatSizeGB(flux2Diff.FullName, flux2Vae.FullName, llmFile.FullName),
                    desc = "4步极速写实生图，支持上传参考图进行局部或全局编辑",
                    supportsEdit = true,
                    defaultSteps = 4,
                    stepOptions = new[] { 4, 8 },
                    cfgScale = 1.0,
                    order = 1,
                    diffusionPath = flux2Diff.FullName,
                    vaePath = flux2Vae.FullName,
                    llmPath = llmFile.FullName
                });
            }

            var zImageDiff = files.FirstOrDefault(f => Regex.IsMatch(f.Name, @"(?i)z[-_]?image[-_]?turbo.*\.(gguf|safetensors|sft)$"));
            if (zImageDiff != null && aeVae != null && llmFile != null)
            {
                used.Add(zImageDiff.Name);
                result.Add(new ImageModelInfo
                {
                    id = "Z-Image-Turbo",
                    family = "z-image",
                    tag = "IMAGE · 中文",
                    size = FormatSizeGB(zImageDiff.FullName, aeVae.FullName, llmFile.FullName),
                    desc = "原生精准中文与英文海报排版，高画质设计生图（4步快出/8步精细）",
                    supportsEdit = false,
                    defaultSteps = 8,
                    stepOptions = new[] { 4, 8 },
                    cfgScale = 1.0,
                    order = 2,
                    diffusionPath = zImageDiff.FullName,
                    vaePath = aeVae.FullName,
                    llmPath = llmFile.FullName
                });
            }

            int customOrder = 10;
            foreach (var f in files)
            {
                if (used.Contains(f.Name)) continue;
                var ext = f.Extension.ToLowerInvariant();
                if (ext != ".gguf" && ext != ".safetensors" && ext != ".sft") continue;
                if (Regex.IsMatch(f.Name, @"(?i)(vae|^ae\.|clip|t5xxl|umt5|mmproj|lora|llm|qwen3[-_]?4b)")) continue;

                var baseName = Path.GetFileNameWithoutExtension(f.Name);
                var cleanId = Regex.Replace(baseName, @"(?i)[-_](?:IQ\d+_[A-Z0-9_]+|Q\d+_[A-Z0-9_]+|Q\d+_K|F16|BF16|FP16|FP8)$", "");
                if (string.IsNullOrWhiteSpace(cleanId) || result.Any(x => x.id.Equals(cleanId, StringComparison.OrdinalIgnoreCase)))
                {
                    cleanId = baseName;
                }

                result.Add(new ImageModelInfo
                {
                    id = cleanId,
                    family = "custom",
                    tag = "IMAGE · CUSTOM",
                    size = FormatSizeGB(f.FullName),
                    desc = "自定义本地生图模型",
                    supportsEdit = false,
                    defaultSteps = 20,
                    stepOptions = new[] { 8, 20 },
                    cfgScale = 7.0,
                    order = customOrder++,
                    fullModelPath = f.FullName
                });
            }

            return result;
        }

        private object ToPublicModel(ImageModelInfo m)
        {
            return new Dictionary<string, object>
            {
                { "id", m.id },
                { "kind", m.kind },
                { "family", m.family },
                { "tag", m.tag },
                { "size", m.size },
                { "desc", m.desc },
                { "supportsEdit", m.supportsEdit },
                { "defaultSteps", m.defaultSteps },
                { "stepOptions", m.stepOptions },
                { "cfgScale", m.cfgScale },
                { "order", m.order }
            };
        }

        private object ToPublicJob(JobRecord j)
        {
            long elapsed = j.state == "running" || j.state == "queued"
                ? (long)(DateTime.UtcNow - j.startedUtc).TotalMilliseconds
                : j.elapsedMs;
            return new Dictionary<string, object>
            {
                { "id", j.id },
                { "state", j.state },
                { "stage", j.stage },
                { "stageText", j.stageText },
                { "step", j.step },
                { "totalSteps", j.totalSteps },
                { "progress", j.progress },
                { "elapsedMs", Math.Max(0, elapsed) },
                { "model", j.model },
                { "width", j.width },
                { "height", j.height },
                { "steps", j.steps },
                { "seed", j.seed },
                { "isEdit", j.isEdit },
                { "imageDataUrl", j.imageDataUrl },
                { "error", j.error }
            };
        }

        public void Start()
        {
            _listener.Prefixes.Add(string.Format("http://127.0.0.1:{0}/", _port));
            _listener.Start();
            Console.WriteLine("[SD-BRIDGE] listening on http://127.0.0.1:{0} | backend={1} ({2}) | models={3}",
                _port, _activeBackend, _deviceName, DiscoverModels().Count);

            while (!_stopping && _listener.IsListening)
            {
                try
                {
                    var ctx = _listener.GetContext();
                    ThreadPool.QueueUserWorkItem(_ => HandleContext(ctx));
                }
                catch (HttpListenerException)
                {
                    if (_stopping) break;
                }
                catch (ObjectDisposedException)
                {
                    break;
                }
                catch (Exception ex)
                {
                    Console.Error.WriteLine("[SD-BRIDGE] accept error: " + ex.Message);
                }
            }
        }

        public void Stop()
        {
            _stopping = true;
            lock (_jobLock)
            {
                if (_activeJob != null && _activeJob.processId > 0)
                {
                    KillProcessTree(_activeJob.processId);
                }
            }
            try { _listener.Stop(); } catch { }
            try { _listener.Close(); } catch { }
        }

        private static void WriteCors(HttpListenerResponse resp)
        {
            resp.Headers["Access-Control-Allow-Origin"] = "*";
            resp.Headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
            resp.Headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization";
            resp.Headers["Cache-Control"] = "no-store";
        }

        private void WriteJson(HttpListenerResponse resp, int statusCode, object payload)
        {
            WriteCors(resp);
            resp.StatusCode = statusCode;
            resp.ContentType = "application/json; charset=utf-8";
            var json = NewJson().Serialize(payload);
            var buf = Encoding.UTF8.GetBytes(json);
            resp.ContentLength64 = buf.Length;
            using (var os = resp.OutputStream)
            {
                os.Write(buf, 0, buf.Length);
            }
        }

        private void HandleContext(HttpListenerContext ctx)
        {
            var req = ctx.Request;
            var resp = ctx.Response;
            try
            {
                if (req.HttpMethod == "OPTIONS")
                {
                    WriteCors(resp);
                    resp.StatusCode = 204;
                    resp.Close();
                    return;
                }

                var path = (req.Url.AbsolutePath ?? "/").TrimEnd('/');
                if (string.IsNullOrEmpty(path)) path = "/";

                if (req.HttpMethod == "GET" && (path == "/health" || path == "/api/sd/status" || path == "/api/sd/models"))
                {
                    var models = DiscoverModels().Select(ToPublicModel).ToList();
                    bool busy;
                    string activeId;
                    lock (_jobLock)
                    {
                        busy = _activeJob != null && (_activeJob.state == "running" || _activeJob.state == "queued");
                        activeId = busy ? _activeJob.id : null;
                    }
                    WriteJson(resp, 200, new Dictionary<string, object>
                    {
                        { "ok", true },
                        { "backend", _activeBackend },
                        { "device", _deviceName },
                        { "busy", busy },
                        { "activeJobId", activeId },
                        { "models", models }
                    });
                    return;
                }

                if (req.HttpMethod == "POST" && path == "/api/sd/generate")
                {
                    HandleGenerate(req, resp);
                    return;
                }

                if (req.HttpMethod == "GET" && path.StartsWith("/api/sd/jobs/", StringComparison.OrdinalIgnoreCase))
                {
                    var jobId = path.Substring("/api/sd/jobs/".Length).Trim('/');
                    JobRecord job = null;
                    lock (_jobLock)
                    {
                        _jobs.TryGetValue(jobId, out job);
                    }
                    if (job == null)
                    {
                        WriteJson(resp, 404, new Dictionary<string, object> { { "error", "任务不存在或已过期" } });
                        return;
                    }
                    object pub;
                    lock (_jobLock) { pub = ToPublicJob(job); }
                    WriteJson(resp, 200, pub);
                    return;
                }

                if (req.HttpMethod == "POST" && path.StartsWith("/api/sd/jobs/", StringComparison.OrdinalIgnoreCase) && path.EndsWith("/cancel", StringComparison.OrdinalIgnoreCase))
                {
                    var inner = path.Substring("/api/sd/jobs/".Length);
                    var jobId = inner.Substring(0, inner.Length - "/cancel".Length).Trim('/');
                    bool cancelled = CancelJob(jobId);
                    WriteJson(resp, cancelled ? 200 : 404, new Dictionary<string, object> { { "ok", cancelled } });
                    return;
                }

                WriteJson(resp, 404, new Dictionary<string, object> { { "error", "Not found" } });
            }
            catch (Exception ex)
            {
                try
                {
                    WriteJson(resp, 500, new Dictionary<string, object> { { "error", ex.Message } });
                }
                catch { }
            }
        }

        private static int ClampDim(int val, int fallback)
        {
            if (val <= 0) val = fallback;
            val = Math.Max(256, Math.Min(1536, val));
            val = (val / 64) * 64;
            return Math.Max(256, val);
        }

        private static string GetStr(Dictionary<string, object> d, string key, string defVal)
        {
            object v;
            if (d != null && d.TryGetValue(key, out v) && v != null) return Convert.ToString(v);
            return defVal;
        }

        private static int GetInt(Dictionary<string, object> d, string key, int defVal)
        {
            object v;
            if (d != null && d.TryGetValue(key, out v) && v != null)
            {
                int n;
                if (int.TryParse(Convert.ToString(v), out n)) return n;
            }
            return defVal;
        }

        private static long GetLong(Dictionary<string, object> d, string key, long defVal)
        {
            object v;
            if (d != null && d.TryGetValue(key, out v) && v != null)
            {
                long n;
                if (long.TryParse(Convert.ToString(v), out n)) return n;
            }
            return defVal;
        }

        private void HandleGenerate(HttpListenerRequest req, HttpListenerResponse resp)
        {
            string bodyText;
            using (var sr = new StreamReader(req.InputStream, Encoding.UTF8))
            {
                bodyText = sr.ReadToEnd();
            }

            var data = NewJson().Deserialize<Dictionary<string, object>>(bodyText);
            if (data == null)
            {
                WriteJson(resp, 400, new Dictionary<string, object> { { "error", "无效的 JSON 请求体" } });
                return;
            }

            var modelId = GetStr(data, "model", "").Trim();
            var prompt = GetStr(data, "prompt", "").Trim();
            var negPrompt = GetStr(data, "negativePrompt", "").Trim();
            if (string.IsNullOrEmpty(prompt))
            {
                WriteJson(resp, 400, new Dictionary<string, object> { { "error", "请输入生图描述词" } });
                return;
            }

            var models = DiscoverModels();
            var model = models.FirstOrDefault(m => m.id.Equals(modelId, StringComparison.OrdinalIgnoreCase)) ?? models.FirstOrDefault();
            if (model == null)
            {
                WriteJson(resp, 400, new Dictionary<string, object> { { "error", "未在 image_models 目录检测到可用的生图模型" } });
                return;
            }

            int width = ClampDim(GetInt(data, "width", 768), 768);
            int height = ClampDim(GetInt(data, "height", 768), 768);
            int steps = GetInt(data, "steps", model.defaultSteps);
            if (steps < 1) steps = model.defaultSteps;
            if (steps > 50) steps = 50;

            long seed = GetLong(data, "seed", -1);
            if (seed < 0)
            {
                var rng = new Random(Guid.NewGuid().GetHashCode());
                seed = rng.Next(100000, 2147483640);
            }

            var refImages = new List<string>();
            object rawRefs;
            if (data.TryGetValue("refImages", out rawRefs) && rawRefs is System.Collections.IEnumerable && !(rawRefs is string))
            {
                foreach (var item in (System.Collections.IEnumerable)rawRefs)
                {
                    var s = Convert.ToString(item);
                    if (!string.IsNullOrWhiteSpace(s)) refImages.Add(s);
                }
            }

            if (refImages.Count > 0 && !model.supportsEdit)
            {
                WriteJson(resp, 400, new Dictionary<string, object> { { "error", model.id + " 不支持参考图编辑，请切换到支持 EDIT 的模型（如 FLUX.2-klein-4B）" } });
                return;
            }

            JobRecord job;
            lock (_jobLock)
            {
                if (_activeJob != null && (_activeJob.state == "running" || _activeJob.state == "queued"))
                {
                    WriteJson(resp, 409, new Dictionary<string, object> { { "error", "已有生图任务正在运行，请等待完成或先点击停止" } });
                    return;
                }

                job = new JobRecord
                {
                    id = "img_" + DateTime.UtcNow.ToString("HHmmssfff") + "_" + Guid.NewGuid().ToString("N").Substring(0, 6),
                    state = "queued",
                    stage = "unload",
                    stageText = "准备运行环境…",
                    step = 0,
                    totalSteps = steps,
                    progress = 2,
                    elapsedMs = 0,
                    model = model.id,
                    width = width,
                    height = height,
                    steps = steps,
                    seed = seed,
                    isEdit = refImages.Count > 0,
                    startedUtc = DateTime.UtcNow
                };
                _activeJob = job;
                _jobs[job.id] = job;
                _jobOrder.Add(job.id);

                // Keep only the latest 4 completed jobs in memory to prevent RAM growth
                while (_jobOrder.Count > 4)
                {
                    var oldId = _jobOrder[0];
                    if (_activeJob != null && _activeJob.id == oldId) break;
                    _jobOrder.RemoveAt(0);
                    _jobs.Remove(oldId);
                }
            }

            Task.Run(() => RunJob(job, model, prompt, negPrompt, refImages));
            WriteJson(resp, 202, new Dictionary<string, object> { { "jobId", job.id } });
        }

        private void UnloadLlamaModelsIfNeeded()
        {
            if (_llamaPort <= 0) return;
            try
            {
                var baseUrl = string.Format("http://127.0.0.1:{0}", _llamaPort);
                var req = (HttpWebRequest)WebRequest.Create(baseUrl + "/v1/models");
                req.Proxy = null;
                req.Timeout = 2500;
                string body;
                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    body = sr.ReadToEnd();
                }

                var parsed = NewJson().Deserialize<Dictionary<string, object>>(body);
                if (parsed == null || !parsed.ContainsKey("data")) return;
                var list = parsed["data"] as System.Collections.IEnumerable;
                if (list == null) return;

                foreach (var obj in list)
                {
                    var m = obj as Dictionary<string, object>;
                    if (m == null) continue;
                    var id = GetStr(m, "id", "");
                    var statusObj = m.ContainsKey("status") ? m["status"] as Dictionary<string, object> : null;
                    var stVal = statusObj != null ? GetStr(statusObj, "value", "") : "";
                    if (!string.IsNullOrEmpty(id) && stVal == "loaded")
                    {
                        var unloadReq = (HttpWebRequest)WebRequest.Create(baseUrl + "/models/unload");
                        unloadReq.Proxy = null;
                        unloadReq.Method = "POST";
                        unloadReq.ContentType = "application/json";
                        unloadReq.Timeout = 8000;
                        var payload = Encoding.UTF8.GetBytes(NewJson().Serialize(new Dictionary<string, object> { { "model", id } }));
                        unloadReq.ContentLength = payload.Length;
                        using (var os = unloadReq.GetRequestStream()) os.Write(payload, 0, payload.Length);
                        using (var ur = unloadReq.GetResponse()) { }
                    }
                }
            }
            catch { }
        }

        private static string SaveDataUrlToFile(string dataUrl, string dir, int idx)
        {
            var m = Regex.Match(dataUrl ?? "", @"^data:image/([a-zA-Z0-9.+-]+);base64,(.+)$", RegexOptions.Singleline);
            if (!m.Success) throw new InvalidOperationException("参考图格式无效");
            var fmt = m.Groups[1].Value.ToLowerInvariant();
            var ext = fmt == "jpeg" || fmt == "jpg" ? ".jpg" : fmt == "webp" ? ".webp" : ".png";
            var bytes = Convert.FromBase64String(m.Groups[2].Value);
            var outPath = Path.Combine(dir, "ref_" + idx + ext);
            File.WriteAllBytes(outPath, bytes);
            return outPath;
        }

        private void RunJob(JobRecord job, ImageModelInfo model, string prompt, string negPrompt, List<string> refImages)
        {
            var tempDir = Path.Combine(Path.GetTempPath(), "plugmind-sd-" + job.id);
            job.tempDir = tempDir;
            try
            {
                Directory.CreateDirectory(tempDir);

                lock (_jobLock)
                {
                    if (job.cancelRequested) { MarkCancelled(job); return; }
                    job.state = "running";
                    job.stage = "unload";
                    job.stageText = "释放对话模型内存…";
                    job.progress = 4;
                }

                UnloadLlamaModelsIfNeeded();

                lock (_jobLock)
                {
                    if (job.cancelRequested) { MarkCancelled(job); return; }
                    job.stage = "loading";
                    job.stageText = "正在载入生图模型权重…";
                    job.progress = 8;
                }

                var utf8NoBom = new UTF8Encoding(false);
                var promptFile = Path.Combine(tempDir, "prompt.txt");
                File.WriteAllText(promptFile, prompt, utf8NoBom);

                string negFile = null;
                if (!string.IsNullOrEmpty(negPrompt))
                {
                    negFile = Path.Combine(tempDir, "neg_prompt.txt");
                    File.WriteAllText(negFile, negPrompt, utf8NoBom);
                }

                var refPaths = new List<string>();
                for (int i = 0; i < refImages.Count; i++)
                {
                    refPaths.Add(SaveDataUrlToFile(refImages[i], tempDir, i));
                }

                var outPng = Path.Combine(tempDir, "output.png");
                var args = new List<string>();

                if (!string.IsNullOrEmpty(model.fullModelPath))
                {
                    args.Add("-m");
                    args.Add("\"" + model.fullModelPath + "\"");
                }
                else
                {
                    args.Add("--diffusion-model");
                    args.Add("\"" + model.diffusionPath + "\"");
                    args.Add("--vae");
                    args.Add("\"" + model.vaePath + "\"");
                    args.Add("--llm");
                    args.Add("\"" + model.llmPath + "\"");
                }

                args.Add("--prompt-file");
                args.Add("\"" + promptFile + "\"");
                if (negFile != null)
                {
                    args.Add("--negative-prompt-file");
                    args.Add("\"" + negFile + "\"");
                }

                foreach (var rp in refPaths)
                {
                    args.Add("-r");
                    args.Add("\"" + rp + "\"");
                }

                args.Add("-W"); args.Add(job.width.ToString());
                args.Add("-H"); args.Add(job.height.ToString());
                args.Add("--steps"); args.Add(job.steps.ToString());
                args.Add("--cfg-scale"); args.Add(model.cfgScale.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture));
                args.Add("-s"); args.Add(job.seed.ToString());
                args.Add("-o"); args.Add("\"" + outPng + "\"");

                if (_activeBackend == "vulkan")
                {
                    args.Add("--attn-type");
                    args.Add("off,diffusion=flash");
                }
                else
                {
                    args.Add("--backend");
                    args.Add("cpu");
                    args.Add("-t");
                    args.Add(_cpuThreads.ToString());
                }

                // Empirical UMA optimization: tiling avoids pinned-memory stall at >=1024x1024, while <=768x768 is 2x faster untiled
                if ((long)job.width * (long)job.height >= 1024L * 1024L)
                {
                    args.Add("--vae-tiling");
                }

                var psi = new ProcessStartInfo
                {
                    FileName = _sdExe,
                    Arguments = string.Join(" ", args),
                    WorkingDirectory = _sdWorkDir,
                    UseShellExecute = false,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    CreateNoWindow = true,
                    StandardOutputEncoding = Encoding.UTF8,
                    StandardErrorEncoding = Encoding.UTF8
                };

                var tailErrors = new List<string>();
                using (var proc = new Process { StartInfo = psi })
                {
                    proc.Start();
                    lock (_jobLock)
                    {
                        job.processId = proc.Id;
                        if (job.cancelRequested)
                        {
                            KillProcessTree(proc.Id);
                        }
                    }

                    var tOut = Task.Run(() => ConsumeStream(proc.StandardOutput, job, tailErrors));
                    var tErr = Task.Run(() => ConsumeStream(proc.StandardError, job, tailErrors));
                    proc.WaitForExit();
                    Task.WaitAll(new[] { tOut, tErr }, 5000);

                    lock (_jobLock)
                    {
                        job.processId = 0;
                        job.finishedUtc = DateTime.UtcNow;
                        job.elapsedMs = (long)(job.finishedUtc - job.startedUtc).TotalMilliseconds;

                        if (job.cancelRequested)
                        {
                            MarkCancelled(job);
                            return;
                        }

                        if (proc.ExitCode == 0 && File.Exists(outPng))
                        {
                            var pngBytes = File.ReadAllBytes(outPng);
                            job.imageDataUrl = "data:image/png;base64," + Convert.ToBase64String(pngBytes);
                            job.state = "done";
                            job.stage = "done";
                            job.stageText = "生图完成";
                            job.step = job.steps;
                            job.progress = 100;
                        }
                        else
                        {
                            var msg = tailErrors.Count > 0
                                ? string.Join(" | ", tailErrors.Skip(Math.Max(0, tailErrors.Count - 3)))
                                : ("sd-cli 退出码 " + proc.ExitCode);
                            job.state = "error";
                            job.stage = "error";
                            job.stageText = "生成失败";
                            job.error = msg;
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                lock (_jobLock)
                {
                    job.finishedUtc = DateTime.UtcNow;
                    job.elapsedMs = (long)(job.finishedUtc - job.startedUtc).TotalMilliseconds;
                    if (job.cancelRequested)
                    {
                        MarkCancelled(job);
                    }
                    else
                    {
                        job.state = "error";
                        job.stage = "error";
                        job.stageText = "生成失败";
                        job.error = ex.Message;
                    }
                }
            }
            finally
            {
                try
                {
                    if (Directory.Exists(tempDir)) Directory.Delete(tempDir, true);
                }
                catch { }
                lock (_jobLock)
                {
                    if (_activeJob == job) _activeJob = null;
                }
            }
        }

        private void ConsumeStream(StreamReader reader, JobRecord job, List<string> tailErrors)
        {
            var sb = new StringBuilder();
            var buf = new char[256];
            int n;
            while ((n = reader.Read(buf, 0, buf.Length)) > 0)
            {
                for (int i = 0; i < n; i++)
                {
                    char c = buf[i];
                    if (c == '\r' || c == '\n')
                    {
                        if (sb.Length > 0)
                        {
                            ProcessOutputChunk(sb.ToString(), job, tailErrors);
                            sb.Length = 0;
                        }
                    }
                    else
                    {
                        sb.Append(c);
                    }
                }
            }
            if (sb.Length > 0)
            {
                ProcessOutputChunk(sb.ToString(), job, tailErrors);
            }
        }

        private void ProcessOutputChunk(string line, JobRecord job, List<string> tailErrors)
        {
            var s = line.Trim();
            if (string.IsNullOrEmpty(s)) return;

            if (Regex.IsMatch(s, @"(?i)(\[ERROR\]|error:|failed to|out of memory|invalid)"))
            {
                if (!s.Contains("Failed to allocate pinned memory"))
                {
                    lock (tailErrors)
                    {
                        tailErrors.Add(s);
                        if (tailErrors.Count > 12) tailErrors.RemoveAt(0);
                    }
                }
            }

            lock (_jobLock)
            {
                if (job.state != "running") return;

                var stepMatch = Regex.Match(s, @"\|\s*(\d+)\s*/\s*(\d+)\s*-\s*[\d\.]+");
                if (stepMatch.Success)
                {
                    int cur = int.Parse(stepMatch.Groups[1].Value);
                    int tot = int.Parse(stepMatch.Groups[2].Value);
                    if (tot > 0 && tot <= 100)
                    {
                        job.step = cur;
                        job.totalSteps = tot;
                        job.stage = "sampling";
                        job.stageText = string.Format("扩散采样 {0} / {1}", cur, tot);
                        // Map sampling progress to 20..88%
                        job.progress = Math.Min(88, 20 + (int)Math.Round(68.0 * cur / tot));
                        return;
                    }
                }

                if (Regex.IsMatch(s, @"(?i)(get_learned_condition|encoding|prompt|text encoder)"))
                {
                    if (job.progress < 18)
                    {
                        job.stage = "encoding";
                        job.stageText = "正在编码提示词…";
                        job.progress = 16;
                    }
                }
                else if (Regex.IsMatch(s, @"(?i)(sampling using|generate_image|starting sampling)"))
                {
                    if (job.progress < 22)
                    {
                        job.stage = "sampling";
                        job.stageText = string.Format("扩散采样 0 / {0}", job.totalSteps);
                        job.progress = 20;
                    }
                }
                else if (Regex.IsMatch(s, @"(?i)(decode_first_stage|decoding latent|vae decode)"))
                {
                    job.stage = "decoding";
                    job.stageText = "正在 VAE 解码输出图像…";
                    job.progress = Math.Max(job.progress, 90);
                }
            }
        }

        private void MarkCancelled(JobRecord job)
        {
            job.state = "cancelled";
            job.stage = "cancelled";
            job.stageText = "已中断生成";
            job.finishedUtc = DateTime.UtcNow;
            job.elapsedMs = (long)(job.finishedUtc - job.startedUtc).TotalMilliseconds;
        }

        private bool CancelJob(string jobId)
        {
            int pidToKill = 0;
            lock (_jobLock)
            {
                JobRecord job;
                if (!_jobs.TryGetValue(jobId, out job)) return false;
                job.cancelRequested = true;
                pidToKill = job.processId;
                if (job.state == "queued")
                {
                    MarkCancelled(job);
                }
            }
            if (pidToKill > 0)
            {
                KillProcessTree(pidToKill);
            }
            return true;
        }

        private static void KillProcessTree(int pid)
        {
            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = "taskkill.exe",
                    Arguments = string.Format("/PID {0} /T /F", pid),
                    UseShellExecute = false,
                    CreateNoWindow = true
                };
                using (var p = Process.Start(psi))
                {
                    p.WaitForExit(3000);
                }
            }
            catch { }
        }
    }
}
'@

Add-Type -TypeDefinition $csharpCode -ReferencedAssemblies @('System.Web.Extensions', 'System.Core')

$server = New-Object PlugMind.SdBridge.BridgeServer($SdExe, $ImageModelsDir, $Port, $LlamaPort, $CpuThreads, $Backend)
try {
    $server.Start()
} finally {
    $server.Stop()
}
