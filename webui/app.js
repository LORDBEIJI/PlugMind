(() => {
  'use strict';

  const STORAGE_KEY = 'localai_swiss_v4';

  const MODEL_CATALOG = {
    'Qwen3.5-2B': {
      index: '01',
      tag: 'FAST',
      size: '1.2 GB',
      desc: '适合快速问答，配合视觉投影文件可读取截图',
      supportsThinking: true,
      order: 1,
    },
    'Qwen3.5-4B': {
      index: '02',
      tag: 'ALL-ROUND',
      size: '2.6 GB',
      desc: '适合推理与日常开发，配合视觉投影文件可解析图表',
      supportsThinking: true,
      order: 2,
    },
    'Qwen3-30B-A3B-Instruct-2507': {
      index: '03',
      tag: 'DOC · TRANSLATE',
      size: '17.3 GB MoE',
      desc: '高智商大参数 MoE，擅长长文档润色、改写与精准中英翻译',
      supportsThinking: false,
      order: 3,
    },
    'Qwen3-Coder-30B-A3B-Instruct': {
      index: '04',
      tag: 'CODE · 30B-MoE',
      size: '17.3 GB MoE',
      desc: '面向编程、重构与排错优化的专业代码主力模型',
      supportsThinking: false,
      order: 4,
    },
  };

  const EFFORT_CONFIG = {
    off:    { label: '关闭', short: '关', enableThinking: false, effort: 'none',   budget: 0 },
    low:    { label: '低',   short: '低', enableThinking: true,  effort: 'low',    budget: 512 },
    medium: { label: '中',   short: '中', enableThinking: true,  effort: 'medium', budget: 2048 },
    high:   { label: '高',   short: '高', enableThinking: true,  effort: 'high',   budget: -1 },
  };

  const DEFAULT_SYSTEM_PROMPT = '默认用中文回答，遵循用户指定语言。翻译直接使用目标语言，保留格式与术语。识图、OCR 和文档处理严格忠于原文、数字和事实，标注无法辨认之处，不猜测。编程任务提供完整可运行的代码。';
  const OLD_PROMPT =
    '你是运行在用户本地设备上的专业 AI 助手。请以准确、清晰、结构化的中文作答；涉及编程时提供可直接运行的高质量代码，涉及文档修改与翻译时保持原有排版与专业度。';

  const state = {
    models: [],
    imageModels: [], sdInfo: null,
    isRouterMode: false,
    activeModelId: '',
    chats: [],
    activeChatId: '',
    attachments: [],
    settings: {
      imageSize: '768x768', imageSteps: 4,
      systemPrompt: DEFAULT_SYSTEM_PROMPT,
      autoSampling: true,
      temperature: 0.6,
      maxTokens: 4096,
      thinkingEffort: 'off',
      theme: 'paper', // paper | ink
    },
    phase: 'idle',
    activeRequestId: 0,
    generatingChatId: '',
    abortController: null,
  };

  const $ = (id) => document.getElementById(id);
  const el = {
    sidebar: $('sidebar'),
    chatList: $('chatList'),
    chatCountBadge: $('chatCountBadge'),
    newChatBtn: $('newChatBtn'),
    toggleSidebarBtn: $('toggleSidebarBtn'),
    closeSidebarBtn: $('closeSidebarBtn'),
    themeToggleBtn: $('themeToggleBtn'),
    themeLabel: $('themeLabel'),
    modelSwitcher: $('modelSwitcher'),
    modelTrigger: $('modelTrigger'),
    modelMenu: $('modelMenu'),
    modelMenuList: $('modelMenuList'),
    activeStatusDot: $('activeStatusDot'),
    activeModelIndex: $('activeModelIndex'),
    activeModelName: $('activeModelName'),
    activeVisionBadge: $('activeVisionBadge'),
    refreshModelsBtn: $('refreshModelsBtn'),
    unloadAllBtn: $('unloadAllBtn'),
    routerModeHint: $('routerModeHint'),
    telemetryText: $('telemetryText'),
    loadingBanner: $('loadingBanner'),
    loadingBannerText: $('loadingBannerText'),
    chatScroll: $('chatScroll'),
    scrollBottomBtn: $('scrollBottomBtn'),
    welcomeHero: $('welcomeHero'),
    messages: $('messages'),
    attachmentsBar: $('attachmentsBar'),
    promptInput: $('promptInput'),
    imageFileInput: $('imageFileInput'),
    docFileInput: $('docFileInput'),
    uploadImageBtn: $('uploadImageBtn'),
    uploadDocBtn: $('uploadDocBtn'),
    effortControl: $('effortControl'),
    effortSegmented: $('effortSegmented'),
    sendBtn: $('sendBtn'),
    stopBtn: $('stopBtn'),
    dropOverlay: $('dropOverlay'),
    settingsModal: $('settingsModal'),
    openSettingsBtn: $('openSettingsBtn'),
    closeSettingsBtn: $('closeSettingsBtn'),
    systemPromptInput: $('systemPromptInput'),
    tempInput: $('tempInput'),
    tempValue: $('tempValue'),
    maxTokensInput: $('maxTokensInput'),
    maxTokensValue: $('maxTokensValue'),
    apiEndpointBox: $('apiEndpointBox'),
    copyApiBtn: $('copyApiBtn'),
    resetSettingsBtn: $('resetSettingsBtn'),
    saveSettingsBtn: $('saveSettingsBtn'),
    exportChatBtn: $('exportChatBtn'),
    toast: $('toast'),
    lightboxModal: $('lightboxModal'),
    lightboxImg: $('lightboxImg'),
  };

  let toastTimer = null;
  function showToast(msg, duration = 2400) {
    el.toast.textContent = msg;
    el.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.add('hidden'), duration);
  }

  let autoScrollPinned = true;
  let programmaticScroll = false;
  let lastTouchY = null;

  function isNearBottom(threshold = 44) {
    const s = el.chatScroll;
    return s.scrollHeight - s.scrollTop - s.clientHeight <= threshold;
  }

  function updateScrollBottomBtn() {
    if (!el.scrollBottomBtn) return;
    const s = el.chatScroll;
    const hasOverflow = s.scrollHeight - s.clientHeight > 120;
    const show = hasOverflow && !autoScrollPinned && !isNearBottom(90);
    el.scrollBottomBtn.classList.toggle('hidden', !show);
  }

  function scrollToBottomNow(smooth = false) {
    programmaticScroll = true;
    if (smooth && typeof el.chatScroll.scrollTo === 'function') {
      el.chatScroll.scrollTo({ top: el.chatScroll.scrollHeight, behavior: 'smooth' });
      setTimeout(() => {
        programmaticScroll = false;
        updateScrollBottomBtn();
      }, 260);
    } else {
      el.chatScroll.scrollTop = el.chatScroll.scrollHeight;
      requestAnimationFrame(() => {
        programmaticScroll = false;
        updateScrollBottomBtn();
      });
    }
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function modelSupportsVision(m) {
    if (!m) return false;
    if (Array.isArray(m.architecture?.input_modalities) && m.architecture.input_modalities.includes('image')) {
      return true;
    }
    if (typeof m.status?.preset === 'string' && /^[ \t]*mmproj[ \t]*=[ \t]*\S/im.test(m.status.preset)) {
      return true;
    }
    return false;
  }

  function modelSupportsThinking(modelId) {
    const meta = MODEL_CATALOG[modelId];
    return meta ? meta.supportsThinking : /qwen3\.5|thinking|r1/i.test(modelId || '');
  }

  function getActiveModel() {
    return state.models.find((m) => m.id === state.activeModelId) || null;
  }

  let db;
  function database() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('localai_swiss_db', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onerror = req.onblocked = reject;
      req.onsuccess = () => resolve(req.result);
    });
  }

  function historyTransaction(write = false) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('kv', write ? 'readwrite' : 'readonly');
      const store = tx.objectStore('kv');
      const req = write ? store.put(state.chats, 'chats') : store.get('chats');
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = reject;
    });
  }

  async function loadState() {
    let fallback = false;
    try {
      const raw =
        localStorage.getItem(STORAGE_KEY) ||
        localStorage.getItem('localai_apple_v3') ||
        localStorage.getItem('localai_studio_v2');
      if (raw) {
        const parsed = JSON.parse(raw);
        fallback = parsed.fallback;
        if (parsed.settings) {
          state.settings.autoSampling = parsed.settings.autoSampling !== false;
          if (typeof parsed.settings.systemPrompt === 'string' && parsed.settings.systemPrompt !== OLD_PROMPT) state.settings.systemPrompt = parsed.settings.systemPrompt;
          if (parsed.settings.temperature !== undefined) state.settings.temperature = parsed.settings.temperature;
          if (parsed.settings.maxTokens !== undefined) state.settings.maxTokens = parsed.settings.maxTokens;
          if (EFFORT_CONFIG[parsed.settings.thinkingEffort]) {
            state.settings.thinkingEffort = parsed.settings.thinkingEffort;
          }
          if (Object.hasOwn(imageSizes, parsed.settings.imageSize)) state.settings.imageSize = parsed.settings.imageSize;
          if ([4,8,20].includes(parsed.settings.imageSteps)) state.settings.imageSteps = parsed.settings.imageSteps;
          if (parsed.settings.theme === 'ink' || parsed.settings.theme === 'paper') {
            state.settings.theme = parsed.settings.theme;
          }
        }
        if (Array.isArray(parsed.chats)) state.chats = parsed.chats;
        if (parsed.activeChatId) state.activeChatId = parsed.activeChatId;
        if (parsed.activeModelId) state.activeModelId = parsed.activeModelId;
      }
    } catch (_) {}

    try {
      db = await database();
      const stored = await historyTransaction();
      if (!fallback && Array.isArray(stored)) state.chats = stored;
    } catch {
      db = null;
      showToast('DB // 本地数据库不可用，改用浏览器有限存储');
    }
    for (const chat of state.chats) for (const m of chat.messages) m.streaming = false;
    if (!state.chats.length) {
      createNewChat(false);
    } else if (!state.chats.some((c) => c.id === state.activeChatId)) {
      state.activeChatId = state.chats[0].id;
    }
    applyTheme(state.settings.theme);
    renderEffortControl();
  }

  async function saveState() {
    updateContext();
    let fallback = !db;
    if (db) {
      try { await historyTransaction(true); }
      catch { fallback = true; }
    }
    const { settings, activeChatId, activeModelId } = state;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        settings, activeChatId, activeModelId,
        ...(fallback ? {fallback, chats: state.chats} : {})
      }));
    } catch {
      showToast(fallback ? 'DB // 保存失败，请立即导出记录' : 'CFG // 无法保存偏好', 6000);
    }
  }

  function applyHistory(data) {
    if (busy()) return;
    const chats = data.chats;
    if (!Array.isArray(chats) || !chats.length) throw Error();
    for (const c of chats) {
      if (typeof c.title !== 'string' || !Array.isArray(c.messages)) throw Error();
      c.id = uid();
      for (const m of c.messages) {
        if (!['user','assistant'].includes(m.role) || typeof m.content !== 'string' ||
            (m.kind != null && typeof m.kind !== 'string') ||
            (m.imageDataUrl != null && m.imageDataUrl !== '' && !validImage(m.imageDataUrl)) ||
            (m.imageMeta != null && (typeof m.imageMeta !== 'object' || Array.isArray(m.imageMeta) ||
              ['width','height','steps','seed'].some(k => m.imageMeta[k] != null && !Number.isFinite(m.imageMeta[k])))) ||
            [m.fullPromptText,m.reasoning,m.displayText,m.model,m.metrics,m.notice,m.effort].some(v => v != null && typeof v !== 'string') ||
            (m.images && !m.images.every(src => typeof src === 'string' && /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(src))) ||
            (m.files && !m.files.every(f => typeof f.name === 'string' && (f.content == null || typeof f.content === 'string')))) throw Error();
        m.streaming = false;
      }
    }
    state.chats = chats.concat(state.chats);
    state.activeChatId = chats[0].id;
    saveState();
    renderChatList();
    renderMessages();
    showToast('JSON // 已合并 ' + chats.length + ' 条对话');
  }

  function applyTheme(theme) {
    state.settings.theme = theme === 'ink' ? 'ink' : 'paper';
    document.documentElement.setAttribute('data-theme', state.settings.theme);
    el.themeLabel.textContent = state.settings.theme === 'ink' ? 'INK' : 'PAPER';
  }

  function renderEffortControl() {
    const cur = state.settings.thinkingEffort;
    el.effortSegmented.querySelectorAll('.effort-seg').forEach((btn) => {
      const isActive = btn.dataset.effort === cur;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-checked', String(isActive));
    });
  }

  function getActiveChat() {
    let chat = state.chats.find((c) => c.id === state.activeChatId);
    if (!chat) chat = createNewChat(false);
    return chat;
  }

  function createNewChat(render = true) {
    const chat = {
      id: uid(),
      title: '新对话',
      createdAt: Date.now(),
      messages: [],
    };
    state.chats.unshift(chat);
    state.activeChatId = chat.id;
    saveState();
    if (render) {
      collapseMobile();
      autoScrollPinned = true;
      renderChatList();
      renderMessages(true);
      el.promptInput.focus();
    }
    return chat;
  }

  // Router & Model Index
  const imageSizes = {'512x512':'512','768x768':'768','1024x1024':'1024','768x1024':'3:4','1024x768':'4:3'};
  const imageModel = id => state.imageModels.find(m => m.id === id);
  const isImageModelId = id => !!imageModel(id);
  const editor = () => state.imageModels.find(m => m.supportsEdit);
  const validImage = src => typeof src === 'string' && /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(src);
  const textPlaceholder = el.promptInput.placeholder;
  const sdBase = (() => {
    const valid = p => /^\d+$/.test(p) && +p >= 1 && +p <= 65535;
    let port = new URLSearchParams(location.search).get('sd');
    try {
      if (valid(port)) sessionStorage.setItem('plugmind_sd_port', port);
      else port = sessionStorage.getItem('plugmind_sd_port');
    } catch {}
    return 'http://127.0.0.1:' + (valid(port) ? +port : Number(location.port || 8080) + 1);
  })();
  const sdUrl = path => sdBase + '/api/sd/' + path;
  let statusRevision = 0, activeSdJobId = '', generatingImage = false;

  async function fetchImageStatus() {
    const revision = ++statusRevision;
    let info = null;
    try {
      const res = await fetch(sdUrl('status'), {cache:'no-store', signal:AbortSignal.timeout(1500)});
      const data = await res.json();
      if (res.ok && data.ok && Array.isArray(data.models)) info = data;
    } catch {}
    if (revision !== statusRevision || generatingImage) return;
    const hadEditor = !!editor();
    state.sdInfo = info;
    state.imageModels = (info?.models || []).sort((a,b) => a.order - b.order);
    if (hadEditor !== !!editor()) renderMessages(false);
    renderModelUI();
  }

  async function refreshModels() {
    await Promise.all([fetchImageStatus(), fetchModels()]);
    if (state.phase !== 'idle' || isImageModelId(state.activeModelId) ||
        state.models.some(m => m.id === state.activeModelId)) return;
    const fallback = state.models.find(m => m.status?.value === 'loaded') ||
      state.models.find(m => m.id === 'Qwen3.5-4B') ||
      state.models.find(m => m.id === 'Qwen3.5-2B') || state.models[0] || state.imageModels[0];
    if (fallback) selectModel(fallback.id, false);
  }

  function renderStudio(img) {
    const available = !!state.imageModels.length;
    for (const id of ['posterCoordImage','imageStudioStarterCard']) $(id).classList.toggle('hidden', !available);
    $('imageStudioStarterCard').dataset.starterModel = (imageModel('Z-Image-Turbo') || editor() || state.imageModels[0])?.id || '';
    $('composerCard').classList.toggle('studio', !!img);
    for (const id of ['uploadDocBtn','ctxMeter']) $(id).classList.toggle('hidden', !!img);
    $('imageStamp').classList.toggle('hidden', !img);
    $('imageStamp').textContent = img?.supportsEdit ? 'IMAGE · EDIT' : 'IMAGE';
    el.uploadImageBtn.classList.toggle('hidden', !!img && !editor());
    el.uploadImageBtn.querySelector('span').textContent = img ? '参考图' : '图片';
    el.sendBtn.title = el.sendBtn.querySelector('span').textContent = img ? '生成' : '发送';
    el.promptInput.placeholder = !img ? textPlaceholder : img.supportsEdit
      ? '描述画面，或添加参考图并说明要修改的部分…' : '描述画面，使用引号指定海报中的中文或英文标题…';
    $('imgControls').classList.toggle('hidden', !img);
    if (!img) return;
    const steps = img.stepOptions || [4,8];
    if (!steps.includes(state.settings.imageSteps)) state.settings.imageSteps = img.defaultSteps;
    for (const [key, options] of [['imageSize',Object.entries(imageSizes)],['imageSteps',steps.map(n => [n,n+' 步'])]]) {
      const track = $(key);
      if (track.dataset.options !== JSON.stringify(options)) {
        track.dataset.options = JSON.stringify(options);
        track.replaceChildren();
        for (const [value,label] of options) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'effort-seg';
          btn.textContent = label;
          btn.onclick = () => {
            state.settings[key] = value;
            renderStudio(imageModel(state.activeModelId));
            saveState();
          };
          track.append(btn);
        }
      }
      options.forEach(([value],i) => {
        const selected = state.settings[key] === value;
        track.children[i].classList.toggle('active', selected);
        track.children[i].setAttribute('aria-pressed', selected);
      });
    }
  }

  function imageBody(m) {
    if (!m.streaming) return m.imageDataUrl
      ? `<div class="img-plate"><img class="generated-img" src="${escapeHtml(m.imageDataUrl)}" alt="${escapeHtml(m.model)} · 本地生成图像"></div>`
      : escapeHtml(m.notice || '生成已中断');
    const p = m.imageProgress, meta = m.imageMeta;
    return `<div class="img-stage-card">
      <div class="img-readout"><strong>IMAGE STUDIO // ${escapeHtml(p.stageText)}</strong><span>${(p.elapsedMs/1000).toFixed(1)}s</span></div>
      <div class="prefill-track"><div class="prefill-fill" style="width:${Number(p.progress)}%"></div></div>
      <div>${escapeHtml(m.model)} · ${meta.width}×${meta.height} · ${meta.steps} STEPS</div></div>`;
  }

  async function sdRequest(path, options) {
    const res = await fetch(sdUrl(path), {cache:'no-store', ...options});
    const data = await res.json();
    if (!res.ok) throw Error(data.error || 'HTTP ' + res.status);
    return data;
  }

  function cancelImage(jobId) {
    fetch(sdUrl('jobs/' + encodeURIComponent(jobId) + '/cancel'), {method:'POST'}).catch(() => {});
  }

  async function generateImage(chat, model, previous, input) {
    const user = previous ? chat.messages.findLast(m => m.role === 'user') : {
      role:'user', content:input, images:state.attachments.filter(a => a.type === 'image').map(a => a.dataUrl)
    };
    if (!user?.content.trim()) return showToast('IMAGE // 请输入画面描述');
    if (!previous && state.attachments.some(a => a.type === 'doc')) return showToast('IMAGE // 请先移除文档');
    const refImages = user.images || [];
    if (refImages.length && !model.supportsEdit) return showToast('EDIT // 请切换到支持参考图的模型');
    const [width,height] = state.settings.imageSize.split('x').map(Number);
    const steps = state.settings.imageSteps;
    const m = {role:'assistant', kind:'image', model:model.id, content:'', streaming:true, imageDataUrl:'',
      imageMeta:{width,height,steps,seed:null,isEdit:!!refImages.length,backend:state.sdInfo.backend},
      imageProgress:{stage:'queued',stageText:'准备运行环境…',step:0,totalSteps:steps,progress:2,elapsedMs:0}, metrics:''};
    const {id,signal} = begin(chat.id);
    generatingImage = true;
    document.querySelector('.tele-label').textContent = 'SD';
    autoScrollPinned = true;
    try {
      if (previous) chat.messages.pop();
      else {
        if (!chat.messages.length && !chat.renamed) chat.title = input.slice(0,26);
        chat.messages.push(user);
        el.promptInput.value = '';
        state.attachments = [];
        renderAttachments();
        autoResizeInput();
      }
      const idx = chat.messages.push(m) - 1;
      renderChatList();
      renderMessages();
      renderModelUI();
      el.telemetryText.textContent = 'IMG 2%';
      if (state.isRouterMode) for (const llm of state.models.filter(x => x.status?.value === 'loaded')) {
        try {
          const res = await fetch('/models/unload',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({model:llm.id})});
          if (res.ok) llm.status.value = 'unloaded';
        } catch {}
        signal.throwIfAborted();
      }
      renderModelUI();
      // Keep the acknowledgement alive so Stop during submission can cancel the assigned job.
      const {jobId} = await sdRequest('generate',{method:'POST',signal:AbortSignal.timeout(30000),
        headers:{'Content-Type':'application/json'},body:JSON.stringify({model:model.id,prompt:user.content,width,height,steps,seed:-1,refImages})});
      if (!jobId) throw Error('无任务编号');
      activeSdJobId = jobId;
      if (signal.aborted) cancelImage(jobId);
      while (true) {
        signal.throwIfAborted();
        const job = await sdRequest('jobs/' + encodeURIComponent(jobId),{signal});
        signal.throwIfAborted();
        const {stage,stageText,step,totalSteps,progress,elapsedMs,seed} = job;
        m.imageProgress = {stage,stageText,step,totalSteps,progress,elapsedMs};
        if (job.state === 'done') {
          if (!validImage(job.imageDataUrl)) throw Error('图像数据无效');
          m.imageDataUrl = job.imageDataUrl;
          Object.assign(m.imageMeta,{seed,width:job.width,height:job.height,steps:job.steps});
          const time = (elapsedMs/1000).toFixed(1)+'s';
          m.metrics = `${job.width}×${job.height} // ${job.steps} STEPS // SEED ${seed} // ${time}`;
          el.telemetryText.textContent = time;
          break;
        }
        if (job.state === 'error' || job.state === 'cancelled') throw Error(job.error || stageText);
        el.telemetryText.textContent = 'IMG ' + Math.round(progress) + '%';
        if (state.activeChatId === chat.id) {
          const body = el.messages.querySelector(`.turn-block[data-index="${idx}"] .md-content`);
          if (body) body.innerHTML = imageBody(m);
          if (autoScrollPinned) scrollToBottomNow();
        }
        await new Promise(resolve => setTimeout(resolve, 400));
      }
    } catch (err) {
      m.isError = true;
      m.notice = signal.aborted ? '已中断生成' : 'IMAGE // ' + err.message;
      el.telemetryText.textContent = 'READY';
    } finally {
      m.streaming = generatingImage = false;
      activeSdJobId = '';
      release(id);
      saveState();
      if (state.activeChatId === chat.id) renderMessages(autoScrollPinned);
      renderModelUI();
      refreshModels();
    }
  }

  async function fetchModels(signal) {
    try {
      const res = await fetch('/v1/models', { cache: 'no-store', signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const list = Array.isArray(json.data) ? json.data : [];
      list.sort((a, b) => {
        const oa = MODEL_CATALOG[a.id]?.order ?? 99;
        const ob = MODEL_CATALOG[b.id]?.order ?? 99;
        return oa - ob || a.id.localeCompare(b.id);
      });
      if (signal?.aborted) return [];
      state.models = list;
      state.isRouterMode = list.some((m) => m.status && typeof m.status.value === 'string');

      renderModelUI();
      return list;
    } catch (_) {
      if (signal?.aborted) return [];
      if (isImageModelId(state.activeModelId)) return [];
      el.activeModelName.textContent = 'OFFLINE / UNCONNECTED';
      el.activeStatusDot.className = 'state-led';
      return [];
    }
  }

  function renderModelUI() {
    updateContext();
    const img = imageModel(state.activeModelId);
    renderStudio(img);
    const all = state.models.concat(state.imageModels);
    const active = img || getActiveModel();
    if (!active) {
      el.activeModelIndex.textContent = '--';
      el.activeModelName.textContent = 'NO MODELS';
      el.activeStatusDot.className = 'state-led';
      el.activeVisionBadge.classList.add('hidden');
      if (!all.length) el.modelMenuList.replaceChildren();
      return;
    }

    const activeIdx = all.indexOf(active);
    el.activeModelIndex.textContent = pad2(activeIdx + 1);
    el.activeModelName.textContent = active.id;

    const imageBusy = generatingImage || Boolean(state.sdInfo?.busy);
    const activeImageRunning = Boolean(img && imageBusy);
    const st = img ? (activeImageRunning ? 'loading' : 'unloaded') : state.isRouterMode ? active.status?.value || 'unloaded' : 'loaded';
    el.activeStatusDot.className = 'state-led' + (st === 'loaded' ? ' loaded' : st === 'loading' ? ' loading' : '');

    const hasVision = !img && modelSupportsVision(active);
    el.activeVisionBadge.classList.toggle('hidden', !hasVision);
    el.uploadImageBtn.classList.toggle('vision-ready', hasVision);

    const canThink = !img && modelSupportsThinking(active.id);
    el.effortControl.classList.toggle('hidden', !canThink);

    el.routerModeHint.textContent = state.isRouterMode
      ? `${pad2(state.models.length)} MODELS · AUTO UNLOAD`
      : 'SINGLE MODEL MODE';
    if (state.imageModels.length) el.routerModeHint.textContent += ' · ' + state.imageModels.length + ' IMAGE';
    el.unloadAllBtn.classList.toggle('hidden', !state.isRouterMode);

    const sdBackendTag = state.sdInfo?.backend === 'vulkan' ? 'VULKAN' : 'CPU';
    el.modelMenuList.innerHTML = '';
    all.forEach((m, idx) => {
      const image = idx >= state.models.length;
      if (state.imageModels.length && (idx === 0 || idx === state.models.length)) {
        if (!idx) el.modelMenuList.insertAdjacentHTML('beforeend','<div class="sheet-section">TEXT &amp; VISION // 对话与识图</div>');
        if (image) el.modelMenuList.insertAdjacentHTML('beforeend','<div class="sheet-section">IMAGE STUDIO // 本地生图</div>');
      }
      const cat = image ? m : MODEL_CATALOG[m.id] || { tag:'LOCAL GGUF', size:'', desc:'本地离线模型' };
      const imgRunning = image && imageBusy && m.id === state.activeModelId;
      const mStatus = image ? (imgRunning ? 'loading' : 'unloaded') : state.isRouterMode ? m.status?.value || 'unloaded' : 'loaded';
      const vision = !image && modelSupportsVision(m);
      const statusText = image ? (imgRunning ? 'RUNNING' : 'STANDBY') : mStatus === 'loaded' ? 'LOADED' : mStatus === 'loading' ? 'LOADING' : 'STANDBY';

      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'model-row' + (m.id === state.activeModelId ? ' selected' : '');
      row.innerHTML = `
        <span class="model-row-num">${pad2(idx + 1)}</span>
        <div>
          <div class="model-row-top">
            <span class="model-row-name">${escapeHtml(m.id)}</span>
            ${cat.tag ? `<span class="spec-chip">${escapeHtml(cat.tag)}</span>` : ''}
            ${vision ? '<span class="vision-stamp">VISION</span>' : ''}
            ${cat.size ? `<span class="spec-chip">${escapeHtml(cat.size)}</span>` : ''}
            ${image ? `<span class="spec-chip">${sdBackendTag}</span>` : ''}
          </div>
          <div class="model-row-desc">${escapeHtml(cat.desc)}</div>
        </div>
        <span class="model-row-status ${mStatus}">
          <span class="state-led ${mStatus === 'loaded' ? 'loaded' : mStatus === 'loading' ? 'loading' : ''}"></span>
          <span>${statusText}</span>
        </span>
      `;
      row.addEventListener('click', () => selectModel(m.id, true));
      el.modelMenuList.appendChild(row);
    });
  }

  function closeModelMenu() {
    el.modelMenu.classList.add('hidden');
    el.modelTrigger.classList.remove('open');
  }

  function busy() {
    if (state.phase === 'idle') return false;
    showToast('BUSY // 正在生成或加载模型，请先等待完成或点击停止');
    return true;
  }

  function begin(chatId = '') {
    state.phase = 'loading';
    state.generatingChatId = chatId;
    state.abortController = new AbortController();
    el.sendBtn.classList.add('hidden');
    el.stopBtn.classList.remove('hidden');
    return {id: ++state.activeRequestId, signal: state.abortController.signal};
  }

  function stop() {
    if (!state.abortController) return;
    state.phase = 'stopping';
    if (activeSdJobId) cancelImage(activeSdJobId);
    state.abortController.abort();
  }

  function release(id) {
    if (id !== state.activeRequestId) return;
    state.phase = 'idle';
    state.generatingChatId = '';
    state.abortController = null;
    el.sendBtn.classList.remove('hidden');
    el.stopBtn.classList.add('hidden');
    el.loadingBanner.classList.add('hidden');
    renderChatList();
  }

  async function selectModel(modelId, triggerLoad = true) {
    if (busy()) return;
    closeModelMenu();
    state.activeModelId = modelId;
    const img = imageModel(modelId);
    if (img) state.settings.imageSteps = img.defaultSteps;
    saveState();
    renderModelUI();

    if (img) return;
    if (!state.isRouterMode || !triggerLoad) return;

    const target = state.models.find((m) => m.id === modelId);
    if (target?.status?.value === 'loaded') {
      showToast(`ACTIVE // ${modelId}`);
      return;
    }
    const { id, signal } = begin();
    try { await ensureModelLoaded(modelId, signal); }
    finally { release(id); }
  }

  async function ensureModelLoaded(modelId, signal) {
    if (!state.isRouterMode) return true;
    await fetchModels(signal);
    if (signal.aborted) return false;
    const cur = state.models.find((m) => m.id === modelId);
    if (cur?.status?.value === 'loaded') return true;

    const startTs = Date.now();
    const isLarge = /30B|35B/i.test(modelId);
    el.loadingBanner.classList.remove('hidden');
    const updateBanner = () => {
      if (signal.aborted) return;
      const sec = Math.floor((Date.now() - startTs) / 1000);
      el.loadingBannerText.textContent = isLarge
        ? `${modelId} · 正在顺序载入内存（自动释放旧模型，约 45~65s）· ${sec}s`
        : `${modelId} · 正在载入内存 · ${sec}s`;
    };
    updateBanner();
    const tick = setInterval(updateBanner, 500);

    try {
      const res = await fetch('/models/load', { signal,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: modelId }),
      });
      if (!res.ok) {
        const rawErr = await res.text();
        try {
          const parsedErr = JSON.parse(rawErr);
          const eObj = parsedErr.error || parsedErr;
          if (eObj.type === 'exceed_context_size_error') {
            throw new Error(`输入内容超出当前上下文上限（本次约 ${eObj.n_prompt_tokens} tokens，当前上限 ${eObj.n_ctx} tokens）。请缩短文本、新建对话或分段发送。`);
          }
          if (eObj.message) throw new Error(eObj.message);
        } catch (inner) {
          if (inner.message && inner.message.startsWith('输入内容超出')) throw inner;
        }
        throw new Error(rawErr || `HTTP ${res.status}`);
      }

      while (Date.now() - startTs < 240000) {
        await new Promise((r) => setTimeout(r, 600));
        if (signal.aborted) return false;
        const list = await fetchModels(signal);
        if (signal.aborted) return false;
        const item = list.find((m) => m.id === modelId);
        const st = item?.status?.value;
        if (st === 'loaded') {
          const took = ((Date.now() - startTs) / 1000).toFixed(1);
          showToast(`READY // ${modelId} (${took}s)`);
          return true;
        }
        if (st === 'unloaded' && Date.now() - startTs > 4500) {
          throw new Error('模型未能完成载入，请检查可用内存与终端日志');
        }
      }
      throw new Error('载入超时');
    } catch (err) {
      if (!signal.aborted) showToast(`ERROR // ${err.message}`, 4200);
      return false;
    } finally {
      clearInterval(tick);
      if (!signal.aborted) el.loadingBanner.classList.add('hidden');
    }
  }

  async function unloadAllModels() {
    if (busy()) return;
    closeModelMenu();
    if (!state.isRouterMode) return;
    const loaded = state.models.filter((m) => m.status?.value === 'loaded');
    if (!loaded.length) {
      showToast('RAM // 当前无已加载模型');
      return;
    }
    const { id, signal } = begin();
    try {
      for (const m of loaded) {
        const res = await fetch('/models/unload', {
          signal, method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({model:m.id})
        });
        if (!res.ok) throw Error(res.status);
      }
      await fetchModels(signal);
      if (!signal.aborted) showToast('RAM // 已卸载释放内存');
    } catch (err) {
      if (!signal.aborted) showToast('RAM // 卸载失败 ' + err.message);
    } finally { release(id); }
  }

  // Offline Markdown & Lightweight Syntax Highlighting
  function highlightCode(code, lang) {
    const escaped = escapeHtml(code);
    const l = (lang || '').toLowerCase();
    if (!l || l === 'text' || l === 'txt' || l === 'plain') return escaped;

    const tokens = [];
    const stash = (cls, txt) => {
      const idx = tokens.length;
      tokens.push(`<span class="${cls}">${txt}</span>`);
      return `\u0000${idx}\u0000`;
    };

    const hash = /^(py|python|sh|bash|zsh|shell|ps1|powershell|yaml|yml|toml|ini|rb|ruby|r|perl|dockerfile|makefile|conf)$/.test(l);
    const comments = hash ? /#[^\n]*/ : l === 'sql' ? /--[^\n]*|\/\*[\s\S]*?\*\// :
      /(?<!:)\/\/[^\n]*|\/\*[\s\S]*?\*\//;
    // Match strings first and consume entire comments, including quoted examples.
    const strings = /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`/;
    const lexer = new RegExp('(' + strings.source + ')|' + comments.source, 'g');
    let out = escapeHtml(code.replace(/\0/g, '�').replace(lexer, (token, quoted) =>
      stash(quoted ? 'tok-str' : 'tok-com', escapeHtml(token))));
    out = out.replace(
      /\b(def|class|return|import|from|as|if|elif|else|for|while|try|except|finally|with|async|await|yield|pass|break|continue|lambda|True|False|None|function|const|let|var|new|switch|case|default|export|interface|type|public|private|static|void|int|float|double|bool|string|struct|enum|fn|pub|mut|match|impl|SELECT|FROM|WHERE|JOIN|GROUP|ORDER|BY|INSERT|INTO|UPDATE|DELETE|CREATE|TABLE|param|foreach)\b/g,
      (m) => stash('tok-kw', m)
    );
    out = out.replace(/(?<!\0)\b(\d+(?:\.\d+)?)\b/g, (m) => stash('tok-num', m));
    out = out.replace(/\b([a-zA-Z_]\w*)(?=\()/g, (m) => stash('tok-fn', m));

    return out.replace(/\u0000(\d+)\u0000/g, (_, idx) => tokens[Number(idx)]);
  }

  function renderTex(tex, displayMode) {
    const raw = String(tex || '').trim();
    if (!raw) return '';
    if (typeof window !== 'undefined' && window.katex && typeof window.katex.renderToString === 'function') {
      try {
        const html = window.katex.renderToString(raw, {
          displayMode: Boolean(displayMode),
          throwOnError: false,
          strict: 'ignore',
        });
        return displayMode ? `<div class="math-block">${html}</div>` : `<span class="math-inline">${html}</span>`;
      } catch (_) {}
    }
    return displayMode
      ? `<div class="math-block"><code>${escapeHtml(raw)}</code></div>`
      : `<code>${escapeHtml(raw)}</code>`;
  }

  function renderMarkdown(md) {
    if (!md) return '';
    const codeBlocks = [];
    const mathBlocks = [];
    let text = String(md).replace(/\r\n/g, '\n');

    text = text.replace(/```([a-zA-Z0-9_+-]*)\n([\s\S]*?)(?:```|$)/g, (_, lang, code) => {
      const idx = codeBlocks.length;
      const cleanLang = (lang || 'CODE').trim();
      const trimmed = code.replace(/\n$/, '');
      const diagram = cleanLang.toLowerCase() === 'mermaid';
      const preview = diagram ? '<button class="code-action-btn mermaid-toggle-btn" type="button">PREVIEW</button>' : '';
      const panel = diagram ? '<div class="mermaid-preview hidden"></div>' : '';
      codeBlocks.push(
        `<div class="code-block"><div class="code-header"><span>${escapeHtml(cleanLang)}</span>${preview}<button class="copy-code-btn" type="button">COPY</button></div><pre><code data-raw="${encodeURIComponent(trimmed)}">${highlightCode(trimmed, cleanLang)}</code></pre>${panel}</div>`
      );
      return `\n\u0001CODE${idx}\u0001\n`;
    });

    const stashMathBlock = (tex) => {
      const idx = mathBlocks.length;
      mathBlocks.push(renderTex(tex, true));
      return `\n\u0001MATHB${idx}\u0001\n`;
    };
    text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => stashMathBlock(tex));
    text = text.replace(/\\\[([\s\S]+?)\\\]/g, (_, tex) => stashMathBlock(tex));

    const lines = text.split('\n');
    const htmlParts = [];
    let i = 0;

    const formatInline = (s) => {
      const tokens = [];
      const stash = (html) => {
        const idx = tokens.length;
        tokens.push(html);
        return `\u0002TOK${idx}\u0002`;
      };
      let raw = String(s || '');
      raw = raw.replace(/`([^`]+)`/g, (_, code) => stash(`<code>${escapeHtml(code)}</code>`));
      raw = raw.replace(/\\\((.+?)\\\)/g, (_, tex) => stash(renderTex(tex, false)));
      raw = raw.replace(/(^|[^\\$])\$(?!\s)((?:\\.|[^$\\])+?)(?<!\s)\$(?!\d)/g, (_, pre, tex) => pre + stash(renderTex(tex, false)));
      let r = escapeHtml(raw).replace(/~~(.+?)~~/g, '<del>$1</del>');
      r = r.replace(/\\\$/g, '$');
      r = r.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      r = r.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');
      r = r.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener" style="color:var(--accent)">$1</a>');
      return r.replace(/\u0002TOK(\d+)\u0002/g, (_, idx) => tokens[Number(idx)]);
    };

    while (i < lines.length) {
      const line = lines[i];

      const codeMatch = line.trim().match(/^\u0001CODE(\d+)\u0001$/);
      if (codeMatch) {
        htmlParts.push(codeBlocks[Number(codeMatch[1])]);
        i++;
        continue;
      }

      const mathMatch = line.trim().match(/^\u0001MATHB(\d+)\u0001$/);
      if (mathMatch) {
        htmlParts.push(mathBlocks[Number(mathMatch[1])]);
        i++;
        continue;
      }

      const hMatch = line.match(/^(#{1,6})\s+(.*)$/);
      if (hMatch) {
        const lvl = Math.min(4, hMatch[1].length);
        htmlParts.push(`<h${lvl}>${formatInline(hMatch[2])}</h${lvl}>`);
        i++;
        continue;
      }

      if (line.startsWith('>')) {
        const qLines = [];
        while (i < lines.length && lines[i].startsWith('>')) {
          qLines.push(formatInline(lines[i].replace(/^>\s?/, '')));
          i++;
        }
        htmlParts.push(`<blockquote>${qLines.join('<br/>')}</blockquote>`);
        continue;
      }

      if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
        const parseRow = (r) =>
          r
            .trim()
            .replace(/^\||\|$/g, '')
            .split('|')
            .map((c) => formatInline(c.trim()));
        const headers = parseRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
          rows.push(parseRow(lines[i]));
          i++;
        }
        htmlParts.push(
          `<div class="table-wrap"><table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows
            .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
            .join('')}</tbody></table></div>`
        );
        continue;
      }

      const marker = /^([ \t]*)([-*+]|\d+\.)\s+(.*)$/;
      if (marker.test(line)) {
        const stack = [];
        const close = () => htmlParts.push(`</li></${stack.pop().tag}>`);
        let match;
        while (i < lines.length && (match = lines[i].match(marker))) {
          i++;
          const tag = match[2].endsWith('.') ? 'ol' : 'ul';
          let indent = match[1].replace(/\t/g, '    ').length;
          while (stack.length && stack.at(-1).indent > indent) close();
          if (stack.length === 3) indent = stack[2].indent;
          if (stack.at(-1)?.indent === indent && stack.at(-1).tag !== tag) close();
          if (stack.at(-1)?.indent === indent) htmlParts.push('</li>');
          else {
            stack.push({ indent, tag });
            htmlParts.push(`<${tag}>`);
          }
          const task = match[3].match(/^\[([ xX])\]\s+/);
          const box = task ? `<span class="md-check${task[1] === ' ' ? '' : ' checked'}"></span>` : '';
          htmlParts.push(`<li${task ? ' class="md-task"' : ''}>${box}${formatInline(match[3].slice(task?.[0].length || 0))}`);
        }
        while (stack.length) close();
        continue;
      }

      if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
        htmlParts.push('<hr/>');
        i++;
        continue;
      }

      if (line.trim() === '') {
        i++;
        continue;
      }

      const pLines = [];
      const startI = i;
      while (
        i < lines.length &&
        lines[i].trim() !== '' &&
        !/^(#{1,6}\s|>|\s*[-*+]\s|\s*\d+\.\s|\s*(?:---+|\*\*\*+|___+)\s*$|\u0001(?:CODE|MATHB)\d+\u0001$)/.test(lines[i])
      ) {
        pLines.push(formatInline(lines[i]));
        i++;
      }
      if (i === startI) {
        pLines.push(formatInline(lines[i]));
        i++;
      }
      htmlParts.push(`<p>${pLines.join('<br/>')}</p>`);
    }

    return htmlParts.join('');
  }

  function splitThinkTags(rawText, reasoningField) {
    let reasoning = reasoningField || '';
    let content = rawText || '';
    const thinkMatch = content.match(/^<think>([\s\S]*?)(?:<\/think>|$)/);
    if (thinkMatch) {
      reasoning = (reasoning ? reasoning + '\n' : '') + thinkMatch[1].trim();
      content = content.slice(thinkMatch[0].length).replace(/^\s+/, '');
    }
    return { reasoning, content };
  }

  // Rendering Rail & Turns
  function renderChatList() {
    if (el.chatList.querySelector('.rail-rename')) return;
    const query = $('chatSearchInput').value.trim().toLowerCase();
    const matches = text => (text || '').toLowerCase().includes(query);
    const chats = state.chats.filter(c => !query || matches(c.title) ||
      c.messages.some(m => matches(m.content) || matches(m.fullPromptText)));
    el.chatCountBadge.textContent = pad2(chats.length);
    el.chatList.innerHTML = '';
    chats.forEach((c, idx) => {
      const div = document.createElement('div');
      const isGen = state.phase !== 'idle' && c.id === state.generatingChatId;
      div.className = 'chat-item' + (c.id === state.activeChatId ? ' active' : '');
      div.innerHTML = `
        <span class="chat-idx">${pad2(idx + 1)}</span>
        <span class="chat-item-title">${escapeHtml(c.title || '新对话')}</span>
        ${isGen ? '<span class="chat-gen-dot" title="正在生成"></span>' : ''}
        <button class="chat-del-btn" type="button" title="删除">×</button>
      `;
      const title = div.querySelector('.chat-item-title');
      let timer;
      title.addEventListener('click', e => {
        e.stopPropagation();
        clearTimeout(timer);
        if (e.detail < 2) timer = setTimeout(() => {
          if (div.isConnected) div.click();
        }, 350);
      });
      title.addEventListener('dblclick', e => {
        e.stopPropagation();
        clearTimeout(timer);
        const input = document.createElement('input');
        input.className = 'rail-rename';
        input.value = c.title || '';
        input.addEventListener('click', event => event.stopPropagation());
        input.addEventListener('keydown', event => {
          event.stopPropagation();
          if (event.isComposing) return;
          if (event.key === 'Escape') input.value = '';
          if (['Enter', 'Escape'].includes(event.key)) input.blur();
        });
        input.addEventListener('blur', () => {
          if (input.value.trim()) {
            c.title = input.value.trim();
            c.renamed = true;
            saveState();
          }
          input.replaceWith(title);
          renderChatList();
        }, { once: true });
        title.replaceWith(input);
        input.select();
      });
      div.addEventListener('click', (e) => {
        if (e.target.closest('.chat-del-btn, .rail-rename')) return;
        collapseMobile();
        state.activeChatId = c.id;
        autoScrollPinned = true;
        saveState();
        renderChatList();
        renderMessages(true);
      });
      div.querySelector('.chat-del-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        if (state.phase !== 'idle' && state.generatingChatId === c.id) {
          stop();
          release(++state.activeRequestId);
        }
        state.chats = state.chats.filter((x) => x.id !== c.id);
        if (!state.chats.length) createNewChat(false);
        else if (state.activeChatId === c.id) state.activeChatId = state.chats[0].id;
        autoScrollPinned = true;
        saveState();
        renderChatList();
        renderMessages(true);
      });
      el.chatList.appendChild(div);
    });
  }

  function buildAssistantParts(m, isLast) {
    const { reasoning, content } = splitThinkTags(m.content, m.reasoning);
    const duration = Number.isFinite(m.reasoningSec) ? ` · ${m.reasoningSec.toFixed(1)}s` : '';
    const thinkSummary = `REASONING TRACE // 思考过程${duration} · ${Array.from(reasoning).length} 字`;
    const { processed = 0, total = 0, elapsedSec = 0 } = m.progress || {};
    const pct = total > 0 ? Math.min(100, Math.round(100 * processed / total)) : null;
    const prefillHtml = m.streaming && !content && !reasoning
      ? `<div class="prefill-box">
          <div class="prefill-head"><span class="prefill-code">PREFILL // 正在读取上下文</span>
            <span>${pct == null ? '' : `${processed} / ${total} TOK · ${pct}% · `}${elapsedSec}s</span>
          </div>
          <div class="prefill-track"><div class="prefill-fill${pct == null ? ' indeterminate' : ''}" style="${pct == null ? '' : `width:${pct}%`}"></div></div>
        </div>` : '';
    const bodyHtml = content
      ? renderMarkdown(content) + (m.streaming ? '<span class="stream-cursor"></span>' : '')
      : prefillHtml;
    const metricsText = [m.metrics || (m.streaming ? 'STREAMING...' : ''), m.notice].filter(Boolean).join(' // ');
    const showRetry = Boolean(isLast && !m.streaming);
    return { reasoning, content, thinkSummary, bodyHtml, metricsText, showRetry };
  }

  function buildAssistantContentHtml(m, idx, isLast) {
    if (m.kind === 'image') {
      const action = (cls,label) => `<button type="button" class="turn-action-btn ${cls}">${label}</button>`;
      return `<div class="md-content">${imageBody(m)}</div>
        <div class="turn-foot"><span class="turn-metrics">${escapeHtml(m.metrics || '')}</span>
        <div class="turn-actions">
          ${m.imageDataUrl ? action('download-image','DOWNLOAD') : ''}
          ${m.imageDataUrl && editor() ? action('edit-ref','EDIT REF') : ''}
          ${isLast && !m.streaming ? action('regen-btn','RETRY') : ''}
        </div></div>`;
    }
    const { reasoning, content, thinkSummary, bodyHtml, metricsText, showRetry } = buildAssistantParts(m, isLast);
    const thinkHtml = reasoning
      ? `<details class="think-box" ${m.streaming && !content ? 'open' : ''}><summary>${escapeHtml(thinkSummary)}</summary><div class="think-content">${escapeHtml(reasoning)}</div></details>`
      : '';
    return `
      <div class="think-slot">${thinkHtml}</div>
      <div class="md-content">${bodyHtml}</div>
      <div class="turn-foot">
        <span class="turn-metrics">${escapeHtml(metricsText)}</span>
        <div class="turn-actions">
          <button class="turn-action-btn copy-msg-btn" type="button">COPY</button>
          ${showRetry ? '<button class="turn-action-btn regen-btn" type="button">RETRY</button>' : ''}
        </div>
      </div>
    `;
  }

  const renderedHtml = new WeakMap();
  function updateStreamingTurn(targetChatId, m, idx) {
    // Never overwrite another chat's DOM if user switched sessions during generation
    if (state.activeChatId !== targetChatId) return;

    const chat = getActiveChat();
    updateContext();
    const isLast = idx === chat.messages.length - 1;
    const turn = el.messages.querySelector(`.turn-block[data-index="${idx}"]`);
    if (!turn) {
      renderMessages(autoScrollPinned);
      return;
    }

    const contentEl = turn.querySelector('.turn-content');
    if (!contentEl) return;

    const parts = buildAssistantParts(m, isLast);

    // 1. Update thinking box in place without resetting user's open/closed toggle
    const thinkSlot = contentEl.querySelector('.think-slot');
    if (thinkSlot) {
      if (parts.reasoning) {
        let details = thinkSlot.querySelector('.think-box');
        if (!details) {
          details = document.createElement('details');
          details.className = 'think-box';
          if (m.streaming && !parts.content) details.open = true;
          details.innerHTML = '<summary></summary><div class="think-content"></div>';
          thinkSlot.appendChild(details);
        }
        const sumEl = details.querySelector('summary');
        const txtEl = details.querySelector('.think-content');
        if (sumEl && sumEl.textContent !== parts.thinkSummary) sumEl.textContent = parts.thinkSummary;
        if (txtEl && txtEl.textContent !== parts.reasoning) txtEl.textContent = parts.reasoning;
        if (!details.dataset.userToggled) {
          if (m.streaming && !parts.content) details.open = true;
          else if (parts.content) details.open = false;
        }
      } else if (thinkSlot.innerHTML !== '') {
        thinkSlot.innerHTML = '';
      }
    }

    // 2. Update markdown body only when content actually changed
    const mdEl = contentEl.querySelector('.md-content');
    if (mdEl && renderedHtml.get(mdEl) !== parts.bodyHtml) {
      mdEl.innerHTML = parts.bodyHtml;
      renderedHtml.set(mdEl, parts.bodyHtml);
    }

    // 3. Update metrics & retry button cleanly
    const metricsEl = contentEl.querySelector('.turn-metrics');
    if (metricsEl && metricsEl.textContent !== parts.metricsText) {
      metricsEl.textContent = parts.metricsText;
    }
    const actionsEl = contentEl.querySelector('.turn-actions');
    if (actionsEl) {
      const existingRetry = actionsEl.querySelector('.regen-btn');
      if (parts.showRetry && !existingRetry) {
        const btn = document.createElement('button');
        btn.className = 'turn-action-btn regen-btn';
        btn.type = 'button';
        btn.textContent = 'RETRY';
        actionsEl.appendChild(btn);
      } else if (!parts.showRetry && existingRetry) {
        existingRetry.remove();
      }
    }

    if (autoScrollPinned) {
      scrollToBottomNow(false);
    } else {
      updateScrollBottomBtn();
    }
  }

  function renderMessages(scrollToBottom = true) {
    updateContext();
    const chat = getActiveChat();
    el.welcomeHero.classList.toggle('hidden', chat.messages.length > 0);
    el.messages.innerHTML = '';

    chat.messages.forEach((m, idx) => {
      const turn = document.createElement('article');
      turn.className = `turn-block ${m.role}`;
      turn.dataset.index = idx;

      if (m.role === 'user') {
        const imgsHtml =
          Array.isArray(m.images) && m.images.length
            ? `<div class="msg-images">${m.images.map((src) => `<img src="${src}" alt="图片" />`).join('')}</div>`
            : '';
        const filesHtml =
          Array.isArray(m.files) && m.files.length
            ? `<div class="msg-files">${m.files.map((f) => `<span class="file-chip">${escapeHtml(f.name)}</span>`).join('')}</div>`
            : '';
        turn.innerHTML = `
          <div class="turn-grid">
            <div class="turn-gutter">
              <span class="gutter-role"><span class="gutter-sq"></span>${pad2(idx + 1)} / USER</span>
            </div>
            <div class="turn-content">
              ${imgsHtml}
              ${filesHtml}
              <div class="md-content">${renderMarkdown(m.displayText ?? m.content)}</div>
              <button type="button" class="turn-action-btn edit-btn">EDIT</button>
            </div>
          </div>
        `;
      } else {
        const effortBadge =
          m.effort && m.effort !== 'off' && EFFORT_CONFIG[m.effort]
            ? `<span class="gutter-effort">THINK · ${EFFORT_CONFIG[m.effort].short}</span>`
            : '';
        turn.innerHTML = `
          <div class="turn-grid">
            <div class="turn-gutter">
              <span class="gutter-role"><span class="gutter-sq"></span>${pad2(idx + 1)} / AI</span>
              <span class="gutter-model">${escapeHtml(m.model || state.activeModelId || 'LOCAL')}</span>
              ${effortBadge}
            </div>
            <div class="turn-content">
              ${buildAssistantContentHtml(m, idx, idx === chat.messages.length - 1)}
            </div>
          </div>
        `;
      }

      el.messages.appendChild(turn);
    });

    if (scrollToBottom) {
      scrollToBottomNow(false);
    } else {
      updateScrollBottomBtn();
    }
  }

  // Attachments
  function renderAttachments() {
    updateContext();
    if (!state.attachments.length) {
      el.attachmentsBar.classList.add('hidden');
      el.attachmentsBar.innerHTML = '';
      return;
    }
    el.attachmentsBar.classList.remove('hidden');
    el.attachmentsBar.innerHTML = '';
    state.attachments.forEach((att, idx) => {
      const item = document.createElement('div');
      item.className = 'att-item';
      if (att.type === 'image') {
        item.innerHTML = `
          <img src="${att.dataUrl}" alt="${escapeHtml(att.name)}" />
          <span>${escapeHtml(att.name)}</span>
          <button class="att-remove" type="button" title="移除">×</button>
        `;
      } else {
        item.innerHTML = `
          <span>DOC // ${escapeHtml(att.name)} (${Math.max(1, Math.round(att.content.length / 1024))} KB)</span>
          <button class="att-remove" type="button" title="移除">×</button>
        `;
      }
      item.querySelector('.att-remove').addEventListener('click', () => {
        state.attachments.splice(idx, 1);
        renderAttachments();
      });
      el.attachmentsBar.appendChild(item);
    });
  }

  async function compressImageToDataUrl(file, maxSide = 1920) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(Error('图片损坏或格式不支持'));
        img.onload = () => {
          try {
            const w = img.naturalWidth;
            const h = img.naturalHeight;
            const scale = Math.min(1, maxSide / Math.max(w, h));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(w * scale));
            canvas.height = Math.max(1, Math.round(h * scale));
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const mime = Math.max(w,h) <= 1600 || (file.type === 'image/png' && file.size < 1.5 * 1024 * 1024) ? 'image/png' : 'image/jpeg';
            resolve(canvas.toDataURL(mime, 0.88));
          } catch { reject(Error("无法处理图片")); }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function readDocx(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const view = new DataView(bytes.buffer);
    const u16 = i => view.getUint16(i,true);
    const u32 = i => view.getUint32(i,true);
    const utf = new TextDecoder('utf-8',{fatal:true});
    const invalid = Error('DOCX 损坏、加密或不含可读正文');
    let end = bytes.length - 22;
    const min = Math.max(0,bytes.length - 65557);
    while (end >= min && (u32(end) !== 0x06054b50 || end + 22 + u16(end+20) !== bytes.length)) end--;
    if (end < min) throw invalid;
    let p = u32(end+16);
    for (let n = u16(end+10); n > 0; n--) {
      if (u32(p) !== 0x02014b50) throw invalid;
      const len = u16(p+28);
      const name = new TextDecoder().decode(bytes.subarray(p+46,p+46+len));
      if (name !== 'word/document.xml') {
        p += 46 + len + u16(p+30) + u16(p+32);
        continue;
      }
      const offset = u32(p+42), method = u16(p+10), size = u32(p+24);
      if (u32(offset) !== 0x04034b50 || u16(p+8)&1 || ![0,8].includes(method)) throw invalid;
      if (size > 32*1024*1024) throw Error('DOCX 正文超过 32MB');
      const start = offset + 30 + u16(offset+26) + u16(offset+28);
      const packed = bytes.subarray(start,start+u32(p+20));
      let xml = packed;
      if (method === 8) {
        const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
        xml = new Uint8Array(size);
        let pos = 0;
        while (true) {
          const {value,done} = await reader.read();
          if (done) break;
          if (pos + value.length > size) { reader.cancel(); throw invalid; }
          xml.set(value,pos);
          pos += value.length;
        }
        if (pos !== size) throw invalid;
      }
      if (xml.length !== size) throw invalid;
      const source = utf.decode(xml);
      if (/<!DOCTYPE/i.test(source)) throw invalid;
      const doc = new DOMParser().parseFromString(source,'application/xml');
      const body = doc.getElementsByTagNameNS('*','body')[0];
      if (!body || doc.querySelector('parsererror')) throw invalid;
      const children = (node, tag) => [...node.children].filter(c => c.localName === tag);
      const paragraph = node => [...node.getElementsByTagName('*')].map(e =>
        e.localName === 't' ? e.textContent : e.localName === 'tab' ? '\t' :
        ['br','cr'].includes(e.localName) ? '\n' : '').join('');
      const blocks = [];
      for (const node of body.children) {
        if (node.localName === 'p') blocks.push(paragraph(node));
        if (node.localName !== 'tbl') continue;
        const rows = children(node,'tr').map(row => children(row,'tc').map(cell =>
          children(cell,'p').map(paragraph).join('<br>').replace(/\n/g,'<br>').replace(/\|/g,'\\|')));
        const width = rows.reduce((w,row) => Math.max(w,row.length),0);
        if (!width) continue;
        rows.splice(1,0,Array(width).fill('---'));
        blocks.push(rows.map(row => '| ' + row.concat(Array(width-row.length).fill('')).join(' | ') + ' |').join('\n'));
      }
      const result = blocks.filter(Boolean).join('\n\n');
      if (!result.trim()) throw invalid;
      return result;
    }
    throw invalid;
  }

  const scripts = new Map();
  function loadScriptOnce(src) {
    if (!scripts.has(src)) {
      scripts.set(src, new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.onload = resolve;
        script.onerror = () => {
          scripts.delete(src);
          script.remove();
          reject(Error('无法加载本地组件 ' + src));
        };
        document.head.appendChild(script);
      }));
    }
    return scripts.get(src);
  }

  let diagramId = 0;
  async function toggleDiagram(button) {
    const block = button.closest('.code-block');
    const panel = block.querySelector('.mermaid-preview');
    const preview = panel.classList.toggle('hidden') === false;
    block.querySelector('pre').classList.toggle('hidden', preview);
    button.textContent = preview ? 'CODE' : 'PREVIEW';
    if (!preview || panel.dataset.pending) return;
    panel.dataset.pending = '1';
    panel.textContent = '正在绘制…';
    const id = 'diagram-' + (++diagramId);
    try {
      await loadScriptOnce('vendor/mermaid/mermaid.min.js');
      window.mermaid.initialize({
        startOnLoad: false, securityLevel: 'strict',
        theme: state.settings.theme === 'ink' ? 'dark' : 'neutral',
      });
      const rawCode = decodeURIComponent(block.querySelector('pre code').dataset.raw);
      const { svg } = await window.mermaid.render(id, rawCode);
      panel.innerHTML = svg;
    } catch (err) {
      document.getElementById('d' + id)?.remove();
      panel.textContent = '图表预览失败，请检查语法。' + err.message;
    } finally {
      delete panel.dataset.pending;
    }
  }

  async function readPdf(file) {
    await loadScriptOnce('vendor/pdfjs/pdf.min.js');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';
    const task = window.pdfjsLib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false });
    try {
      const pdf = await task.promise;
      const pages = [];
      let chars = 0;
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n);
        const { items } = await page.getTextContent();
        let line = '', y;
        for (const item of items) {
          if (item.str == null) continue;
          const next = item.transform[5];
          if (Math.abs(next - y) > 3 && !line.endsWith('\n')) line += '\n';
          line += item.str + (item.hasEOL ? '\n' : '');
          y = next;
        }
        chars += line.replace(/\s/g, '').length;
        pages.push(`--- Page ${n} ---\n${line.trim()}`);
        page.cleanup();
      }
      if (chars >= pdf.numPages * 30) {
        const text = await readDocument(new Blob([pages.join('\n\n')]));
        return [{ type: 'doc', name: file.name, content: text }];
      }
      const images = [];
      for (let n = 1; n <= Math.min(4, pdf.numPages); n++) {
        const page = await pdf.getPage(n);
        const { width, height } = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: 1920 / Math.max(width, height) });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        images.push({ type: 'image', name: `${file.name}-${n}.jpg`, dataUrl: canvas.toDataURL('image/jpeg', .92) });
        page.cleanup();
      }
      return images;
    } catch (err) {
      if (err.name === 'PasswordException') throw Error('PDF 已加密，请解密后重试');
      throw Error('PDF 损坏或无法读取，请重新导出。' + err.message);
    } finally {
      await task.destroy();
    }
  }

  async function readDocument(file) {
    const limit = 600*1024;
    let bytes, truncated;
    if (/\.docx$/i.test(file.name)) {
      try { bytes = new TextEncoder().encode(await readDocx(file)); }
      catch (err) { throw Error('无法读取 DOCX，请检查文件或另存为 TXT。' + err.message); }
      truncated = bytes.length > limit;
    } else {
      bytes = new Uint8Array(await file.slice(0,limit).arrayBuffer());
      truncated = file.size > limit;
      let controls = 0;
      for (const b of bytes) {
        if (!b || ((b < 32 && ![9,10,13].includes(b) || b === 127) && ++controls > bytes.length * .02))
          throw Error('检测到二进制文件，请提供 UTF-8 文本或 DOCX');
      }
    }
    if (truncated) {
      const prefix = bytes.subarray(0,limit);
      const cut = Math.max(prefix.lastIndexOf(10),prefix.lastIndexOf(13));
      if (cut <= 0) throw Error('首行超过 600KB，请分行后重试');
      bytes = prefix.subarray(0,cut);
      showToast('DOC // 超过 600KB，已按完整行截断',4000);
    }
    try { return new TextDecoder('utf-8',{fatal:true}).decode(bytes); }
    catch {
      const text = new TextDecoder('gb18030', { fatal: false }).decode(bytes);
      showToast(`DOC // 已按 GB18030 编码读取 ${file.name}`);
      return text;
    }
  }

  let pendingFiles = 0;
  async function handleFiles(fileList) {
    pendingFiles++;
    try { await addAttachments(fileList); }
    finally { pendingFiles--; }
  }

  async function addAttachments(fileList) {
    const files = Array.from(fileList || []);
    let addedImage = false, scanned = 0;
    for (const file of files) {
      try {
        if (isImageModelId(state.activeModelId) && !file.type.startsWith('image/')) throw Error('生图仅支持图片附件');
        if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
          const attachments = await readPdf(file);
          state.attachments.push(...attachments);
          if (attachments[0]?.type === 'image') {
            addedImage = true;
            scanned = attachments.length;
          }
          continue;
        }
        if (file.type.startsWith('image/') && !/\.docx$/i.test(file.name)) {
          const dataUrl = await compressImageToDataUrl(file);
          state.attachments.push({
            type: 'image',
            name: file.name || `CLIP_${new Date().toLocaleTimeString().replace(/:/g, '')}.png`,
            dataUrl,
          });
          addedImage = true;
        } else {
          const text = await readDocument(file);
          state.attachments.push({
            type: 'doc',
            name: file.name,
            content: text,
          });
        }
      } catch (err) { showToast('DOC // ' + err.message, 5000); }
    }
    renderAttachments();

    if (addedImage && state.phase === 'idle') {
      const img = imageModel(state.activeModelId);
      if (img) {
        if (!img.supportsEdit && editor()) {
          selectModel(editor().id);
          showToast(`EDIT // 已自动切换至 ${editor().id} 以支持参考图编辑`);
        }
        return;
      }
      const active = getActiveModel();
      if (!modelSupportsVision(active)) {
        const visionModel =
          state.models.find((m) => m.id === 'Qwen3.5-4B' && modelSupportsVision(m)) ||
          state.models.find((m) => modelSupportsVision(m));
        if (visionModel) {
          showToast(`VISION // 自动切换至 ${visionModel.id}`, 3000);
          selectModel(visionModel.id, true);
        } else {
          showToast('VISION // 当前模型不支持识图', 3200);
        }
      }
    }
    if (scanned) showToast(`PDF // 检测到扫描版 PDF，已自动将前 ${scanned} 页转为图片供识图分析`, 4800);
  }

  function collapseMobile() {
    if (matchMedia('(max-width:860px)').matches) el.sidebar.classList.add('collapsed');
  }

  const contextCosts = new WeakMap();
  function estimateContext(regenerate = false) {
    const model = getActiveModel();
    const cap = Number(model?.status?.preset?.match?.(/ctx[-_]size\s*=\s*(\d+)/i)?.[1] ||
      model?.n_ctx || model?.meta?.n_ctx || model?.context_length || model?.meta?.n_ctx_train) || 65536;
    const estimate = text => {
      let total = 0;
      for (const ch of text || '') total += ch.charCodeAt(0) < 128 ? .25 : 1;
      return total;
    };
    let count = estimate(state.settings.systemPrompt) + (regenerate ? 0 : estimate(el.promptInput.value));
    const messages = state.chats.find(c => c.id === state.activeChatId)?.messages || [];
    for (const m of regenerate ? messages.slice(0, -1) : messages) {
      if (!contextCosts.has(m) || m.streaming) contextCosts.set(m, estimate(m.fullPromptText ?? m.content));
      if (!m.isError) count += contextCosts.get(m) + 5 +
        (modelSupportsVision(model) ? (m.images?.length || 0) * 1024 : 0);
    }
    if (!regenerate) for (const att of state.attachments) count += att.type === 'image' ? 1024 : estimate(att.content);
    return { count, cap };
  }

  function updateContext() {
    const { count, cap } = estimateContext();
    const meter = $('ctxMeter');
    meter.textContent = 'CTX ~' + (count/1024).toFixed(1) + 'K / ' + Math.round(cap/1024) + 'K';
    meter.classList.toggle('warn', count > cap * .85);
    meter.title = '估算值，未报告上下文时按 64K 计算';
  }

  function sampling(modelId, settings, effort, turn) {
    if (!settings.autoSampling) return {temperature:Number(settings.temperature)};
    const profile = {temperature:.5, top_p:.8, top_k:20, min_p:0, presence_penalty:0, repeat_penalty:1};
    if (/Coder/i.test(modelId)) return {...profile, temperature:.35, repeat_penalty:1.05};
    if (/Qwen3\.5/i.test(modelId)) {
      if (turn.images?.length || /ocr|识图|文字识别|识别图片/i.test(turn.content)) return {...profile, temperature:.2};
      return {...profile, temperature:effort === 'off' ? .7 : .85, top_p:effort === 'off' ? .8 : .95, presence_penalty:1};
    }
    if (/翻译|translate|译成|译为/i.test(turn.content)) profile.temperature = .25;
    return profile;
  }

  function buildApiMessages(chat, vision, settings) {
    const apiMsgs = [];
    if (settings.systemPrompt.trim()) {
      apiMsgs.push({ role: 'system', content: settings.systemPrompt.trim() });
    }
    for (const m of chat.messages) {
      if (m.isError || (m.role === 'assistant' && /^请求失败：/.test(m.content))) continue;
      if (m.role === 'assistant') {
        if (m.kind === 'image') { apiMsgs.push({role:'assistant',content:'[已由本地生图模型生成图像]'}); continue; }
        const { content } = splitThinkTags(m.content.replace(/\**\(已中断生成\)\**/g,'').trim(), '');
        if (content) apiMsgs.push({ role: 'assistant', content });
      } else if (m.role === 'user') {
        const textBody = m.fullPromptText ?? m.content;
        if (Array.isArray(m.images) && m.images.length) {
          if (!vision) {
            apiMsgs.push({role:'user', content:textBody + '\n[此前附带的图片已省略，如需识图请切换至 Qwen3.5-4B 或 Qwen3.5-2B]'});
            continue;
          }
          const parts = [];
          for (const src of m.images) {
            parts.push({ type: 'image_url', image_url: { url: src } });
          }
          parts.push({ type: 'text', text: textBody || '请识别并分析这张图片。' });
          apiMsgs.push({ role: 'user', content: parts });
        } else {
          apiMsgs.push({ role: 'user', content: textBody });
        }
      }
    }
    return apiMsgs;
  }

  async function sendMessage(regenerate = false) {
    if (busy()) return;
    const chat = getActiveChat();
    const targetChatId = chat.id;
    const previous = regenerate ? chat.messages.at(-1) : null;
    if (regenerate && previous?.role !== 'assistant') return;
    const modelId = previous?.kind === 'image' ? previous.model : state.activeModelId;
    if (!modelId) { refreshModels(); return showToast('ERROR // 未检测到可用模型，请稍后重试'); }
    if (pendingFiles) return showToast('DOC // 正在读取附件，请稍候');
    const rawInput = el.promptInput.value.trim();
    if (!regenerate && !rawInput && !state.attachments.length) return;
    if (previous?.kind === 'image' && !isImageModelId(modelId)) return showToast('IMAGE // 原生图模型不可用');
    if (isImageModelId(modelId)) {
      if (previous && previous.kind !== 'image') return showToast('请选择对话模型后重试');
      if (state.activeModelId !== modelId) selectModel(modelId);
      return generateImage(chat, imageModel(modelId), previous, rawInput);
    }
    const settings = {...state.settings};
    const canThink = modelSupportsThinking(modelId);
    const effortKey = canThink ? settings.thinkingEffort : 'off';
    const effortCfg = EFFORT_CONFIG[effortKey];
    const vision = modelSupportsVision(getActiveModel());


    const draft = state.attachments.slice();
    const input = el.promptInput.value;
    const turn = regenerate ? chat.messages.findLast(m => m.role === 'user') :
      {content:rawInput, images:draft.filter(a => a.type === 'image')};
    if (!turn) return;
    if (!regenerate && turn.images.length && !vision) return showToast('VISION // 请先切换到识图模型');
    const { count, cap } = estimateContext(regenerate);
    if (count > cap * .96) {
      const tip = cap <= 32768 ? '切换 64K 模型（Qwen3.5-4B / Qwen3.5-2B）或分段发送' : '缩短文档、分段发送或新建会话';
      return showToast(`CTX // 预计超出当前模型上下文（~${(count / 1024).toFixed(1)}K / ${Math.round(cap / 1024)}K），请${tip}`, 5500);
    }
    const params = sampling(modelId, settings, effortKey, turn);
    const {id, signal} = begin(targetChatId);
    autoScrollPinned = true;
    renderChatList();
    try {
      if (!await ensureModelLoaded(modelId, signal) || signal.aborted) return;
      state.phase = 'prefill';
      if (!regenerate) {
        const images = draft.filter((a) => a.type === 'image').map((a) => a.dataUrl);
        const docs = draft.filter((a) => a.type === 'doc');

        let fullPrompt = rawInput;
        if (docs.length) {
          const docBlocks = docs
            .map((d) => `\n\n--- 附件：${d.name} ---\n\`\`\`\n${d.content}\n\`\`\``)
            .join('');
          fullPrompt = (rawInput || '请分析并处理以下文档内容：') + docBlocks;
        }

        if (!chat.messages.length && !chat.renamed) {
          const titleSrc = rawInput || (docs[0]?.name ? docs[0].name : '图片识别');
          chat.title = titleSrc.slice(0, 26);
        }

        chat.messages.push({
          role: 'user',
          displayText: rawInput || (images.length ? '请识别这张图片' : '请处理以上文档'),
          content: rawInput,
          fullPromptText: fullPrompt,
          images: images.length ? images : undefined,
          files: docs.length ? docs : undefined,
        });

        if (el.promptInput.value === input) el.promptInput.value = '';
        state.attachments = state.attachments.filter(a => !draft.includes(a));
        autoResizeInput();
        renderAttachments();
        saveState();
      }

      const assistantMsg = {
        role: 'assistant',
        model: modelId,
        effort: canThink ? effortKey : 'off',
        content: '',
        reasoning: '',
        streaming: true,
        progress: { processed: 0, total: 0, elapsedSec: 0 },
        metrics: '',
      };
      const assistantIdx = chat.messages.length - Number(regenerate);
      function accept() {
        if (chat.messages[assistantIdx] === assistantMsg) return;
        chat.messages[assistantIdx] = assistantMsg;
        if (state.activeChatId === targetChatId) renderMessages(autoScrollPinned);
      }
      if (!regenerate) accept();
      document.querySelector('.tele-label').textContent = 'TPS';
      el.telemetryText.textContent = 'READ...';

      const tStart = performance.now();
      let tFirstToken = 0;
      let tokenChunks = 0;
      let finalTimings = null;
      let finalUsage = null;
      let reasoningStartTs = null;
      function timeReasoning(done = false) {
        if (reasoningStartTs == null) return;
        assistantMsg.reasoningSec = Math.round((performance.now() - reasoningStartTs) / 100) / 10;
        if (done) reasoningStartTs = null;
      }
      const prefillTicker = setInterval(() => {
        if (reasoningStartTs != null && !signal.aborted) {
          timeReasoning();
          if (chat.messages[assistantIdx] === assistantMsg) updateStreamingTurn(targetChatId, assistantMsg, assistantIdx);
        }
        if (!signal.aborted && !regenerate && !tFirstToken) {
          assistantMsg.progress = {
            ...(assistantMsg.progress || { processed: 0, total: 0 }),
            elapsedSec: Math.floor((performance.now() - tStart) / 1000),
          };
          if (chat.messages[assistantIdx] === assistantMsg) updateStreamingTurn(targetChatId, assistantMsg, assistantIdx);
        }
      }, 1000);

      try {
        const apiMessages = buildApiMessages({ messages: chat.messages.slice(0, assistantIdx) }, vision, settings);
        const body = {
          model: modelId,
          messages: apiMessages,
          stream: true,
          return_progress: true,
          stream_options: { include_usage: true },
          ...params,
          max_tokens: Math.max(Number(settings.maxTokens), effortKey === 'high' ? 8192 : effortKey === 'medium' ? 6144 : 0),
        };

        if (canThink) {
          body.reasoning_effort = effortCfg.effort;
          body.reasoning_budget_tokens = effortCfg.budget;
          if (effortCfg.budget > 0) {
            body.reasoning_budget_message = '思考预算已达上限，请立即结束思考并直接给出清晰完整的最终答案。';
          }
          body.chat_template_kwargs = {
            enable_thinking: effortCfg.enableThinking,
          };
        }

        const res = await fetch('/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal,
        });

        if (!res.ok) {
          const rawErr = await res.text();
          try {
            const parsedErr = JSON.parse(rawErr);
            const eObj = parsedErr.error || parsedErr;
            if (eObj.type === 'exceed_context_size_error') {
              throw new Error(`输入内容超出当前上下文上限（本次约 ${eObj.n_prompt_tokens} tokens，当前上限 ${eObj.n_ctx} tokens）。请缩短文本、新建对话或分段发送。`);
            }
            if (eObj.message) throw new Error(eObj.message);
          } catch (inner) {
            if (inner.message && inner.message.startsWith('输入内容超出')) throw inner;
          }
          throw new Error(rawErr || `HTTP ${res.status}`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let lastRender = 0;

        stream: while (true) {
          const { done, value } = await reader.read();
          signal.throwIfAborted();
          buffer += done ? decoder.decode() : decoder.decode(value, {stream:true});
          const lines = buffer.split('\n');
          buffer = done ? '' : lines.pop();

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (!payload) continue;
            if (payload === '[DONE]') {
              reader.cancel().catch(() => {});
              break stream;
            }
            {
              let chunk;
              try {
                chunk = JSON.parse(payload);
              } catch (parseErr) {
                console.warn('SSE JSON parse skipped:', parseErr);
                continue;
              }
              if (chunk.error) throw Error(chunk.error.message || String(chunk.error));
              if (chunk.choices?.[0]?.finish_reason === 'length')
                assistantMsg.notice = '已达单次输出上限，可回复“继续”或在设置中调大 MAX TOKENS';
              if (chunk.timings) finalTimings = chunk.timings;
              if (chunk.usage) finalUsage = chunk.usage;
              if (chunk.prompt_progress && !tFirstToken) {
                const pp = chunk.prompt_progress;
                const elapsedSec = Math.floor((performance.now() - tStart) / 1000);
                assistantMsg.progress = {
                  processed: Number(pp.processed || 0),
                  total: Number(pp.total || 0),
                  elapsedSec,
                };
                if (pp.total > 0) {
                  const pct = Math.min(100, Math.round((pp.processed / pp.total) * 100));
                  el.telemetryText.textContent = `READ ${pct}%`;
                }
                if (chat.messages[assistantIdx] === assistantMsg) updateStreamingTurn(targetChatId, assistantMsg, assistantIdx);
              }
              const delta = chunk.choices?.[0]?.delta;
              if (delta?.content || delta?.reasoning_content) {
                accept();
                state.phase = 'streaming';
                if (delta.reasoning_content) {
                  if (!tFirstToken) tFirstToken = performance.now();
                  reasoningStartTs ??= performance.now();
                  timeReasoning();
                  assistantMsg.reasoning += delta.reasoning_content;
                  tokenChunks++;
                }
                if (delta.content) {
                  if (!tFirstToken) tFirstToken = performance.now();
                  assistantMsg.content += delta.content;
                  const tagged = assistantMsg.content.startsWith('<think>');
                  if (tagged && assistantMsg.reasoningSec == null) reasoningStartTs = tFirstToken;
                  timeReasoning(!tagged || assistantMsg.content.includes('</think>'));
                  tokenChunks++;
                }
              }
            }
          }
          if (done) break;

          const now = performance.now();
          if (now - lastRender > 45) {
            lastRender = now;
            if (tFirstToken) {
              const genSec = Math.max(0.05, (now - tFirstToken) / 1000);
              el.telemetryText.textContent = `${(tokenChunks / genSec).toFixed(1)}`;
            }
            if (chat.messages[assistantIdx] === assistantMsg) updateStreamingTurn(targetChatId, assistantMsg, assistantIdx);
          }
        }
        if (id !== state.activeRequestId) return;
        if (!tFirstToken && !assistantMsg.notice) throw Error('未收到模型输出');
        accept();
      } catch (err) {
        if (id !== state.activeRequestId) return;
        assistantMsg.notice = signal.aborted ? '(已中断生成)' : '请求失败：' + err.message;
        assistantMsg.isError = !tFirstToken;
        if (previous && !tFirstToken) showToast(assistantMsg.notice, 4200);
      } finally {
        timeReasoning(true);
        clearInterval(prefillTicker);
        if (id !== state.activeRequestId) return;
        contextCosts.delete(assistantMsg);
        assistantMsg.streaming = false;
        assistantMsg.progress = null;
        const totalSec = Math.max(0.05, (performance.now() - (tFirstToken || tStart)) / 1000);
        let genTps = finalTimings?.predicted_per_second;
        let promptTps = finalTimings?.prompt_per_second;
        const compTokens = finalUsage?.completion_tokens || finalTimings?.predicted_n || tokenChunks;
        if (!genTps && compTokens > 0) genTps = compTokens / totalSec;

        if (genTps) {
          const parts = [`${Number(genTps).toFixed(1)} T/S`];
          if (promptTps) parts.push(`PROMPT ${Number(promptTps).toFixed(0)} T/S`);
          if (compTokens) parts.push(`${compTokens} TOK`);
          assistantMsg.metrics = parts.join(' // ');
          el.telemetryText.textContent = `${Number(genTps).toFixed(1)}`;
        } else {
          el.telemetryText.textContent = 'READY';
        }

        saveState();
        renderChatList();
        if (state.activeChatId === targetChatId) {
          if (chat.messages[assistantIdx] === assistantMsg) updateStreamingTurn(targetChatId, assistantMsg, assistantIdx);
        }
        fetchModels();
      }
    } finally { release(id); }
  }

  function autoResizeInput() {
    updateContext();
    el.promptInput.style.height = 'auto';
    el.promptInput.style.height = Math.min(190, el.promptInput.scrollHeight) + 'px';
  }

  function exportCurrentChat() {
    const chat = getActiveChat();
    if (!chat.messages.length) {
      showToast('EXPORT // 当前会话为空');
      return;
    }
    const md = chat.messages
      .map((m) => {
        if (m.role === 'user') return `## USER\n\n${m.displayText ?? m.content}\n`;
        if (m.kind === 'image') {
          const meta = m.imageMeta || {};
          return m.imageDataUrl ? `[Generated Image: ${m.model} · ${meta.width}×${meta.height} · SEED ${meta.seed}]` : '[Image generation interrupted]';
        }
        const { content } = splitThinkTags(m.content, '');
        return `## ${m.model || 'AI'}\n\n${content}\n`;
      })
      .join('\n---\n\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(chat.title || 'chat').replace(/[\\/:*?"<>|]/g, '_')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function copyToClipboard(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch {
      const area = document.createElement('textarea');
      area.style.cssText = 'position:fixed;left:-9999px;top:0';
      area.value = text;
      const focus = document.activeElement;
      try {
        document.body.append(area);
        area.select();
        if (document.execCommand('copy')) return true;
      } catch {} finally { area.remove(); focus?.focus(); }
      showToast('COPY // 复制失败，请手动选择文字');
      return false;
    }
  }

  function bindEvents() {
    $('printChatBtn').addEventListener('click', () => window.print());
    $('chatSearchInput').addEventListener('input', renderChatList);
    el.apiEndpointBox.textContent = `${location.origin}/v1`;

    el.toggleSidebarBtn.addEventListener('click', () => el.sidebar.classList.toggle('collapsed'));
    el.closeSidebarBtn.addEventListener('click', () => el.sidebar.classList.add('collapsed'));
    el.newChatBtn.addEventListener('click', () => createNewChat(true));
    el.exportChatBtn.addEventListener('click', exportCurrentChat);

    el.themeToggleBtn.addEventListener('click', () => {
      applyTheme(state.settings.theme === 'paper' ? 'ink' : 'paper');
      saveState();
    });

    // Model menu
    el.modelTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      if (busy()) return;
      const willOpen = el.modelMenu.classList.contains('hidden');
      el.modelMenu.classList.toggle('hidden', !willOpen);
      el.modelTrigger.classList.toggle('open', willOpen);
      if (willOpen) refreshModels();
    });
    document.addEventListener('click', (e) => {
      if (!el.modelSwitcher.contains(e.target)) closeModelMenu();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeModelMenu();
        el.settingsModal.classList.add('hidden');
        el.lightboxModal.classList.add('hidden');
      }
    });
    el.refreshModelsBtn.addEventListener('click', () => refreshModels().then(() => showToast('INDEX // 已刷新模型列表')));
    el.unloadAllBtn.addEventListener('click', unloadAllModels);

    // Thinking intensity stepper
    el.effortSegmented.addEventListener('click', (e) => {
      const btn = e.target.closest('.effort-seg');
      if (!btn) return;
      const key = btn.dataset.effort;
      if (!EFFORT_CONFIG[key]) return;
      state.settings.thinkingEffort = key;
      renderEffortControl();
      saveState();
      showToast(key === 'off' ? 'THINK // 关闭（快速直出）' : `THINK // 强度：${EFFORT_CONFIG[key].label}`);
    });

    // Welcome poster index cards
    el.welcomeHero.addEventListener('click', (e) => {
      const card = e.target.closest('.index-card');
      if (!card || busy()) return;
      el.promptInput.value = card.dataset.starterPrompt || '';
      autoResizeInput();
      el.promptInput.focus();
      const rec = card.dataset.starterModel;
      if (rec && (isImageModelId(rec) || state.models.some(m => m.id === rec)) && state.activeModelId !== rec) {
        selectModel(rec, true);
      }
    });

    el.promptInput.addEventListener('input', autoResizeInput);
    el.promptInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        sendMessage(false);
      }
    });

    document.addEventListener('paste', (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const imageFiles = [];
      for (const item of items) {
        if (item.type && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) imageFiles.push(f);
        }
      }
      if (imageFiles.length) {
        e.preventDefault();
        handleFiles(imageFiles);
      }
    });

    let dragCounter = 0;
    document.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragCounter++;
      el.dropOverlay.classList.remove('hidden');
    });
    document.addEventListener('dragover', (e) => e.preventDefault());
    document.addEventListener('dragleave', (e) => {
      e.preventDefault();
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) el.dropOverlay.classList.add('hidden');
    });
    document.addEventListener('drop', (e) => {
      e.preventDefault();
      dragCounter = 0;
      el.dropOverlay.classList.add('hidden');
      if (e.dataTransfer?.files?.length) handleFiles(e.dataTransfer.files);
    });

    el.uploadImageBtn.addEventListener('click', () => el.imageFileInput.click());
    el.uploadDocBtn.addEventListener('click', () => el.docFileInput.click());
    el.imageFileInput.addEventListener('change', (e) => {
      handleFiles(e.target.files);
      e.target.value = '';
    });
    el.docFileInput.addEventListener('change', (e) => {
      handleFiles(e.target.files);
      e.target.value = '';
    });

    el.sendBtn.addEventListener('click', () => sendMessage(false));
    el.stopBtn.addEventListener('click', stop);

    // Smart auto-scroll: allow user to scroll up freely during streaming without being yanked back down
    el.chatScroll.addEventListener(
      'wheel',
      (e) => {
        if (e.deltaY < 0) {
          autoScrollPinned = false;
          updateScrollBottomBtn();
        }
      },
      { passive: true }
    );
    el.chatScroll.addEventListener(
      'touchstart',
      (e) => {
        lastTouchY = e.touches?.[0]?.clientY ?? null;
      },
      { passive: true }
    );
    el.chatScroll.addEventListener(
      'touchmove',
      (e) => {
        const y = e.touches?.[0]?.clientY;
        if (lastTouchY != null && y != null && y > lastTouchY + 4) {
          autoScrollPinned = false;
          updateScrollBottomBtn();
        }
        lastTouchY = y ?? lastTouchY;
      },
      { passive: true }
    );
    el.chatScroll.addEventListener(
      'scroll',
      () => {
        if (programmaticScroll) return;
        autoScrollPinned = isNearBottom(36);
        updateScrollBottomBtn();
      },
      { passive: true }
    );
    if (el.scrollBottomBtn) {
      el.scrollBottomBtn.addEventListener('click', () => {
        autoScrollPinned = true;
        scrollToBottomNow(true);
      });
    }

    el.messages.addEventListener('click', (e) => {
      const thinkSummary = e.target.closest('.think-box summary');
      if (thinkSummary) {
        const details = thinkSummary.closest('.think-box');
        if (details) details.dataset.userToggled = '1';
        return;
      }
      const toggle = e.target.closest('.mermaid-toggle-btn');
      if (toggle) return toggleDiagram(toggle);
      const copyCode = e.target.closest('.copy-code-btn');
      if (copyCode) {
        const codeEl = copyCode.closest('.code-block')?.querySelector('code');
        const raw = decodeURIComponent(codeEl?.dataset.raw || '');
        copyToClipboard(raw).then(ok => {
          if (!ok) return;
          copyCode.textContent = 'COPIED';
          setTimeout(() => (copyCode.textContent = 'COPY'), 1400);
        });
        return;
      }
      const imageAction = e.target.closest('.download-image, .edit-ref');
      if (imageAction) {
        const m = getActiveChat().messages[imageAction.closest('.turn-block').dataset.index];
        const name = `PlugMind-${m.model}-${m.imageMeta?.seed || Date.now()}.png`;
        if (imageAction.matches('.download-image')) {
          const link = document.createElement('a');
          link.download = name;
          link.href = m.imageDataUrl;
          link.click();
        } else if (editor() && !busy()) {
          selectModel(editor().id);
          state.attachments.push({type:'image',name,dataUrl:m.imageDataUrl});
          renderAttachments();
          el.promptInput.focus();
          showToast('EDIT // 已添加参考图');
        }
        return;
      }
      const copyMsg = e.target.closest('.copy-msg-btn');
      if (copyMsg) {
        const idx = Number(copyMsg.closest('.turn-block')?.dataset.index);
        const m = getActiveChat().messages[idx];
        if (m) {
          const { content } = splitThinkTags(m.content, '');
          copyToClipboard(content).then(ok => ok && showToast('COPIED // 已复制正文'));
        }
        return;
      }
      if (e.target.closest('.edit-btn')) {
        if (busy()) return;
        if ((el.promptInput.value || state.attachments.length) && !confirm('替换当前草稿？')) return;
        const chat = getActiveChat();
        const idx = Number(e.target.closest('.turn-block').dataset.index);
        const m = chat.messages[idx];
        const docs = (m.files || []).map(f => ({type:'doc', name:f.name, content:f.content}));
        if (docs.some(d => d.content == null)) {
          docs.length = 0;
          docs.push({type:'doc', name:'历史附件.txt', content:(m.fullPromptText || '').slice(m.content.length)});
        }
        const branch = createNewChat(false);
        branch.title = '分支 / ' + chat.title;
        branch.messages = chat.messages.slice(0,idx);
        el.promptInput.value = m.content;
        state.attachments = docs.concat((m.images || []).map(dataUrl => ({type:'image',name:'IMAGE',dataUrl})));
        autoResizeInput();
        renderAttachments();
        renderChatList();
        renderMessages();
        saveState();
        el.promptInput.focus();
        return;
      }
      const regen = e.target.closest('.regen-btn');
      if (regen) {
        sendMessage(true);
        return;
      }
      const img = e.target.closest('.msg-images img, .generated-img');
      if (img) {
        el.lightboxImg.src = img.src;
        el.lightboxModal.classList.remove('hidden');
      }
    });

    el.lightboxModal.addEventListener('click', () => el.lightboxModal.classList.add('hidden'));

    $('exportAll').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify({ chats:state.chats })], {type:'application/json'}));
      a.download = 'PlugMind-' + Date.now() + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    $('importAll').onclick = () => $('historyFile').click();
    $('historyFile').onchange = async ({target}) => {
      const [file] = target.files;
      target.value = '';
      if (!file) return;
      try { applyHistory(JSON.parse(await file.text())); }
      catch { showToast('JSON // 无效的对话记录'); }
    };

    // Settings
    el.openSettingsBtn.addEventListener('click', () => {
      $('autoSampling').checked = state.settings.autoSampling;
      el.systemPromptInput.value = state.settings.systemPrompt;
      el.tempInput.value = state.settings.temperature;
      el.tempValue.textContent = state.settings.temperature;
      el.maxTokensInput.value = state.settings.maxTokens;
      el.maxTokensValue.textContent = state.settings.maxTokens;
      el.settingsModal.classList.remove('hidden');
    });
    el.closeSettingsBtn.addEventListener('click', () => el.settingsModal.classList.add('hidden'));
    el.settingsModal.addEventListener('click', (e) => {
      if (e.target === el.settingsModal) el.settingsModal.classList.add('hidden');
    });
    el.tempInput.addEventListener('input', () => { $('autoSampling').checked = false; el.tempValue.textContent = el.tempInput.value; });
    el.maxTokensInput.addEventListener('input', () => (el.maxTokensValue.textContent = el.maxTokensInput.value));
    el.copyApiBtn.addEventListener('click', () => {
      copyToClipboard(el.apiEndpointBox.textContent).then(ok => ok && showToast('COPIED // API 地址已复制'));
    });
    el.resetSettingsBtn.addEventListener('click', () => {
      $('autoSampling').checked = true;
      el.systemPromptInput.value = DEFAULT_SYSTEM_PROMPT;
      el.tempInput.value = 0.6;
      el.tempValue.textContent = '0.6';
      el.maxTokensInput.value = 4096;
      el.maxTokensValue.textContent = '4096';
    });
    el.saveSettingsBtn.addEventListener('click', () => {
      state.settings.autoSampling = $('autoSampling').checked;
      state.settings.systemPrompt = el.systemPromptInput.value;
      state.settings.temperature = Number(el.tempInput.value);
      state.settings.maxTokens = Number(el.maxTokensInput.value);
      saveState();
      el.settingsModal.classList.add('hidden');
      showToast('CFG // 参数已保存');
    });

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        createNewChat(true);
      }
    });
  }

  async function init() {
    await loadState();
    saveState();
    collapseMobile();
    matchMedia('(max-width:860px)').addEventListener('change', collapseMobile);
    bindEvents();
    renderChatList();
    renderMessages();
    await refreshModels();
    setInterval(() => {
      if (state.phase === 'idle') refreshModels();
    }, 8000);
  }
  init();
})();
