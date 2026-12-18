'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const library = require('../src/lib/library');

async function tempRoot(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mojian-library-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

const SAMPLE_TEXT = [
  '第一章 午夜开张',
  '林默把最后一只纸箱拖进书店，钟声响起，无字书自己翻开了第一页。',
  '',
  '第二章 午夜来客',
  '门外传来三下敲门声，陌生人送来一本没有书名的旧书，借书卡上写着林默的名字。',
].join('\n');

test('参考书：文字建书、切章、目录净化、列表与加载', async (t) => {
  const root = await tempRoot(t);
  const book = await library.createBookFromText(root, {
    title: '午夜书店/参考：版',
    author: '测试作者',
    sourceFile: '午夜书店.txt',
    sourceFormat: 'txt',
    text: SAMPLE_TEXT,
  });
  assert.equal(book.id, '午夜书店参考：版');
  assert.equal(book.chapters.length, 2);
  assert.equal(book.title, '午夜书店/参考：版');
  assert.equal(book.chapterCount, 2);
  assert.ok(fsSync.existsSync(path.join(root, book.id, 'book.json')));
  assert.ok(fsSync.existsSync(path.join(root, book.id, 'chapters', '0001.txt')));
  assert.ok(!fsSync.existsSync(path.join(root, book.id, 'chapters', '0003.txt')));

  const list = await library.listBooks(root);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, book.id);
  assert.equal(list[0].chapterCount, 2);
  assert.equal(list[0].analysisStatus, 'idle');
  assert.equal(list[0].totalChars, book.totalChars);

  const loaded = await library.loadBook(root, book.id);
  assert.equal(loaded.author, '测试作者');
  assert.equal(loaded.sourceFormat, 'txt');

  const ch = await library.readChapter(root, book.id, 2);
  assert.equal(ch.number, 2);
  assert.equal(ch.title, '第二章 午夜来客');
  assert.match(ch.content, /借书卡上写着林默的名字/);

  const second = await library.createBookFromText(root, { title: '午夜书店/参考：版', text: SAMPLE_TEXT });
  assert.equal(second.id, '午夜书店参考：版-2');

  await assert.rejects(() => library.loadBook(root, '..\\evil'), /标识不合法/);
  await assert.rejects(() => library.loadBook(root, '不存在的书'), /参考书不存在/);
});

test('写作语气保存：规范化结果、状态流转、档案镜像与语气库', async (t) => {
  const root = await tempRoot(t);
  const book = await library.createBookFromText(root, { title: '语气测试', text: SAMPLE_TEXT });
  const profile = {
    name: '克制的午夜口吻',
    summary: '句子偏短，情绪用动作侧写，对话留白多。',
    dimensions: [{ label: '语气基调', observation: '冷静克制', rule: '情绪不要直接说明' }],
    dos: ['用动作代替心理独白'],
    donts: ['避免总结式旁白'],
    stylePrompt: '写作时保持克制、短句和具体动作，让人物情绪藏在停顿里。',
  };
  const sampleMeta = {
    chapterCount: 2,
    sampledChapterCount: 2,
    sampleChars: 40,
    totalChars: 80,
    chapters: [{ number: 1, title: '第一章 午夜开张', sourceChars: 30, sampledChars: 30, excerpted: false }],
  };
  let saved = await library.saveAnalysis(root, book.id, { styleProfile: profile, sampleMeta });
  assert.equal(saved.analysis.status, 'partial');
  assert.equal(saved.analysis.styleProfile.name, '克制的午夜口吻');
  assert.equal(saved.analysis.styleProfile.dimensions[0].rule, '情绪不要直接说明');
  assert.equal(saved.analysis.sampleMeta.sampledChapterCount, 2);
  assert.equal(saved.analysis.clues, undefined);
  assert.equal(saved.analysis.lessons, undefined);
  const report = await fs.readFile(path.join(root, book.id, '写作语气档案.md'), 'utf8');
  assert.match(report, /《语气测试》写作语气档案/);
  assert.match(report, /克制的午夜口吻/);
  assert.match(report, /用动作代替心理独白/);
  assert.match(report, /写作时保持克制/);

  const done = await library.saveAnalysis(root, book.id, {
    ...saved.analysis,
    completedAt: new Date().toISOString(),
  });
  assert.equal(done.analysis.status, 'done');
  const loaded = await library.loadBook(root, book.id);
  assert.equal(loaded.analysis.status, 'done');
  assert.ok(loaded.analysis.completedAt);
  assert.equal(loaded.analysis.styleProfile.stylePrompt, profile.stylePrompt);

  const listed = await library.listBooks(root);
  assert.equal(listed[0].analysisStatus, 'done');
  assert.equal(listed[0].hasStyle, true);
  assert.equal(listed[0].styleName, '克制的午夜口吻');

  const styles = await library.listStyleProfiles(root);
  assert.equal(styles.length, 1);
  assert.equal(styles[0].id, book.id);
  assert.equal(styles[0].styleName, '克制的午夜口吻');
  assert.match(styles[0].stylePrompt, /写作时保持克制/);
});

