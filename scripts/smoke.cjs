'use strict';

/**
 * Electron 端到端冒烟测试：
 * 启动一个本地 Mock AI 服务 → 用临时用户目录启动真实 Electron 窗口（隐藏）→
 * 覆盖小说创作、记忆库、文风学习、AI 审稿、剧本（含自定义章节）、自动备份和
 * 多 AI 平台配置切换，最后检查磁盘上的作品、参考书与配置数据。
 */

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..');
const usageStore = require(path.join(projectRoot, 'src', 'lib', 'usage'));

const MOCK_OUTLINE = `## 总纲
MOCK_OUTLINE_MARKER 午夜书店：被裁员的程序员林默继承了只在午夜营业的旧书店，每一本书都对应一个真实的人生。

## 核心人物
- 林默：主角，谨慎、嘴硬心软。
- 店主：前任书店主人，行踪成谜。

## 世界观与设定
午夜营业；书能改写命运，但每次干预都要付出代价。

## 分卷大纲
- 第一卷 午夜开张：林默接手书店，发现一本无字书。
- 第二卷 自己的书：寻找记录自己命运的那本书。`;

const MOCK_CHAPTER_OUTLINE = JSON.stringify({
  title: '午夜来客',
  outline: 'MOCK_CHAPTER_OUTLINE_MARKER\n1. 午夜钟响，林默正在整理书架。\n2. 门外传来三下敲门声，陌生人送来一本没有书名的旧书。\n3. 章末：扉页上写着林默的名字。',
});

const MOCK_DRAFT = 'MOCK_DRAFT_MARKER\n\n午夜十二点，城市的霓虹终于暗了一截。林默把最后一只纸箱拖进书店，抬头看见墙上的时钟恰好跳到了十二点零一分。\n\n门外响起了三下敲门声。';

const MOCK_CONTINUE = '\n\nMOCK_CONTINUE_MARKER\n\n他打开门，霜白的雾气里站着一个没有打伞的人。';

const MOCK_SUMMARY = JSON.stringify({
  summary: 'MOCK_SUMMARY_MARKER 林默在午夜收到无名旧书。',
  recap: 'MOCK_RECAP_MARKER 林默刚接手午夜书店，一位陌生访客送来一本无名的旧书，扉页写着林默的名字。',
});

const MOCK_STYLE_PROFILE = JSON.stringify({
  name: 'MOCK_STYLE_NAME 克制的午夜口吻',
  summary: 'MOCK_STYLE_SUMMARY 句子偏短，情绪藏在动作和停顿里。',
  dimensions: [
    { label: '语气基调', observation: 'MOCK_STYLE_OBS 冷静克制', rule: '少用形容词，用具体动作表达情绪。' },
    { label: '对话风格', observation: '对白短，留潜台词。', rule: '不要让人物长篇解释设定。' },
    { label: '真人感要点', observation: '有停顿、省略和口语化的小词。', rule: '避免整齐划一的排比和总结式旁白。' },
  ],
  dos: ['用动作代替心理独白', '句子长短交错，保留口语停顿'],
  donts: ['避免总结式旁白', '避免网络套话'],
  stylePrompt: 'MOCK_STYLE_PROMPT_MARKER 请用短句与具体动作写作，让对话口语化并留出停顿与潜台词；避免解释性旁白、整齐排比和网络套话，让文字更像真人。',
});

const MOCK_MEMORY_UPDATE = JSON.stringify({
  memory: '## 人物现状\nMOCK_MEMORY_MARKER 林默：谨慎，刚刚接手午夜书店。\n## 关键事实与时间线\n- 第1章 林默在午夜收到一本无名旧书。\n## 伏笔与未解决事项\n- 无名旧书的来历尚未解决。',
  changeSummary: 'MOCK_MEMORY_CHANGE 记录林默现状与无名旧书线索',
  characters: [
    { name: '林默', status: 'MOCK_CHARACTER_STATUS 刚接手午夜书店，暂时安全', goals: '弄清无名旧书的来历', relationships: '与陌生来客初次见面', notes: '谨慎、嘴硬心软' },
  ],
  foreshadowing: [
    { title: 'MOCK_FORESHADOW_TITLE 无名旧书', planted: '第1章', plannedPayoff: '第5章', status: 'unresolved', notes: '借书卡上写着林默的名字' },
  ],
  voiceCards: [
    { character: '林默', voice: '短句、克制、常用反问', habits: '紧张时会先停顿再答', example: '“还没到营业时间。”' },
  ],
});

