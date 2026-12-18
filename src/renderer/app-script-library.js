/* ========================================================================
 * 短剧剧本：逻辑
 * ===================================================================== */
function scriptCancelledError() {
  const error = new Error('已停止生成剧本');
  error.name = 'ScriptCancelled';
  return error;
}

async function scriptAI(messages, temperature = 0.5) {
  const streamId = newStreamId();
  state.script.currentStreamId = streamId;
  try {
    const result = await requestAI({ messages, temperature, streamId, task: 'script', allowAborted: true });
    if (state.script.cancelRequested || (result && result.aborted)) throw scriptCancelledError();
    return result;
  } finally {
    if (state.script.currentStreamId === streamId) state.script.currentStreamId = null;
  }
}

function updateScriptProgress(label) {
  state.script.progress = { ...(state.script.progress || {}), label };
  const el = document.querySelector('.script-progress .grow');
  if (el) el.textContent = label;
}

function scriptBusyStart(label) {
  state.script.busy = true;
  state.script.cancelRequested = false;
  state.script.currentStreamId = null;
  state.script.progress = { label };
  render();
}

function scriptBusyEnd() {
  state.script.busy = false;
  state.script.progress = null;
  state.script.cancelRequested = false;
  state.script.currentStreamId = null;
  render();
}

function stopScript() {
  if (!state.script.busy) return;
  state.script.cancelRequested = true;
  if (state.script.currentStreamId) {
    try { api.aiAbort(state.script.currentStreamId); } catch { /* ignore */ }
  }
  state.script.progress = { ...(state.script.progress || { label: '' }), label: '正在停止剧本生成…' };
  render();
  toast('正在停止剧本生成…', 'warn');
}

function ensureScriptDefaults(project) {
  if (!project.script || typeof project.script !== 'object') {
    project.script = {
      settings: { episodeCount: 0, durationSeconds: 90, style: 'short', extra: '' },
      selectedChapters: [],
      selectionInitialized: false,
      customChapters: [],
      customSeq: 0,
      episodes: [],
      updatedAt: '',
      outlineUpdatedAt: '',
    };
  }
  if (!project.script.settings) project.script.settings = { episodeCount: 0, durationSeconds: 90, style: 'short', extra: '' };
  if (!Array.isArray(project.script.episodes)) project.script.episodes = [];
  if (!Array.isArray(project.script.customChapters)) project.script.customChapters = [];
  if (!Number.isInteger(Number(project.script.customSeq))) project.script.customSeq = 0;
  return project.script;
}

function readScriptSettings(project) {
  const script = ensureScriptDefaults(project);
  const countEl = document.getElementById('script-episode-count');
  if (countEl) {
    const n = Math.floor(Number(countEl.value) || 0);
    script.settings.episodeCount = n > 0 ? n : 0;
  }
  const durationEl = document.getElementById('script-duration');
  if (durationEl) {
    const n = Math.round(Number(durationEl.value) || 90);
    script.settings.durationSeconds = Math.min(600, Math.max(15, n));
  }
  const styleEl = document.getElementById('script-style');
  if (styleEl) script.settings.style = styleEl.value === 'storyboard' ? 'storyboard' : 'short';
  const extraEl = document.getElementById('script-extra');
  if (extraEl) script.settings.extra = extraEl.value || '';
  return script.settings;
}

function readScriptSelection(project) {
  const script = ensureScriptDefaults(project);
  const boxes = Array.from(document.querySelectorAll('[data-script-source]'));
  if (boxes.length) {
    const sources = ScriptEngine.scriptSources(project);
    const tokens = ScriptEngine.normalizeSourceTokens(
      boxes.filter((b) => b.checked).map((b) => b.dataset.scriptSource),
      sources.map((s) => s.token),
    );
    script.selectedChapters = tokens;
    script.selectionInitialized = true;
    return tokens;
  }
  return scriptSelectedChapters(project);
}

async function produceScriptEpisodes(project, selectedChapters, settings) {
  const messages = ScriptEngine.buildEpisodeOutlineMessages(project, selectedChapters, settings);
  const result = await scriptAI(messages, 0.4);
  const parsed = ScriptEngine.parseEpisodeOutline(result && result.text, selectedChapters, settings);
  const episodes = (Array.isArray(parsed.episodes) ? parsed.episodes : []).map((ep) => ({
    number: ep.number,
    title: ep.title || '',
    summary: ep.summary || '',
    sourceChapters: Array.isArray(ep.sourceChapters) ? ep.sourceChapters : [],
    hook: ep.hook || '',
    content: '',
    updatedAt: '',
  }));
  if (!episodes.length) throw new Error('AI 没有返回可用的分集大纲。');
  return episodes;
}

async function produceScriptEpisodeContent(project, index, settings) {
  const messages = ScriptEngine.buildEpisodeScriptMessages(project, project.script.episodes, index, settings);
  const result = await scriptAI(messages, 0.6);
  const text = String((result && result.text) || '').trim();
  if (!text) throw new Error('AI 没有返回本集剧本内容。');
  return text;
}

