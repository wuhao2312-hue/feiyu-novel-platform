'use strict';

/**
 * OpenAI 兼容 AI 平台（DeepSeek、豆包/火山方舟、Kimi、通义千问等）流式对话客户端。
 * 只使用 Node 内置 fetch。
 */

const DEFAULT_BASE_URL = 'https://api.deepseek.com';
const DEFAULT_MODEL = 'deepseek-chat';

function trimBase(baseUrl) {
  let base = String(baseUrl || '').trim();
  if (!base) base = DEFAULT_BASE_URL;
  base = base.replace(/\/+$/, '');
  if (base.endsWith('/chat/completions')) base = base.slice(0, -'/chat/completions'.length);
  if (base.endsWith('/models')) base = base.slice(0, -'/models'.length);
  return base;
}

function endpoint(baseUrl, suffix) {
  const base = trimBase(baseUrl);
  return `${base}${suffix.startsWith('/') ? suffix : `/${suffix}`}`;
}

function extractApiDetail(text) {
  const raw = String(text || '').trim();
  if (!raw) return '';
  try {
    const data = JSON.parse(raw);
    const err = data && data.error;
    if (err) {
      if (typeof err === 'string') return err.slice(0, 300);
      if (typeof err.message === 'string') return err.message.slice(0, 300);
    }
    if (typeof data.message === 'string') return data.message.slice(0, 300);
  } catch {
    // not JSON
  }
  return raw.replace(/\s+/g, ' ').slice(0, 300);
}

function friendlyHttpError(status, bodyText) {
  const detail = extractApiDetail(bodyText);
  let hint;
  if (status === 401) hint = 'API Key 无效或已过期，请在「AI 平台设置」中检查当前平台的 API Key';
  else if (status === 402) hint = '当前 AI 平台账户余额不足，请充值后重试';
  else if (status === 403) hint = '当前 API Key 没有调用权限';
  else if (status === 404) hint = '接口地址或模型不存在，请检查 Base URL 与模型名称';
  else if (status === 429) hint = '请求过于频繁或额度受限，请稍后重试';
  else if (status >= 500) hint = '当前 AI 平台服务暂时不可用，请稍后重试';
  else if (status === 400) hint = '请求参数有误，请检查模型名称、接口地址与输出上限设置';
  else hint = `AI 平台接口返回错误（HTTP ${status}）`;
  return new Error(detail ? `${hint}。详情：${detail}` : `${hint}。`);
}

function friendlyNetworkError(error) {
  const msg = String((error && error.message) || error || '');
  if (/abort/i.test(msg)) return error;
  if (/ENOTFOUND|getaddrinfo|EAI_AGAIN/i.test(msg)) return new Error('无法连接 AI 平台：域名解析失败，请检查网络或 Base URL。');
  if (/ECONNREFUSED/i.test(msg)) return new Error('无法连接 AI 平台：连接被拒绝，请检查网络或 Base URL。');
  if (/certificate|CERT|TLS|SSL/i.test(msg)) return new Error('无法连接 AI 平台：TLS/证书校验失败，请检查网络环境或 Base URL。');
  if (/timeout|ETIMEDOUT/i.test(msg)) return new Error('连接 AI 平台超时，请检查网络后重试。');
  return new Error(`调用 AI 平台失败：${msg || '未知网络错误'}`);
}

function buildHeaders(apiKey) {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
}

function requireKey(apiKey) {
  if (!apiKey || !String(apiKey).trim()) {
    throw new Error('还没有配置 AI 平台的 API Key。请点击左下角「AI 平台设置」，填入 API Key 并测试连接。');
  }
}

/**
 * 流式对话。
 * @param {object} opts
 * @param {string} opts.baseUrl
 * @param {string} opts.apiKey
 * @param {string} opts.model
 * @param {Array<{role:string,content:string}>} opts.messages
 * @param {number} [opts.temperature]
 * @param {number} [opts.maxTokens] 0/缺省表示不传，由服务端默认
 * @param {(delta:string)=>void} [opts.onDelta]
 * @param {AbortSignal} [opts.signal]
 * @returns {Promise<{text:string,reasoning:string,finishReason:string,aborted:boolean,usage:any,model:string}>}
 */
