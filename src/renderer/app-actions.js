/* ========================================================================
 * 写作语气选择 / 记忆库 / 审稿 / 写前简报 / 历史与备份
 * ===================================================================== */
function openStyleCompare() {
  if (isAnyBusy()) return;
  const project = state.project;
  if (!project) return;
  const profiles = state.styleProfiles || [];
  if (profiles.length < 2) {
    toast('至少需要两个已学习语气的参考书档案，才能做 A/B 对比。请先到「拆书学习」学习两本书的写作语气。', 'warn');
    return;
  }
  const chapter = selectedWorkingChapter() || selectedChapter();
  const defaultText = String((chapter && (chapter.draft || chapter.content)) || '').trim();
  const profileOptions = (selectedId) => profiles.map((p) => `<option value="${esc(p.id)}" ${p.id === selectedId ? 'selected' : ''}>${esc(p.title)}${p.styleName ? ` · ${esc(p.styleName)}` : ''}</option>`).join('');
  const refs = Array.isArray(project.styleRefs) ? project.styleRefs : [];
  const defaultA = profiles.some((p) => p.id === refs[0]) ? refs[0] : profiles[0].id;
  const defaultB = (profiles.find((p) => refs[1] && p.id === refs[1] && p.id !== defaultA) || profiles.find((p) => p.id !== defaultA) || profiles[1]).id;
  const body = `<form id="style-compare-form">
    <p class="muted">用两个已学习的写作语气档案改写同一段文字，方便直接比较差异。只改语气和写法，不改事实与情节。</p>
    <div class="field-grid-2">
      <label class="field">文风 A<select id="style-compare-a">${profileOptions(defaultA)}</select></label>
      <label class="field">文风 B<select id="style-compare-b">${profileOptions(defaultB)}</select></label>
    </div>
    <label class="field">参考强度
      <select id="style-compare-strength">
        <option value="light">轻</option>
        <option value="normal" selected>正常</option>
        <option value="strong">强</option>
      </select>
    </label>
    <label class="field">对比文本（默认取当前选中章节的草稿 / 正文，可自行修改）
      <textarea id="style-compare-text" class="outline-mini-editor" rows="9" placeholder="粘贴要对比的段落……" spellcheck="false">${esc(defaultText.slice(0, 6000))}</textarea>
    </label>
    <div class="modal-actions">
      <button class="btn ghost" type="button" id="style-compare-cancel">取消</button>
      <button class="btn primary" type="submit">生成 A/B 对比</button>
    </div>
  </form>`;
  openModal({
    title: '文风 A/B 对比',
    body,
    size: 'wide',
    onMount(modal, close) {
      modal.querySelector('#style-compare-cancel')?.addEventListener('click', close);
      modal.querySelector('#style-compare-form')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const a = modal.querySelector('#style-compare-a')?.value;
        const b = modal.querySelector('#style-compare-b')?.value;
        const strength = modal.querySelector('#style-compare-strength')?.value || 'normal';
        const text = String(modal.querySelector('#style-compare-text')?.value || '').trim();
        if (!text) { toast('请填写要对比的文本。', 'warn'); return; }
        if (a === b) { toast('文风 A 和文风 B 请选择不同档案。', 'warn'); return; }
        if (text.length > 12000) { toast('对比文本太长，请控制在 12000 字以内。', 'warn'); return; }
        close();
        await runStyleCompare({ a, b, strength, text });
      });
    },
  });
}

async function runStyleCompare(options) {
  if (isAnyBusy()) return;
  if (!ensureApiConfig('writing')) return;
  const project = state.project;
  if (!project) return;
  const profiles = state.styleProfiles || [];
  const profileA = profiles.find((p) => p.id === options.a);
  const profileB = profiles.find((p) => p.id === options.b);
  if (!profileA || !profileB) { toast('找不到选择的文风档案，请重新选择。', 'warn'); return; }
  const buildMessages = (profile) => {
    const styleName = `${profile.title || '参考文风'}${profile.styleName ? ` · ${profile.styleName}` : ''}`;
    const instruction = Core.buildStyleInstruction([{ styleName, stylePrompt: profile.stylePrompt }], { strength: options.strength, maxProfiles: 1 });
    return [
      { role: 'system', content: `你是一名小说文字编辑。请用指定的参考文风改写用户的片段：只调整叙述语气、句式、节奏和用词，不改变事实、人物、情节和对白信息；不要添加标题、解释或前后缀，直接输出改写后的正文。\n\n${instruction}` },
      { role: 'user', content: `【待改写片段】\n${options.text}` },
    ];
  };
  state.busy = 'AI 正在生成文风 A/B 对比…';
  render();
  let cancelled = false;
  let currentStreamId = null;
  state.busyCancel = () => {
    cancelled = true;
    if (currentStreamId) { try { api.aiAbort(currentStreamId); } catch { /* ignore */ } }
    toast('正在停止文风对比…', '');
  };
  let resultA = '';
  let resultB = '';
  try {
    currentStreamId = newStreamId();
    state.busyStreamId = currentStreamId;
    const a = await requestAI({ messages: buildMessages(profileA), temperature: 0.6, task: 'writing', streamId: currentStreamId, allowAborted: true });
    if (!cancelled && a && !a.aborted) resultA = String(a.text || '').trim();
    if (resultA && !cancelled) {
      currentStreamId = newStreamId();
      state.busyStreamId = currentStreamId;
      const b = await requestAI({ messages: buildMessages(profileB), temperature: 0.6, task: 'writing', streamId: currentStreamId, allowAborted: true });
      if (!cancelled && b && !b.aborted) resultB = String(b.text || '').trim();
    }
    if (cancelled) toast('已停止文风对比。', 'warn');
    else if (!resultA || !resultB) throw new Error('AI 没有返回完整的 A/B 对比结果，请重试。');
  } catch (error) {
    toast(`文风对比失败：${cleanError(error)}`, 'error');
  } finally {
    state.busy = null;
    state.busyCancel = null;
    state.busyStreamId = null;
    if (state.project === project) render();
  }
  if (!cancelled && resultA && resultB) {
    const body = `<div class="style-compare-grid">
        <section><h3>文风 A：${esc(profileA.title)}${profileA.styleName ? ` · ${esc(profileA.styleName)}` : ''}</h3><div class="style-compare-result">${esc(resultA)}</div></section>
        <section><h3>文风 B：${esc(profileB.title)}${profileB.styleName ? ` · ${esc(profileB.styleName)}` : ''}</h3><div class="style-compare-result">${esc(resultB)}</div></section>
      </div>
      <p class="action-hint">这是同一段文字在两种参考文风下的改写结果，不会自动覆盖当前章节正文。</p>
      <div class="modal-actions"><button class="btn primary" type="button" id="style-compare-close">关闭</button></div>`;
    openModal({
      title: '文风 A/B 对比结果',
      body,
      size: 'wide',
      onMount(modal, close) {
        modal.querySelector('#style-compare-close')?.addEventListener('click', close);
      },
    });
  }
}

