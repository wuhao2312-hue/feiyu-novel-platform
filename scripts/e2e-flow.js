(async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const $ = (selector) => document.querySelector(selector);
  const waitFor = async (fn, label, timeout = 25000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      let value = false;
      try { value = fn(); } catch { value = false; }
      if (value) return value;
      await wait(80);
    }
    throw new Error(`等待超时：${label}`);
  };
  const click = (selector) => {
    const el = $(selector);
    if (!el) throw new Error(`找不到元素：${selector}`);
    if (el.disabled) throw new Error(`按钮不可用：${selector}`);
    el.click();
  };
  const setVal = (selector, value) => {
    const el = $(selector);
    if (!el) throw new Error(`找不到输入框：${selector}`);
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };

  try {
    // 1. 新建作品
    await waitFor(() => $('#create-form'), '新建作品表单');
    setVal('#cf-title', '午夜书店·E2E');
    setVal('#cf-genre', '都市奇幻');
    setVal('#cf-logline', '一名被裁员的程序员继承了一座只在午夜营业的旧书店。');
    setVal('#cf-protagonist', '林默，27 岁，谨慎、嘴硬心软。');
    setVal('#cf-world', '现代都市，书店里的书对应真实人生。');
    $('#create-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await waitFor(() => $('#outline-editor'), '作品创建后的大纲页', 10000);

    // 2. AI 草拟大纲并流式显示
    await waitFor(() => {
      const b = $('[data-action="generate-outline"]');
      return b && !b.disabled;
    }, '「AI 草拟大纲」按钮可用');
    click('[data-action="generate-outline"]');
    await waitFor(() => {
      const ta = $('#outline-editor');
      return ta && ta.value.includes('MOCK_OUTLINE_MARKER') && !$('[data-action="stop-ai"]');
    }, '大纲流式生成完成', 30000);
    const outlineText = $('#outline-editor').value;

    // 3. 使用者确认大纲后才进入章节创作
    await waitFor(() => {
      const b = $('[data-action="confirm-outline"]');
      return b && !b.disabled;
    }, '确认大纲按钮可用');
    click('[data-action="confirm-outline"]');
    await waitFor(() => $('#modal-root [data-confirm]'), '确认大纲弹窗');
    click('#modal-root [data-confirm]');
    await waitFor(() => $('[data-action="start-next-chapter"]'), '开始第 1 章按钮', 10000);

    // 4. 开始第 1 章 → AI 生成细纲 → 生成正文
    click('[data-action="start-next-chapter"]');
    await waitFor(() => $('#chapter-outline-input'), '章节工作区');
    await waitFor(() => {
      const b = $('[data-action="gen-chapter-outline"]');
      return b && !b.disabled;
    }, '生成细纲按钮可用');
    click('[data-action="gen-chapter-outline"]');
    await waitFor(() => {
      const ta = $('#chapter-outline-input');
      const title = $('#chapter-title-input');
      return ta && ta.value.includes('MOCK_CHAPTER_OUTLINE_MARKER') && title && title.value === '午夜来客' && !$('[data-action="stop-ai"]');
    }, '本章细纲生成完成', 30000);

    await waitFor(() => {
      const b = $('[data-action="gen-draft"]');
      return b && !b.disabled;
    }, '生成正文按钮可用');
    click('[data-action="gen-draft"]');
    await waitFor(() => {
      const ta = $('#draft-input');
      return ta && ta.value.includes('MOCK_DRAFT_MARKER') && !$('[data-action="stop-ai"]');
    }, '正文草稿生成完成', 30000);
    await waitFor(() => {
      const b = $('[data-action="approve-chapter"]');
      return b && !b.disabled;
    }, '批准按钮可用');

    // 5. 一章一审批：未批准时不能出现开始下一章
    const nextBeforeApprove = Boolean($('[data-action="start-next-chapter"]'));
    const chapterListBefore = document.querySelectorAll('[data-chapter-id]').length;

    // 6. 同一章内续写（不设字数上限；达到单次输出上限时可继续）
    await waitFor(() => {
      const b = $('[data-action="continue-draft"]');
      return b && !b.disabled;
    }, '续写按钮可用');
    click('[data-action="continue-draft"]');
    await waitFor(() => {
      const ta = $('#draft-input');
      return ta && ta.value.includes('MOCK_CONTINUE_MARKER') && !$('[data-action="stop-ai"]');
    }, '续写完成', 30000);
    await waitFor(() => {
      const b = $('[data-action="approve-chapter"]');
      return b && !b.disabled;
    }, '续写后批准按钮可用');

    // 7. 批准本章 → 生成摘要与前情提要
    click('[data-action="approve-chapter"]');
    await waitFor(() => $('#modal-root [data-confirm]'), '批准本章弹窗');
    click('#modal-root [data-confirm]');
    await waitFor(() => $('.reader-body') && $('.reader-body').textContent.includes('MOCK_DRAFT_MARKER'), '批准后阅读视图', 20000);
    await waitFor(() => !$('.busy-overlay'), '摘要与前情提要生成完成', 30000);
    await waitFor(() => $('.summary-card') && $('.summary-card').textContent.includes('MOCK_SUMMARY_MARKER'), '本章摘要已显示', 10000);
    await waitFor(() => $('[data-action="start-next-chapter"]'), '开始第 2 章按钮', 10000);

    const readerBody = $('.reader-body').textContent;
    const nextBtn = $('[data-action="start-next-chapter"]');
    const result = {
      ok: true,
      outlineContainsMarker: outlineText.includes('MOCK_OUTLINE_MARKER'),
      outlineConfirmedBadge: Boolean(document.querySelector('.pill.confirmed')),
      startNextButtonBeforeApprove: nextBeforeApprove,
      chapterListCountBeforeApprove: chapterListBefore,
      readerHasDraft: readerBody.includes('MOCK_DRAFT_MARKER'),
      readerHasContinuation: readerBody.includes('MOCK_CONTINUE_MARKER'),
      chapterTitle: (document.querySelector('.reader-title') || {}).textContent || '',
      summaryHasMarker: ($('.summary-card') || {}).textContent.includes('MOCK_SUMMARY_MARKER'),
      nextButtonText: nextBtn ? nextBtn.textContent.trim() : '',
      chapterListCountAfterApprove: document.querySelectorAll('[data-chapter-id]').length,
      saveStatus: ($('#save-status') || {}).textContent || '',
    };
    if (result.startNextButtonBeforeApprove) throw new Error('未批准本章时不应出现开始下一章按钮');
    if (result.chapterListCountBeforeApprove !== 1) throw new Error('批准前章节列表应为 1 章');
    if (!result.outlineConfirmedBadge) throw new Error('大纲确认状态徽标未出现');
    if (!result.readerHasDraft) throw new Error('批准后的正文未包含草稿内容');
    if (!result.readerHasContinuation) throw new Error('批准后的正文未包含续写内容');
    if (result.chapterListCountAfterApprove !== 1) throw new Error('批准后不应自动创建第 2 章');
    if (!result.nextButtonText.includes('开始第 2 章')) throw new Error('没有出现开始第 2 章按钮');

    // 8. 记忆库：批准第 1 章后应生成待确认的记忆更新
    click('[data-view-tab="memory"]');
    await waitFor(() => {
      const ta = document.querySelector('#memory-pending-editor');
      return ta && ta.value.includes('MOCK_MEMORY_MARKER');
    }, '记忆库待确认更新', 15000);
    click('[data-action="accept-memory-pending"]');
    await waitFor(() => {
      const ta = document.querySelector('#memory-editor');
      return ta && ta.value.includes('MOCK_MEMORY_MARKER') && !document.querySelector('#memory-pending-editor');
    }, '记忆库更新已采纳', 15000);

    // 9. 拆书学习：导入参考小说 → 只读前 10 章 → 只学写作语气
    click('#nav-library-btn');
    await waitFor(() => document.querySelector('.library-view'), '拆书学习页面');
    click('#import-book-btn');
    await waitFor(() => {
      const h = document.querySelector('.project-title-row h1');
      return h && h.textContent === 'MOCK_IMPORTED_BOOK';
    }, '参考书导入并打开', 30000);
    await waitFor(() => {
      const b = document.querySelector('[data-action="learn-style"]');
      return b && !b.disabled;
    }, '学习写作语气按钮可用');
    click('[data-action="learn-style"]');
    await waitFor(() => document.querySelector('#modal-root [data-confirm]'), '学习写作语气确认弹窗');
    click('#modal-root [data-confirm]');
    await waitFor(() => {
      const h = document.querySelector('.project-title-row h1');
      const status = document.querySelector('.project-title-row .pill.confirmed');
      const ta = document.querySelector('#style-prompt-editor');
      return h && h.textContent === 'MOCK_IMPORTED_BOOK'
        && status && status.textContent.includes('已学习语气')
        && ta && ta.value.includes('MOCK_STYLE_PROMPT_MARKER')
        && !document.querySelector('.library-progress');
    }, '写作语气学习完成', 60000);

    // 10. 回到创作：把学到的写作语气应用到当前作品
    click('#nav-write-btn');
    await waitFor(() => {
      const h = document.querySelector('.project-title-row h1');
      return h && h.textContent === '午夜书店·E2E';
    }, '回到小说创作', 10000);
    click('[data-action="open-style-selector"]');
    await waitFor(() => document.querySelector('.style-ref-check'), '写作语气选择弹窗');
    const styleCheck = document.querySelector('.style-ref-check');
    if (!styleCheck.checked) styleCheck.click();
    document.querySelector('#style-selector-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await waitFor(() => !document.querySelector('#modal-root.open') && (document.querySelector('.project-sub') || {}).textContent.includes('写作语气参考'), '写作语气已应用到作品', 10000);

    // 11. 第 2 章：细纲、正文、续写、审稿、历史版本与写前简报
    click('[data-view-tab="chapters"]');
    await waitFor(() => document.querySelector('[data-action="start-next-chapter"]'), '开始第 2 章按钮', 10000);
    click('[data-action="start-next-chapter"]');
    await waitFor(() => document.querySelector('#chapter-outline-input'), '第 2 章工作区');
    await waitFor(() => {
      const b = document.querySelector('[data-action="gen-chapter-outline"]');
      return b && !b.disabled;
    }, '第 2 章生成细纲按钮可用');
    click('[data-action="gen-chapter-outline"]');
    await waitFor(() => {
      const ta = document.querySelector('#chapter-outline-input');
      const title = document.querySelector('#chapter-title-input');
      return ta && ta.value.includes('MOCK_CHAPTER_OUTLINE_MARKER') && title && title.value === '午夜来客' && !document.querySelector('[data-action="stop-ai"]');
    }, '第 2 章细纲生成完成', 30000);

    await waitFor(() => {
      const b = document.querySelector('[data-action="gen-draft"]');
      return b && !b.disabled;
    }, '第 2 章生成正文按钮可用');
    click('[data-action="gen-draft"]');
    await waitFor(() => {
      const ta = document.querySelector('#draft-input');
      return ta && ta.value.includes('MOCK_DRAFT_MARKER') && !document.querySelector('[data-action="stop-ai"]');
    }, '第 2 章正文草稿生成完成', 30000);
    await waitFor(() => {
      const b = document.querySelector('[data-action="continue-draft"]');
      return b && !b.disabled;
    }, '第 2 章续写按钮可用');
    click('[data-action="continue-draft"]');
    await waitFor(() => {
      const ta = document.querySelector('#draft-input');
      return ta && ta.value.includes('MOCK_CONTINUE_MARKER') && !document.querySelector('[data-action="stop-ai"]');
    }, '第 2 章续写完成', 30000);

    await waitFor(() => {
      const b = document.querySelector('[data-action="chapter-history"]');
      return b && !b.disabled;
    }, '历史版本按钮可用', 10000);
    click('[data-action="chapter-history"]');
    await waitFor(() => {
      const item = document.querySelector('#modal-root .history-item');
      return item && item.textContent.includes('续写前');
    }, '历史草稿弹窗', 10000);
    click('#modal-root #history-close');
    await waitFor(() => !document.querySelector('#modal-root.open'), '关闭历史草稿弹窗', 10000);

    click('[data-action="review-chapter"]');
    await waitFor(() => {
      const card = document.querySelector('.review-card');
      return card && card.textContent.includes('MOCK_REVIEW_ISSUE') && !document.querySelector('.busy-overlay');
    }, 'AI 审稿结果', 30000);
    click('[data-action="tone-review-chapter"]');
    await waitFor(() => {
      const card = document.querySelector('.tone-card');
      return card && card.textContent.includes('MOCK_TONE_PROBLEM') && !document.querySelector('.busy-overlay');
    }, 'AI 腔检测结果', 30000);
    click('[data-action="apply-review-issue"][data-review-kind="review"][data-issue-index="0"]');
    await waitFor(() => {
      const ta = document.querySelector('#draft-input');
      return ta && ta.value.includes('午夜零点') && !document.querySelector('.review-card') && !document.querySelector('.busy-overlay');
    }, '审稿建议局部修改', 30000);
    click('[data-action="review-chapter"]');
    await waitFor(() => {
      const card = document.querySelector('.review-card');
      return card && card.textContent.includes('MOCK_REVIEW_ISSUE') && !document.querySelector('.busy-overlay');
    }, '重新审稿结果', 30000);

    click('[data-action="prewrite-briefing"]');
    await waitFor(() => {
      const pre = document.querySelector('#modal-root .briefing-pre');
      return pre && pre.textContent.includes('MOCK_MEMORY_MARKER')
        && pre.textContent.includes('MOCK_STYLE_PROMPT_MARKER')
        && pre.textContent.includes('写作语气要求')
        && document.querySelector('#modal-root .context-usage');
    }, '写前简报包含记忆库、写作语气与上下文预算', 10000);
    click('#modal-root #briefing-close');
    await waitFor(() => !document.querySelector('#modal-root.open'), '关闭写前简报', 10000);

    click('[data-action="chapter-options"]');
    await waitFor(() => {
      const modal = document.querySelector('#modal-root.open');
      return modal && modal.textContent.includes('MOCK_OPTION_OUTLINE_1') && modal.querySelectorAll('.option-card').length >= 3;
    }, '本章多方案弹窗', 30000);
    click('#modal-root #options-close');
    await waitFor(() => !document.querySelector('#modal-root.open'), '关闭多方案弹窗', 10000);

    click('[data-action="book-audit"]');
    await waitFor(() => document.querySelector('#modal-root [data-confirm]'), '全书体检确认弹窗', 10000);
    click('#modal-root [data-confirm]');
    await waitFor(() => {
      const modal = document.querySelector('#modal-root.open');
      return modal && modal.textContent.includes('MOCK_AUDIT_PROBLEM');
    }, '全书体检报告', 30000);
    click('#modal-root #audit-close');
    await waitFor(() => !document.querySelector('#modal-root.open') && !document.querySelector('.busy-overlay'), '关闭全书体检报告', 10000);

    await waitFor(() => document.querySelector('.chapters-side .chat-card #chat-input') && document.querySelector('[data-chat-setting="scope"]'), '章节创作页左侧的 AI 共创区', 10000);
    click('[data-action="chat-quick"]');
    await waitFor(() => {
      const reply = document.querySelector('.chat-msg.assistant');
      return reply && reply.textContent.includes('MOCK_CHAT_REPLY') && !document.querySelector('.busy-overlay');
    }, 'AI 共创对话回复', 30000);
    click('.chat-msg.assistant [data-action="chat-save"][data-target="note"]');
    await waitFor(() => {
      const input = document.querySelector('#note-content-input');
      return input && input.value.includes('MOCK_CHAT_REPLY');
    }, '灵感笔记编辑弹窗', 10000);
    click('#note-form button[type="submit"]');
    await waitFor(() => !document.querySelector('#modal-root.open'), '保存灵感笔记', 10000);
    click('[data-action="open-notes"]');
    await waitFor(() => {
      const modal = document.querySelector('#modal-root.open');
      return modal && modal.querySelector('.note-item') && modal.textContent.includes('MOCK_CHAT_REPLY');
    }, '灵感笔记列表', 10000);
    click('#notes-close');
    await waitFor(() => !document.querySelector('#modal-root.open'), '关闭灵感笔记', 10000);
    click('.chat-msg.assistant [data-action="chat-save"][data-target="memory"]');
    click('[data-view-tab="memory"]');
    await waitFor(() => {
      const ta = document.querySelector('#memory-editor');
      return ta && ta.value.includes('MOCK_CHAT_REPLY');
    }, 'AI 共创内容存入记忆库', 15000);
    click('[data-action="gen-voice-cards"]');
    await waitFor(() => {
      const box = document.querySelector('.memory-pending-card');
      return box && box.textContent.includes('MOCK_VOICE_CARD');
    }, '人物口吻卡生成', 30000);
    click('[data-action="accept-memory-pending"]');
    await waitFor(() => {
      const page = document.querySelector('.memory-card');
      return page && page.textContent.includes('MOCK_VOICE_CARD') && !document.querySelector('.memory-pending-card');
    }, '人物口吻卡采纳', 15000);
    click('[data-action="edit-memory-card"][data-kind="characters"]');
    await waitFor(() => document.querySelector('[data-memory-field="status"]') && document.querySelector('#memory-card-form'), '记忆卡编辑弹窗', 10000);
    document.querySelector('[data-memory-field="status"]').value = 'E2E_EDIT_CHARACTER_STATUS';
    click('#memory-card-form button[type="submit"]');
    await waitFor(() => !document.querySelector('#modal-root.open') && document.querySelector('.memory-card').textContent.includes('E2E_EDIT_CHARACTER_STATUS'), '保存人物卡编辑', 10000);
    click('[data-action="open-memory-history"]');
    await waitFor(() => document.querySelector('#modal-root.open .history-item'), '记忆历史弹窗', 10000);
    click('#memory-history-close');
    await waitFor(() => !document.querySelector('#modal-root.open'), '关闭记忆历史', 10000);
    click('[data-action="edit-memory-card"][data-kind="foreshadowing"]');
    await waitFor(() => {
      const sel = document.querySelector('[data-memory-field="status"]');
      return sel && sel.tagName === 'SELECT' && sel.querySelector('option[value="archived"]');
    }, '伏笔卡编辑弹窗', 10000);
    document.querySelector('[data-memory-field="status"]').value = 'archived';
    click('#memory-card-form button[type="submit"]');
    await waitFor(() => !document.querySelector('#modal-root.open') && document.querySelector('.memory-card').textContent.includes('已归档'), '归档伏笔卡', 10000);
    click('#usage-btn');
    await waitFor(() => {
      const modal = document.querySelector('#modal-root.open');
      return modal && modal.textContent.includes('历史累计调用') && modal.textContent.includes('Token 合计') && document.querySelector('#usage-export');
    }, 'Token 用量统计弹窗', 10000);
    click('#usage-close');
    await waitFor(() => !document.querySelector('#modal-root.open'), '关闭用量统计弹窗', 10000);
    click('[data-view-tab="chapters"]');
    await waitFor(() => document.querySelector('#chapter-outline-input'), '返回章节页', 15000);
    click('[data-action="toggle-chapter-list"]');
    await waitFor(() => {
      const card = document.querySelector('.chapter-list-card.collapsed');
      return card && card.querySelector('.chapter-collapsed-note') && !card.querySelector('.chapter-list') && document.querySelector('.chapters-side .chat-card');
    }, '章节列表折叠', 10000);
    click('[data-action="toggle-chapter-list"]');
    await waitFor(() => document.querySelector('.chapter-list') && !document.querySelector('.chapter-list-card.collapsed'), '章节列表展开', 10000);
    const filterSelect = document.querySelector('#chapter-filter');
    filterSelect.value = 'approved';
    filterSelect.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => document.querySelectorAll('.chapter-item:not(.hidden)').length === 1, '章节筛选：已批准', 10000);
    const searchInput = document.querySelector('#chapter-search-input');
    searchInput.value = '不存在的章节';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    await waitFor(() => document.querySelectorAll('.chapter-item:not(.hidden)').length === 0 && !document.querySelector('#chapter-filter-empty').hidden, '章节搜索无结果', 10000);
    searchInput.value = '';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    filterSelect.value = 'all';
    filterSelect.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => document.querySelectorAll('.chapter-item:not(.hidden)').length === 2, '章节搜索筛选重置', 10000);

    // 12. 剧本转换：导入自定义章节 + 把已批准章节一键转成短剧剧本
    click('[data-view-tab="script"]');
    await waitFor(() => document.querySelector('#script-episode-count'), '短剧剧本页');
    click('[data-action="import-script-chapters"]');
    await waitFor(() => {
      const customs = Array.from(document.querySelectorAll('.script-custom-item'));
      return customs.length >= 2 && customs.some((c) => c.textContent.includes('雨夜来客'));
    }, '自定义章节导入', 15000);
    await waitFor(() => {
      const c1 = document.querySelector('input[data-script-source="C1"]');
      return c1 && c1.checked;
    }, '自定义章节自动勾选', 10000);
    const customChapterCount = document.querySelectorAll('.script-custom-item').length;
    click('[data-action="toggle-script-custom-selection"]');
    await waitFor(() => {
      const c1 = document.querySelector('input[data-script-source="C1"]');
      const c2 = document.querySelector('input[data-script-source="C2"]');
      const approved1 = document.querySelector('input[data-script-source="1"]');
      return c1 && !c1.checked && c2 && !c2.checked && approved1 && approved1.checked;
    }, '自定义章节一键取消勾选', 10000);
    click('[data-action="toggle-script-custom-selection"]');
    await waitFor(() => {
      const c1 = document.querySelector('input[data-script-source="C1"]');
      const c2 = document.querySelector('input[data-script-source="C2"]');
      return c1 && c1.checked && c2 && c2.checked;
    }, '自定义章节重新全选', 10000);
    click('[data-action="auto-script"]');
    await waitFor(() => document.querySelector('#modal-root [data-confirm]'), '一键转换剧本确认弹窗');
    click('#modal-root [data-confirm]');
    await waitFor(() => {
      const ta = document.querySelector('[data-script-episode-content="1"]');
      return ta && ta.value.includes('MOCK_SCRIPT_MARKER') && !document.querySelector('.script-progress');
    }, '短剧剧本生成完成', 60000);
    const scriptEpisodeTitle = (document.querySelector('[data-script-episode-title="1"]') || {}).value || '';
    const scriptEpisodeEyebrow = (document.querySelector('[data-script-episode="1"] .eyebrow') || {}).textContent || '';
    const scriptEpisodeUsesCustom = scriptEpisodeEyebrow.includes('自定义章节 C1');
    click('[data-action="generate-episode-shots"][data-episode="1"]');
    await waitFor(() => {
      const item = document.querySelector('.script-shot-item');
      return item && item.textContent.includes('MOCK_SHOT_VISUAL_1') && !document.querySelector('.script-progress');
    }, '短剧分镜与视频提示词', 30000);
    const scriptShotCount = document.querySelectorAll('.script-shot-item').length;
    click('[data-action="edit-episode-shot"]');
    await waitFor(() => document.querySelector('#shot-form [data-shot-field="visual"]'), '分镜编辑弹窗', 10000);
    document.querySelector('#shot-form [data-shot-field="visual"]').value = 'MOCK_SHOT_EDITED';
    click('#shot-form button[type="submit"]');
    await waitFor(() => !document.querySelector('#modal-root.open') && document.querySelector('.script-shot-item') && document.querySelector('.script-shot-item').textContent.includes('MOCK_SHOT_EDITED'), '保存分镜编辑', 10000);

    // 12.5 作品子选项折叠 / 展开
    click('.project-item.active');
    await waitFor(() => !document.querySelector('.project-subnav'), '作品子选项折叠', 10000);
    click('.project-item.active');
    await waitFor(() => document.querySelector('.project-subnav') && document.querySelector('[data-view-tab="export"]'), '作品子选项展开', 10000);

    // 13. 自动备份列表
    click('[data-view-tab="export"]');
    await waitFor(() => document.querySelectorAll('.backup-item').length >= 1, '自动备份列表', 15000);
    click('[data-action="open-book-packaging"]');
    await waitFor(() => {
      const modal = document.querySelector('#modal-root.open');
      return modal && modal.textContent.includes('MOCK_PACK_TITLE') && modal.querySelector('#packaging-save-note');
    }, 'AI 作品包装', 30000);
    click('#packaging-save-note');
    await waitFor(() => !document.querySelector('.busy-overlay'), '保存作品包装到灵感笔记', 10000);
    click('#packaging-close');
    await waitFor(() => !document.querySelector('#modal-root.open'), '关闭作品包装', 10000);

    // 14. AI 平台设置：切换到豆包（火山方舟）并保存到 mock 接口，验证多平台配置
    click('#settings-btn');
    await waitFor(() => document.querySelector('#set-provider'), 'AI 平台设置弹窗');
    const providerOptions = Array.from(document.querySelectorAll('#set-provider option')).map((o) => o.textContent).join('|');
    const originalBaseUrl = document.querySelector('#set-base-url').value;
    const providerSelect = document.querySelector('#set-provider');
    providerSelect.value = 'doubao';
    providerSelect.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => {
      const base = document.querySelector('#set-base-url');
      return base && base.value.includes('ark.cn-beijing.volces.com');
    }, '豆包平台预设', 10000);
    const doubaoPresetBaseUrl = document.querySelector('#set-base-url').value;
    document.querySelector('#set-base-url').value = originalBaseUrl;
    document.querySelector('#set-model').value = 'doubao-test';
    document.querySelector('#set-api-key').value = 'doubao-test-key';
    document.querySelector('#set-context-window').value = '28000';
    document.querySelector('#set-price-in').value = '2';
    document.querySelector('#set-price-out').value = '8';
    document.querySelector('#settings-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await waitFor(() => {
      const status = document.querySelector('#api-status');
      return !document.querySelector('#modal-root.open') && status && status.textContent.includes('豆包');
    }, '豆包平台配置已保存', 30000);
    const doubaoBaseUrl = doubaoPresetBaseUrl;

    result.memory = {
      pendingAccepted: true,
      memoryHasMarker: true,
    };
    result.library = {
      importedTitle: 'MOCK_IMPORTED_BOOK',
      stylePromptHasMarker: true,
      styleAppliedToProject: true,
    };
    result.chapter2 = {
      outlineGenerated: true,
      draftGenerated: true,
      continued: true,
      historyHasContinueSnapshot: true,
      reviewHasIssue: true,
      briefingHasMemoryAndStyle: true,
    };
    result.script = {
      episodeGenerated: true,
      episodeTitle: scriptEpisodeTitle,
      customChapterCount,
      customChapterImported: true,
      customChapterUsedInEpisode: scriptEpisodeUsesCustom,
      oneClickCancelCustomSelection: true,
      subnavCollapsible: true,
      shotCount: scriptShotCount,
      shotsGenerated: scriptShotCount >= 2,
      shotsEditable: true,
    };
    result.advanced = {
      toneReview: true,
      reviewLocalFix: true,
      chapterOptions: true,
      bookAudit: true,
      chatRoundTrip: true,
      chatSavedToMemory: true,
      notesSaved: true,
      voiceCardsGenerated: true,
      contextBudgetShown: true,
      usageModalShown: true,
      chapterListCollapsible: true,
      chatInChapterSidebar: true,
      chapterSearchFilter: true,
      memoryCardsEditable: true,
      memoryHistoryShown: true,
      foreshadowArchivable: true,
      packagingShown: true,
    };
    result.backups = {
      listShown: true,
    };
    result.providers = {
      hasDoubaoOption: providerOptions.includes('豆包'),
      doubaoBaseUrl,
      saved: true,
    };
    return result;
  } catch (error) {
    return {
      ok: false,
      error: String((error && error.stack) || error),
      partial: {
        bodyText: (document.body.innerText || '').slice(0, 600),
        modalOpen: Boolean(document.querySelector('#modal-root.open')),
      },
    };
  }
})()
