'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const usage = require('../src/lib/usage');

test('用量记录：持久化、按日期/项目/平台/任务汇总、CSV 导出与清空', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'feiyu-usage-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'usage.json');
  usage.recordUsage(file, {
    at: '2026-01-02T02:00:00.000Z',
    task: 'writing',
    providerId: 'deepseek',
    providerName: 'DeepSeek',
    model: 'deepseek-chat',
    promptTokens: 1000,
    completionTokens: 500,
    totalTokens: 1500,
    cost: 0.5,
    estimated: false,
    projectId: 'p1',
    projectTitle: '午夜书店',
  });
  usage.recordUsage(file, {
    at: '2026-01-03T02:00:00.000Z',
    task: 'chat',
    providerId: 'doubao',
    providerName: '豆包',
    model: 'doubao-pro',
    promptTokens: 200,
    completionTokens: 100,
    totalTokens: 300,
    cost: 0.1,
    estimated: true,
    projectId: 'p1',
    projectTitle: '午夜书店',
  });

  const raw = JSON.parse(await fsp.readFile(file, 'utf8'));
  assert.equal(raw.records.length, 2);

  const summary = usage.summarize(file);
  assert.equal(summary.calls, 2);
  assert.equal(summary.promptTokens, 1200);
  assert.equal(summary.completionTokens, 600);
  assert.equal(summary.totalTokens, 1800);
  assert.equal(summary.byTask.writing.calls, 1);
  assert.equal(summary.byTask.chat.totalTokens, 300);
  assert.equal(summary.byProject[0].projectTitle, '午夜书店');
  assert.equal(summary.byProvider.length, 2);
  assert.equal(summary.byDay.length, 2);
  assert.equal(summary.recent.length, 2);

  const csv = usage.buildCsv(file);
  assert.match(csv, /AI 共创对话/);
  assert.match(csv, /DeepSeek/);
  assert.match(csv, /午夜书店/);
  assert.match(csv, /是/);
  assert.match(csv, /0\.500000/);

  const csvPath = path.join(dir, 'out.csv');
  usage.writeCsv(file, csvPath);
  const text = await fsp.readFile(csvPath, 'utf8');
  assert.ok(text.startsWith('\uFEFF'));

  usage.clearUsage(file);
  assert.equal(usage.summarize(file).calls, 0);
  assert.equal(usage.loadStore(file).records.length, 0);
});
