'use strict';

const JSZip = require('jszip');
const novel = require('./novel');
const scriptLib = require('./script');

function approvedChapters(project) {
  return (Array.isArray(project && project.chapters) ? project.chapters : [])
    .filter((c) => c && c.status === 'approved')
    .sort((a, b) => a.number - b.number);
}

function bookStats(project) {
  const approved = approvedChapters(project);
  const totalWords = approved.reduce((sum, c) => sum + novel.countWords(c.content), 0);
  return {
    approvedCount: approved.length,
    chapterCount: Array.isArray(project && project.chapters) ? project.chapters.length : 0,
    totalWords,
  };
}

function buildTxt(project) {
  const approved = approvedChapters(project);
  const title = novel.projectTitle(project);
  const lines = [title, '='.repeat(30), ''];
  for (const ch of approved) {
    lines.push(novel.chapterTitleLabel(ch), '', ch.content.trim(), '', '');
  }
  return lines.join('\n').replace(/\n+$/, '\n');
}

function buildMarkdown(project) {
  const approved = approvedChapters(project);
  const title = novel.projectTitle(project);
  const stats = bookStats(project);
  const lines = [
    `# ${title}`,
    '',
    `> 已批准 ${stats.approvedCount} 章，共 ${stats.totalWords} 字（不含空白）。`,
    '',
  ];
  for (const ch of approved) {
    lines.push(`## ${novel.chapterTitleLabel(ch)}`, '', ch.content.trim(), '');
  }
  return `${lines.join('\n').replace(/\n+$/, '')}\n`;
}

function runFont() {
  return { ascii: '宋体', hAnsi: '宋体', eastAsia: '宋体', cs: '宋体' };
}

function headingFont() {
  return { ascii: '微软雅黑', hAnsi: '微软雅黑', eastAsia: '微软雅黑', cs: '微软雅黑' };
}

async function buildDocxBuffer(project) {
  const {
    Document,
    Packer,
    Paragraph,
    TextRun,
    AlignmentType,
  } = require('docx');
  const approved = approvedChapters(project);
  const title = novel.projectTitle(project);
  const children = [];

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 200, after: 500 },
      children: [new TextRun({ text: title, bold: true, size: 44, font: headingFont(), color: '1F1F1F' })],
    }),
  );

  for (const ch of approved) {
    children.push(
      new Paragraph({
        spacing: { before: 420, after: 240, line: 320 },
        children: [new TextRun({ text: novel.chapterTitleLabel(ch), bold: true, size: 32, font: headingFont(), color: '1F1F1F' })],
      }),
    );
    const paragraphs = String(ch.content || '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '');
    for (const line of paragraphs) {
      children.push(
        new Paragraph({
          spacing: { after: 120, line: 400 },
          indent: { firstLine: 480 },
          alignment: AlignmentType.JUSTIFIED,
          children: [new TextRun({ text: line, size: 24, font: runFont(), color: '1F1F1F' })],
        }),
      );
    }
  }

  const doc = new Document({
    creator: '肥鱼小说平台',
    title,
    description: `《${title}》全书导出`,
    styles: {
      default: {
        document: {
          run: { size: 24, font: runFont() },
          paragraph: { spacing: { line: 400 } },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}

function generatedScriptEpisodes(project) {
  const script = scriptLib.normalizeScript(project && project.script);
  return script.episodes.filter((e) => String(e.content || '').trim());
}

function buildScriptTxt(project) {
  return scriptLib.buildScriptText(project);
}

function buildScriptMarkdown(project) {
  return scriptLib.buildScriptMarkdown(project);
}

async function buildScriptDocxBuffer(project) {
  const {
    Document,
    Packer,
    Paragraph,
    TextRun,
    AlignmentType,
  } = require('docx');
  const title = novel.projectTitle(project);
  const episodes = generatedScriptEpisodes(project);
  const children = [];
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 200, after: 500 },
      children: [new TextRun({ text: `《${title}》短剧剧本`, bold: true, size: 44, font: headingFont(), color: '1F1F1F' })],
    }),
  );
  for (const ep of episodes) {
    children.push(
      new Paragraph({
        spacing: { before: 420, after: 240, line: 320 },
        children: [new TextRun({ text: scriptLib.episodeHeading(ep), bold: true, size: 32, font: headingFont(), color: '1F1F1F' })],
      }),
    );
    const lines = String(ep.content || '')
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '');
    for (const line of lines) {
      children.push(
        new Paragraph({
          spacing: { after: 100, line: 360 },
          children: [new TextRun({ text: line, size: 24, font: runFont(), color: '1F1F1F' })],
        }),
      );
    }
  }
  const doc = new Document({
    creator: '肥鱼小说平台',
    title: `《${title}》短剧剧本`,
    description: `《${title}》短剧剧本导出`,
    styles: {
      default: {
        document: {
          run: { size: 24, font: runFont() },
          paragraph: { spacing: { line: 360 } },
        },
      },
    },
    sections: [{
      properties: { page: { margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } } },
      children,
    }],
  });
  return Packer.toBuffer(doc);
}