async function generateScriptOutline() {
  if (isAnyBusy()) return;
  if (!ensureApiConfig('script')) return;
  const project = state.project;
  if (!project) return;
  const settings = readScriptSettings(project);
  const numbers = readScriptSelection(project);
  const chapters = selectedScriptSources(project, numbers);
  if (!chapters.length) {
    toast('请至少勾选一个已批准章节或自定义章节作为素材来源。', 'warn');
    return;
  }
  const existing = Array.isArray(project.script.episodes) ? project.script.episodes : [];
  if (existing.length) {
    const hasContent = existing.some((e) => String(e.content || '').trim());
    const ok = await confirmDialog({
      title: '重新生成分集大纲？',
      message: hasContent ? '当前分集大纲与已生成的剧本正文都会被清空，之后需要重新生成各集剧本。' : '当前分集大纲会被新的大纲覆盖。',
      confirmText: '重新生成',
      danger: hasContent,
    });
    if (!ok) return;
  }
  scriptBusyStart('AI 正在生成分集大纲…');
  try {
    const episodes = await produceScriptEpisodes(project, chapters, settings);
    project.script.episodes = episodes;
    project.script.selectedChapters = numbers;
    project.script.selectionInitialized = true;
    project.script.settings = settings;
    project.script.outlineUpdatedAt = nowIso();
    project.script.updatedAt = nowIso();
    await enqueueSave({ mirror: true }).catch(() => {});
    toast(`分集大纲已生成，共 ${episodes.length} 集。可以检查修改后再生成剧本。`, 'ok');
  } catch (error) {
    if (error && error.name === 'ScriptCancelled') toast('已停止生成分集大纲。', 'warn');
    else toast(`生成分集大纲失败：${cleanError(error)}`, 'error');
  } finally {
    scriptBusyEnd();
  }
}

async function generateScriptEpisode(episodeNumber) {
  if (isAnyBusy()) return;
  if (!ensureApiConfig('script')) return;
  const project = state.project;
  if (!project) return;
  ensureScriptDefaults(project);
  const settings = readScriptSettings(project);
  const episodes = project.script.episodes;
  const index = episodes.findIndex((e) => Number(e.number) === Number(episodeNumber));
  if (index < 0) {
    toast('找不到这一集的分集大纲。', 'warn');
    return;
  }
  if (String(episodes[index].content || '').trim()) {
    const ok = await confirmDialog({
      title: `重新生成第 ${episodes[index].number} 集剧本？`,
      message: '本集现有剧本会被 AI 的新版本覆盖。',
      confirmText: '重新生成',
    });
    if (!ok) return;
  }
  scriptBusyStart(`AI 正在生成第 ${episodes[index].number} 集剧本…`);
  try {
    const content = await produceScriptEpisodeContent(project, index, settings);
    episodes[index].content = content;
    episodes[index].updatedAt = nowIso();
    project.script.settings = settings;
    project.script.updatedAt = nowIso();
    await enqueueSave({ mirror: true }).catch(() => {});
    toast(`第 ${episodes[index].number} 集剧本已生成。`, 'ok');
  } catch (error) {
    if (error && error.name === 'ScriptCancelled') toast('已停止生成本集剧本。', 'warn');
    else toast(`生成第 ${episodes[index].number} 集剧本失败：${cleanError(error)}`, 'error');
  } finally {
    scriptBusyEnd();
  }
}

async function generateEpisodeShots(episodeNumber) {
  if (isAnyBusy()) return;
  if (!ensureApiConfig('script')) return;
  const project = state.project;
  if (!project) return;
  const script = ensureScriptDefaults(project);
  const episode = script.episodes.find((e) => Number(e.number) === Number(episodeNumber));
  if (!episode) {
    toast('找不到这一集。', 'warn');
    return;
  }
  if (!String(episode.content || '').trim()) {
    toast('先生成本集剧本，再生成分镜和视频提示词。', 'warn');
    return;
  }
  if (Array.isArray(episode.shots) && episode.shots.length) {
    const ok = await confirmDialog({
      title: `重新生成第 ${episode.number} 集视频提示词？`,
      message: '当前分镜和 AI 视频提示词会被新结果覆盖；本集剧本正文不会改动。',
      confirmText: '重新生成',
    });
    if (!ok) return;
  }
  scriptBusyStart(`AI 正在为第 ${episode.number} 集生成分镜与视频提示词…`);
  try {
    const result = await scriptAI(ScriptEngine.buildEpisodeShotsMessages(project, episode), 0.4);
    const shots = ScriptEngine.parseEpisodeShots(result && result.text);
    if (!shots.length) throw new Error('AI 没有返回有效的分镜结果，请重试。');
    episode.shots = shots;
    episode.updatedAt = nowIso();
    script.updatedAt = nowIso();
    await enqueueSave({ mirror: true }).catch(() => {});
    toast(`第 ${episode.number} 集已生成 ${shots.length} 个镜头与 AI 视频提示词。`, 'ok');
  } catch (error) {
    if (error && error.name === 'ScriptCancelled') toast('已停止生成分镜。', 'warn');
    else toast(`生成分镜失败：${cleanError(error)}`, 'error');
  } finally {
    scriptBusyEnd();
  }
}

