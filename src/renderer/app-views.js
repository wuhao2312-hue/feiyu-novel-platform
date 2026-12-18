/* ========================================================================
 * 渲染：主区域
 * ===================================================================== */
function render() {
  if (state.config) applyTheme(state.config.theme);
  renderSidebar();
  renderMain();
}

function renderMain() {
  const main = document.getElementById('main');
  if (!main) return;
  let html = '';
  if (state.section === 'library') {
    html = renderLibrary();
  } else if (state.creating) {
    html = renderCreate();
  } else if (!state.project) {
    html = renderLanding();
  } else {
    html = renderProject();
  }
  if (state.busy) {
    const canStop = Boolean(state.busyCancel || (state.activeAIStreams && state.activeAIStreams.size));
    html += `<div class="busy-overlay"><div class="busy-box"><span class="spinner spinner-lg"></span><span>${esc(state.busy)}</span>${canStop ? `<button class="btn small danger" data-action="stop-busy" type="button">${state.busyCancel ? '停止后续整理' : '停止 AI'}</button>` : ''}</div></div>`;
  }
  main.innerHTML = html;
  updateSaveStatus();
}

function apiBanner() {
  if (aiReady()) return '';
  const providerName = (state.config && state.config.providerName) || 'AI 平台';
  let reason = '还没有配置 API Key';
  if (state.config && state.config.hasApiKey && !state.config.hasModel) reason = '还没有填写模型名称';
  else if (state.config && !state.config.hasApiKey) reason = '还没有配置 API Key';
  return `<div class="banner warn">
    <span>当前 AI 平台（${esc(providerName)}）${esc(reason)}，AI 相关功能暂时不可用。</span>
    <button class="btn small primary" data-action="open-settings" type="button">去设置</button>
  </div>`;
}

function renderLanding() {
  return `<div class="main-inner">
    <div class="landing">
      <div class="landing-kicker">本地 AI 创作 · 文风学习 · 短剧剧本</div>
      <h1>从一句灵感开始，<br/>写一部长篇。</h1>
      <p class="landing-lead">连接 DeepSeek、豆包等 AI 平台，先让 AI 草拟整书大纲。你确认大纲可用之后，正文创作才会解锁；之后每一章都由你审批通过，才能开始下一章。不设章节字数与全书字数上限；写完后还可以一键改编成短剧剧本。</p>
      <div class="landing-steps">
        <div class="landing-step">
          <div class="num">01 / 草拟大纲</div>
          <div class="t">AI 先写大纲</div>
          <div class="d">根据你的立意、人物与世界观，生成总纲、核心人物、设定与分卷大纲。</div>
        </div>
        <div class="landing-step">
          <div class="num">02 / 确认可用</div>
          <div class="t">你点头才开始</div>
          <div class="d">大纲可以反复修改，只有点击「确认大纲可用」后，AI 才会开始写正文。</div>
        </div>
        <div class="landing-step">
          <div class="num">03 / 一章一审批</div>
          <div class="t">每章由你批准</div>
          <div class="d">AI 每次只写一章草稿；你批准本章后，才解锁下一章。篇幅不设上限。</div>
        </div>
      </div>
      <div class="landing-actions">
        <button class="btn primary large" data-action="new-project" type="button">开始创作第一本书</button>
        ${!aiReady() ? '<span class="muted">建议先在左下角「AI 平台设置」里选择并配置平台与模型</span>' : ''}
      </div>
      <div class="welcome-note">所有作品保存在本机，只有当前选择的 AI 平台会收到用于生成的内容，小说文件不会上传到其他服务器。</div>
    </div>
  </div>`;
}

function renderCreate() {
  const hasProject = Boolean(state.project);
  return `<div class="main-inner create-wrap">
    <div class="create-head">
      <div class="kicker">NEW STORY</div>
      <h1>新建作品</h1>
      <p>先写下你的想法，AI 会据此草拟整书大纲。创建后你可以反复修改大纲，确认可用后才会开始正文创作。</p>
    </div>
    ${apiBanner()}
    <div class="card">
      <form id="create-form" autocomplete="off">
        <div class="form-grid">
          <label class="field">书名 <span class="optional">必填</span>
            <input id="cf-title" type="text" maxlength="60" placeholder="例如：午夜书店" required />
          </label>
          <label class="field">题材 / 类型
            <input id="cf-genre" type="text" placeholder="例如：都市奇幻、悬疑推理、仙侠修真" />
          </label>
          <label class="field span-2">一句话立意 <span class="optional">必填</span>
            <textarea id="cf-logline" rows="3" placeholder="例如：一名被裁员的程序员意外继承了一座只在午夜营业的旧书店，却发现每本书都对应着一个真实的人生。"></textarea>
          </label>
          <label class="field">主角设定
            <textarea id="cf-protagonist" rows="3" placeholder="姓名、身份、性格、想要什么、害怕什么、有什么缺陷或秘密……"></textarea>
          </label>
          <label class="field">世界观 / 背景
            <textarea id="cf-world" rows="3" placeholder="时代、地点、世界规则、势力、力量体系、重要限制……"></textarea>
          </label>
          <label class="field">风格与偏好
            <textarea id="cf-style" rows="3" placeholder="例如：克制细腻的都市文风，重人物动机，少用网络热梗；不要无意义的打脸情节。"></textarea>
          </label>
          <label class="field">其他要求
            <textarea id="cf-extra" rows="3" placeholder="例如：慢热开头，但第一章就要出现核心悬念；感情线克制；每章要有新的推进。"></textarea>
          </label>
        </div>
        <div class="form-actions">
          ${hasProject ? '<button type="button" class="btn ghost" data-action="cancel-create">取消</button>' : ''}
          <button type="submit" class="btn primary large">创建作品</button>
        </div>
      </form>
    </div>
    <div class="outline-tips">创建后进入「大纲」页：点击「AI 草拟大纲」→ 审阅并修改 → 点击「确认大纲可用」→ 开始逐章创作。</div>
  </div>`;
}

function renderProject() {
  const project = state.project;
  const stats = projectStats(project);
  const confirmed = outlineConfirmed();
  const working = workingChapterOf(project);
  const statusPill = confirmed
    ? '<span class="pill confirmed">✓ 大纲已确认</span>'
    : '<span class="pill draft">大纲待确认</span>';

  let viewHtml = '';
  if (state.view === 'outline') viewHtml = renderOutlineView(project);
  else if (state.view === 'chapters') viewHtml = renderChaptersView(project);
  else if (state.view === 'memory') viewHtml = renderMemoryView(project);
  else if (state.view === 'script') viewHtml = renderScriptView(project);
  else viewHtml = renderExportView(project);

  return `<div class="main-inner">
    <div class="project-top">
      <div>
        <div class="project-title-row">
          <h1 id="project-title-h1">${esc(projectTitleOf(project))}</h1>
          ${statusPill}
        </div>
        <div class="project-sub">
          <span>已批准 ${stats.approvedCount} 章</span>
          ${working ? `<span>正在写第 ${working.number} 章</span>` : (stats.chapterCount ? '<span>全部章节已批准</span>' : '')}
          <span>共 ${fmtWords(stats.totalWords)} 字</span>
          ${activeStyleProfiles(project).length ? `<span>写作语气参考 ${activeStyleProfiles(project).length} 个 · ${styleStrengthLabel(styleStrengthOf(project))}</span>` : ''}
          ${project.memory && project.memory.pending ? '<span class="pill draft">记忆库有待确认更新</span>' : ''}
          <span>当前写作上下文约 ${taskProviderInfo('writing').contextWindow} tokens</span>
          <span>更新于 ${fmtDateTime(project.updatedAt)}</span>
        </div>
      </div>
      <div class="project-actions">
        <span id="save-status" class="save-status"></span>
        <button class="btn small" data-action="open-style-selector" type="button">写作语气</button>
        <button class="btn small ghost" data-action="book-audit" type="button">全书体检</button>
        <button class="btn small ghost" data-action="reveal-project" type="button">打开目录</button>
        <button class="btn small ghost danger" data-action="delete-project" type="button">删除</button>
      </div>
    </div>
    ${apiBanner()}
    ${viewHtml}
  </div>`;
}

