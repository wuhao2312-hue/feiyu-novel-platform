'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, Menu, safeStorage, nativeTheme } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const JSZip = require('jszip');

const store = require('./lib/store');
const novel = require('./lib/novel');
const deepseek = require('./lib/deepseek');
const exporter = require('./lib/export');
const library = require('./lib/library');
const importers = require('./lib/importers');
const usage = require('./lib/usage');
const updater = require('./lib/updater');
const { DEFAULT_PROVIDER_ID, getProviderPreset } = require('./lib/providers');
const { registerIpc } = require('./lib/ipc');

const APP_NAME = '肥鱼小说平台';
const SMOKE = process.env.MOJIAN_SMOKE === '1' || process.argv.includes('--smoke-test');
const SHOT_FILE = !app.isPackaged && process.env.MOJIAN_SHOT_FILE ? process.env.MOJIAN_SHOT_FILE : '';

// 在 ready 之前固定用户数据目录，方便测试与升级。
const appDataDir = process.platform === 'win32'
  ? (process.env.APPDATA || path.join(require('node:os').homedir(), 'AppData', 'Roaming'))
  : path.join(require('node:os').homedir(), '.config');
app.setName(APP_NAME);
const defaultUserData = path.join(appDataDir, 'FeiyuNovelPlatform');
const legacyUserData = path.join(appDataDir, 'MojianNovelStudio');
if (!process.env.MOJIAN_USER_DATA) {
  try {
    // 品牌升级：首次运行“肥鱼小说平台”时，把旧版配置（包含 API Key）复制到新目录
    if (!fs.existsSync(defaultUserData) && fs.existsSync(legacyUserData)) {
      fs.mkdirSync(defaultUserData, { recursive: true });
      const legacyConfig = path.join(legacyUserData, 'config.json');
      if (fs.existsSync(legacyConfig)) {
        fs.copyFileSync(legacyConfig, path.join(defaultUserData, 'config.json'));
      }
    }
  } catch {
    // 迁移失败不影响启动；用户重新填写 API Key 即可
  }
}
app.setPath('userData', process.env.MOJIAN_USER_DATA || defaultUserData);


const createConfigManager = require('./lib/config-manager');
const configManager = createConfigManager({
  userDataDir: process.env.MOJIAN_USER_DATA || defaultUserData,
  safeStorage,
  appVersion: () => app.getVersion(),
  defaultWorkspaceRoot,
  env: process.env,
});
const {
  resolveAiConfig,
  normalizeFileProviders,
  providerKeyInfo,
  loadConfig,
  publicConfig,
  configFilePath,
  readConfigFile,
  saveConfigPatch,
} = configManager;

async function writeProjectPdf(project, filePath) {
  const html = exporter.buildPrintHtml(project);
  const tmpFile = path.join(app.getPath('temp'), `feiyu-print-${randomUUID()}.html`);
  await fsp.writeFile(tmpFile, html, 'utf8');
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
  try {
    await win.loadFile(tmpFile);
    const pdf = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      margins: { marginType: 'default' },
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: '<div style="width:100%;font-size:8px;text-align:center;color:#777;"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
      generateDocumentOutline: true,
    });
    await fsp.writeFile(filePath, pdf);
  } finally {
    if (!win.isDestroyed()) win.destroy();
    await fsp.unlink(tmpFile).catch(() => {});
  }
}

function collectProjectFiles(dir, base = '', out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) collectProjectFiles(abs, rel, out);
    else if (entry.isFile()) out.push({ abs, rel });
  }
  return out;
}

async function nextProjectId(root, title) {
  const base = novel.safeFileName(title, '导入作品');
  let id = base;
  let n = 2;
  while (fs.existsSync(store.projectDir(root, id))) {
    id = `${base}-${n}`;
    n += 1;
  }
  return id;
}

async function importProjectBackupZip(root, filePath) {
  const buffer = await fsp.readFile(filePath);
  const zip = await JSZip.loadAsync(buffer);
  let entry = zip.file('project.json');
  if (!entry) {
    const key = Object.keys(zip.files).find((name) => /(^|\/)project\.json$/.test(name));
    if (key) entry = zip.file(key);
  }
  if (!entry) throw new Error('备份包里没有 project.json，可能不是作品备份包。');
  let raw;
  try {
    raw = JSON.parse(await entry.async('string'));
  } catch {
    throw new Error('备份包里的 project.json 无法解析。');
  }
  if (!raw || typeof raw !== 'object' || !String(raw.title || '').trim()) throw new Error('备份包里的作品数据不完整。');
  const id = await nextProjectId(root, raw.title);
  const now = new Date().toISOString();
  const project = await store.saveProject(root, { ...raw, id, createdAt: raw.createdAt || now, updatedAt: now }, { mirror: true, backup: false });
  return project;
}


let mainWindow = null;
const activeStreams = new Map();



function usageFilePath() {
  return path.join(app.getPath('userData'), 'usage.json');
}

function defaultWorkspaceRoot() {
  if (process.platform === 'win32') {
    // 用户的小说都放在 E:\小说，软件默认作品目录与其保持一致。
    if (fs.existsSync('E:\\小说')) return 'E:\\小说\\作品';
    return path.join(app.getPath('documents'), '肥鱼小说');
  }
  return path.join(app.getPath('documents'), '肥鱼小说');
}