const MOCK_VOICE_CARDS = JSON.stringify({
  voiceCards: [
    { character: '林默', voice: 'MOCK_VOICE_CARD 短句、克制、少解释', habits: '回答前会先停顿', example: '“还没到营业时间。”' },
  ],
});

const MOCK_CHAT_REPLY = 'MOCK_CHAT_REPLY 接下来三章可以沿着“借书卡”推进：先让林默追查借书卡来源，再安排陌生来客第二次出现。';

const MOCK_CHAPTER_OPTIONS = JSON.stringify({
  options: [
    { title: 'MOCK_OPTION_TITLE_1 午夜借书卡', outline: 'MOCK_OPTION_OUTLINE_1 林默检查借书卡，发现卡上的日期是明天。' },
    { title: 'MOCK_OPTION_TITLE_2 陌生来客', outline: 'MOCK_OPTION_OUTLINE_2 林默追出门，陌生来客却消失在雨夜。' },
    { title: 'MOCK_OPTION_TITLE_3 无字书', outline: 'MOCK_OPTION_OUTLINE_3 无字书自己翻页，显示出一行血字。' },
  ],
});

const MOCK_REVIEW_FIX = JSON.stringify({
  original: '午夜十二点',
  revised: '午夜零点',
  note: 'MOCK_REVIEW_FIX 用更精确的时间表达替代口语化重复',
});

const MOCK_TONE_REVIEW = JSON.stringify({
  summary: 'MOCK_TONE_SUMMARY 整体克制，但存在一处套话',
  issues: [
    { severity: 'low', type: '套话', location: '开头', quote: '城市的霓虹终于暗了一截', problem: 'MOCK_TONE_PROBLEM 比喻偏常见', suggestion: 'MOCK_TONE_SUGGESTION 换成更具体的环境细节' },
  ],
});

const MOCK_BOOK_AUDIT = JSON.stringify({
  summary: 'MOCK_AUDIT_SUMMARY 发现一处时间线提醒',
  issues: [
    { severity: 'medium', type: '时间线', location: '第1章 / 开头', quote: '午夜十二点', problem: 'MOCK_AUDIT_PROBLEM 时间表达需要统一', suggestion: 'MOCK_AUDIT_SUGGESTION 统一使用午夜零点' },
  ],
});

const MOCK_EPISODE_SHOTS = JSON.stringify({
  shots: [
    { shot: 1, scene: '内景 · 午夜书店 · 夜', visual: 'MOCK_SHOT_VISUAL_1 竖屏中景，旧书店暖黄台灯，林默站在柜台后擦书，镜头缓慢推近', dialogue: '还没到营业时间。', duration: 4, negative: '多余手指、文字乱码' },
    { shot: 2, scene: '内景 · 午夜书店 · 门口', visual: 'MOCK_SHOT_VISUAL_2 竖屏特写，门缝外雨雾翻涌，敲门声让灯光轻微晃动', dialogue: '陌生来客：“这本书，只借给你。”', duration: 5, negative: '人脸变形、画面闪烁' },
  ],
});

function mockReply(body) {
  const messages = Array.isArray(body && body.messages) ? body.messages : [];
  const last = String((messages[messages.length - 1] || {}).content || '');
  const allText = messages.map((m) => String((m && m.content) || '')).join('\n');
  if (allText.includes('你是作者的资深小说策划搭档')) return MOCK_CHAT_REPLY;
  if (last.includes('【任务：更新作品记忆库】')) return MOCK_MEMORY_UPDATE;
  if (last.includes('【任务：审稿】')) return MOCK_REVIEW;
  if (last.includes('【任务：AI 腔与真人感检查】')) return MOCK_TONE_REVIEW;
  if (last.includes('【任务：按单条审稿意见做局部修改】')) return MOCK_REVIEW_FIX;
  if (last.includes('【任务：全书连续性体检】')) return MOCK_BOOK_AUDIT;
  if (last.includes('【任务：为作品生成发布包装文案】')) return MOCK_BOOK_PACKAGING;
  if (last.includes('【任务：为第') && last.includes('设计 3 个不同的走向方案')) return MOCK_CHAPTER_OPTIONS;
  if (last.includes('【任务：为短剧第') && last.includes('生成分镜与 AI 视频提示词')) return MOCK_EPISODE_SHOTS;
  if (last.includes('【任务：提炼人物口吻卡】')) return MOCK_VOICE_CARDS;
  if (last.includes('【任务：只学习写作语气')) return MOCK_STYLE_PROFILE;
  if (last.includes('【任务：把小说改编成')) return MOCK_SCRIPT_OUTLINE;
  if (last.includes('【任务：写短剧剧本第')) return MOCK_SCRIPT_CONTENT;
  if (last.includes('请根据下面的创作设定')) return MOCK_OUTLINE;
  if (last.includes('设计本章细纲')) return MOCK_CHAPTER_OUTLINE;
  if (last.includes('更新这部长篇小说的前情提要')) return MOCK_SUMMARY;
  if (last.includes('已经写好的正文')) return MOCK_CONTINUE;
  if (last.includes('请写出第')) return MOCK_DRAFT;
  return 'MOCK_GENERIC_RESPONSE';
}

