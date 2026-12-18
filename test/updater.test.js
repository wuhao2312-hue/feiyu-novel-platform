'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const updater = require('../src/lib/updater');

test('版本比较：v 前缀与不同位数', () => {
  assert.equal(updater.compareVersions('1.6.0', '1.5.9'), 1);
  assert.equal(updater.compareVersions('v1.6.0', '1.6.1'), -1);
  assert.equal(updater.compareVersions('1.6', '1.6.0'), 0);
  assert.equal(updater.compareVersions('bad', '0.0.0'), 0);
});

test('本地更新源：检查到新版本并解析相对安装包路径', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'feiyu-update-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const feed = path.join(dir, 'manifest.json');
  await fs.writeFile(feed, '\uFEFF' + JSON.stringify({
    version: '9.9.0',
    installer: 'Setup.exe',
    sha256: '',
    notes: '测试更新',
  }), 'utf8');
  const result = await updater.checkUpdate({ feed, currentVersion: '1.6.0' });
  assert.equal(result.ok, true);
  assert.equal(result.available, true);
  assert.equal(result.latestVersion, '9.9.0');
  assert.equal(result.manifest.installerUrl, path.join(dir, 'Setup.exe'));
  const same = await updater.checkUpdate({ feed, currentVersion: '9.9.0' });
  assert.equal(same.available, false);
  const missing = await updater.checkUpdate({ feed: path.join(dir, 'none.json'), currentVersion: '1.6.0' });
  assert.equal(missing.ok, false);
});

test('默认更新源：安装目录上级的 updates/manifest.json', () => {
  const execPath = 'D:\\Tools\\FeiyuNovelPlatform\\肥鱼小说平台-win32-x64\\肥鱼小说平台.exe';
  assert.equal(updater.defaultFeedPath(execPath).toLowerCase(), 'd:\\tools\\feiyunovelplatform\\updates\\manifest.json');
  assert.equal(updater.resolveFeed('', execPath, {}).toLowerCase(), 'd:\\tools\\feiyunovelplatform\\updates\\manifest.json');
  assert.equal(updater.resolveFeed('', execPath, { FEIYU_UPDATE_FEED: 'https://example.com/manifest.json' }), 'https://example.com/manifest.json');
});

test('下载安装包：复制本地文件并校验 SHA-256', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'feiyu-download-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const source = path.join(dir, 'source.exe');
  const target = path.join(dir, 'target.exe');
  const bytes = Buffer.from('fake-installer-bytes');
  await fs.writeFile(source, bytes);
  const sha = createHash('sha256').update(bytes).digest('hex');
  await updater.downloadInstaller(source, target, sha);
  assert.deepEqual(await fs.readFile(target), bytes);
  const wrongTarget = path.join(dir, 'wrong.exe');
  await assert.rejects(() => updater.downloadInstaller(source, wrongTarget, '00'), /校验失败/);
  await assert.rejects(() => fs.access(wrongTarget), /ENOENT/);
  assert.equal(updater.installerFileName('https://example.com/Feiyu%20Setup.exe?x=1'), 'Feiyu_Setup.exe');
  assert.equal(updater.installerFileName('C:\\updates\\setup'), 'setup.exe');
});
