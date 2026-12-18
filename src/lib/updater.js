'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { fileURLToPath } = require('node:url');

function parseVersion(value) {
  const match = String(value || '').trim().match(/^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/i);
  if (!match) return [0, 0, 0];
  return [Number(match[1]) || 0, Number(match[2]) || 0, Number(match[3]) || 0];
}

function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  for (let i = 0; i < 3; i += 1) {
    if (left[i] > right[i]) return 1;
    if (left[i] < right[i]) return -1;
  }
  return 0;
}

function defaultFeedPath(execPath) {
  if (!execPath) return '';
  return path.resolve(path.dirname(execPath), '..', 'updates', 'manifest.json');
}

function resolveFeed(feed, execPath, env = process.env) {
  const configured = String(feed || '').trim() || String((env && env.FEIYU_UPDATE_FEED) || '').trim();
  if (configured) return configured;
  return defaultFeedPath(execPath);
}

function isHttpUrl(value) {
  return /^https?:\/\//i.test(String(value || ''));
}

async function readManifest(feed) {
  const source = String(feed || '').trim();
  if (!source) throw new Error('没有配置更新源。');
  if (isHttpUrl(source)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(source, { signal: controller.signal, headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(`更新源返回 HTTP ${response.status}`);
      const text = await response.text();
      return JSON.parse(String(text || '').replace(/^\uFEFF/, ''));
    } finally {
      clearTimeout(timer);
    }
  }
  let filePath = source;
  if (source.startsWith('file://')) filePath = fileURLToPath(source);
  const raw = await fs.readFile(filePath, 'utf8');
  return JSON.parse(String(raw || '').replace(/^\uFEFF/, ''));
}

function normalizeManifest(raw) {
  const m = raw && typeof raw === 'object' ? raw : {};
  const version = String(m.version || '').trim();
  const installer = String(m.installer || m.url || m.installerUrl || '').trim();
  if (!version) throw new Error('更新清单缺少 version。');
  if (!installer) throw new Error('更新清单缺少 installer 地址。');
  return {
    version,
    installer,
    sha256: String(m.sha256 || '').trim().toLowerCase(),
    notes: String(m.notes || '').trim(),
    mandatory: Boolean(m.mandatory),
  };
}

function resolveAgainstFeed(target, feed) {
  const value = String(target || '').trim();
  if (!value) return '';
  if (isHttpUrl(value)) return value;
  if (value.startsWith('file://')) return value;
  if (isHttpUrl(feed)) return new URL(value, feed).toString();
  const feedFile = String(feed || '').startsWith('file://') ? fileURLToPath(feed) : feed;
  return path.resolve(path.dirname(feedFile), value);
}

async function checkUpdate({ feed, currentVersion, execPath, env }) {
  const resolvedFeed = resolveFeed(feed, execPath, env);
  if (!resolvedFeed) return { ok: false, error: '没有配置更新源。' };
  try {
    const manifest = normalizeManifest(await readManifest(resolvedFeed));
    const available = compareVersions(manifest.version, currentVersion) > 0;
    return {
      ok: true,
      feed: resolvedFeed,
      currentVersion: String(currentVersion || ''),
      latestVersion: manifest.version,
      available,
      manifest: {
        ...manifest,
        installerUrl: resolveAgainstFeed(manifest.installer, resolvedFeed),
      },
    };
  } catch (error) {
    return {
      ok: false,
      feed: resolvedFeed,
      error: (error && error.message) || String(error || '检查更新失败'),
    };
  }
}

async function downloadInstaller(source, targetPath, expectedSha256 = '') {
  const src = String(source || '').trim();
  if (!src) throw new Error('更新清单缺少安装包地址。');
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  if (isHttpUrl(src)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10 * 60 * 1000);
    try {
      const response = await fetch(src, { signal: controller.signal });
      if (!response.ok) throw new Error(`下载更新包失败：HTTP ${response.status}`);
      const buffer = Buffer.from(await response.arrayBuffer());
      await fs.writeFile(targetPath, buffer);
    } finally {
      clearTimeout(timer);
    }
  } else if (src.startsWith('file://')) {
    await fs.copyFile(fileURLToPath(src), targetPath);
  } else {
    await fs.copyFile(src, targetPath);
  }
  const expected = String(expectedSha256 || '').trim().toLowerCase();
  if (expected) {
    const buffer = await fs.readFile(targetPath);
    const actual = createHash('sha256').update(buffer).digest('hex');
    if (actual !== expected) {
      await fs.rm(targetPath, { force: true }).catch(() => {});
      throw new Error('更新包校验失败（SHA-256 不匹配），已拒绝安装。');
    }
  }
  return targetPath;
}

function installerFileName(installerUrl) {
  const raw = String(installerUrl || '').trim();
  let name = '';
  try {
    if (isHttpUrl(raw) || raw.startsWith('file://')) {
      const parsed = new URL(raw);
      name = decodeURIComponent(path.basename(parsed.pathname));
    } else {
      name = path.basename(raw);
    }
  } catch {
    name = '';
  }
  name = String(name || '').replace(/[^\w.\-]+/g, '_');
  if (!/\.exe$/i.test(name)) name = `${name || 'FeiyuUpdate'}.exe`;
  return name;
}

module.exports = {
  parseVersion,
  compareVersions,
  defaultFeedPath,
  resolveFeed,
  readManifest,
  normalizeManifest,
  resolveAgainstFeed,
  checkUpdate,
  downloadInstaller,
  installerFileName,
};