/** 参考书库放在作品目录的同级，方便用户直接查看与备份。 */
function libraryRoot() {
  const { workspaceRoot } = loadConfig();
  return path.join(path.dirname(path.resolve(workspaceRoot)), '参考书库');
}




function emitSmokeResult(result) {
  const target = process.env.MOJIAN_SMOKE_RESULT_FILE || '';
  if (target) {
    try {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, JSON.stringify(result, null, 2), 'utf8');
    } catch {
      // ignore result-file write failure
    }
  }
  // eslint-disable-next-line no-console
  console.log('SMOKE_RESULT ' + JSON.stringify(result));
  setTimeout(() => app.exit(result.ok ? 0 : 1), 100);
}

function createWindow() {
  nativeTheme.themeSource = 'dark';
  const iconPath = path.join(__dirname, '..', 'assets', 'icon.ico');
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1100,
    minHeight: 680,
    show: false,
    title: APP_NAME,
    backgroundColor: '#0e1014',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (!SMOKE || SHOT_FILE) mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });

  if (SMOKE) {
    const errors = [];
    mainWindow.webContents.on('preload-error', (_event, preloadPath, error) => {
      errors.push(`preload-error: ${preloadPath}: ${error && error.message}`);
    });
    mainWindow.webContents.on('console-message', (event, details, legacyMessage) => {
      // Electron 45 的新签名：(event, MessageDetails)；旧签名为 (event, level, message)。
      let lvl;
      let msg;
      if (details && typeof details === 'object') {
        lvl = details.level;
        msg = details.message;
      } else {
        lvl = details;
        msg = legacyMessage;
      }
      if (lvl === 3 || lvl === 'error') {
        errors.push(`console(${lvl}): ${String(msg)}`);
      }
    });
    mainWindow.webContents.on('did-finish-load', async () => {
      try {
        let result;
        const flowPath = !app.isPackaged ? process.env.MOJIAN_E2E_SCRIPT : '';
        if (flowPath) {
          const flow = fs.readFileSync(path.resolve(flowPath), 'utf8');
          result = await mainWindow.webContents.executeJavaScript(flow);
          result.errors = errors;
          result.ok = Boolean(result && result.ok) && errors.length === 0;
        } else {
          result = await mainWindow.webContents.executeJavaScript(`(async () => {
            const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
            await wait(900);
            const info = await window.novelAPI.getAppInfo();
            const config = await window.novelAPI.getConfig();
            const list = await window.novelAPI.listProjects();
            const initial = {
              title: document.title,
              hasApp: Boolean(document.querySelector('#app')),
              hasSidebar: Boolean(document.querySelector('.sidebar')),
              hasNewButton: Boolean(document.querySelector('#new-project-btn')),
              api: Object.keys(window.novelAPI || {}).sort(),
              info,
              config,
              projectCount: Array.isArray(list) ? list.length : -1,
              bodyText: (document.body.innerText || '').slice(0, 200),
            };
            let afterCreate = null;
            try {
              const form = document.querySelector('#create-form');
              if (form) {
                document.querySelector('#cf-title').value = '冒烟测试作品';
                document.querySelector('#cf-logline').value = '一个用于自动验证的一句话立意。';
                form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
                await wait(1400);
                afterCreate = {
                  projectTitle: (document.querySelector('#project-title-h1') || {}).textContent || '',
                  hasOutlineButton: Boolean(document.querySelector('[data-action="generate-outline"]')),
                  bodyHasTitle: (document.body.innerText || '').includes('冒烟测试作品'),
                  hasCreateForm: Boolean(document.querySelector('#create-form')),
                };
              } else {
                afterCreate = { error: 'create-form not found' };
              }
            } catch (error) {
              afterCreate = { error: String((error && error.stack) || error) };
            }
            return { initial, afterCreate };
          })()`);
          result.errors = errors;
          const initial = result.initial || {};
          const afterCreate = result.afterCreate || {};
          result.ok = Boolean(initial.hasApp && initial.hasSidebar && initial.hasNewButton && initial.title)
            && Boolean(afterCreate.hasOutlineButton && afterCreate.bodyHasTitle && !afterCreate.error)
            && result.errors.length === 0;
        }
        if (SHOT_FILE) {
          await new Promise((resolve) => setTimeout(resolve, 500));
          const image = await mainWindow.webContents.capturePage();
          fs.mkdirSync(path.dirname(SHOT_FILE), { recursive: true });
          fs.writeFileSync(SHOT_FILE, image.toPNG());
          result.shot = SHOT_FILE;
        }
        emitSmokeResult(result);
      } catch (error) {
        emitSmokeResult({ ok: false, error: String((error && error.stack) || error), errors });
      }
    });
  }

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
}

const gotLock = SMOKE ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    registerIpc({
      ipcMain, dialog, shell, app, path, fs, fsp, randomUUID, spawn, JSZip,
      store, novel, deepseek, exporter, library, importers, usage, updater,
      getProviderPreset, DEFAULT_PROVIDER_ID, loadConfig, publicConfig, configFilePath,
      saveConfigPatch, readConfigFile, normalizeFileProviders, providerKeyInfo,
      usageFilePath, libraryRoot, resolveAiConfig, writeProjectPdf, collectProjectFiles,
      importProjectBackupZip, activeStreams, getMainWindow: () => mainWindow, SMOKE, APP_NAME,
    });
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}