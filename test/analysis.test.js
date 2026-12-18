'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const analysis = require('../src/lib/analysis');
const providers = require('../src/lib/providers');

test('写作语气样本：只取前 10 章，并裁剪过长章节', () => {
  const chapters = [];
  for (let i = 1; i <= 12; i++) {
    chapters.push({ number: i, title: `第${i}章 标题${i}`, content: `MARK_${String(i).padStart(2, '0')} ` + '甲'.repeat(3000) + '尾' });
  }
  const result = analysis.sampleStyleChapters(chapters);
  assert.equal(result.sampledChapterCount, 10);
  assert.equal(result.chapters.length, 10);
  assert.equal(result.chapters[0].excerpted, true);
  assert.ok(result.sampleChars <= 10 * 2400);
  assert.match(result.sample, /MARK_01/);
  assert.match(result.sample, /MARK_10/);
  assert.ok(!result.sample.includes('MARK_11'));
  assert.ok(result.chapters.every((c) => c.sampledChars < c.sourceChars));
});

test('写作语气提示词：只学语言风格，不分析大纲与线索', () => {
  const messages = analysis.buildStyleAnalysisMessages({
    title: '午夜书店',
    author: '测试作者',
    sample: 'STYLE_SAMPLE_MARKER 他推开门，只说了两个字：“来了。”',
    chapterCount: 10,
  });
  assert.equal(messages.length, 2);
  assert.match(messages[0].content, /学习.*写作语气/);
  assert.match(messages[0].content, /不要分析故事大纲/);
  assert.match(messages[1].content, /只学习写作语气/);
  assert.match(messages[1].content, /STYLE_SAMPLE_MARKER/);
  assert.match(messages[1].content, /前 10 章/);
  assert.match(messages[1].content, /stylePrompt/);
  assert.match(messages[1].content, /不要复述剧情/);
  assert.match(messages[1].content, /真人/);
});

test('写作语气解析与兜底：JSON 字段规范化，纯文本也能保留', () => {
  const profile = analysis.parseStyleProfile('```json\n' + JSON.stringify({
    name: '冷峻短句',
    summary: '短句、克制，情绪藏在动作里。',
    dimensions: [{ label: '语气基调', observation: '冷静', rule: '少用形容词' }, { label: '对话', observation: '短', rule: '留潜台词' }],
    dos: ['用动作代替心理描写'],
    donts: ['避免总结式旁白'],
    stylePrompt: '请用短句和具体动作写作，让文字更像真人。',
  }) + '\n```');
  assert.equal(profile.name, '冷峻短句');
  assert.equal(profile.dimensions.length, 2);
  assert.deepEqual(profile.dos, ['用动作代替心理描写']);
  assert.match(profile.stylePrompt, /更像真人/);
  assert.equal(analysis.normalizeStyleProfile(null), null);
  const fallback = analysis.parseStyleProfile('保持克制，避免古早网文腔，对话要口语化。');
  assert.match(fallback.stylePrompt, /保持克制/);
  assert.match(fallback.name, /AI 原文/);
});

test('AI 平台预设：支持豆包等 OpenAI 兼容平台，并保留 DeepSeek 默认', () => {
  assert.ok(providers.PROVIDER_PRESETS.length >= 6);
  assert.equal(providers.DEFAULT_PROVIDER_ID, 'deepseek');
  const ids = providers.PROVIDER_PRESETS.map((p) => p.id);
  for (const id of ['deepseek', 'doubao', 'moonshot', 'qwen', 'custom']) assert.ok(ids.includes(id));
  const doubao = providers.getProviderPreset('doubao');
  assert.match(doubao.baseUrl, /ark\.cn-beijing\.volces\.com\/api\/v3/);
  assert.match(doubao.name, /豆包/);
  assert.equal(providers.providerLabel('nope'), 'nope');
});


test('写作语气学习：支持自定义样本和学习重点', () => {
  const messages = analysis.buildStyleAnalysisMessages({
    title: '午夜书店',
    author: '测试',
    sample: 'CUSTOM_SAMPLE_MARKER “还没到营业时间。”',
    focus: ['dialogue', 'rhythm'],
    custom: true,
  });
  assert.match(messages[1].content, /自定义样本/);
  assert.match(messages[1].content, /对白与人物语言/);
  assert.match(messages[1].content, /句式与节奏/);
  assert.match(messages[1].content, /CUSTOM_SAMPLE_MARKER/);
});