function renderOutlineView(project) {
  const confirmed = Boolean(project.outline.confirmed);
  const streaming = Boolean(state.stream && state.stream.kind === 'outline');
  const busy = isAnyBusy();
  const text = streaming ? state.stream.text : (project.outline.text || '');
  const words = Core.countWords(text);
  const idea = project.idea || {};
  const canGenerate = !confirmed && !streaming && !state.busy;
  const canRevise = !confirmed && !streaming && !state.busy && text.trim().length > 0;
  const canConfirm = !confirmed && !streaming && !state.busy && text.trim().length > 0;

  return `<section class="view outline-view">
    <details class="card idea-card" ${!String(project.outline.text || '').trim() ? 'open' : ''}>
      <summary>创作设定 <span class="hint">书名、题材、立意、人物、世界观、文风等；修改后可重新生成大纲</span></summary>
      <div class="form-grid">
        <label class="field">书名
          <input id="idea-title" type="text" maxlength="60" value="${esc(project.title)}" />
        </label>
        <label class="field">题材 / 类型
          <input id="idea-genre" type="text" value="${esc(idea.genre)}" />
        </label>
        <label class="field span-2">一句话立意
          <textarea id="idea-logline" rows="2">${esc(idea.logline)}</textarea>
        </label>
        <label class="field">主角设定
          <textarea id="idea-protagonist" rows="3">${esc(idea.protagonist)}</textarea>
        </label>
        <label class="field">世界观 / 背景
          <textarea id="idea-world" rows="3">${esc(idea.world)}</textarea>
        </label>
        <label class="field">风格与偏好
          <textarea id="idea-style" rows="3">${esc(idea.style)}</textarea>
        </label>
        <label class="field">其他要求
          <textarea id="idea-extra" rows="3">${esc(idea.extra)}</textarea>
        </label>
      </div>
    </details>

    <div class="card outline-card">
      <div class="card-head">
        <div>
          <h2>整书大纲</h2>
          <p>${confirmed
            ? '大纲已确认并锁定。后续章节会严格依据这份大纲创作。'
            : 'AI 会先写出总纲、核心人物、世界观与分卷大纲。你确认可用后，正文创作才会解锁。'}${activeStyleProfiles(project).length ? ` 当前已选择 ${activeStyleProfiles(project).length} 个写作语气参考，生成与修改大纲时会一并发送给 AI。` : ''}</p>
        </div>
        <div class="card-actions">
          ${project.outline.history && project.outline.history.length ? `<button class="btn small ghost" data-action="outline-history" type="button">历史版本 ${project.outline.history.length}</button>` : ''}
          ${confirmed
            ? `<button class="btn" data-action="unconfirm-outline" type="button" ${busy ? 'disabled' : ''}>解除确认并修改</button>`
            : `<button class="btn primary" data-action="generate-outline" type="button" ${canGenerate ? '' : 'disabled'}>${text.trim() ? 'AI 重新生成' : 'AI 草拟大纲'}</button>`}
        </div>
      </div>
      ${confirmed ? `<div class="outline-confirmed-note">
        <span>✓</span><span>大纲已确认，可以开始逐章创作。确认前请仔细审阅总纲、人物、设定与分卷安排；需要调整时点「解除确认并修改」。</span>
      </div>` : ''}
      ${streaming ? `<div class="stream-banner">
        <span class="spinner"></span>
        <span>AI 正在构思大纲，已生成 ${fmtWords(Core.countWords(state.stream.text))} 字…</span>
        <span class="spacer"></span>
        <button class="btn small danger" data-action="stop-ai" type="button">停止生成</button>
      </div>` : ''}
      <textarea id="outline-editor" class="outline-editor ${streaming ? 'streaming' : ''}" spellcheck="false"
        placeholder="点击「AI 草拟大纲」，或在这里手动写下你的大纲…"
        ${confirmed || streaming || state.busy ? 'readonly' : ''}>${esc(text)}</textarea>
      ${!confirmed ? `<div class="feedback-row">
        <input id="outline-feedback" type="text" placeholder="对大纲的修改意见（可选）：例如 主角动机再具体一点；第二卷节奏加快；加强反派的存在感…" ${busy ? 'disabled' : ''} />
        <button class="btn" data-action="revise-outline" type="button" ${canRevise ? '' : 'disabled'}>AI 按意见修改</button>
      </div>` : ''}
      <div class="card-foot">
        <span id="outline-count" class="muted">${words} 字${confirmed ? ' · 已确认' : ' · 草稿'}</span>
        ${confirmed
          ? '<button class="btn primary" data-action="goto-chapters" type="button">进入章节创作 →</button>'
          : `<button class="btn primary" data-action="confirm-outline" type="button" ${canConfirm ? '' : 'disabled'}>确认大纲可用</button>`}
      </div>
      ${!confirmed
        ? '<div class="outline-tips">提示：确认前你可以自由修改，也可以让 AI 按意见修改。确认后大纲会被锁定；需要调整时点「解除确认并修改」即可。确认大纲之前，AI 不会开始写正文。</div>'
        : '<div class="outline-tips">大纲已确认，AI 才能开始写正文。每次只写一章，你批准本章后才解锁下一章。</div>'}
    </div>
  </section>`;
}

function renderGateToOutline(title, message) {
  return `<div class="card gate-card">
    <div class="gate-icon">
      <svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><rect x="5" y="11" width="14" height="9" rx="2.5" stroke="currentColor" stroke-width="1.8"/><path d="M12 15v2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
    </div>
    <h2>${esc(title)}</h2>
    <p>${message}</p>
    <div class="actions-row">
      <button class="btn primary" data-action="goto-outline" type="button">返回大纲</button>
    </div>
  </div>`;
}

const chapterSearchCache = new WeakMap();

function chapterSearchHaystack(chapter) {
  const title = String(chapter.title || '');
  const outline = String(chapter.outline || '');
  const summary = String(chapter.summary || '');
  const content = String(chapter.content || '');
  const draft = String(chapter.draft || '');
  const cached = chapterSearchCache.get(chapter);
  if (cached && cached.title === title && cached.outline === outline && cached.summary === summary && cached.content === content && cached.draft === draft) {
    return cached.text;
  }
  const text = [title, outline, summary, content, draft].join('\n').toLowerCase();
  chapterSearchCache.set(chapter, { title, outline, summary, content, draft, text });
  return text;
}

function chapterMatchesSearch(chapter, query, filter = 'all') {
  if (!chapter) return false;
  if (filter && filter !== 'all' && chapter.status !== filter) return false;
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  return chapterSearchHaystack(chapter).includes(q);
}

function applyChapterFilterDom() {
  const project = state.project;
  if (!project) return;
  const queryEl = document.getElementById('chapter-search-input');
  const filterEl = document.getElementById('chapter-filter');
  const query = queryEl ? queryEl.value : state.chapterSearch;
  const filter = filterEl ? filterEl.value : state.chapterFilter;
  state.chapterSearch = query;
  state.chapterFilter = filter;
  const chapters = chaptersOf(project);
  let visible = 0;
  document.querySelectorAll('.chapter-item[data-chapter-id]').forEach((el) => {
    const ch = chapters.find((c) => c.id === el.dataset.chapterId);
    const show = Boolean(ch && chapterMatchesSearch(ch, query, filter));
    el.classList.toggle('hidden', !show);
    if (show) visible += 1;
  });
  const empty = document.getElementById('chapter-filter-empty');
  if (empty) empty.hidden = visible > 0;
}

function renderChaptersView(project) {
  if (!project.outline.confirmed) {
    return renderGateToOutline('先确认大纲，再开始创作', '你还没有确认整书大纲。请先审阅大纲，并点击「确认大纲可用」，之后 AI 才会开始写第 1 章。');
  }
  const list = chaptersOf(project);
  if (!list.length) {
    return `<div class="card gate-card">
      <div class="gate-icon">
        <svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path d="M12 3l1.9 5.3L19 10l-5.1 1.7L12 17l-1.9-5.3L5 10l5.1-1.7L12 3Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z" fill="currentColor" opacity=".65"/></svg>
      </div>
      <h2>大纲已确认，准备好开始第一章</h2>
      <p>AI 会根据已确认的大纲先草拟第 1 章细纲，再写出正文草稿。你审阅并批准本章后，才会进入第 2 章。</p>
      <div class="actions-row">
        <button class="btn primary large" data-action="start-next-chapter" type="button" ${isAnyBusy() ? 'disabled' : ''}>开始第 1 章</button>
      </div>
    </div>
    ${renderChatView(project)}`;
  }

  const selected = selectedChapter() || list[list.length - 1];
  const working = workingChapterOf(project);
  const isAllApproved = !working;
  const search = String(state.chapterSearch || '');
  const filter = ['all', 'draft', 'approved', 'planned'].includes(state.chapterFilter) ? state.chapterFilter : 'all';
  const visibleCount = list.filter((ch) => chapterMatchesSearch(ch, search, filter)).length;

  const items = list.map((ch) => {
    const active = selected && ch.id === selected.id;
    const hidden = !chapterMatchesSearch(ch, search, filter);
    let sub;
    if (ch.status === 'approved') sub = `已批准 · ${fmtWords(Core.countWords(ch.content))} 字`;
    else if (ch.status === 'draft') sub = '草稿待审批';
    else sub = '待规划';
    const mark = ch.status === 'approved' ? '<span class="ci-mark">✓</span>' : '';
    return `<button class="chapter-item ${active ? 'active' : ''}${hidden ? ' hidden' : ''}" data-chapter-id="${esc(ch.id)}" type="button">
      <span class="ci-num">${ch.number}</span>
      <span class="ci-main">
        <span class="ci-title">${esc(ch.title || '未命名章节')}</span>
        <span class="ci-sub">${sub}</span>
      </span>
      ${mark}
    </button>`;
  }).join('');

  let lockedRow = '';
  if (working) {
    lockedRow = `<div class="chapter-locked">
      <svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2.5" stroke="currentColor" stroke-width="1.6"/><path d="M8 11V8a4 4 0 0 1 8 0v3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
      第 ${working.number + 1} 章 · 批准本章后解锁
    </div>`;
  }

  const workspace = selected.status === 'approved'
    ? renderApprovedChapter(project, selected)
    : renderWorkingChapter(project, selected);
  const approvedCount = list.filter((c) => c.status === 'approved').length;
  const collapsed = Boolean(state.chapterListCollapsed);
  const selectedLabel = `${Core.chapterTitleLabel(selected)} · ${selected.status === 'approved' ? '已批准' : selected.status === 'draft' ? '草稿待审批' : '待规划'}`;
  const side = `<div class="chapters-side">
    <aside class="card chapter-list-card ${collapsed ? 'collapsed' : ''}">
      <div class="chapter-list-head">
        <b>章节</b>
        <span class="chapter-list-head-right">
          <span>已批准 ${approvedCount} / ${list.length}</span>
          <button class="chapter-collapse-btn" data-action="toggle-chapter-list" type="button" title="${collapsed ? '展开章节列表' : '折叠章节列表'}">${collapsed ? '▸ 展开' : '▾ 折叠'}</button>
        </span>
      </div>
      ${collapsed
        ? `<div class="chapter-collapsed-note">当前：${esc(selectedLabel)}</div>`
        : `<div class="chapter-list-tools">
            <input id="chapter-search-input" type="search" placeholder="搜索标题 / 细纲 / 正文…" value="${esc(search)}" autocomplete="off" />
            <select id="chapter-filter" aria-label="章节筛选">
              <option value="all" ${filter === 'all' ? 'selected' : ''}>全部</option>
              <option value="draft" ${filter === 'draft' ? 'selected' : ''}>待审批</option>
              <option value="approved" ${filter === 'approved' ? 'selected' : ''}>已批准</option>
              <option value="planned" ${filter === 'planned' ? 'selected' : ''}>待规划</option>
            </select>
            ${working ? `<button class="btn small ghost chapter-current-btn" data-action="jump-writing-chapter" type="button">当前章</button>` : ''}
          </div>
          <div id="chapter-filter-empty" class="chapter-filter-empty" ${visibleCount ? 'hidden' : ''}>没有匹配的章节</div>
          <div class="chapter-list">${items}</div>${lockedRow}`}
    </aside>
    ${renderChatView(project, { compact: true })}
  </div>`;
  const sideWidth = Math.min(520, Math.max(240, Number(state.chapterSideWidth) || 304));
  return `<div class="chapters-layout" style="--chapters-side-width:${sideWidth}px">${side}<div class="chapters-resizer" title="拖动调整左栏宽度" role="separator" aria-orientation="vertical"></div><section class="workspace">${workspace}</section></div>`;
}

