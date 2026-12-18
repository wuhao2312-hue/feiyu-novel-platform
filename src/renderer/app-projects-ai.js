/* ========================================================================
 * 项目生命周期
 * ===================================================================== */
async function refreshProjects() {
  state.projects = await api.listProjects();
}

async function loadProjectById(id, options = {}) {
  const project = await api.loadProject(id);
  state.project = project;
  state.creating = false;
  state.selectedChapterId = project.chapters.length ? project.chapters[project.chapters.length - 1].id : null;
  state.view = project.outline.confirmed ? 'chapters' : 'outline';
  state.subnavCollapsed = false;
  try {
    state.chapterListCollapsed = localStorage.getItem(`feiyu.chapterListCollapsed.${project.id}`) === '1';
    const savedWidth = Number(localStorage.getItem('feiyu.chapterSideWidth'));
    state.chapterSideWidth = Number.isFinite(savedWidth) && savedWidth >= 240 ? Math.min(520, savedWidth) : 304;
  } catch {
    state.chapterListCollapsed = false;
    state.chapterSideWidth = 304;
  }
  state.chapterSearch = '';
  state.chapterFilter = 'all';
  state.stream = null;
  state.busy = null;
  state.save.dirty = false;
  state.save.saving = false;
  state.save.rev = 0;
  state.save.lastSavedAt = null;
  state.save.lastError = '';
  state.backups = [];
  state.script = { busy: false, progress: null, cancelRequested: false, currentStreamId: null };
  try { localStorage.setItem('mojian.lastProject', project.id); } catch {}
  refreshBackups(project.id).catch(() => {});
  if (!options.initial) render();
  return project;
}

async function openProjectById(id) {
  if (isAnyBusy()) {
    toast('正在生成内容，请先停止生成或等待完成后再切换作品。', 'warn');
    return;
  }
  if (state.project && state.project.id === id && !state.creating) {
    state.subnavCollapsed = !state.subnavCollapsed;
    renderSidebar();
    return;
  }
  await flushSave().catch(() => {});
  await loadProjectById(id);
  const main = document.getElementById('main');
  if (main) main.scrollTop = 0;
  render();
}

async function handleCreateSubmit(form) {
  const title = form.querySelector('#cf-title').value.trim();
  const logline = form.querySelector('#cf-logline').value.trim();
  if (!title) {
    toast('请填写书名。', 'warn');
    form.querySelector('#cf-title').focus();
    return;
  }
  if (!logline) {
    toast('请填写一句话立意，AI 才能草拟大纲。', 'warn');
    form.querySelector('#cf-logline').focus();
    return;
  }
  const payload = {
    title,
    idea: {
      genre: form.querySelector('#cf-genre').value.trim(),
      logline,
      protagonist: form.querySelector('#cf-protagonist').value.trim(),
      world: form.querySelector('#cf-world').value.trim(),
      style: form.querySelector('#cf-style').value.trim(),
      extra: form.querySelector('#cf-extra').value.trim(),
    },
  };
  const submitBtn = form.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.disabled = true;
  try {
    await flushSave().catch(() => {});
    const project = await api.createProject(payload);
    await refreshProjects();
    state.project = project;
    state.creating = false;
    state.view = 'outline';
    state.selectedChapterId = null;
    state.stream = null;
    state.busy = null;
    state.save.dirty = false;
    state.save.saving = false;
    state.save.rev = 0;
    state.save.lastSavedAt = null;
    try { localStorage.setItem('mojian.lastProject', project.id); } catch {}
    const main = document.getElementById('main');
    if (main) main.scrollTop = 0;
    render();
    toast('作品已创建。下一步：让 AI 草拟大纲。', 'ok');
  } catch (error) {
    toast(cleanError(error), 'error');
    if (submitBtn) submitBtn.disabled = false;
  }
}

async function deleteProject() {
  if (isAnyBusy()) {
    toast('正在生成内容，请先停止生成或等待完成后再删除作品。', 'warn');
    return;
  }
  const project = state.project;
  if (!project) return;
  const ok = await confirmDialog({
    title: '删除作品？',
    message: `将把《${projectTitleOf(project)}》整个文件夹移到系统回收站，包括大纲、正文与已批准的章节。\n\n你确认要删除吗？`,
    confirmText: '移到回收站',
    danger: true,
  });
  if (!ok) return;
  try {
    await flushSave().catch(() => {});
    await api.deleteProject(project.id);
    state.project = null;
    state.selectedChapterId = null;
    state.stream = null;
    state.busy = null;
    state.creating = false;
    try { localStorage.removeItem('mojian.lastProject'); } catch {}
    await refreshProjects();
    if (state.projects.length) await loadProjectById(state.projects[0].id);
    else state.creating = true;
    render();
    toast('作品已移到系统回收站。', 'ok');
  } catch (error) {
    toast(cleanError(error), 'error');
  }
}

/* ========================================================================
 * 视图切换
 * ===================================================================== */
function switchView(view) {
  if (isAnyBusy()) {
    toast('正在生成内容，请先停止生成或等待完成后再切换页面。', 'warn');
    return;
  }
  if (!state.project) return;
  if (!['outline', 'chapters', 'memory', 'script', 'export'].includes(view)) return;
  state.view = view;
  if (view === 'export') refreshBackups().catch(() => {});
  render();
  const main = document.getElementById('main');
  if (main) main.scrollTop = 0;
}

function selectChapter(id) {
  if (isAnyBusy()) {
    toast('正在生成内容，请先停止生成或等待完成后再切换章节。', 'warn');
    return;
  }
  state.selectedChapterId = id;
  render();
  const main = document.getElementById('main');
  if (main) main.scrollTop = 0;
}

/* ========================================================================
 * AI 调用
 * ===================================================================== */
