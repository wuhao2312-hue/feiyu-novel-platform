/* ========================================================================
 * 事件委托
 * ===================================================================== */
async function runAction(action, el) {
  switch (action) {
    case 'new-project':
      state.creating = true;
      render();
      break;
    case 'cancel-create':
      state.creating = false;
      render();
      break;
    case 'open-settings':
      openSettings();
      break;
    case 'open-style-selector':
      openStyleSelector('project');
      break;
    case 'open-chapter-style-selector':
      openStyleSelector('chapter');
      break;
    case 'open-style-compare':
      openStyleCompare();
      break;
    case 'toggle-chapter-list':
      state.chapterListCollapsed = !state.chapterListCollapsed;
      if (state.project) {
        try { localStorage.setItem(`feiyu.chapterListCollapsed.${state.project.id}`, state.chapterListCollapsed ? '1' : '0'); } catch {}
      }
      render();
      break;
    case 'jump-writing-chapter': {
      const ch = workingChapterOf(state.project);
      if (ch) {
        state.chapterSearch = '';
        state.chapterFilter = 'all';
        selectChapter(ch.id);
      }
      break;
    }
    case 'chapter-options':
      await openChapterOptions();
      break;
    case 'tone-review-chapter':
      await toneReviewCurrentChapter();
      break;
    case 'rewrite-by-review':
      await rewriteByReview();
      break;
    case 'apply-review-issue':
      await applyReviewIssue(el.dataset.reviewKind || 'review', Number(el.dataset.issueIndex));
      break;
    case 'book-audit':
      await bookAudit();
      break;
    case 'gen-voice-cards':
      await generateVoiceCards();
      break;
    case 'delete-memory-card':
      await deleteMemoryCard(el.dataset.kind, Number(el.dataset.index));
      break;
    case 'edit-memory-card':
      editMemoryCard(el.dataset.kind, Number(el.dataset.index));
      break;
    case 'open-memory-history':
      openMemoryHistory();
      break;
    case 'open-story-timeline':
      openStoryTimeline();
      break;
    case 'chat-send':
      await sendChatMessage(document.getElementById('chat-input')?.value || '');
      break;
    case 'chat-quick':
      await sendChatMessage(el.dataset.text || '');
      break;
    case 'chat-save':
      await saveChatMessage(Number(el.dataset.index), el.dataset.target);
      break;
    case 'chat-clear':
      await clearChat();
      break;
    case 'open-notes':
      openNotesModal();
      break;
    case 'stop-busy': {
      const activeIds = state.activeAIStreams ? Array.from(state.activeAIStreams) : [];
      if (typeof state.busyCancel === 'function') state.busyCancel();
      activeIds.forEach((id) => {
        try { api.aiAbort(id); } catch { /* ignore */ }
      });
      if (activeIds.length) toast('正在停止当前 AI 请求…', '');
      else if (typeof state.busyCancel !== 'function') toast('当前没有可停止的 AI 请求。', 'warn');
      break;
    }
    case 'generate-outline':
      await runOutline('generate');
      break;
    case 'revise-outline':
      await runOutline('revise');
      break;
    case 'confirm-outline':
      await confirmOutline();
      break;
    case 'unconfirm-outline':
      await unconfirmOutline();
      break;
    case 'goto-chapters':
      switchView('chapters');
      break;
    case 'goto-outline':
      switchView('outline');
      break;
    case 'gen-chapter-outline':
      await runChapterOutline();
      break;
    case 'stop-ai':
      stopAI();
      break;
    case 'gen-draft':
      await runDraft('generate');
      break;
    case 'continue-draft':
      await runDraft('continue');
      break;
    case 'approve-chapter':
      await approveChapter();
      break;
    case 'clear-draft':
      await clearDraft();
      break;
    case 'review-chapter':
      await reviewCurrentChapter();
      break;
    case 'prewrite-briefing':
      openPrewriteBriefing();
      break;
    case 'chapter-history':
      openChapterHistory();
      break;
    case 'outline-history':
      openOutlineHistory();
      break;
    case 'accept-memory-pending':
      await acceptMemoryPending();
      break;
    case 'discard-memory-pending':
      await discardMemoryPending();
      break;
    case 'refresh-backups':
      await refreshBackups().catch((error) => toast(cleanError(error), 'error'));
      break;
    case 'restore-backup':
      await restoreBackupFile(el.dataset.file);
      break;
    case 'generate-script-outline':
      await generateScriptOutline();
      break;
    case 'import-script-chapters':
      await importScriptChapters();
      break;
    case 'delete-script-chapter':
      await deleteScriptChapter(el.dataset.token);
      break;
    case 'toggle-script-custom-selection':
      await toggleScriptCustomSelection();
      break;
    case 'clear-script-custom':
      await clearScriptCustomChapters();
      break;
    case 'generate-script-episode':
      await generateScriptEpisode(Number(el.dataset.episode));
      break;
    case 'generate-episode-shots':
      await generateEpisodeShots(Number(el.dataset.episode));
      break;
    case 'auto-script':
      await autoConvertScript();
      break;
    case 'generate-all-shots':
      await generateAllEpisodeShots();
      break;
    case 'add-episode-shot':
      openEpisodeShotEditor(Number(el.dataset.episode), null);
      break;
    case 'edit-episode-shot':
      openEpisodeShotEditor(Number(el.dataset.episode), Number(el.dataset.shotIndex));
      break;
    case 'delete-episode-shot':
      await deleteEpisodeShot(Number(el.dataset.episode), Number(el.dataset.shotIndex));
      break;
    case 'stop-script':
      stopScript();
      break;
    case 'clear-script':
      await clearScript();
      break;
    case 'export-script':
      await exportScript(el.dataset.format || 'md');
      break;
    case 'start-next-chapter':
      await startNextChapter();
      break;
    case 'select-working': {
      const ch = workingChapterOf(state.project);
      if (ch) selectChapter(ch.id);
      break;
    }
    case 'select-latest': {
      const ch = latestChapterOf(state.project);
      if (ch) selectChapter(ch.id);
      break;
    }
    case 'reveal-project':
      try { await api.revealProject(state.project.id); }
      catch (error) { toast(cleanError(error), 'error'); }
      break;
    case 'delete-project':
      await deleteProject();
      break;
    case 'export':
      await exportBook(el.dataset.format || 'txt');
      break;
    case 'open-book-packaging':
      await openBookPackaging();
      break;
    case 'export-backup':
      await exportBackupPack();
      break;
    case 'import-backup':
      await importBackupPack();
      break;
    case 'import-books':
      await importBooks();
      break;
    case 'learn-style':
      await learnBookStyle();
      break;
    case 'stop-analysis':
      stopBookAnalysis();
      break;
    case 'library-home':
      libraryHome();
      break;
    case 'library-delete':
      await deleteBook();
      break;
    case 'library-edit-meta':
      editBookMeta();
      break;
    case 'library-reveal':
      try { await api.libraryReveal(state.library.book ? state.library.book.id : null); }
      catch (error) { toast(cleanError(error), 'error'); }
      break;
    case 'open-library-tab':
      await openLibraryTab(el.dataset.tab);
      break;
    default:
      break;
  }
}

