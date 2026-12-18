'use strict';

/**
 * 参考小说导入：读取 TXT / Markdown / DOCX / EPUB(HTML) 并切分章节。
 * 纯本地文本处理，不依赖 Electron，方便单元测试。
 */

const fsp = require('node:fs/promises');
const path = require('node:path');
const JSZip = require('jszip');

const SUPPORTED_EXTENSIONS = ['txt', 'md', 'markdown', 'docx', 'epub', 'html', 'htm'];

const FORMAT_LABELS = {
  txt: 'TXT',
  md: 'Markdown',
  markdown: 'Markdown',
  docx: 'Word',
  epub: 'EPUB',
  html: 'HTML',
  htm: 'HTML',
};

function normalizeNewlines(text) {
  return String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function tryDecode(buffer, encoding, fatal = true) {
  try {
    return new TextDecoder(encoding, { fatal }).decode(buffer);
  } catch {
    return null;
  }
}

/**
 * 智能解码：BOM 优先，其次严格 UTF-8，再次 GB18030/GBK/Big5，最后宽松 UTF-8。
 * 中文 TXT 小说常见 GBK/GB18030 编码。
 */
function decodeTextBuffer(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return buffer.subarray(3).toString('utf8');
  }
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return (tryDecode(buffer.subarray(2), 'utf-16le') ?? buffer.subarray(2).toString('utf16le'));
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    return tryDecode(buffer.subarray(2), 'utf-16be') ?? new TextDecoder('utf-8').decode(buffer);
  }
  for (const encoding of ['utf-8', 'gb18030', 'gbk', 'big5']) {
    try {
      const text = new TextDecoder(encoding, { fatal: true }).decode(buffer);
      return text;
    } catch {
      // try next encoding
    }
  }
  return new TextDecoder('utf-8').decode(buffer);
}

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  middot: '·',
  copy: '©',
};

function decodeEntities(text) {
  return String(text || '')
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      try { return String.fromCodePoint(parseInt(hex, 16)); } catch { return ''; }
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      try { return String.fromCodePoint(parseInt(dec, 10)); } catch { return ''; }
    })
    .replace(/&([a-z]+);/gi, (m, name) => (Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, name.toLowerCase()) ? NAMED_ENTITIES[name.toLowerCase()] : m));
}

function stripTags(html) {
  return String(html || '').replace(/<[^>]+>/g, '');
}

function htmlToText(html) {
  let s = String(html || '');
  s = s.replace(/<script[\s\S]*?<\/script>/gi, '');
  s = s.replace(/<style[\s\S]*?<\/style>/gi, '');
  s = s.replace(/<head[\s\S]*?<\/head>/gi, '');
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<\/(p|div|h[1-6]|li|tr|section|article|blockquote)>/gi, '\n');
  s = s.replace(/<(p|div|h[1-6]|li|tr|section|article|blockquote)[^>]*>/gi, '\n');
  s = s.replace(/<[^>]+>/g, '');
  s = decodeEntities(s);
  s = s.replace(/\u00a0/g, ' ');
  s = normalizeNewlines(s);
  s = s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ');
  return s.trim();
}

function attrValue(tag, name) {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = String(tag).match(re);
  return m ? decodeEntities(m[1] !== undefined ? m[1] : m[2]) : '';
}

async function extractDocxText(buffer) {
  let zip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error('不是有效的 DOCX 文件（无法解压）');
  }
  const file = zip.file('word/document.xml');
  if (!file) throw new Error('不是有效的 DOCX 文件（缺少 word/document.xml）');
  const xml = await file.async('string');
  const paragraphs = xml.split(/<\/w:p>/i);
  const lines = [];
  for (const paragraph of paragraphs) {
    let text = '';
    const re = /<w:t[^>]*>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>/gi;
    let m;
    while ((m = re.exec(paragraph))) {
      if (m[1] !== undefined) text += decodeEntities(m[1]);
      else if (/<w:tab/i.test(m[0])) text += '\t';
      else text += '\n';
    }
    const line = text.replace(/[ \t]+$/g, '').trim();
    if (line) lines.push(line);
  }
  return lines.join('\n').trim();
}