function ensureApiConfig(task = '') {
  const info = taskProviderInfo(task || 'writing');
  if (info.ready) return true;
  const providerName = info.providerName || 'AI 平台';
  let reason = 'API Key';
  if (!info.hasApiKey) reason = 'API Key';
  else if (!info.model) reason = '模型名称';
  else if (!info.baseUrl) reason = 'Base URL';
  toast(`还没有配置「${providerName}」的${reason}，请在「AI 平台设置」中填写该平台的配置。`, 'warn');
  openSettings();
  return false;
}

function newStreamId() {
  return newId();
}

function recordAIUsage(task, result, messages) {
  const usage = result && result.usage && typeof result.usage === 'object' ? result.usage : {};
  const promptText = (Array.isArray(messages) ? messages : []).map((m) => m && m.content).join('\n');
  const promptTokens = Number(usage.prompt_tokens) || Core.estimateTokens(promptText);
  const completionTokens = Number(usage.completion_tokens) || Core.estimateTokens(result && result.text ? result.text : '');
  const totalTokens = Number(usage.total_tokens) || promptTokens + completionTokens;
  const provider = taskProviderInfo(task || (result && result.task) || 'writing');
  const priceIn = Number(result && result.priceIn) || provider.priceIn || 0;
  const priceOut = Number(result && result.priceOut) || provider.priceOut || 0;
  const cost = (promptTokens / 1e6) * priceIn + (completionTokens / 1e6) * priceOut;
  const bucket = state.aiUsage;
  const taskKey = task || (result && result.task) || 'writing';
  const at = nowIso();
  const estimatedFlag = !(usage.prompt_tokens || usage.completion_tokens || usage.total_tokens);
  const providerId = (result && result.providerId) || provider.providerId;
  const providerName = (result && result.providerName) || provider.providerName;
  const model = (result && result.model) || provider.model;
  bucket.calls += 1;
  bucket.promptTokens += promptTokens;
  bucket.completionTokens += completionTokens;
  bucket.totalTokens += totalTokens;
  bucket.cost += cost;
  if (!bucket.byTask[taskKey]) bucket.byTask[taskKey] = { calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, cost: 0 };
  const t = bucket.byTask[taskKey];
  t.calls += 1;
  t.promptTokens += promptTokens;
  t.completionTokens += completionTokens;
  t.totalTokens += totalTokens;
  t.cost += cost;
  const entry = {
    at,
    task: taskKey,
    providerId,
    providerName,
    model,
    promptTokens: Math.round(promptTokens),
    completionTokens: Math.round(completionTokens),
    totalTokens: Math.round(totalTokens),
    cost,
    estimated: estimatedFlag,
    projectId: (state.project && state.project.id) || '',
    projectTitle: (state.project && state.project.title) || '',
  };
  bucket.recent.unshift({ ...entry, provider: providerName });
  bucket.recent = bucket.recent.slice(0, 20);
  try {
    if (typeof api.usageRecord === 'function') {
      state.usageWriteChain = (state.usageWriteChain || Promise.resolve())
        .then(() => api.usageRecord(entry))
        .catch(() => {});
    }
  } catch {
    // 统计持久化失败不影响正常使用
  }
}

const TASK_LABELS = {
  planning: '大纲 / 细纲规划',
  writing: '正文写作 / 改稿',
  analysis: '审稿 / 记忆 / 摘要',
  script: '短剧剧本',
  style: '文风学习',
  chat: 'AI 共创对话',
};

/**
 * 带可选流式回调的 AI 请求。
 */
function aiCancelledError() {
  const error = new Error('已停止 AI 请求');
  error.name = 'AICancelled';
  error.code = 'AI_CANCELLED';
  return error;
}

async function requestAI({ messages, temperature, onDelta, streamId, task = 'writing', allowAborted = false }) {
  const id = streamId || newStreamId();
  if (!(state.activeAIStreams instanceof Set)) state.activeAIStreams = new Set();
  state.activeAIStreams.add(id);
  // 让阻塞遮罩上的停止按钮立即可用（有些任务的调用方没设置 busyCancel）
  if (state.busy && !state.busyCancel) render();
  let off = () => {};
  if (typeof onDelta === 'function') {
    off = api.onAiDelta((data) => {
      if (data && data.streamId === id) {
        try {
          onDelta(String(data.delta || ''));
        } catch (error) {
          console.error('流式渲染失败：', error);
        }
      }
    });
  }
  try {
    const result = await api.aiChat({ streamId: id, messages, temperature, task });
    recordAIUsage(task, result || {}, messages);
    if (result && result.aborted && !allowAborted) throw aiCancelledError();
    return result;
  } finally {
    state.activeAIStreams.delete(id);
    off();
  }
}

function stopAI() {
  if (!state.stream || !state.stream.streamId) return;
  try {
    api.aiAbort(state.stream.streamId);
    toast('正在停止生成…', '');
  } catch (error) {
    toast(cleanError(error), 'error');
  }
}

/**
 * 组装章节写作提示词，并按当前 provider 的上下文窗口做自动预算。
 * 返回的 messages 与实际发送给 AI 的 messages 完全一致，写前简报也使用它。
 */