function updateOutlineIndicators() {
  const project = state.project;
  if (!project) return;
  const text = project.outline.text || '';
  const countEl = document.getElementById('outline-count');
  if (countEl) countEl.textContent = `${Core.countWords(text)} 字${project.outline.confirmed ? ' · 已确认' : ' · 草稿'}`;
  const confirmBtn = document.querySelector('[data-action="confirm-outline"]');
  if (confirmBtn) confirmBtn.disabled = Boolean(state.stream || state.busy) || !text.trim();
  const reviseBtn = document.querySelector('[data-action="revise-outline"]');
  if (reviseBtn) reviseBtn.disabled = Boolean(state.stream || state.busy) || !text.trim();
}

function updateChapterActionStates() {
  const ch = selectedWorkingChapter();
  if (!ch) return;
  const blocked = isAnyBusy();
  const hasOutline = Boolean(ch.outline && ch.outline.trim());
  const hasDraft = Boolean(ch.draft && ch.draft.trim());
  const genBtn = document.querySelector('[data-action="gen-draft"]');
  if (genBtn) {
    genBtn.disabled = blocked || !hasOutline;
    genBtn.textContent = hasDraft ? '重新生成' : '生成正文草稿';
  }
  const continueBtn = document.querySelector('[data-action="continue-draft"]');
  if (continueBtn) continueBtn.disabled = blocked || !hasOutline || !hasDraft;
  const approveBtn = document.querySelector('[data-action="approve-chapter"]');
  if (approveBtn) approveBtn.disabled = blocked || !hasDraft;
  const clearBtn = document.querySelector('[data-action="clear-draft"]');
  if (clearBtn) clearBtn.disabled = blocked || !hasDraft;
  const countEl = document.getElementById('draft-count');
  if (countEl) countEl.textContent = String(Core.countWords(ch.draft || ''));
  const pill = document.getElementById('chapter-status-pill');
  if (pill) {
    const isDraft = ch.status === 'draft';
    pill.className = `pill ${isDraft ? 'draft' : 'locked'}`;
    pill.textContent = isDraft ? '草稿待审批' : '待规划';
  }
}

