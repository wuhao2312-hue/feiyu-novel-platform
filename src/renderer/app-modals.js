/* ========================================================================
 * 弹窗
 * ===================================================================== */
function handleModalKeydown(event) {
  if (event.key === 'Escape' && state.modal) {
    event.preventDefault();
    state.modal.close();
  }
}

function closeModal() {
  const root = document.getElementById('modal-root');
  const current = state.modal;
  if (root) {
    root.classList.remove('open');
    root.innerHTML = '';
  }
  state.modal = null;
  document.removeEventListener('keydown', handleModalKeydown);
  if (current && typeof current.onClose === 'function') current.onClose();
}

function openModal({ title, body, size = '', onMount, onClose, dismissible = true }) {
  if (state.modal) closeModal();
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-backdrop" data-modal-backdrop>
    <div class="modal ${size}" role="dialog" aria-modal="true">
      <div class="modal-head">
        <h2>${esc(title)}</h2>
        ${dismissible ? '<button type="button" class="icon-btn" data-modal-close aria-label="关闭">✕</button>' : ''}
      </div>
      <div class="modal-body">${body}</div>
    </div>
  </div>`;
  root.classList.add('open');
  state.modal = { root, onClose, close: closeModal };
  if (dismissible) {
    const closeBtn = root.querySelector('[data-modal-close]');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    const backdrop = root.querySelector('[data-modal-backdrop]');
    if (backdrop) {
      backdrop.addEventListener('mousedown', (event) => {
        if (event.target === backdrop) closeModal();
      });
    }
    document.addEventListener('keydown', handleModalKeydown);
  }
  if (typeof onMount === 'function') onMount(root.querySelector('.modal'), closeModal);
}

function confirmDialog({ title, message, confirmText = '确定', cancelText = '取消', danger = false }) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    openModal({
      title,
      size: 'narrow',
      body: `<p class="confirm-text">${esc(message)}</p>
        <div class="modal-actions">
          <button type="button" class="btn ghost" data-cancel>${esc(cancelText)}</button>
          <button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-confirm>${esc(confirmText)}</button>
        </div>`,
      onMount(modal, close) {
        modal.querySelector('[data-cancel]').addEventListener('click', () => {
          finish(false);
          close();
        });
        modal.querySelector('[data-confirm]').addEventListener('click', () => {
          finish(true);
          close();
        });
      },
      onClose() {
        finish(false);
      },
    });
  });
}

async function checkForUpdates(silent = false) {
  if (isAnyBusy()) {
    if (!silent) toast('正在生成内容，请稍后再检查更新。', 'warn');
    return;
  }
  let result;
  try {
    result = await api.updateCheck();
  } catch (error) {
    if (!silent) toast(`检查更新失败：${cleanError(error)}`, 'error');
    return;
  }
  if (!result || !result.ok) {
    if (!silent) toast(`检查更新失败：${(result && result.error) || '未知错误'}`, 'warn');
    return;
  }
  if (!result.available) {
    if (!silent) toast(`当前已是最新版本 v${result.currentVersion}。`, 'ok');
    return;
  }
  const notes = result.manifest && result.manifest.notes ? `\n\n更新说明：\n${result.manifest.notes}` : '';
  const ok = await confirmDialog({
    title: `发现新版本 v${result.latestVersion}`,
    message: `当前版本 v${result.currentVersion}，新版本 v${result.latestVersion}。${notes}\n\n是否现在下载并安装？安装程序会自动替换程序文件并重新启动，作品数据与设置不会丢失。`,
    confirmText: '下载并安装',
    cancelText: '稍后更新',
  });
  if (!ok) return;
  await flushSave().catch(() => {});
  state.busy = `正在下载 v${result.latestVersion} 更新…`;
  render();
  try {
    const installed = await api.updateInstall();
    if (installed && installed.ok) {
      toast(`正在安装 v${installed.version}，软件即将重启…`, 'ok');
    } else {
      state.busy = null;
      render();
      toast(`安装更新失败：${(installed && installed.error) || '未知错误'}`, 'error');
    }
  } catch (error) {
    state.busy = null;
    render();
    toast(`安装更新失败：${cleanError(error)}`, 'error');
  }
}

function openSettings() {
  if (isAnyBusy() || state.library.busy) {
    toast('正在生成或分析内容，请先停止或等待完成后再修改设置。', 'warn');
    return;
  }
  const cfg = state.config || {};
  const providerEntries = Array.isArray(cfg.providers) ? cfg.providers : [];
  const activeId = cfg.provider || (providerEntries[0] && providerEntries[0].id) || 'deepseek';
  const providerOptions = providerEntries.map((p) => `<option value="${esc(p.id)}" ${p.id === activeId ? 'selected' : ''}>${esc(p.name)}${p.hasApiKey ? '（已保存 Key）' : ''}</option>`).join('');
  const activeEntry = providerEntries.find((p) => p.id === activeId) || {
    id: activeId,
    name: cfg.providerName || 'AI 平台',
    baseUrl: cfg.baseUrl || '',
    model: cfg.model || '',
    models: [],
    hint: '',
    hasApiKey: Boolean(cfg.hasApiKey),
    apiKeySource: cfg.apiKeySource,
  };
  const keyPlaceholder = activeEntry.hasApiKey
    ? (activeEntry.apiKeySource === 'env' ? '当前使用环境变量（留空保持不变）' : '已保存 API Key（留空保持不变）')
    : '填写该平台的 API Key';
  const body = `<form id="settings-form" class="settings-grid" autocomplete="off">
    <label class="field">AI 平台
      <select id="set-provider">${providerOptions}</select>
      <span class="field-hint" id="set-provider-hint"></span>
    </label>
    <label class="field">API Key
      <input id="set-api-key" type="password" placeholder="${esc(keyPlaceholder)}" autocomplete="off" spellcheck="false" />
      <span class="field-hint" id="set-key-hint"></span>
    </label>
    <label class="checkbox-row" id="clear-key-row" hidden><input id="set-clear-key" type="checkbox" /> 清除该平台已保存的 API Key</label>
    <div class="settings-row">
      <label class="field">Base URL
        <input id="set-base-url" type="text" value="${esc(activeEntry.baseUrl || '')}" spellcheck="false" />
      </label>
      <label class="field">模型
        <input id="set-model" type="text" list="set-model-list" value="${esc(activeEntry.model || '')}" spellcheck="false" />
        <datalist id="set-model-list"></datalist>
      </label>
    </div>
    <span class="field-hint">支持 DeepSeek、豆包（火山方舟）、Kimi、通义千问、智谱、硅基流动、OpenAI、OpenRouter 及其他 OpenAI 兼容平台；Base URL 与模型名按平台文档填写。密钥只保存在本机，使用系统安全存储加密。</span>
    <div class="settings-row">
      <label class="field">上下文窗口（tokens）
        <input id="set-context-window" type="number" min="0" max="2000000" step="1" value="${Number(activeEntry.contextWindow) || 32768}" />
      </label>
      <label class="field">输入价格（元 / 百万 tokens）
        <input id="set-price-in" type="number" min="0" step="0.0001" value="${Number(activeEntry.priceIn) || 0}" />
      </label>
    </div>
    <div class="settings-row">
      <label class="field">输出价格（元 / 百万 tokens）
        <input id="set-price-out" type="number" min="0" step="0.0001" value="${Number(activeEntry.priceOut) || 0}" />
      </label>
    </div>
    <span class="field-hint">上下文窗口用于自动预算与裁剪，0 表示使用默认 32768；不同模型窗口不同，请按平台文档填写。价格填 0 时只统计 Token，不估算费用。Token 用量在没有返回 usage 时按字数估算。</span>
    <div class="settings-row">
      <label class="field">单次输出上限（tokens）
        <input id="set-max-tokens" type="number" min="0" max="200000" step="1" value="${Number(cfg.maxTokens) || 0}" />
      </label>
      <label class="field">界面主题
        <select id="set-theme">
          <option value="dark" ${cfg.theme !== 'light' ? 'selected' : ''}>深色</option>
          <option value="light" ${cfg.theme === 'light' ? 'selected' : ''}>浅色</option>
        </select>
      </label>
    </div>
    <span class="field-hint">单次输出上限填 0 表示不传限制，由模型默认值决定。正文不设字数上限；若达到模型单次输出上限，可在本章点「继续写」接着写。</span>
    <label class="field">作品根目录
      <div class="settings-row" style="align-items:center">
        <input id="set-workspace" type="text" value="${esc(cfg.workspaceRoot || '')}" spellcheck="false" />
        <button type="button" class="btn small" id="set-pick-workspace">浏览…</button>
      </div>
    </label>
    <label class="field">软件更新源（可选）
      <input id="set-update-feed" type="text" value="${esc(cfg.updateFeed || '')}" placeholder="留空则读取安装目录旁 updates/manifest.json" spellcheck="false" />
    </label>
    <span class="field-hint">当前版本 v${esc(cfg.appVersion || '')}。支持 https 更新清单或本机 manifest.json；修改后请先保存，再点击下方的「检查更新」。更新会保留作品数据与 AI 设置。</span>
    <div class="settings-row" style="align-items:center">
      <span class="field-hint" id="update-check-hint" style="flex:1">尚未检查更新</span>
      <button type="button" class="btn small" id="check-update-btn">检查更新</button>
    </div>
    <div class="test-status" id="test-status"></div>
    <div class="modal-actions">
      <button type="button" class="btn" id="test-connection-btn">测试连接</button>
      <span class="spacer"></span>
      <button type="button" class="btn ghost" id="settings-cancel">取消</button>
      <button type="submit" class="btn primary">保存</button>
    </div>
  </form>`;

  openModal({
    title: 'AI 平台设置',
    body,
    size: 'wide',
    onMount(modal, close) {
      const statusEl = modal.querySelector('#test-status');
      const setStatus = (text, cls) => {
        statusEl.textContent = text;
        statusEl.className = `test-status ${cls || ''}`.trim();
      };
      const entries = new Map(providerEntries.map((p) => [p.id, p]));
      const providerSelect = modal.querySelector('#set-provider');
      const keyInput = modal.querySelector('#set-api-key');
      const clearRow = modal.querySelector('#clear-key-row');
      const clearInput = modal.querySelector('#set-clear-key');
      const hintEl = modal.querySelector('#set-provider-hint');
      const keyHintEl = modal.querySelector('#set-key-hint');
      const baseEl = modal.querySelector('#set-base-url');
      const modelEl = modal.querySelector('#set-model');
      const datalist = modal.querySelector('#set-model-list');
      const contextWindowEl = modal.querySelector('#set-context-window');
      const priceInEl = modal.querySelector('#set-price-in');
      const priceOutEl = modal.querySelector('#set-price-out');

      const applyProvider = (id) => {
        const entry = entries.get(id) || { id, name: id, baseUrl: '', model: '', models: [], hint: '', hasApiKey: false, apiKeySource: 'none' };
        hintEl.textContent = entry.hint || '';
        baseEl.value = entry.baseUrl || '';
        modelEl.value = entry.model || '';
        contextWindowEl.value = Number(entry.contextWindow) || 32768;
        priceInEl.value = Number(entry.priceIn) || 0;
        priceOutEl.value = Number(entry.priceOut) || 0;
        keyInput.value = '';
        clearInput.checked = false;
        if (entry.hasApiKey) {
          keyInput.placeholder = entry.apiKeySource === 'env' ? '当前使用环境变量（留空保持不变）' : '已保存 API Key（留空保持不变）';
          keyHintEl.textContent = entry.apiKeySource === 'env'
            ? '当前 Key 来自环境变量；也可以输入新的 Key 覆盖保存。'
            : '该平台密钥已加密保存在本机；留空表示不修改。';
          clearRow.hidden = false;
        } else {
          keyInput.placeholder = '填写该平台的 API Key';
          keyHintEl.textContent = '密钥只保存在本机，通过系统安全存储加密，仅用于直接调用该平台。';
          clearRow.hidden = true;
        }
        datalist.innerHTML = (entry.models || []).map((m) => `<option value="${esc(m)}"></option>`).join('');
        setStatus('', '');
      };

      applyProvider(providerSelect.value);
      providerSelect.addEventListener('change', () => applyProvider(providerSelect.value));

      modal.querySelector('#set-pick-workspace').addEventListener('click', async () => {
        try {
          const dir = await api.pickWorkspace();
          if (dir) modal.querySelector('#set-workspace').value = dir;
        } catch (error) {
          toast(cleanError(error), 'error');
        }
      });

      modal.querySelector('#test-connection-btn').addEventListener('click', async () => {
        const btn = modal.querySelector('#test-connection-btn');
        const payload = {
          providerId: providerSelect.value,
          baseUrl: baseEl.value.trim(),
          model: modelEl.value.trim(),
          apiKey: keyInput.value.trim(),
        };
        setStatus('正在测试连接…', 'wait');
        btn.disabled = true;
        try {
          const res = await api.testConnection(payload);
          setStatus(res.message || '连接成功', 'ok');
        } catch (error) {
          setStatus(cleanError(error), 'err');
        } finally {
          btn.disabled = false;
        }
      });

      modal.querySelector('#check-update-btn').addEventListener('click', async () => {
        const hint = modal.querySelector('#update-check-hint');
        hint.textContent = '正在检查更新…';
        try {
          const result = await api.updateCheck();
          if (!result || !result.ok) {
            hint.textContent = `检查失败：${(result && result.error) || '未知错误'}`;
            return;
          }
          if (!result.available) {
            hint.textContent = `当前已是最新版本 v${result.currentVersion}`;
            toast(`当前已是最新版本 v${result.currentVersion}。`, 'ok');
            return;
          }
          hint.textContent = `发现新版本 v${result.latestVersion}`;
          await checkForUpdates(false);
        } catch (error) {
          hint.textContent = `检查失败：${cleanError(error)}`;
        }
      });

      modal.querySelector('#settings-cancel').addEventListener('click', close);

      modal.querySelector('#settings-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const providerId = providerSelect.value;
        const key = keyInput.value.trim();
        const clearKey = clearInput.checked && !clearRow.hidden;
        const patch = {
          providerId,
          baseUrl: baseEl.value.trim(),
          model: modelEl.value.trim(),
          contextWindow: Number(modal.querySelector('#set-context-window').value) || 0,
          priceIn: Number(modal.querySelector('#set-price-in').value) || 0,
          priceOut: Number(modal.querySelector('#set-price-out').value) || 0,
          maxTokens: Number(modal.querySelector('#set-max-tokens').value) || 0,
          theme: modal.querySelector('#set-theme').value,
          workspaceRoot: modal.querySelector('#set-workspace').value.trim(),
          updateFeed: String(modal.querySelector('#set-update-feed')?.value || '').trim(),
        };
        if (key) patch.apiKey = key;
        else if (clearKey) patch.clearApiKey = true;
        const oldRoot = state.config ? state.config.workspaceRoot : '';
        const saveBtn = modal.querySelector('button[type="submit"]');
        saveBtn.disabled = true;
        try {
          // 根目录与平台切换前，先把当前作品与写作语气修改保存到旧目录
          await flushSave().catch(() => {});
          if (state.library.book) await saveStyleProfileNow().catch(() => {});
          const saved = await api.saveConfig(patch);
          const rootChanged = oldRoot && saved.workspaceRoot !== oldRoot;
          state.config = saved;
          applyTheme(saved.theme);
          close();
          state.info = await api.getAppInfo();
          if (rootChanged) {
            state.project = null;
            state.selectedChapterId = null;
            state.stream = null;
            state.busy = null;
            state.view = 'outline';
            state.section = 'write';
            state.library.activeBookId = null;
            state.library.book = null;
            state.library.previewChapter = null;
            state.library.previewLoading = false;
            state.library.tab = 'style';
            state.library.books = [];
            state.library.progress = null;
            state.library.busy = false;
            const [projects, books, styles] = await Promise.all([api.listProjects(), api.libraryList(), api.libraryListStyles()]);
            state.projects = projects;
            state.library.books = Array.isArray(books) ? books : [];
            state.styleProfiles = Array.isArray(styles) ? styles : [];
            state.creating = state.projects.length === 0;
            if (state.projects.length) await loadProjectById(state.projects[0].id, { initial: true });
            render();
            toast('设置已保存，作品根目录与参考书库已切换。', 'ok');
          } else {
            const [projects, books, styles] = await Promise.all([api.listProjects(), api.libraryList(), api.libraryListStyles()]);
            state.projects = projects;
            state.library.books = Array.isArray(books) ? books : [];
            state.styleProfiles = Array.isArray(styles) ? styles : [];
            render();
            toast('设置已保存。', 'ok');
          }
        } catch (error) {
          toast(cleanError(error), 'error');
          saveBtn.disabled = false;
        }
      });
    },
  });
}
