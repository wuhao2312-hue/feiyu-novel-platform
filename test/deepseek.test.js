'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const deepseek = require('../src/lib/deepseek');

function startServer(t, handler) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk) => { raw += chunk; });
      req.on('end', () => {
        let body = null;
        try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; }
        try {
          handler(req, res, body);
        } catch (error) {
          res.statusCode = 500;
          res.end(String(error));
        }
      });
    });
    server.listen(0, '127.0.0.1', () => {
      t.after(() => new Promise((r) => server.close(r)));
      resolve({ server, base: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

function sse(res, event) {
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

test('流式对话：逐段拼接 content、透传 delta、保留推理内容与结束原因', async (t) => {
  let seenBody = null;
  let seenAuth = null;
  const { base } = await startServer(t, (req, res, body) => {
    seenBody = body;
    seenAuth = req.headers.authorization;
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    sse(res, { choices: [{ delta: { reasoning_content: '先想一想' } }] });
    sse(res, { choices: [{ delta: { content: '你好' } }] });
    sse(res, { choices: [{ delta: { content: '，世界' } }] });
    sse(res, { choices: [{ delta: { content: '！' }, finish_reason: 'stop' }] });
    res.end('data: [DONE]\n\n');
  });

  const deltas = [];
  const result = await deepseek.chatStream({
    baseUrl: base,
    apiKey: 'test-key',
    model: 'deepseek-chat',
    messages: [{ role: 'user', content: '写一段话' }],
    temperature: 0.8,
    maxTokens: 0,
    onDelta: (d) => deltas.push(d),
  });

  assert.equal(seenAuth, 'Bearer test-key');
  assert.equal(seenBody.model, 'deepseek-chat');
  assert.equal(seenBody.stream, true);
  assert.equal(seenBody.stream_options && seenBody.stream_options.include_usage, true);
  assert.equal(seenBody.temperature, 0.8);
  assert.ok(!('max_tokens' in seenBody), 'maxTokens=0 时不应传 max_tokens');
  assert.equal(result.text, '你好，世界！');
  assert.equal(result.reasoning, '先想一想');
  assert.equal(result.finishReason, 'stop');
  assert.equal(result.aborted, false);
  assert.deepEqual(deltas, ['你好', '，世界', '！']);
});

test('maxTokens 大于 0 时传入 max_tokens；支持带 /v1 的 Base URL', async (t) => {
  let seenBody = null;
  let seenUrl = null;
  const { base } = await startServer(t, (req, res, body) => {
    seenBody = body;
    seenUrl = req.url;
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    sse(res, { choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] });
    res.end('data: [DONE]\n\n');
  });
  const result = await deepseek.chatStream({
    baseUrl: `${base}/v1/`,
    apiKey: 'k',
    model: 'deepseek-chat',
    messages: [{ role: 'user', content: 'hi' }],
    maxTokens: 4096,
  });
  assert.equal(seenUrl, '/v1/chat/completions');
  assert.equal(seenBody.max_tokens, 4096);
  assert.equal(result.text, 'ok');
});

test('非流式 JSON 响应也能读取', async (t) => {
  const { base } = await startServer(t, (req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      choices: [{ message: { content: '整段内容' }, finish_reason: 'stop' }],
      usage: { total_tokens: 10 },
    }));
  });
  const deltas = [];
  const result = await deepseek.chatStream({
    baseUrl: base,
    apiKey: 'k',
    model: 'deepseek-chat',
    messages: [{ role: 'user', content: 'hi' }],
    onDelta: (d) => deltas.push(d),
  });
  assert.equal(result.text, '整段内容');
  assert.equal(result.finishReason, 'stop');
  assert.equal(result.usage.total_tokens, 10);
  assert.deepEqual(deltas, ['整段内容']);
});

test('401 错误给出友好的 API Key 提示', async (t) => {
  const { base } = await startServer(t, (req, res) => {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'Authentication Fails' } }));
  });
  await assert.rejects(
    () => deepseek.chatStream({
      baseUrl: base,
      apiKey: 'bad',
      model: 'deepseek-chat',
      messages: [{ role: 'user', content: 'hi' }],
    }),
    /API Key 无效或已过期.*Authentication Fails/,
  );
});

test('402 错误提示余额不足', async (t) => {
  const { base } = await startServer(t, (req, res) => {
    res.writeHead(402, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'Insufficient Balance' } }));
  });
  await assert.rejects(
    () => deepseek.chatStream({
      baseUrl: base,
      apiKey: 'k',
      model: 'deepseek-chat',
      messages: [{ role: 'user', content: 'hi' }],
    }),
    /余额不足/,
  );
});

test('未配置 API Key 时给出明确提示', async () => {
  await assert.rejects(
    () => deepseek.chatStream({ baseUrl: 'https://api.deepseek.com', apiKey: '', messages: [{ role: 'user', content: 'x' }] }),
    /还没有配置 AI 平台的 API Key/,
  );
});

test('测试连接：读取 /models 返回可用模型', async (t) => {
  const { base } = await startServer(t, (req, res) => {
    assert.equal(req.url, '/models');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data: [{ id: 'deepseek-chat' }, { id: 'deepseek-reasoner' }] }));
  });
  const result = await deepseek.testConnection({ baseUrl: base, apiKey: 'k', model: 'deepseek-chat' });
  assert.equal(result.ok, true);
  assert.deepEqual(result.models, ['deepseek-chat', 'deepseek-reasoner']);
});

test('测试连接：/models 不存在时退回极小的对话请求', async (t) => {
  const { base } = await startServer(t, (req, res) => {
    if (req.url === '/models') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'not found' } }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    sse(res, { choices: [{ delta: { content: 'OK' }, finish_reason: 'stop' }] });
    res.end('data: [DONE]\n\n');
  });
  const result = await deepseek.testConnection({ baseUrl: base, apiKey: 'k', model: 'deepseek-chat' });
  assert.equal(result.ok, true);
  assert.match(result.message, /对话接口/);
});

test('用户点击停止：返回已生成的部分内容而不是抛错', async (t) => {
  const { base } = await startServer(t, (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    sse(res, { choices: [{ delta: { content: '前半段' } }] });
    setTimeout(() => {
      try {
        sse(res, { choices: [{ delta: { content: '后半段' }, finish_reason: 'stop' }] });
        res.end('data: [DONE]\n\n');
      } catch {
        // client may have disconnected
      }
    }, 500);
  });
  const controller = new AbortController();
  const result = await deepseek.chatStream({
    baseUrl: base,
    apiKey: 'k',
    model: 'deepseek-chat',
    messages: [{ role: 'user', content: 'hi' }],
    signal: controller.signal,
    onDelta: () => controller.abort(),
  });
  assert.equal(result.aborted, true);
  assert.equal(result.text, '前半段');
  assert.equal(result.finishReason, 'aborted');
});

test('endpoint 规范化', () => {
  assert.equal(deepseek.endpoint('https://api.deepseek.com', '/chat/completions'), 'https://api.deepseek.com/chat/completions');
  assert.equal(deepseek.endpoint('https://api.deepseek.com/', '/models'), 'https://api.deepseek.com/models');
  assert.equal(deepseek.endpoint('https://api.deepseek.com/v1', '/chat/completions'), 'https://api.deepseek.com/v1/chat/completions');
  assert.equal(deepseek.endpoint('', '/chat/completions'), 'https://api.deepseek.com/chat/completions');
});
