'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const store = require('../src/lib/store');
const exporter = require('../src/lib/export');

async function tempRoot(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mojian-store-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

const now = () => new Date().toISOString();

function chapter(number, extra = {}) {
  return {
    id: `chap-${number}`,
    number,
    title: '',
    outline: '',
    draft: '',
    content: '',
    summary: '',
    status: 'planned',
    createdAt: now(),
    updatedAt: now(),
    approvedAt: null,
    ...extra,
  };
}

test('创建作品：目录净化、初始状态、镜像大纲文件', async (t) => {
  const root = await tempRoot(t);
  await assert.rejects(() => store.createProject(root, { title: '   ', idea: {} }), /请填写书名/);
  const project = await store.createProject(root, {
    title: '深夜/书店：第一章?',
    idea: { genre: '都市奇幻', logline: '一句话', extra: '补充' },
  });
  assert.equal(project.id, '深夜书店：第一章');
  assert.equal(project.title, '深夜/书店：第一章?');
  assert.equal(project.outline.confirmed, false);
  assert.deepEqual(project.chapters, []);
  assert.equal(project.idea.genre, '都市奇幻');
  assert.ok(fsSync.existsSync(path.join(root, project.id, 'project.json')));
  assert.ok(fsSync.existsSync(path.join(root, project.id, '大纲.md')));
  assert.ok(fsSync.existsSync(path.join(root, project.id, '章节')));

  const second = await store.createProject(root, { title: '深夜/书店：第一章?' });
  assert.equal(second.id, '深夜书店：第一章-2');
});

test('大纲可保存、确认；加载/保存往返一致', async (t) => {
  const root = await tempRoot(t);
  const created = await store.createProject(root, { title: '午夜书店' });
  created.outline.text = '## 总纲\n内容';
  created.outline.confirmed = true;
  created.outline.confirmedAt = now();
  const saved = await store.saveProject(root, created, { mirror: true });
  const loaded = await store.loadProject(root, saved.id);
  assert.equal(loaded.outline.text, '## 总纲\n内容');
  assert.equal(loaded.outline.confirmed, true);
  const outlineFile = fsSync.readFileSync(path.join(root, saved.id, '大纲.md'), 'utf8');
  assert.match(outlineFile, /内容/);
});

test('一章一审批：未批准当前章则不能存在下一章', async (t) => {
  const root = await tempRoot(t);
  const project = await store.createProject(root, { title: '审批测试' });
  project.outline.text = '## 大纲';
  project.outline.confirmed = true;

  project.chapters = [chapter(1, { title: '第一章', outline: '细纲' })];
  await store.saveProject(root, project);

  project.chapters.push(chapter(2, { title: '第二章' }));
  await assert.rejects(() => store.saveProject(root, project), /一章一审批：第1章尚未批准/);

  project.chapters[0].status = 'approved';
  project.chapters[0].content = '第一章的正文。';
  project.chapters[0].approvedAt = now();
  const saved = await store.saveProject(root, project, { mirror: true });
  assert.equal(saved.chapters.length, 2);
  assert.equal(saved.chapters[0].status, 'approved');
  assert.equal(saved.chapters[1].status, 'planned');
  assert.ok(fsSync.existsSync(path.join(root, saved.id, '章节', '第001章.md')));

  project.chapters[1].status = 'draft';
  project.chapters[1].draft = '第二章草稿';
  project.chapters.push(chapter(3, { title: '第三章' }));
  await assert.rejects(() => store.saveProject(root, project), /一章一审批：第2章尚未批准/);
});

test('批准章节必须带正文；章节编号必须连续', async (t) => {
  const root = await tempRoot(t);
  const project = await store.createProject(root, { title: '校验测试' });
  project.chapters = [chapter(1, { status: 'approved', content: '' })];
  await assert.rejects(() => store.saveProject(root, project), /正文为空/);
  project.chapters = [chapter(2, { status: 'planned' })];
  await assert.rejects(() => store.saveProject(root, project), /章节编号必须从 1 开始连续/);
});

test('镜像文件同步已批准章节，撤回批准后清理旧章节文件', async (t) => {
  const root = await tempRoot(t);
  const project = await store.createProject(root, { title: '镜像测试' });
  project.outline.text = '## 总纲';
  project.outline.confirmed = true;
  project.chapters = [chapter(1, {
    title: '第一夜',
    status: 'approved',
    content: '正文第一段。\n\n正文第二段。',
    approvedAt: now(),
  })];
  const saved = await store.saveProject(root, project, { mirror: true });
  const file = path.join(root, saved.id, '章节', '第001章.md');
  const content = fsSync.readFileSync(file, 'utf8');
  assert.match(content, /^# 第1章 第一夜/);
  assert.match(content, /正文第一段/);

  saved.chapters[0].status = 'draft';
  saved.chapters[0].draft = '还在修改';
  saved.chapters[0].content = '';
  saved.chapters[0].approvedAt = null;
  await store.saveProject(root, saved, { mirror: true });
  assert.ok(!fsSync.existsSync(file), '未批准的章节旧文件应被清理');
});

test('同步保存用于窗口关闭前落盘', async (t) => {
  const root = await tempRoot(t);
  const project = await store.createProject(root, { title: '同步保存' });
  project.title = '同步保存（改名）';
  project.outline.text = '## 同步大纲';
  const saved = store.saveProjectSync(root, project, { mirror: true });
  assert.match(saved.title, /改名/);
  const loaded = await store.loadProject(root, project.id);
  assert.equal(loaded.title, '同步保存（改名）');
  assert.match(fsSync.readFileSync(path.join(root, project.id, '大纲.md'), 'utf8'), /同步大纲/);
});

test('列表摘要：统计已批准章节与字数，按更新时间倒序', async (t) => {
  const root = await tempRoot(t);
  const p1 = await store.createProject(root, { title: '甲书' });
  await new Promise((r) => setTimeout(r, 5));
  const p2 = await store.createProject(root, { title: '乙书' });
  p1.outline.text = '## 大纲';
  p1.outline.confirmed = true;
  p1.chapters = [chapter(1, { title: '开端', status: 'approved', content: '一二三四五', approvedAt: now() })];
  p1.updatedAt = new Date(Date.now() + 1000).toISOString();
  await store.saveProject(root, p1);
  const list = await store.listProjects(root);
  assert.equal(list.length, 2);
  const a = list.find((x) => x.id === p1.id);
  const b = list.find((x) => x.id === p2.id);
  assert.equal(a.approvedCount, 1);
  assert.equal(a.chapterCount, 1);
  assert.equal(a.totalWords, 5);
  assert.equal(a.outlineConfirmed, true);
  assert.equal(b.approvedCount, 0);
});

test('作品标识安全：不允许越界路径', async (t) => {
  const root = await tempRoot(t);
  await assert.rejects(() => store.loadProject(root, '..\\evil'), /作品标识不合法/);
  await assert.rejects(() => store.loadProject(root, '../evil'), /作品标识不合法/);
  await assert.rejects(() => store.loadProject(root, '不存在的作品'), /作品不存在/);
});

test('记忆库、写作语气、审稿、历史与剧本字段可保存并镜像', async (t) => {
  const root = await tempRoot(t);
  const project = await store.createProject(root, { title: '新模块测试' });
  project.outline.text = '## 总纲\n当前大纲';
  project.outline.confirmed = true;
  project.outline.history = [{ label: 'AI 重新生成前', text: '旧大纲', createdAt: now() }];
  project.memory = {
    text: '## 人物现状\n林默：谨慎。',
    updatedAt: now(),
    characters: [{ name: '林默', status: '谨慎', goals: '调查旧书', updatedAt: now() }],
    foreshadowing: [{ title: '无字书', planted: '第1章', plannedPayoff: '第3章', status: 'unresolved' }, { title: '旧伏笔', planted: '第1章', status: 'archived' }],
    voiceCards: [{ character: '林默', voice: '短句' }],
    history: [{ id: 'mem-h1', label: '采纳记忆更新前', text: '旧记忆', characters: [], foreshadowing: [{ title: '无字书', status: 'unresolved' }], voiceCards: [], createdAt: now() }],
    pending: { text: '## 人物现状\n林默：左臂受伤。', summary: '更新伤势', chapterNumber: 1, createdAt: now(), characters: [{ name: '林默', status: '左臂受伤' }] },
  };
  project.styleRefs = ['ref-a', 'ref-b', 'ref-a'];
  project.styleStrength = 'strong';
  project.context = { pinnedChapters: [1, 1], excludedChapters: [2] };
  project.chat = [{ role: 'user', content: '接下来怎么写？' }, { role: 'assistant', content: '可以先检查借书卡。' }];
  project.chatSettings = { scope: 'book', includeOutline: false, includeDraft: true };
  project.notes = [{ id: 'note-1', title: '灵感', content: '记住这个反转', createdAt: now(), updatedAt: now() }];
  project.chapters = [chapter(1, {
    title: '开端',
    outline: '细纲',
    draft: '草稿正文',
    status: 'draft',
    review: { summary: '发现一处问题', issues: [{ severity: 'high', type: '设定矛盾', quote: '左臂', problem: '左右不一致', suggestion: '统一' }], createdAt: now() },
    toneReview: { summary: 'AI 腔检测', issues: [], createdAt: now() },
    styleRefs: ['ref-a'],
    styleStrength: 'light',
    history: [{ label: '重新生成前', content: '旧草稿', createdAt: now() }],
  })];
  project.script = {
    settings: { episodeCount: 2, durationSeconds: 75, style: 'storyboard', extra: '节奏快' },
    selectedChapters: [1, 'C1'],
    selectionInitialized: true,
    customChapters: [{
      id: 'custom-1',
      key: 'C1',
      title: '番外：借书卡',
      content: '自定义章节正文：林默在旧书里发现第二张借书卡。',
      sourceFile: 'custom.txt',
    }],
    customSeq: 1,
    episodes: [{
      number: 1,
      title: '第一集',
      summary: '梗概',
      sourceChapters: [1, 'C1'],
      hook: '钩子',
      content: '第1集 剧本正文：林默走进书店。',
      shots: [{ shot: 1, scene: '书店', visual: '竖屏中景', dialogue: '台词', duration: 3, negative: '变形' }],
      updatedAt: now(),
    }],
    updatedAt: now(),
    outlineUpdatedAt: now(),
  };
  const saved = await store.saveProject(root, project, { mirror: true });
  const loaded = await store.loadProject(root, saved.id);
  assert.equal(loaded.memory.pending.summary, '更新伤势');
  assert.equal(loaded.memory.text.includes('谨慎'), true);
  assert.equal(loaded.memory.characters[0].name, '林默');
  assert.equal(loaded.memory.foreshadowing[0].title, '无字书');
  assert.equal(loaded.memory.voiceCards[0].character, '林默');
  assert.equal(loaded.memory.foreshadowing[1].status, 'archived');
  assert.ok(loaded.memory.characters[0].updatedAt);
  assert.equal(loaded.memory.history[0].label, '采纳记忆更新前');
  assert.equal(loaded.memory.pending.characters[0].status, '左臂受伤');
  assert.deepEqual(loaded.styleRefs, ['ref-a', 'ref-b']);
  assert.equal(loaded.styleStrength, 'strong');
  assert.deepEqual(loaded.context.pinnedChapters, [1]);
  assert.deepEqual(loaded.context.excludedChapters, [2]);
  assert.equal(loaded.chat.length, 2);
  assert.equal(loaded.chat[1].role, 'assistant');
  assert.equal(loaded.chatSettings.scope, 'book');
  assert.equal(loaded.chatSettings.includeOutline, false);
  assert.equal(loaded.chatSettings.includeDraft, true);
  assert.equal(loaded.notes.length, 1);
  assert.equal(loaded.notes[0].content, '记住这个反转');
  assert.equal(loaded.chapters[0].review.issues[0].severity, 'high');
  assert.equal(loaded.chapters[0].toneReview.summary, 'AI 腔检测');
  assert.deepEqual(loaded.chapters[0].styleRefs, ['ref-a']);
  assert.equal(loaded.chapters[0].styleStrength, 'light');
  assert.equal(loaded.script.episodes[0].shots[0].visual, '竖屏中景');
  assert.equal(loaded.chapters[0].history[0].content, '旧草稿');
  assert.equal(loaded.outline.history[0].text, '旧大纲');
  assert.equal(loaded.script.settings.style, 'storyboard');
  assert.equal(loaded.script.selectionInitialized, true);
  assert.deepEqual(loaded.script.selectedChapters, [1, 'C1']);
  assert.equal(loaded.script.customChapters.length, 1);
  assert.equal(loaded.script.customChapters[0].key, 'C1');
  assert.equal(loaded.script.customSeq, 1);
  assert.deepEqual(loaded.script.episodes[0].sourceChapters, [1, 'C1']);
  assert.equal(loaded.script.episodes[0].content.includes('剧本正文'), true);

  const scriptFile = fsSync.readFileSync(path.join(root, saved.id, '剧本.md'), 'utf8');
  assert.match(scriptFile, /短剧剧本/);
  assert.match(scriptFile, /第1集 第一集/);
  assert.match(scriptFile, /剧本正文/);
  const scriptMd = exporter.buildScriptMarkdown(project);
  assert.match(scriptMd, /第1集 第一集/);
  const scriptTxt = exporter.buildScriptTxt(project);
  assert.match(scriptTxt, /剧本正文/);
  const scriptDocx = await exporter.buildScriptDocxBuffer(project);
  assert.equal(scriptDocx.subarray(0, 2).toString(), 'PK');
});

test('自动备份：镜像保存生成备份，可列表并恢复；恢复前会再备份当前状态', async (t) => {
  const root = await tempRoot(t);
  const project = await store.createProject(root, { title: '备份测试' });
  project.outline.text = '## 总纲\n第一版';
  await store.saveProject(root, project, { mirror: true });
  project.outline.text = '## 总纲\n第二版';
  await store.saveProject(root, project, { mirror: true });
  const backups = await store.listBackups(root, project.id);
  assert.ok(backups.length >= 2);
  assert.ok(backups[0].file.endsWith('.json.gz'), '新备份应使用 gzip 压缩');
  const older = backups[backups.length - 1];
  const current = await store.loadProject(root, project.id);
  assert.match(current.outline.text, /第二版/);
  const restored = await store.restoreBackup(root, project.id, older.file);
  assert.match(restored.outline.text, /第一版/);
  const loaded = await store.loadProject(root, project.id);
  assert.match(loaded.outline.text, /第一版/);
  const after = await store.listBackups(root, project.id);
  assert.ok(after.length >= backups.length + 1, '恢复前应额外备份第二版');
  await assert.rejects(() => store.restoreBackup(root, project.id, '..\\evil.json'), /备份文件名不合法/);
  await assert.rejects(() => store.restoreBackup(root, project.id, 'backup-none.json'), /无法读取/);
});

test('project.json 损坏时自动从最近的有效备份恢复', async (t) => {
  const root = await tempRoot(t);
  const project = await store.createProject(root, { title: '自动恢复测试' });
  project.outline.text = '## 总纲\n可恢复大纲内容';
  await store.saveProject(root, project, { mirror: true });
  const dir = store.projectDir(root, project.id);
  const projectFile = path.join(dir, store.PROJECT_FILE);
  await fs.writeFile(projectFile, '{ 损坏的 JSON', 'utf8');
  const recovered = await store.loadProject(root, project.id);
  assert.match(recovered.outline.text, /可恢复大纲内容/);
  const again = JSON.parse(await fs.readFile(projectFile, 'utf8'));
  assert.match(again.outline.text, /可恢复大纲内容/);
  const files = fsSync.readdirSync(dir);
  assert.ok(files.some((name) => name.startsWith(`${store.PROJECT_FILE}.corrupt-`)), '应保留损坏文件副本');
});

test('破坏的 project.json 且没有任何有效备份时给出明确错误', async (t) => {
  const root = await tempRoot(t);
  const project = await store.createProject(root, { title: '无法恢复测试' });
  const dir = store.projectDir(root, project.id);
  await fs.writeFile(path.join(dir, store.PROJECT_FILE), '{bad json', 'utf8');
  await assert.rejects(() => store.loadProject(root, project.id), /没有可用备份/);
});

test('导出：只包含已批准章节，支持 TXT / Markdown / DOCX', async (t) => {
  const root = await tempRoot(t);
  const project = await store.createProject(root, { title: '导出测试' });
  project.outline.text = '## 大纲';
  project.outline.confirmed = true;
  project.chapters = [
    chapter(1, { title: '开端', status: 'approved', content: '第一章正文。', approvedAt: now() }),
    chapter(2, { title: '发展', status: 'draft', draft: '第二章草稿，不应出现在成书里。' }),
  ];

  const stats = exporter.bookStats(project);
  assert.equal(stats.approvedCount, 1);
  assert.equal(stats.totalWords, 6);

  const txt = exporter.buildTxt(project);
  assert.match(txt, /导出测试/);
  assert.match(txt, /第1章 开端/);
  assert.match(txt, /第一章正文/);
  assert.ok(!txt.includes('第二章草稿'));
  assert.ok(!txt.includes('第2章'));

  const md = exporter.buildMarkdown(project);
  assert.match(md, /^# 导出测试/);
  assert.match(md, /^## 第1章 开端/m);
  assert.ok(!md.includes('第二章草稿'));

  const docx = await exporter.buildDocxBuffer(project);
  assert.ok(Buffer.isBuffer(docx));
  assert.ok(docx.length > 1000);
  assert.equal(docx.subarray(0, 2).toString(), 'PK');
});
