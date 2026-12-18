'use strict';

const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { randomUUID } = require('node:crypto');
const novel = require('./novel');
const scriptLib = require('./script');

const PROJECT_FILE = 'project.json';
const OUTLINE_FILE = '大纲.md';
const CHAPTERS_DIR = '章节';
const CHAPTER_FILE_RE = /^第\d+章\.md$/;
const SCRIPT_FILE = '剧本.md';
const BACKUPS_DIR = '.backups';
const BACKUP_FILE_RE = /^backup-[A-Za-z0-9._-]+\.json(\.gz)?$/;
const MAX_BACKUPS = 30;

function nowIso() {
  return new Date().toISOString();
}

function toText(value) {
  return typeof value === 'string' ? value : value == null ? '' : String(value);
}

function makeId() {
  return randomUUID();
}

function normalizeHistory(raw, field = 'content', max = 10) {
  const list = Array.isArray(raw) ? raw : [];
  return list
    .map((item) => {
      const r = item && typeof item === 'object' ? item : {};
      return {
        id: toText(r.id) || makeId(),
        label: toText(r.label).trim() || '历史版本',
        [field]: toText(r[field] !== undefined ? r[field] : (field === 'text' ? r.text : r.content)),
        createdAt: toText(r.createdAt) || nowIso(),
      };
    })
    .filter((h) => h[field].trim())
    .slice(-max);
}

function normalizeReview(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const summary = toText(raw.summary).trim();
  const issues = (Array.isArray(raw.issues) ? raw.issues : [])
    .map((item) => {
      const i = item && typeof item === 'object' ? item : { problem: toText(item) };
      let severity = toText(i.severity).toLowerCase();
      if (!['high', 'medium', 'low'].includes(severity)) severity = 'low';
      return {
        severity,
        type: toText(i.type).trim() || '其他',
        location: toText(i.location).trim(),
        quote: toText(i.quote).trim().slice(0, 300),
        problem: toText(i.problem).trim(),
        suggestion: toText(i.suggestion).trim(),
      };
    })
    .filter((i) => i.problem || i.suggestion)
    .slice(0, 12);
  if (!summary && !issues.length) return null;
  return { summary: summary || '审稿完成。', issues, createdAt: toText(raw.createdAt) || nowIso() };
}

function normalizeChapter(raw, index) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const number = Number.isInteger(r.number) && r.number > 0 ? r.number : index + 1;
  let status = ['planned', 'draft', 'approved'].includes(r.status) ? r.status : null;
  if (!status) {
    status = toText(r.content).trim() ? 'approved' : toText(r.draft).trim() ? 'draft' : 'planned';
  }
  return {
    id: toText(r.id) || makeId(),
    number,
    title: toText(r.title),
    outline: toText(r.outline),
    draft: toText(r.draft),
    content: toText(r.content),
    summary: toText(r.summary),
    status,
    createdAt: toText(r.createdAt) || nowIso(),
    updatedAt: toText(r.updatedAt) || nowIso(),
    approvedAt: status === 'approved' ? toText(r.approvedAt) || toText(r.updatedAt) || nowIso() : null,
    review: normalizeReview(r.review),
    toneReview: normalizeReview(r.toneReview),
    styleRefs: Array.from(new Set((Array.isArray(r.styleRefs) ? r.styleRefs : []).map(String).filter(Boolean))),
    styleStrength: ['light', 'normal', 'strong'].includes(r.styleStrength) ? r.styleStrength : null,
    history: normalizeHistory(r.history, 'content', 10),
  };
}

function normalizeEpisodeShots(value) {
  return (Array.isArray(value) ? value : []).map((item, index) => {
    const s = item && typeof item === 'object' ? item : {};
    return {
      shot: Number(s.shot || s.number) || index + 1,
      scene: toText(s.scene),
      visual: toText(s.visual || s.prompt || s.videoPrompt),
      dialogue: toText(s.dialogue || s.lines),
      duration: Number(s.duration) || 0,
      negative: toText(s.negative || s.negativePrompt),
    };
  }).filter((s) => s.visual || s.scene || s.dialogue).slice(0, 80);
}

function normalizeChatMessages(value) {
  return (Array.isArray(value) ? value : []).map((item) => {
    const m = item && typeof item === 'object' ? item : {};
    const role = m.role === 'assistant' ? 'assistant' : m.role === 'user' ? 'user' : '';
    const content = toText(m.content).trim();
    if (!role || !content) return null;
    return { id: toText(m.id) || makeId(), role, content, createdAt: toText(m.createdAt) || nowIso() };
  }).filter(Boolean).slice(-100);
}

