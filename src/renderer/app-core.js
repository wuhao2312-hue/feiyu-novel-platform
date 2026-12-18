'use strict';

const api = window.novelAPI;
const Core = window.NovelCore;
const Analysis = window.AnalysisCore;
const ScriptEngine = window.ScriptCore;

/* ========================================================================
 * 状态
 * ===================================================================== */
const state = {
  config: null,
  info: null,
  projects: [],
  project: null,
  creating: false,
  view: 'outline',
  selectedChapterId: null,
  chapterListCollapsed: false, // 章节列表折叠状态
  chapterSideWidth: 304, // 章节列表 + AI 共创左栏宽度
  chapterSearch: '',
  chapterFilter: 'all',
  stream: null, // { kind: 'outline' | 'chapter-outline' | 'draft', streamId, text, baseText, chapterId }
  busy: null, // 字符串：正在阻塞的操作提示
  save: {
    timer: null,
    chain: Promise.resolve(),
    rev: 0,
    dirty: false,
    saving: false,
    lastSavedAt: null,
    lastError: '',
  },
  modal: null,
  section: 'write', // 'write' | 'library'
  subnavCollapsed: false, // 当前作品下方的纵向子选项是否折叠
  styleProfiles: [], // 已学习写作语气的参考书（全局只读列表）
  backups: [], // 当前作品的自动备份列表
  aiUsage: {
    calls: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    cost: 0,
    byTask: {},
    recent: [],
  },
  busyCancel: null, // 批准后的摘要/记忆整理期间可中途停止
  busyStreamId: null,
  activeAIStreams: new Set(), // 当前进行中的 AI 流，供全局停止按钮使用
  chatStreamingId: null,
  snapTimer: null,
  script: {
    busy: false,
    progress: null, // { label }
    cancelRequested: false,
    currentStreamId: null,
  },
  library: {
    books: [],
    activeBookId: null,
    book: null,
    tab: 'style', // 'style' | 'chapters'
    busy: false,
    progress: null, // { stage, label, done, total }
    cancelRequested: false,
    currentStreamId: null,
    previewChapter: null,
    previewLoading: false,
    saveTimer: null,
    saveRev: 0,
  },
};

/* ========================================================================
 * 基础工具
 * ===================================================================== */
function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function nowIso() {
  return new Date().toISOString();
}