function buildChapterRequest(project, chapter, kind, extra = {}) {
  const task = kind === 'chapter-outline' ? 'planning' : 'writing';
  const provider = taskProviderInfo(task);
  const contextWindow = Number(provider.contextWindow) || 32768;
  const builder = kind === 'chapter-outline'
    ? Core.buildChapterOutlineMessages
    : kind === 'continue'
      ? Core.buildContinueMessages
      : Core.buildDraftMessages;
  const styleFull = stylePromptText(project, chapter);
  const memoryFull = Core.memoryForWriting(project, chapter.number);
  const recapFull = String(project.recap || '').trim();
  const retrievalResult = Core.retrieveRelevantPassages(project, chapter.number, {
    direction: extra.direction || '',
    maxChars: Math.max(1000, Math.min(6000, Math.floor(contextWindow * 0.12))),
  });
  const baseMessages = builder(project, chapter.number, { ...extra, style: '', retrieval: '', memory: '', recap: '' });
  const baseTokens = Core.estimateTokens(baseMessages.map((m) => m.content).join('\n'));
  const configuredMax = Number(state.config && state.config.maxTokens) || 0;
  const reserveTokens = configuredMax > 0 ? Math.min(configuredMax, Math.max(512, contextWindow - 512)) : Math.min(8192, Math.max(2048, Math.floor(contextWindow * 0.2)));
  let available = contextWindow - baseTokens - reserveTokens;
  let memory = memoryFull;
  let style = styleFull;
  let retrieval = retrievalResult.text;
  let recap = recapFull;
  let trimmed = false;
  let warning = '';
  if (available < 0) {
    warning = `核心内容预计约 ${baseTokens} tokens，加上输出预留后超过上下文窗口 ${contextWindow}。请缩短大纲/细纲、减少旧稿，或更换上下文更大的模型。`;
    available = 0;
  }
  const fit = (text) => {
    if (!text) return '';
    const used = Core.estimateTokens(text);
    if (used <= available) {
      available -= used;
      return text;
    }
    trimmed = true;
    if (available < 24) return '';
    const out = Core.trimToTokens(text, available);
    available -= Core.estimateTokens(out);
    return out;
  };
  memory = fit(memoryFull);
  style = fit(styleFull);
  retrieval = fit(retrievalResult.text);
  recap = fit(recapFull);
  if (trimmed && !warning) warning = '本次提示词已达到上下文预算，AI 自动精简了部分记忆库/写作语气/前文检索/前情提要；可在「写前简报」查看明细。';
  const messages = builder(project, chapter.number, { ...extra, memory, style, retrieval, recap });
  const totalTokens = Core.estimateTokens(messages.map((m) => m.content).join('\n'));
  return {
    messages,
    task,
    contextWindow,
    totalTokens,
    baseTokens,
    reserveTokens,
    trimmed,
    warning,
    retrievalResult,
    sections: {
      memory: Core.estimateTokens(memory),
      style: Core.estimateTokens(style),
      retrieval: Core.estimateTokens(retrieval),
      recap: Core.estimateTokens(recap),
    },
    rawSections: {
      memory: Core.estimateTokens(memoryFull),
      style: Core.estimateTokens(styleFull),
      retrieval: Core.estimateTokens(retrievalResult.text),
      recap: Core.estimateTokens(recapFull),
    },
  };
}

function contextUsageHtml(request) {
  const rows = [
    ['固定内容（大纲/细纲/上一章等）', request.baseTokens],
    ['记忆库 / 人物 / 伏笔', request.sections.memory],
    ['写作语气', request.sections.style],
    ['相关前文检索', request.sections.retrieval],
    ['前情提要', request.sections.recap],
    ['输出预留', request.reserveTokens],
  ];
  const total = rows.reduce((sum, [, n]) => sum + Number(n || 0), 0);
  return `<div class="context-usage">
    <div class="context-usage-head"><b>上下文预算</b><span class="${total > request.contextWindow ? 'pill locked' : 'pill confirmed'}">预计 ${total} / 窗口 ${request.contextWindow} tokens</span></div>
    ${rows.map(([label, n]) => `<div class="context-usage-row"><span>${esc(label)}</span><b>${Number(n || 0)}</b></div>`).join('')}
    ${request.warning ? `<div class="banner warn"><span>${esc(request.warning)}</span></div>` : ''}
  </div>`;
}

async function runOutline(mode) {
  if (isAnyBusy()) return;
  if (!ensureApiConfig('planning')) return;
  const project = state.project;
  if (!project) return;
  if (project.outline.confirmed) {
    toast('大纲已确认并锁定，请先点「解除确认并修改」。', 'warn');
    return;
  }
  if (!projectTitleOf(project).trim() || !project.idea || !String(project.idea.logline || '').trim()) {
    toast('请先填写书名与一句话立意。', 'warn');
    return;
  }
  let feedback = '';
  if (mode === 'revise') {
    feedback = (document.getElementById('outline-feedback')?.value || '').trim();
    if (!feedback) {
      toast('请先填写修改意见，或点击「AI 重新生成」。', 'warn');
      return;
    }
  }
  if (mode === 'generate' && String(project.outline.text || '').trim()) {
    const ok = await confirmDialog({
      title: '让 AI 重新生成大纲？',
      message: '当前大纲草稿会被 AI 的新大纲覆盖（已批准的章节不受影响）。\n\n如果只想局部调整，建议使用「AI 按意见修改」。',
      confirmText: '重新生成',
    });
    if (!ok) return;
  }

  const previousText = project.outline.text || '';
  const style = stylePromptText(project);
  const messages = mode === 'revise'
    ? Core.buildOutlineReviseMessages(project, feedback, { style })
    : Core.buildOutlineMessages(project, { style });
  const streamId = newStreamId();
  const stream = { kind: 'outline', streamId, text: '', baseText: '' };
  state.stream = stream;
  render();

  let result = null;
  try {
    result = await requestAI({
      messages,
      temperature: 0.7,
      streamId,
      task: 'planning',
      allowAborted: true,
      onDelta: (delta) => {
        if (state.stream !== stream) return;
        stream.text += delta;
        const ta = document.getElementById('outline-editor');
        if (ta) {
          ta.value = stream.text;
          ta.scrollTop = ta.scrollHeight;
        }
        const countEl = document.getElementById('outline-count');
        if (countEl) countEl.textContent = `${Core.countWords(stream.text)} 字 · 草稿`;
      },
    });
    const text = String((result && result.text) || stream.text || '').trim();
    if (!text) throw new Error('AI 没有返回大纲内容，请稍后重试。');
    if (previousText.trim()) {
      project.outline.history = [
        ...(Array.isArray(project.outline.history) ? project.outline.history : []),
        { id: newId(), label: mode === 'revise' ? 'AI 修改前' : 'AI 重新生成前', text: previousText, createdAt: nowIso() },
      ].slice(-12);
    }
    project.outline.text = text;
    project.outline.updatedAt = nowIso();
    project.outline.confirmed = false;
    project.outline.confirmedAt = null;
    await enqueueSave({ mirror: true }).catch(() => {});
    if (result && result.aborted) toast('已停止生成，保留已生成的大纲内容。', 'warn');
    else if (mode === 'revise') toast('大纲已按修改意见更新，请审阅后确认。', 'ok');
    else toast('大纲草稿已生成，请审阅后确认大纲可用。', 'ok');
  } catch (error) {
    project.outline.text = previousText;
    toast(cleanError(error), 'error');
  } finally {
    state.stream = null;
    if (state.project === project) render();
  }
}