function normalizeChatSettings(value) {
  const c = value && typeof value === 'object' ? value : {};
  return {
    scope: c.scope === 'book' ? 'book' : 'chapter',
    includeOutline: c.includeOutline !== false,
    includeDraft: Boolean(c.includeDraft),
  };
}

function normalizeNotes(value) {
  return (Array.isArray(value) ? value : []).map((item) => {
    const n = item && typeof item === 'object' ? item : {};
    const content = toText(n.content).trim();
    if (!content) return null;
    return {
      id: toText(n.id) || makeId(),
      title: toText(n.title).trim() || '未命名灵感',
      content: content.slice(0, 50000),
      createdAt: toText(n.createdAt) || nowIso(),
      updatedAt: toText(n.updatedAt) || nowIso(),
    };
  }).filter(Boolean).slice(0, 300);
}

function normalizeMemoryHistory(value) {
  return (Array.isArray(value) ? value : []).map((item) => {
    const s = item && typeof item === 'object' ? item : {};
    const snapshot = {
      id: toText(s.id) || makeId(),
      label: toText(s.label).trim() || '记忆快照',
      text: toText(s.text),
      characters: novel.normalizeCharacterCards(s.characters),
      foreshadowing: novel.normalizeForeshadowCards(s.foreshadowing),
      voiceCards: novel.normalizeVoiceCards(s.voiceCards),
      createdAt: toText(s.createdAt) || nowIso(),
    };
    return snapshot.text || snapshot.characters.length || snapshot.foreshadowing.length || snapshot.voiceCards.length ? snapshot : null;
  }).filter(Boolean).slice(-30);
}

function normalizeProjectContext(value) {
  const c = value && typeof value === 'object' ? value : {};
  const numbers = (list) => Array.from(new Set((Array.isArray(list) ? list : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))).sort((a, b) => a - b);
  return { pinnedChapters: numbers(c.pinnedChapters), excludedChapters: numbers(c.excludedChapters) };
}

function normalizeScript(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const settingsRaw = s.settings && typeof s.settings === 'object' ? s.settings : {};
  const target = Number(settingsRaw.episodeCount);
  const duration = Number(settingsRaw.durationSeconds);
  const customChapters = (Array.isArray(s.customChapters) ? s.customChapters : [])
    .map((item, index) => {
      const c = item && typeof item === 'object' ? item : {};
      return {
        id: toText(c.id) || makeId(),
        key: toText(c.key).trim() || `C${index + 1}`,
        title: toText(c.title).trim() || `自定义章节 ${index + 1}`,
        content: toText(c.content),
        sourceFile: toText(c.sourceFile),
        sourceTitle: toText(c.sourceTitle),
        chars: toText(c.content).replace(/\s+/g, '').length,
        importedAt: toText(c.importedAt) || nowIso(),
      };
    })
    .filter((c) => c.content.trim());
  const maxCustomKey = customChapters.reduce((max, c) => {
    const m = /^C(\d+)$/.exec(c.key);
    return m ? Math.max(max, Number(m[1])) : max;
  }, 0);
  const customSeq = Math.max(Number.isInteger(Number(s.customSeq)) ? Number(s.customSeq) : 0, maxCustomKey);
  const episodes = (Array.isArray(s.episodes) ? s.episodes : [])
    .map((item, index) => {
      const e = item && typeof item === 'object' ? item : {};
      return {
        number: Number.isInteger(Number(e.number)) && Number(e.number) > 0 ? Number(e.number) : index + 1,
        title: toText(e.title),
        summary: toText(e.summary),
        sourceChapters: scriptLib.normalizeSourceTokens(e.sourceChapters),
        hook: toText(e.hook),
        content: toText(e.content),
        shots: normalizeEpisodeShots(e.shots),
        updatedAt: toText(e.updatedAt),
      };
    })
    .sort((a, b) => a.number - b.number)
    .map((e, index) => ({ ...e, number: index + 1 }));
  return {
    settings: {
      episodeCount: Number.isFinite(target) && target > 0 ? Math.round(target) : 0,
      durationSeconds: Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 90,
      style: settingsRaw.style === 'storyboard' ? 'storyboard' : 'short',
      extra: toText(settingsRaw.extra),
    },
    selectedChapters: scriptLib.normalizeSourceTokens(s.selectedChapters),
    selectionInitialized: Boolean(s.selectionInitialized),
    customChapters,
    customSeq,
    episodes,
    updatedAt: toText(s.updatedAt),
    outlineUpdatedAt: toText(s.outlineUpdatedAt),
  };
}

