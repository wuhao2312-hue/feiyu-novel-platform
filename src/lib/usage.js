'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MAX_RECORDS = 5000;

const TASK_NAMES = {
  planning: '大纲 / 细纲规划',
  writing: '正文写作 / 改稿',
  analysis: '审稿 / 记忆 / 摘要',
  script: '短剧剧本',
  style: '文风学习',
  chat: 'AI 共创对话',
};

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function text(value) {
  return value == null ? '' : String(value);
}

function localDateKey(at) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function normalizeRecord(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const promptTokens = Math.round(num(r.promptTokens));
  const completionTokens = Math.round(num(r.completionTokens));
  const totalTokens = Math.round(num(r.totalTokens)) || promptTokens + completionTokens;
  return {
    at: text(r.at) || new Date().toISOString(),
    task: text(r.task || 'writing'),
    providerId: text(r.providerId),
    providerName: text(r.providerName),
    model: text(r.model),
    promptTokens,
    completionTokens,
    totalTokens,
    cost: num(r.cost),
    estimated: Boolean(r.estimated),
    projectId: text(r.projectId),
    projectTitle: text(r.projectTitle),
  };
}

function emptyStore() {
  return { records: [] };
}

function loadStore(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const records = Array.isArray(raw && raw.records) ? raw.records.map(normalizeRecord) : [];
    return { records };
  } catch {
    return emptyStore();
  }
}

function saveStore(file, store) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store), 'utf8');
  fs.renameSync(tmp, file);
}

function recordUsage(file, entry) {
  const store = loadStore(file);
  store.records.push(normalizeRecord(entry));
  if (store.records.length > MAX_RECORDS) store.records = store.records.slice(-MAX_RECORDS);
  saveStore(file, store);
  return { ok: true, count: store.records.length };
}

function emptyBucket() {
  return { calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, cost: 0 };
}

function addToBucket(bucket, r) {
  bucket.calls += 1;
  bucket.promptTokens += r.promptTokens;
  bucket.completionTokens += r.completionTokens;
  bucket.totalTokens += r.totalTokens;
  bucket.cost += r.cost;
}

function summarize(file) {
  const store = loadStore(file);
  const total = emptyBucket();
  const byTask = {};
  const byProvider = {};
  const byProject = {};
  const byDay = {};
  for (const r of store.records) {
    addToBucket(total, r);
    if (!byTask[r.task]) byTask[r.task] = emptyBucket();
    addToBucket(byTask[r.task], r);
    const providerKey = r.providerId || r.providerName || 'unknown';
    if (!byProvider[providerKey]) byProvider[providerKey] = { ...emptyBucket(), providerId: providerKey, providerName: r.providerName || providerKey };
    addToBucket(byProvider[providerKey], r);
    const projectKey = r.projectId || `note:${r.projectTitle || '未关联作品'}`;
    if (!byProject[projectKey]) byProject[projectKey] = { ...emptyBucket(), projectId: r.projectId || '', projectTitle: r.projectTitle || '未关联作品' };
    addToBucket(byProject[projectKey], r);
    const day = localDateKey(r.at) || '未知日期';
    if (!byDay[day]) byDay[day] = emptyBucket();
    addToBucket(byDay[day], r);
  }
  return {
    calls: total.calls,
    promptTokens: total.promptTokens,
    completionTokens: total.completionTokens,
    totalTokens: total.totalTokens,
    cost: total.cost,
    byTask,
    byProvider: Object.values(byProvider).sort((a, b) => b.cost - a.cost || b.totalTokens - a.totalTokens),
    byProject: Object.values(byProject).sort((a, b) => b.cost - a.cost || b.totalTokens - a.totalTokens),
    byDay: Object.entries(byDay).map(([date, bucket]) => ({ date, ...bucket })).sort((a, b) => String(b.date).localeCompare(String(a.date))),
    recent: store.records.slice(-30).reverse(),
  };
}

function clearUsage(file) {
  saveStore(file, emptyStore());
  return { ok: true };
}

function csvCell(value) {
  const s = text(value).replace(/\r?\n/g, ' ');
  return `"${s.replace(/"/g, '""')}"`;
}

function buildCsv(file) {
  const store = loadStore(file);
  const header = ['时间', '任务', '平台', '模型', '项目', '输入Tokens', '输出Tokens', '总Tokens', '估算费用(元)', '是否估算'];
  const rows = store.records.slice().reverse().map((r) => [
    r.at,
    TASK_NAMES[r.task] || r.task,
    r.providerName || r.providerId,
    r.model,
    r.projectTitle || '',
    r.promptTokens,
    r.completionTokens,
    r.totalTokens,
    Number(r.cost || 0).toFixed(6),
    r.estimated ? '是' : '否',
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

function writeCsv(file, targetPath) {
  const csv = buildCsv(file);
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, `\uFEFF${csv}`, 'utf8');
  return { rows: Math.max(0, loadStore(file).records.length) };
}

module.exports = {
  MAX_RECORDS,
  TASK_NAMES,
  normalizeRecord,
  loadStore,
  recordUsage,
  summarize,
  clearUsage,
  buildCsv,
  writeCsv,
};