function handleMainInput(event) {
  const el = event.target;
  if (!el) return;
  const inputProject = state.project;
  if (inputProject && el.dataset && (el.dataset.scriptEpisodeTitle !== undefined || el.dataset.scriptEpisodeSummary !== undefined || el.dataset.scriptEpisodeContent !== undefined)) {
    const script = ensureScriptDefaults(inputProject);
    const key = el.dataset.scriptEpisodeTitle !== undefined ? 'title' : el.dataset.scriptEpisodeSummary !== undefined ? 'summary' : 'content';
    const numberRaw = key === 'title' ? el.dataset.scriptEpisodeTitle : key === 'summary' ? el.dataset.scriptEpisodeSummary : el.dataset.scriptEpisodeContent;
    const ep = script.episodes.find((e) => Number(e.number) === Number(numberRaw));
    if (ep) {
      ep[key] = el.value;
      ep.updatedAt = nowIso();
      script.updatedAt = nowIso();
      scheduleSave();
    }
    return;
  }
  const id = el.id;
  if (!id) return;
  if (id === 'style-prompt-editor') {
    const book = state.library.book;
    if (!book || state.library.busy || !book.analysis || !book.analysis.styleProfile) return;
    book.analysis.styleProfile.stylePrompt = el.value;
    book.analysis.updatedAt = nowIso();
    scheduleLibrarySave();
    return;
  }
  if (id === 'style-sample-editor') {
    const book = state.library.book;
    if (!book || state.library.busy || !book.analysis) return;
    book.analysis.sampleOverride = el.value;
    book.analysis.updatedAt = nowIso();
    scheduleLibrarySave();
    return;
  }
  const project = state.project;
  if (!project) return;

  if (id === 'chapter-search-input') {
    state.chapterSearch = el.value;
    applyChapterFilterDom();
    return;
  }
  if (id === 'memory-editor') {
    if (!project.memory) project.memory = { text: '', updatedAt: '', pending: null };
    project.memory.text = el.value;
    project.memory.updatedAt = nowIso();
    scheduleSave();
    return;
  }
  if (id === 'memory-pending-editor') {
    if (!project.memory || !project.memory.pending) return;
    project.memory.pending.text = el.value;
    scheduleSave();
    return;
  }
  if (id === 'script-episode-count' || id === 'script-duration' || id === 'script-extra') {
    const script = ensureScriptDefaults(project);
    if (id === 'script-episode-count') {
      const n = Math.floor(Number(el.value) || 0);
      script.settings.episodeCount = n > 0 ? n : 0;
    } else if (id === 'script-duration') {
      const n = Math.round(Number(el.value) || 90);
      script.settings.durationSeconds = Math.min(600, Math.max(15, n));
    } else {
      script.settings.extra = el.value;
    }
    script.updatedAt = nowIso();
    scheduleSave();
    return;
  }

  if (id === 'idea-title') {
    project.title = el.value;
    const h1 = document.getElementById('project-title-h1');
    if (h1) h1.textContent = projectTitleOf(project);
    if (el.value.trim()) {
      scheduleSave();
    } else {
      state.save.dirty = true;
      updateSaveStatus('书名不能为空', 'error');
    }
    return;
  }
  if (id === 'idea-genre' || id === 'idea-logline' || id === 'idea-protagonist' || id === 'idea-world' || id === 'idea-style' || id === 'idea-extra') {
    if (!project.idea) project.idea = {};
    project.idea[id.slice('idea-'.length)] = el.value;
    scheduleSave();
    return;
  }
  if (id === 'outline-editor') {
    if (project.outline.confirmed || state.stream) return;
    project.outline.text = el.value;
    project.outline.updatedAt = nowIso();
    updateOutlineIndicators();
    scheduleManualSnapshot('outline');
    scheduleSave();
    return;
  }
  if (id === 'chapter-title-input') {
    const ch = selectedChapter();
    if (!ch || ch.status === 'approved') return;
    ch.title = el.value;
    ch.review = null;
    ch.toneReview = null;
    ch.updatedAt = nowIso();
    scheduleSave();
    return;
  }
  if (id === 'chapter-outline-input') {
    const ch = selectedWorkingChapter();
    if (!ch) return;
    ch.outline = el.value;
    ch.review = null;
    ch.toneReview = null;
    ch.updatedAt = nowIso();
    updateChapterActionStates();
    scheduleSave();
    return;
  }
  if (id === 'draft-input') {
    const ch = selectedWorkingChapter();
    if (!ch || state.stream) return;
    ch.draft = el.value;
    ch.status = el.value.trim() ? 'draft' : 'planned';
    ch.review = null;
    ch.toneReview = null;
    ch.updatedAt = nowIso();
    updateChapterActionStates();
    scheduleManualSnapshot('draft');
    scheduleSave();
    return;
  }
}

