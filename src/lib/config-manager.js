'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { PROVIDER_PRESETS, DEFAULT_PROVIDER_ID, getProviderPreset, providerLabel } = require('./providers');

const DEFAULT_CONTEXT_WINDOW = 32768;
const EMPTY_PROVIDER = { baseUrl: '', model: '', apiKeyCipher: '', contextWindow: DEFAULT_CONTEXT_WINDOW, priceIn: 0, priceOut: 0 };

function createConfigManager({ userDataDir, safeStorage, appVersion = () => '', defaultWorkspaceRoot, env = process.env }) {
function normalizeProviderExtras(entry, preset = {}) {
  const source = entry && typeof entry === 'object' ? entry : {};
  const contextRaw = Number(source.contextWindow);
  const contextWindow = Number.isFinite(contextRaw) && contextRaw >= 0 ? Math.round(contextRaw) : DEFAULT_CONTEXT_WINDOW;
  const priceIn = Number(source.priceIn);
  const priceOut = Number(source.priceOut);
  return {
    contextWindow,
    priceIn: Number.isFinite(priceIn) && priceIn >= 0 ? priceIn : 0,
    priceOut: Number.isFinite(priceOut) && priceOut >= 0 ? priceOut : 0,
  };
}

function resolveAiConfig(task) {
  const base = loadConfig();
  const providerId = base.providerId;
  const entry = base.providers[providerId] || EMPTY_PROVIDER;
  return {
    ...base,
    task: String(task || ''),
    providerId,
    providerName: base.providerName,
    baseUrl: String(entry.baseUrl || base.baseUrl || '').trim(),
    model: String(base.model || '').trim(),
    apiKey: base.apiKey,
    apiKeySource: base.apiKeySource,
    contextWindow: Number(entry.contextWindow) || DEFAULT_CONTEXT_WINDOW,
    priceIn: Number(entry.priceIn) || 0,
    priceOut: Number(entry.priceOut) || 0,
  };
}

function envApiKey(providerId) {
  const generic = env.FEIYU_AI_API_KEY ? String(env.FEIYU_AI_API_KEY).trim() : '';
  if (generic) return generic;
  if (providerId === 'deepseek' && env.DEEPSEEK_API_KEY) return String(env.DEEPSEEK_API_KEY).trim();
  return '';
}

/**
 * 统一配置格式：
 * { provider: 'deepseek', providers: { deepseek: {baseUrl, model, apiKeyCipher}, ... }, maxTokens, workspaceRoot, theme }
 * 同时兼容旧版单平台格式（baseUrl/model/apiKeyCipher 顶层字段）。
 */
function normalizeFileProviders(file) {
  const providers = {};
  const source = file.providers && typeof file.providers === 'object' ? file.providers : null;
  if (source) {
    for (const preset of PROVIDER_PRESETS) {
      const entry = source[preset.id];
      if (!entry || typeof entry !== 'object') continue;
      providers[preset.id] = {
        baseUrl: String(entry.baseUrl || preset.baseUrl || '').trim(),
        model: String(entry.model || preset.model || '').trim(),
        apiKeyCipher: String(entry.apiKeyCipher || ''),
        ...normalizeProviderExtras(entry, preset),
      };
    }
  } else if (file.apiKeyCipher || file.baseUrl || file.model) {
    const preset = getProviderPreset(DEFAULT_PROVIDER_ID);
    providers[DEFAULT_PROVIDER_ID] = {
      baseUrl: String(file.baseUrl || '').trim() || preset.baseUrl,
      model: String(file.model || '').trim() || preset.model,
      apiKeyCipher: String(file.apiKeyCipher || ''),
      ...normalizeProviderExtras(file, preset),
    };
  }
  for (const preset of PROVIDER_PRESETS) {
    if (!providers[preset.id]) {
      providers[preset.id] = { ...EMPTY_PROVIDER, baseUrl: preset.baseUrl, model: preset.model || '', ...normalizeProviderExtras({}, preset) };
    } else {
      if (!providers[preset.id].baseUrl && preset.baseUrl) providers[preset.id].baseUrl = preset.baseUrl;
      if (!providers[preset.id].model && preset.model) providers[preset.id].model = preset.model;
    }
  }
  let activeProvider = String(file.provider || file.activeProvider || '').trim();
  if (!providers[activeProvider]) activeProvider = DEFAULT_PROVIDER_ID;
  return { providers, activeProvider };
}

function providerKeyInfo(providerId, entry) {
  const stored = decryptApiKey(entry && entry.apiKeyCipher);
  const env = stored ? '' : envApiKey(providerId);
  return { key: stored || env, source: stored ? 'stored' : env ? 'env' : 'none' };
}

function loadConfig() {
  const file = readConfigFile();
  const { providers, activeProvider } = normalizeFileProviders(file);
  const entry = providers[activeProvider] || { ...EMPTY_PROVIDER };
  const keyInfo = providerKeyInfo(activeProvider, entry);
  let maxTokens = Number(file.maxTokens);
  if (!Number.isFinite(maxTokens) || maxTokens < 0) maxTokens = 0;
  const workspaceRoot = String(file.workspaceRoot || '').trim() || defaultWorkspaceRoot();
  return {
    providerId: activeProvider,
    providerName: providerLabel(activeProvider),
    baseUrl: String(entry.baseUrl || '').trim(),
    model: String(entry.model || '').trim(),
    maxTokens: Math.round(maxTokens),
    workspaceRoot,
    theme: file.theme === 'light' ? 'light' : 'dark',
    updateFeed: String(file.updateFeed || '').trim(),
    apiKey: keyInfo.key,
    apiKeySource: keyInfo.source,
    apiKeyCipher: entry.apiKeyCipher || '',
    providers,
    activeProvider,
  };
}

function publicConfig() {
  const cfg = loadConfig();
  const providerList = PROVIDER_PRESETS.map((preset) => {
    const entry = cfg.providers[preset.id] || { ...EMPTY_PROVIDER, baseUrl: preset.baseUrl, model: preset.model || '' };
    const keyInfo = providerKeyInfo(preset.id, entry);
    return {
      id: preset.id,
      name: preset.name,
      baseUrl: entry.baseUrl || preset.baseUrl || '',
      model: entry.model || preset.model || '',
      models: preset.models || [],
      hint: preset.hint || '',
      hasApiKey: Boolean(keyInfo.key),
      apiKeySource: keyInfo.source,
      contextWindow: Number(entry.contextWindow) || DEFAULT_CONTEXT_WINDOW,
      priceIn: Number(entry.priceIn) || 0,
      priceOut: Number(entry.priceOut) || 0,
    };
  });
  return {
    provider: cfg.providerId,
    providerName: cfg.providerName,
    providers: providerList,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    maxTokens: cfg.maxTokens,
    workspaceRoot: cfg.workspaceRoot,
    theme: cfg.theme,
    updateFeed: cfg.updateFeed,
    hasApiKey: Boolean(cfg.apiKey),
    apiKeySource: cfg.apiKeySource,
    hasModel: Boolean(cfg.model),
    contextWindow: Number(cfg.providers[cfg.providerId] && cfg.providers[cfg.providerId].contextWindow) || DEFAULT_CONTEXT_WINDOW,
    priceIn: Number(cfg.providers[cfg.providerId] && cfg.providers[cfg.providerId].priceIn) || 0,
    priceOut: Number(cfg.providers[cfg.providerId] && cfg.providers[cfg.providerId].priceOut) || 0,
    configPath: configFilePath(),
    appVersion: appVersion(),
    defaults: { maxTokens: 0, contextWindow: DEFAULT_CONTEXT_WINDOW },
  };
}

function configFilePath() {
  return path.join(userDataDir, 'config.json');
}

function readConfigFile() {
  try {
    const raw = JSON.parse(fs.readFileSync(configFilePath(), 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function writeConfigFile(data) {
  const file = configFilePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function encryptApiKey(key) {
  const text = String(key || '').trim();
  if (!text) return '';
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return `enc:${safeStorage.encryptString(text).toString('base64')}`;
    }
  } catch {
    // fall through to plain storage
  }
  return `plain:${Buffer.from(text, 'utf8').toString('base64')}`;
}

function decryptApiKey(stored) {
  const value = String(stored || '');
  if (!value) return '';
  try {
    if (value.startsWith('enc:')) {
      return safeStorage.decryptString(Buffer.from(value.slice(4), 'base64'));
    }
    if (value.startsWith('plain:')) {
      return Buffer.from(value.slice(6), 'base64').toString('utf8');
    }
    return value; // 手工写入的明文兼容
  } catch {
    return '';
  }
}

function saveConfigPatch(patch = {}) {
  const file = readConfigFile();
  const current = loadConfig();
  const { providers, activeProvider } = normalizeFileProviders(file);
  const targetId = String(patch.providerId || activeProvider || DEFAULT_PROVIDER_ID).trim();
  const preset = getProviderPreset(targetId);
  if (!preset || !providers[targetId]) throw new Error('不支持的 AI 平台。');
  const entry = { ...providers[targetId] };

  if (patch.baseUrl !== undefined) {
    const baseUrl = String(patch.baseUrl || '').trim() || preset.baseUrl || '';
    if (!baseUrl) throw new Error('Base URL 不能为空。');
    if (!/^https?:\/\//i.test(baseUrl)) throw new Error('Base URL 必须以 http:// 或 https:// 开头。');
    entry.baseUrl = baseUrl;
  }
  if (patch.model !== undefined) {
    entry.model = String(patch.model || '').trim();
  }
  if (patch.contextWindow !== undefined) {
    const value = Number(patch.contextWindow);
    if (!Number.isFinite(value) || value < 0 || value > 2000000) throw new Error('上下文窗口需要在 0–2000000 之间（0 表示不限制）。');
    entry.contextWindow = Math.round(value);
  }
  if (patch.priceIn !== undefined) {
    const value = Number(patch.priceIn);
    if (!Number.isFinite(value) || value < 0) throw new Error('输入价格不能为负数。');
    entry.priceIn = value;
  }
  if (patch.priceOut !== undefined) {
    const value = Number(patch.priceOut);
    if (!Number.isFinite(value) || value < 0) throw new Error('输出价格不能为负数。');
    entry.priceOut = value;
  }
  if (!entry.baseUrl) throw new Error('当前 AI 平台还没有设置 Base URL。');
  if (!entry.model) throw new Error('当前 AI 平台还没有设置模型名称。');
  if (patch.clearApiKey === true) {
    entry.apiKeyCipher = '';
  } else if (typeof patch.apiKey === 'string' && patch.apiKey.trim()) {
    entry.apiKeyCipher = encryptApiKey(patch.apiKey);
  }
  providers[targetId] = entry;

  const next = {
    provider: targetId,
    providers,
    maxTokens: current.maxTokens,
    workspaceRoot: current.workspaceRoot,
    theme: current.theme,
    updateFeed: current.updateFeed || '',
  };
  if (patch.maxTokens !== undefined) {
    const value = Number(patch.maxTokens);
    if (!Number.isFinite(value) || value < 0 || value > 200000) throw new Error('单次输出上限需要在 0–200000 之间。');
    next.maxTokens = Math.round(value);
  }
  if (patch.workspaceRoot !== undefined) {
    const root = String(patch.workspaceRoot || '').trim();
    if (!root) throw new Error('作品根目录不能为空。');
    next.workspaceRoot = path.resolve(root);
  }
  if (patch.theme !== undefined) {
    next.theme = patch.theme === 'light' ? 'light' : 'dark';
  }
  if (patch.updateFeed !== undefined) {
    const feed = String(patch.updateFeed || '').trim();
    if (feed && !/^https?:\/\//i.test(feed) && !/^file:\/\//i.test(feed) && !/^[A-Za-z]:[\\/]/.test(feed) && !/^[\\/]/.test(feed)) {
      throw new Error('更新源需要填写 http(s):// 地址、file:// 地址或本机绝对路径。');
    }
    next.updateFeed = feed;
  }

  writeConfigFile(next);
  return publicConfig();
}

  return {
    resolveAiConfig,
    normalizeFileProviders,
    providerKeyInfo,
    loadConfig,
    publicConfig,
    configFilePath,
    readConfigFile,
    saveConfigPatch,
  };
}

module.exports = createConfigManager;