function renderApprovedChapter(project, ch) {
  const list = chaptersOf(project);
  const working = workingChapterOf(project);
  const latest = list[list.length - 1];
  const isLatest = latest && latest.id === ch.id;
  const canStartNext = !working && isLatest;

  return `<div class="chapter-head">
    <div style="min-width:0; flex:1;">
      <div class="eyebrow">第 ${ch.number} 章 · 已批准</div>
      <h2 class="reader-title">${esc(ch.title || '未命名章节')}</h2>
    </div>
    <div class="chapter-status"><span class="pill approved">已批准</span></div>
  </div>
  <article class="reader"><div class="reader-body">${esc(ch.content)}</div></article>
  <div class="card summary-card">
    <h3>本章摘要</h3>
    <p>${esc(ch.summary || '（尚未生成摘要）')}</p>
  </div>
  <div class="approved-foot">
    <span class="muted">批准于 ${fmtDateTime(ch.approvedAt)} · ${fmtWords(Core.countWords(ch.content))} 字</span>
    <div class="actions-row" style="margin-top:0">
      ${working ? `<button class="btn primary" data-action="select-working" type="button">继续写第 ${working.number} 章 →</button>` : ''}
      ${canStartNext ? `<button class="btn primary" data-action="start-next-chapter" type="button" ${isAnyBusy() ? 'disabled' : ''}>开始第 ${ch.number + 1} 章 →</button>` : ''}
      ${(!working && !isLatest) ? '<button class="btn" data-action="select-latest" type="button">回到最新一章</button>' : ''}
    </div>
  </div>`;
}

function renderWorkingChapter(project, ch) {
  const draftStreaming = Boolean(state.stream && state.stream.kind === 'draft' && state.stream.chapterId === ch.id);
  const outlineStreaming = Boolean(state.stream && state.stream.kind === 'chapter-outline' && state.stream.chapterId === ch.id);
  const blocked = draftStreaming || outlineStreaming || Boolean(state.busy);
  const draftText = draftStreaming
    ? `${state.stream.baseText || ''}${state.stream.text || ''}`
    : (ch.draft || '');
  const hasDraft = Boolean(ch.draft && ch.draft.trim());
  const hasOutline = Boolean(ch.outline && ch.outline.trim());
  const statusPill = ch.status === 'draft'
    ? '<span class="pill draft">草稿待审批</span>'
    : '<span class="pill locked">待规划</span>';

  return `<div class="chapter-head">
    <div style="min-width:0; flex:1;">
      <div class="eyebrow">第 ${ch.number} 章 · ${ch.status === 'draft' ? '草稿待审批' : '待规划'}</div>
      <input id="chapter-title-input" class="title-input" type="text" maxlength="80" value="${esc(ch.title)}"
        placeholder="本章标题（可由 AI 生成）" spellcheck="false" ${blocked ? 'disabled' : ''} />
    </div>
    <div class="chapter-status"><span id="chapter-status-pill" class="pill ${ch.status === 'draft' ? 'draft' : 'locked'}">${ch.status === 'draft' ? '草稿待审批' : '待规划'}</span></div>
  </div>

  <div class="card">
    <div class="card-head">
      <div>
        <h3>本章细纲</h3>
        <p>先确定这一章要写什么，再生成正文。细纲会随作品一起保存。</p>
      </div>
      <div class="card-actions">
        ${outlineStreaming
          ? `<span class="stream-banner" style="margin:0;padding:6px 10px"><span class="spinner"></span>AI 正在规划本章细纲…</span><button class="btn small danger" data-action="stop-ai" type="button">停止</button>`
          : `<button class="btn small ghost" data-action="open-chapter-style-selector" type="button" ${blocked ? 'disabled' : ''}>本章语气</button>
             ${(state.styleProfiles || []).length >= 2 ? `<button class="btn small ghost" data-action="open-style-compare" type="button" ${blocked ? 'disabled' : ''}>文风对比</button>` : ''}
             <button class="btn small ghost" data-action="chapter-options" type="button" ${blocked ? 'disabled' : ''}>多方案</button>
             <button class="btn small" data-action="gen-chapter-outline" type="button" ${blocked ? 'disabled' : ''}>${hasOutline ? 'AI 重写细纲' : 'AI 生成本章细纲'}</button>`}
      </div>
    </div>
    <textarea id="chapter-outline-input" class="outline-mini-editor" placeholder="本章要发生什么？可以点击右上角让 AI 生成，也可以自己填写。" spellcheck="false" ${blocked ? 'readonly' : ''}>${esc(ch.outline)}</textarea>
    <div class="direction-row">
      <input id="chapter-outline-direction" type="text" placeholder="给 AI 的本章方向（可选）：例如 多写主角与反派的第一次正面交锋" ${blocked ? 'disabled' : ''} />
      <span class="muted" style="white-space:nowrap">用于生成 / 重写细纲</span>
    </div>
  </div>

  <div class="card">
    <div class="card-head">
      <div>
        <h3>正文草稿</h3>
        <p>不设字数上限。AI 写完草稿后由你审阅；满意再批准，批准后才会解锁下一章。</p>
      </div>
      <div class="card-actions">
        ${draftStreaming
          ? `<span class="stream-banner" style="margin:0;padding:6px 10px"><span class="spinner"></span>AI 正在写作…</span><button class="btn small danger" data-action="stop-ai" type="button">停止生成</button>`
          : `<button class="btn small ghost" data-action="prewrite-briefing" type="button" ${blocked ? 'disabled' : ''}>写前简报</button>
             <button class="btn small ghost" data-action="chapter-history" type="button" ${blocked || !(ch.history && ch.history.length) ? 'disabled' : ''}>历史版本${ch.history && ch.history.length ? ` ${ch.history.length}` : ''}</button>`}
      </div>
    </div>
    <textarea id="draft-input" class="draft-editor ${draftStreaming ? 'streaming' : ''}" spellcheck="false"
      placeholder="正文草稿会出现在这里。也可以直接在这里写作或修改。" ${blocked ? 'readonly' : ''}>${esc(draftText)}</textarea>
    <textarea id="revise-note" class="revise-note" placeholder="修改意见 / 补充要求（可选）：点「重新生成」或「继续写」时会一并交给 AI。例如：节奏再快一点，多写一段主角和反派的对话；不要改前面的剧情。" ${blocked ? 'disabled' : ''}></textarea>
    <div class="actions-row">
      <button class="btn primary" data-action="gen-draft" type="button" ${blocked || !hasOutline ? 'disabled' : ''}>${hasDraft ? '重新生成' : '生成正文草稿'}</button>
      <button class="btn" data-action="continue-draft" type="button" ${blocked || !hasDraft || !hasOutline ? 'disabled' : ''}>继续写</button>
      <button class="btn" data-action="review-chapter" type="button" ${blocked || !hasDraft ? 'disabled' : ''}>AI 审稿</button>
      <button class="btn ghost" data-action="tone-review-chapter" type="button" ${blocked || !hasDraft ? 'disabled' : ''}>AI 腔检测</button>
      <button class="btn ghost" data-action="rewrite-by-review" type="button" ${blocked || !hasDraft || !ch.review ? 'disabled' : ''}>按审稿意见重写</button>
      <button class="btn primary" data-action="approve-chapter" type="button" ${blocked || !hasDraft ? 'disabled' : ''}>批准本章</button>
      <button class="btn ghost" data-action="clear-draft" type="button" ${blocked || !hasDraft ? 'disabled' : ''}>清空草稿</button>
      <span class="spacer"></span>
      <span class="muted"><span id="draft-count">${Core.countWords(draftText)}</span> 字</span>
    </div>
    <div class="action-hint">批准后本章定稿，并解锁第 ${ch.number + 1} 章。若生成因模型单次输出上限而中断，可点「继续写」在同一章内接着写；篇幅不限。建议先点「AI 审稿」检查矛盾与偏题，再决定是否批准。</div>
  </div>
  ${renderReviewCard(ch)}${renderToneReviewCard(ch)}`;
}

function reviewIssuesHtml(issues, kind = 'review', blocked = false) {
  const sevLabel = { high: '严重', medium: '中等', low: '轻微' };
  return (Array.isArray(issues) ? issues : []).map((issue, index) => `<div class="review-issue sev-${esc(issue.severity)}">
    <div class="review-issue-head"><span class="pill ${issue.severity === 'high' ? 'danger' : issue.severity === 'medium' ? 'draft' : 'locked'}">${sevLabel[issue.severity] || '提示'}</span><b>${esc(issue.type || '问题')}</b>${issue.location ? `<span class="muted">${esc(issue.location)}</span>` : ''}</div>
    ${issue.quote ? `<blockquote class="review-quote">${esc(issue.quote)}</blockquote>` : ''}
    ${issue.problem ? `<div><b>问题：</b>${esc(issue.problem)}</div>` : ''}
    ${issue.suggestion ? `<div><b>建议：</b>${esc(issue.suggestion)}</div>` : ''}
    <div class="review-issue-actions"><button class="btn small ghost" data-action="apply-review-issue" data-review-kind="${kind}" data-issue-index="${index}" type="button" ${blocked ? 'disabled' : ''}>按此建议局部修改</button></div>
  </div>`).join('');
}

