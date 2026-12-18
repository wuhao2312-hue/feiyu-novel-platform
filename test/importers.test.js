'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const JSZip = require('jszip');
const importers = require('../src/lib/importers');

test('解码：UTF-8 BOM、UTF-16LE BOM 与 GBK 中文 TXT', () => {
  const utf8bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('第一章 测试', 'utf8')]);
  assert.equal(importers.decodeTextBuffer(utf8bom), '第一章 测试');
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('第一章 测试', 'utf16le')]);
  assert.equal(importers.decodeTextBuffer(utf16), '第一章 测试');
  const gbk = Buffer.from('b5dad2bbd5c220b2e2cad4', 'hex');
  assert.equal(importers.decodeTextBuffer(gbk), '第一章 测试');
});

test('章节标题识别：常见格式命中，正文句子不误判', () => {
  for (const line of ['第一章 雨夜', '第12章：来客', '第001章 开端', '第 3 章 旧书', '序章', '楔子 雪夜', '尾声：归途', 'Chapter 12 The Door', '第5章雨夜']) {
    assert.equal(importers.isLikelyChapterTitle(line), true, line);
  }
  for (const line of ['第一章的雨下了一整夜', '他翻到第三章，愣住了。', '这是一个很长的章节标题'.repeat(3), '正文内容没有标题']) {
    assert.equal(importers.isLikelyChapterTitle(line), false, line);
  }
});

test('切分章节：按章节标题切分并保留标题', () => {
  const text = [
    '书名：测试小说',
    '',
    '第一章 初见',
    '林默推开门，雨声扑面而来。',
    '他看见柜台上放着一本旧书。',
    '',
    '第二章 来客',
    '午夜时分，有人敲响了店门。',
    '借书卡上写着林默的名字。',
  ].join('\n');
  const chapters = importers.splitChapters(text, { format: 'txt' });
  assert.equal(chapters.length, 2);
  assert.equal(chapters[0].number, 1);
  assert.equal(chapters[0].title, '第一章 初见');
  assert.match(chapters[0].content, /林默推开门/);
  assert.equal(chapters[1].title, '第二章 来客');
  assert.match(chapters[1].content, /借书卡上写着/);
  assert.ok(chapters[0].chars > 0);
  // 书名等短前言（<200字）不单独成章
  assert.ok(!chapters.some((c) => c.content.includes('书名：测试小说')));
});

test('切分章节：Markdown 二级标题作为章节，跳过一级书名标题', () => {
  const text = [
    '# 午夜书店',
    '',
    '## 第一章 开张',
    '正文一。',
    '',
    '## 第二章 旧书',
    '正文二。',
    '',
    '### 尾声一',
    '尾声正文。',
  ].join('\n');
  const chapters = importers.splitChapters(text, { format: 'md' });
  assert.equal(chapters.length, 3);
  assert.equal(chapters[0].title, '第一章 开张');
  assert.equal(chapters[1].title, '第二章 旧书');
  assert.equal(chapters[2].title, '尾声一');
  assert.ok(!chapters.some((c) => c.title === '午夜书店'));
});

test('切分章节：没有章节标题时按段落/长度切分为节', () => {
  const text = Array.from({ length: 80 }, (_, i) => `这是第 ${i + 1} 段正文。${'内容'.repeat(90)}`).join('\n\n');
  const chapters = importers.splitChapters(text, { format: 'txt', fallbackChars: 1500 });
  assert.ok(chapters.length >= 2);
  assert.equal(chapters[0].number, 1);
  assert.match(chapters[0].title, /第 1 节/);
  for (const chapter of chapters) assert.ok(chapter.content.length > 0);
  const joined = chapters.map((c) => c.content).join('\n');
  assert.match(joined, /第 1 段正文/);
  assert.match(joined, new RegExp(`第 80 段正文`));
});