function scheduleManualSnapshot(kind) {
  clearTimeout(state.snapTimer);
  const projectId = state.project && state.project.id;
  const chapterId = selectedWorkingChapter() ? selectedWorkingChapter().id : null;
  if (!projectId) return;
  state.snapTimer = setTimeout(async () => {
    const project = state.project;
    if (!project || project.id !== projectId) return;
    try {
      if (kind === 'draft') {
        const chapter = chaptersOf(project).find((c) => c.id === chapterId);
        if (!chapter || chapter.status === 'approved' || !String(chapter.draft || '').trim()) return;
        const last = (chapter.history || []).slice(-1)[0];
        if (last && last.content === chapter.draft) return;
        chapter.history = [
          ...(Array.isArray(chapter.history) ? chapter.history : []),
          { id: newId(), label: '手动编辑快照', content: chapter.draft, createdAt: nowIso() },
        ].slice(-10);
        await enqueueSave({ mirror: false }).catch(() => {});
      } else if (kind === 'outline') {
        if (project.outline.confirmed) return;
        const last = (project.outline.history || []).slice(-1)[0];
        if (last && last.text === project.outline.text) return;
        project.outline.history = [
          ...(Array.isArray(project.outline.history) ? project.outline.history : []),
          { id: newId(), label: '手动编辑快照', text: project.outline.text, createdAt: nowIso() },
        ].slice(-12);
        await enqueueSave({ mirror: true }).catch(() => {});
      }
    } catch {
      // 自动快照失败不打扰写作
    }
  }, 180000);
}