function openEpisodeShotEditor(episodeNumber, shotIndex) {
  if (isAnyBusy()) return;
  const project = state.project;
  if (!project) return;
  const script = ensureScriptDefaults(project);
  const episode = (script.episodes || []).find((e) => Number(e.number) === Number(episodeNumber));
  if (!episode) { toast('找不到这一集。', 'warn'); return; }
  if (!String(episode.content || '').trim()) { toast('先生成本集剧本，再编辑分镜。', 'warn'); return; }
  const adding = shotIndex === null || shotIndex === undefined;
  const shots = Array.isArray(episode.shots) ? episode.shots : [];
  const target = adding ? null : shots[Number(shotIndex)];
  if (!adding && !target) { toast('找不到这个镜头。', 'warn'); return; }
  const shot = target || { shot: shots.length + 1, scene: '', duration: 3, visual: '', dialogue: '', negative: '' };
  const body = `<form id="shot-form" class="shot-edit-form">
    <div class="field-grid">
      <label class="field">镜号<input data-shot-field="shot" type="number" min="1" step="1" value="${esc(shot.shot || shots.length + 1)}" /></label>
      <label class="field">场景<input data-shot-field="scene" type="text" maxlength="160" value="${esc(shot.scene || '')}" placeholder="内/外景 · 地点 · 时间" /></label>
      <label class="field">时长（秒）<input data-shot-field="duration" type="number" min="1" max="120" step="0.5" value="${esc(shot.duration || 3)}" /></label>
    </div>
    <label class="field">画面 / AI 视频提示词<textarea data-shot-field="visual" rows="4" placeholder="主体、服装、动作、景别、构图、光线、镜头运动、风格……">${esc(shot.visual || '')}</textarea></label>
    <label class="field">台词 / 动作<textarea data-shot-field="dialogue" rows="2">${esc(shot.dialogue || '')}</textarea></label>
    <label class="field">负面提示词<textarea data-shot-field="negative" rows="2">${esc(shot.negative || '')}</textarea></label>
    <div class="modal-actions">
      <button class="btn ghost" type="button" id="shot-cancel">取消</button>
      <button class="btn primary" type="submit">保存镜头</button>
    </div>
  </form>`;
  openModal({
    title: adding ? `为第 ${episode.number} 集添加镜头` : `编辑第 ${episode.number} 集镜头 ${shot.shot}`,
    body,
    size: 'wide',
    onMount(modal, close) {
      modal.querySelector('#shot-cancel')?.addEventListener('click', close);
      modal.querySelector('#shot-form')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const get = (key) => String(modal.querySelector(`[data-shot-field="${key}"]`)?.value || '').trim();
        const visual = get('visual');
        if (!visual) { toast('画面 / 视频提示词不能为空。', 'warn'); return; }
        const entry = {
          shot: Math.max(1, Math.round(Number(get('shot')) || (target ? target.shot : shots.length + 1))),
          scene: get('scene'),
          duration: Math.max(1, Number(get('duration')) || 3),
          visual,
          dialogue: get('dialogue'),
          negative: get('negative'),
        };
        if (target) Object.assign(target, entry);
        else {
          episode.shots = Array.isArray(episode.shots) ? episode.shots : [];
          episode.shots.push(entry);
        }
        episode.updatedAt = nowIso();
        script.updatedAt = nowIso();
        await enqueueSave({ mirror: false }).catch(() => {});
        close();
        render();
        toast(target ? '镜头已保存。' : '镜头已添加。', 'ok');
      });
    },
  });
}

async function deleteEpisodeShot(episodeNumber, shotIndex) {
  if (isAnyBusy()) return;
  const project = state.project;
  if (!project) return;
  const script = ensureScriptDefaults(project);
  const episode = (script.episodes || []).find((e) => Number(e.number) === Number(episodeNumber));
  const shots = episode && Array.isArray(episode.shots) ? episode.shots : [];
  const target = shots[Number(shotIndex)];
  if (!episode || !target) return;
  const ok = await confirmDialog({
    title: '删除这个镜头？',
    message: `将删除第 ${episode.number} 集镜头 ${target.shot}；不会改动本集剧本正文。`,
    confirmText: '删除镜头',
    danger: true,
  });
  if (!ok) return;
  shots.splice(Number(shotIndex), 1);
  shots.forEach((shot, index) => { shot.shot = index + 1; });
  episode.updatedAt = nowIso();
  script.updatedAt = nowIso();
  await enqueueSave({ mirror: false }).catch(() => {});
  render();
  toast('镜头已删除。', 'ok');
}