async function extractEpubText(buffer) {
  let zip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error('不是有效的 EPUB 文件（无法解压）');
  }
  let opfPath = '';
  const container = zip.file('META-INF/container.xml');
  if (container) {
    try {
      const xml = await container.async('string');
      const m = xml.match(/full-path\s*=\s*["']([^"']+)["']/i);
      if (m) opfPath = m[1];
    } catch {
      // ignore
    }
  }
  let metaTitle = '';
  let metaAuthor = '';
  const parts = [];

  if (opfPath) {
    const opfFile = zip.file(opfPath);
    if (opfFile) {
      let opf = '';
      try { opf = await opfFile.async('string'); } catch { opf = ''; }
      const titleMatch = opf.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i);
      if (titleMatch) metaTitle = decodeEntities(stripTags(titleMatch[1])).trim();
      const authorMatch = opf.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i);
      if (authorMatch) metaAuthor = decodeEntities(stripTags(authorMatch[1])).trim();

      const manifest = {};
      const itemRe = /<item\b[^>]*>/gi;
      let m;
      while ((m = itemRe.exec(opf))) {
        const id = attrValue(m[0], 'id');
        const href = attrValue(m[0], 'href');
        if (id && href) manifest[id] = href;
      }
      const spine = [];
      const refRe = /<itemref\b[^>]*>/gi;
      while ((m = refRe.exec(opf))) {
        const idref = attrValue(m[0], 'idref');
        if (idref) spine.push(idref);
      }
      const opfDir = path.posix.dirname(opfPath);
      for (const idref of spine) {
        const href = manifest[idref];
        if (!href) continue;
        let clean = href.split('#')[0];
        try { clean = decodeURIComponent(clean); } catch { /* keep raw */ }
        const full = opfDir === '.' ? clean : path.posix.normalize(path.posix.join(opfDir, clean));
        const file = zip.file(full) || zip.file(full.replace(/^\/+/, ''));
        if (!file) continue;
        try {
          const html = await file.async('string');
          const text = htmlToText(html);
          if (text) parts.push(text);
        } catch {
          // skip broken chapter
        }
      }
    }
  }

  if (!parts.length) {
    const names = Object.keys(zip.files)
      .filter((name) => /\.(x?html?|htm)$/i.test(name))
      .sort((a, b) => a.localeCompare(b, 'en'));
    for (const name of names) {
      const file = zip.file(name);
      if (!file) continue;
      try {
        const text = htmlToText(await file.async('string'));
        if (text) parts.push(text);
      } catch {
        // skip
      }
    }
  }

  if (!parts.length) throw new Error('不是有效的 EPUB 文件，或未能提取到正文');
  return { text: parts.join('\n\n'), title: metaTitle, author: metaAuthor };
}

function parseFilenameInfo(stem) {
  let title = String(stem || '').trim();
  let author = '';
  if (!title) return { title: '', author: '' };
  const bracket = title.match(/^《(.+?)》\s*(?:(?:作者\s*[:：]?\s*)?(.+))?$/);
  if (bracket) {
    title = bracket[1].trim();
    if (bracket[2]) author = bracket[2].trim();
  } else {
    const authorMatch = title.match(/^(.+?)\s*作者\s*[:：]\s*(.+)$/);
    if (authorMatch) {
      title = authorMatch[1].trim();
      author = authorMatch[2].trim();
    }
  }
  return { title, author };
}

/**
 * 读取一个电子书文件，返回 { title, author, text, format, sourceFile }。
 */
async function extractBookFile(filePath) {
  const ext = path.extname(filePath).slice(1).toLowerCase();
  if (!SUPPORTED_EXTENSIONS.includes(ext)) {
    throw new Error(`不支持的文件类型：.${ext || '未知'}（支持 TXT、Markdown、DOCX、EPUB、HTML）`);
  }
  const buffer = await fsp.readFile(filePath);
  const stem = path.basename(filePath, path.extname(filePath));
  const fromName = parseFilenameInfo(stem);
  let title = fromName.title || stem;
  let author = fromName.author || '';
  let text = '';
  let format = ext === 'markdown' ? 'md' : ext;

  if (ext === 'docx') {
    text = await extractDocxText(buffer);
  } else if (ext === 'epub') {
    const epub = await extractEpubText(buffer);
    text = epub.text;
    if (epub.title) title = epub.title.replace(/^《|》$/g, '').trim() || title;
    if (epub.author) author = epub.author;
  } else if (ext === 'html' || ext === 'htm') {
    text = htmlToText(decodeTextBuffer(buffer));
  } else {
    text = normalizeNewlines(decodeTextBuffer(buffer));
  }
  text = normalizeNewlines(text).trim();
  if (text.length < 10) throw new Error('未读取到足够的正文内容。');
  return { title, author, text, format, sourceFile: path.basename(filePath) };
}

function isLikelyChapterTitle(line) {
  let s = String(line || '').trim();
  if (!s || s.length > 45) return false;
  if (/[。！？!?]/.test(s)) return false;
  s = s.replace(/^正文\s+/, '');
  if (!s || s.length > 45) return false;
  const chapterPrefix = s.match(/^第\s*[0-9０-９零〇一二三四五六七八九十百千万两]+\s*[章回节卷集部篇]/);
  if (chapterPrefix) {
    const rest = s.slice(chapterPrefix[0].length).trim();
    if (rest.length > 32) return false;
    if (rest.length > 0 && !/^[\s:：、.．\-—]/.test(s.slice(chapterPrefix[0].length))) {
      // 无分隔符时避免把 “第一章的雨下了一整夜” 这类正文句子当成标题
      if (/^[的在中里上下后前时那这是有在把被将让给取向从到的了]/.test(rest)) return false;
    }
    return true;
  }
  if (/^(?:序章|楔子|引子|序幕|尾声|后记|番外|番外篇)(?:[\s:：、.\-—].*)?$/.test(s)) return true;
  if (/^chapter\s+\d+(?:[\s:.\-—]+.*)?$/i.test(s)) return true;
  return false;
}