function normalizeProject(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const ideaRaw = r.idea && typeof r.idea === 'object' ? r.idea : {};
  const outlineRaw = r.outline && typeof r.outline === 'object' ? r.outline : {};
  const chapters = (Array.isArray(r.chapters) ? r.chapters : [])
    .map((c, i) => normalizeChapter(c, i))
    .sort((a, b) => a.number - b.number);
  const project = {
    schema: 1,
    id: toText(r.id),
    title: toText(r.title).trim() || '未命名作品',
    createdAt: toText(r.createdAt) || nowIso(),
    updatedAt: toText(r.updatedAt) || nowIso(),
    idea: {
      genre: toText(ideaRaw.genre),
      logline: toText(ideaRaw.logline),
      protagonist: toText(ideaRaw.protagonist),
      world: toText(ideaRaw.world),
      style: toText(ideaRaw.style),
      extra: toText(ideaRaw.extra),
    },
    outline: {
      text: toText(outlineRaw.text),
      confirmed: Boolean(outlineRaw.confirmed),
      confirmedAt: outlineRaw.confirmed ? toText(outlineRaw.confirmedAt) || toText(r.updatedAt) || nowIso() : null,
      updatedAt: toText(outlineRaw.updatedAt) || nowIso(),
      history: normalizeHistory(outlineRaw.history, 'text', 12),
    },
    recap: toText(r.recap),
    styleRefs: Array.from(new Set((Array.isArray(r.styleRefs) ? r.styleRefs : []).map(String).filter(Boolean))),
    styleStrength: ['light', 'normal', 'strong'].includes(r.styleStrength) ? r.styleStrength : 'normal',
    context: normalizeProjectContext(r.context),
    chat: normalizeChatMessages(r.chat),
    chatSettings: normalizeChatSettings(r.chatSettings),
    notes: normalizeNotes(r.notes),
    memory: (() => {
      const m = r.memory && typeof r.memory === 'object' ? r.memory : {};
      const p = m.pending && typeof m.pending === 'object' ? m.pending : null;
      const pendingText = p ? toText(p.text).trim() : '';
      const pending = p ? {
        text: toText(p.text),
        summary: toText(p.summary) || 'AI 已整理记忆库更新。',
        chapterNumber: Number(p.chapterNumber) || 0,
        createdAt: toText(p.createdAt) || nowIso(),
        characters: novel.normalizeCharacterCards(p.characters),
        foreshadowing: novel.normalizeForeshadowCards(p.foreshadowing),
        voiceCards: novel.normalizeVoiceCards(p.voiceCards),
      } : null;
      const hasPending = Boolean(pending && (pendingText || pending.characters.length || pending.foreshadowing.length || pending.voiceCards.length));
      return {
        text: toText(m.text),
        updatedAt: toText(m.updatedAt),
        characters: novel.normalizeCharacterCards(m.characters),
        foreshadowing: novel.normalizeForeshadowCards(m.foreshadowing),
        voiceCards: novel.normalizeVoiceCards(m.voiceCards),
        history: normalizeMemoryHistory(m.history),
        pending: hasPending ? pending : null,
      };
    })(),
    script: normalizeScript(r.script),
    chapters,
  };
  return project;
}

/**
 * 状态校验（“一章一审批”的硬约束）：
 * 章节编号必须从 1 开始连续，除最后一章外都必须已批准；尚未批准的章只能是最新一章。
 */
function validateProject(input) {
  const project = normalizeProject(input);
  if (!project.title.trim()) throw new Error('书名不能为空。');
  const chapters = project.chapters;
  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i];
    if (ch.number !== i + 1) {
      throw new Error(`章节编号必须从 1 开始连续：第 ${i + 1} 个位置的章节编号是 ${ch.number}。`);
    }
    if (!['planned', 'draft', 'approved'].includes(ch.status)) {
      throw new Error(`第${ch.number}章的状态无效。`);
    }
    if (ch.status === 'approved' && !ch.content.trim()) {
      throw new Error(`第${ch.number}章已标记为批准，但正文为空。`);
    }
    if (i < chapters.length - 1 && ch.status !== 'approved') {
      throw new Error(`一章一审批：第${ch.number}章尚未批准，不能创建下一章。`);
    }
  }
  return project;
}