function setupEvents() {
  document.getElementById('new-project-btn').addEventListener('click', () => {
    if (isAnyBusy()) {
      toast('正在生成内容，请先停止生成或等待完成。', 'warn');
      return;
    }
    state.creating = true;
    render();
  });
  document.getElementById('settings-btn').addEventListener('click', openSettings);
  document.getElementById('api-status').addEventListener('click', openSettings);
  document.getElementById('usage-btn')?.addEventListener('click', openUsageModal);
  document.getElementById('import-novel-btn')?.addEventListener('click', () => importExistingNovel());
  document.getElementById('import-backup-btn')?.addEventListener('click', () => importBackupPack());
  document.getElementById('open-folder-btn').addEventListener('click', async () => {
    try { await api.revealWorkspace(); }
    catch (error) { toast(cleanError(error), 'error'); }
  });
  document.getElementById('nav-write-btn').addEventListener('click', () => switchSection('write'));
  document.getElementById('nav-library-btn').addEventListener('click', () => switchSection('library'));
  document.getElementById('import-book-btn').addEventListener('click', () => { importBooks(); });

  document.addEventListener('click', (event) => {
    if (event.target.closest('#modal-root')) return;
    const actionEl = event.target.closest('[data-action]');
    if (actionEl) {
      event.preventDefault();
      Promise.resolve(runAction(actionEl.dataset.action, actionEl)).catch((error) => {
        console.error(error);
        toast(cleanError(error), 'error');
      });
      return;
    }
    const tabEl = event.target.closest('[data-view-tab]');
    if (tabEl) {
      switchView(tabEl.dataset.viewTab);
      return;
    }
    const previewEl = event.target.closest('[data-preview-chapter]');
    if (previewEl) {
      loadPreviewChapter(previewEl.dataset.previewChapter).catch((error) => toast(cleanError(error), 'error'));
      return;
    }
    const bookEl = event.target.closest('[data-book-id]');
    if (bookEl) {
      openBook(bookEl.dataset.bookId);
      return;
    }
    const chapEl = event.target.closest('[data-chapter-id]');
    if (chapEl) {
      selectChapter(chapEl.dataset.chapterId);
      return;
    }
    const projEl = event.target.closest('[data-project-id]');
    if (projEl) {
      openProjectById(projEl.dataset.projectId).catch((error) => toast(cleanError(error), 'error'));
    }
  });

  document.addEventListener('change', (event) => {
    const target = event.target;
    if (!target) return;
    if (target.matches && target.matches('[data-script-source]')) {
      const project = state.project;
      if (!project) return;
      const script = ensureScriptDefaults(project);
      const sources = ScriptEngine.scriptSources(project);
      script.selectedChapters = ScriptEngine.normalizeSourceTokens(
        Array.from(document.querySelectorAll('[data-script-source]')).filter((b) => b.checked).map((b) => b.dataset.scriptSource),
        sources.map((s) => s.token),
      );
      script.selectionInitialized = true;
      script.updatedAt = nowIso();
      scheduleSave();
      return;
    }
    if (target.id === 'script-style') {
      const project = state.project;
      if (!project) return;
      const script = ensureScriptDefaults(project);
      script.settings.style = target.value === 'storyboard' ? 'storyboard' : 'short';
      script.updatedAt = nowIso();
      scheduleSave();
      return;
    }
    if (target.id === 'chapter-filter') {
      state.chapterFilter = ['all', 'draft', 'approved', 'planned'].includes(target.value) ? target.value : 'all';
      applyChapterFilterDom();
      return;
    }
    if (target.matches && target.matches('[data-chat-setting]')) {
      const project = state.project;
      if (!project || isAnyBusy()) return;
      const settings = project.chatSettings || { scope: 'chapter', includeOutline: true, includeDraft: false };
      const key = target.dataset.chatSetting;
      if (key === 'scope') settings.scope = target.value === 'book' ? 'book' : 'chapter';
      else if (key === 'includeOutline') settings.includeOutline = target.checked;
      else if (key === 'includeDraft') settings.includeDraft = target.checked;
      project.chatSettings = settings;
      scheduleSave();
      render();
      return;
    }
    if (target.matches && target.matches('[data-style-focus]')) {
      const book = state.library.book;
      if (!book || state.library.busy) return;
      if (!book.analysis) book.analysis = {};
      const focus = Array.from(document.querySelectorAll('[data-style-focus]')).filter((el) => el.checked).map((el) => el.dataset.styleFocus);
      book.analysis.styleFocus = focus.length ? focus : ['narration', 'dialogue', 'rhythm'];
      book.analysis.updatedAt = nowIso();
      scheduleLibrarySave();
    }
  });

  document.addEventListener('submit', (event) => {
    if (event.target && event.target.id === 'create-form') {
      event.preventDefault();
      handleCreateSubmit(event.target);
    }
  });

  document.addEventListener('input', handleMainInput);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && event.target && event.target.id === 'chat-input') {
      event.preventDefault();
      const btn = document.querySelector('[data-action="chat-send"]');
      if (btn && !btn.disabled) btn.click();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      if (state.section === 'library' && state.library.book) {
        event.preventDefault();
        saveStyleProfileNow().then(() => toast('写作语气档案已保存到本地。', 'ok')).catch(() => {});
      } else if (state.project) {
        event.preventDefault();
        enqueueSave({ mirror: true }).then(() => toast('已保存到本地。', 'ok')).catch(() => {});
      }
    }
  });

  let chapterResize = null;
  document.addEventListener('pointerdown', (event) => {
    const handle = event.target.closest && event.target.closest('.chapters-resizer');
    if (!handle) return;
    const layout = handle.closest('.chapters-layout');
    const side = layout && layout.querySelector('.chapters-side');
    if (!layout || !side) return;
    chapterResize = {
      layout,
      side,
      startX: event.clientX,
      startWidth: side.getBoundingClientRect().width,
    };
    document.body.classList.add('resizing-chapters');
    event.preventDefault();
  });
  document.addEventListener('pointermove', (event) => {
    if (!chapterResize) return;
    const maxWidth = Math.max(260, Math.min(520, chapterResize.layout.getBoundingClientRect().width - 360));
    const width = Math.max(240, Math.min(maxWidth, chapterResize.startWidth + event.clientX - chapterResize.startX));
    chapterResize.layout.style.setProperty('--chapters-side-width', `${Math.round(width)}px`);
    state.chapterSideWidth = Math.round(width);
  });
  const finishChapterResize = () => {
    if (!chapterResize) return;
    try { localStorage.setItem('feiyu.chapterSideWidth', String(state.chapterSideWidth)); } catch {}
    chapterResize = null;
    document.body.classList.remove('resizing-chapters');
  };
  document.addEventListener('pointerup', finishChapterResize);
  document.addEventListener('pointercancel', finishChapterResize);

  window.addEventListener('beforeunload', () => {
    try {
      if (state.project) {
        api.saveProjectSync({ project: JSON.parse(JSON.stringify(state.project)), mirror: true });
      }
      if (state.library.book && state.library.book.analysis) {
        clearTimeout(state.library.saveTimer);
        api.librarySaveAnalysisSync(state.library.book.id, JSON.parse(JSON.stringify(state.library.book.analysis)));
      }
    } catch (error) {
      console.error('关闭前保存失败：', error);
    }
  });
}

