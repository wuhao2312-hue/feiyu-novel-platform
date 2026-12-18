'use strict';

/**
 * 参考书库：
 * - 参考书：book.json（元数据 + 写作语气学习结果）+ chapters/NNNN.txt（原文，按章保存）
 * - 精简版拆书：只读取前 10 章，只学习写作语气与语言风格，不做大纲/线索/剧情分析
 */

const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const importers = require('./importers');
const analysis = require('./analysis');

const BOOK_FILE = 'book.json';
const CHAPTERS_DIR = 'chapters';
const REPORT_FILE = '写作语气档案.md';

function nowIso() {
  return new Date().toISOString();
}

function toText(value) {
  return typeof value === 'string' ? value : value == null ? '' : String(value);
}

function chapterFileName(number) {
  return `${String(number).padStart(4, '0')}.txt`;
}

function normalizeAnalysis(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const styleProfile = analysis.normalizeStyleProfile(r.styleProfile || r.style || null);
  const metaRaw = r.sampleMeta && typeof r.sampleMeta === 'object' ? r.sampleMeta : {};
  const chapters = (Array.isArray(metaRaw.chapters) ? metaRaw.chapters : [])
    .map((c) => ({
      number: Number(c && c.number) || 0,
      title: toText(c && c.title),
      sourceChars: Number(c && c.sourceChars) || 0,
      sampledChars: Number(c && c.sampledChars) || 0,
      excerpted: Boolean(c && c.excerpted),
    }))
    .filter((c) => c.number > 0);
  const sampleMeta = {
    chapterCount: Number(metaRaw.chapterCount) || chapters.length,
    sampledChapterCount: Number(metaRaw.sampledChapterCount) || chapters.length,
    sampleChars: Number(metaRaw.sampleChars) || 0,
    totalChars: Number(metaRaw.totalChars) || 0,
    chapters,
  };
  const completedAt = toText(r.completedAt) || null;
  const status = completedAt ? 'done' : styleProfile ? 'partial' : 'idle';
  const focus = Array.from(new Set((Array.isArray(r.styleFocus) ? r.styleFocus : [])
    .map((f) => toText(f).trim())
    .filter((f) => ['narration', 'dialogue', 'rhythm'].includes(f))));
  return {
    status,
    updatedAt: toText(r.updatedAt) || '',
    completedAt,
    styleProfile,
    styleFocus: focus,
    sampleOverride: toText(r.sampleOverride).slice(0, 20000),
    sampleMeta,
  };
}

function normalizeBook(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const chapters = (Array.isArray(r.chapters) ? r.chapters : [])
    .map((c, i) => {
      const number = Number.isInteger(c && c.number) && c.number > 0 ? c.number : i + 1;
      const title = toText(c && c.title).trim();
      const chars = Number.isFinite(Number(c && c.chars)) ? Number(c.chars) : 0;
      return { number, title, chars };
    })
    .sort((a, b) => a.number - b.number);
  // 统一重排编号，避免损坏的元数据导致章节文件错位
  chapters.forEach((c, i) => { c.number = i + 1; });
  const totalChars = Number.isFinite(Number(r.totalChars))
    ? Number(r.totalChars)
    : chapters.reduce((sum, c) => sum + c.chars, 0);
  return {
    schema: 1,
    id: toText(r.id),
    title: toText(r.title).trim() || '未命名参考书',
    author: toText(r.author).trim(),
    sourceFile: toText(r.sourceFile).trim(),
    sourceFormat: toText(r.sourceFormat).trim() || 'txt',
    importedAt: toText(r.importedAt) || nowIso(),
    updatedAt: toText(r.updatedAt) || nowIso(),
    chapterCount: chapters.length,
    totalChars,
    chapters,
    analysis: normalizeAnalysis(r.analysis),
  };
}