async function pathExists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

function assertSafeId(id) {
  if (typeof id !== 'string' || !id || id === '.' || id === '..' || path.basename(id) !== id || /[\\/]/.test(id)) {
    throw new Error('作品标识不合法。');
  }
}

function projectDir(root, id) {
  assertSafeId(id);
  const rootAbs = path.resolve(root);
  const dir = path.resolve(rootAbs, id);
  if (dir !== rootAbs && !dir.startsWith(rootAbs + path.sep)) {
    throw new Error('作品目录不在作品根目录内。');
  }
  return dir;
}

async function writeTextAtomic(file, text) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, text, 'utf8');
  await fs.rename(tmp, file);
}

async function writeIfChanged(file, text) {
  try {
    const old = await fs.readFile(file, 'utf8');
    if (old === text) return false;
  } catch {
    // file missing or unreadable: write it
  }
  await writeTextAtomic(file, text);
  return true;
}

function chapterFileStem(number) {
  return `第${String(number).padStart(3, '0')}章`;
}

async function mirrorProject(root, input) {
  const project = normalizeProject(input);
  const dir = projectDir(root, project.id);
  await fs.mkdir(dir, { recursive: true });

  const outlineMd = `# ${project.title}\n\n${project.outline.text.trim() || '（尚未生成大纲）'}\n`;
  await writeIfChanged(path.join(dir, OUTLINE_FILE), outlineMd);

  const chaptersDir = path.join(dir, CHAPTERS_DIR);
  await fs.mkdir(chaptersDir, { recursive: true });
  const expected = new Set();
  for (const ch of project.chapters) {
    if (ch.status !== 'approved') continue;
    const name = `${chapterFileStem(ch.number)}.md`;
    expected.add(name);
    const body = `# ${novel.chapterTitleLabel(ch)}\n\n${ch.content.trim()}\n`;
    await writeIfChanged(path.join(chaptersDir, name), body);
  }
  // 清理不再处于“已批准”状态的旧章节文件（例如撤回批准后）
  let existing = [];
  try {
    existing = await fs.readdir(chaptersDir);
  } catch {
    existing = [];
  }
  for (const name of existing) {
    if (CHAPTER_FILE_RE.test(name) && !expected.has(name)) {
      await fs.rm(path.join(chaptersDir, name), { force: true });
    }
  }
  const scriptPath = path.join(dir, SCRIPT_FILE);
  if (project.script.episodes.some((e) => e.content.trim())) {
    await writeIfChanged(scriptPath, scriptLib.buildScriptMarkdown(project));
  } else {
    await fs.rm(scriptPath, { force: true }).catch(() => {});
  }
}

async function createProject(root, payload = {}) {
  const title = toText(payload.title).trim();
  if (!title) throw new Error('请填写书名。');
  const rootAbs = path.resolve(root);
  await fs.mkdir(rootAbs, { recursive: true });

  const base = novel.safeFileName(title, '未命名作品');
  let id = base;
  let n = 2;
  while (await pathExists(path.join(rootAbs, id))) {
    id = `${base}-${n}`;
    n += 1;
  }

  const ideaRaw = payload.idea && typeof payload.idea === 'object' ? payload.idea : {};
  const idea = {
    genre: toText(ideaRaw.genre),
    logline: toText(ideaRaw.logline),
    protagonist: toText(ideaRaw.protagonist),
    world: toText(ideaRaw.world),
    style: toText(ideaRaw.style),
    extra: toText(ideaRaw.extra),
  };
  const now = nowIso();
  const project = normalizeProject({
    schema: 1,
    id,
    title,
    createdAt: now,
    updatedAt: now,
    idea,
    outline: { text: '', confirmed: false, confirmedAt: null, updatedAt: now },
    recap: '',
    chapters: [],
  });
  validateProject(project);
  const dir = path.join(rootAbs, id);
  await fs.mkdir(dir, { recursive: true });
  await writeTextAtomic(path.join(dir, PROJECT_FILE), JSON.stringify(project, null, 2));
  await mirrorProject(rootAbs, project);
  return project;
}