async function chatStream(opts = {}) {
  const {
    baseUrl,
    apiKey,
    model,
    messages,
    temperature,
    maxTokens,
    onDelta,
    signal,
    timeoutMs,
    includeUsage,
  } = opts;
  requireKey(apiKey);
  if (!model || !String(model).trim()) {
    throw new Error('还没有配置 AI 平台的模型名称。请在「AI 平台设置」中填写模型。');
  }
  if (!Array.isArray(messages) || messages.length === 0) throw new Error('缺少发送给 AI 的消息。');

  const url = endpoint(baseUrl, '/chat/completions');
  const requestTimeout = Number(timeoutMs) > 0 ? Number(timeoutMs) : 180000;
  let includeUsageRequested = includeUsage !== false;
  const makeBody = () => {
    const b = {
      model: String(model).trim(),
      messages,
      stream: true,
    };
    if (typeof temperature === 'number' && Number.isFinite(temperature)) b.temperature = temperature;
    if (typeof maxTokens === 'number' && Number.isFinite(maxTokens) && maxTokens > 0) {
      b.max_tokens = Math.round(maxTokens);
    }
    if (includeUsageRequested) b.stream_options = { include_usage: true };
    return b;
  };

  let res;
  let body;
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    body = makeBody();
    const attemptController = new AbortController();
    let timedOut = false;
    const abortFromCaller = () => {
      try { attemptController.abort(); } catch { /* ignore */ }
    };
    if (signal) {
      if (signal.aborted) attemptController.abort();
      else signal.addEventListener('abort', abortFromCaller, { once: true });
    }
    const timer = setTimeout(() => {
      timedOut = true;
      attemptController.abort();
    }, requestTimeout);
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: buildHeaders(apiKey),
        body: JSON.stringify(body),
        signal: attemptController.signal,
      });
    } catch (error) {
      if (timedOut) throw new Error('连接 AI 平台超时，请检查网络或稍后重试。');
      if (error && (error.name === 'AbortError' || (signal && signal.aborted))) {
        return { text: '', reasoning: '', finishReason: 'aborted', aborted: true, usage: null, model: body.model };
      }
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
        continue;
      }
      throw friendlyNetworkError(error);
    } finally {
      clearTimeout(timer);
      // 外部停止信号仍通过 attemptController 控制后续流式读取；请求结束时会随作用域释放。
    }

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      if (res.status === 400 && includeUsageRequested && /stream_options|include_usage/i.test(text)) {
        includeUsageRequested = false;
        attempt -= 1;
        continue;
      }
      if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 800 * attempt));
        continue;
      }
      throw friendlyHttpError(res.status, text);
    }
    break;
  }

  let text = '';
  let reasoning = '';
  let finishReason = '';
  let usage = null;
  let aborted = false;

  const contentType = String(res.headers.get('content-type') || '');
  if (contentType.includes('application/json') && res.body) {
    // 某些兼容服务即使 stream=true 也返回整段 JSON
    const json = await res.json();
    const choice = json && json.choices && json.choices[0];
    const content = choice && choice.message && choice.message.content;
    text = typeof content === 'string' ? content : '';
    reasoning = typeof (choice && choice.message && choice.message.reasoning_content) === 'string'
      ? choice.message.reasoning_content
      : '';
    finishReason = (choice && choice.finish_reason) || '';
    usage = json.usage || null;
    if (text && typeof onDelta === 'function') onDelta(text);
    return { text, reasoning, finishReason, aborted: false, usage, model: body.model };
  }

  if (!res.body) {
    const fallback = await res.text();
    text = fallback;
    if (text && typeof onDelta === 'function') onDelta(text);
    return { text, reasoning, finishReason: '', aborted: false, usage: null, model: body.model };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let sawDone = false;

  const handleLine = (line) => {
    const trimmed = line.replace(/\r$/, '');
    if (!trimmed.startsWith('data:')) return;
    const data = trimmed.slice(5).trim();
    if (!data) return;
    if (data === '[DONE]') {
      sawDone = true;
      return;
    }
    let json;
    try {
      json = JSON.parse(data);
    } catch {
      return; // 忽略无法解析的行
    }
    if (json.usage) usage = json.usage;
    const choice = json.choices && json.choices[0];
    if (!choice) return;
    const delta = choice.delta || {};
    if (typeof delta.reasoning_content === 'string') reasoning += delta.reasoning_content;
    if (typeof delta.content === 'string' && delta.content) {
      text += delta.content;
      if (typeof onDelta === 'function') {
        try {
          onDelta(delta.content);
        } catch {
          // 渲染侧回调异常不应中断生成
        }
      }
    }
    if (choice.finish_reason) finishReason = choice.finish_reason;
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 1);
        handleLine(line);
        if (sawDone) break;
      }
      if (sawDone) break;
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const line of buffer.split('\n')) handleLine(line);
    }
  } catch (error) {
    if (error && (error.name === 'AbortError' || (signal && signal.aborted) || error.code === 'ABORT_ERR')) {
      aborted = true;
      finishReason = 'aborted';
      try {
        await reader.cancel();
      } catch {
        // ignore
      }
    } else {
      throw friendlyNetworkError(error);
    }
  }

  return {
    text,
    reasoning,
    finishReason: finishReason || (sawDone ? 'stop' : ''),
    aborted,
    usage,
    model: body.model,
  };
}

/**
 * 测试与当前 AI 平台（OpenAI 兼容接口）的连接与鉴权。
 */
async function testConnection(opts = {}) {
  const { baseUrl, apiKey, model } = opts;
  requireKey(apiKey);
  const url = endpoint(baseUrl, '/models');
  let res;
  try {
    res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: opts.signal,
    });
  } catch (error) {
    if (error && (error.name === 'AbortError' || (opts.signal && opts.signal.aborted))) {
      throw new Error('测试已取消。');
    }
    throw friendlyNetworkError(error);
  }

  if (res.ok) {
    let models = [];
    try {
      const json = await res.json();
      if (json && Array.isArray(json.data)) models = json.data.map((m) => m && m.id).filter(Boolean);
    } catch {
      // ignore
    }
    return {
      ok: true,
      models,
      message: models.length ? `连接成功，可用模型 ${models.length} 个` : '连接成功',
    };
  }

  // 部分 OpenAI 兼容接口没有 /models：退回一次极小的对话请求
  if (res.status === 404 || res.status === 405) {
    const result = await chatStream({
      baseUrl,
      apiKey,
      model,
      messages: [{ role: 'user', content: '请只回复：OK' }],
      maxTokens: 8,
    });
    if (result.text !== undefined) return { ok: true, models: [], message: '连接成功（已通过对话接口验证）' };
  }

  const text = await res.text().catch(() => '');
  throw friendlyHttpError(res.status, text);
}

module.exports = {
  DEFAULT_BASE_URL,
  DEFAULT_MODEL,
  trimBase,
  endpoint,
  chatStream,
  testConnection,
  friendlyHttpError,
};
