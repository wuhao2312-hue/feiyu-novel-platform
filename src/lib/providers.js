'use strict';

/**
 * AI 平台预设（均为 OpenAI 兼容的 chat/completions 接口）。
 * 主进程与渲染器共用。
 */

const PROVIDER_PRESETS = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    hint: '在 platform.deepseek.com 创建 API Key。',
  },
  {
    id: 'doubao',
    name: '豆包（火山方舟）',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    model: '',
    models: [],
    hint: '在火山方舟控制台创建 API Key；模型填写方舟中的模型 ID 或推理接入点 ID（常见如 ep- 开头）。',
  },
  {
    id: 'moonshot',
    name: 'Kimi（月之暗面）',
    baseUrl: 'https://api.moonshot.cn/v1',
    model: '',
    models: [],
    hint: '在 platform.moonshot.cn 创建 API Key，模型填写控制台中的模型名称。',
  },
  {
    id: 'qwen',
    name: '通义千问（阿里云百炼）',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: '',
    models: [],
    hint: '在阿里云百炼创建 API Key，模型填写百炼中的模型名称。',
  },
  {
    id: 'zhipu',
    name: '智谱 GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: '',
    models: [],
    hint: '在 bigmodel.cn 创建 API Key，模型填写控制台中的模型名称。',
  },
  {
    id: 'siliconflow',
    name: '硅基流动',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: '',
    models: [],
    hint: '在 cloud.siliconflow.cn 创建 API Key，模型填写平台上的模型名称。',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: '',
    models: [],
    hint: '填写 OpenAI API Key 与模型名；需可访问 OpenAI 接口的网络环境。',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: '',
    models: [],
    hint: '使用 OpenRouter API Key，模型名通常带提供方前缀，例如 provider/model。',
  },
  {
    id: 'custom',
    name: '自定义（OpenAI 兼容）',
    baseUrl: '',
    model: '',
    models: [],
    hint: '任何支持 /chat/completions 的 OpenAI 兼容服务都可以接入；Base URL 与模型名请按服务文档填写。',
  },
];

const DEFAULT_PROVIDER_ID = 'deepseek';

function getProviderPreset(id) {
  return PROVIDER_PRESETS.find((p) => p.id === id) || null;
}

function providerLabel(id) {
  const preset = getProviderPreset(id);
  return preset ? preset.name : (id || 'AI 平台');
}

const ProviderCore = { PROVIDER_PRESETS, DEFAULT_PROVIDER_ID, getProviderPreset, providerLabel };

if (typeof module !== 'undefined' && module.exports) module.exports = ProviderCore;
if (typeof window !== 'undefined') window.ProviderCore = ProviderCore;