function newId() {
  try {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
  } catch {
    // fall through
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function cleanError(error) {
  let msg = error && error.message ? String(error.message) : String(error || '');
  msg = msg.replace(/^Error invoking remote method '[^']+':\s*/i, '');
  msg = msg.replace(/^Error:\s*/i, '');
  return msg || '发生未知错误';
}

function fmtClock(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${fmtClock(d)}`;
}

function fmtWords(n) {
  const num = Number(n) || 0;
  if (num >= 10000) return `${(num / 10000).toFixed(num >= 100000 ? 0 : 1)} 万`;
  return String(num);
}

function toast(message, kind = '') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = String(message || '');
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  const delay = kind === 'error' ? 6500 : kind === 'warn' ? 4200 : 2800;
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 260);
  }, delay);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
}

function projectTitleOf(project) {
  return (project && project.title ? String(project.title).trim() : '') || '未命名作品';
}

function isAnyBusy() {
  return Boolean(state.stream || state.busy || (state.script && state.script.busy));
}

function aiReady() {
  if (state.config && state.config.hasApiKey && state.config.hasModel && state.config.baseUrl) return true;
  return aiReadyForTask('writing');
}

function activeStyleProfiles(project, chapter = null) {
  const chapterRefs = chapter && Array.isArray(chapter.styleRefs) && chapter.styleRefs.length ? chapter.styleRefs : null;
  const refs = new Set(Array.isArray(chapterRefs || (project && project.styleRefs)) ? (chapterRefs || project.styleRefs) : []);
  return (state.styleProfiles || []).filter((p) => refs.has(p.id));
}

function styleStrengthOf(project, chapter = null) {
  const value = (chapter && chapter.styleStrength) || (project && project.styleStrength) || 'normal';
  return ['light', 'normal', 'strong'].includes(value) ? value : 'normal';
}

function styleStrengthLabel(value) {
  return value === 'light' ? '轻' : value === 'strong' ? '强' : '正常';
}

function stylePromptText(project, chapter = null) {
  const target = project || state.project;
  if (!target) return '';
  return Core.buildStyleInstruction(activeStyleProfiles(target, chapter).map((p) => ({
    styleName: p.title ? `${p.title}${p.styleName ? ` · ${p.styleName}` : ''}` : p.styleName,
    stylePrompt: p.stylePrompt,
  })), { strength: styleStrengthOf(target, chapter) });
}

function taskProviderInfo(task = '') {
  const cfg = state.config || {};
  const providerId = cfg.provider || 'deepseek';
  const provider = (cfg.providers || []).find((p) => p.id === providerId) || null;
  const model = cfg.model || (provider && provider.model) || '';
  const baseUrl = cfg.baseUrl || (provider && provider.baseUrl) || '';
  const hasApiKey = Boolean(cfg.hasApiKey);
  return {
    task,
    providerId,
    providerName: (provider && provider.name) || cfg.providerName || providerId,
    model,
    baseUrl,
    hasApiKey,
    ready: Boolean(baseUrl && model && hasApiKey),
    contextWindow: Number(cfg.contextWindow) || Number(provider && provider.contextWindow) || 32768,
    priceIn: Number(cfg.priceIn) || Number(provider && provider.priceIn) || 0,
    priceOut: Number(cfg.priceOut) || Number(provider && provider.priceOut) || 0,
  };
}

function aiReadyForTask(task = 'writing') {
  return Boolean(taskProviderInfo(task).ready);
}

function outlineConfirmed() {
  return Boolean(state.project && state.project.outline && state.project.outline.confirmed);
}

function chaptersOf(project) {
  return Array.isArray(project && project.chapters) ? project.chapters : [];
}

function latestChapterOf(project) {
  const list = chaptersOf(project);
  return list.length ? list[list.length - 1] : null;
}

function workingChapterOf(project) {
  const last = latestChapterOf(project);
  return last && last.status !== 'approved' ? last : null;
}

function selectedChapter() {
  const project = state.project;
  if (!project) return null;
  const list = chaptersOf(project);
  if (!list.length) return null;
  if (state.selectedChapterId) {
    const found = list.find((c) => c.id === state.selectedChapterId);
    if (found) return found;
  }
  return list[list.length - 1];
}

function selectedWorkingChapter() {
  const ch = selectedChapter();
  return ch && ch.status !== 'approved' ? ch : null;
}

function projectStats(project) {
  const list = chaptersOf(project);
  const approved = list.filter((c) => c.status === 'approved');
  return {
    approvedCount: approved.length,
    chapterCount: list.length,
    totalWords: approved.reduce((sum, c) => sum + Core.countWords(c.content), 0),
  };
}

function summarizeProject(project, updatedAt) {
  const list = chaptersOf(project);
  const approved = list.filter((c) => c.status === 'approved');
  const latest = list.length ? list[list.length - 1] : null;
  return {
    id: project.id,
    title: projectTitleOf(project),
    createdAt: project.createdAt || updatedAt || nowIso(),
    updatedAt: updatedAt || project.updatedAt || nowIso(),
    outlineConfirmed: Boolean(project.outline && project.outline.confirmed),
    chapterCount: list.length,
    approvedCount: approved.length,
    totalWords: approved.reduce((sum, c) => sum + Core.countWords(c.content), 0),
    latestChapterNumber: latest ? latest.number : 0,
    latestChapterStatus: latest ? latest.status : null,
    latestChapterTitle: latest ? latest.title : '',
  };
}

/* ========================================================================
 * 保存（串行、防乱序）
 * ===================================================================== */
function updateSaveStatus(textOverride, cls) {
  const el = document.getElementById('save-status');
  if (!el) return;
  if (textOverride) {
    el.textContent = textOverride;
    el.className = `save-status ${cls || ''}`.trim();
    return;
  }
  if (state.save.dirty || state.save.saving) {
    el.textContent = '保存中…';
    el.className = 'save-status saving';
    el.title = '所有修改都会自动保存到本地作品文件';
  } else {
    el.textContent = state.save.lastSavedAt ? `已保存 ${fmtClock(state.save.lastSavedAt)}` : '已保存';
    el.className = 'save-status';
    el.title = '所有修改都会自动保存到本地作品文件';
  }
}

function scheduleSave() {
  if (!state.project) return;
  state.save.rev += 1;
  state.save.dirty = true;
  state.save.lastError = '';
  updateSaveStatus();
  clearTimeout(state.save.timer);
  state.save.timer = setTimeout(() => {
    enqueueSave({ mirror: false }).catch(() => {});
  }, 450);
}

function enqueueSave(options = {}) {
  if (!state.project) return Promise.resolve(null);
  clearTimeout(state.save.timer);
  state.save.timer = null;
  state.save.rev += 1;
  const rev = state.save.rev;
  const projectId = state.project.id;
  const snapshot = JSON.parse(JSON.stringify(state.project));
  snapshot.updatedAt = nowIso();
  state.save.dirty = true;
  state.save.saving = true;
  updateSaveStatus();

  const job = state.save.chain.then(async () => {
    try {
      const saved = await api.saveProject({ project: snapshot, mirror: Boolean(options.mirror) });
      if (state.project && state.project.id === projectId) {
        state.project.updatedAt = saved.updatedAt;
        if (state.save.rev === rev) {
          state.save.dirty = false;
          state.save.lastSavedAt = new Date();
        }
      }
      syncProjectSummary(snapshot, saved.updatedAt);
      if (options.mirror) refreshBackups(projectId).catch(() => {});
      updateSaveStatus();
      return saved;
    } catch (error) {
      if (state.project && state.project.id === projectId) {
        state.save.lastError = cleanError(error);
        updateSaveStatus('保存失败', 'error');
      }
      toast(`保存失败：${cleanError(error)}`, 'error');
      throw error;
    } finally {
      if (state.project && state.project.id === projectId && state.save.rev === rev) {
        state.save.saving = false;
      }
    }
  });
  state.save.chain = job.catch(() => {});
  return job;
}

function syncProjectSummary(project, updatedAt) {
  const summary = summarizeProject(project, updatedAt);
  const idx = state.projects.findIndex((p) => p.id === summary.id);
  if (idx >= 0) state.projects[idx] = { ...state.projects[idx], ...summary };
  else state.projects.unshift(summary);
  renderSidebar();
}

async function flushSave() {
  if (!state.project) return;
  if (state.save.dirty || state.save.timer) {
    await enqueueSave({ mirror: false }).catch(() => {});
  }
  await state.save.chain.catch(() => {});
}

/* ========================================================================
 * 侧边栏 / 主题
 * ===================================================================== */
function renderSidebar() {
  const writeNav = document.getElementById('nav-write-btn');
  const libNav = document.getElementById('nav-library-btn');
  if (writeNav) writeNav.classList.toggle('active', state.section === 'write');
  if (libNav) libNav.classList.toggle('active', state.section === 'library');
  const writeSection = document.getElementById('sidebar-write');
  const libSection = document.getElementById('sidebar-library');
  if (writeSection) writeSection.hidden = state.section !== 'write';
  if (libSection) libSection.hidden = state.section !== 'library';

  const listEl = document.getElementById('project-list');
  if (listEl) {
    if (!state.projects.length) {
      listEl.innerHTML = '<div class="project-empty">还没有作品。<br/>点击上方「新建作品」，把第一个想法变成一本小说。</div>';
    } else {
      listEl.innerHTML = state.projects.map((p) => {
        const active = state.section === 'write' && !state.creating && state.project && state.project.id === p.id;
        let meta;
        if (!p.outlineConfirmed) {
          meta = '<span class="pi-dot"></span>大纲待确认';
        } else if (p.latestChapterStatus === 'draft') {
          meta = `<span class="pi-dot"></span>第 ${p.latestChapterNumber} 章草稿待审批`;
        } else if (p.latestChapterStatus === 'planned') {
          meta = `<span class="pi-dot confirmed"></span>已确认 · 待写第 ${p.latestChapterNumber} 章`;
        } else if (p.approvedCount > 0) {
          meta = `<span class="pi-dot ${p.approvedCount >= p.chapterCount && p.chapterCount > 0 ? 'done' : 'confirmed'}"></span>已批准 ${p.approvedCount} 章${p.totalWords ? ` · ${fmtWords(p.totalWords)} 字` : ''}`;
        } else {
          meta = '<span class="pi-dot confirmed"></span>大纲已确认 · 待写作';
        }
        let subnav = '';
        const expanded = active && !state.subnavCollapsed;
        if (expanded) {
          const pendingMemory = Boolean(state.project.memory && state.project.memory.pending);
          const scriptCount = scriptEpisodeCount(state.project);
          const approvedCount = p.approvedCount || 0;
          const item = (view, step, label, badge) => `<button class="project-subnav-btn ${state.view === view ? 'active' : ''}" data-view-tab="${view}" type="button"><span class="sub-step">${step}</span><span class="sub-label">${label}</span>${badge || ''}</button>`;
          subnav = `<div class="project-subnav" role="tablist" aria-label="${esc(p.title)} 的功能">
            ${item('outline', '1', '大纲', p.outlineConfirmed ? '<span class="sub-badge">✓</span>' : '')}
            ${item('chapters', '2', '章节创作', approvedCount ? `<span class="sub-badge">${approvedCount}</span>` : '')}
            ${item('memory', '3', '记忆库', pendingMemory ? '<span class="sub-badge warn">!</span>' : '')}
            ${item('script', '4', '短剧剧本', scriptCount ? `<span class="sub-badge">${scriptCount}</span>` : '')}
            ${item('export', '5', '导出', '')}
          </div>`;
        }
        return `<div class="project-entry ${expanded ? 'expanded' : ''}">
          <div class="project-item ${active ? 'active' : ''}" data-project-id="${esc(p.id)}" title="${esc(p.title)}（点击折叠 / 展开子选项）" aria-expanded="${expanded ? 'true' : 'false'}">
            <div class="pi-title"><span class="pi-title-text">${esc(p.title)}</span><span class="pi-caret" aria-hidden="true">${expanded ? '▾' : '▸'}</span></div>
            <div class="pi-meta">${meta}</div>
          </div>
          ${subnav}
        </div>`;
      }).join('');
    }
  }

  const bookList = document.getElementById('book-list');
  if (bookList) {
    if (!state.library.books.length) {
      bookList.innerHTML = '<div class="project-empty">还没有参考书。<br/>支持 TXT、Markdown、DOCX、EPUB。<br/>点击上方「导入参考小说」开始拆书。</div>';
    } else {
      bookList.innerHTML = state.library.books.map((b) => {
        const active = state.section === 'library' && state.library.activeBookId === b.id;
        const learning = state.library.busy && state.library.activeBookId === b.id;
        const status = learning ? 'AI 学习语气中…' : (b.hasStyle ? '已学语气' : '待学习');
        const dotClass = learning ? '' : (b.hasStyle ? 'done' : 'confirmed');
        const meta = `<span class="pi-dot ${dotClass}"></span>${b.chapterCount} 章 · ${fmtWords(b.totalChars)} 字 · ${status}`;
        return `<div class="project-item ${active ? 'active' : ''}" data-book-id="${esc(b.id)}" title="${esc(b.title)}">
          <div class="pi-title">${esc(b.title)}</div>
          <div class="pi-meta">${meta}</div>
        </div>`;
      }).join('');
    }
  }

  const statusEl = document.getElementById('api-status');
  if (statusEl) {
    const ready = aiReady();
    const providerName = (state.config && state.config.providerName) || 'AI 平台';
    statusEl.className = `api-status ${ready ? 'ok' : 'bad'}`;
    let label = `${providerName} 未配置 · 点击设置`;
    if (ready) label = state.config.apiKeySource === 'env' ? `${providerName} 已配置（环境变量）` : `${providerName} 已配置`;
    else if (state.config && state.config.hasApiKey) label = `${providerName} 缺少模型 · 点击设置`;
    statusEl.innerHTML = `<span class="dot"></span><span>${esc(label)}</span>`;
  }
}