async function confirmOutline() {
  if (isAnyBusy()) return;
  const project = state.project;
  if (!project) return;
  if (!String(project.outline.text || '').trim()) {
    toast('大纲内容为空，无法确认。', 'warn');
    return;
  }
  if (!project.title || !String(project.title).trim()) {
    toast('请先填写书名。', 'warn');
    return;
  }
  const ok = await confirmDialog({
    title: '确认大纲可用？',
    message: '确认后大纲将被锁定，AI 才会开始写正文。之后每一章都需要你批准，才能进入下一章。\n\n需要修改大纲时可以随时点「解除确认并修改」。',
    confirmText: '确认大纲',
  });
  if (!ok) return;
  project.outline.confirmed = true;
  project.outline.confirmedAt = nowIso();
  project.outline.updatedAt = nowIso();
  state.view = 'chapters';
  state.selectedChapterId = project.chapters.length ? project.chapters[project.chapters.length - 1].id : null;
  await enqueueSave({ mirror: true }).catch(() => {});
  render();
  const main = document.getElementById('main');
  if (main) main.scrollTop = 0;
  toast('大纲已确认。现在可以开始逐章创作了。', 'ok');
}

async function unconfirmOutline() {
  if (isAnyBusy()) return;
  const project = state.project;
  if (!project || !project.outline.confirmed) return;
  const ok = await confirmDialog({
    title: '解除大纲确认？',
    message: '解除后大纲可以重新编辑；重新确认之前，AI 不能生成新的正文。已经批准的章节仍然保留。',
    confirmText: '解除确认',
  });
  if (!ok) return;
  project.outline.confirmed = false;
  project.outline.confirmedAt = null;
  project.outline.updatedAt = nowIso();
  state.view = 'outline';
  await enqueueSave({ mirror: true }).catch(() => {});
  render();
  toast('已解除确认，可以修改大纲了。', 'ok');
}

async function runChapterOutline() {
  if (isAnyBusy()) return;
  if (!ensureApiConfig('planning')) return;
  const project = state.project;
  if (!project) return;
  if (!project.outline.confirmed) {
    toast('请先确认大纲，再开始正文创作。', 'warn');
    return;
  }
  const chapter = selectedWorkingChapter();
  if (!chapter) {
    toast('只能为当前正在创作的章节生成细纲。', 'warn');
    return;
  }
  const direction = (document.getElementById('chapter-outline-direction')?.value || '').trim();
  const prepared = buildChapterRequest(project, chapter, 'chapter-outline', { direction });
  const messages = prepared.messages;
  if (prepared.warning) toast(prepared.warning, 'warn');
  const streamId = newStreamId();
  const stream = { kind: 'chapter-outline', chapterId: chapter.id, streamId, text: '' };
  state.stream = stream;
  render();

  try {
    const result = await requestAI({
      messages,
      temperature: 0.7,
      streamId,
      task: 'planning',
      allowAborted: true,
      onDelta: (delta) => {
        if (state.stream === stream) stream.text += delta;
      },
    });
    const raw = String((result && result.text) || stream.text || '').trim();
    const parsed = Core.parseChapterOutline(raw, chapter.number);
    let outline = String(parsed.outline || '').trim();
    let title = Core.cleanChapterTitle(parsed.title || chapter.title || '', chapter.number);
    if (!outline && !parsed.title) {
      if (raw && !(result && result.aborted)) {
        outline = raw;
        toast('AI 返回的格式不太规范，已把原始内容填入细纲，请检查修改。', 'warn');
      }
    }
    if (!outline && result && result.aborted) throw new Error('已停止生成，本章细纲未更新。');
    if (!outline && !title) throw new Error('AI 没有返回有效的本章细纲，请重试。');
    if (outline) chapter.outline = outline;
    if (title) chapter.title = title;
    chapter.review = null;
    chapter.toneReview = null;chapter.updatedAt = nowIso();
    await enqueueSave({ mirror: false }).catch(() => {});
    if (result && result.aborted) toast('已停止生成，保留已生成的细纲。', 'warn');
    else toast('本章细纲已生成，可修改后生成正文。', 'ok');
  } catch (error) {
    toast(cleanError(error), 'error');
  } finally {
    state.stream = null;
    if (state.project === project) render();
  }
}