function renderReviewCard(ch) {
  const review = ch.review;
  if (!review) return '';
  const issues = Array.isArray(review.issues) ? review.issues : [];
  const blocked = isAnyBusy();
  return `<div class="card review-card">
    <div class="card-head">
      <div><h3>AI 审稿</h3><p>审稿只列出问题和建议，不会自动改写你的正文。${review.createdAt ? `审稿时间：${fmtDateTime(review.createdAt)}` : ''}</p></div>
      <div class="chapter-status"><span class="pill ${issues.some((i) => i.severity === 'high') ? 'draft' : 'approved'}">${issues.length ? `发现 ${issues.length} 个问题` : '未发现明显问题'}</span></div>
    </div>
    <p class="review-summary">${esc(review.summary || '')}</p>
    ${issues.length ? `<div class="review-issues">${reviewIssuesHtml(issues, 'review', blocked)}</div>` : ''}
    <div class="action-hint">点击「按此建议局部修改」只会替换相关片段；修改正文后，本次审稿结果会自动清除。也可以点「按审稿意见重写」让 AI 重写整章。</div>
  </div>`;
}

function renderToneReviewCard(ch) {
  const review = ch.toneReview;
  if (!review) return '';
  const issues = Array.isArray(review.issues) ? review.issues : [];
  return `<div class="card review-card tone-card">
    <div class="card-head">
      <div><h3>AI 腔 / 真人感检测</h3><p>专门检查套话、重复句式、过度解释、机械对白等“AI 味”。${review.createdAt ? `检测时间：${fmtDateTime(review.createdAt)}` : ''}</p></div>
      <div class="chapter-status"><span class="pill ${issues.length ? 'draft' : 'approved'}">${issues.length ? `发现 ${issues.length} 处` : '未发现明显 AI 腔'}</span></div>
    </div>
    <p class="review-summary">${esc(review.summary || '')}</p>
    ${issues.length ? `<div class="review-issues">${reviewIssuesHtml(issues, 'tone', isAnyBusy())}</div>` : ''}
  </div>`;
}

function renderExportView(project) {
  const stats = projectStats(project);
  const approved = chaptersOf(project).filter((c) => c.status === 'approved');
  const hasContent = approved.length > 0;
  return `<div class="card">
    <div class="card-head">
      <div>
        <h2>导出全书</h2>
        <p>只导出已批准的章节；待审批的草稿不会写入成书。</p>
      </div>
    </div>
    <div class="export-stats">
      <div class="stat"><div class="label">已批准章节</div><div class="value">${stats.approvedCount}<small>章</small></div></div>
      <div class="stat"><div class="label">全书字数（不含空白）</div><div class="value">${fmtWords(stats.totalWords)}<small>字</small></div></div>
      <div class="stat"><div class="label">大纲状态</div><div class="value" style="font-size:18px;padding-top:5px">${project.outline.confirmed ? '已确认' : '待确认'}</div></div>
    </div>
    <div class="export-options">
      <button class="btn primary" data-action="export" data-format="docx" type="button" ${hasContent ? '' : 'disabled'}>导出 Word (.docx)</button>
      <button class="btn" data-action="export" data-format="epub" type="button" ${hasContent ? '' : 'disabled'}>导出 EPUB</button>
      <button class="btn" data-action="export" data-format="pdf" type="button" ${hasContent ? '' : 'disabled'}>导出 PDF</button>
      <button class="btn" data-action="export" data-format="md" type="button" ${hasContent ? '' : 'disabled'}>导出 Markdown</button>
      <button class="btn" data-action="export" data-format="txt" type="button" ${hasContent ? '' : 'disabled'}>导出 TXT</button>
      <button class="btn ghost" data-action="open-book-packaging" type="button">AI 作品包装</button>
      <button class="btn ghost" data-action="export-backup" type="button">导出作品备份包 (.zip)</button>
      <button class="btn ghost" data-action="import-backup" type="button">导入作品备份包</button>
      <button class="btn ghost" data-action="reveal-project" type="button">打开作品目录</button>
    </div>
    ${hasContent
      ? `<ul class="export-list">${approved.map((ch) => `<li>
          <span class="el-title">第 ${ch.number} 章 · ${esc(ch.title || '未命名章节')}</span>
          <span class="el-meta">${fmtWords(Core.countWords(ch.content))} 字 · 已批准</span>
        </li>`).join('')}</ul>`
      : `<div class="empty-state" style="padding-bottom:8px">
          <p style="margin-bottom:0">还没有已批准的章节。完成第一章并通过「批准本章」后，这里就会出现可导出的正文。</p>
        </div>`}
  </div>
  <div class="outline-tips">导出时可以选择保存位置。作品也会实时保存在「作品根目录」中：大纲在「大纲.md」，已批准章节在「章节」文件夹，生成的剧本在「剧本.md」；自动备份在隐藏的「.backups」文件夹。</div>
  ${renderBackupsCard()}`;
}

function renderBackupsCard() {
  const list = Array.isArray(state.backups) ? state.backups : [];
  return `<div class="card memory-card">
    <div class="card-head">
      <div>
        <h3>自动备份</h3>
        <p>确认大纲、批准章节、生成/调整结构等操作时会自动保留一份作品备份，最多保留最近 30 份。恢复备份前会先把当前状态再备份一次。</p>
      </div>
      <div class="card-actions">
        <button class="btn small ghost" data-action="refresh-backups" type="button">刷新</button>
      </div>
    </div>
    ${list.length
      ? `<div class="backup-list">${list.map((b) => `<div class="backup-item">
          <div><b>${esc(fmtDateTime(b.createdAt))}</b><span class="muted"> · ${(Number(b.size) / 1024).toFixed(1)} KB</span></div>
          <button class="btn small" data-action="restore-backup" data-file="${esc(b.file)}" type="button">恢复此备份</button>
        </div>`).join('')}</div>`
      : '<div class="empty-state" style="padding-bottom:8px"><p style="margin-bottom:0">还没有备份。确认大纲或批准章节后会自动生成。</p></div>'}
  </div>`;
}

/* ========================================================================
 * 记忆库：渲染
 * ===================================================================== */
function foreshadowStatusLabel(status) {
  return status === 'resolved' ? '已回收' : status === 'archived' ? '已归档' : '未回收';
}

function renderMemoryCardList(title, items, kind, renderItem) {
  if (!Array.isArray(items) || !items.length) return '';
  return `<div class="memory-card-group"><h4>${esc(title)} <span class="muted">${items.length}</span></h4><div class="memory-card-grid">${items.map((item, index) => `<div class="memory-card-item">
        <div class="memory-card-body">${renderItem(item, index)}${item.updatedAt ? `<span class="memory-card-time">更新于 ${fmtDateTime(item.updatedAt)}</span>` : ''}</div>
        <div class="memory-card-actions">
          <button class="btn small ghost" data-action="edit-memory-card" data-kind="${kind}" data-index="${index}" type="button">编辑</button>
          <button class="btn small ghost" data-action="delete-memory-card" data-kind="${kind}" data-index="${index}" type="button">删除</button>
        </div>
      </div>`).join('')}</div></div>`;
}

function renderMemoryPendingSection(title, items, kind, renderItem) {
  if (!Array.isArray(items) || !items.length) return '';
  return `<div class="memory-pending-section"><b>${esc(title)}（勾选要采纳的条目）</b><div class="memory-pending-items">${items.map((item, index) => `<label class="memory-pending-item"><input type="checkbox" data-pending-card="${kind}" data-pending-index="${index}" checked /><span>${renderItem(item, index)}</span></label>`).join('')}</div></div>`;
}