function escapeXml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function htmlParagraphs(text) {
  return String(text || '').replace(/\r\n?/g, '\n').split('\n').map((line) => line.trim()).filter(Boolean)
    .map((line) => `<p>${escapeXml(line)}</p>`).join('\n');
}

/** EPUB 3 导出（仅包含已批准章节）。 */
async function buildEpubBuffer(project) {
  const approved = approvedChapters(project);
  const title = novel.projectTitle(project);
  const language = 'zh-CN';
  const identifier = `urn:feiyu:${Date.now()}`;
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.folder('META-INF').file('container.xml', `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`);
  const oebps = zip.folder('OEBPS');
  const chapterFiles = [];
  const navItems = [];
  approved.forEach((ch, index) => {
    const file = `chapter-${String(index + 1).padStart(4, '0')}.xhtml`;
    chapterFiles.push(file);
    navItems.push({ file, label: novel.chapterTitleLabel(ch) });
    oebps.file(file, `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${language}">
<head><title>${escapeXml(novel.chapterTitleLabel(ch))}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body><section epub:type="chapter"><h2>${escapeXml(novel.chapterTitleLabel(ch))}</h2>
${htmlParagraphs(ch.content)}
</section></body></html>`);
  });
  oebps.file('style.css', `body { font-family: "Noto Serif CJK SC", "Source Han Serif SC", "SimSun", serif; line-height: 1.9; margin: 1.2em; }
h1, h2 { font-family: "Noto Sans CJK SC", "Microsoft YaHei", sans-serif; line-height: 1.4; }
h2 { margin-top: 1.5em; }
p { text-indent: 2em; margin: 0.5em 0; }
.title-page { text-align: center; margin-top: 30%; }`);
  oebps.file('title.xhtml', `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${language}">
<head><title>${escapeXml(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body><section class="title-page"><h1>${escapeXml(title)}</h1><p>肥鱼小说平台 导出</p></section></body></html>`);
  oebps.file('nav.xhtml', `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${language}">
<head><title>目录</title></head><body><nav epub:type="toc" id="toc"><h1>目录</h1><ol>
<li><a href="title.xhtml">封面</a></li>
${navItems.map((item) => `<li><a href="${item.file}">${escapeXml(item.label)}</a></li>`).join('\n')}
</ol></nav></body></html>`);
  const manifest = [
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '<item id="css" href="style.css" media-type="text/css"/>',
    '<item id="title" href="title.xhtml" media-type="application/xhtml+xml"/>',
    ...chapterFiles.map((file, index) => `<item id="ch${index + 1}" href="${file}" media-type="application/xhtml+xml"/>`),
  ].join('\n');
  const spine = ['<itemref idref="title"/>', ...chapterFiles.map((_, index) => `<itemref idref="ch${index + 1}"/>`)].join('\n');
  oebps.file('content.opf', `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="pub-id" version="3.0" xml:lang="${language}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="pub-id">${identifier}</dc:identifier>
    <dc:title>${escapeXml(title)}</dc:title>
    <dc:language>${language}</dc:language>
    <dc:creator>${escapeXml((project && project.author) || '肥鱼小说平台')}</dc:creator>
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
  </metadata>
  <manifest>${manifest}</manifest>
  <spine>${spine}</spine>
</package>`);
  return zip.generateAsync({ type: 'nodebuffer', mimeType: 'application/epub+zip' });
}

/** 供 Electron printToPDF 使用的打印 HTML。 */
function buildPrintHtml(project) {
  const approved = approvedChapters(project);
  const title = novel.projectTitle(project);
  const chapters = approved.map((ch) => `<section class="chapter"><h2>${escapeXml(novel.chapterTitleLabel(ch))}</h2>${htmlParagraphs(ch.content)}</section>`).join('\n');
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escapeXml(title)}</title><style>
    @page { size: A4; margin: 20mm 18mm; }
    body { font-family: "SimSun", "Songti SC", "Noto Serif CJK SC", serif; font-size: 12pt; line-height: 1.9; color: #111; }
    h1 { font-family: "Microsoft YaHei", "Noto Sans CJK SC", sans-serif; text-align: center; font-size: 26pt; margin: 30mm 0 8mm; }
    .subtitle { text-align: center; color: #666; font-size: 10pt; margin-bottom: 20mm; }
    h2 { font-family: "Microsoft YaHei", "Noto Sans CJK SC", sans-serif; font-size: 16pt; margin: 0 0 8mm; page-break-after: avoid; }
    .chapter { page-break-before: always; }
    .chapter:first-of-type { page-break-before: auto; }
    p { text-indent: 2em; margin: 0 0 0.5em; text-align: justify; }
  </style></head><body><h1>${escapeXml(title)}</h1><div class="subtitle">肥鱼小说平台 导出</div>${chapters}</body></html>`;
}

function csvCell(value) {
  const text = String(value == null ? '' : value).replace(/\r?\n/g, ' ');
  return `"${text.replace(/"/g, '""')}"`;
}