function validateBook(input) {
  const book = normalizeBook(input);
  if (!book.chapters.length) throw new Error('参考书没有任何章节。');
  for (let i = 0; i < book.chapters.length; i++) {
    if (book.chapters[i].number !== i + 1) throw new Error('参考书章节编号不连续。');
  }
  return book;
}

function assertSafeId(id) {
  if (typeof id !== 'string' || !id || id === '.' || id === '..' || path.basename(id) !== id || /[\\/]/.test(id)) {
    throw new Error('参考书标识不合法。');
  }
}

function bookDir(root, id) {
  assertSafeId(id);
  const rootAbs = path.resolve(root);
  const dir = path.resolve(rootAbs, id);
  if (dir !== rootAbs && !dir.startsWith(rootAbs + path.sep)) throw new Error('参考书目录不在书库内。');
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
    // missing
  }
  await writeTextAtomic(file, text);
  return true;
}

function chapterBodyPath(root, id, number) {
  return path.join(bookDir(root, id), CHAPTERS_DIR, chapterFileName(number));
}

function createBookFromText(root, { title, author = '', sourceFile = '', sourceFormat = 'txt', text }) {
  return (async () => {
    const safeTitle = toText(title).trim() || '未命名参考书';
    const chapters = importers.splitChapters(text, { format: sourceFormat });
    if (!chapters.length) throw new Error('切分章节失败：没有识别到可用的正文。');
    const rootAbs = path.resolve(root);
    await fs.mkdir(rootAbs, { recursive: true });
    const base = String(safeTitle)
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60) || '未命名参考书';
    let id = base;
    let n = 2;
    while (fsSync.existsSync(path.join(rootAbs, id))) {
      id = `${base}-${n}`;
      n += 1;
    }
    const totalChars = chapters.reduce((sum, c) => sum + c.chars, 0);
    const now = nowIso();
    const book = validateBook({
      id,
      title: safeTitle,
      author: toText(author).trim(),
      sourceFile: toText(sourceFile),
      sourceFormat: toText(sourceFormat).trim() || 'txt',
      importedAt: now,
      updatedAt: now,
      totalChars,
      chapters: chapters.map((c) => ({ number: c.number, title: c.title, chars: c.chars })),
      analysis: null,
    });
    const dir = path.join(rootAbs, id);
    await fs.mkdir(path.join(dir, CHAPTERS_DIR), { recursive: true });
    for (const c of chapters) {
      await fs.writeFile(path.join(dir, CHAPTERS_DIR, chapterFileName(c.number)), c.content, 'utf8');
    }
    await writeTextAtomic(path.join(dir, BOOK_FILE), JSON.stringify(book, null, 2));
    return book;
  })();
}

async function importBookFile(root, filePath) {
  const extracted = await importers.extractBookFile(filePath);
  return createBookFromText(root, {
    title: extracted.title,
    author: extracted.author,
    sourceFile: extracted.sourceFile,
    sourceFormat: extracted.format,
    text: extracted.text,
  });
}

function summarizeBook(book) {
  return {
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
    sampledChapterCount: book.analysis.sampleMeta.sampledChapterCount || Math.min(10, book.chapterCount),
    completedAt: book.analysis.completedAt,
  };
}

async function listBooks(root) {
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
    try {
      const raw = JSON.parse(await fs.readFile(path.join(rootAbs, entry.name, BOOK_FILE), 'utf8'));
      const book = normalizeBook({ ...raw, id: entry.name });
      out.push(summarizeBook(book));
    } catch {
      // 跳过非参考书目录或损坏的书
    }
  }
  out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)) || String(b.importedAt).localeCompare(String(a.importedAt)));
  return out;
}

async function loadBook(root, id) {
  const dir = bookDir(root, id);
  let raw;
  try {
    raw = JSON.parse(await fs.readFile(path.join(dir, BOOK_FILE), 'utf8'));
  } catch (error) {
    if (error && error.code === 'ENOENT') throw new Error('参考书不存在或已被移动。');
    throw new Error('参考书数据损坏，无法读取。');
  }
  return validateBook({ ...raw, id });
}