function renderMemoryView(project) {
  const memory = project.memory || { text: '', updatedAt: '', pending: null };
  const blocked = isAnyBusy();
  const pending = memory.pending;
  const cards = Core.memoryCards(project);
  const chapter = selectedWorkingChapter() || selectedChapter();
  const reminder = chapter ? Core.buildChapterReminders(project, chapter.number) : '';
  const pendingHtml = pending ? `<div class="card memory-pending-card">
    <div class="card-head">
      <div>
        <h3>待确认的记忆更新（可逐条采纳）${pending.chapterNumber ? ` · 第 ${pending.chapterNumber} 章批准后生成` : ''}</h3>
        <p>${esc(pending.summary || 'AI 已整理记忆库更新。')}</p>
      </div>
      <div class="card-actions">
        <button class="btn small" data-action="discard-memory-pending" type="button" ${blocked ? 'disabled' : ''}>放弃建议</button>
        <button class="btn small primary" data-action="accept-memory-pending" type="button" ${blocked ? 'disabled' : ''}>采纳所选更新</button>
      </div>
    </div>
    ${pending.text ? `<label class="memory-pending-check"><input type="checkbox" id="memory-pending-apply-text" checked /> 应用记忆库正文（可直接修改，下面勾选要采纳的人物/伏笔/口吻卡）</label>
    <textarea id="memory-pending-editor" class="outline-mini-editor memory-pending-editor" spellcheck="false" ${blocked ? 'readonly' : ''}>${esc(pending.text || '')}</textarea>` : ''}
    <div class="memory-pending-picks">
      ${renderMemoryPendingSection('人物卡', pending.characters, 'characters', (c) => `<b>${esc(c.name)}</b><span class="muted">${esc([c.status, c.goals, c.relationships, c.notes].filter(Boolean).join('；'))}</span>`)}
      ${renderMemoryPendingSection('伏笔卡', pending.foreshadowing, 'foreshadowing', (f) => `<b>${esc(f.title)}</b><span class="muted">${esc([f.planted && `埋设 ${f.planted}`, f.plannedPayoff && `计划 ${f.plannedPayoff}`, foreshadowStatusLabel(f.status), f.notes].filter(Boolean).join('；'))}</span>`)}
      ${renderMemoryPendingSection('人物口吻卡', pending.voiceCards, 'voiceCards', (v) => `<b>${esc(v.character)}</b><span class="muted">${esc([v.voice, v.habits, v.example].filter(Boolean).join('；'))}</span>`)}
    </div>
    <div class="action-hint">只有勾选的条目会合并进当前卡片；记忆库正文只有在勾选「应用记忆库正文」时才会替换。放弃则全部保留旧内容。采纳前，新章节生成仍使用当前旧记忆库。</div>
  </div>` : `<div class="card"><div class="empty-state" style="padding-bottom:8px"><p style="margin-bottom:0">还没有待确认的记忆更新。批准下一章后，AI 会自动整理人物、伏笔、口吻和事实变化，并等你逐条确认。</p></div></div>`;

  return `<div class="card memory-card">
    <div class="card-head">
      <div>
        <h2>作品记忆库</h2>
        <p>记录人物现状、关系目标、世界观规则、关键事实与伏笔。生成细纲、正文、续写和短剧剧本时会自动发送给 AI。每章批准后，AI 会提出更新建议，由你确认后才写入。</p>
      </div>
      <div class="card-actions">
        <button class="btn small ghost" data-action="open-story-timeline" type="button">时间线 / 人物</button>
        <button class="btn small ghost" data-action="open-memory-history" type="button" ${blocked || !(Array.isArray(memory.history) && memory.history.length) ? 'disabled' : ''}>记忆历史${Array.isArray(memory.history) && memory.history.length ? ` ${memory.history.length}` : ''}</button>
        <button class="btn small ghost" data-action="gen-voice-cards" type="button" ${blocked ? 'disabled' : ''}>AI 提炼人物口吻卡</button>
        <span class="muted">${memory.updatedAt ? `更新于 ${fmtDateTime(memory.updatedAt)}` : '尚未建立记忆库'}</span>
      </div>
    </div>
    <textarea id="memory-editor" class="outline-editor memory-editor" spellcheck="false" placeholder="这里会记录：&#10;## 人物现状&#10;## 关系与人物目标&#10;## 世界观与规则&#10;## 关键事实与时间线&#10;## 伏笔与未解决事项&#10;……&#10;你可以手动填写，也可以等每章批准后由 AI 提议更新。" ${blocked ? 'readonly' : ''}>${esc(memory.text || '')}</textarea>
    <div class="action-hint">可直接编辑并自动保存。建议把人物状态、伤势、位置、知情范围、物品和伏笔状态写清楚；结构化卡片会随记忆库一起进入写作提示词。</div>
    ${(cards.characters.length || cards.foreshadowing.length || cards.voiceCards.length) ? `<div class="structured-memory">
      ${renderMemoryCardList('人物卡', cards.characters, 'characters', (c) => `<b>${esc(c.name)}</b><span class="muted">${esc([c.status, c.goals && `目标：${c.goals}`, c.relationships && `关系：${c.relationships}`, c.notes].filter(Boolean).join('；'))}</span>`)}
      ${renderMemoryCardList('伏笔卡', cards.foreshadowing, 'foreshadowing', (f) => `<b>${esc(f.title)}</b><span class="muted">${esc([f.planted && `埋设 ${f.planted}`, f.plannedPayoff && `计划 ${f.plannedPayoff}`, foreshadowStatusLabel(f.status), f.notes].filter(Boolean).join('；'))}</span>`)}
      ${renderMemoryCardList('人物口吻卡', cards.voiceCards, 'voiceCards', (v) => `<b>${esc(v.character)}</b><span class="muted">${esc([v.voice, v.habits && `习惯：${v.habits}`, v.example && `示例：${v.example}`].filter(Boolean).join('；'))}</span>`)}
    </div>` : '<div class="action-hint">还没有人物/伏笔/口吻卡。批准章节并采纳一次记忆更新，或点击「AI 提炼人物口吻卡」生成。</div>'}
    ${reminder ? `<div class="memory-reminder"><b>${chapter ? `第 ${chapter.number} 章写作提醒` : '写作提醒'}</b><pre>${esc(reminder)}</pre></div>` : ''}
  </div>
  ${pendingHtml}`;
}

/* ========================================================================
 * AI 共创对话：渲染
 * ===================================================================== */
function renderChatView(project, options = {}) {
  const compact = Boolean(options.compact);
  const messages = Array.isArray(project.chat) ? project.chat : [];
  const blocked = isAnyBusy();
  const working = workingChapterOf(project);
  const settings = project.chatSettings || { scope: 'chapter', includeOutline: true, includeDraft: false };
  const chapterScope = settings.scope !== 'book';
  const focusChapter = selectedChapter() || working;
  const notesCount = Array.isArray(project.notes) ? project.notes.length : 0;
  const quickItems = compact
    ? [
        { label: '接下来怎么写？', text: '接下来三章怎么走？' },
        { label: '5 个反转', text: '给我 5 个剧情反转' },
        { label: '起 10 个名字', text: '给这一卷起 10 个名字' },
        { label: '改得像真人', text: '把这段改得更像真人' },
      ]
    : ['接下来三章怎么走？', '给我 5 个剧情反转', '给这一卷起 10 个名字', '把这段改得更像真人', '怎么让主角和配角的口吻区分开？']
      .map((q) => ({ label: q, text: q }));
  const quick = quickItems.map((q) => `<button class="chip" data-action="chat-quick" data-text="${esc(q.text)}" type="button" ${blocked ? 'disabled' : ''}>${esc(q.label)}</button>`).join('');
  const msgHtml = messages.length
    ? messages.map((m, index) => {
        const assistant = m.role === 'assistant';
        const streaming = m.id === state.chatStreamingId;
        const contentHtml = m.content ? esc(m.content) : (streaming ? '<span class="spinner"></span>正在生成…' : '');
        return `<div class="chat-msg ${assistant ? 'assistant' : 'user'}${streaming ? ' streaming' : ''}" data-msg-id="${esc(m.id || '')}">
          <div class="chat-role">${assistant ? 'AI 共创' : '我'}${m.createdAt ? ` · ${fmtDateTime(m.createdAt)}` : ''}</div>
          <div class="chat-content">${contentHtml}</div>
          ${assistant ? `<div class="chat-actions">
            <button class="btn small ghost" data-action="chat-save" data-target="memory" data-index="${index}" type="button" ${blocked ? 'disabled' : ''}>存入记忆库</button>
            <button class="btn small ghost" data-action="chat-save" data-target="outline" data-index="${index}" type="button" ${blocked || project.outline.confirmed ? 'disabled' : ''}>加入大纲</button>
            <button class="btn small ghost" data-action="chat-save" data-target="chapter-outline" data-index="${index}" type="button" ${blocked || !working ? 'disabled' : ''}>加入第${working ? working.number : '-'}章细纲</button>
            <button class="btn small ghost" data-action="chat-save" data-target="note" data-index="${index}" type="button" ${blocked ? 'disabled' : ''}>存入灵感笔记</button>
          </div>` : ''}
        </div>`;
      }).join('')
    : `<div class="empty-state${compact ? ' chat-empty-compact' : ''}"><div class="big">和 AI 一起想一想</div><p>${compact ? '讨论走向、起名或调整口吻；回复可存入记忆库、大纲或当前章细纲。' : '这里不是直接写正文，而是用来讨论剧情走向、人物动机、反转、标题和修改方案。AI 会带着已确认大纲、作品记忆、人物/伏笔/口吻卡和你最近的问题一起思考。'}</p></div>`;
  const chapterLabel = focusChapter ? `第${focusChapter.number}章${focusChapter.title ? ` ${focusChapter.title}` : ''}` : '当前章节';
  return `<div class="card chat-card${compact ? ' chat-compact' : ''}">
    <div class="card-head">
      <div>
        ${compact ? '<h3>AI 共创</h3>' : '<h2>AI 共创对话</h2>'}
        <p>${compact ? '讨论走向、改名、改口吻；回复不会覆盖正文。' : '让 AI 当你的策划搭档：聊走向、出方案、改人物口吻。回复不会自动覆盖正文，可一键存入记忆库、未确认大纲或当前章细纲。'}</p>
      </div>
      <div class="card-actions">
        <button class="btn small ghost" data-action="open-notes" type="button" ${blocked ? 'disabled' : ''}>灵感笔记${notesCount ? ` ${notesCount}` : ''}</button>
        ${messages.length ? `<button class="btn small ghost" data-action="chat-clear" type="button" ${blocked ? 'disabled' : ''}>清空对话</button>` : ''}
      </div>
    </div>
    <div class="chat-context-row">
      <label class="chat-setting">范围
        <select data-chat-setting="scope" ${blocked ? 'disabled' : ''}>
          <option value="chapter" ${chapterScope ? 'selected' : ''}>当前章节</option>
          <option value="book" ${!chapterScope ? 'selected' : ''}>整本书</option>
        </select>
      </label>
      <label class="chat-setting"><input type="checkbox" data-chat-setting="includeOutline" ${settings.includeOutline !== false ? 'checked' : ''} ${blocked || !chapterScope || !focusChapter ? 'disabled' : ''} /> 带细纲</label>
      <label class="chat-setting"><input type="checkbox" data-chat-setting="includeDraft" ${settings.includeDraft ? 'checked' : ''} ${blocked || !chapterScope || !focusChapter ? 'disabled' : ''} /> 带草稿</label>
      <span class="muted chat-focus-label">${chapterScope && focusChapter ? esc(chapterLabel) : '整本书'}</span>
    </div>
    <div class="chat-quick">${quick}</div>
    <div class="chat-messages">${msgHtml}</div>
    <div class="chat-input-row">
      <textarea id="chat-input" class="revise-note chat-input" placeholder="${compact ? '问 AI…（Enter 发送，Shift+Enter 换行）' : '问 AI：接下来三章怎么走？这段怎么写更有真人感？……（Enter 发送，Shift+Enter 换行）'}" ${blocked ? 'disabled' : ''}></textarea>
      <button class="btn primary" data-action="chat-send" type="button" ${blocked ? 'disabled' : ''}>发送</button>
    </div>
    <div class="action-hint">当前上下文：已确认大纲、记忆库、人物/伏笔/口吻卡、写作语气和最近 16 条对话；选择“当前章节”时还会带上选中章节的${settings.includeOutline !== false ? '细纲' : ''}${settings.includeOutline !== false && settings.includeDraft ? '和' : ''}${settings.includeDraft ? '草稿' : ''}。回复可存入灵感笔记，不污染正文。</div>
  </div>`;
}