function openStyleSelector(target = 'project') {
  if (!state.project) return;
  if (isAnyBusy()) {
    toast('正在生成内容，请先停止或等待完成后再调整写作语气。', 'warn');
    return;
  }
  const project = state.project;
  const chapter = target === 'chapter' ? selectedWorkingChapter() : null;
  if (target === 'chapter' && !chapter) {
    toast('只能给当前正在创作的章节单独设置写作语气。', 'warn');
    return;
  }
  const profiles = state.styleProfiles || [];
  const useDefault = Boolean(chapter && !(chapter.styleRefs && chapter.styleRefs.length) && !chapter.styleStrength);
  const selected = new Set(Array.isArray(chapter && chapter.styleRefs && chapter.styleRefs.length ? chapter.styleRefs : project.styleRefs) ? (chapter && chapter.styleRefs && chapter.styleRefs.length ? chapter.styleRefs : project.styleRefs) : []);
  const missing = Array.from(selected).filter((id) => !profiles.some((p) => p.id === id));
  const strength = chapter ? (chapter.styleStrength || project.styleStrength || 'normal') : (project.styleStrength || 'normal');
  const listHtml = profiles.length
    ? `<div class="style-selector-list">${profiles.map((p) => `<label class="style-selector-item">
        <input type="checkbox" class="style-ref-check" value="${esc(p.id)}" ${selected.has(p.id) ? 'checked' : ''} />
        <span class="style-selector-main"><b>${esc(p.title)}${p.styleName ? ` · ${esc(p.styleName)}` : ''}</b><span class="muted">${esc(p.summary || '')}</span></span>
      </label>`).join('')}</div>`
    : '<div class="empty-state"><p>还没有学习过写作语气。请先到「拆书学习」导入一本参考书并学习写作语气。</p></div>';
  const body = `<form id="style-selector-form">
    <p class="muted">${chapter ? `为第 ${chapter.number} 章单独指定写作语气；不勾选「沿用作品默认」时，本章的大纲以外的写作请求会优先使用这里的设置。` : '勾选要在本书大纲、细纲、正文与续写中参考的写作语气。建议一次只选 1 个；最多 3 个会真正发送给 AI。AI 只模仿语言风格，不照抄参考书原句、人物、设定或情节。所选参考书如果已删除，会自动忽略。'}</p>
    ${chapter ? `<label class="field"><span><input type="checkbox" id="chapter-style-use-default" ${useDefault ? 'checked' : ''} /> 沿用作品默认（保存时不使用本章专属设置）</span></label>` : ''}
    <label class="field">参考强度
      <select id="style-strength-select">
        <option value="light" ${strength === 'light' ? 'selected' : ''}>轻：只轻微参考，以你自己的表达为主</option>
        <option value="normal" ${strength === 'normal' ? 'selected' : ''}>正常：自然吸收语气与节奏</option>
        <option value="strong" ${strength === 'strong' ? 'selected' : ''}>强：重点贴近这种语气与节奏</option>
      </select>
    </label>
    <div class="${chapter ? 'style-selector-body' : ''}">${listHtml}</div>
    ${missing.length ? `<div class="banner warn"><span>有 ${missing.length} 个已选参考书已从参考书库删除，将被忽略。</span></div>` : ''}
    <div class="modal-actions">
      <button type="button" class="btn ghost" id="style-goto-library">去拆书学习</button>
      <span class="spacer"></span>
      <button type="button" class="btn ghost" id="style-cancel">取消</button>
      <button type="submit" class="btn primary">保存</button>
    </div>
  </form>`;
  openModal({
    title: chapter ? `第 ${chapter.number} 章 · 写作语气` : '写作语气参考',
    body,
    size: 'wide',
    onMount(modal, close) {
      const defaultCheck = modal.querySelector('#chapter-style-use-default');
      const syncDefault = () => {
        if (!chapter) return;
        modal.querySelectorAll('.style-ref-check').forEach((i) => { i.disabled = Boolean(defaultCheck && defaultCheck.checked); });
        const sel = modal.querySelector('#style-strength-select');
        if (sel) sel.disabled = Boolean(defaultCheck && defaultCheck.checked);
      };
      if (defaultCheck) defaultCheck.addEventListener('change', syncDefault);
      syncDefault();
      modal.querySelector('#style-cancel').addEventListener('click', close);
      modal.querySelector('#style-goto-library').addEventListener('click', () => {
        close();
        switchSection('library');
      });
      modal.querySelector('#style-selector-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const chosenStrength = modal.querySelector('#style-strength-select')?.value || 'normal';
        const refs = Array.from(modal.querySelectorAll('.style-ref-check:checked')).map((i) => i.value);
        if (chapter) {
          if (defaultCheck && defaultCheck.checked) {
            chapter.styleRefs = [];
            chapter.styleStrength = null;
          } else {
            chapter.styleRefs = refs;
            chapter.styleStrength = chosenStrength;
          }
          chapter.updatedAt = nowIso();
          scheduleSave();
          close();
          render();
          toast(defaultCheck && defaultCheck.checked ? '本章已改为沿用作品默认写作语气。' : '已保存本章专属写作语气。', 'ok');
          return;
        }
        project.styleRefs = refs;
        project.styleStrength = chosenStrength;
        scheduleSave();
        close();
        render();
        toast(project.styleRefs.length ? `已启用 ${project.styleRefs.length} 个写作语气参考（强度：${styleStrengthLabel(chosenStrength)}）。` : '已取消全部写作语气参考。', 'ok');
      });
    },
  });
}

function mergeMemoryCards(current, incoming, keyField) {
  const out = Array.isArray(current) ? current.slice() : [];
  const findIndex = (item) => out.findIndex((x) => String(x && x[keyField]) === String(item && item[keyField]));
  for (const item of Array.isArray(incoming) ? incoming : []) {
    const idx = findIndex(item);
    const updatedAt = item.updatedAt || nowIso();
    if (idx >= 0) out[idx] = { ...out[idx], ...item, updatedAt };
    else out.push({ ...item, updatedAt });
  }
  return out;
}

function memoryHistorySnapshot(project, label) {
  const memory = (project && project.memory) || {};
  const clone = (value) => {
    try { return JSON.parse(JSON.stringify(Array.isArray(value) ? value : [])); } catch { return []; }
  };
  return {
    id: newId(),
    label,
    text: String(memory.text || ''),
    characters: clone(memory.characters),
    foreshadowing: clone(memory.foreshadowing),
    voiceCards: clone(memory.voiceCards),
    createdAt: nowIso(),
  };
}

function pushMemoryHistory(project, label) {
  if (!project || !project.memory) return;
  const snap = memoryHistorySnapshot(project, label);
  if (!snap.text.trim() && !snap.characters.length && !snap.foreshadowing.length && !snap.voiceCards.length) return;
  project.memory.history = [
    ...(Array.isArray(project.memory.history) ? project.memory.history : []),
    snap,
  ].slice(-30);
}

async function acceptMemoryPending() {
  if (isAnyBusy()) return;
  const project = state.project;
  if (!project || !project.memory || !project.memory.pending) return;
  const memory = project.memory;
  const pending = memory.pending;
  pushMemoryHistory(project, '采纳记忆更新前');
  const applyText = document.getElementById('memory-pending-apply-text')?.checked || !pending.text;
  const selected = (kind) => new Set(Array.from(document.querySelectorAll(`[data-pending-card="${kind}"]:checked`)).map((el) => Number(el.dataset.pendingIndex)).filter(Number.isFinite));
  const characters = selected('characters');
  const foreshadowing = selected('foreshadowing');
  const voiceCards = selected('voiceCards');
  if (applyText && pending.text) memory.text = String(document.getElementById('memory-pending-editor')?.value ?? pending.text);
  memory.characters = mergeMemoryCards(memory.characters, (pending.characters || []).filter((_, i) => characters.has(i)), 'name');
  memory.foreshadowing = mergeMemoryCards(memory.foreshadowing, (pending.foreshadowing || []).filter((_, i) => foreshadowing.has(i)), 'title');
  memory.voiceCards = mergeMemoryCards(memory.voiceCards, (pending.voiceCards || []).filter((_, i) => voiceCards.has(i)), 'character');
  memory.updatedAt = nowIso();
  memory.pending = null;
  await enqueueSave({ mirror: true }).catch(() => {});
  render();
  toast('已采纳所选的记忆库更新。', 'ok');
}