async function runDraft(mode) {
  if (isAnyBusy()) return;
  if (!ensureApiConfig('writing')) return;
  const project = state.project;
  if (!project) return;
  if (!project.outline.confirmed) {
    toast('请先确认大纲，AI 才会开始写正文。', 'warn');
    return;
  }
  const chapter = selectedWorkingChapter();
  if (!chapter) return;
  if (!String(chapter.outline || '').trim()) {
    toast('请先填写或生成「本章细纲」，再生成正文。', 'warn');
    return;
  }
  const note = (document.getElementById('revise-note')?.value || '').trim();
  const existingDraft = chapter.draft || '';
  let prepared;
  if (mode === 'continue') {
    if (!existingDraft.trim()) {
      toast('还没有草稿，先点击「生成正文草稿」。', 'warn');
      return;
    }
    prepared = buildChapterRequest(project, chapter, 'continue', { draft: existingDraft, extra: note });
  } else {
    if (existingDraft.trim()) {
      const ok = await confirmDialog({
        title: `重新生成第 ${chapter.number} 章？`,
        message: '当前草稿将被覆盖。如果填写了修改意见，AI 会结合旧稿按意见重写；没有填写则重新起草。\n\n原草稿会先保存到「历史版本」，之后可在本章恢复。',
        confirmText: '重新生成',
      });
      if (!ok) return;
    }
    prepared = buildChapterRequest(project, chapter, 'draft', {
      extra: existingDraft.trim() ? '' : note,
      feedback: existingDraft.trim() ? note : '',
      oldDraft: existingDraft,
    });
  }
  const messages = prepared.messages;
  if (prepared.warning) toast(prepared.warning, 'warn');
  if (existingDraft.trim()) {
    chapter.history = [
      ...(Array.isArray(chapter.history) ? chapter.history : []),
      { id: newId(), label: mode === 'continue' ? '续写前' : '重新生成前', content: existingDraft, createdAt: nowIso() },
    ].slice(-10);
  }
  chapter.review = null;

  chapter.toneReview = null;const baseText = mode === 'continue' ? existingDraft : '';
  const streamId = newStreamId();
  const stream = { kind: 'draft', chapterId: chapter.id, streamId, text: '', baseText };
  state.stream = stream;
  render();

  let result = null;
  try {
    result = await requestAI({
      messages,
      temperature: 0.85,
      streamId,
      task: 'writing',
      allowAborted: true,
      onDelta: (delta) => {
        if (state.stream !== stream) return;
        stream.text += delta;
        const ta = document.getElementById('draft-input');
        if (ta) {
          ta.value = `${baseText}${stream.text}`;
          ta.scrollTop = ta.scrollHeight;
        }
        const countEl = document.getElementById('draft-count');
        if (countEl) countEl.textContent = String(Core.countWords(`${baseText}${stream.text}`));
      },
    });
    const continuation = String((result && result.text) || stream.text || '');
    const finalText = mode === 'continue' ? `${baseText}${continuation}` : continuation;
    if (!finalText.trim()) throw new Error('AI 没有返回正文内容，请重试。');
    chapter.draft = finalText;
    chapter.status = 'draft';
    chapter.review = null;
    chapter.toneReview = null;chapter.updatedAt = nowIso();
    await enqueueSave({ mirror: false }).catch(() => {});
    if (result && result.aborted) {
      toast('已停止生成，保留已写部分。', 'warn');
    } else if (result && result.finishReason === 'length') {
      toast('已达到模型单次输出上限，可点击「继续写」接着写。', 'warn');
    } else {
      toast(mode === 'continue' ? '续写完成，请审阅本章。' : '正文草稿已生成，请审阅后批准。', 'ok');
    }
  } catch (error) {
    chapter.draft = existingDraft;
    chapter.status = existingDraft.trim() ? 'draft' : 'planned';
    toast(cleanError(error), 'error');
  } finally {
    state.stream = null;
    if (state.project === project) render();
  }
}

async function clearDraft() {
  if (isAnyBusy()) return;
  const project = state.project;
  if (!project) return;
  const chapter = selectedWorkingChapter();
  if (!chapter || !String(chapter.draft || '').trim()) return;
  const ok = await confirmDialog({
    title: `清空第 ${chapter.number} 章草稿？`,
    message: '当前草稿将被清空，本章回到「待规划」状态。大纲与细纲会保留。',
    confirmText: '清空草稿',
    danger: true,
  });
  if (!ok) return;
  chapter.history = [
    ...(Array.isArray(chapter.history) ? chapter.history : []),
    { id: newId(), label: '清空草稿前', content: chapter.draft, createdAt: nowIso() },
  ].slice(-10);
  chapter.draft = '';
  chapter.status = 'planned';
  chapter.review = null;
  chapter.toneReview = null;chapter.updatedAt = nowIso();
  await enqueueSave({ mirror: false }).catch(() => {});
  render();
  toast('草稿已清空，可在「历史版本」中恢复。', 'ok');
}