/* ========================================================================
 * 短剧剧本：渲染
 * ===================================================================== */
function scriptEpisodeCount(project) {
  const episodes = project && project.script && Array.isArray(project.script.episodes) ? project.script.episodes : [];
  return episodes.filter((e) => String(e.content || '').trim()).length;
}

function scriptSelectedChapters(project) {
  const sources = ScriptEngine.scriptSources(project);
  const script = (project && project.script) || {};
  const stored = Array.isArray(script.selectedChapters) ? script.selectedChapters : [];
  const allowed = sources.map((s) => s.token);
  const picked = ScriptEngine.normalizeSourceTokens(stored, allowed);
  if (picked.length || script.selectionInitialized) return picked;
  return allowed;
}

function selectedScriptSources(project, tokens) {
  const sources = ScriptEngine.scriptSources(project);
  const picked = ScriptEngine.normalizeSourceTokens(tokens, sources.map((s) => s.token));
  return picked.map((token) => sources.find((s) => String(s.token) === String(token))).filter(Boolean);
}

function renderScriptView(project) {
  const blocked = isAnyBusy();
  ensureScriptDefaults(project);
  const script = project.script;
  const settings = script.settings || {};
  const sourceList = ScriptEngine.scriptSources(project);
  const approvedSources = sourceList.filter((s) => s.kind === 'approved');
  const customSources = sourceList.filter((s) => s.kind === 'custom');
  if (!sourceList.length) {
    return `<div class="card gate-card">
      <div class="gate-icon"><svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path d="M4 6.5A1.5 1.5 0 0 1 5.5 5h5A1.5 1.5 0 0 1 12 6.5V19H5.5A1.5 1.5 0 0 1 4 17.5v-11Z" stroke="currentColor" stroke-width="1.7"/><path d="M12 6.5A1.5 1.5 0 0 1 13.5 5h5A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5H12V6.5Z" stroke="currentColor" stroke-width="1.7"/></svg></div>
      <h2>还没有可用于改编的章节</h2>
      <p>你可以在「章节创作」里批准小说章节，也可以直接导入自定义章节（TXT / Markdown / DOCX / EPUB / HTML）来生成短剧剧本。</p>
      <div class="actions-row"><button class="btn primary" data-action="import-script-chapters" type="button">导入自定义章节</button><button class="btn" data-action="goto-chapters" type="button">去章节创作</button></div>
    </div>`;
  }
  const selectedTokens = scriptSelectedChapters(project);
  const selectedSet = new Set(selectedTokens.map(String));
  const episodes = Array.isArray(script.episodes) ? script.episodes : [];
  const generated = scriptEpisodeCount(project);
  const sourceLabel = (tokens) => (Array.isArray(tokens) ? tokens : [])
    .map((token) => {
      const src = sourceList.find((s) => String(s.token) === String(token));
      return src ? ScriptEngine.sourceDisplay(src) : String(token);
    })
    .join('、');

  const approvedSelectedCount = approvedSources.filter((src) => selectedSet.has(String(src.token))).length;
  const selectedCustomCount = customSources.filter((src) => selectedSet.has(String(src.token))).length;
  const anyCustomSelected = selectedCustomCount > 0;
  const approvedChecks = approvedSources.length
    ? approvedSources.map((src) => `<label class="script-source-item script-source-check"><input type="checkbox" data-script-source="${esc(String(src.token))}" ${selectedSet.has(String(src.token)) ? 'checked' : ''} ${blocked ? 'disabled' : ''} /><span class="script-source-title-text">${esc(ScriptEngine.sourceDisplay(src))}</span></label>`).join('')
    : '<span class="muted script-source-empty">还没有已批准章节，可以先导入自定义章节，或去「章节创作」批准正文。</span>';
  const customChecks = customSources.length
    ? customSources.map((src) => `<div class="script-source-item script-custom-item">
        <label class="script-source-check"><input type="checkbox" data-script-source="${esc(String(src.token))}" ${selectedSet.has(String(src.token)) ? 'checked' : ''} ${blocked ? 'disabled' : ''} /><span class="script-source-main"><span class="script-source-title-text">${esc(src.title || '未命名章节')}</span><span class="script-source-meta">${esc(String(src.token))} · ${esc(src.sourceFile || '自定义')} · ${fmtWords(Core.countWords(src.content))} 字</span></span></label>
        <button class="btn small ghost" data-action="delete-script-chapter" data-token="${esc(String(src.token))}" type="button" ${blocked ? 'disabled' : ''}>删除</button>
      </div>`).join('')
    : '<span class="muted script-source-empty">还没有自定义章节。可以导入 TXT / Markdown / DOCX / EPUB / HTML 文件，按章节追加到本项目的剧本素材中。</span>';

  const episodesHtml = episodes.map((ep, index) => {
    const n = Number(ep.number) || index + 1;
    const hasContent = Boolean(String(ep.content || '').trim());
    const shots = Array.isArray(ep.shots) ? ep.shots : [];
    const shotSeconds = shots.reduce((sum, shot) => sum + (Number(shot && shot.duration) || 0), 0);
    return `<div class="card script-episode-card" data-script-episode="${n}">
      <div class="script-episode-head">
        <div class="eyebrow">第 ${n} 集${Array.isArray(ep.sourceChapters) && ep.sourceChapters.length ? ` · 来源：${esc(sourceLabel(ep.sourceChapters))}` : ''}</div>
        <input class="title-input script-episode-title" data-script-episode-title="${n}" type="text" value="${esc(ep.title || '')}" placeholder="本集标题" spellcheck="false" ${blocked ? 'disabled' : ''} />
        <div class="chapter-status"><span class="pill ${hasContent ? 'approved' : 'locked'}">${hasContent ? '已生成剧本' : '待生成剧本'}</span></div>
      </div>
      <textarea class="outline-mini-editor" data-script-episode-summary="${n}" rows="2" placeholder="本集梗概（可编辑）" spellcheck="false" ${blocked ? 'readonly' : ''}>${esc(ep.summary || '')}</textarea>
      <div class="actions-row">
        <button class="btn small primary" data-action="generate-script-episode" data-episode="${n}" type="button" ${blocked ? 'disabled' : ''}>${hasContent ? '重新生成本集' : '生成本集剧本'}</button>
        <button class="btn small ghost" data-action="generate-episode-shots" data-episode="${n}" type="button" ${blocked || !hasContent ? 'disabled' : ''}>${Array.isArray(ep.shots) && ep.shots.length ? '重新生成视频提示词' : '生成视频提示词'}</button>
        <button class="btn small ghost" data-action="add-episode-shot" data-episode="${n}" type="button" ${blocked || !hasContent ? 'disabled' : ''}>添加镜头</button>
        ${hasContent ? `<span class="muted">字数 ${fmtWords(Core.countWords(ep.content))} · ${ep.updatedAt ? fmtDateTime(ep.updatedAt) : ''}</span>` : ''}
      </div>
      <textarea class="draft-editor script-content-editor" data-script-episode-content="${n}" placeholder="本集剧本会出现在这里；也可以直接编辑。" spellcheck="false" ${blocked ? 'readonly' : ''}>${esc(ep.content || '')}</textarea>
      ${shots.length ? `<details class="script-shots" open><summary>分镜 / AI 视频提示词（${shots.length} 个镜头 · 约 ${shotSeconds} 秒）</summary>
        <div class="script-shot-list">${shots.map((shot, shotIndex) => `<div class="script-shot-item">
          <div class="script-shot-head">
            <b>镜头 ${esc(shot.shot)}${shot.scene ? ` · ${esc(shot.scene)}` : ''}${shot.duration ? ` · ${esc(shot.duration)} 秒` : ''}</b>
            <span class="script-shot-actions">
              <button class="btn small ghost" data-action="edit-episode-shot" data-episode="${n}" data-shot-index="${shotIndex}" type="button" ${blocked ? 'disabled' : ''}>编辑</button>
              <button class="btn small ghost danger" data-action="delete-episode-shot" data-episode="${n}" data-shot-index="${shotIndex}" type="button" ${blocked ? 'disabled' : ''}>删除</button>
            </span>
          </div>
          <div>${esc(shot.visual || '')}</div>
          ${shot.dialogue ? `<div class="muted">台词 / 动作：${esc(shot.dialogue)}</div>` : ''}
          ${shot.negative ? `<div class="muted">负面提示词：${esc(shot.negative)}</div>` : ''}
        </div>`).join('')}</div></details>` : ''}
    </div>`;
  }).join('');

  return `<div class="card script-settings-card">
    <div class="card-head">
      <div>
        <h2>小说改编短剧</h2>
        <p>把已批准的小说章节和自定义导入章节自动改编成可直接拍摄的短剧剧本：先生成<strong>分集大纲</strong>，再逐集生成<strong>剧本正文</strong>。每集还可以生成<strong>分镜 / AI 视频提示词</strong>，并导出分镜表或制作表（CSV 或 XLSX）。</p>
      </div>
      <div class="card-actions">
        ${state.script.busy
          ? `<button class="btn danger" data-action="stop-script" type="button">停止生成</button>`
          : ''}
      </div>
    </div>
    ${state.script.busy ? `<div class="library-progress script-progress"><div class="library-progress-row"><span class="spinner"></span><span class="grow">${esc((state.script.progress && state.script.progress.label) || 'AI 正在改编剧本…')}</span></div></div>` : ''}
    <div class="script-settings-grid">
      <div class="field span-2">选择要改编的素材来源（默认全选）
        <div class="script-source-group">
          <div class="script-source-head"><div class="script-source-title">已批准小说章节</div><div class="script-source-count">已选 ${approvedSelectedCount} / ${approvedSources.length}</div></div>
          <div class="script-source-list">${approvedChecks}</div>
        </div>
        <div class="script-source-group custom-source-group">
          <div class="script-source-head">
            <div class="script-source-title">自定义导入章节 <span class="muted">共 ${customSources.length} 章，已选 ${selectedCustomCount} 章</span></div>
            <div class="script-source-actions">
              ${customSources.length ? `<button class="btn small ghost" data-action="toggle-script-custom-selection" type="button" ${blocked ? 'disabled' : ''}>${anyCustomSelected ? '取消自定义全选' : '全选自定义章节'}</button>
              <button class="btn small ghost" data-action="clear-script-custom" type="button" ${blocked ? 'disabled' : ''}>清空自定义章节</button>` : ''}
              <button class="btn small" data-action="import-script-chapters" type="button" ${blocked ? 'disabled' : ''}>导入自定义章节</button>
            </div>
          </div>
          <div class="script-source-list custom-list">${customChecks}</div>
        </div>
        <div class="action-hint">自定义章节不会写入小说正文或参考书库，只用于本项目的短剧改编。导入时会自动识别 TXT / Markdown / DOCX / EPUB / HTML 的章节并分章；新导入的章节会自动勾选。</div>
      </div>
      <label class="field">目标集数（留空由 AI 决定）
        <input id="script-episode-count" type="number" min="1" max="500" step="1" value="${Number(settings.episodeCount) || ''}" placeholder="自动" ${blocked ? 'disabled' : ''} />
      </label>
      <label class="field">每集参考时长（秒）
        <input id="script-duration" type="number" min="15" max="600" step="5" value="${Number(settings.durationSeconds) || 90}" ${blocked ? 'disabled' : ''} />
      </label>
      <label class="field">剧本形式
        <select id="script-style" ${blocked ? 'disabled' : ''}>
          <option value="short" ${settings.style !== 'storyboard' ? 'selected' : ''}>短剧剧本（场次 / 场景 / 动作 / 对白）</option>
          <option value="storyboard" ${settings.style === 'storyboard' ? 'selected' : ''}>分镜脚本（镜号 / 景别 / 画面 / 台词 / 音效）</option>
        </select>
      </label>
      <label class="field span-2">额外改编要求（可选）
        <textarea id="script-extra" rows="2" placeholder="例如：每集 60–90 秒，节奏更快；第一集 3 秒内必须出现强冲突；保留原著的克制语气，不要夸张狗血。" ${blocked ? 'disabled' : ''}>${esc(settings.extra || '')}</textarea>
      </label>
    </div>
    <div class="actions-row">
      <button class="btn primary" data-action="auto-script" type="button" ${blocked ? 'disabled' : ''}>一键转换全部剧本</button>
      <button class="btn" data-action="generate-script-outline" type="button" ${blocked ? 'disabled' : ''}>${episodes.length ? '重新生成分集大纲' : 'AI 生成分集大纲'}</button>
      ${episodes.some((e) => String(e.content || '').trim()) ? `<button class="btn ghost" data-action="generate-all-shots" type="button" ${blocked ? 'disabled' : ''}>批量生成全部分镜</button>` : ''}
      ${episodes.length ? `<button class="btn ghost" data-action="clear-script" type="button" ${blocked ? 'disabled' : ''}>清空分集</button>` : ''}
      <span class="spacer"></span>
      ${generated ? `<button class="btn" data-action="export-script" data-format="docx" type="button">导出 Word</button><button class="btn" data-action="export-script" data-format="md" type="button">导出 Markdown</button><button class="btn" data-action="export-script" data-format="txt" type="button">导出 TXT</button><button class="btn ghost" data-action="export-script" data-format="production-xlsx" type="button">导出制作表 XLSX</button><button class="btn ghost" data-action="export-script" data-format="shots-xlsx" type="button">导出分镜 XLSX</button><button class="btn ghost" data-action="export-script" data-format="production-csv" type="button">导出制作表 CSV</button><button class="btn ghost" data-action="export-script" data-format="shots-csv" type="button">导出分镜 CSV</button>` : ''}
    </div>
    <div class="action-hint">一键转换会先重新生成分集大纲，再逐集生成剧本，可能调用多次 AI（消耗 API 额度）；可以随时停止，已生成的集数会保存。AI 改编是辅助初稿，请自行检查事实与人物一致性。</div>
  </div>
  ${episodes.length
    ? `<div class="script-episodes">${episodesHtml}</div>`
    : `<div class="card"><div class="empty-state"><div class="big">还没有分集大纲</div><p>点击「AI 生成分集大纲」，AI 会根据所选章节规划每集的内容；确认或修改后，再生成每集剧本。</p></div></div>`}`;
}