function buildReportMarkdown(book) {
  const a = book.analysis;
  const p = a.styleProfile;
  const lines = [];
  lines.push(`# 《${book.title}》写作语气档案`, '');
  const meta = [
    book.author ? `作者：${book.author}` : '',
    book.chapterCount ? `全书 ${book.chapterCount} 章` : '',
    a.sampleMeta.sampledChapterCount ? `只学习前 ${a.sampleMeta.sampledChapterCount} 章` : '',
    a.sampleMeta.sampleChars ? `样本约 ${a.sampleMeta.sampleChars} 字` : '',
    a.updatedAt ? `学习时间：${a.updatedAt}` : '',
  ].filter(Boolean);
  if (meta.length) lines.push(`> ${meta.join(' · ')}`, '');
  if (!p) {
    lines.push('（尚未学习写作语气）', '');
    return lines.join('\n');
  }
  lines.push(`## ${p.name}`, '', p.summary || '（暂无概述）', '');
  lines.push('## 语言特征观察', '');
  if (p.dimensions.length) {
    p.dimensions.forEach((d) => {
      lines.push(`### ${d.label || '语言特征'}`, '');
      if (d.observation) lines.push(`- **观察**：${d.observation}`);
      if (d.rule) lines.push(`- **写法**：${d.rule}`);
      lines.push('');
    });
  } else {
    lines.push('（暂无分项观察）', '');
  }
  if (p.dos.length) {
    lines.push('## 具体执行清单', '');
    p.dos.forEach((item, i) => lines.push(`${i + 1}. ${item}`));
    lines.push('');
  }
  if (p.donts.length) {
    lines.push('## 需要避免的写法', '');
    p.donts.forEach((item, i) => lines.push(`${i + 1}. ${item}`));
    lines.push('');
  }
  lines.push('## 给 AI 的写作语气指令（可直接使用）', '', p.stylePrompt || '（暂无）', '');
  lines.push('> 说明：本档案只学习语言风格，不包含原作剧情、大纲、人物或线索分析；用于创作时请勿照抄原句、人物、设定或情节。', '');
  return lines.join('\n').replace(/\n+$/, '\n');
}

async function mirrorReport(root, book) {
  if (!book.analysis.styleProfile) return;
  await writeIfChanged(path.join(bookDir(root, book.id), REPORT_FILE), buildReportMarkdown(book));
}

async function saveBook(root, input) {
  const book = validateBook(input);
  const dir = bookDir(root, book.id);
  await fs.mkdir(dir, { recursive: true });
  const saved = { ...book, updatedAt: nowIso() };
  await writeTextAtomic(path.join(dir, BOOK_FILE), JSON.stringify(saved, null, 2));
  await mirrorReport(root, saved);
  return saved;
}

async function saveAnalysis(root, id, analysisInput) {
  const book = await loadBook(root, id);
  const nextAnalysis = normalizeAnalysis(analysisInput);
  nextAnalysis.updatedAt = nowIso();
  if (nextAnalysis.completedAt) nextAnalysis.status = 'done';
  else if (nextAnalysis.styleProfile) nextAnalysis.status = 'partial';
  else nextAnalysis.status = 'idle';
  const now = nowIso();
  const saved = { ...book, updatedAt: now, analysis: nextAnalysis };
  const dir = bookDir(root, id);
  await writeTextAtomic(path.join(dir, BOOK_FILE), JSON.stringify(saved, null, 2));
  await mirrorReport(root, saved);
  return saved;
}