async function approveChapter() {
  if (isAnyBusy()) return;
  const project = state.project;
  if (!project) return;
  if (!project.outline.confirmed) {
    toast('请先确认大纲。', 'warn');
    return;
  }
  const chapter = selectedWorkingChapter();
  if (!chapter || !String(chapter.draft || '').trim()) {
    toast('本章还没有可批准的草稿。', 'warn');
    return;
  }
  const ok = await confirmDialog({
    title: `批准第 ${chapter.number} 章？`,
    message: `批准后本章将成为定稿，并解锁第 ${chapter.number + 1} 章的创作。\n\n已批准的章节会出现在导出内容里；请确认你已经审阅过正文。`,
    confirmText: '批准本章',
  });
  if (!ok) return;

  const oldDraft = chapter.draft;
  const now = nowIso();
  chapter.content = chapter.draft;
  chapter.draft = '';
  chapter.status = 'approved';
  chapter.approvedAt = now;
  chapter.updatedAt = now;
  state.busy = '正在保存并整理本章摘要、前情提要与作品记忆库…';
  let stopPost = false;
  state.busyCancel = () => {
    stopPost = true;
    try {
      if (state.busyStreamId) api.aiAbort(state.busyStreamId);
    } catch {
      // ignore
    }
    toast('正在停止摘要与记忆整理，已批准章节会保留…', '');
  };
  render();

  try {
    await enqueueSave({ mirror: true });
  } catch (error) {
    chapter.status = 'draft';
    chapter.content = '';
    chapter.draft = oldDraft;
    chapter.approvedAt = null;
    state.busy = null;
    state.busyCancel = null;
    state.busyStreamId = null;
    render();
    return;
  }

  try {
    let parsed = null;
    if (aiReadyForTask('analysis') && !stopPost) {
      try {
        const messages = Core.buildRecapMessages(project, chapter);
        const streamId = newStreamId();
        state.busyStreamId = streamId;
        const result = await requestAI({ messages, temperature: 0.2, task: 'analysis', streamId });
        if (result && result.text) parsed = Core.parseRecapOutput(result.text);
      } catch (error) {
        console.error('摘要生成失败：', error);
      } finally {
        state.busyStreamId = null;
      }
    }
    const fallback = Core.fallbackRecap(project, chapter);
    const summary = (parsed && parsed.summary) || fallback.summary;
    const recap = (parsed && parsed.recap) || fallback.recap;
    chapter.summary = summary;
    project.recap = recap;

    let memoryProposal = null;
    if (aiReadyForTask('analysis') && !stopPost) {
      try {
        const streamId = newStreamId();
        state.busyStreamId = streamId;
        const memoryResult = await requestAI({
          messages: Core.buildMemoryUpdateMessages(project, chapter),
          temperature: 0.2,
          task: 'analysis',
          streamId,
        });
        memoryProposal = Core.parseMemoryUpdate(memoryResult && memoryResult.text);
      } catch (error) {
        console.error('记忆库整理失败：', error);
      } finally {
        state.busyStreamId = null;
      }
    }
    if (memoryProposal) {
      project.memory = project.memory || { text: '', updatedAt: '', pending: null, characters: [], foreshadowing: [], voiceCards: [] };
      project.memory.pending = {
        text: memoryProposal.text,
        summary: memoryProposal.summary,
        chapterNumber: chapter.number,
        createdAt: nowIso(),
        characters: Array.isArray(memoryProposal.characters) ? memoryProposal.characters : [],
        foreshadowing: Array.isArray(memoryProposal.foreshadowing) ? memoryProposal.foreshadowing : [],
        voiceCards: Array.isArray(memoryProposal.voiceCards) ? memoryProposal.voiceCards : [],
      };
    }
    chapter.updatedAt = nowIso();
    await enqueueSave({ mirror: true }).catch(() => {});
    toast(`第 ${chapter.number} 章已批准。${memoryProposal ? '已生成记忆库更新建议，请到「记忆库」确认。' : ''}${stopPost ? '已停止后续整理。' : ''}现在可以开始第 ${chapter.number + 1} 章了。`, 'ok');
  } catch (error) {
    const fallback = Core.fallbackRecap(project, chapter);
    chapter.summary = fallback.summary;
    project.recap = fallback.recap;
    await enqueueSave({ mirror: true }).catch(() => {});
    toast(`第 ${chapter.number} 章已批准；摘要生成失败，已使用本地摘要。${cleanError(error)}`, 'warn');
  } finally {
    state.busy = null;
    state.busyCancel = null;
    state.busyStreamId = null;
    state.selectedChapterId = chapter.id;
    if (state.project === project) render();
  }
}

async function startNextChapter() {
  if (isAnyBusy()) return;
  const project = state.project;
  if (!project) return;
  if (!project.outline.confirmed) {
    toast('请先确认大纲，再开始正文创作。', 'warn');
    return;
  }
  const list = chaptersOf(project);
  const last = list.length ? list[list.length - 1] : null;
  if (last && last.status !== 'approved') {
    toast('一章一审批：请先批准当前章节，再开始下一章。', 'warn');
    return;
  }
  const number = list.length + 1;
  const now = nowIso();
  const chapter = {
    id: newId(),
    number,
    title: '',
    outline: '',
    draft: '',
    content: '',
    summary: '',
    status: 'planned',
    createdAt: now,
    updatedAt: now,
    approvedAt: null,
    review: null,
    history: [],
  };
  list.push(chapter);
  state.selectedChapterId = chapter.id;
  state.view = 'chapters';
  await enqueueSave({ mirror: true }).catch(() => {});
  render();
  const main = document.getElementById('main');
  if (main) main.scrollTop = 0;
  toast(`第 ${number} 章已创建。先生成本章细纲，再写正文。`, 'ok');
}

async function exportBook(format) {
  const project = state.project;
  if (!project) return;
  try {
    const result = await api.exportBook({ id: project.id, format });
    if (result && result.saved) toast(`已导出：${result.path}`, 'ok');
  } catch (error) {
    toast(cleanError(error), 'error');
  }
}

function aiCallEstimateText(calls) {
  const usage = state.aiUsage || {};
  const count = Math.max(1, Number(calls) || 1);
  const avg = usage.calls && usage.cost > 0 ? usage.cost / usage.calls : 0;
  if (avg > 0) {
    return `预计调用 ${count} 次 AI；按本次运行平均单次费用约 ¥${avg.toFixed(4)} 估算，合计约 ¥${(avg * count).toFixed(2)}（仅供参考，实际以平台 Token 计费为准）。`;
  }
  return `预计调用 ${count} 次 AI；费用按平台实际 Token 计费，可在「Token 用量」查看。`;
}

function usageBucketRows(byTask) {
  return Object.keys(byTask || {}).map((key) => {
    const t = byTask[key];
    return `<tr><td>${esc(TASK_LABELS[key] || key)}</td><td>${t.calls}</td><td>${Number(t.promptTokens || 0).toLocaleString('zh-CN')}</td><td>${Number(t.completionTokens || 0).toLocaleString('zh-CN')}</td><td>${Number(t.totalTokens || 0).toLocaleString('zh-CN')}</td><td>¥${Number(t.cost || 0).toFixed(4)}</td></tr>`;
  }).join('');
}

