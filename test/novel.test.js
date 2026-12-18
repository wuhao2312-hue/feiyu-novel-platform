'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const novel = require('../src/lib/novel');

function makeProject(overrides = {}) {
  return {
    title: '午夜书店',
    idea: {
      genre: '都市奇幻',
      logline: '被裁员的程序员继承了一座只在午夜营业的旧书店。',
      protagonist: '林默，27 岁，谨慎、嘴硬心软。',
      world: '现代都市，书店里的书对应真实人生。',
      style: '克制、细腻、重人物动机。',
      extra: '第一章就要出现核心悬念。',
    },
    outline: {
      text: '## 总纲\n主线：林默在午夜书店中发现自己的过去也被写成了一本书。\n## 核心人物\n林默、店主、神秘读者。\n## 世界观与设定\n午夜营业，书能改写命运。\n## 分卷大纲\n第一卷：接手书店。第二卷：寻找自己的那本书。',
      confirmed: true,
    },
    recap: '林默刚接手书店，发现第 1 号书架上的书会自己翻页。',
    chapters: [],
    ...overrides,
  };
}

function approvedChapter(number, title, content) {
  return {
    id: `c${number}`,
    number,
    title,
    outline: '',
    draft: '',
    content,
    summary: '',
    status: 'approved',
  };
}