async function listProjects(root) {
  const rootAbs = path.resolve(root);
  await fs.mkdir(rootAbs, { recursive: true });
  let entries = [];
  try {
    entries = await fs.readdir(rootAbs, { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(rootAbs, entry.name);
    const file = path.join(dir, PROJECT_FILE);
    try {
      const raw = JSON.parse(await fs.readFile(file, 'utf8'));
      const project = normalizeProject({ ...raw, id: entry.name });
      const approved = project.chapters.filter((c) => c.status === 'approved').length;
      const latest = project.chapters[project.chapters.length - 1] || null;
      const totalWords = project.chapters
        .filter((c) => c.status === 'approved')
        .reduce((sum, c) => sum + novel.countWords(c.content), 0);
      out.push({
        id: entry.name,
        title: project.title,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        outlineConfirmed: project.outline.confirmed,
        chapterCount: project.chapters.length,
        approvedCount: approved,
        totalWords,
        latestChapterNumber: latest ? latest.number : 0,
        latestChapterStatus: latest ? latest.status : null,
        latestChapterTitle: latest ? latest.title : '',
      });
    } catch {
      // 不是作品目录或 project.json 损坏：跳过
    }
  }
  out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return out;
}

async function loadProject(root, id) {
  const dir = projectDir(root, id);
  const file = path.join(dir, PROJECT_FILE);
  let raw;
  try {
    raw = JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error && error.code === 'ENOENT') throw new Error('作品不存在或已被移动。');
    const backups = await listBackups(root, id).catch(() => []);
    for (const backup of backups) {
      try {
        const data = await readBackupContent(path.join(backupDir(root, id), backup.file));
        const recovered = normalizeProject({ ...data, id });
        validateProject(recovered);
        try { await fs.rename(file, `${file}.corrupt-${Date.now()}.bak`); } catch { /* ignore */ }
        const saved = { ...recovered, updatedAt: nowIso() };
        await writeTextAtomic(file, JSON.stringify(saved, null, 2));
        try { await mirrorProject(root, saved); } catch { /* mirror failure should not block recovery */ }
        return saved;
      } catch {
        // 尝试更早的备份
      }
    }
    throw new Error('作品数据文件损坏，且没有可用备份，无法读取。');
  }
  const project = normalizeProject({ ...raw, id });
  validateProject(project);
  return project;
}

async function saveProject(root, input, options = {}) {
  const project = validateProject(input);
  const dir = projectDir(root, project.id);
  await fs.mkdir(dir, { recursive: true });
  const saved = { ...project, updatedAt: nowIso() };
  await writeTextAtomic(path.join(dir, PROJECT_FILE), JSON.stringify(saved, null, 2));
  if (options.mirror) {
    await mirrorProject(root, saved);
    if (options.backup !== false) {
      try {
        await backupProject(root, saved);
      } catch {
        // 备份失败不应影响正常保存
      }
    }
  }
  return saved;
}

function writeTextAtomicSync(file, text) {
  fsSync.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fsSync.writeFileSync(tmp, text, 'utf8');
  fsSync.renameSync(tmp, file);
}

function mirrorProjectSync(root, input) {
  const project = normalizeProject(input);
  const dir = projectDir(root, project.id);
  fsSync.mkdirSync(dir, { recursive: true });
  const outlineMd = `# ${project.title}\n\n${project.outline.text.trim() || '（尚未生成大纲）'}\n`;
  fsSync.writeFileSync(path.join(dir, OUTLINE_FILE), outlineMd, 'utf8');
  const chaptersDir = path.join(dir, CHAPTERS_DIR);
  fsSync.mkdirSync(chaptersDir, { recursive: true });
  const expected = new Set();
  for (const ch of project.chapters) {
    if (ch.status !== 'approved') continue;
    const name = `${chapterFileStem(ch.number)}.md`;
    expected.add(name);
    const body = `# ${novel.chapterTitleLabel(ch)}\n\n${ch.content.trim()}\n`;
    fsSync.writeFileSync(path.join(chaptersDir, name), body, 'utf8');
  }
  let existing = [];
  try {
    existing = fsSync.readdirSync(chaptersDir);
  } catch {
    existing = [];
  }
  for (const name of existing) {
    if (CHAPTER_FILE_RE.test(name) && !expected.has(name)) {
      try {
        fsSync.rmSync(path.join(chaptersDir, name), { force: true });
      } catch {
        // ignore cleanup failures on synchronous shutdown path
      }
    }
  }
  const scriptPath = path.join(dir, SCRIPT_FILE);
  try {
    if (project.script.episodes.some((e) => e.content.trim())) {
      fsSync.writeFileSync(scriptPath, scriptLib.buildScriptMarkdown(project), 'utf8');
    } else {
      fsSync.rmSync(scriptPath, { force: true });
    }
  } catch {
    // ignore mirror failures on synchronous shutdown path
  }
}

/**
 * 同步保存：仅用于窗口关闭前的最后一次落盘。
 */
function saveProjectSync(root, input, options = {}) {
  const project = validateProject(input);
  const dir = projectDir(root, project.id);
  fsSync.mkdirSync(dir, { recursive: true });
  const saved = { ...project, updatedAt: nowIso() };
  writeTextAtomicSync(path.join(dir, PROJECT_FILE), JSON.stringify(saved, null, 2));
  if (options.mirror) mirrorProjectSync(root, saved);
  return saved;
}

/* ============ 自动备份 / 版本恢复 ============ */

function backupDir(root, id) {
  return path.join(projectDir(root, id), BACKUPS_DIR);
}

function backupFileName() {
  const stamp = new Date().toISOString().replace(/[-:.]/g, '');
  return `backup-${stamp}-${randomUUID().slice(0, 6)}.json.gz`;
}

async function readBackupContent(filePath) {
  const buffer = await fs.readFile(filePath);
  if (String(filePath).endsWith('.gz')) {
    return JSON.parse(zlib.gunzipSync(buffer).toString('utf8'));
  }
  return JSON.parse(buffer.toString('utf8'));
}

async function pruneBackups(dir) {
  let names = [];
  try {
    names = (await fs.readdir(dir)).filter((n) => BACKUP_FILE_RE.test(n));
  } catch {
    return;
  }
  const stats = [];
  for (const name of names) {
    try {
      const stat = await fs.stat(path.join(dir, name));
      stats.push({ name, mtimeMs: stat.mtimeMs });
    } catch {
      // ignore vanished file
    }
  }
  stats.sort((a, b) => b.mtimeMs - a.mtimeMs);
  for (const extra of stats.slice(MAX_BACKUPS)) {
    await fs.rm(path.join(dir, extra.name), { force: true }).catch(() => {});
  }
}

async function backupProject(root, project) {
  const dir = backupDir(root, project.id);
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, backupFileName());
  await fs.writeFile(file, zlib.gzipSync(Buffer.from(JSON.stringify(project), 'utf8'), { level: 6 }));
  await pruneBackups(dir);
  return file;
}