test('同步保存写作语气（窗口关闭路径）', async (t) => {
  const root = await tempRoot(t);
  const book = await library.createBookFromText(root, { title: '同步测试', text: SAMPLE_TEXT });
  const saved = library.saveAnalysisSync(root, book.id, {
    styleProfile: { name: '同步语气', stylePrompt: '同步保存的内容' },
    completedAt: new Date().toISOString(),
  });
  assert.equal(saved.analysis.status, 'done');
  const loaded = await library.loadBook(root, book.id);
  assert.match(loaded.analysis.styleProfile.stylePrompt, /同步保存的内容/);
});

test('精简拆书：只取前 10 章样本，不读取全书', async (t) => {
  const root = await tempRoot(t);
  const lines = [];
  for (let i = 1; i <= 12; i++) {
    lines.push(`第${i}章 章节${i}`);
    lines.push(`CHAPTER_MARK_${String(i).padStart(2, '0')} 正文内容，林默在午夜书店里观察灯光和影子。`);
    lines.push('');
  }
  const book = await library.createBookFromText(root, { title: '前10章测试', text: lines.join('\n') });
  assert.equal(book.chapterCount, 12);
  const sample = await library.getStyleSample(root, book.id);
  assert.equal(sample.sampledChapterCount, 10);
  assert.equal(sample.chapters.length, 10);
  assert.match(sample.sample, /CHAPTER_MARK_01/);
  assert.match(sample.sample, /CHAPTER_MARK_10/);
  assert.doesNotMatch(sample.sample, /CHAPTER_MARK_11/);
  assert.doesNotMatch(sample.sample, /CHAPTER_MARK_12/);
  assert.ok(sample.sampleChars <= 10 * 2400);
});

test('编辑参考书信息；不存在的书报错', async (t) => {
  const root = await tempRoot(t);
  const book = await library.createBookFromText(root, { title: '旧名', text: SAMPLE_TEXT });
  const updated = await library.updateBookMeta(root, book.id, { title: '新书名', author: '新作者' });
  assert.equal(updated.title, '新书名');
  assert.equal(updated.author, '新作者');
  await assert.rejects(() => library.updateBookMeta(root, book.id, { title: '  ' }), /书名不能为空/);
  await assert.rejects(() => library.readChapter(root, book.id, 99), /章节不存在/);
});

test('从 TXT 文件导入并识别《书名》作者：xxx 文件名', async (t) => {
  const root = await tempRoot(t);
  const dir = await tempRoot(t);
  const file = path.join(dir, '《导入之书》作者：某人.txt');
  await fs.writeFile(file, SAMPLE_TEXT, 'utf8');
  const book = await library.importBookFile(root, file);
  assert.equal(book.title, '导入之书');
  assert.equal(book.author, '某人');
  assert.equal(book.chapterCount, 2);
  const chapters = await library.readChapter(root, book.id, 1);
  assert.match(chapters.content, /林默/);
});