async function generateAllEpisodeShots() {
  if (isAnyBusy()) return;
  if (!ensureApiConfig('script')) return;
  const project = state.project;
  if (!project) return;
  const script = ensureScriptDefaults(project);
  const episodes = (script.episodes || []).filter((e) => String(e.content || '').trim());
  if (!episodes.length) {
    toast('还没有已生成剧本的集数。', 'warn');
    return;
  }
  const existing = episodes.filter((e) => Array.isArray(e.shots) && e.shots.length).length;
  const ok = await confirmDialog({
    title: '批量生成全部分镜？',
    message: `将为 ${episodes.length} 集依次生成分镜和 AI 视频提示词。${existing ? `其中 ${existing} 集已有分镜，会被新结果覆盖。` : ''}\n\n${aiCallEstimateText(episodes.length)}\n\n可以随时停止，已生成的集数会保存。`,
    confirmText: '开始生成',
    danger: existing > 0,
  });
  if (!ok) return;
  scriptBusyStart(`AI 正在批量生成分镜（共 ${episodes.length} 集）…`);
  let completed = 0;
  try {
    for (let i = 0; i < episodes.length; i += 1) {
      if (state.script.cancelRequested) break;
      const episode = episodes[i];
      updateScriptProgress(`正在生成第 ${i + 1}/${episodes.length} 集分镜（第 ${episode.number} 集）…`);
      const result = await scriptAI(ScriptEngine.buildEpisodeShotsMessages(project, episode), 0.4);
      const shots = ScriptEngine.parseEpisodeShots(result && result.text);
      if (!shots.length) throw new Error(`第 ${episode.number} 集没有返回有效的分镜结果。`);
      episode.shots = shots;
      episode.updatedAt = nowIso();
      script.updatedAt = nowIso();
      await enqueueSave({ mirror: true }).catch(() => {});
      completed += 1;
    }
    toast(state.script.cancelRequested ? `已停止，已完成 ${completed} 集分镜。` : `已完成 ${completed} 集分镜与视频提示词。`, state.script.cancelRequested ? 'warn' : 'ok');
  } catch (error) {
    if (error && error.name === 'ScriptCancelled') toast(`已停止，已完成 ${completed} 集分镜。`, 'warn');
    else toast(`批量生成分镜失败（已完成 ${completed} 集）：${cleanError(error)}`, 'error');
  } finally {
    scriptBusyEnd();
  }
}

async function autoConvertScript() {
  if (isAnyBusy()) return;
  if (!ensureApiConfig('script')) return;
  const project = state.project;
  if (!project) return;
  ensureScriptDefaults(project);
  const settings = readScriptSettings(project);
  const numbers = readScriptSelection(project);
  const chapters = selectedScriptSources(project, numbers);
  if (!chapters.length) {
    toast('请至少勾选一个已批准章节或自定义章节作为素材来源。', 'warn');
    return;
  }
  const existing = project.script.episodes || [];
  const targetEpisodes = Number(settings.episodeCount) || 0;
  const estimate = targetEpisodes > 0
    ? aiCallEstimateText(1 + targetEpisodes)
    : '先调用 1 次 AI 生成分集大纲，再为每集各调用 1 次（最终集数由 AI 决定，无法提前精确计算调用次数）；费用按平台实际 Token 计费。';
  const ok = await confirmDialog({
    title: '一键转换全部短剧剧本？',
    message: `将根据所选 ${chapters.length} 章先生成分集大纲，再逐集生成短剧剧本。${existing.length ? '当前分集大纲与已有剧本会被覆盖。' : ''}\n\n${estimate}\n\n可能耗时较长并消耗 API 额度。可以随时停止，已完成的集数会保存。`,
    confirmText: '开始转换',
    danger: existing.length > 0,
  });
  if (!ok) return;
  scriptBusyStart('AI 正在生成分集大纲…');
  try {
    const episodes = await produceScriptEpisodes(project, chapters, settings);
    project.script.episodes = episodes;
    project.script.selectedChapters = numbers;
    project.script.selectionInitialized = true;
    project.script.settings = settings;
    project.script.outlineUpdatedAt = nowIso();
    project.script.updatedAt = nowIso();
    await enqueueSave({ mirror: false }).catch(() => {});
    for (let i = 0; i < episodes.length; i++) {
      if (state.script.cancelRequested) throw scriptCancelledError();
      updateScriptProgress(`AI 正在生成第 ${i + 1}/${episodes.length} 集剧本…`);
      const content = await produceScriptEpisodeContent(project, i, settings);
      project.script.episodes[i].content = content;
      project.script.episodes[i].updatedAt = nowIso();
      project.script.updatedAt = nowIso();
      await enqueueSave({ mirror: false }).catch(() => {});
    }
    await enqueueSave({ mirror: true }).catch(() => {});
    toast(`已转换 ${episodes.length} 集短剧剧本，可逐集检查修改并导出。`, 'ok');
  } catch (error) {
    await enqueueSave({ mirror: true }).catch(() => {});
    if (error && error.name === 'ScriptCancelled') toast('已停止生成，已完成的集数已保存。', 'warn');
    else toast(`转换短剧剧本失败：${cleanError(error)}`, 'error');
  } finally {
    scriptBusyEnd();
  }
}

async function clearScript() {
  if (isAnyBusy()) return;
  const project = state.project;
  if (!project) return;
  ensureScriptDefaults(project);
  if (!project.script.episodes.length) return;
  const ok = await confirmDialog({
    title: '清空分集与剧本？',
    message: '当前作品的全部分集大纲与已生成的剧本正文都会被清空，此操作无法自动恢复（可从作品自动备份恢复整个作品）。',
    confirmText: '清空',
    danger: true,
  });
  if (!ok) return;
  project.script.episodes = [];
  project.script.outlineUpdatedAt = '';
  project.script.updatedAt = nowIso();
  await enqueueSave({ mirror: true }).catch(() => {});
  render();
  toast('已清空分集大纲与剧本。', 'ok');
}