/* ========================================================================
 * 启动
 * ===================================================================== */
async function init() {
  try {
    const [config, info, projects, books, styles] = await Promise.all([
      api.getConfig(),
      api.getAppInfo(),
      api.listProjects(),
      api.libraryList(),
      api.libraryListStyles(),
    ]);
    state.config = config;
    state.info = info;
    applyTheme(config.theme);
    state.projects = projects;
    state.library.books = Array.isArray(books) ? books : [];
    state.styleProfiles = Array.isArray(styles) ? styles : [];
    let lastId = null;
    try { lastId = localStorage.getItem('mojian.lastProject'); } catch {}
    const target = state.projects.find((p) => p.id === lastId) || state.projects[0] || null;
    if (target) {
      await loadProjectById(target.id, { initial: true });
    } else {
      state.creating = true;
    }
    render();
    setTimeout(() => { checkForUpdates(true).catch(() => {}); }, 1200);
  } catch (error) {
    console.error(error);
    const main = document.getElementById('main');
    if (main) {
      main.innerHTML = `<div class="empty-state">
        <div class="big">肥鱼小说平台启动失败</div>
        <p>${esc(cleanError(error))}</p>
        <p>可以关闭软件后重新打开；如果问题持续，请检查作品目录是否可读写。</p>
      </div>`;
    }
  }
}

setupEvents();
init();