const MOCK_REVIEW = JSON.stringify({
  summary: 'MOCK_REVIEW_SUMMARY 发现 1 个需要修改的问题',
  issues: [
    {
      severity: 'medium',
      type: '人物OOC',
      location: '开头',
      quote: '午夜十二点',
      problem: 'MOCK_REVIEW_ISSUE 人物情绪反应过于激烈',
      suggestion: 'MOCK_REVIEW_SUGGESTION 降低情绪强度，用动作表现犹豫',
    },
  ],
});

const MOCK_BOOK_PACKAGING = JSON.stringify({
  title: 'MOCK_PACK_TITLE 午夜书店',
  alternativeTitles: ['MOCK_PACK_ALT1', 'MOCK_PACK_ALT2'],
  blurb: 'MOCK_PACK_BLURB 一家只在午夜开门的旧书店，一本没有书名的书，和一张写着林默名字的借书卡。',
  tags: ['MOCK_PACK_TAG 悬疑', '都市奇幻'],
  sellingPoints: ['MOCK_PACK_POINT 每章一个悬念', '克制但有后劲的文字'],
  platformCopy: 'MOCK_PACK_COPY 午夜十二点，书店开门营业。',
  chapterTitleSuggestions: [{ number: 2, title: 'MOCK_PACK_CHAPTER_TITLE' }],
});

const MOCK_SCRIPT_OUTLINE = JSON.stringify({
  episodes: [
    { number: 1, title: 'MOCK_EPISODE_TITLE 午夜来客', summary: 'MOCK_EPISODE_SUMMARY 林默在午夜收到无名旧书，并发现借书卡上写着自己的名字。', sourceChapters: [1, 'C1'], hook: 'MOCK_EPISODE_HOOK 借书卡上为什么写着林默的名字' },
  ],
});

const MOCK_SCRIPT_CONTENT = `【本集时长】约 90 秒
【本集梗概】MOCK_EPISODE_SUMMARY 林默在午夜收到无名旧书。
【出场人物】林默、陌生来客
【场次 1】
场景：内景 · 午夜书店 · 夜
人物：林默、陌生来客
△ MOCK_SCRIPT_MARKER 林默站在柜台后，灯光只照亮半张脸。门被敲响三下。
林默（压低声）：“还没到营业时间。”
陌生来客：“这本书，只借给你。”
△ 借书卡被推到柜台上，卡上写着“林默”两个字。
【本集结尾钩子】MOCK_SCRIPT_HOOK 林默为什么会有这张借书卡？`;