async function exportScript(format) {
  const project = state.project;
  if (!project) return;
  try {
    const result = await api.exportScript({ id: project.id, format: format || 'md' });
    if (result && result.saved) toast(`已导出剧本：${result.path}`, 'ok');
  } catch (error) {
    toast(cleanError(error), 'error');
  }
}

async function importScriptChapters() {
  if (isAnyBusy()) {
    toast('正在生成内容，请先停止或等待完成后再导入章节。', 'warn');
    return;
  }
  const project = state.project;
  if (!project) return;
  ensureScriptDefaults(project);
  let result;
  try {
    result = await api.importScriptChapters();
  } catch (error) {
    toast(`导入自定义章节失败：${cleanError(error)}`, 'error');
    return;
  }
  if (!result || result.canceled) return;
  const chapters = Array.isArray(result.chapters) ? result.chapters : [];
  const errors = Array.isArray(result.errors) ? result.errors : [];
  if (!chapters.length) {
    toast(errors.length ? `没有导入成功：${errors[0].message}` : '没有读取到可用的章节正文。', 'warn');
    if (errors.length > 1) toast(`另有 ${errors.length - 1} 个文件导入失败`, 'warn');
    return;
  }
  const script = project.script;
  const beforeTokens = scriptSelectedChapters(project);
  let seq = Number(script.customSeq) || 0;
  const newTokens = [];
  for (const chapter of chapters) {
    seq += 1;
    const key = `C${seq}`;
    script.customChapters.push({
      id: newId(),
      key,
      title: String(chapter.title || `自定义章节 ${key}`).trim() || `自定义章节 ${key}`,
      content: String(chapter.content || ''),
      sourceFile: String(chapter.sourceFile || ''),
      sourceTitle: String(chapter.sourceTitle || ''),
      chars: Core.countWords(chapter.content || ''),
      importedAt: chapter.importedAt || nowIso(),
    });
    newTokens.push(key);
  }
  script.customSeq = seq;
  const allowed = ScriptEngine.scriptSources(project).map((s) => s.token);
  script.selectedChapters = ScriptEngine.normalizeSourceTokens([...beforeTokens, ...newTokens], allowed);
  script.selectionInitialized = true;
  script.updatedAt = nowIso();
  await enqueueSave({ mirror: false }).catch(() => {});
  render();
  toast(`已导入 ${chapters.length} 个自定义章节，并自动勾选。`, 'ok');
  for (const error of errors.slice(0, 3)) toast(`导入失败：${error.file} — ${error.message}`, 'error');
}

async function deleteScriptChapter(token) {
  if (isAnyBusy()) return;
  const project = state.project;
  if (!project) return;
  ensureScriptDefaults(project);
  const script = project.script;
  const chapter = (script.customChapters || []).find((c) => String(c.key) === String(token));
  if (!chapter) return;
  const ok = await confirmDialog({
    title: `删除自定义章节 ${token}？`,
    message: `将把自定义章节《${chapter.title || '未命名'}》移出本项目的剧本素材。已经生成的分集剧本不会自动重写，但其来源引用会移除该章节。`,
    confirmText: '删除',
    danger: true,
  });
  if (!ok) return;
  const beforeTokens = scriptSelectedChapters(project);
  script.customChapters = script.customChapters.filter((c) => String(c.key) !== String(token));
  const allowed = ScriptEngine.scriptSources(project).map((s) => s.token);
  script.selectedChapters = ScriptEngine.normalizeSourceTokens(
    beforeTokens.filter((t) => String(t) !== String(token)),
    allowed,
  );
  script.episodes = (script.episodes || []).map((ep) => ({
    ...ep,
    sourceChapters: (Array.isArray(ep.sourceChapters) ? ep.sourceChapters : []).filter((t) => String(t) !== String(token)),
  }));
  script.updatedAt = nowIso();
  await enqueueSave({ mirror: true }).catch(() => {});
  render();
  toast(`已删除自定义章节 ${token}。`, 'ok');
}

async function toggleScriptCustomSelection() {
  if (isAnyBusy()) return;
  const project = state.project;
  if (!project) return;
  const script = ensureScriptDefaults(project);
  const sources = ScriptEngine.scriptSources(project);
  const customTokens = sources.filter((s) => s.kind === 'custom').map((s) => s.token);
  if (!customTokens.length) return;
  const current = scriptSelectedChapters(project);
  const selectedKeys = new Set(current.map(String));
  const anySelected = customTokens.some((t) => selectedKeys.has(String(t)));
  const customKeySet = new Set(customTokens.map(String));
  const next = anySelected
    ? current.filter((t) => !customKeySet.has(String(t)))
    : [...current, ...customTokens];
  script.selectedChapters = ScriptEngine.normalizeSourceTokens(next, sources.map((s) => s.token));
  script.selectionInitialized = true;
  script.updatedAt = nowIso();
  await enqueueSave({ mirror: false }).catch(() => {});
  render();
  toast(anySelected ? '已取消全部自定义章节勾选。' : '已全选自定义章节。', 'ok');
}

