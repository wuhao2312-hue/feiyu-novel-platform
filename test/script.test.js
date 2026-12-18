'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const scriptLib = require('../src/lib/script');

function chapter(number, title, content, extra = {}) {
  return {
    id: `c${number}`,
    number,
    title,
    outline: `第${number}章细纲`,
    draft: '',
    content,
    summary: `第${number}章摘要`,
    status: 'approved',
    ...extra,
  };
}

function makeProject() {
  const chapters = [
    chapter(1, '午夜开张', '林默推开书店的门，发现那本无字书自己翻开了。'),
    chapter(2, '午夜来客', '陌生人送来一本没有书名的旧书，借书卡上写着林默的名字。'),
    chapter(3, '旧书', '林默翻到最后一页，看见自己的名字。'),
    chapter(4, '尾声', '他决定继续调查。'),
  ];
  return {
    title: '午夜书店',
    outline: { text: '## 总纲\n林默在午夜书店调查无字书。' },
    recap: '林默刚接手书店。',
    memory: { text: '## 人物现状\n林默：谨慎。' },
    chapters,
    script: {
      episodes: [
        { number: 1, title: '开场', summary: '接收书店', sourceChapters: [1, 2], hook: '名字为什么会出现在借书卡上', content: '上一集结尾', updatedAt: '' },
        { number: 2, title: '无字书', summary: '翻开无字书', sourceChapters: [3], hook: '最后一页的名字', content: '', updatedAt: '' },
      ],
    },
  };
}

test('分集大纲提示词：包含所选章节、目标集数、时长与 JSON 要求', () => {
  const project = makeProject();
  const messages = scriptLib.buildEpisodeOutlineMessages(project, project.chapters.slice(0, 2), {
    episodeCount: 3,
    durationSeconds: 75,
    style: 'short',
    extra: '每集开头要快',
  });
  assert.equal(messages.length, 2);
  assert.match(messages[0].content, /竖屏短剧/);
  assert.match(messages[1].content, /分集大纲/);
  assert.match(messages[1].content, /目标集数/);
  assert.match(messages[1].content, /3 集/);
  assert.match(messages[1].content, /75 秒/);
  assert.match(messages[1].content, /每集开头要快/);
  assert.match(messages[1].content, /借书卡上写着林默的名字/);
  assert.match(messages[1].content, /"episodes"/);
  assert.throws(() => scriptLib.buildEpisodeOutlineMessages(project, [], {}), /至少选择一章/);
});

test('分集大纲解析：章节号受限、标题清理、失败时自动分组兜底', () => {
  const project = makeProject();
  const raw = JSON.stringify({
    episodes: [
      { number: 9, title: '第1集 开场', summary: '梗概一', sourceChapters: [2, 1, 99], hook: '钩子一' },
      { number: 2, title: '第2集', summary: '梗概二', sourceChapters: [3], hook: '钩子二' },
    ],
  });
  const parsed = scriptLib.parseEpisodeOutline(raw, project.chapters, { episodeCount: 2 });
  assert.equal(parsed.episodes.length, 2);
  assert.equal(parsed.episodes[0].number, 1);
  assert.equal(parsed.episodes[0].title, '开场');
  assert.deepEqual(parsed.episodes[0].sourceChapters, [1, 2]);
  assert.equal(parsed.episodes[1].title, '第2集');
  assert.equal(parsed.episodes[1].sourceChapters[0], 3);

  const fallback = scriptLib.parseEpisodeOutline('不是 JSON', project.chapters, { episodeCount: 2 });
  assert.equal(fallback.episodes.length, 2);
  assert.deepEqual(fallback.episodes[0].sourceChapters, [1, 2]);
  assert.deepEqual(fallback.episodes[1].sourceChapters, [3, 4]);
  assert.equal(fallback.episodes[0].needsReview, true);
});

test('逐集剧本提示词：携带本集梗概、原文、上一集结尾与分镜格式', () => {
  const project = makeProject();
  const messages = scriptLib.buildEpisodeScriptMessages(project, project.script.episodes, 1, {
    style: 'storyboard',
    durationSeconds: 60,
    extra: '保留克制语气',
  });
  assert.equal(messages.length, 2);
  assert.match(messages[0].content, /竖屏短剧编剧/);
  assert.match(messages[1].content, /第2集/);
  assert.match(messages[1].content, /无字书/);
  assert.match(messages[1].content, /上一集结尾/);
  assert.match(messages[1].content, /镜号 1/);
  assert.match(messages[1].content, /60 秒/);
  assert.match(messages[1].content, /保留克制语气/);
  assert.match(messages[1].content, /最后一页，看见自己的名字/);
  assert.throws(() => scriptLib.buildEpisodeScriptMessages(project, project.script.episodes, 99, {}), /找不到要生成的分集/);
});