async function discardMemoryPending() {
  if (isAnyBusy()) return;
  const project = state.project;
  if (!project || !project.memory || !project.memory.pending) return;
  project.memory.pending = null;
  await enqueueSave({ mirror: false }).catch(() => {});
  render();
  toast('已放弃本次记忆库更新建议。', 'ok');
}

function openPrewriteBriefing() {
  const project = state.project;
  if (!project) return;
  if (isAnyBusy()) {
    toast('正在生成内容，请稍后再查看写前简报。', 'warn');
    return;
  }
  const chapter = selectedWorkingChapter() || selectedChapter();
  if (!chapter) return;
  if (!project.context) project.context = { pinnedChapters: [], excludedChapters: [] };
  const approved = chaptersOf(project).filter((c) => c.status === 'approved' && Number(c.number) !== Number(chapter.number));
  const buildBody = () => {
    const request = buildChapterRequest(project, chapter, 'draft', {});
    const user = String((request.messages.find((m) => m.role === 'user') || {}).content || '');
    const pinned = new Set(project.context.pinnedChapters || []);
    const excluded = new Set(project.context.excludedChapters || []);
    const chapterRows = approved.length
      ? approved.map((c) => `<div class="context-chapter-row">
          <span class="ctx-chapter-title">${esc(Core.chapterTitleLabel(c))}</span>
          <span class="ctx-chapter-actions">
            <button class="btn small ${pinned.has(Number(c.number)) ? 'primary' : 'ghost'}" data-brief-context="pin" data-brief-chapter="${c.number}" type="button">${pinned.has(Number(c.number)) ? '已置顶' : '置顶'}</button>
            <button class="btn small ${excluded.has(Number(c.number)) ? 'danger' : 'ghost'}" data-brief-context="exclude" data-brief-chapter="${c.number}" type="button">${excluded.has(Number(c.number)) ? '已排除' : '排除'}</button>
          </span>
        </div>`).join('')
      : '<div class="muted">还没有其他已批准章节可供检索。</div>';
    return `<p class="muted">下面是生成第 ${String(chapter.number)} 章正文时实际发送给 AI 的内容（系统提示词不在此显示）。你的 AI 平台上下文窗口有限时，系统会优先保留核心内容，并自动精简记忆、文风、前文检索和前情提要。</p>
      ${contextUsageHtml(request)}
      <div class="context-controls">
        <div class="context-controls-head"><b>手动置顶 / 排除章节（影响前文检索）</b><span class="muted">置顶章节一定会被带入；排除章节不会参与检索</span></div>
        ${chapterRows}
      </div>
      <pre class="briefing-pre">${esc(user)}</pre>
      <div class="modal-actions"><button type="button" class="btn primary" id="briefing-close">知道了</button></div>`;
  };
  openModal({
    title: `第 ${chapter.number} 章 · 写前简报`,
    body: `<div id="briefing-body">${buildBody()}</div>`,
    size: 'wide',
    onMount(modal, close) {
      modal.addEventListener('click', async (event) => {
        const closeBtn = event.target.closest('#briefing-close');
        if (closeBtn) { close(); return; }
        const btn = event.target.closest('[data-brief-context]');
        if (!btn) return;
        const num = Number(btn.dataset.briefChapter);
        const kind = btn.dataset.briefContext;
        if (!num) return;
        const set = (name) => new Set((project.context[name] || []).map(Number));
        const pinnedSet = set('pinnedChapters');
        const excludedSet = set('excludedChapters');
        if (kind === 'pin') {
          if (pinnedSet.has(num)) pinnedSet.delete(num);
          else { pinnedSet.add(num); excludedSet.delete(num); }
        } else {
          if (excludedSet.has(num)) excludedSet.delete(num);
          else { excludedSet.add(num); pinnedSet.delete(num); }
        }
        project.context.pinnedChapters = Array.from(pinnedSet).sort((a, b) => a - b);
        project.context.excludedChapters = Array.from(excludedSet).sort((a, b) => a - b);
        await enqueueSave({ mirror: false }).catch(() => {});
        const bodyEl = modal.querySelector('#briefing-body');
        if (bodyEl) bodyEl.innerHTML = buildBody();
        toast('已更新检索章节设置，写前简报已刷新。', 'ok');
      });
    },
  });
}

async function reviewCurrentChapter() {
  if (isAnyBusy()) return;
  if (!ensureApiConfig('analysis')) return;
  const project = state.project;
  if (!project) return;
  const chapter = selectedWorkingChapter();
  if (!chapter || !String(chapter.draft || '').trim()) {
    toast('本章还没有草稿，先写或生成草稿后再审稿。', 'warn');
    return;
  }
  const snapshot = chapter.draft;
  state.busy = 'AI 正在审稿，请稍候…';
  render();
  try {
    const retrieval = Core.retrieveRelevantPassages(project, chapter.number, { maxChars: 2000 }).text;
    const result = await requestAI({
      messages: Core.buildReviewMessages(project, chapter.number, { draft: snapshot, retrieval }),
      temperature: 0.2,
      task: 'analysis',
    });
    if (chapter.draft !== snapshot) {
      toast('审稿期间草稿发生了变化，本次结果已丢弃，请重新审稿。', 'warn');
      return;
    }
    const review = Core.parseReview(result && result.text);
    if (!review) throw new Error('AI 没有返回审稿结果，请重试或更换模型。');
    chapter.review = { ...review, createdAt: nowIso() };
    chapter.updatedAt = nowIso();
    await enqueueSave({ mirror: false }).catch(() => {});
    toast(review.issues.length ? `审稿完成，发现 ${review.issues.length} 个问题。` : '审稿完成，未发现明显问题。', review.issues.length ? 'warn' : 'ok');
  } catch (error) {
    if (error && error.name === 'AICancelled') { toast('已停止审稿。', 'warn'); return; }
    toast(`审稿失败：${cleanError(error)}`, 'error');
  } finally {
    state.busy = null;
    if (state.project === project) render();
  }
}

async function toneReviewCurrentChapter() {
  if (isAnyBusy()) return;
  if (!ensureApiConfig('analysis')) return;
  const project = state.project;
  if (!project) return;
  const chapter = selectedWorkingChapter();
  if (!chapter || !String(chapter.draft || '').trim()) {
    toast('本章还没有草稿，先写或生成草稿后再做 AI 腔检测。', 'warn');
    return;
  }
  const snapshot = chapter.draft;
  state.busy = 'AI 正在检查 AI 腔与真人感，请稍候…';
  render();
  try {
    const result = await requestAI({
      messages: Core.buildToneReviewMessages(project, chapter.number, { draft: snapshot, style: stylePromptText(project, chapter) }),
      temperature: 0.2,
      task: 'analysis',
    });
    if (chapter.draft !== snapshot) {
      toast('检测期间草稿发生了变化，本次结果已丢弃。', 'warn');
      return;
    }
    const review = Core.parseReview(result && result.text);
    if (!review) throw new Error('AI 没有返回 AI 腔检测结果，请重试。');
    chapter.toneReview = { ...review, createdAt: nowIso() };
    chapter.updatedAt = nowIso();
    await enqueueSave({ mirror: false }).catch(() => {});
    toast(review.issues.length ? `AI 腔检测完成，发现 ${review.issues.length} 处。` : 'AI 腔检测完成，未发现明显问题。', review.issues.length ? 'warn' : 'ok');
  } catch (error) {
    if (error && error.name === 'AICancelled') { toast('已停止 AI 腔检测。', 'warn'); return; }
    toast(`AI 腔检测失败：${cleanError(error)}`, 'error');
  } finally {
    state.busy = null;
    if (state.project === project) render();
  }
}