async function clearScriptCustomChapters() {
  if (isAnyBusy()) return;
  const project = state.project;
  if (!project) return;
  const script = ensureScriptDefaults(project);
  if (!script.customChapters.length) return;
  const ok = await confirmDialog({
    title: '清空自定义章节？',
    message: `将移除本项目导入的 ${script.customChapters.length} 个自定义章节及其勾选。已生成的分集剧本不会自动重写，但来源引用会移除这些章节。`,
    confirmText: '清空',
    danger: true,
  });
  if (!ok) return;
  const current = scriptSelectedChapters(project);
  const customKeys = new Set(script.customChapters.map((c) => String(c.key)));
  script.customChapters = [];
  script.selectedChapters = ScriptEngine.normalizeSourceTokens(
    current.filter((t) => !customKeys.has(String(t))),
    ScriptEngine.scriptSources(project).map((s) => s.token),
  );
  script.selectionInitialized = true;
  script.episodes = (script.episodes || []).map((ep) => ({
    ...ep,
    sourceChapters: (Array.isArray(ep.sourceChapters) ? ep.sourceChapters : []).filter((t) => !customKeys.has(String(t))),
  }));
  script.updatedAt = nowIso();
  await enqueueSave({ mirror: true }).catch(() => {});
  render();
  toast('已清空自定义章节。', 'ok');
}

/* ========================================================================
 * 拆书学习：逻辑
 * ===================================================================== */
function paintLibrary() {
  renderSidebar();
  if (state.section === 'library') renderMain();
}

function updateBookSummaryFromBook(book) {
  if (!book || !book.analysis) return;
  const summary = {
    id: book.id,
    title: book.title,
    author: book.author,
    chapterCount: book.chapterCount,
    totalChars: book.totalChars,
    sourceFile: book.sourceFile,
    sourceFormat: book.sourceFormat,
    importedAt: book.importedAt,
    updatedAt: book.updatedAt,
    analysisStatus: book.analysis.status,
    hasStyle: Boolean(book.analysis.styleProfile),
    styleName: book.analysis.styleProfile ? book.analysis.styleProfile.name : '',
    sampledChapterCount: book.analysis.sampleMeta ? book.analysis.sampleMeta.sampledChapterCount || 0 : 0,
    completedAt: book.analysis.completedAt || null,
  };
  const idx = state.library.books.findIndex((b) => b.id === book.id);
  if (idx >= 0) state.library.books[idx] = { ...state.library.books[idx], ...summary };
  else state.library.books.unshift(summary);
}

async function refreshLibraryData() {
  const [books, styles] = await Promise.all([api.libraryList(), api.libraryListStyles()]);
  state.library.books = Array.isArray(books) ? books : [];
  state.styleProfiles = Array.isArray(styles) ? styles : [];
  if (state.library.activeBookId) {
    const still = state.library.books.find((b) => b.id === state.library.activeBookId);
    if (!still) {
      state.library.activeBookId = null;
      state.library.book = null;
      state.library.previewChapter = null;
    }
  }
  renderSidebar();
}

function switchSection(section) {
  if (section !== 'library') {
    state.section = 'write';
    render();
    return;
  }
  state.section = 'library';
  render();
  refreshLibraryData().then(() => {
    if (state.section === 'library') render();
  }).catch((error) => toast(cleanError(error), 'error'));
}

async function openBook(id) {
  if (state.library.busy) {
    toast('写作语气学习进行中，请先停止或等待完成后再切换参考书。', 'warn');
    return;
  }
  try {
    const book = await api.libraryLoad(id);
    state.section = 'library';
    state.library.activeBookId = id;
    state.library.book = book;
    state.library.tab = 'style';
    state.library.previewChapter = null;
    state.library.previewLoading = false;
    render();
    const main = document.getElementById('main');
    if (main) main.scrollTop = 0;
    renderSidebar();
  } catch (error) {
    toast(cleanError(error), 'error');
  }
}

function libraryHome() {
  if (state.library.busy) {
    toast('写作语气学习进行中，请先停止或等待完成。', 'warn');
    return;
  }
  state.library.activeBookId = null;
  state.library.book = null;
  state.library.tab = 'style';
  state.library.previewChapter = null;
  state.section = 'library';
  render();
}

async function importBooks() {
  if (state.library.busy) {
    toast('拆书分析进行中，请先停止分析或等待完成后再导入。', 'warn');
    return;
  }
  state.busy = '正在导入参考小说…';
  render();
  try {
    const result = await api.libraryImport();
    state.busy = null;
    if (!result || result.canceled) {
      render();
      return;
    }
    await refreshLibraryData();
    state.section = 'library';
    if (result.imported && result.imported.length) {
      const firstId = result.imported[0].id;
      state.library.activeBookId = null;
      state.library.book = null;
      state.library.tab = 'style';
      render();
      await openBook(firstId);
      toast(`已导入 ${result.imported.length} 本参考小说${result.errors.length ? `，${result.errors.length} 个文件失败` : ''}。`, 'ok');
      if (result.errors.length) {
        for (const error of result.errors.slice(0, 3)) toast(`导入失败：${error.file} — ${error.message}`, 'error');
      }
    } else {
      render();
      if (result.errors.length) {
        for (const error of result.errors.slice(0, 3)) toast(`导入失败：${error.file} — ${error.message}`, 'error');
      } else {
        toast('没有选择文件。', 'warn');
      }
    }
  } catch (error) {
    state.busy = null;
    render();
    toast(cleanError(error), 'error');
  }
}

