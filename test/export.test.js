'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const JSZip = require('jszip');
const exporter = require('../src/lib/export');

function sampleProject() {
  return {
    id: 'p1',
    title: '午夜书店',
    author: '测试作者',
    chapters: [
      {
        number: 1,
        title: '午夜开张',
        status: 'approved',
        content: '林默推开书店的门。\n\n“还没到营业时间。”他说。',
      },
    ],
    script: {
      episodes: [
        {
          number: 1,
          title: '午夜来客',
          content: '【本集时长】约 90 秒\n【出场人物】林默、陌生来客\n【场次 1】\n场景：内景 · 午夜书店 · 夜\n人物：林默、陌生来客\n林默：“还没到营业时间。”\n【本集结尾钩子】借书卡上写着谁的名字',
          shots: [
            { shot: 1, scene: '内景 · 午夜书店 · 夜', visual: '竖屏中景，暖黄台灯，林默擦书，镜头推近', dialogue: '还没到营业时间。', duration: 4, negative: '多余手指' },
            { shot: 2, scene: '门口', visual: '门缝外雨雾翻涌，敲门声响起', dialogue: '陌生来客：“这本书，只借给你。”', duration: 5, negative: '脸部变形' },
          ],
        },
      ],
    },
  };
}

test('EPUB 导出：mimetype、容器、导航、章节和样式齐全', async () => {
  const buffer = await exporter.buildEpubBuffer(sampleProject());
  assert.ok(Buffer.isBuffer(buffer));
  const zip = await JSZip.loadAsync(buffer);
  assert.ok(zip.file('mimetype'));
  assert.ok(zip.file('META-INF/container.xml'));
  assert.ok(zip.file('OEBPS/content.opf'));
  assert.ok(zip.file('OEBPS/nav.xhtml'));
  assert.ok(zip.file('OEBPS/chapter-0001.xhtml'));
  assert.equal(await zip.file('mimetype').async('string'), 'application/epub+zip');
  const chapter = await zip.file('OEBPS/chapter-0001.xhtml').async('string');
  assert.match(chapter, /第1章 午夜开张/);
  assert.match(chapter, /林默推开书店的门/);
  const opf = await zip.file('OEBPS/content.opf').async('string');
  assert.match(opf, /午夜书店/);
  assert.match(opf, /dc:language>zh-CN/);
});

test('打印 HTML 用于 PDF：含书名、章节标题和正文段落', () => {
  const html = exporter.buildPrintHtml(sampleProject());
  assert.match(html, /午夜书店/);
  assert.match(html, /第1章 午夜开张/);
  assert.match(html, /林默推开书店的门/);
  assert.match(html, /@page/);
});

test('分镜表 CSV：每个镜头一行，包含视频提示词与负面提示词', () => {
  const csv = exporter.buildShotCsv(sampleProject());
  assert.match(csv, /集数.*镜号.*画面/);
  assert.match(csv, /竖屏中景/);
  assert.match(csv, /多余手指/);
  const lines = csv.trim().split(/\r?\n/);
  assert.equal(lines.length, 3);
});

test('制作表 CSV：每集一行，提取场景、人物与时长', () => {
  const csv = exporter.buildProductionCsv(sampleProject());
  assert.match(csv, /本集时长/);
  assert.match(csv, /90/);
  assert.match(csv, /内景 · 午夜书店 · 夜/);
  assert.match(csv, /林默；陌生来客/);
  const meta = exporter.parseEpisodeMeta(sampleProject().script.episodes[0]);
  assert.equal(meta.duration, 90);
  assert.ok(meta.characters.includes('林默'));
  assert.ok(meta.characters.includes('陌生来客'));
});

test('XLSX 导出：生成有效的分镜表与制作表工作簿', async () => {
  const shotBuffer = await exporter.buildShotXlsxBuffer(sampleProject());
  assert.ok(Buffer.isBuffer(shotBuffer));
  const shotZip = await JSZip.loadAsync(shotBuffer);
  assert.ok(shotZip.file('[Content_Types].xml'));
  assert.ok(shotZip.file('xl/workbook.xml'));
  const sheet = await shotZip.file('xl/worksheets/sheet1.xml').async('string');
  assert.match(sheet, /竖屏中景/);
  assert.match(sheet, /多余手指/);
  const workbook = await shotZip.file('xl/workbook.xml').async('string');
  assert.match(workbook, /分镜表/);
  const prodZip = await JSZip.loadAsync(await exporter.buildProductionXlsxBuffer(sampleProject()));
  const prodSheet = await prodZip.file('xl/worksheets/sheet1.xml').async('string');
  assert.match(prodSheet, /内景 · 午夜书店 · 夜/);
  assert.match(prodSheet, /林默；陌生来客/);
});