async function applyReviewIssue(kind, index) {
  if (isAnyBusy()) return;
  if (!ensureApiConfig('writing')) return;
  const project = state.project;
  if (!project) return;
  const chapter = selectedWorkingChapter();
  if (!chapter || !String(chapter.draft || '').trim()) return;
  const report = kind === 'tone' ? chapter.toneReview : chapter.review;
  const issue = report && Array.isArray(report.issues) ? report.issues[index] : null;
  if (!issue) return;
  const snapshot = chapter.draft;
  state.busy = 'AI 正在按这条建议做局部修改…';
  render();
  try {
    const result = await requestAI({
      messages: Core.buildReviewFixMessages(project, chapter.number, issue, { draft: snapshot }),
      temperature: 0.3,
      task: 'writing',
    });
    if (chapter.draft !== snapshot) {
      toast('草稿在修改期间发生变化，结果已丢弃。', 'warn');
      return;
    }
    const fix = Core.parseReviewFix(result && result.text);
    if (!fix || !fix.original || !fix.revised) {
      toast(`AI 没有返回可替换的片段${fix && fix.note ? `：${fix.note}` : '。'}请手动修改，或使用「按审稿意见重写」。`, 'warn');
      return;
    }
    const at = snapshot.indexOf(fix.original);
    if (at < 0) {
      toast('AI 返回的原文片段在当前草稿中找不到，请重新尝试或手动修改。', 'warn');
      return;
    }
    const revised = snapshot.slice(0, at) + fix.revised + snapshot.slice(at + fix.original.length);
    chapter.history = [
      ...(Array.isArray(chapter.history) ? chapter.history : []),
      { id: newId(), label: '局部修改前', content: snapshot, createdAt: nowIso() },
    ].slice(-10);
    chapter.draft = revised;
    chapter.status = 'draft';
    chapter.review = null;
   chapter.toneReview = null; chapter.toneReview = null;
    chapter.updatedAt = nowIso();
    await enqueueSave({ mirror: false }).catch(() => {});
    toast(fix.note ? `已应用修改：${fix.note}` : '已应用局部修改，请检查。', 'ok');
  } catch (error) {
    if (error && error.name === 'AICancelled') { toast('已停止局部修改。', 'warn'); return; }
    toast(`局部修改失败：${cleanError(error)}`, 'error');
  } finally {
    state.busy = null;
    if (state.project === project) render();
  }
}

async function rewriteByReview() {
  const project = state.project;
  const chapter = selectedWorkingChapter();
  if (!project || !chapter || !chapter.review) return;
  const review = chapter.review;
  const issues = Array.isArray(review.issues) ? review.issues : [];
  if (!issues.length) {
    toast('当前审稿没有发现问题，可以直接继续写或批准。', 'warn');
    return;
  }
  const note = `请根据以下审稿意见修改本章草稿，保留原有情节骨架，逐条解决：\n${review.summary ? `总体判断：${review.summary}\n` : ''}${issues.map((i, n) => `${n + 1}. [${i.location || i.type || '问题'}] ${i.problem || ''}${i.suggestion ? `\n   建议：${i.suggestion}` : ''}`).join('\n')}`;
  const ta = document.getElementById('revise-note');
  if (ta) ta.value = note;
  await runDraft('generate');
}

async function bookAudit() {
  if (isAnyBusy()) return;
  if (!ensureApiConfig('analysis')) return;
  const project = state.project;
  if (!project) return;
  const approved = chaptersOf(project).filter((c) => c.status === 'approved');
  if (!approved.length) {
    toast('还没有已批准章节，无法做全书体检。', 'warn');
    return;
  }
  const ok = await confirmDialog({
    title: '开始全书体检？',
    message: `将依据已确认大纲、记忆库、人物/伏笔/口吻卡和最近 80 章已批准章节摘要检查跨章问题。\n\n${aiCallEstimateText(1)}`,
    confirmText: '开始体检',
  });
  if (!ok) return;
  state.busy = 'AI 正在做全书连续性体检，请稍候…';
  render();
  try {
    const result = await requestAI({ messages: Core.buildBookAuditMessages(project), temperature: 0.2, task: 'analysis' });
    const report = Core.parseReview(result && result.text);
    if (!report) throw new Error('AI 没有返回体检报告，请重试。');
    const issues = Array.isArray(report.issues) ? report.issues : [];
    const sevLabel = { high: '严重', medium: '中等', low: '轻微' };
    const body = `<p class="review-summary">${esc(report.summary || '')}</p>
      <p class="muted">体检依据：已确认大纲、记忆库、人物/伏笔/口吻卡和最近 80 章已批准章节摘要。</p>
      ${issues.length ? `<div class="review-issues">${issues.map((issue) => `<div class="review-issue sev-${esc(issue.severity)}">
        <div class="review-issue-head"><span class="pill ${issue.severity === 'high' ? 'danger' : issue.severity === 'medium' ? 'draft' : 'locked'}">${sevLabel[issue.severity] || '提示'}</span><b>${esc(issue.type || '问题')}</b>${issue.location ? `<span class="muted">${esc(issue.location)}</span>` : ''}</div>
        ${issue.quote ? `<blockquote class="review-quote">${esc(issue.quote)}</blockquote>` : ''}${issue.problem ? `<div><b>问题：</b>${esc(issue.problem)}</div>` : ''}${issue.suggestion ? `<div><b>建议：</b>${esc(issue.suggestion)}</div>` : ''}
      </div>`).join('')}</div>` : '<div class="empty-state"><div class="big">没有发现跨章节矛盾</div><p>可以继续写作；若后续新增章节，建议再次体检。</p></div>'}
      <div class="modal-actions"><button class="btn primary" type="button" id="audit-close">知道了</button></div>`;
    openModal({ title: '全书体检报告', body, size: 'wide', onMount(modal, close) { modal.querySelector('#audit-close')?.addEventListener('click', close); } });
  } catch (error) {
    if (error && error.name === 'AICancelled') { toast('已停止全书体检。', 'warn'); return; }
    toast(`全书体检失败：${cleanError(error)}`, 'error');
  } finally {
    state.busy = null;
    if (state.project === project) render();
  }
}

async function generateVoiceCards() {
  if (isAnyBusy()) return;
  if (!ensureApiConfig('analysis')) return;
  const project = state.project;
  if (!project) return;
  const approved = chaptersOf(project).filter((c) => c.status === 'approved');
  if (!approved.length) {
    toast('还没有已批准章节，无法提炼人物口吻。', 'warn');
    return;
  }
  state.busy = 'AI 正在从已批准章节提炼人物口吻卡，请稍候…';
  render();
  try {
    const result = await requestAI({ messages: Core.buildVoiceCardsMessages(project), temperature: 0.2, task: 'analysis' });
    const parsed = Core.extractJsonObject(result && result.text);
    const voiceCards = Core.normalizeVoiceCards(parsed && parsed.voiceCards);
    if (!voiceCards.length) throw new Error('AI 没有返回有效的人物口吻卡，请重试。');
    const memory = project.memory;
    if (memory.pending) {
      memory.pending.voiceCards = voiceCards;
      memory.pending.summary = `${memory.pending.summary || ''}（已更新人物口吻卡）`;
    } else {
      memory.pending = {
        text: '',
        summary: 'AI 已从已批准章节提炼人物口吻卡。',
        chapterNumber: 0,
        createdAt: nowIso(),
        characters: [],
        foreshadowing: [],
        voiceCards,
      };
    }
    await enqueueSave({ mirror: false }).catch(() => {});
    render();
    toast(`已提炼 ${voiceCards.length} 个人物口吻卡，请在待确认更新中勾选采纳。`, 'ok');
  } catch (error) {
    if (error && error.name === 'AICancelled') { toast('已停止人物口吻提炼。', 'warn'); return; }
    toast(`人物口吻提炼失败：${cleanError(error)}`, 'error');
  } finally {
    state.busy = null;
    if (state.project === project) render();
  }
}