/* ========================================================================
 * 拆书学习（写作语气）：渲染
 * ===================================================================== */
function bookStatusInfo(book) {
  const a = book.analysis || {};
  const busy = state.library.busy && state.library.activeBookId === book.id;
  const hasStyle = Boolean(a.styleProfile);
  if (busy) return { badge: '<span class="pill working">AI 学习中</span>', label: '学习中', partial: hasStyle, busy: true };
  if (hasStyle) return { badge: '<span class="pill confirmed">✓ 已学习语气</span>', label: '已学习', partial: true, busy: false };
  return { badge: '<span class="pill locked">待学习</span>', label: '待学习', partial: false, busy: false };
}

function libraryRootPath() {
  return (state.info && state.info.libraryRoot) || '';
}

function renderLibraryCard(b) {
  const status = b.hasStyle
    ? '<span class="pill approved">已学习语气</span>'
    : b.analysisStatus === 'partial'
      ? '<span class="pill draft">部分完成</span>'
      : '<span class="pill locked">待学习</span>';
  return `<button class="library-card" data-book-id="${esc(b.id)}" type="button">
    <div class="lib-card-title">${esc(b.title)}</div>
    <div class="lib-card-sub">${b.author ? `${esc(b.author)} · ` : ''}${esc((b.sourceFormat || '').toUpperCase())}${b.sourceFile ? ` · ${esc(b.sourceFile)}` : ''}</div>
    <div class="lib-card-stats">
      <span>${b.chapterCount} 章</span><span>${fmtWords(b.totalChars)} 字</span>
      <span>只学前 ${b.sampledChapterCount || Math.min(10, b.chapterCount)} 章</span>
    </div>
    <div class="lib-card-tags">${status}${b.hasStyle && b.styleName ? `<span class="pill">${esc(b.styleName)}</span>` : ''}</div>
    <div class="lib-card-foot"><span>导入于 ${fmtDateTime(b.importedAt)}</span><span class="lib-card-arrow">→</span></div>
  </button>`;
}

function renderLibraryOverview() {
  const books = state.library.books;
  return `<div class="main-inner library-view">
    ${apiBanner()}
    <div class="library-hero">
      <div class="kicker">拆书学习 · 只学写作语气</div>
      <h1>只学语气，<br/>让文字更像真人。</h1>
      <p>导入一本喜欢的小说，只读取前 10 章，让 AI 提炼作者的写作语气、句式节奏、用词、对话和描写方式。不做大纲、线索或剧情分析。学完后到作品的「写作语气」里勾选启用，之后写大纲、细纲、正文与续写时会自动参考这种语气。</p>
      <div class="landing-actions">
        <button class="btn primary large" data-action="import-books" type="button">＋ 导入参考小说</button>
        <span class="muted">已学习 ${state.styleProfiles.length} 种写作语气</span>
      </div>
      <div class="library-steps">
        <div class="library-step"><div class="num">01 / 导入</div><div class="t">TXT / MD / DOCX / EPUB</div><div class="d">自动识别章节并保存到本地参考书库，原文不上传。</div></div>
        <div class="library-step"><div class="num">02 / 只读前 10 章</div><div class="t">不分析全本</div><div class="d">每次只读取前 10 章，每章截取开头与结尾样本，避免长篇撑爆上下文。</div></div>
        <div class="library-step"><div class="num">03 / 学习语气</div><div class="t">只关注语言风格</div><div class="d">提炼语气、节奏、用词、对话、描写密度与真人感要点；不再分析大纲、线索和人物。</div></div>
        <div class="library-step"><div class="num">04 / 用于创作</div><div class="t">在作品里勾选</div><div class="d">在小说作品页点「写作语气」选择参考；AI 只模仿语言风格，不照抄原句、人物和情节。</div></div>
      </div>
      ${libraryRootPath() ? `<div class="library-meta-path">参考书库位置：${esc(libraryRootPath())}</div>` : ''}
    </div>
    ${books.length
      ? `<div class="library-section-title">我的参考书 <span class="muted">共 ${books.length} 本</span></div>
         <div class="library-grid">${books.map(renderLibraryCard).join('')}</div>`
      : `<div class="card"><div class="empty-state">
          <div class="icon-round"><svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path d="M5 5.5A1.5 1.5 0 0 1 6.5 4h5.3a1.5 1.5 0 0 1 1.5 1.5V20H6.5A1.5 1.5 0 0 1 5 18.5v-13Z" stroke="currentColor" stroke-width="1.7"/><path d="M13.3 5.5A1.5 1.5 0 0 1 14.8 4h3.7A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-5.2V5.5Z" stroke="currentColor" stroke-width="1.7"/></svg></div>
          <div class="big">还没有参考书</div>
          <p>导入一本你喜欢的完本小说吧。支持 TXT、Markdown、DOCX、EPUB；没有章节标题的 TXT 也会自动按段落切分。学写作语气只看前 10 章。</p>
          <div class="actions-row" style="justify-content:center"><button class="btn primary" data-action="import-books" type="button">导入第一本参考小说</button></div>
        </div></div>`}
  </div>`;
}