async function listBackups(root, id) {
  const dir = backupDir(root, id);
  let names = [];
  try {
    names = (await fs.readdir(dir)).filter((n) => BACKUP_FILE_RE.test(n));
  } catch {
    return [];
  }
  const out = [];
  for (const name of names) {
    try {
      const stat = await fs.stat(path.join(dir, name));
      out.push({ file: name, createdAt: stat.mtime.toISOString(), size: stat.size });
    } catch {
      // ignore
    }
  }
  out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return out.slice(0, MAX_BACKUPS);
}

/**
 * 恢复备份前会先把当前状态再备份一次，避免恢复操作本身造成不可逆丢失。
 */
async function restoreBackup(root, id, file) {
  if (typeof file !== 'string' || path.basename(file) !== file || !BACKUP_FILE_RE.test(file)) {
    throw new Error('备份文件名不合法。');
  }
  const dir = backupDir(root, id);
  const filePath = path.join(dir, file);
  let raw;
  try {
    raw = await readBackupContent(filePath);
  } catch {
    throw new Error('备份文件无法读取或已损坏。');
  }
  const restored = validateProject({ ...raw, id });
  try {
    const current = await loadProject(root, id);
    await backupProject(root, current);
  } catch {
    // 当前作品不存在或损坏时也允许恢复
  }
  const saved = { ...restored, id, updatedAt: nowIso() };
  const projectPath = path.join(projectDir(root, id), PROJECT_FILE);
  await writeTextAtomic(projectPath, JSON.stringify(saved, null, 2));
  await mirrorProject(root, saved);
  return saved;
}

module.exports = {
  PROJECT_FILE,
  OUTLINE_FILE,
  CHAPTERS_DIR,
  nowIso,
  normalizeChapter,
  normalizeProject,
  validateProject,
  createProject,
  listProjects,
  loadProject,
  saveProject,
  saveProjectSync,
  mirrorProject,
  mirrorProjectSync,
  projectDir,
  backupProject,
  listBackups,
  restoreBackup,
  writeTextAtomic,
  writeIfChanged,
  pathExists,
};