async function deleteMemoryCard(kind, index) {
  if (isAnyBusy()) return;
  const project = state.project;
  if (!project || !project.memory) return;
  const map = { characters: 'characters', foreshadowing: 'foreshadowing', voiceCards: 'voiceCards' };
  const arr = project.memory[map[kind]];
  if (!Array.isArray(arr) || !arr[index]) return;
  pushMemoryHistory(project, '删除记忆卡前');
  arr.splice(index, 1);
  project.memory.updatedAt = nowIso();
  await enqueueSave({ mirror: false }).catch(() => {});
  render();
  toast('已删除这张记忆卡。', 'ok');
}

function memoryCardFieldConfig(kind) {
  const configs = {
    characters: {
      title: '编辑人物卡',
      fields: [
        { key: 'name', label: '姓名', type: 'text', required: true },
        { key: 'status', label: '当前状态 / 位置 / 伤势 / 知情范围', type: 'textarea' },
        { key: 'goals', label: '当前目标', type: 'textarea' },
        { key: 'relationships', label: '关键关系', type: 'textarea' },
        { key: 'notes', label: '补充说明', type: 'textarea' },
      ],
    },
    foreshadowing: {
      title: '编辑伏笔卡',
      fields: [
        { key: 'title', label: '伏笔名称', type: 'text', required: true },
        { key: 'planted', label: '埋设章节', type: 'text' },
        { key: 'plannedPayoff', label: '计划回收章节', type: 'text' },
        { key: 'status', label: '状态', type: 'select', options: [['unresolved', '未回收'], ['resolved', '已回收'], ['archived', '已归档（不再进入提示词）']] },
        { key: 'notes', label: '说明', type: 'textarea' },
      ],
    },
    voiceCards: {
      title: '编辑人物口吻卡',
      fields: [
        { key: 'character', label: '人物', type: 'text', required: true },
        { key: 'voice', label: '说话方式 / 口吻', type: 'textarea', required: true },
        { key: 'habits', label: '语言习惯 / 口头禅', type: 'textarea' },
        { key: 'example', label: '示例对白', type: 'textarea' },
      ],
    },
  };
  return configs[kind] || null;
}