async function openUsageModal() {
  try { await (state.usageWriteChain || Promise.resolve()); } catch { /* ignore */ }
  let summary = null;
  try {
    if (typeof api.usageSummary === 'function') summary = await api.usageSummary();
  } catch {
    summary = null;
  }
  if (!summary || !summary.calls) {
    const session = state.aiUsage;
    summary = {
      calls: session.calls,
      promptTokens: session.promptTokens,
      completionTokens: session.completionTokens,
      totalTokens: session.totalTokens,
      cost: session.cost,
      byTask: session.byTask || {},
      byProvider: [],
      byProject: [],
      byDay: [],
      recent: (session.recent || []).map((r) => ({ ...r, providerName: r.provider || r.providerName || '' })),
    };
  }
  const fmt = (n) => Number(n || 0).toLocaleString('zh-CN');
  const recent = summary.recent || [];
  const body = `<div class="export-stats">
      <div class="stat"><div class="label">历史累计调用</div><div class="value">${summary.calls}<small>次</small></div></div>
      <div class="stat"><div class="label">Token 合计</div><div class="value">${fmt(summary.totalTokens)}</div></div>
      <div class="stat"><div class="label">估算费用合计</div><div class="value">¥${Number(summary.cost || 0).toFixed(4)}</div></div>
    </div>
    <p class="muted">用量历史保存在本机，重启后继续累计。Token 优先使用平台返回的 usage；没有返回时按字数估算（表中标 *）。费用只按「AI 平台设置」中的输入/输出单价计算，单价为 0 时费用为 0。</p>
    <div class="usage-sections">
      ${(summary.byDay || []).length ? `<details class="usage-group" open><summary>按日期统计（${summary.byDay.length} 天）</summary><table class="usage-table"><thead><tr><th>日期</th><th>次数</th><th>输入</th><th>输出</th><th>合计</th><th>费用</th></tr></thead><tbody>${summary.byDay.slice(0, 60).map((d) => `<tr><td>${esc(d.date)}</td><td>${d.calls}</td><td>${fmt(d.promptTokens)}</td><td>${fmt(d.completionTokens)}</td><td>${fmt(d.totalTokens)}</td><td>¥${Number(d.cost || 0).toFixed(4)}</td></tr>`).join('')}</tbody></table></details>` : ''}
      ${(summary.byProject || []).length ? `<details class="usage-group" open><summary>按作品统计</summary><table class="usage-table"><thead><tr><th>作品</th><th>次数</th><th>合计</th><th>费用</th></tr></thead><tbody>${summary.byProject.slice(0, 40).map((p) => `<tr><td>${esc(p.projectTitle || '未关联作品')}</td><td>${p.calls}</td><td>${fmt(p.totalTokens)}</td><td>¥${Number(p.cost || 0).toFixed(4)}</td></tr>`).join('')}</tbody></table></details>` : ''}
      ${(summary.byProvider || []).length ? `<details class="usage-group" open><summary>按平台统计</summary><table class="usage-table"><thead><tr><th>平台</th><th>次数</th><th>合计</th><th>费用</th></tr></thead><tbody>${summary.byProvider.slice(0, 30).map((p) => `<tr><td>${esc(p.providerName || p.providerId || '')}</td><td>${p.calls}</td><td>${fmt(p.totalTokens)}</td><td>¥${Number(p.cost || 0).toFixed(4)}</td></tr>`).join('')}</tbody></table></details>` : ''}
      ${Object.keys(summary.byTask || {}).length ? `<details class="usage-group" open><summary>按任务统计</summary><table class="usage-table"><thead><tr><th>任务</th><th>次数</th><th>输入</th><th>输出</th><th>合计</th><th>费用</th></tr></thead><tbody>${usageBucketRows(summary.byTask)}</tbody></table></details>` : ''}
      ${recent.length ? `<details class="usage-group" open><summary>最近调用</summary><table class="usage-table"><thead><tr><th>时间</th><th>任务</th><th>平台 / 模型</th><th>输入</th><th>输出</th><th>费用</th></tr></thead><tbody>${recent.slice(0, 30).map((r) => `<tr><td>${fmtDateTime(r.at)}</td><td>${esc(TASK_LABELS[r.task] || r.task)}</td><td>${esc(r.providerName || r.provider || '')} / ${esc(r.model || '')}</td><td>${fmt(r.promptTokens)}${r.estimated ? '*' : ''}</td><td>${fmt(r.completionTokens)}${r.estimated ? '*' : ''}</td><td>¥${Number(r.cost || 0).toFixed(4)}</td></tr>`).join('')}</tbody></table><div class="action-hint">* 表示平台没有返回 usage，已按字数估算。</div></details>` : '<div class="empty-state"><p>还没有调用记录。</p></div>'}
    </div>
    <div class="modal-actions">
      <button class="btn ghost" type="button" id="usage-clear">清空用量历史</button>
      <button class="btn" type="button" id="usage-export">导出用量 CSV</button>
      <span class="spacer"></span>
      <button class="btn primary" type="button" id="usage-close">关闭</button>
    </div>`;
  openModal({
    title: 'Token 用量与费用',
    body,
    size: 'wide',
    onMount(modal, close) {
      modal.querySelector('#usage-close')?.addEventListener('click', close);
      modal.querySelector('#usage-export')?.addEventListener('click', async () => {
        try {
          const result = await api.usageExportCsv();
          if (result && result.saved) toast(`已导出用量 CSV：${result.path}`, 'ok');
        } catch (error) {
          toast(cleanError(error), 'error');
        }
      });
      modal.querySelector('#usage-clear')?.addEventListener('click', async () => {
        const ok = await confirmDialog({ title: '清空用量历史？', message: '会删除本机保存的全部 Token 用量记录，当前作品内容不受影响。', confirmText: '清空历史', danger: true });
        if (!ok) { openUsageModal(); return; }
        try {
          await api.usageClear();
          state.aiUsage = { calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, cost: 0, byTask: {}, recent: [] };
          openUsageModal();
          toast('用量历史已清空。', 'ok');
        } catch (error) {
          toast(cleanError(error), 'error');
        }
      });
    },
  });
}

function normalizeBookPackaging(parsed) {
  const p = parsed && typeof parsed === 'object' ? parsed : {};
  const strings = (value) => (Array.isArray(value) ? value : []).map((x) => String(x || '').trim()).filter(Boolean);
  const title = String(p.title || '').trim();
  const blurb = String(p.blurb || '').trim();
  if (!title && !blurb) return null;
  return {
    title: title || '未命名作品',
    alternativeTitles: strings(p.alternativeTitles).slice(0, 5),
    blurb,
    tags: strings(p.tags).slice(0, 10),
    sellingPoints: strings(p.sellingPoints).slice(0, 6),
    platformCopy: String(p.platformCopy || '').trim(),
    chapterTitleSuggestions: (Array.isArray(p.chapterTitleSuggestions) ? p.chapterTitleSuggestions : [])
      .map((item) => item && typeof item === 'object' ? { number: Number(item.number) || 0, title: String(item.title || '').trim() } : null)
      .filter((item) => item && item.title)
      .slice(0, 30),
  };
}