function sendSse(res, text) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  const pieces = text.length > 60
    ? [text.slice(0, Math.floor(text.length / 2)), text.slice(Math.floor(text.length / 2))]
    : [text];
  let index = 0;
  const tick = () => {
    try {
      if (index < pieces.length) {
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: pieces[index] } }] })}\n\n`);
        index += 1;
        setTimeout(tick, 18);
      } else {
        res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      }
    } catch {
      try { res.end(); } catch {}
    }
  };
  tick();
}

function startMockServer() {
  return new Promise((resolve) => {
    const requests = [];
    const server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk) => { raw += chunk; });
      req.on('end', () => {
        if (req.method === 'GET' && req.url && req.url.endsWith('/models')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ data: [{ id: 'deepseek-chat' }, { id: 'deepseek-reasoner' }] }));
          return;
        }
        let body = null;
        try { body = raw ? JSON.parse(raw) : {}; } catch { body = {}; }
        const messages = Array.isArray(body && body.messages) ? body.messages : [];
        requests.push(String((messages[messages.length - 1] || {}).content || ''));
        sendSse(res, mockReply(body));
      });
    });
    server.on('clientError', () => {});
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port, requests }));
  });
}

function inspectWorkspace(workspace) {
  try {
    const dirs = fs.readdirSync(workspace, { withFileTypes: true }).filter((d) => d.isDirectory());
    if (!dirs.length) return { error: '作品目录为空' };
    const dir = path.join(workspace, dirs[0].name);
    const project = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
    const first = project.chapters[0] || null;
    return {
      dirName: dirs[0].name,
      title: project.title,
      outlineConfirmed: Boolean(project.outline && project.outline.confirmed),
      chapterCount: project.chapters.length,
      approvedCount: project.chapters.filter((c) => c.status === 'approved').length,
      firstChapterStatus: first ? first.status : null,
      firstChapterLength: first ? String(first.content || '').length : 0,
      contentHasDraftMarker: first ? String(first.content || '').includes('MOCK_DRAFT_MARKER') : false,
      contentHasContinueMarker: first ? String(first.content || '').includes('MOCK_CONTINUE_MARKER') : false,
      outlineHasMarker: String((project.outline && project.outline.text) || '').includes('MOCK_OUTLINE_MARKER'),
      recapHasMarker: String(project.recap || '').includes('MOCK_RECAP_MARKER'),
      summaryHasMarker: first ? String(first.summary || '').includes('MOCK_SUMMARY_MARKER') : false,
      chapterFileExists: fs.existsSync(path.join(dir, '章节', '第001章.md')),
      outlineFileExists: fs.existsSync(path.join(dir, '大纲.md')),
      secondChapterStatus: project.chapters[1] ? project.chapters[1].status : null,
      secondChapterOutlineHasMarker: project.chapters[1] ? String(project.chapters[1].outline || '').includes('MOCK_CHAPTER_OUTLINE_MARKER') : false,
      secondChapterDraftHasContinue: project.chapters[1] ? String(project.chapters[1].draft || '').includes('MOCK_CONTINUE_MARKER') : false,
      secondChapterHistoryCount: project.chapters[1] && Array.isArray(project.chapters[1].history) ? project.chapters[1].history.length : 0,
      secondChapterReviewHasIssue: Boolean(project.chapters[1] && project.chapters[1].review && JSON.stringify(project.chapters[1].review).includes('MOCK_REVIEW_ISSUE')),
      memoryHasMarker: String((project.memory && project.memory.text) || '').includes('MOCK_MEMORY_MARKER'),
      memoryCharacterMarker: Boolean(project.memory && JSON.stringify(project.memory.characters || []).includes('MOCK_CHARACTER_STATUS')),
      memoryCharacterEdited: Boolean(project.memory && JSON.stringify(project.memory.characters || []).includes('E2E_EDIT_CHARACTER_STATUS')),
      memoryForeshadowArchived: Boolean(project.memory && (project.memory.foreshadowing || []).some((f) => f.status === 'archived')),
      memoryForeshadowMarker: Boolean(project.memory && JSON.stringify(project.memory.foreshadowing || []).includes('MOCK_FORESHADOW_TITLE')),
      memoryVoiceCardMarker: Boolean(project.memory && JSON.stringify(project.memory.voiceCards || []).includes('MOCK_VOICE_CARD')),
      chatHasReply: Boolean(project.chat && JSON.stringify(project.chat).includes('MOCK_CHAT_REPLY')),
      memoryHasChatReply: String((project.memory && project.memory.text) || '').includes('MOCK_CHAT_REPLY'),
      reviewLocalFixApplied: Boolean(project.chapters[1] && String(project.chapters[1].draft || '').includes('午夜零点')),
      memoryPending: Boolean(project.memory && project.memory.pending),
      styleRefCount: Array.isArray(project.styleRefs) ? project.styleRefs.length : 0,
      scriptEpisodeCount: project.script && Array.isArray(project.script.episodes) ? project.script.episodes.filter((e) => String(e.content || '').includes('MOCK_SCRIPT_MARKER')).length : 0,
      scriptCustomChapterCount: project.script && Array.isArray(project.script.customChapters) ? project.script.customChapters.length : 0,
      scriptCustomChapterMarker: Boolean(project.script && Array.isArray(project.script.customChapters) && JSON.stringify(project.script.customChapters).includes('MOCK_CUSTOM_CHAPTER_MARKER')),
      scriptEpisodeSourceHasCustom: Boolean(project.script && Array.isArray(project.script.episodes) && project.script.episodes.some((e) => Array.isArray(e.sourceChapters) && e.sourceChapters.some((t) => String(t) === 'C1'))),
      scriptShotsGenerated: Boolean(project.script && Array.isArray(project.script.episodes) && project.script.episodes.some((e) => Array.isArray(e.shots) && e.shots.some((s) => String(s.visual || '').includes('MOCK_SHOT_VISUAL_1') || String(s.visual || '').includes('MOCK_SHOT_EDITED')))),
      scriptShotEdited: Boolean(project.script && Array.isArray(project.script.episodes) && project.script.episodes.some((e) => Array.isArray(e.shots) && e.shots.some((s) => String(s.visual || '').includes('MOCK_SHOT_EDITED')))),
      scriptFileExists: fs.existsSync(path.join(dir, '剧本.md')),
      notesCount: Array.isArray(project.notes) ? project.notes.length : 0,
      chatSettingsScope: (project.chatSettings && project.chatSettings.scope) || '',
      backupCount: fs.existsSync(path.join(dir, '.backups')) ? fs.readdirSync(path.join(dir, '.backups')).filter((n) => n.endsWith('.json') || n.endsWith('.json.gz')).length : 0,
    };
  } catch (error) {
    return { error: String(error && error.message || error) };
  }
}

function inspectLibrary(root) {
  try {
    const dirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory());
    if (!dirs.length) return { error: '参考书库为空' };
    let bookDir = '';
    let book = null;
    for (const dir of dirs) {
      const candidate = path.join(root, dir.name);
      const file = path.join(candidate, 'book.json');
      if (fs.existsSync(file)) {
        book = JSON.parse(fs.readFileSync(file, 'utf8'));
        bookDir = candidate;
        break;
      }
    }
    if (!book) return { error: '没有参考书数据' };
    const profile = (book.analysis && book.analysis.styleProfile) || null;
    const sampleMeta = (book.analysis && book.analysis.sampleMeta) || {};
    return {
      bookCount: dirs.length,
      title: book.title,
      chapterCount: book.chapterCount,
      completed: Boolean(book.analysis && book.analysis.completedAt),
      hasStyle: Boolean(profile),
      styleName: profile ? profile.name : '',
      stylePromptHasMarker: Boolean(profile && String(profile.stylePrompt || '').includes('MOCK_STYLE_PROMPT_MARKER')),
      sampledChapterCount: Number(sampleMeta.sampledChapterCount) || 0,
      sampleMetaChapterCount: Number(sampleMeta.chapterCount) || 0,
      reportExists: fs.existsSync(path.join(bookDir, '写作语气档案.md')),
      chapterFileExists: fs.existsSync(path.join(bookDir, 'chapters', '0001.txt')),
    };
  } catch (error) {
    return { error: String(error && error.message || error) };
  }
}

async function main() {
  const tempRoot = await fsp.mkdtemp(path.join(os.tmpdir(), 'mojian-smoke-'));
  const userData = path.join(tempRoot, 'userData');
  const workspace = path.join(tempRoot, 'workspace');
  const libraryRoot = path.join(tempRoot, '参考书库');
  const fixturePath = path.join(tempRoot, '《MOCK_IMPORTED_BOOK》.txt');
  const customFixturePath = path.join(tempRoot, '《MOCK_CUSTOM_BOOK》.txt');
  await fsp.mkdir(userData, { recursive: true });
  await fsp.mkdir(workspace, { recursive: true });
  await fsp.writeFile(fixturePath, [
    '第一章 午夜开张',
    'MOCK_REFERENCE_BODY_ONE 林默接手午夜书店，发现一本会自己翻开的无字书。',
    '',
    '第二章 午夜来客',
    'MOCK_REFERENCE_BODY_TWO 午夜有人送来一本没有书名的旧书，借书卡上写着林默的名字。',
  ].join('\n'), 'utf8');
  await fsp.writeFile(customFixturePath, [
    '第一章 雨夜来客',
    'MOCK_CUSTOM_CHAPTER_MARKER 雨夜里，一个陌生女人把一封没有署名的信塞进林默手里。',
    '',
    '第二章 信里的名字',
    'MOCK_CUSTOM_CHAPTER_MARKER_2 信封里只有一张借书卡，卡上写着林默的名字。',
  ].join('\n'), 'utf8');

  const { server, port, requests } = await startMockServer();
  const mockBaseUrl = `http://127.0.0.1:${port}`;
  await fsp.writeFile(
    path.join(userData, 'config.json'),
    JSON.stringify({
      baseUrl: mockBaseUrl,
      model: 'deepseek-chat',
      maxTokens: 0,
      workspaceRoot: workspace,
      theme: 'dark',
      apiKeyCipher: `plain:${Buffer.from('smoke-test-key', 'utf8').toString('base64')}`,
    }, null, 2),
    'utf8',
  );

  const electronPath = require('electron');
  const env = {
    ...process.env,
    MOJIAN_USER_DATA: userData,
    MOJIAN_SMOKE: '1',
    MOJIAN_E2E_SCRIPT: path.join(__dirname, 'e2e-flow.js'),
    MOJIAN_IMPORT_FILES: JSON.stringify([fixturePath]),
    MOJIAN_SCRIPT_IMPORT_FILES: JSON.stringify([customFixturePath]),
  };
  delete env.ELECTRON_RUN_AS_NODE;

  const child = spawn(electronPath, ['.', '--smoke-test'], {
    cwd: projectRoot,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
  child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });

  let finished = false;
  let cleaned = false;
  function cleanup() {
    if (cleaned) return;
    cleaned = true;
    try { server.close(); } catch {}
    try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {}
  }

  const timeout = setTimeout(() => {
    if (finished) return;
    finished = true;
    try { child.kill(); } catch {}
    cleanup();
    console.error('冒烟测试超时。');
    if (stderr) console.error('stderr:\n' + stderr);
    process.exit(1);
  }, 120000);

  child.on('error', (error) => {
    clearTimeout(timeout);
    cleanup();
    console.error('启动 Electron 失败：', error);
    process.exit(1);
  });

  child.on('exit', (code) => {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    const persisted = inspectWorkspace(workspace);
    const persistedLibrary = inspectLibrary(libraryRoot);
    const styleInjected = requests.some((text) => text.includes('写作语气要求') && text.includes('MOCK_STYLE_PROMPT_MARKER'));
    const memoryInjected = requests.some((text) => text.includes('MOCK_MEMORY_MARKER') && text.includes('【作品记忆库】'));
    const styleAndMemoryInjected = requests.some((text) => text.includes('MOCK_STYLE_PROMPT_MARKER') && text.includes('MOCK_MEMORY_MARKER') && text.includes('写作语气要求'));
    const reviewRequested = requests.some((text) => text.includes('【任务：审稿】'));
    const scriptRequested = requests.some((text) => text.includes('【任务：写短剧剧本第'));
    const styleLearningRequested = requests.some((text) => text.includes('【任务：只学习写作语气') && text.includes('前 10 章'));
    const customChaptersRequested = requests.some((text) => text.includes('【任务：把小说改编成') && text.includes('MOCK_CUSTOM_CHAPTER_MARKER') && text.includes('章节标识'));
    const customEpisodeRequested = requests.some((text) => text.includes('【任务：写短剧剧本第') && text.includes('MOCK_CUSTOM_CHAPTER_MARKER'));
    let persistedConfig = null;
    try {
      const cfg = JSON.parse(fs.readFileSync(path.join(userData, 'config.json'), 'utf8'));
      const doubao = (cfg.providers && cfg.providers.doubao) || {};
      const deepseek = (cfg.providers && cfg.providers.deepseek) || {};
      persistedConfig = {
        provider: cfg.provider,
        doubaoBaseUrl: doubao.baseUrl || '',
        doubaoModel: doubao.model || '',
        doubaoHasStoredKey: Boolean(doubao.apiKeyCipher),
        doubaoKeyIsNotRaw: Boolean(doubao.apiKeyCipher) && doubao.apiKeyCipher !== 'doubao-test-key',
        doubaoContextWindow: Number(doubao.contextWindow) || 0,
        doubaoPriceIn: Number(doubao.priceIn) || 0,
        doubaoPriceOut: Number(doubao.priceOut) || 0,
        deepseekHasStoredKey: Boolean(deepseek.apiKeyCipher),
      };
    } catch (error) {
      persistedConfig = { error: String((error && error.message) || error) };
    }
    const providerConfigOk = Boolean(persistedConfig
      && persistedConfig.provider === 'doubao'
      && persistedConfig.doubaoBaseUrl === mockBaseUrl
      && persistedConfig.doubaoModel === 'doubao-test'
      && persistedConfig.doubaoHasStoredKey
      && persistedConfig.doubaoKeyIsNotRaw
      && persistedConfig.doubaoContextWindow === 28000
      && persistedConfig.doubaoPriceIn === 2
      && persistedConfig.doubaoPriceOut === 8
      && persistedConfig.deepseekHasStoredKey);
    let persistedUsage = null;
    let usageOk = false;
    try {
      persistedUsage = usageStore.summarize(path.join(userData, 'usage.json'));
      usageOk = Boolean(persistedUsage
        && persistedUsage.calls >= 5
        && persistedUsage.totalTokens > 0
        && persistedUsage.byTask
        && persistedUsage.byTask.chat
        && persistedUsage.byTask.writing);
    } catch {
      usageOk = false;
    }
    cleanup();

    const line = stdout.split(/\r?\n/).find((l) => l.startsWith('SMOKE_RESULT '));
    if (!line) {
      console.error('未找到 SMOKE_RESULT 输出。');
      if (stdout) console.error('stdout:\n' + stdout);
      if (stderr) console.error('stderr:\n' + stderr);
      process.exit(1);
    }
    let result;
    try {
      result = JSON.parse(line.slice('SMOKE_RESULT '.length));
    } catch (error) {
      console.error('SMOKE_RESULT 无法解析：', error);
      process.exit(1);
    }

    const persistedOk = Boolean(persisted
      && persisted.outlineConfirmed
      && persisted.chapterCount === 2
      && persisted.approvedCount === 1
      && persisted.firstChapterStatus === 'approved'
      && persisted.secondChapterStatus === 'draft'
      && persisted.secondChapterOutlineHasMarker
      && persisted.secondChapterDraftHasContinue
      && persisted.secondChapterHistoryCount >= 1
      && persisted.secondChapterReviewHasIssue
      && persisted.contentHasDraftMarker
      && persisted.contentHasContinueMarker
      && persisted.outlineHasMarker
      && persisted.recapHasMarker
      && persisted.summaryHasMarker
      && persisted.chapterFileExists
      && persisted.outlineFileExists
      && persisted.memoryHasMarker
      && (persisted.memoryCharacterMarker || persisted.memoryCharacterEdited)
      && persisted.memoryCharacterEdited
      && persisted.memoryForeshadowMarker
      && persisted.memoryForeshadowArchived
      && persisted.memoryVoiceCardMarker
      && persisted.chatHasReply
      && persisted.memoryHasChatReply
      && persisted.reviewLocalFixApplied
      && !persisted.memoryPending
      && persisted.styleRefCount >= 1
      && persisted.scriptEpisodeCount >= 1
      && persisted.scriptCustomChapterCount >= 2
      && persisted.scriptCustomChapterMarker
      && persisted.scriptEpisodeSourceHasCustom
      && persisted.scriptShotsGenerated
      && persisted.scriptShotEdited
      && persisted.scriptFileExists
      && persisted.notesCount >= 1
      && persisted.chatSettingsScope === 'chapter'
      && persisted.backupCount >= 1);
    const libraryOk = Boolean(persistedLibrary
      && persistedLibrary.bookCount >= 1
      && persistedLibrary.completed
      && persistedLibrary.hasStyle
      && persistedLibrary.stylePromptHasMarker
      && persistedLibrary.sampledChapterCount === 2
      && persistedLibrary.reportExists
      && persistedLibrary.chapterFileExists
      && styleLearningRequested
      && styleInjected
      && memoryInjected
      && styleAndMemoryInjected
      && reviewRequested
      && scriptRequested
      && customChaptersRequested
      && customEpisodeRequested);

    const summary = {
      ok: Boolean(result.ok) && code === 0 && persistedOk && libraryOk && providerConfigOk && usageOk,
      exitCode: code,
      ui: result,
      persisted,
      persistedOk,
      persistedLibrary,
      persistedUsage,
      libraryOk,
      persistedConfig,
      providerConfigOk,
      usageOk,
      styleLearningRequested,
      styleInjected,
      memoryInjected,
      styleAndMemoryInjected,
      reviewRequested,
      scriptRequested,
      customChaptersRequested,
      customEpisodeRequested,
    };
    console.log(JSON.stringify(summary, null, 2));
    if (!summary.ok) {
      if (stderr) console.error('stderr:\n' + stderr);
      process.exit(1);
    }
    process.exit(0);
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