function editMemoryCard(kind, index) {
  if (isAnyBusy()) return;
  const project = state.project;
  const config = memoryCardFieldConfig(kind);
  if (!project || !config || !project.memory) return;
  const card = (project.memory[kind] || [])[index];
  if (!card) return;
  const fieldHtml = config.fields.map((f) => {
    const value = String(card[f.key] || '');
    if (f.type === 'select') {
      return `<label class="field">${esc(f.label)}<select data-memory-field="${f.key}">${f.options.map(([v, label]) => `<option value="${v}" ${value === v ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></label>`;
    }
    if (f.type === 'textarea') {
      return `<label class="field">${esc(f.label)}${f.required ? ' <span class="optional">必填</span>' : ''}<textarea data-memory-field="${f.key}" rows="3">${esc(value)}</textarea></label>`;
    }
    return `<label class="field">${esc(f.label)}${f.required ? ' <span class="optional">必填</span>' : ''}<input data-memory-field="${f.key}" type="text" maxlength="160" value="${esc(value)}" /></label>`;
  }).join('');
  const body = `<form id="memory-card-form" class="memory-card-edit-form">${fieldHtml}
    <div class="modal-actions">
      <button class="btn ghost" type="button" id="memory-card-cancel">取消</button>
      <button class="btn primary" type="submit">保存卡片</button>
    </div>
  </form>`;
  openModal({
    title: config.title,
    body,
    size: 'wide',
    onMount(modal, close) {
      modal.querySelector('#memory-card-cancel')?.addEventListener('click', close);
      modal.querySelector('#memory-card-form')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const values = {};
        for (const f of config.fields) {
          const el = modal.querySelector(`[data-memory-field="${f.key}"]`);
          const val = String(el ? el.value : '').trim();
          if (f.required && !val) { toast(`${f.label}不能为空。`, 'warn'); return; }
          values[f.key] = val;
        }
        pushMemoryHistory(project, '编辑记忆卡前');
        Object.assign(card, values, { updatedAt: nowIso() });
        project.memory.updatedAt = nowIso();
        await enqueueSave({ mirror: false }).catch(() => {});
        close();
        render();
        toast('记忆卡已更新。', 'ok');
      });
    },
  });
}

function openStoryTimeline() {
  const project = state.project;
  if (!project) return;
  const approved = chaptersOf(project).filter((c) => c.status === 'approved');
  const cards = Core.memoryCards(project);
  const timeline = approved.length
    ? approved.map((c) => `<div class="timeline-item"><b>${esc(Core.chapterTitleLabel(c))}</b><div class="timeline-summary">${esc(String(c.summary || '').trim() || '（暂无摘要）')}</div></div>`).join('')
    : '<div class="muted">还没有已批准章节。</div>';
  const people = cards.characters.length
    ? cards.characters.map((c) => `<div class="timeline-item"><b>${esc(c.name)}</b>${c.status ? `<span class="pill locked">${esc(c.status)}</span>` : ''}<div class="timeline-summary">${esc([c.goals && `目标：${c.goals}`, c.relationships && `关系：${c.relationships}`, c.notes].filter(Boolean).join('；') || '（暂无补充）')}</div></div>`).join('')
    : '<div class="muted">还没有人物卡。</div>';
  const body = `<div class="timeline-grid">
      <section><h3>故事时间线</h3><div class="timeline-list">${timeline}</div></section>
      <section><h3>人物现状与关系</h3><div class="timeline-list">${people}</div></section>
    </div>
    <p class="action-hint">时间线来自已批准章节摘要；人物关系来自记忆库中的人物卡。可以到记忆库编辑人物卡或在章节批准后采纳记忆更新。</p>
    <div class="modal-actions"><button class="btn primary" type="button" id="timeline-close">关闭</button></div>`;
  openModal({
    title: '故事时间线与人物关系',
    body,
    size: 'wide',
    onMount(modal, close) {
      modal.querySelector('#timeline-close')?.addEventListener('click', close);
    },
  });
}

function openMemoryHistory() {
  const project = state.project;
  if (!project || !project.memory) return;
  const history = (Array.isArray(project.memory.history) ? project.memory.history.slice().reverse() : []);
  if (!history.length) {
    toast('还没有记忆历史快照。', 'warn');
    return;
  }
  const body = `<p class="muted">每次采纳记忆更新、编辑或删除记忆卡之前，都会保存一份快照（最多 30 份）。恢复前会先把当前记忆保存一份。</p>
    <div class="history-list">${history.map((h) => `<div class="history-item">
      <div><b>${esc(h.label)}</b><span class="muted"> · ${fmtDateTime(h.createdAt)} · 人物 ${h.characters.length} / 伏笔 ${h.foreshadowing.length} / 口吻 ${h.voiceCards.length}</span><div class="note-preview">${esc(String(h.text || '').slice(0, 220))}</div></div>
      <button class="btn small ghost" data-memory-restore="${esc(h.id)}" type="button">恢复此快照</button>
    </div>`).join('')}</div>
    <div class="modal-actions"><button class="btn primary" type="button" id="memory-history-close">关闭</button></div>`;
  openModal({
    title: '记忆历史',
    body,
    size: 'wide',
    onMount(modal, close) {
      modal.querySelector('#memory-history-close')?.addEventListener('click', close);
      modal.querySelectorAll('[data-memory-restore]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const item = history.find((h) => h.id === btn.dataset.memoryRestore);
          if (!item) return;
          pushMemoryHistory(project, '恢复记忆历史前');
          project.memory.text = item.text;
          project.memory.characters = JSON.parse(JSON.stringify(item.characters || []));
          project.memory.foreshadowing = JSON.parse(JSON.stringify(item.foreshadowing || []));
          project.memory.voiceCards = JSON.parse(JSON.stringify(item.voiceCards || []));
          project.memory.updatedAt = nowIso();
          await enqueueSave({ mirror: false }).catch(() => {});
          close();
          render();
          toast('已恢复记忆历史快照。', 'ok');
        });
      });
    },
  });
}

async function openChapterOptions() {
  if (isAnyBusy()) return;
  if (!ensureApiConfig('planning')) return;
  const project = state.project;
  if (!project) return;
  const chapter = selectedWorkingChapter();
  if (!chapter) {
    toast('只能为当前正在创作的章节设计多方案。', 'warn');
    return;
  }
  state.busy = 'AI 正在为本章设计 3 个走向方案，请稍候…';
  render();
  try {
    const retrieval = Core.retrieveRelevantPassages(project, chapter.number, { maxChars: 2200 }).text;
    const result = await requestAI({
      messages: Core.buildChapterOptionsMessages(project, chapter.number, { style: stylePromptText(project, chapter), retrieval }),
      temperature: 0.8,
      task: 'planning',
    });
    const options = Core.parseChapterOptions(result && result.text);
    if (!options.length) throw new Error('AI 没有返回有效的走向方案，请重试。');
    const body = `<p class="muted">下面是第 ${chapter.number} 章的 ${options.length} 个不同走向。选择一个后会替换当前本章细纲与标题；不会自动写正文。</p>
      <div class="option-list">${options.map((opt, index) => `<div class="option-card">
        <div class="option-title"><b>方案 ${index + 1}${opt.title ? ` · ${esc(opt.title)}` : ''}</b><button class="btn small primary" data-option-index="${index}" type="button">采用此方案</button></div>
        <pre class="option-outline">${esc(opt.outline)}</pre>
      </div>`).join('')}</div>
      <div class="modal-actions"><button class="btn ghost" type="button" id="options-close">取消</button></div>`;
    state.busy = null;
    render();
    openModal({
      title: `第 ${chapter.number} 章 · 多方案`,
      body,
      size: 'wide',
      onMount(modal, close) {
        modal.querySelector('#options-close')?.addEventListener('click', close);
        modal.querySelectorAll('[data-option-index]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const opt = options[Number(btn.dataset.optionIndex)];
            if (!opt) return;
            chapter.title = Core.cleanChapterTitle(opt.title || chapter.title || '', chapter.number);
            chapter.outline = opt.outline;
            chapter.review = null;
           chapter.toneReview = null; chapter.toneReview = null;
            chapter.updatedAt = nowIso();
            await enqueueSave({ mirror: false }).catch(() => {});
            close();
            render();
            toast(`已采用方案 ${Number(btn.dataset.optionIndex) + 1}，可以生成或继续修改本章正文。`, 'ok');
          });
        });
      },
    });
  } catch (error) {
    state.busy = null;
    if (state.project === project) render();
    if (error && error.name === 'AICancelled') { toast('已停止生成多方案。', 'warn'); return; }
    toast(`多方案生成失败：${cleanError(error)}`, 'error');
  }
}

async function sendChatMessage(text) {
  if (isAnyBusy()) return;
  if (!ensureApiConfig('chat')) return;
  const project = state.project;
  if (!project) return;
  const content = String(text || '').trim();
  if (!content) return;
  if (!Array.isArray(project.chat)) project.chat = [];
  const history = project.chat.slice();
  const settings = project.chatSettings || { scope: 'chapter', includeOutline: true, includeDraft: false };
  const focusChapter = settings.scope === 'chapter' ? (selectedChapter() || workingChapterOf(project)) : null;
  const messages = Core.buildChatMessages(project, content, {
    history,
    style: stylePromptText(project, focusChapter),
    chapter: focusChapter,
    includeOutline: settings.includeOutline !== false,
    includeDraft: Boolean(settings.includeDraft),
  });
  const userMsg = { id: newId(), role: 'user', content, createdAt: nowIso() };
  const assistantId = newId();
  const assistantMsg = { id: assistantId, role: 'assistant', content: '', createdAt: nowIso() };
  project.chat.push(userMsg, assistantMsg);
  const streamId = newStreamId();
  let streamed = '';
  state.chatStreamingId = assistantId;
  state.busy = 'AI 正在生成回复…';
  state.busyCancel = () => {
    try { api.aiAbort(streamId); } catch { /* ignore */ }
    toast('正在停止 AI 回复…', '');
  };
  state.busyStreamId = streamId;
  render();
  let failed = false;
  let errorMessage = '';
  try {
    const result = await requestAI({
      messages,
      temperature: 0.7,
      task: 'chat',
      streamId,
      allowAborted: true,
      onDelta: (delta) => {
        streamed += delta;
        assistantMsg.content = streamed;
        const el = document.querySelector(`.chat-msg[data-msg-id="${assistantId}"] .chat-content`);
        if (el) el.textContent = streamed;
        const box = document.querySelector('.chat-messages');
        if (box) box.scrollTop = box.scrollHeight;
      },
    });
    const reply = String((result && result.text) || streamed || '').trim();
    if (!reply) {
      if (result && result.aborted) {
        failed = true;
        errorMessage = '已停止生成';
      } else {
        throw new Error('AI 没有返回内容，请重试。');
      }
    } else {
      assistantMsg.content = reply;
      assistantMsg.createdAt = nowIso();
      await enqueueSave({ mirror: false }).catch(() => {});
      toast(result && result.aborted ? '已停止生成，保留已生成的内容。' : 'AI 已回复，可存入记忆库、大纲、细纲或灵感笔记。', result && result.aborted ? 'warn' : 'ok');
    }
  } catch (error) {
    failed = true;
    errorMessage = cleanError(error);
  } finally {
    state.busy = null;
    state.busyCancel = null;
    state.busyStreamId = null;
    state.chatStreamingId = null;
    if (failed) {
      project.chat = project.chat.filter((m) => m.id !== userMsg.id && m.id !== assistantId);
      if (errorMessage && errorMessage !== '已停止生成') toast(`AI 共创失败：${errorMessage}`, 'error');
      else toast('已停止生成。', 'warn');
    }
    if (state.project === project) {
      render();
      requestAnimationFrame(() => {
        const box = document.querySelector('.chat-messages');
        if (box) box.scrollTop = box.scrollHeight;
      });
      const ta = document.getElementById('chat-input');
      if (ta && failed) ta.value = content;
    }
  }
}

async function saveChatMessage(index, target) {
  if (isAnyBusy()) return;
  const project = state.project;
  if (!project) return;
  const msg = Array.isArray(project.chat) ? project.chat[index] : null;
  if (!msg || msg.role !== 'assistant' || !String(msg.content || '').trim()) return;
  const content = String(msg.content).trim();
  if (target === 'memory') {
    project.memory = project.memory || { text: '', updatedAt: '', pending: null, characters: [], foreshadowing: [], voiceCards: [] };
    pushMemoryHistory(project, 'AI 共创写入记忆前');
    project.memory.text = `${String(project.memory.text || '').trim()}${project.memory.text ? '\n\n' : ''}## AI 共创记录（${fmtDateTime(nowIso())}）\n${content}`.trim();
    project.memory.updatedAt = nowIso();
    await enqueueSave({ mirror: false }).catch(() => {});
    render();
    toast('已存入作品记忆库。', 'ok');
  } else if (target === 'outline') {
    if (project.outline.confirmed) {
      toast('大纲已确认，请先解除确认再添加内容。', 'warn');
      return;
    }
    project.outline.text = `${String(project.outline.text || '').trim()}${project.outline.text ? '\n\n' : ''}【AI 共创补充】\n${content}`.trim();
    project.outline.updatedAt = nowIso();
    await enqueueSave({ mirror: true }).catch(() => {});
    render();
    toast('已加入大纲草稿。', 'ok');
  } else if (target === 'chapter-outline') {
    const chapter = selectedWorkingChapter();
    if (!chapter) {
      toast('当前没有正在创作的章节。', 'warn');
      return;
    }
    chapter.outline = `${String(chapter.outline || '').trim()}${chapter.outline ? '\n\n' : ''}【AI 共创补充】\n${content}`.trim();
    chapter.review = null;
    chapter.toneReview = null;
    chapter.updatedAt = nowIso();
    await enqueueSave({ mirror: false }).catch(() => {});
    render();
    toast(`已加入第 ${chapter.number} 章细纲。`, 'ok');
  } else if (target === 'note') {
    openNoteEditor({ content, title: noteTitleFromContent(content) });
  }
}

function noteTitleFromContent(content) {
  const firstLine = String(content || '').split(/\r?\n/).map((line) => line.trim()).find(Boolean) || '';
  return firstLine.replace(/^[#>*\-\d.\s]+/, '').slice(0, 32) || 'AI 共创灵感';
}

function openNotesModal() {
  const project = state.project;
  if (!project) return;
  const notes = (Array.isArray(project.notes) ? project.notes.slice() : []).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  const body = `<div class="notes-modal-head">
      <button class="btn small primary" id="note-new" type="button">新建笔记</button>
      <span class="muted">共 ${notes.length} 条 · 灵感笔记不会自动进入 AI 提示词</span>
    </div>
    ${notes.length ? `<div class="notes-list">${notes.map((n) => `<div class="note-item">
      <div class="note-item-main"><b>${esc(n.title)}</b><span class="muted"> · ${fmtDateTime(n.updatedAt)}</span><div class="note-preview">${esc(n.content)}</div></div>
      <div class="note-item-actions"><button class="btn small ghost" data-note-edit="${esc(n.id)}" type="button">编辑</button><button class="btn small ghost danger" data-note-delete="${esc(n.id)}" type="button">删除</button></div>
    </div>`).join('')}</div>` : '<div class="empty-state"><div class="big">还没有灵感笔记</div><p>在 AI 共创回复里点击「存入灵感笔记」，或点击上方「新建笔记」。</p></div>'}
    <div class="modal-actions"><button class="btn primary" id="notes-close" type="button">关闭</button></div>`;
  openModal({
    title: `灵感笔记（${notes.length}）`,
    body,
    size: 'wide',
    onMount(modal, close) {
      modal.querySelector('#notes-close')?.addEventListener('click', close);
      modal.querySelector('#note-new')?.addEventListener('click', () => openNoteEditor({ returnToNotes: true }));
      modal.querySelectorAll('[data-note-edit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const note = notes.find((n) => n.id === btn.dataset.noteEdit);
          if (note) openNoteEditor({ note, returnToNotes: true });
        });
      });
      modal.querySelectorAll('[data-note-delete]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const note = notes.find((n) => n.id === btn.dataset.noteDelete);
          if (!note) return;
          const ok = await confirmDialog({ title: '删除这条灵感笔记？', message: `「${note.title}」将被永久删除，不会影响大纲、记忆库或正文。`, confirmText: '删除', danger: true });
          if (!ok) { openNotesModal(); return; }
          project.notes = (Array.isArray(project.notes) ? project.notes : []).filter((n) => n.id !== note.id);
          await enqueueSave({ mirror: false }).catch(() => {});
          openNotesModal();
          toast('已删除灵感笔记。', 'ok');
        });
      });
    },
  });
}