function bookPackagingNoteText(packaging) {
  const lines = [`书名：${packaging.title}`];
  if (packaging.alternativeTitles.length) lines.push(`备选书名：${packaging.alternativeTitles.join(' / ')}`);
  if (packaging.blurb) lines.push('', '简介：', packaging.blurb);
  if (packaging.tags.length) lines.push('', `标签：${packaging.tags.join('、')}`);
  if (packaging.sellingPoints.length) lines.push('', '卖点：', ...packaging.sellingPoints.map((x) => `- ${x}`));
  if (packaging.platformCopy) lines.push('', '平台推荐文案：', packaging.platformCopy);
  if (packaging.chapterTitleSuggestions.length) lines.push('', '章节标题建议：', ...packaging.chapterTitleSuggestions.map((x) => `- 第${x.number || '?'}章：${x.title}`));
  return lines.join('\n');
}

async function openBookPackaging() {
  if (isAnyBusy()) return;
  if (!ensureApiConfig('planning')) return;
  const project = state.project;
  if (!project) return;
  state.busy = 'AI 正在生成作品包装方案…';
  render();
  let packaging = null;
  let failure = '';
  try {
    const result = await requestAI({ messages: Core.buildBookPackagingMessages(project), temperature: 0.7, task: 'planning' });
    const parsed = Core.extractJsonObject(result && result.text);
    packaging = normalizeBookPackaging(parsed);
    if (!packaging) throw new Error('AI 没有返回有效的作品包装方案，请重试。');
  } catch (error) {
    if (error && error.name === 'AICancelled') failure = '';
    else failure = cleanError(error);
  } finally {
    state.busy = null;
    if (state.project === project) render();
  }
  if (!packaging) {
    if (failure) toast(`作品包装失败：${failure}`, 'error');
    else toast('已停止作品包装。', 'warn');
    return;
  }
  const suggestions = packaging.chapterTitleSuggestions.length
    ? `<div class="memory-card-group"><h4>章节标题建议</h4><div class="packaging-list">${packaging.chapterTitleSuggestions.map((s) => `<div class="packaging-item"><b>第 ${s.number || '?'} 章</b><span>${esc(s.title)}</span></div>`).join('')}</div></div>`
    : '';
  const body = `<div class="packaging-block">
      <div class="packaging-title-row"><h3>${esc(packaging.title)}</h3><button class="btn small ghost" id="packaging-apply-title" type="button">应用为书名</button></div>
      ${packaging.alternativeTitles.length ? `<div class="muted">备选书名：${esc(packaging.alternativeTitles.join(' / '))}</div>` : ''}
      ${packaging.tags.length ? `<div class="packaging-tags">${packaging.tags.map((tag) => `<span class="pill locked">${esc(tag)}</span>`).join('')}</div>` : ''}
      ${packaging.blurb ? `<h4>简介</h4><p class="packaging-text">${esc(packaging.blurb)}</p>` : ''}
      ${packaging.sellingPoints.length ? `<h4>卖点</h4><ul class="packaging-points">${packaging.sellingPoints.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${packaging.platformCopy ? `<h4>平台推荐文案</h4><p class="packaging-text">${esc(packaging.platformCopy)}</p>` : ''}
      ${suggestions}
    </div>
    <div class="modal-actions">
      <button class="btn ghost" id="packaging-save-note" type="button">存入灵感笔记</button>
      <button class="btn primary" id="packaging-close" type="button">关闭</button>
    </div>`;
  openModal({
    title: 'AI 作品包装',
    body,
    size: 'wide',
    onMount(modal, close) {
      modal.querySelector('#packaging-close')?.addEventListener('click', close);
      modal.querySelector('#packaging-apply-title')?.addEventListener('click', async () => {
        project.title = packaging.title.slice(0, 80);
        await enqueueSave({ mirror: false }).catch(() => {});
        render();
        toast('已应用为作品书名。', 'ok');
      });
      modal.querySelector('#packaging-save-note')?.addEventListener('click', async () => {
        project.notes = Array.isArray(project.notes) ? project.notes : [];
        project.notes.unshift({
          id: newId(),
          title: `作品包装：${packaging.title}`.slice(0, 80),
          content: bookPackagingNoteText(packaging).slice(0, 50000),
          createdAt: nowIso(),
          updatedAt: nowIso(),
        });
        await enqueueSave({ mirror: false }).catch(() => {});
        render();
        toast('作品包装方案已存入灵感笔记。', 'ok');
      });
    },
  });
}

async function importExistingNovel() {
  if (isAnyBusy()) return;
  try {
    const result = await api.importNovel();
    if (!result || result.canceled) return;
    await refreshProjects();
    state.section = 'write';
    await loadProjectById(result.project.id);
    state.view = 'outline';
    render();
    toast(`已导入《${result.project.title}》的 ${result.importedChapters} 章正文。请补全创作设定与大纲并确认大纲后，继续写下一章。`, 'ok');
  } catch (error) {
    toast(cleanError(error), 'error');
  }
}

async function importBackupPack() {
  if (isAnyBusy()) return;
  try {
    const result = await api.importBackup();
    if (!result || result.canceled) return;
    await refreshProjects();
    state.section = 'write';
    await loadProjectById(result.project.id);
    state.view = result.project.outline && result.project.outline.confirmed ? 'chapters' : 'outline';
    render();
    toast(`已导入作品备份《${result.project.title}》。`, 'ok');
  } catch (error) {
    toast(cleanError(error), 'error');
  }
}

async function exportBackupPack() {
  const project = state.project;
  if (!project) return;
  try {
    const result = await api.exportBackup(project.id);
    if (result && result.saved) toast(`已导出作品备份包：${result.path}`, 'ok');
  } catch (error) {
    toast(cleanError(error), 'error');
  }
}