async function deleteBook() {
  if (state.library.busy) {
    toast('写作语气学习进行中，请先停止或等待完成后再删除。', 'warn');
    return;
  }
  const book = state.library.book;
  if (!book) return;
  const ok = await confirmDialog({
    title: '删除参考书？',
    message: `将把《${book.title}》的参考书文件夹移到系统回收站（包含原文、写作语气档案与档案文件）。已选择使用该语气的作品不会自动改变，之后可在作品里取消勾选或改用其他语气。`,
    confirmText: '移到回收站',
    danger: true,
  });
  if (!ok) return;
  try {
    await api.libraryDelete(book.id);
    state.library.activeBookId = null;
    state.library.book = null;
    state.library.previewChapter = null;
    await refreshLibraryData();
    render();
    toast('参考书已移到系统回收站。', 'ok');
  } catch (error) {
    toast(cleanError(error), 'error');
  }
}

function editBookMeta() {
  if (state.library.busy) {
    toast('写作语气学习进行中，请先停止或等待完成。', 'warn');
    return;
  }
  const book = state.library.book;
  if (!book) return;
  openModal({
    title: '编辑参考书信息',
    body: `<form id="book-meta-form" class="settings-grid" autocomplete="off">
      <label class="field">书名<input id="bm-title" type="text" maxlength="100" value="${esc(book.title)}" /></label>
      <label class="field">作者<input id="bm-author" type="text" maxlength="60" value="${esc(book.author)}" placeholder="可留空" /></label>
      <div class="modal-actions">
        <button type="button" class="btn ghost" id="bm-cancel">取消</button>
        <button type="submit" class="btn primary">保存</button>
      </div>
    </form>`,
    onMount(modal, close) {
      modal.querySelector('#bm-cancel').addEventListener('click', close);
      modal.querySelector('#book-meta-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const title = modal.querySelector('#bm-title').value.trim();
        const author = modal.querySelector('#bm-author').value.trim();
        if (!title) {
          toast('书名不能为空。', 'warn');
          return;
        }
        try {
          const saved = await api.libraryUpdateMeta({ id: book.id, title, author });
          state.library.book = saved;
          updateBookSummaryFromBook(saved);
          close();
          render();
          toast('参考书信息已保存。', 'ok');
        } catch (error) {
          toast(cleanError(error), 'error');
        }
      });
    },
  });
}

async function loadPreviewChapter(number) {
  const book = state.library.book;
  if (!book) return;
  state.library.previewLoading = true;
  if (state.section === 'library') render();
  try {
    const chapter = await api.libraryReadChapter(book.id, Number(number));
    state.library.previewChapter = chapter;
  } catch (error) {
    toast(cleanError(error), 'error');
  } finally {
    state.library.previewLoading = false;
    if (state.section === 'library') render();
  }
}

async function openLibraryTab(tab) {
  const lib = state.library;
  if (!lib.book) return;
  if (!['style', 'chapters'].includes(tab)) return;
  lib.tab = tab;
  if (tab === 'chapters' && !lib.previewChapter && !lib.previewLoading) {
    await loadPreviewChapter(1);
    return;
  }
  render();
}

function scheduleLibrarySave() {
  if (!state.library.book) return;
  state.library.saveRev += 1;
  clearTimeout(state.library.saveTimer);
  state.library.saveTimer = setTimeout(() => {
    saveStyleProfileNow().catch(() => {});
  }, 650);
}

async function saveStyleProfileNow() {
  const book = state.library.book;
  if (!book) return null;
  clearTimeout(state.library.saveTimer);
  state.library.saveTimer = null;
  const rev = state.library.saveRev;
  try {
    const saved = await api.librarySaveAnalysis(book.id, JSON.parse(JSON.stringify(book.analysis)));
    if (state.library.book && state.library.book.id === book.id) {
      if (state.library.saveRev === rev) {
        state.library.book.analysis = saved.analysis;
        state.library.book.updatedAt = saved.updatedAt;
      } else if (saved && saved.analysis) {
        // 保存期间又有新输入：保留本地文本，仅同步状态/时间
        state.library.book.analysis.status = saved.analysis.status;
        state.library.book.analysis.updatedAt = saved.analysis.updatedAt;
      }
      updateBookSummaryFromBook(state.library.book);
    }
    renderSidebar();
    refreshStyleProfiles().catch(() => {});
    return saved;
  } catch (error) {
    toast(`保存写作语气失败：${cleanError(error)}`, 'error');
    throw error;
  }
}

async function refreshStyleProfiles() {
  const styles = await api.libraryListStyles();
  state.styleProfiles = Array.isArray(styles) ? styles : [];
  renderSidebar();
}

function analysisCancelledError() {
  const error = new Error('已停止分析');
  error.name = 'AnalysisCancelled';
  return error;
}