function openNoteEditor(options = {}) {
  const project = state.project;
  if (!project) return;
  const note = options.note || null;
  const title = note ? note.title : (options.title || '');
  const content = note ? note.content : (options.content || '');
  const returnToNotes = Boolean(options.returnToNotes);
  const body = `<form id="note-form">
    <label class="field">标题
      <input id="note-title-input" type="text" maxlength="80" value="${esc(title)}" placeholder="例如：无字书的三个伏笔" />
    </label>
    <label class="field">内容
      <textarea id="note-content-input" class="outline-mini-editor note-content-editor" rows="12" placeholder="记下灵感、对白、设定或剧情走向……" spellcheck="false">${esc(content)}</textarea>
    </label>
    <div class="modal-actions">
      <button type="button" class="btn ghost" id="note-cancel">取消</button>
      <button type="submit" class="btn primary">保存笔记</button>
    </div>
  </form>`;
  openModal({
    title: note ? '编辑灵感笔记' : '新建灵感笔记',
    body,
    size: 'wide',
    onMount(modal, close) {
      modal.querySelector('#note-cancel')?.addEventListener('click', () => {
        if (returnToNotes) openNotesModal(); else close();
      });
      modal.querySelector('#note-form')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const titleInput = modal.querySelector('#note-title-input');
        const contentInput = modal.querySelector('#note-content-input');
        const text = String(contentInput?.value || '').trim();
        if (!text) { toast('笔记内容不能为空。', 'warn'); return; }
        const cleanTitle = String(titleInput?.value || '').trim() || '未命名灵感';
        if (note) {
          note.title = cleanTitle.slice(0, 80);
          note.content = text.slice(0, 50000);
          note.updatedAt = nowIso();
        } else {
          project.notes = Array.isArray(project.notes) ? project.notes : [];
          project.notes.unshift({ id: newId(), title: cleanTitle.slice(0, 80), content: text.slice(0, 50000), createdAt: nowIso(), updatedAt: nowIso() });
        }
        await enqueueSave({ mirror: false }).catch(() => {});
        if (returnToNotes) openNotesModal(); else close();
        render();
        toast('灵感笔记已保存。', 'ok');
      });
    },
  });
}

async function clearChat() {
  if (isAnyBusy()) return;
  const project = state.project;
  if (!project || !Array.isArray(project.chat) || !project.chat.length) return;
  const ok = await confirmDialog({ title: '清空 AI 共创对话？', message: '只会清空聊天记录，不会改动大纲、正文或记忆库。', confirmText: '清空', danger: true });
  if (!ok) return;
  project.chat = [];
  await enqueueSave({ mirror: false }).catch(() => {});
  render();
  toast('已清空 AI 共创对话记录。', 'ok');
}

function diffLines(oldText, newText) {
  const a = String(oldText == null ? '' : oldText).split(/\r?\n/);
  const b = String(newText == null ? '' : newText).split(/\r?\n/);
  if (a.length * b.length > 250000) {
    return [...a.map((text) => ({ type: 'del', text })), ...b.map((text) => ({ type: 'add', text }))];
  }
  const dp = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { ops.push({ type: 'same', text: a[i] }); i += 1; j += 1; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({ type: 'del', text: a[i] }); i += 1; }
    else { ops.push({ type: 'add', text: b[j] }); j += 1; }
  }
  while (i < a.length) { ops.push({ type: 'del', text: a[i] }); i += 1; }
  while (j < b.length) { ops.push({ type: 'add', text: b[j] }); j += 1; }
  return ops;
}