function matchMarkdownHeading(line, format) {
  const raw = String(line || '').trim();
  if (!raw) return null;
  if (format === 'md') {
    const m = raw.match(/^(#{1,4})\s+(.+)$/);
    if (m) {
      const title = m[2].trim();
      if (!title || title.length > 60) return null;
      const level = m[1].length;
      if (level >= 2 || isLikelyChapterTitle(title)) return title;
      return null;
    }
  }
  if (isLikelyChapterTitle(raw)) return raw.replace(/^正文\s+/, '').trim();
  return null;
}

function splitLongText(text, target = 4000) {
  const clean = normalizeNewlines(text).trim();
  if (!clean) return [];
  if (clean.length <= target) return [clean];
  const parts = [];
  let current = '';
  const flush = () => {
    if (current.trim()) parts.push(current.trim());
    current = '';
  };
  const lines = clean.split('\n');
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (current) current += '\n';
      continue;
    }
    if (line.length > target) {
      flush();
      const sentences = line.match(/[^。！？!?…]+[。！？!?…]*|[。！？!?…]+/g) || [line];
      let buf = '';
      for (const sentence of sentences) {
        if (sentence.length > target) {
          if (buf) {
            parts.push(buf.trim());
            buf = '';
          }
          for (let i = 0; i < sentence.length; i += target) parts.push(sentence.slice(i, i + target));
        } else if (buf && (buf.length + 1 + sentence.length) > target) {
          parts.push(buf.trim());
          buf = sentence;
        } else {
          buf += (buf ? '\n' : '') + sentence;
        }
      }
      if (buf.trim()) parts.push(buf.trim());
      continue;
    }
    if (current && current.length + 1 + line.length > target) {
      flush();
      current = line;
    } else {
      current += (current ? '\n' : '') + line;
    }
  }
  flush();
  return parts;
}

function finalizeChapters(chapters) {
  const out = [];
  for (const chapter of chapters) {
    const content = normalizeNewlines(chapter.content || '').trim();
    if (!content) continue;
    const number = out.length + 1;
    const title = String(chapter.title || '').trim() || `第 ${number} 节`;
    out.push({ number, title, content, chars: content.replace(/\s+/g, '').length });
  }
  return out;
}

/**
 * 把全文切成章节。优先识别常见章节标题；找不到标题时按约 4000 字一段切分。
 * @param {string} text
 * @param {{format?: string, fallbackChars?: number}} options
 */
function splitChapters(text, options = {}) {
  const format = options.format === 'markdown' ? 'md' : (options.format || 'txt');
  const fallbackChars = options.fallbackChars || 4000;
  const normalized = normalizeNewlines(text);
  const lines = normalized.split('\n');

  // Markdown 文档若一级标题既不是章节格式，通常是书名，跳过它
  const headings = [];
  for (let i = 0; i < lines.length; i++) {
    const title = matchMarkdownHeading(lines[i], format);
    if (title) headings.push({ lineIndex: i, title });
  }

  if (headings.length >= 1) {
    const chapters = [];
    const firstHeadingLine = headings[0].lineIndex;
    const preface = lines.slice(0, firstHeadingLine).join('\n').trim();
    if (preface.length >= 200) chapters.push({ title: '开篇', content: preface });
    for (let h = 0; h < headings.length; h++) {
      const start = headings[h].lineIndex + 1;
      const end = h + 1 < headings.length ? headings[h + 1].lineIndex : lines.length;
      const content = lines.slice(start, end).join('\n').trim();
      if (!content) continue;
      chapters.push({ title: headings[h].title, content });
    }
    if (chapters.length >= 2 || (chapters.length === 1 && chapters[0].content.length >= 200)) {
      return finalizeChapters(chapters);
    }
  }

  const parts = splitLongText(normalized, fallbackChars);
  return finalizeChapters(parts.map((part, index) => ({ title: `第 ${index + 1} 节`, content: part })));
}

module.exports = {
  SUPPORTED_EXTENSIONS,
  FORMAT_LABELS,
  normalizeNewlines,
  decodeTextBuffer,
  decodeEntities,
  htmlToText,
  extractDocxText,
  extractEpubText,
  extractBookFile,
  parseFilenameInfo,
  isLikelyChapterTitle,
  splitLongText,
  splitChapters,
};