function saveAnalysisSync(root, id, analysisInput) {
  const book = loadBookSync(root, id);
  const nextAnalysis = normalizeAnalysis(analysisInput);
  nextAnalysis.updatedAt = nowIso();
  if (nextAnalysis.completedAt) nextAnalysis.status = 'done';
  else if (nextAnalysis.styleProfile) nextAnalysis.status = 'partial';
  else nextAnalysis.status = 'idle';
  const saved = { ...book, updatedAt: nowIso(), analysis: nextAnalysis };
  const dir = bookDir(root, id);
  const file = path.join(dir, BOOK_FILE);
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fsSync.mkdirSync(path.dirname(file), { recursive: true });
  fsSync.writeFileSync(tmp, JSON.stringify(saved, null, 2), 'utf8');
  fsSync.renameSync(tmp, file);
  return saved;
}

function loadBookSync(root, id) {
  const dir = bookDir(root, id);
  const raw = JSON.parse(fsSync.readFileSync(path.join(dir, BOOK_FILE), 'utf8'));
  return validateBook({ ...raw, id });
}

async function updateBookMeta(root, id, { title, author }) {
  const book = await loadBook(root, id);
  if (title !== undefined) {
    const t = toText(title).trim();
    if (!t) throw new Error('书名不能为空。');
    book.title = t.slice(0, 100);
  }
  if (author !== undefined) book.author = toText(author).trim().slice(0, 60);
  return saveBook(root, book);
}

async function readChapter(root, id, number) {
  const book = await loadBook(root, id);
  const n = Number(number);
  const meta = book.chapters.find((c) => c.number === n);
  if (!meta) throw new Error('章节不存在。');
  let content = '';
  try {
    content = await fs.readFile(chapterBodyPath(root, id, n), 'utf8');
  } catch {
    throw new Error(`第 ${n} 章原文文件缺失或无法读取。`);
  }
  return { number: n, title: meta.title, content, chars: content.replace(/\s+/g, '').length };
}

/**
 * 精简版拆书：只读取前 10 章正文，返回给 AI 做“写作语气学习”的样本。
 * 不读取整本书，避免长篇小说把上下文撑爆。
 */
async function getStyleSample(root, id) {
  const book = await loadBook(root, id);
  const picked = book.chapters.slice(0, analysis.STYLE_MAX_CHAPTERS);
  const chapters = [];
  for (const meta of picked) {
    let content = '';
    try {
      content = await fs.readFile(chapterBodyPath(root, id, meta.number), 'utf8');
    } catch {
      content = '';
    }
    chapters.push({ number: meta.number, title: meta.title, content });
  }
  const result = analysis.sampleStyleChapters(chapters);
  if (!result.sample.trim()) throw new Error('前 10 章没有可读取的正文内容。');
  return {
    bookId: id,
    title: book.title,
    author: book.author,
    chapterCount: book.chapterCount,
    totalChars: book.totalChars,
    ...result,
  };
}

/** 所有已经学习过写作语气的参考书，供作品选择参考语气。 */
async function listStyleProfiles(root) {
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
    try {
      const raw = JSON.parse(await fs.readFile(path.join(rootAbs, entry.name, BOOK_FILE), 'utf8'));
      const book = normalizeBook({ ...raw, id: entry.name });
      if (!book.analysis.styleProfile) continue;
      out.push({
        id: book.id,
        title: book.title,
        author: book.author,
        styleName: book.analysis.styleProfile.name,
        summary: book.analysis.styleProfile.summary,
        stylePrompt: book.analysis.styleProfile.stylePrompt,
        updatedAt: book.analysis.updatedAt || book.updatedAt,
      });
    } catch {
      // ignore damaged directories
    }
  }
  out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return out;
}

module.exports = {
  BOOK_FILE,
  CHAPTERS_DIR,
  REPORT_FILE,
  normalizeAnalysis,
  normalizeBook,
  validateBook,
  bookDir,
  createBookFromText,
  importBookFile,
  listBooks,
  loadBook,
  saveBook,
  saveAnalysis,
  saveAnalysisSync,
  loadBookSync,
  updateBookMeta,
  readChapter,
  getStyleSample,
  listStyleProfiles,
  summarizeBook,
  buildReportMarkdown,
};