function openVersionDiff(title, oldLabel, oldText, newLabel, newText) {
  const ops = diffLines(oldText, newText);
  let added = 0;
  let removed = 0;
  const html = ops.map((op) => {
    if (op.type === 'add') added += 1;
    if (op.type === 'del') removed += 1;
    const sign = op.type === 'add' ? '+' : op.type === 'del' ? '-' : ' ';
    return `<div class="diff-line diff-${op.type}"><span class="diff-sign">${sign}</span><span>${esc(op.text) || '&nbsp;'}</span></div>`;
  }).join('');
  openModal({
    title,
    size: 'wide',
    body: `<p class="muted">${esc(oldLabel)} → ${esc(newLabel)}：新增 ${added} 行，删除 ${removed} 行。绿色为新增，红色为删除。</p>
      <div class="diff-view">${html}</div>
      <div class="modal-actions"><button class="btn primary" type="button" id="diff-close">关闭</button></div>`,
    onMount(modal, close) {
      modal.querySelector('#diff-close')?.addEventListener('click', close);
    },
  });
}

function openOutlineHistory() {
  const project = state.project;
  if (!project) return;
  const history = Array.isArray(project.outline.history) ? project.outline.history.slice().reverse() : [];
  if (!history.length) return;
  const body = `<p class="muted">每次让 AI 重新生成或按意见修改大纲前，旧大纲都会保存在这里。恢复前请先解除大纲确认。</p>
    <div class="history-list">${history.map((h) => `<div class="history-item">
      <div><b>${esc(h.label)}</b><span class="muted"> · ${fmtDateTime(h.createdAt)} · ${fmtWords(Core.countWords(h.text))} 字</span></div>
      <span class="history-actions">
        <button class="btn small ghost" data-history-diff="outline" data-history-id="${esc(h.id)}" type="button">对比当前</button>
        <button class="btn small history-restore" data-history-type="outline" data-history-id="${esc(h.id)}" type="button" ${project.outline.confirmed ? 'disabled' : ''}>恢复此版本</button>
      </span>
    </div>`).join('')}</div>
    <div class="modal-actions"><button type="button" class="btn primary" id="history-close">关闭</button></div>`;
  openModal({
    title: '大纲历史版本',
    body,
    size: 'wide',
    onMount(modal, close) {
      modal.querySelector('#history-close').addEventListener('click', close);
      modal.querySelectorAll('[data-history-diff="outline"]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = history.find((h) => h.id === btn.dataset.historyId);
          if (!item) return;
          openVersionDiff('大纲版本对比', `${item.label} · ${fmtDateTime(item.createdAt)}`, item.text, '当前大纲', project.outline.text || '');
        });
      });
      modal.querySelectorAll('[data-history-type="outline"]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (project.outline.confirmed) {
            toast('请先解除大纲确认，再恢复历史版本。', 'warn');
            return;
          }
          const item = history.find((h) => h.id === btn.dataset.historyId);
          if (!item) return;
          if (project.outline.text && project.outline.text.trim()) {
            project.outline.history = [
              ...(Array.isArray(project.outline.history) ? project.outline.history : []),
              { id: newId(), label: '恢复历史版本前', text: project.outline.text, createdAt: nowIso() },
            ].slice(-12);
          }
          project.outline.text = item.text;
          project.outline.updatedAt = nowIso();
          project.outline.confirmed = false;
          project.outline.confirmedAt = null;
          await enqueueSave({ mirror: true }).catch(() => {});
          close();
          render();
          toast('已恢复历史大纲版本，请重新确认。', 'ok');
        });
      });
    },
  });
}

function openChapterHistory() {
  const project = state.project;
  if (!project) return;
  const chapter = selectedWorkingChapter();
  if (!chapter) {
    toast('历史草稿只对当前正在创作、尚未批准的章节可用。', 'warn');
    return;
  }
  const history = Array.isArray(chapter.history) ? chapter.history.slice().reverse() : [];
  if (!history.length) {
    toast('本章还没有历史草稿。', 'warn');
    return;
  }
  const body = `<p class="muted">每次重新生成、续写或清空草稿前，上一版草稿都会保存在这里（最多保留 10 个版本）。恢复后当前草稿会先再保存一份。</p>
    <div class="history-list">${history.map((h) => `<div class="history-item">
      <div><b>${esc(h.label)}</b><span class="muted"> · ${fmtDateTime(h.createdAt)} · ${fmtWords(Core.countWords(h.content))} 字</span></div>
      <span class="history-actions">
        <button class="btn small ghost" data-history-diff="chapter" data-history-id="${esc(h.id)}" type="button">对比当前</button>
        <button class="btn small history-restore" data-history-type="chapter" data-history-id="${esc(h.id)}" type="button">恢复为当前草稿</button>
      </span>
    </div>`).join('')}</div>
    <div class="modal-actions"><button type="button" class="btn primary" id="history-close">关闭</button></div>`;
  openModal({
    title: `第 ${chapter.number} 章 · 历史草稿`,
    body,
    size: 'wide',
    onMount(modal, close) {
      modal.querySelector('#history-close').addEventListener('click', close);
      modal.querySelectorAll('[data-history-diff="chapter"]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = history.find((h) => h.id === btn.dataset.historyId);
          if (!item) return;
          openVersionDiff(`第 ${chapter.number} 章历史对比`, `${item.label} · ${fmtDateTime(item.createdAt)}`, item.content, '当前草稿', chapter.draft || '');
        });
      });
      modal.querySelectorAll('[data-history-type="chapter"]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const item = history.find((h) => h.id === btn.dataset.historyId);
          if (!item) return;
          if (chapter.draft && chapter.draft.trim()) {
            chapter.history = [
              ...(Array.isArray(chapter.history) ? chapter.history : []),
              { id: newId(), label: '恢复历史草稿前', content: chapter.draft, createdAt: nowIso() },
            ].slice(-10);
          }
          chapter.draft = item.content;
          chapter.status = chapter.draft.trim() ? 'draft' : 'planned';
          chapter.review = null;
          chapter.toneReview = null;chapter.updatedAt = nowIso();
          await enqueueSave({ mirror: false }).catch(() => {});
          close();
          render();
          toast('已恢复历史草稿。', 'ok');
        });
      });
    },
  });
}

async function refreshBackups(projectId) {
  const id = projectId || (state.project && state.project.id);
  if (!id) return;
  const list = await api.projectBackups(id);
  if (state.project && state.project.id === id) {
    state.backups = Array.isArray(list) ? list : [];
    if (state.section === 'write' && state.view === 'export') render();
  }
}

async function restoreBackupFile(file) {
  if (isAnyBusy()) return;
  const project = state.project;
  if (!project || !file) return;
  const ok = await confirmDialog({
    title: '恢复此备份？',
    message: '当前作品状态会先自动再备份一次，然后恢复到所选备份。恢复后，备份之后新增的章节、修改或剧本会被回退。',
    confirmText: '恢复备份',
    danger: true,
  });
  if (!ok) return;
  try {
    const restored = await api.projectRestoreBackup({ id: project.id, file });
    state.project = restored;
    state.selectedChapterId = restored.chapters.length ? restored.chapters[restored.chapters.length - 1].id : null;
    state.view = restored.outline.confirmed ? 'chapters' : 'outline';
    state.stream = null;
    state.busy = null;
    state.script = { busy: false, progress: null, cancelRequested: false, currentStreamId: null };
    state.save.dirty = false;
    state.save.saving = false;
    state.save.rev += 1;
    state.save.lastSavedAt = new Date();
    await refreshBackups(restored.id).catch(() => {});
    render();
    toast('已恢复备份。', 'ok');
  } catch (error) {
    toast(`恢复备份失败：${cleanError(error)}`, 'error');
  }
}