function parseEpisodeMeta(episode) {
  const content = String((episode && episode.content) || '');
  const lines = content.split(/\r?\n/);
  const scenes = [];
  const characters = [];
  let duration = 0;
  for (const line of lines) {
    const s = line.trim();
    const sceneMatch = s.match(/^(?:[\d.、\s]*)?(?:【?场景(?:地点)?】?\s*[:：]?|内外景\s*[:：]?)\s*(.+)$/);
    if (sceneMatch && sceneMatch[1]) scenes.push(sceneMatch[1].trim());
    const peopleMatch = s.match(/^(?:【?出场人物】?|【?主要人物】?|【?人物】?|出场人物|主要人物)\s*[:：]?\s*(.+)$/);
    if (peopleMatch && peopleMatch[1]) characters.push(...peopleMatch[1].split(/[、,，/]+/).map((x) => x.trim()).filter(Boolean));
    const timeMatch = s.match(/(?:【?本集时长】?|【?时长】?|时长)\s*[:：]?\s*(?:约\s*)?(\d+)\s*秒/);
    if (timeMatch) duration = Number(timeMatch[1]);
  }
  return {
    scenes: Array.from(new Set(scenes)),
    characters: Array.from(new Set(characters)),
    duration: duration || Number((episode && episode.estimatedDuration) || 0) || 0,
  };
}

function buildShotRows(project) {
  const episodes = generatedScriptEpisodes(project);
  const rows = [['集数', '集标题', '镜号', '场景', '时长(秒)', '画面 / 视频提示词', '台词 / 动作', '负面提示词']];
  for (const ep of episodes) {
    const shots = Array.isArray(ep.shots) ? ep.shots : [];
    shots.forEach((shot, index) => {
      rows.push([ep.number, ep.title || '', shot.shot || index + 1, shot.scene || '', shot.duration || '', shot.visual || '', shot.dialogue || '', shot.negative || '']);
    });
  }
  return rows;
}

function buildProductionRows(project) {
  const episodes = generatedScriptEpisodes(project);
  const rows = [['集数', '集标题', '本集时长(秒)', '场景数', '场景列表', '人物数', '人物列表', '钩子']];
  for (const ep of episodes) {
    const meta = parseEpisodeMeta(ep);
    rows.push([ep.number, ep.title || '', meta.duration || '', meta.scenes.length, meta.scenes.join('；'), meta.characters.length, meta.characters.join('；'), ep.hook || '']);
  }
  return rows;
}

/** 分镜表 CSV：每行一个镜头。 */
function buildShotCsv(project) {
  return buildShotRows(project).map((row) => row.map(csvCell).join(',')).join('\r\n');
}

/** 制作表 CSV：每集一行，包含场景、人物、时长。 */
function buildProductionCsv(project) {
  return buildProductionRows(project).map((row) => row.map(csvCell).join(',')).join('\r\n');
}

function xmlEscape(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function xlsxColumnName(index) {
  let n = index + 1;
  let name = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

/** 生成最小可用的 .xlsx（内联字符串），不依赖额外第三方库。 */
async function buildXlsxBuffer(rows, sheetName = 'Sheet1') {
  const sheetRows = (Array.isArray(rows) ? rows : []).map((row, rowIndex) => `<row r="${rowIndex + 1}">${(Array.isArray(row) ? row : []).map((value, colIndex) => `<c r="${xlsxColumnName(colIndex)}${rowIndex + 1}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`).join('')}</row>`).join('');
  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`;
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xmlEscape(String(sheetName || 'Sheet1').slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`;
  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;
  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypes);
  zip.file('_rels/.rels', rootRels);
  zip.file('xl/workbook.xml', workbook);
  zip.file('xl/_rels/workbook.xml.rels', workbookRels);
  zip.file('xl/worksheets/sheet1.xml', sheetXml);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

async function buildShotXlsxBuffer(project) {
  return buildXlsxBuffer(buildShotRows(project), '分镜表');
}

async function buildProductionXlsxBuffer(project) {
  return buildXlsxBuffer(buildProductionRows(project), '制作表');
}

module.exports = {
  approvedChapters,
  bookStats,
  buildTxt,
  buildMarkdown,
  buildDocxBuffer,
  buildEpubBuffer,
  buildPrintHtml,
  generatedScriptEpisodes,
  buildScriptTxt,
  buildScriptMarkdown,
  buildScriptDocxBuffer,
  buildShotCsv,
  buildProductionCsv,
  buildShotRows,
  buildProductionRows,
  buildXlsxBuffer,
  buildShotXlsxBuffer,
  buildProductionXlsxBuffer,
  parseEpisodeMeta,
};