test('大纲提示词包含创作设定与四个必需章节，不强制字数', () => {
  const project = makeProject();
  const messages = novel.buildOutlineMessages(project);
  assert.equal(messages.length, 2);
  assert.equal(messages[0].role, 'system');
  assert.equal(messages[1].role, 'user');
  const text = messages[1].content;
  assert.match(text, /午夜书店/);
  assert.match(text, /被裁员的程序员/);
  assert.match(text, /## 总纲/);
  assert.match(text, /## 核心人物/);
  assert.match(text, /## 世界观与设定/);
  assert.match(text, /## 分卷大纲/);
  assert.match(text, /不要设定章节字数上限/);
  assert.ok(!/每章\s*\d+\s*字/.test(text), '不应给大纲指定固定章节字数');
});

test('修改大纲提示词包含现有大纲与修改意见', () => {
  const project = makeProject();
  const messages = novel.buildOutlineReviseMessages(project, '让反派更早登场');
  const text = messages[1].content;
  assert.match(text, /主线：林默在午夜书店/);
  assert.match(text, /让反派更早登场/);
  assert.match(text, /输出完整的修订版大纲/);
});

test('细纲提示词要求 JSON，包含大纲、前情、章节号和方向', () => {
  const project = makeProject({
    chapters: [approvedChapter(1, '第一夜', '第一章正文内容')],
  });
  const messages = novel.buildChapterOutlineMessages(project, 2, { direction: '加入一次反转' });
  const text = messages[1].content;
  assert.match(text, /第2章/);
  assert.match(text, /## 总纲/);
  assert.match(text, /林默刚接手书店/);
  assert.match(text, /加入一次反转/);
  assert.match(text, /"title"/);
  assert.match(text, /"outline"/);
  assert.match(text, /最近已批准章节/);
  assert.match(text, /第一夜/);
});

test('正文提示词带上一章结尾、前情、细纲与要求，使用全文最后 2500 字', () => {
  const longChapter = `${'甲'.repeat(5000)}——真正的结尾`;
  const project = makeProject({
    chapters: [
      approvedChapter(1, '第一夜', longChapter),
      {
        id: 'c2',
        number: 2,
        title: '旧书',
        outline: '林默翻开第 1 号书架上的旧书。',
        draft: '',
        content: '',
        status: 'planned',
      },
    ],
  });
  const messages = novel.buildDraftMessages(project, 2);
  const text = messages[1].content;
  assert.match(text, /请写出第2章《旧书》的完整正文/);
  assert.match(text, /林默刚接手书店/);
  assert.match(text, /林默翻开第 1 号书架上的旧书/);
  assert.match(text, /真正的结尾/);
  assert.ok(!text.includes('甲'.repeat(2500)), '不应带入上一章的开头大段全文');
  assert.match(text, /只输出第2章正文/);
  assert.match(text, /篇幅不限，不设字数上限/);
});

test('重写正文时附上旧稿与修改意见；首次生成时把补充要求作为额外要求', () => {
  const project = makeProject({
    chapters: [
      {
        id: 'c1',
        number: 1,
        title: '第一夜',
        outline: '林默走进书店。',
        draft: '旧草稿内容',
        content: '',
        status: 'draft',
      },
    ],
  });
  const rewrite = novel.buildDraftMessages(project, 1, { feedback: '节奏更快' });
  assert.match(rewrite[1].content, /上一版草稿/);
  assert.match(rewrite[1].content, /旧草稿内容/);
  assert.match(rewrite[1].content, /修改意见（请优先落实）】\n节奏更快/);

  const fresh = novel.buildDraftMessages(project, 1, { extra: '多写环境描写' });
  assert.match(fresh[1].content, /补充要求】\n多写环境描写/);
  assert.ok(!fresh[1].content.includes('上一版草稿'));
});

test('续写提示词只要求输出续写部分，并保留已有正文', () => {
  const project = makeProject({
    chapters: [
      {
        id: 'c1',
        number: 1,
        title: '第一夜',
        outline: '林默走进书店。',
        draft: '已经写好的前半段。',
        content: '',
        status: 'draft',
      },
    ],
  });
  const messages = novel.buildContinueMessages(project, 1, { draft: '已经写好的前半段。' });
  const text = messages[1].content;
  assert.match(text, /已经写好的前半段/);
  assert.match(text, /只输出续写部分/);
  assert.match(text, /不要重复已有内容/);
  assert.match(text, /篇幅不限/);
});

test('摘要提示词包含上一版前情与本章正文', () => {
  const project = makeProject({ recap: '旧前情' });
  const chapter = approvedChapter(3, '转折', '这是第 3 章的正文。');
  const messages = novel.buildRecapMessages(project, chapter);
  const text = messages[1].content;
  assert.match(text, /旧前情/);
  assert.match(text, /这是第 3 章的正文/);
  assert.match(text, /"summary"/);
  assert.match(text, /"recap"/);
});

test('解析章节细纲 JSON 并清理标题前缀', () => {
  const parsed = novel.parseChapterOutline('```json\n{"title":"第3章 雨夜来客","outline":"1. 林默关店\\n2. 陌生人敲门"}\n```', 3);
  assert.equal(parsed.title, '雨夜来客');
  assert.equal(parsed.outline, '1. 林默关店\n2. 陌生人敲门');

  const parsed2 = novel.parseChapterOutline('{"title":"旧书店的访客","outline":"细纲"}', 2);
  assert.equal(parsed2.title, '旧书店的访客');

  const parsed3 = novel.parseChapterOutline('标题：第5章 真相\n细纲：本章揭开真相。', 5);
  assert.equal(parsed3.title, '真相');
  assert.match(parsed3.outline, /本章揭开真相/);
});

test('解析前情提要 JSON，失败时回退为纯文本', () => {
  const good = novel.parseRecapOutput('{"summary":"本章摘要","recap":"截至本章的前情"}');
  assert.deepEqual(good, { summary: '本章摘要', recap: '截至本章的前情' });
  const plain = novel.parseRecapOutput('纯文本前情提要');
  assert.equal(plain.summary, '纯文本前情提要');
  assert.equal(plain.recap, '');
});

test('写作语气可注入大纲、细纲、正文与续写提示词，并声明不照抄原作', () => {
  const style = novel.buildStyleInstruction([
    { styleName: '午夜书店 · 克制口吻', stylePrompt: '短句为主，情绪用动作侧写，人物对话有停顿和潜台词，不写解释性旁白。' },
  ]);
  assert.match(style, /写作语气要求/);
  assert.match(style, /克制口吻/);
  assert.match(style, /短句为主/);
  assert.match(style, /不要照抄原句/);
  assert.equal(novel.buildStyleInstruction([]), '');
  assert.equal(novel.buildStyleInstruction([{ styleName: '空', stylePrompt: '' }]), '');
  const limited = novel.buildStyleInstruction([
    { styleName: 'a', stylePrompt: 'x'.repeat(200) },
    { styleName: 'b', stylePrompt: 'y'.repeat(200) },
    { styleName: 'c', stylePrompt: 'z'.repeat(200) },
  ], { maxChars: 250, maxProfiles: 2 });
  assert.ok(!limited.includes('《c》'));

  const project = makeProject({
    memory: { text: '## 人物现状\n林默：谨慎，左手受伤。', pending: null },
    chapters: [
      {
        id: 'c1',
        number: 1,
        title: '第一夜',
        outline: '林默走进书店。',
        draft: '已经写好的前半段。',
        content: '',
        status: 'draft',
      },
    ],
  });
  for (const messages of [
    novel.buildOutlineMessages(project, { style }),
    novel.buildOutlineReviseMessages(project, '节奏更快', { style }),
    novel.buildChapterOutlineMessages(project, 1, { style }),
    novel.buildDraftMessages(project, 1, { style }),
    novel.buildContinueMessages(project, 1, { draft: '已经写好的前半段。', style }),
  ]) {
    assert.match(messages[1].content, /克制口吻/);
    assert.match(messages[1].content, /短句为主/);
  }
  const draft = novel.buildDraftMessages(project, 1);
  assert.match(draft[1].content, /人物现状/);
  assert.match(draft[1].content, /左手受伤/);
  assert.ok(!draft[1].content.includes('写作语气要求'));
  const chapterOutline = novel.buildChapterOutlineMessages(project, 1);
  assert.match(chapterOutline[1].content, /作品记忆库/);
});

test('批准后记忆库更新建议与审稿结果解析', () => {
  const project = makeProject({
    recap: '林默受伤。',
    memory: { text: '## 人物现状\n林默：左臂受伤。', pending: null },
    chapters: [approvedChapter(1, '第一夜', '林默走进书店，发现无字书自己翻开了。')],
  });
  const memoryMessages = novel.buildMemoryUpdateMessages(project, project.chapters[0]);
  assert.match(memoryMessages[1].content, /更新作品记忆库/);
  assert.match(memoryMessages[1].content, /左臂受伤/);
  assert.match(memoryMessages[1].content, /无字书自己翻开/);
  const memory = novel.parseMemoryUpdate('```json\n{"memory":"## 人物现状\\n林默：手臂受伤。","changeSummary":"更新伤势"}\n```');
  assert.match(memory.text, /手臂受伤/);
  assert.equal(memory.summary, '更新伤势');
  const fallbackMemory = novel.parseMemoryUpdate('纯文本记忆更新');
  assert.match(fallbackMemory.text, /纯文本记忆更新/);

  const reviewMessages = novel.buildReviewMessages(project, 1, { draft: '林默把受伤的左手藏进袖子。' });
  assert.match(reviewMessages[1].content, /审稿/);
  assert.match(reviewMessages[1].content, /左手藏进袖子/);
  const review = novel.parseReview(JSON.stringify({
    summary: '发现一处矛盾',
    issues: [{ severity: 'HIGH', type: '设定矛盾', quote: '左手', problem: '左右手不一致', suggestion: '统一为左臂' }],
  }));
  assert.equal(review.summary, '发现一处矛盾');
  assert.equal(review.issues[0].severity, 'high');
  assert.equal(review.issues[0].suggestion, '统一为左臂');
  const plainReview = novel.parseReview('审稿意见纯文本');
  assert.match(plainReview.summary, /审稿意见纯文本/);
});

test('工具函数：字数、安全文件名、章节标题、兜底摘要', () => {
  assert.equal(novel.countWords(' 你好，世界！\n abc '), 9);
  assert.equal(novel.safeFileName('  深夜/书店：第一章?  '), '深夜书店：第一章');
  assert.equal(novel.safeFileName('CON', '未命名作品'), 'CON');
  assert.equal(novel.chapterTitleLabel({ number: 2, title: '旧书' }), '第2章 旧书');
  assert.equal(novel.chapterTitleLabel({ number: 2, title: '' }), '第2章');
  assert.equal(novel.cleanChapterTitle('第 12 章 · 标题', 12), '标题');
  const project = makeProject({ recap: '旧前情' });
  const fb = novel.fallbackRecap(project, { number: 2, title: '旧书', outline: '本章细纲' });
  assert.match(fb.recap, /旧前情/);
  assert.match(fb.recap, /第2章 旧书/);
  assert.equal(novel.endingOf('abcdef', 3), 'def');
});

test('结构化记忆：人物/伏笔/口吻卡进入写作上下文，并生成到回收节点的提醒', () => {
  const project = makeProject({
    chapters: [approvedChapter(1, '午夜开张', '林默发现借书卡。'), approvedChapter(2, '午夜来客', '陌生来客送来旧书。'), { id: 'c3', number: 3, title: '追查', outline: '林默调查借书卡和无字书。', draft: '', content: '', status: 'planned' }],
    memory: {
      text: 'MOCK_MEMORY_MARKER 当前记忆',
      characters: [{ name: '林默', status: '暂时安全', goals: '调查借书卡', relationships: '与来客初次见面' }],
      foreshadowing: [{ title: '无字书', planted: '第1章', plannedPayoff: '第3章', status: 'unresolved', notes: '仍未回收' }],
      voiceCards: [{ character: '林默', voice: '短句克制', habits: '先停顿再回答', example: '“还没到营业时间。”' }],
    },
  });
  const memory = novel.memoryForWriting(project, 3);
  assert.match(memory, /MOCK_MEMORY_MARKER/);
  assert.match(memory, /林默/);
  assert.match(memory, /暂时安全/);
  assert.match(memory, /人物口吻卡/);
  assert.match(memory, /还没到营业时间/);
  assert.match(memory, /无字书/);
  assert.match(memory, /已到回收节点/);
  assert.match(memory, /本章提醒/);
  const messages = novel.buildDraftMessages(project, 3, {});
  const prompt = messages[messages.length - 1].content;
  assert.match(prompt, /人物口吻卡/);
  assert.match(prompt, /无字书/);
});

test('相关前文检索：按关键词选取旧章节，支持置顶和排除章节', () => {
  const project = makeProject({
    chapters: [
      approvedChapter(1, '午夜开张', '林默在柜台下发现一张借书卡，上面写着他的名字。'),
      approvedChapter(2, '午夜来客', '陌生来客在雨夜送来一本无字书，林默没有开门。'),
      { id: 'c3', number: 3, title: '追查', outline: '林默调查借书卡和无名旧书的来源。', draft: '', content: '', status: 'planned' },
    ],
    context: { pinnedChapters: [2], excludedChapters: [1] },
  });
  const result = novel.retrieveRelevantPassages(project, 3, { maxChars: 5000 });
  assert.ok(result.passages.length >= 1);
  assert.match(result.text, /相关前文检索/);
  assert.ok(result.passages.every((p) => p.chapterNumber !== 1), '排除章节不应进入检索');
  assert.ok(result.passages.some((p) => p.chapterNumber === 2 && p.pinned), '置顶章节应进入检索');
});

test('新任务提示词与解析：多方案、AI 共创、局部修改、全书体检、人物口吻', () => {
  const project = makeProject({
    chapters: [approvedChapter(1, '午夜开张', '林默：“还没到营业时间。”\n陌生来客：“这本书，只借给你。”')],
    chat: [{ role: 'user', content: '之前的问题' }],
  });
  const optionsMessages = novel.buildChapterOptionsMessages(project, 2, {});
  assert.match(optionsMessages[1].content, /3 个不同的走向方案/);
  const parsedOptions = novel.parseChapterOptions(JSON.stringify({ options: [{ title: '甲', outline: '走向一' }, { title: '乙', outline: '走向二' }, { title: '丙', outline: '走向三' }] }));
  assert.equal(parsedOptions.length, 3);

  const fixMessages = novel.buildReviewFixMessages(project, 1, { quote: '还没到营业时间', problem: '太生硬', suggestion: '更自然' }, { draft: '林默：“还没到营业时间。”' });
  assert.match(fixMessages[1].content, /局部修改/);
  assert.deepEqual(novel.parseReviewFix('```json\n{"original":"还没到营业时间","revised":"打烊了","note":"更口语"}\n```'), { original: '还没到营业时间', revised: '打烊了', note: '更口语' });

  const chat = novel.buildChatMessages(project, '接下来三章怎么走？', { history: project.chat });
  assert.match(chat[0].content, /资深小说策划搭档/);
  assert.equal(chat[chat.length - 1].role, 'user');
  assert.match(chat[chat.length - 1].content, /接下来三章/);
  assert.ok(chat.some((m) => m.content.includes('之前的问题')));

  assert.match(novel.buildToneReviewMessages(project, 1, { draft: '草稿' })[1].content, /AI 腔/);
  assert.match(novel.buildBookAuditMessages(project)[1].content, /全书连续性体检/);
  assert.match(novel.buildVoiceCardsMessages(project)[1].content, /提炼人物口吻卡/);
});

test('Token 预算工具与记忆更新解析：支持结构化人物/伏笔/口吻', () => {
  const long = '这是一段用于测试的中文文本。'.repeat(100);
  const trimmed = novel.trimToTokens(long, 80);
  assert.ok(novel.estimateTokens(trimmed) <= 100);
  assert.match(trimmed, /截断/);
  const parsed = novel.parseMemoryUpdate(JSON.stringify({
    memory: '## 记忆',
    changeSummary: '变化',
    characters: [{ name: '林默', status: '安全' }],
    foreshadowing: [{ title: '无字书', planted: '第1章', status: '未回收' }],
    voiceCards: [{ character: '林默', voice: '短句' }],
  }));
  assert.equal(parsed.characters[0].name, '林默');
  assert.equal(parsed.characters[0].status, '安全');
  assert.equal(parsed.foreshadowing[0].status, 'unresolved');
  assert.equal(parsed.voiceCards[0].character, '林默');
});

test('AI 共创可带入当前章节细纲与草稿；归档伏笔不再进入提醒与写作上下文', () => {
  const project = makeProject({
    chapters: [approvedChapter(1, '午夜开张', '林默发现借书卡。'), { id: 'c2', number: 2, title: '追查', outline: '本章细纲：调查借书卡。', draft: '当前草稿正文：林默翻看借书卡。', content: '', status: 'draft' }],
    memory: {
      text: 'MOCK_MEMORY_MARKER',
      characters: [],
      foreshadowing: [
        { title: '已归档伏笔', planted: '第1章', plannedPayoff: '第2章', status: '已归档', notes: '' },
        { title: '未回收伏笔', planted: '第1章', plannedPayoff: '第2章', status: '未回收', notes: '' },
      ],
      voiceCards: [],
    },
  });
  const chapter = project.chapters[1];
  const withChapter = novel.buildChatMessages(project, '接着怎么写？', { chapter, includeOutline: true, includeDraft: true });
  const system = withChapter[0].content;
  assert.match(system, /当前讨论章节/);
  assert.match(system, /本章细纲：调查借书卡/);
  assert.match(system, /当前草稿正文：林默翻看借书卡/);
  const bookScope = novel.buildChatMessages(project, '整体怎么走？', {});
  assert.ok(!/当前讨论章节/.test(bookScope[0].content));
  const memory = novel.memoryForWriting(project, 2);
  assert.match(memory, /未回收伏笔/);
  assert.ok(!memory.includes('已归档伏笔'), '归档伏笔不应进入写作上下文');
  assert.ok(!novel.buildChapterReminders(project, 2).includes('已归档伏笔'));
  const cards = novel.memoryCards(project);
  assert.equal(cards.foreshadowing.find((f) => f.title === '已归档伏笔').status, 'archived');
});