test('解析文件名中的书名与作者', () => {
  assert.deepEqual(importers.parseFilenameInfo('《午夜书店》作者：张三'), { title: '午夜书店', author: '张三' });
  assert.deepEqual(importers.parseFilenameInfo('《午夜书店》'), { title: '午夜书店', author: '' });
  assert.deepEqual(importers.parseFilenameInfo('午夜书店 作者：李四'), { title: '午夜书店', author: '李四' });
  assert.deepEqual(importers.parseFilenameInfo('普通文件名'), { title: '普通文件名', author: '' });
});

test('DOCX 提取：按段落取出正文并处理换行/实体', async () => {
  const zip = new JSZip();
  zip.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="w"><w:body>
    <w:p><w:r><w:t>第一章 雨夜</w:t></w:r></w:p>
    <w:p><w:r><w:t xml:space="preserve">林默 &amp; 旧书店</w:t></w:r></w:p>
    <w:p><w:r><w:t>第一行</w:t><w:br/><w:t>第二行</w:t></w:r></w:p>
  </w:body></w:document>`);
  const buffer = await zip.generateAsync({ type: 'nodebuffer' });
  const text = await importers.extractDocxText(buffer);
  assert.match(text, /第一章 雨夜/);
  assert.match(text, /林默 & 旧书店/);
  assert.match(text, /第一行\n第二行/);
  await assert.rejects(() => importers.extractDocxText(Buffer.from('not a zip')), /不是有效的 DOCX/);
});

test('EPUB 提取：按 spine 顺序读取章节并去除标签', async () => {
  const zip = new JSZip();
  zip.file('META-INF/container.xml', `<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`);
  zip.file('OEBPS/content.opf', `<?xml version="1.0"?>
    <package xmlns:dc="http://purl.org/dc/elements/1.1/">
      <metadata><dc:title>午夜书店</dc:title><dc:creator>张三</dc:creator></metadata>
      <manifest>
        <item id="c1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>
        <item id="c2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/>
      </manifest>
      <spine><itemref idref="c1"/><itemref idref="c2"/></spine>
    </package>`);
  zip.file('OEBPS/text/ch1.xhtml', `<html><head><title>t</title><style>p{color:red}</style></head><body><h1>第一章 雨夜</h1><p>林默推开门。</p></body></html>`);
  zip.file('OEBPS/text/ch2.xhtml', `<html><body><h2>第二章 来客</h2><p>午夜有人&nbsp;敲门。</p></body></html>`);
  const buffer = await zip.generateAsync({ type: 'nodebuffer' });
  const result = await importers.extractEpubText(buffer);
  assert.equal(result.title, '午夜书店');
  assert.equal(result.author, '张三');
  assert.match(result.text, /第一章 雨夜/);
  assert.match(result.text, /林默推开门/);
  assert.match(result.text, /第二章 来客/);
  assert.match(result.text, /午夜有人 敲门/);
  assert.ok(result.text.indexOf('第一章 雨夜') < result.text.indexOf('第二章 来客'));
});

test('extractBookFile 读取 TXT 并可切分；HTML 去除标签', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mojian-import-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const txtPath = path.join(dir, '《测试之书》作者：测试作者.txt');
  await fs.writeFile(txtPath, '第一章 开始\n这是正文。\n\n第二章 继续\n更多正文。\n', 'utf8');
  const info = await importers.extractBookFile(txtPath);
  assert.equal(info.title, '测试之书');
  assert.equal(info.author, '测试作者');
  assert.equal(info.format, 'txt');
  assert.match(info.text, /这是正文/);
  const chapters = importers.splitChapters(info.text, { format: info.format });
  assert.equal(chapters.length, 2);

  const htmlPath = path.join(dir, '样例.html');
  await fs.writeFile(htmlPath, '<html><body><h1>标题</h1><p>第一段</p><script>x()</script><p>第二段 &amp; 结束</p></body></html>', 'utf8');
  const html = await importers.extractBookFile(htmlPath);
  assert.match(html.text, /标题/);
  assert.match(html.text, /第一段/);
  assert.match(html.text, /第二段 & 结束/);
  assert.ok(!html.text.includes('x()'));

  await assert.rejects(() => importers.extractBookFile(path.join(dir, '不存在.xyz')), /不支持的文件类型/);
});