async function analysisAI(messages, options = {}) {
  const streamId = newStreamId();
  state.library.currentStreamId = streamId;
  try {
    const result = await requestAI({ messages, temperature: options.temperature, streamId, task: options.task || 'style', allowAborted: true });
    if (result && result.aborted) throw analysisCancelledError();
    return result;
  } finally {
    if (state.library.currentStreamId === streamId) state.library.currentStreamId = null;
  }
}

function stopBookAnalysis() {
  const lib = state.library;
  if (!lib.busy) return;
  lib.cancelRequested = true;
  if (lib.currentStreamId) {
    try { api.aiAbort(lib.currentStreamId); } catch { /* ignore */ }
  }
  lib.progress = { ...(lib.progress || { label: '' }), label: '正在停止写作语气学习…' };
  paintLibrary();
  toast('正在停止学习…', 'warn');
}

/**
 * 精简版拆书：只读取前 10 章，只学习写作语气（单次 AI 调用）。
 * 不做大纲/线索/人物分析，避免复杂 JSON 流水线出错。
 */
async function learnBookStyle() {
  const lib = state.library;
  if (lib.busy) return;
  if (!ensureApiConfig('style')) return;
  const book = lib.book;
  if (!book) return;
  const customSample = String((book.analysis && book.analysis.sampleOverride) || '').trim();
  let sample;
  if (customSample) {
    sample = { sample: customSample.slice(0, 20000), sampledChapterCount: 0, sampleChars: Math.min(customSample.length, 20000), totalChars: customSample.length, chapters: [] };
  } else {
    try {
      sample = await api.libraryGetStyleSample(book.id);
    } catch (error) {
      toast(`读取前 10 章样本失败：${cleanError(error)}`, 'error');
      return;
    }
  }
  const focus = Array.isArray(book.analysis && book.analysis.styleFocus) && book.analysis.styleFocus.length
    ? book.analysis.styleFocus
    : ['narration', 'dialogue', 'rhythm'];
  const focusLabels = { narration: '叙述语气与描写', dialogue: '对白与人物语言', rhythm: '句式与节奏' };
  const focusText = focus.map((f) => focusLabels[f] || f).join('、');
  const hadStyle = Boolean(book.analysis && book.analysis.styleProfile);
  const ok = await confirmDialog({
    title: hadStyle ? '重新学习写作语气？' : '学习写作语气',
    message: `${customSample ? '将使用你提供的自定义样本' : `将只读取《${book.title}》前 ${sample.sampledChapterCount} 章正文（每章截取开头与结尾，样本约 ${fmtWords(sample.sampleChars)} 字）`}，只分析作者的写作语气、句式、用词、对话和描写方式，不分析大纲、线索或剧情。\n\n本次学习重点：${focusText}。\n只会调用一次 AI（消耗 API 额度）。${hadStyle ? '重新学习会覆盖当前的写作语气档案。' : ''}`,
    confirmText: '开始学习',
    cancelText: '取消',
  });
  if (!ok) return;
  lib.busy = true;
  lib.cancelRequested = false;
  lib.currentStreamId = null;
  lib.progress = { label: customSample ? 'AI 正在阅读自定义样本并学习写作语气…' : `AI 正在阅读前 ${sample.sampledChapterCount} 章并学习写作语气…`, done: 0, total: 1 };
  if (state.section === 'library') render(); else renderSidebar();
  try {
    const messages = Analysis.buildStyleAnalysisMessages({
      title: book.title,
      author: book.author,
      sample: sample.sample,
      chapterCount: sample.sampledChapterCount,
      focus,
      custom: Boolean(customSample),
    });
    const result = await analysisAI(messages);
    if (lib.cancelRequested) throw analysisCancelledError();
    const profile = Analysis.parseStyleProfile(result && result.text);
    if (!profile) throw new Error('AI 没有返回可用的写作语气结果，请重试或更换模型。');
    const saved = await api.librarySaveAnalysis(book.id, {
      styleProfile: profile,
      styleFocus: focus,
      sampleOverride: customSample,
      sampleMeta: {
        chapterCount: customSample ? 0 : book.chapterCount,
        sampledChapterCount: sample.sampledChapterCount,
        sampleChars: sample.sampleChars,
        totalChars: sample.totalChars,
        chapters: sample.chapters,
      },
      completedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    if (state.library.book && state.library.book.id === book.id) {
      state.library.book.analysis = saved.analysis;
      state.library.book.updatedAt = saved.updatedAt;
      updateBookSummaryFromBook(state.library.book);
    }
    await refreshStyleProfiles();
    toast('写作语气已学习完成。到作品页点「写作语气」即可选择应用。', 'ok');
  } catch (error) {
    if (error && error.name === 'AnalysisCancelled') {
      toast('已停止学习，本次结果未保存。', 'warn');
    } else {
      toast(`学习写作语气失败：${cleanError(error)}`, 'error');
    }
  } finally {
    lib.busy = false;
    lib.progress = null;
    lib.cancelRequested = false;
    lib.currentStreamId = null;
    if (state.section === 'library') render(); else renderSidebar();
  }
}