function renderLibraryProgress(progress) {
  const p = progress || { label: 'AI 正在学习写作语气…' };
  const total = Number(p.total) || 0;
  const done = Number(p.done) || 0;
  const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return `<div class="library-progress">
    <div class="library-progress-row">
      <span class="spinner"></span>
      <span class="grow">${esc(p.label || 'AI 正在学习写作语气…')}</span>
      ${total ? `<span class="muted">${done}/${total}</span>` : ''}
      ${state.library.busy ? '<button class="btn small danger" data-action="stop-analysis" type="button">停止学习</button>' : ''}
    </div>
    ${total ? `<div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>` : ''}
  </div>`;
}

function renderLibrary() {
  const lib = state.library;
  if (!lib.books.length) return renderLibraryOverview();
  if (lib.book) return renderBookView(lib.book);
  return renderLibraryOverview();
}

function renderBookView(book) {
  const lib = state.library;
  const a = book.analysis || {};
  const statusInfo = bookStatusInfo(book);
  const busy = lib.busy;
  const tab = lib.tab === 'chapters' ? 'chapters' : 'style';
  const body = tab === 'chapters' ? renderBookPreviewTab(book) : renderBookStyleTab(book);
  const sampled = Math.min(10, book.chapterCount);

  return `<div class="main-inner library-view">
    <div class="project-top">
      <div>
        <div class="project-title-row"><h1>${esc(book.title)}</h1>${statusInfo.badge}</div>
        <div class="project-sub">
          ${book.author ? `<span>${esc(book.author)}</span>` : ''}
          <span>${book.chapterCount} 章</span>
          <span>${fmtWords(book.totalChars)} 字</span>
          <span>只学习前 ${sampled} 章</span>
          <span>来源：${esc(book.sourceFile || (book.sourceFormat || '').toUpperCase())}</span>
          <span>导入于 ${fmtDateTime(book.importedAt)}</span>
        </div>
      </div>
      <div class="project-actions">
        ${busy
          ? `<button class="btn primary" type="button" disabled><span class="spinner"></span> AI 学习中…</button><button class="btn danger" data-action="stop-analysis" type="button">停止学习</button>`
          : `<button class="btn primary" data-action="learn-style" type="button">${a.styleProfile ? '重新学习写作语气' : '学习写作语气（前 10 章）'}</button>`}
        <button class="btn small ghost" data-action="library-home" type="button" ${busy ? 'disabled' : ''}>返回书库</button>
        <button class="btn small ghost" data-action="library-edit-meta" type="button" ${busy ? 'disabled' : ''}>编辑信息</button>
        <button class="btn small ghost" data-action="library-reveal" type="button">打开目录</button>
        <button class="btn small ghost danger" data-action="library-delete" type="button" ${busy ? 'disabled' : ''}>删除</button>
      </div>
    </div>
    <nav class="tabs">
      <button class="tab ${tab === 'style' ? 'active' : ''}" data-action="open-library-tab" data-tab="style" type="button"><span class="step">1</span>写作语气${a.styleProfile ? '<span class="tab-check">✓</span>' : ''}</button>
      <button class="tab ${tab === 'chapters' ? 'active' : ''}" data-action="open-library-tab" data-tab="chapters" type="button"><span class="step">2</span>原文预览</button>
    </nav>
    ${apiBanner()}
    ${busy ? renderLibraryProgress(lib.progress) : ''}
    ${body}
  </div>`;
}

function renderStyleLearningOptions(book) {
  const a = book.analysis || {};
  const busy = state.library.busy;
  const focus = Array.isArray(a.styleFocus) && a.styleFocus.length ? a.styleFocus : ['narration', 'dialogue', 'rhythm'];
  const options = [
    ['narration', '叙述语气与描写'],
    ['dialogue', '对白与人物语言'],
    ['rhythm', '句式与节奏'],
  ];
  return `<div class="card style-learning-options">
    <div class="card-head">
      <div>
        <h3>学习范围与样本（只学写作语气）</h3>
        <p>可以只学习叙述、对白或节奏中的一部分；也可以手动粘贴样本段落，替代自动读取前 10 章。</p>
      </div>
    </div>
    <div class="style-focus-options">
      <b>本次学习重点：</b>
      ${options.map(([key, label]) => `<label class="checkbox-row"><input type="checkbox" data-style-focus="${key}" ${focus.includes(key) ? 'checked' : ''} ${busy ? 'disabled' : ''} /> ${label}</label>`).join('')}
    </div>
    <label class="field">自定义样本（可选）
      <textarea id="style-sample-editor" class="outline-mini-editor" rows="5" placeholder="留空则自动只读取前 10 章。粘贴你选的样本段落后，下一次学习只使用这段样本；建议 1000～5000 字。" spellcheck="false" ${busy ? 'readonly' : ''}>${esc(a.sampleOverride || '')}</textarea>
    </label>
    <div class="action-hint">学习只会分析语言风格，不分析剧情、大纲、人物或伏笔；不会照抄原句。重新学习会覆盖当前写作语气档案。</div>
  </div>`;
}

function renderBookStyleTab(book) {
  const a = book.analysis || {};
  const p = a.styleProfile;
  const busy = state.library.busy;
  if (!p) {
    return `<div class="card gate-card">
      <div class="gate-icon"><svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path d="M12 3l1.9 5.3L19 10l-5.1 1.7L12 17l-1.9-5.3L5 10l5.1-1.7L12 3Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg></div>
      <h2>学习作者的写作语气</h2>
      <p>只读取这本书的前 10 章，只分析语言风格：叙述语气、句式节奏、用词、对话、描写密度、情绪表达和真人感要点。不分析大纲、结构、人物弧光或线索伏笔。</p>
      <div class="actions-row"><button class="btn primary" data-action="learn-style" type="button" ${busy ? 'disabled' : ''}>开始学习写作语气</button></div>
    </div>
    ${renderStyleLearningOptions(book)}`;
  }
  const dims = Array.isArray(p.dimensions) ? p.dimensions : [];
  const dimHtml = dims.map((d) => `<div class="style-dimension">
    <div class="style-dim-label">${esc(d.label || '语言特征')}</div>
    ${d.observation ? `<div class="style-dim-obs"><b>观察：</b>${esc(d.observation)}</div>` : ''}
    ${d.rule ? `<div class="style-dim-rule"><b>写法：</b>${esc(d.rule)}</div>` : ''}
  </div>`).join('');
  const dos = Array.isArray(p.dos) ? p.dos : [];
  const donts = Array.isArray(p.donts) ? p.donts : [];
  const meta = a.sampleMeta || {};
  return `<div class="card style-card">
    <div class="card-head">
      <div>
        <h2>${esc(p.name || '写作语气')}</h2>
        <p>${esc(p.summary || '')}</p>
      </div>
      <div class="chapter-status"><span class="pill approved">只学语气</span></div>
    </div>
    <div class="style-meta">只读取前 ${meta.sampledChapterCount || Math.min(10, book.chapterCount)} 章 · 样本约 ${fmtWords(meta.sampleChars || 0)} 字${a.updatedAt ? ` · 学习于 ${fmtDateTime(a.updatedAt)}` : ''}</div>
    ${dimHtml ? `<div class="style-dimensions">${dimHtml}</div>` : ''}
    <div class="style-columns">
      ${dos.length ? `<div class="style-column"><h3>写作时这样做</h3><ul>${dos.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
      ${donts.length ? `<div class="style-column"><h3>需要避免</h3><ul>${donts.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
    </div>
    <div class="style-prompt-block">
      <label class="field">给 AI 的写作语气指令（可直接修改，会自动保存）
        <textarea id="style-prompt-editor" class="outline-mini-editor style-prompt-editor" spellcheck="false" ${busy ? 'readonly' : ''}>${esc(p.stylePrompt || '')}</textarea>
      </label>
      <div class="action-hint">在「小说创作」的作品页点击「写作语气」，勾选本档案后生效。只模仿语言风格，不照抄原句、人物、设定或情节。若觉得某条语气不适合，可以直接修改或删除对应文字。</div>
    </div>
  </div>
  ${renderStyleLearningOptions(book)}`;
}

function renderBookPreviewTab(book) {
  const lib = state.library;
  const chapters = Array.isArray(book.chapters) ? book.chapters : [];
  const preview = lib.previewChapter;
  const list = chapters.map((c) => {
    const active = preview && preview.number === c.number;
    return `<button class="chapter-item ${active ? 'active' : ''}" data-preview-chapter="${c.number}" type="button">
      <span class="ci-num">${c.number}</span>
      <span class="ci-main">
        <span class="ci-title">${esc(c.title || `第 ${c.number} 章`)}</span>
        <span class="ci-sub">${fmtWords(c.chars)} 字</span>
      </span>
    </button>`;
  }).join('');
  let reader;
  if (lib.previewLoading) {
    reader = '<div class="card"><div class="loading-screen"><span class="spinner"></span>正在读取原文…</div></div>';
  } else if (preview) {
    reader = `<div class="chapter-head"><div><div class="eyebrow">第 ${preview.number} 章 · 原文预览</div><h2 class="reader-title">${esc(preview.title || '未命名章节')}</h2></div></div>
      <article class="reader"><div class="reader-body">${esc(preview.content)}</div></article>`;
  } else {
    reader = '<div class="card"><div class="empty-state"><div class="big">选择章节查看原文</div><p>原文只在本机读取，不会上传到任何服务器。</p></div></div>';
  }
  return `<div class="chapters-layout">
    <aside class="card chapter-list-card">
      <div class="chapter-list-head"><b>原文目录</b><span>共 ${chapters.length} 章</span></div>
      <div class="chapter-list">${list}</div>
    </aside>
    <section class="workspace">${reader}</section>
  </div>`;
}

