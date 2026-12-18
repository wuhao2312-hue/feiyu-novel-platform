'use strict';

function registerIpc(ctx) {
  const {
    ipcMain, dialog, shell, app, path, fs, fsp, randomUUID, spawn, JSZip,
    store, novel, deepseek, exporter, library, importers, usage, updater,
    getProviderPreset, DEFAULT_PROVIDER_ID, loadConfig, publicConfig, configFilePath,
    saveConfigPatch, readConfigFile, normalizeFileProviders, providerKeyInfo,
    usageFilePath, libraryRoot, resolveAiConfig, writeProjectPdf, collectProjectFiles,
    importProjectBackupZip, activeStreams, getMainWindow, SMOKE, APP_NAME,
  } = ctx;
  ipcMain.handle('config:get', async () => publicConfig());

  ipcMain.handle('config:set', async (_event, patch) => saveConfigPatch(patch || {}));

  ipcMain.handle('usage:record', async (_event, entry) => usage.recordUsage(usageFilePath(), entry || {}));

  ipcMain.handle('usage:summary', async () => usage.summarize(usageFilePath()));

  ipcMain.handle('usage:clear', async () => usage.clearUsage(usageFilePath()));

  ipcMain.handle('update:check', async () => {
    if (SMOKE) {
      return { ok: true, currentVersion: app.getVersion(), latestVersion: app.getVersion(), available: false, feed: '', manifest: null };
    }
    const cfg = loadConfig();
    return updater.checkUpdate({
      feed: cfg.updateFeed,
      currentVersion: app.getVersion(),
      execPath: process.execPath,
      env: process.env,
    });
  });

  ipcMain.handle('update:install', async () => {
    if (SMOKE) return { ok: false, error: '冒烟测试期间不执行更新。' };
    if (!app.isPackaged) return { ok: false, error: '开发模式不执行自动更新，请使用安装版。' };
    const cfg = loadConfig();
    const check = await updater.checkUpdate({
      feed: cfg.updateFeed,
      currentVersion: app.getVersion(),
      execPath: process.execPath,
      env: process.env,
    });
    if (!check.ok) return { ok: false, error: check.error || '检查更新失败。' };
    if (!check.available) return { ok: false, error: '当前已经是最新版本。' };
    try {
      const targetDir = path.join(app.getPath('temp'), 'FeiyuUpdate', `${check.manifest.version}-${Date.now()}`);
      const targetPath = path.join(targetDir, updater.installerFileName(check.manifest.installerUrl));
      await updater.downloadInstaller(check.manifest.installerUrl, targetPath, check.manifest.sha256);
      await new Promise((resolve, reject) => {
        const child = spawn(targetPath, [], {
          detached: true,
          stdio: 'ignore',
          env: {
            ...process.env,
            FEIYU_SILENT: '1',
            FEIYU_UPDATE_INSTALL: '1',
            FEIYU_INSTALL_DIR: path.dirname(app.getPath('exe')),
          },
        });
        child.once('error', reject);
        child.once('spawn', () => {
          child.unref();
          resolve();
        });
      });
      setTimeout(() => app.quit(), 800);
      return { ok: true, version: check.manifest.version };
    } catch (error) {
      return { ok: false, error: (error && error.message) || String(error) };
    }
  });

  ipcMain.handle('usage:exportCsv', async () => {
    const result = await dialog.showSaveDialog(getMainWindow(), {
      title: '导出 Token 用量 CSV',
      defaultPath: path.join(loadConfig().workspaceRoot, '肥鱼小说平台-Token用量.csv'),
      filters: [{ name: 'CSV 文件', extensions: ['csv'] }],
    });
    if (result.canceled || !result.filePath) return { saved: false };
    let filePath = result.filePath;
    if (path.extname(filePath).toLowerCase() !== '.csv') filePath += '.csv';
    try {
      usage.writeCsv(usageFilePath(), filePath);
    } catch (error) {
      throw new Error(`导出用量 CSV 失败：${(error && error.message) || error}`);
    }
    return { saved: true, path: filePath };
  });

  ipcMain.handle('config:pickWorkspace', async () => {
    const result = await dialog.showOpenDialog(getMainWindow(), {
      title: '选择作品根目录',
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: loadConfig().workspaceRoot,
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('config:test', async (_event, override = {}) => {
    const file = readConfigFile();
    const { providers, activeProvider } = normalizeFileProviders(file);
    const providerId = String(override.providerId || activeProvider || DEFAULT_PROVIDER_ID).trim();
    const preset = getProviderPreset(providerId);
    const entry = providers[providerId] || {};
    const apiKey = String(override.apiKey || '').trim() || providerKeyInfo(providerId, entry).key;
    const baseUrl = String(override.baseUrl || '').trim() || entry.baseUrl || (preset && preset.baseUrl) || '';
    const model = String(override.model || '').trim() || entry.model || (preset && preset.model) || '';
    if (!baseUrl) throw new Error('请填写 Base URL。');
    if (!model) throw new Error('请填写模型名称。');
    const result = await deepseek.testConnection({ baseUrl, apiKey, model });
    return { ...result, baseUrl, model, providerId };
  });

  ipcMain.handle('projects:list', async () => {
    const { workspaceRoot } = loadConfig();
    return store.listProjects(workspaceRoot);
  });

  ipcMain.handle('project:create', async (_event, payload = {}) => {
    const { workspaceRoot } = loadConfig();
    const project = await store.createProject(workspaceRoot, payload);
    return project;
  });

  ipcMain.handle('project:load', async (_event, id) => {
    const { workspaceRoot } = loadConfig();
    return store.loadProject(workspaceRoot, id);
  });

  ipcMain.handle('project:save', async (_event, payload = {}) => {
    const { workspaceRoot } = loadConfig();
    const project = payload.project || payload;
    const saved = await store.saveProject(workspaceRoot, project, { mirror: Boolean(payload.mirror) });
    return saved;
  });

  ipcMain.on('project:save-sync', (event, payload = {}) => {
    try {
      const { workspaceRoot } = loadConfig();
      const project = payload.project || payload;
      const saved = store.saveProjectSync(workspaceRoot, project, { mirror: Boolean(payload.mirror) });
      event.returnValue = { ok: true, updatedAt: saved.updatedAt };
    } catch (error) {
      event.returnValue = { ok: false, error: String((error && error.message) || error) };
    }
  });

  ipcMain.handle('project:delete', async (_event, id) => {
    const { workspaceRoot } = loadConfig();
    const dir = store.projectDir(workspaceRoot, id);
    if (!fs.existsSync(dir)) throw new Error('作品不存在或已被移动。');
    await shell.trashItem(dir);
    return { ok: true };
  });

  ipcMain.handle('project:reveal', async (_event, id) => {
    const { workspaceRoot } = loadConfig();
    const dir = store.projectDir(workspaceRoot, id);
    if (!fs.existsSync(dir)) throw new Error('作品目录不存在。');
    const error = await shell.openPath(dir);
    if (error) throw new Error(`无法打开目录：${error}`);
    return { ok: true };
  });

  ipcMain.handle('project:backups', async (_event, id) => {
    const { workspaceRoot } = loadConfig();
    return store.listBackups(workspaceRoot, id);
  });

  ipcMain.handle('project:restoreBackup', async (_event, payload = {}) => {
    const { workspaceRoot } = loadConfig();
    return store.restoreBackup(workspaceRoot, payload.id, payload.file);
  });

  ipcMain.handle('workspace:reveal', async () => {
    const { workspaceRoot } = loadConfig();
    await fsp.mkdir(workspaceRoot, { recursive: true });
    const error = await shell.openPath(workspaceRoot);
    if (error) throw new Error(`无法打开目录：${error}`);
    return { ok: true };
  });

  ipcMain.handle('project:export', async (_event, payload = {}) => {
    const { workspaceRoot } = loadConfig();
    const format = ['txt', 'md', 'docx', 'epub', 'pdf'].includes(payload.format) ? payload.format : 'txt';
    const project = await store.loadProject(workspaceRoot, payload.id);
    if (!exporter.approvedChapters(project).length) {
      throw new Error('还没有已批准的章节，暂时没有可导出的正文。');
    }
    const fileTitle = novel.safeFileName(project.title, '未命名作品');
    const filters = {
      txt: [{ name: '文本文件', extensions: ['txt'] }],
      md: [{ name: 'Markdown 文件', extensions: ['md'] }],
      docx: [{ name: 'Word 文档', extensions: ['docx'] }],
      epub: [{ name: 'EPUB 电子书', extensions: ['epub'] }],
      pdf: [{ name: 'PDF 文档', extensions: ['pdf'] }],
    };
    const result = await dialog.showSaveDialog(getMainWindow(), {
      title: '导出全书',
      defaultPath: path.join(store.projectDir(workspaceRoot, project.id), `${fileTitle}.${format}`),
      filters: filters[format],
    });
    if (result.canceled || !result.filePath) return { saved: false };

    let filePath = result.filePath;
    if (path.extname(filePath).toLowerCase() !== `.${format}`) filePath += `.${format}`;
    if (format === 'docx') {
      const buffer = await exporter.buildDocxBuffer(project);
      await fsp.writeFile(filePath, buffer);
    } else if (format === 'epub') {
      const buffer = await exporter.buildEpubBuffer(project);
      await fsp.writeFile(filePath, buffer);
    } else if (format === 'pdf') {
      await writeProjectPdf(project, filePath);
    } else if (format === 'md') {
      await fsp.writeFile(filePath, exporter.buildMarkdown(project), 'utf8');
    } else {
      await fsp.writeFile(filePath, `\uFEFF${exporter.buildTxt(project)}`, 'utf8');
    }
    return { saved: true, path: filePath };
  });

  ipcMain.handle('project:exportBackup', async (_event, id) => {
    const { workspaceRoot } = loadConfig();
    const project = await store.loadProject(workspaceRoot, id);
    const dir = store.projectDir(workspaceRoot, project.id);
    const files = collectProjectFiles(dir);
    const zip = new JSZip();
    for (const file of files) zip.file(file.rel, fs.readFileSync(file.abs));
    zip.file('backup-info.json', JSON.stringify({
      app: APP_NAME,
      appVersion: app.getVersion(),
      projectId: project.id,
      title: project.title,
      exportedAt: new Date().toISOString(),
    }, null, 2));
    const fileTitle = novel.safeFileName(project.title, '未命名作品');
    const result = await dialog.showSaveDialog(getMainWindow(), {
      title: '导出作品备份包',
      defaultPath: path.join(dir, `${fileTitle}-备份.zip`),
      filters: [{ name: '作品备份包', extensions: ['zip'] }],
    });
    if (result.canceled || !result.filePath) return { saved: false };
    let filePath = result.filePath;
    if (path.extname(filePath).toLowerCase() !== '.zip') filePath += '.zip';
    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    await fsp.writeFile(filePath, buffer);
    return { saved: true, path: filePath };
  });

  ipcMain.handle('project:importBackup', async () => {
    const { workspaceRoot } = loadConfig();
    const result = await dialog.showOpenDialog(getMainWindow(), {
      title: '导入作品备份包',
      properties: ['openFile'],
      filters: [{ name: '作品备份包', extensions: ['zip'] }],
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    const project = await importProjectBackupZip(workspaceRoot, result.filePaths[0]);
    return { project, canceled: false };
  });

  ipcMain.handle('project:importNovel', async () => {
    const { workspaceRoot } = loadConfig();
    let filePath = '';
    if (!app.isPackaged && process.env.MOJIAN_NOVEL_IMPORT_FILES) {
      try {
        const parsed = JSON.parse(process.env.MOJIAN_NOVEL_IMPORT_FILES);
        if (Array.isArray(parsed) && parsed[0]) filePath = String(parsed[0]);
      } catch {
        filePath = '';
      }
    }
    if (!filePath) {
      const result = await dialog.showOpenDialog(getMainWindow(), {
        title: '导入已有小说，继续写作',
        properties: ['openFile'],
        filters: [{ name: '小说文件（TXT / Markdown / Word / EPUB / HTML）', extensions: ['txt', 'md', 'markdown', 'docx', 'epub', 'html', 'htm'] }],
      });
      if (result.canceled || !result.filePaths[0]) return { canceled: true };
      filePath = result.filePaths[0];
    }
    const extracted = await importers.extractBookFile(filePath);
    const parts = importers.splitChapters(extracted.text, { format: extracted.format }).filter((p) => p && String(p.content || '').trim());
    if (!parts.length) throw new Error('没有从文件中识别出章节正文。');
    const rawTitle = String(extracted.title || path.basename(filePath).replace(/\.[^.]+$/, '')).replace(/^[《【]|[》】]$/g, '').trim() || '导入作品';
    const created = await store.createProject(workspaceRoot, { title: rawTitle, idea: { logline: '' } });
    const now = new Date().toISOString();
    const chapters = parts.map((part, index) => ({
      id: randomUUID(),
      number: index + 1,
      title: String(part.title || `第${index + 1}章`).replace(/^第\s*[0-9一二三四五六七八九十百千万零两]+\s*[章回节]\s*[：:、.·\-—\s]*/, '').trim() || `第${index + 1}章`,
      outline: '',
      draft: '',
      content: String(part.content || '').trim(),
      summary: '',
      status: 'approved',
      createdAt: now,
      updatedAt: now,
      approvedAt: now,
      review: null,
      toneReview: null,
      history: [],
    }));
    const saved = await store.saveProject(workspaceRoot, { ...created, chapters, updatedAt: now }, { mirror: true, backup: true });
    return { project: { id: saved.id, title: saved.title }, importedChapters: chapters.length, canceled: false };
  });

  ipcMain.handle('script:importChapters', async () => {
    let filePaths = null;
    // 仅开发/自动化测试：通过环境变量直接指定要导入的文件，跳过系统文件选择框
    if (!app.isPackaged && process.env.MOJIAN_SCRIPT_IMPORT_FILES) {
      try {
        const parsed = JSON.parse(process.env.MOJIAN_SCRIPT_IMPORT_FILES);
        if (Array.isArray(parsed)) filePaths = parsed.filter((p) => typeof p === 'string' && p);
      } catch {
        filePaths = null;
      }
    }
    if (!filePaths) {
      const result = await dialog.showOpenDialog(getMainWindow(), {
        title: '导入自定义章节（用于短剧剧本）',
        properties: ['openFile', 'multiSelections'],
        filters: [
          { name: '小说/章节文件（TXT / Markdown / Word / EPUB / HTML）', extensions: ['txt', 'md', 'markdown', 'docx', 'epub', 'html', 'htm'] },
          { name: '所有文件', extensions: ['*'] },
        ],
      });
      if (result.canceled || !result.filePaths.length) return { chapters: [], errors: [], canceled: true };
      filePaths = result.filePaths;
    }
    if (!filePaths.length) return { chapters: [], errors: [], canceled: true };
    const chapters = [];
    const errors = [];
    for (const filePath of filePaths) {
      try {
        const extracted = await importers.extractBookFile(filePath);
        const parts = importers.splitChapters(extracted.text, { format: extracted.format });
        for (const part of parts) {
          if (!part || !String(part.content || '').trim()) continue;
          chapters.push({
            title: part.title || '未命名章节',
            content: part.content,
            sourceFile: path.basename(filePath),
            sourceTitle: extracted.title || '',
            importedAt: new Date().toISOString(),
          });
        }
      } catch (error) {
        errors.push({ file: path.basename(filePath), message: String((error && error.message) || error) });
      }
    }
    return { chapters, errors, canceled: false };
  });

  ipcMain.handle('project:exportScript', async (_event, payload = {}) => {
    const { workspaceRoot } = loadConfig();
    const format = ['txt', 'md', 'docx', 'shots-csv', 'production-csv', 'shots-xlsx', 'production-xlsx'].includes(payload.format) ? payload.format : 'md';
    const project = await store.loadProject(workspaceRoot, payload.id);
    if (!exporter.generatedScriptEpisodes(project).length) {
      throw new Error('还没有生成任何一集的剧本正文，暂时没有可导出的剧本。');
    }
    if ((format === 'shots-csv' || format === 'shots-xlsx') && !exporter.generatedScriptEpisodes(project).some((e) => Array.isArray(e.shots) && e.shots.length)) {
      throw new Error('还没有生成任何分镜/视频提示词。请先在短剧剧本页点击某一集的「生成视频提示词」。');
    }
    const fileTitle = novel.safeFileName(project.title, '未命名作品');
    const filters = {
      txt: [{ name: '文本文件', extensions: ['txt'] }],
      md: [{ name: 'Markdown 文件', extensions: ['md'] }],
      docx: [{ name: 'Word 文档', extensions: ['docx'] }],
      'shots-csv': [{ name: '分镜表 CSV（Excel 可打开）', extensions: ['csv'] }],
      'production-csv': [{ name: '制作表 CSV（Excel 可打开）', extensions: ['csv'] }],
      'shots-xlsx': [{ name: '分镜表 Excel 工作簿', extensions: ['xlsx'] }],
      'production-xlsx': [{ name: '制作表 Excel 工作簿', extensions: ['xlsx'] }],
    };
    const ext = format.endsWith('-csv') ? 'csv' : format.endsWith('-xlsx') ? 'xlsx' : format;
    const suffix = format === 'shots-csv' || format === 'shots-xlsx' ? '分镜表' : format === 'production-csv' || format === 'production-xlsx' ? '制作表' : '短剧剧本';
    const result = await dialog.showSaveDialog(getMainWindow(), {
      title: suffix === '短剧剧本' ? '导出短剧剧本' : `导出${suffix}`,
      defaultPath: path.join(store.projectDir(workspaceRoot, project.id), `${fileTitle}-${suffix}.${ext}`),
      filters: filters[format],
    });
    if (result.canceled || !result.filePath) return { saved: false };
    let filePath = result.filePath;
    if (path.extname(filePath).toLowerCase() !== `.${ext}`) filePath += `.${ext}`;
    if (format === 'shots-csv') {
      await fsp.writeFile(filePath, `\uFEFF${exporter.buildShotCsv(project)}`, 'utf8');
    } else if (format === 'production-csv') {
      await fsp.writeFile(filePath, `\uFEFF${exporter.buildProductionCsv(project)}`, 'utf8');
    } else if (format === 'shots-xlsx') {
      await fsp.writeFile(filePath, await exporter.buildShotXlsxBuffer(project));
    } else if (format === 'production-xlsx') {
      await fsp.writeFile(filePath, await exporter.buildProductionXlsxBuffer(project));
    } else if (format === 'docx') {
      await fsp.writeFile(filePath, await exporter.buildScriptDocxBuffer(project));
    } else if (format === 'md') {
      await fsp.writeFile(filePath, exporter.buildScriptMarkdown(project), 'utf8');
    } else {
      await fsp.writeFile(filePath, `\uFEFF${exporter.buildScriptTxt(project)}`, 'utf8');
    }
    return { saved: true, path: filePath };
  });

  /* ============ 参考书库与经验库 ============ */
  ipcMain.handle('library:list', async () => library.listBooks(libraryRoot()));

  ipcMain.handle('library:import', async () => {
    const root = libraryRoot();
    await fsp.mkdir(root, { recursive: true });
    let filePaths = null;
    // 仅开发/自动化测试：通过环境变量直接指定要导入的文件，跳过系统文件选择框
    if (!app.isPackaged && process.env.MOJIAN_IMPORT_FILES) {
      try {
        const parsed = JSON.parse(process.env.MOJIAN_IMPORT_FILES);
        if (Array.isArray(parsed)) filePaths = parsed.filter((p) => typeof p === 'string' && p);
      } catch {
        filePaths = null;
      }
    }
    if (!filePaths) {
      const result = await dialog.showOpenDialog(getMainWindow(), {
        title: '导入参考小说',
        properties: ['openFile', 'multiSelections'],
        filters: [
          { name: '小说文件（TXT / Markdown / Word / EPUB / HTML）', extensions: ['txt', 'md', 'markdown', 'docx', 'epub', 'html', 'htm'] },
          { name: '所有文件', extensions: ['*'] },
        ],
      });
      if (result.canceled || !result.filePaths.length) return { imported: [], errors: [], canceled: true };
      filePaths = result.filePaths;
    }
    if (!filePaths.length) return { imported: [], errors: [], canceled: true };
    const imported = [];
    const errors = [];
    for (const filePath of filePaths) {
      try {
        const book = await library.importBookFile(root, filePath);
        imported.push(library.summarizeBook(book));
      } catch (error) {
        errors.push({ file: path.basename(filePath), message: String((error && error.message) || error) });
      }
    }
    return { imported, errors, canceled: false };
  });

  ipcMain.handle('library:load', async (_event, id) => library.loadBook(libraryRoot(), id));

  ipcMain.handle('library:readChapter', async (_event, payload = {}) => library.readChapter(libraryRoot(), payload.id, payload.number));

  ipcMain.handle('library:getStyleSample', async (_event, payload = {}) => library.getStyleSample(libraryRoot(), payload.id));

  ipcMain.handle('library:listStyles', async () => library.listStyleProfiles(libraryRoot()));

  ipcMain.handle('library:saveAnalysis', async (_event, payload = {}) => {
    const saved = await library.saveAnalysis(libraryRoot(), payload.id, payload.analysis || {});
    return saved;
  });

  ipcMain.on('library:save-analysis-sync', (event, payload = {}) => {
    try {
      const saved = library.saveAnalysisSync(libraryRoot(), payload.id, payload.analysis || {});
      event.returnValue = { ok: true, updatedAt: saved.analysis.updatedAt };
    } catch (error) {
      event.returnValue = { ok: false, error: String((error && error.message) || error) };
    }
  });

  ipcMain.handle('library:updateMeta', async (_event, payload = {}) => library.updateBookMeta(libraryRoot(), payload.id, { title: payload.title, author: payload.author }));

  ipcMain.handle('library:delete', async (_event, id) => {
    const dir = library.bookDir(libraryRoot(), id);
    if (!fs.existsSync(dir)) throw new Error('参考书不存在或已被移动。');
    await shell.trashItem(dir);
    return { ok: true };
  });

  ipcMain.handle('library:reveal', async (_event, id) => {
    const root = libraryRoot();
    await fsp.mkdir(root, { recursive: true });
    const target = id ? library.bookDir(root, id) : root;
    if (!fs.existsSync(target)) throw new Error('目录不存在。');
    const error = await shell.openPath(target);
    if (error) throw new Error(`无法打开目录：${error}`);
    return { ok: true, path: target };
  });

  ipcMain.handle('ai:chat', async (event, payload = {}) => {
    const cfg = resolveAiConfig(payload.task);
    if (!cfg.apiKey) throw new Error(`还没有配置「${cfg.providerName}」的 API Key。请点击左下角「AI 平台设置」，填入 API Key 并测试连接。`);
    if (!cfg.baseUrl) throw new Error(`「${cfg.providerName}」还没有设置 Base URL。`);
    if (!cfg.model) throw new Error(`「${cfg.providerName}」还没有设置模型名称。`);
    const streamId = String(payload.streamId || randomUUID());
    const controller = new AbortController();
    activeStreams.set(streamId, controller);
    const sender = event.sender;
    try {
      const result = await deepseek.chatStream({
        baseUrl: cfg.baseUrl,
        apiKey: cfg.apiKey,
        model: cfg.model,
        messages: payload.messages,
        temperature: payload.temperature,
        maxTokens: payload.maxTokens !== undefined ? payload.maxTokens : cfg.maxTokens,
        signal: controller.signal,
        onDelta: (delta) => {
          if (!sender.isDestroyed()) sender.send('ai:delta', { streamId, delta });
        },
      });
      return {
        streamId,
        ...result,
        model: result.model || cfg.model,
        providerId: cfg.providerId,
        providerName: cfg.providerName,
        task: cfg.task,
        contextWindow: cfg.contextWindow,
        priceIn: cfg.priceIn,
        priceOut: cfg.priceOut,
      };
    } finally {
      activeStreams.delete(streamId);
    }
  });

  ipcMain.on('ai:abort', (_event, streamId) => {
    const controller = activeStreams.get(String(streamId));
    if (controller) controller.abort();
  });

  ipcMain.handle('app:info', async () => ({
    name: APP_NAME,
    version: app.getVersion(),
    userData: app.getPath('userData'),
    configPath: configFilePath(),
    workspaceRoot: loadConfig().workspaceRoot,
    libraryRoot: libraryRoot(),
    isPackaged: app.isPackaged,
    platform: process.platform,
  }));
}

module.exports = { registerIpc };