test('自定义章节作为剧本素材：C 标识、提示词、分集解析与逐集原文', () => {
  const project = makeProject();
  project.script.customChapters = [{ id: 'custom-1', key: 'C1', title: '番外：借书卡', content: 'CUSTOM_CHAPTER_MARKER 林默在旧书里发现第二张借书卡。', sourceFile: 'custom.txt', sourceTitle: '自定义素材' }];
  const sources = scriptLib.scriptSources(project);
  const custom = sources.find((s) => s.kind === 'custom');
  assert.equal(custom.token, 'C1');
  assert.match(scriptLib.sourceDisplay(custom), /自定义章节 C1/);
  const approved1 = sources.find((s) => s.kind === 'approved' && s.token === 1);
  const outlineMessages = scriptLib.buildEpisodeOutlineMessages(project, [approved1, custom], { episodeCount: 1, durationSeconds: 60 });
  assert.match(outlineMessages[1].content, /章节标识：1、C1/);
  assert.match(outlineMessages[1].content, /CUSTOM_CHAPTER_MARKER/);
  assert.match(outlineMessages[1].content, /自定义章节 C1/);
  const parsed = scriptLib.parseEpisodeOutline(JSON.stringify({
    episodes: [{ title: '合流', summary: '梗概', sourceChapters: ['C1', 1, 'BAD'], hook: '钩子' }],
  }), [approved1, custom], { episodeCount: 1 });
  assert.deepEqual(parsed.episodes[0].sourceChapters, [1, 'C1']);
  project.script.episodes = [{ number: 1, title: '合流', summary: '梗概', sourceChapters: ['C1'], content: '', updatedAt: '' }];
  const scriptMessages = scriptLib.buildEpisodeScriptMessages(project, project.script.episodes, 0, { style: 'short', durationSeconds: 60 });
  assert.match(scriptMessages[1].content, /CUSTOM_CHAPTER_MARKER/);
  assert.match(scriptMessages[1].content, /自定义章节 C1/);
  assert.deepEqual(scriptLib.normalizeSourceTokens(['2', 1, 'C1', 'C1', '']), [2, 1, 'C1']);
});

test('剧本 Markdown / TXT 导出与标题编号', () => {
  const project = makeProject();
  project.script.episodes[0].content = '第1集 剧本正文：林默推开书店的门。';
  project.script.episodes[1].content = '第2集 剧本正文：无字书自己翻开了。';
  assert.equal(scriptLib.episodeHeading({ number: 3, title: '旧书' }), '第3集 旧书');
  const md = scriptLib.buildScriptMarkdown(project);
  assert.match(md, /^# 《午夜书店》短剧剧本/m);
  assert.match(md, /共 2 集/);
  assert.match(md, /^## 第1集 开场/m);
  assert.match(md, /第2集 剧本正文/);
  const txt = scriptLib.buildScriptText(project);
  assert.match(txt, /《午夜书店》短剧剧本/);
  assert.match(txt, /第2集 无字书/);
  assert.match(txt, /无字书自己翻开了/);
  const empty = scriptLib.buildScriptMarkdown({ title: '空作品', script: { episodes: [] } });
  assert.match(empty, /尚未生成剧本正文/);
});

test('短剧分镜：生成视频提示词的提示词与解析', () => {
  const project = makeProject();
  const episode = { number: 1, title: '开场', summary: '接收书店', content: '【本集时长】约 90 秒\n场景：内景 · 午夜书店 · 夜\n林默：“还没到营业时间。”' };
  const messages = scriptLib.buildEpisodeShotsMessages(project, episode);
  assert.match(messages[1].content, /生成分镜与 AI 视频提示词/);
  assert.match(messages[1].content, /即梦\/可灵/);
  const shots = scriptLib.parseEpisodeShots(JSON.stringify({
    shots: [
      { shot: 1, scene: '书店', visual: '竖屏中景', dialogue: '台词', duration: 3, negative: '变形' },
      { shot: 2, visual: '', scene: '', dialogue: '' },
    ],
  }));
  assert.equal(shots.length, 1);
  assert.equal(shots[0].shot, 1);
  assert.equal(shots[0].duration, 3);
  assert.equal(shots[0].negative, '变形');
});
