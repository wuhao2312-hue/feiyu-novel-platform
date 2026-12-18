'use strict';

/**
 * 生成界面截图（开发/验收用）。每个状态使用独立临时用户目录与作品目录。
 * 用法：node scripts/ui-shot.cjs [状态...]  或 npm run shots
 */

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const store = require('../src/lib/store');
const library = require('../src/lib/library');

const projectRoot = path.resolve(__dirname, '..');
const outDir = path.join(projectRoot, 'screenshots');

const OUTLINE_TEXT = `## 总纲
**核心卖点**：一座只在午夜营业的旧书店，每一本书都对应一个真实的人生。主角林默在继承书店后，发现自己的过去也被人写成了一本没有结尾的书。

**故事主线**：林默从抗拒、逃避到主动经营书店，在一次次替陌生读者寻找「那本书」的过程中，查清母亲失踪的真相，并找到自己人生的结尾。

**核心矛盾**：改写别人的命运需要付出代价，而林默每替一个人改命，就会失去一段自己的记忆。

**结局方向**：林默在最后一夜亲手写下自己的结尾，选择保留所有记忆，让书店继续在午夜亮着灯。

## 核心人物
- **林默**：27 岁，被裁员的程序员，谨慎、嘴硬心软。目标：查清母亲失踪的真相。缺陷：害怕失去，习惯替所有人做决定。弧光：从逃避责任到学会为选择承担代价。
- **店主 / 老沈**：书店前任主人，神秘、温和，似乎认识所有来过书店的人。他知道书店真正的规则，却始终不肯说破。
- **苏晚**：夜班护士，常来书店躲雨。冷静敏锐，是第一个发现林默失去记忆的人。
- **「无名读者」**：每晚最后一个进店、从不留下借书卡的人。林默发现他自己的那本书，扉页上写着这个名字。

## 世界观与设定
- 书店只在午夜零点到凌晨四点之间营业，白天在街角并不存在。
- 店里的每本书都对应一个活人的人生；书里的字会随着那个人的选择而改变。
- 改写一页命运，需要付出一种等价的代价。林默的代价是记忆，其他人的代价由书自己决定。
- 无法强行撕毁书页；只能找到「愿意放下」的那一页，让它自然空白。

## 分卷大纲
### 第一卷 · 午夜开张
- **本卷目标**：林默接手书店，弄懂基本规则，写下第一笔改命，也失去第一段记忆。本卷末，他发现自己的书。
- **主要事件**：裁员 → 继承书店 → 第一位读者 → 第一次改命 → 苏晚发现林默失忆 → 林默在书架最上层找到自己的书。
- **卷末钩子**：那本书的第一页写着「林默，27 岁，被裁员的那一天，他本该死在回家的路上」。

### 第二卷 · 借命的人
- **本卷目标**：林默开始追查书店的来历与母亲的失踪，并发现有人正在批量借走别人的命运。
- **主要事件**：陌生读者登场 → 连续三位读者出现异常 → 林默第一次与「无名读者」正面交锋 → 老沈的过去被揭开 → 母亲留下的最后一页出现。
- **卷末钩子**：林默翻开母亲留下的那一页，上面只有一行字：「不要写我。」

### 第三卷 · 自己的书
- **本卷目标**：林默必须在找回母亲、救下苏晚和保住自己的记忆之间做出选择。
- **主要事件**：无名读者的真实身份 → 书店规则的反噬 → 林默失去最后一段记忆 → 他亲手写下自己的结尾。
- **卷末钩子**：最后一页开始出现新的字，像是有人在替林默写结尾。`;

const CHAPTER_OUTLINE_TEXT = `1. **开场**：午夜零点，林默正在整理书架，钟声响起后，店里的那本无字书自己翻到了第一页。
2. **冲突**：门外传来三下敲门声，一个撑黑伞的陌生男人送来一本没有书名的旧书。
3. **推进**：林默想起老沈的嘱咐「不要收没有名字的书」，但男人已经转身离开，只留下一张借书卡。
4. **转折**：林默翻开书，发现第一页写着一段他从未告诉过任何人的童年往事。
5. **章末钩子**：扉页上，有人用红笔写下了一个名字——林默。`;

const DRAFT_TEXT = `午夜十二点，城市的霓虹终于暗了一截。

林默把最后一只纸箱拖进书店，抬头看见墙上的时钟恰好跳到了十二点零一分。旧木地板被纸箱擦出一道浅白色的痕，像是有人用粉笔在夜里写了半个字。

书店比白天看起来更深。四排书架一路顶到天花板，最上层的书脊被灰尘糊成一片，唯独靠窗的那一本，黑色封面干干净净，像刚刚被人擦过。

林默记得老沈把钥匙交给他时说的三句话：午夜开门，天亮关门；不要收没有名字的书；无论听见什么，都不要替自己翻书。

他当时以为那是一个老人故作神秘的怪癖。

钟声落下，整间书店轻轻嗡了一下。那本黑封面的书自己翻开了。纸页沙沙地响，停在第一页——上面什么都没有，白得像一道没愈合的伤口。

林默伸出手，指尖刚碰到纸面，门外就响起了三下敲门声。

不轻不重，不紧不慢，间隔一模一样。`;

const APPROVED_TEXT = `午夜十二点，城市的霓虹终于暗了一截。

林默把最后一只纸箱拖进书店，抬头看见墙上的时钟恰好跳到了十二点零一分。旧木地板被纸箱擦出一道浅白色的痕，像是有人用粉笔在夜里写了半个字。

书店比白天看起来更深。四排书架一路顶到天花板，最上层的书脊被灰尘糊成一片，唯独靠窗的那一本，黑色封面干干净净，像刚刚被人擦过。

钟声落下，整间书店轻轻嗡了一下。那本黑封面的书自己翻开了。纸页沙沙地响，停在第一页——上面什么都没有，白得像一道没愈合的伤口。

林默伸出手，指尖刚碰到纸面，门外就响起了三下敲门声。

他打开门。霜白的雾气里站着一个没有打伞的人，怀里抱着一本没有书名的旧书。那人把书递过来，只说了一句：「借书卡上写的是你的名字。」

林默低头，借书卡上的墨迹还没有干。`;

const MEMORY_TEXT = `## 人物现状
- **林默**：27 岁，刚接手午夜书店。左手在整理书架时被纸箱划伤，目前用绷带缠着；对书店规则半信半疑。
- **老沈**：前任店主，离开前留下三条规矩，去向不明。
- **陌生来客**：午夜送来没有书名的旧书，似乎认识林默。

## 关系与人物目标
- 林默与老沈：师徒式交接，但林默不信任老沈的“规矩”。
- 林默与陌生来客：对方知道林默的名字，林默想弄清对方身份。

## 世界观与规则
- 书店只在午夜营业，天亮关门。
- 不收没有名字的书；书能改写命运，但每次干预都有代价。

## 关键事实与时间线
- 第一章：午夜钟声后，无字书自行翻开到第一页。
- 第一章：陌生人送来无名旧书，借书卡上写着“林默”。

## 伏笔与未解决事项
- 无字书为何会自行翻开？【未解决】
- 借书卡上的名字是谁写的？【未解决】
- 老沈去了哪里？【未解决】

## 已回收 / 已解决
- （暂无）`;

const REVIEW_SAMPLE = {
  summary: '整体节奏可以，但有一处人物反应偏激烈，另有一段信息交代得像旁白。建议修改后再批准。',
  issues: [
    {
      severity: 'high',
      type: '设定矛盾',
      location: '第二场 · 柜台前',
      quote: '林默抬起完好无损的左手，一把推开了门。',
      problem: '记忆库记录林默左手受伤并用绷带缠着，这里却写“完好无损”，前后矛盾。',
      suggestion: '改为他用右手推门，或明确写左手缠着绷带、动作受限。',
    },
    {
      severity: 'medium',
      type: '重复或AI腔',
      location: '章末',
      quote: '他意识到事情并不简单。',
      problem: '总结式旁白，且与前文已经通过借书卡表达的信息重复。',
      suggestion: '删掉这句，停在借书卡上名字的画面或一句短对白上。',
    },
  ],
  createdAt: new Date().toISOString(),
};

const SCRIPT_CUSTOM_CHAPTERS = [
  {
    id: 'custom-demo-1',
    key: 'C1',
    title: '雨夜来客',
    content: '雨夜里，一个陌生女人把一封没有署名的信塞进林默手里。信封里只有一张借书卡，卡上写着林默的名字。',
    sourceFile: '自定义短剧素材.txt',
    sourceTitle: '自定义短剧素材',
    chars: 56,
    importedAt: new Date().toISOString(),
  },
];

const SCRIPT_EPISODES = [
  {
    number: 1,
    title: '午夜来客',
    summary: '林默接手书店的第一夜，收到一本没有书名的旧书。',
    sourceChapters: [1, 'C1'],
    hook: '借书卡上为什么写着林默的名字？',
    content: `【本集时长】约 90 秒
【出场人物】林默、陌生来客
【场次 1】
场景：内景 · 午夜书店 · 夜
人物：林默、陌生来客
△ 林默站在柜台后，灯光只照亮半张脸。他左手缠着绷带。
林默（压低声音）：“还没到营业时间。”
△ 门外传来三下敲门声。
陌生来客（画外）：“这本书，只借给你。”
△ 林默迟疑，用右手拉开门。雾里站着一个没有打伞的人。
【场次 2】
场景：内景 · 午夜书店 · 夜
人物：林默、陌生来客
△ 陌生来客把无名旧书推到柜台上，书脊泛着旧光。
陌生来客：“老沈没告诉你吗？午夜开门，天亮关门。”
林默：“他还说，不要收没有名字的书。”
△ 林默翻开封面，一张借书卡滑出来。镜头推近，卡上写着“林默”。
林默（顿住）：“……你怎么知道我的名字？”
【本集结尾钩子】陌生来客没有回答，只是抬手指向那本无字书。`,
    updatedAt: new Date().toISOString(),
  },
  {
    number: 2,
    title: '无字书',
    summary: '林默发现无字书自己翻开了第一页。',
    sourceChapters: [1],
    hook: '无字书里为什么会出现林默的名字？',
    content: `【本集时长】约 90 秒
【出场人物】林默
【场次 1】
场景：内景 · 午夜书店 · 夜
人物：林默
△ 门已经关上，陌生人离开。林默站在柜台前，盯着那张借书卡。
林默（低声）：“老沈，你到底留给我什么？”
△ 钟声响起。书架上那本黑色封面的书自己翻开了第一页。
△ 林默伸手，停在半空。书页空白，像一道没有愈合的伤口。
【本集结尾钩子】空白的第一页上，慢慢浮出林默的名字。`,
    updatedAt: new Date().toISOString(),
  },
];

function seedProject(root, options = {}) {
  return (async () => {
    const { confirmed, withDraft, withApproved, memory, review, script, chat } = options;
    const now = new Date().toISOString();
    const project = await store.createProject(root, {
      title: '午夜书店',
      idea: {
        genre: '都市奇幻 · 悬疑',
        logline: '一名被裁员的程序员继承了一座只在午夜营业的旧书店，却发现每本书都对应着一个真实的人生。',
        protagonist: '林默，27 岁，谨慎、嘴硬心软。',
        world: '现代都市；书店只在午夜营业，书能改写命运，但每次干预都要付出代价。',
        style: '克制细腻、重视人物动机，慢热但开头有核心悬念。',
        extra: '不写无意义的打脸情节；每章结尾要留下追读钩子。',
      },
    });
    project.outline.text = OUTLINE_TEXT;
    project.outline.confirmed = confirmed;
    project.outline.confirmedAt = confirmed ? now : null;
    project.recap = confirmed
      ? '林默刚接手午夜书店。老沈临走前留下三条规矩；午夜钟声响起，店里的无字书自己翻开了第一页。'
      : '';
    if (withDraft || withApproved) {
      project.chapters.push({
        id: 'demo-chapter-1',
        number: 1,
        title: '午夜来客',
        outline: CHAPTER_OUTLINE_TEXT,
        draft: withDraft || review ? DRAFT_TEXT : '',
        content: withApproved ? APPROVED_TEXT : '',
        summary: withApproved ? '林默接手书店的第一夜，收到一本没有书名的旧书，借书卡上写着他的名字。' : '',
        status: withApproved ? 'approved' : 'draft',
        createdAt: now,
        updatedAt: now,
        approvedAt: withApproved ? now : null,
        review: review || null,
        history: [],
      });
    }
    if (memory) {
      project.memory = {
        text: memory,
        updatedAt: now,
        pending: null,
        characters: [
          { name: '林默', status: '刚接手午夜书店，左臂被纸箱划伤', goals: '弄清无名旧书和借书卡的来历', relationships: '老沈的徒弟；对陌生来客保持警惕', notes: '谨慎、嘴硬心软' },
          { name: '老沈', status: '已离开书店，去向不明', goals: '把书店交给林默', relationships: '林默的前任店主', notes: '留下三条规矩' },
        ],
        foreshadowing: [
          { title: '无名旧书与借书卡', planted: '第1章', plannedPayoff: '第5章', status: 'unresolved', notes: '借书卡上写着林默的名字，陌生来客似乎认识他' },
        ],
        voiceCards: [
          { character: '林默', voice: '短句、克制，不轻易把情绪说出口', habits: '紧张时先停顿，用反问挡回去', example: '“还没到营业时间。”' },
        ],
      };
    }
    if (chat) {
      project.chat = chat;
    }
    if (script) {
      project.script = {
        settings: { episodeCount: 2, durationSeconds: 90, style: 'short', extra: '开头三秒内出现冲突；保留原著的克制语气。' },
        selectedChapters: [1, 'C1'],
        selectionInitialized: true,
        customChapters: SCRIPT_CUSTOM_CHAPTERS,
        customSeq: 1,
        episodes: script,
        updatedAt: now,
        outlineUpdatedAt: now,
      };
    }
    await store.saveProject(root, project, { mirror: true });
    return project;
  })();
}

const REFERENCE_TEXT = [
  '第一章 午夜开张',
  '',
  DRAFT_TEXT,
  '',
  '第二章 午夜来客',
  '',
  APPROVED_TEXT,
  '',
  '第三章 无字书',
  '',
  '林默把借书卡翻到背面，那里还有一行更小的字：借阅期限，直到你写完自己的故事。',
].join('\n');

const REFERENCE_STYLE = {
  name: '克制而具体的午夜口吻',
  summary: '叙述冷静克制，句子长短交错；情绪很少直接说明，而是藏在动作、停顿和一句短对白里。',
  dimensions: [
    { label: '语气基调', observation: '叙述者保持距离，不急着评价人物；不安来自规则和异常，而不是形容词堆砌。', rule: '用平静的陈述写异常，少用感叹号和形容词。' },
    { label: '句式与节奏', observation: '短句用于动作和转折，长句用于铺陈环境；段落不长，常用单句成段制造停顿。', rule: '动作句短、环境句稍长；关键信息前留一个短句停顿。' },
    { label: '用词与口语度', observation: '动词具体，少用抽象大词；日常口语与书面叙述之间有清楚分层。', rule: '优先写“拖、翻、停、压”这类可见动作，少用“仿佛、似乎、不禁”堆叠。' },
    { label: '描写密度', observation: '环境只写与人物当下有关的部分，心理描写少而克制。', rule: '每段最多保留一个核心感官细节，其余留给对话和动作。' },
    { label: '对话风格', observation: '对白短，常有潜台词；人物不把动机解释完整。', rule: '让一句话承担两层意思；不要用长对白交代设定。' },
    { label: '情绪表达', observation: '情绪通过停顿、视线、手部动作和语气词侧写。', rule: '先写动作，再写台词，最后才考虑是否点明情绪。' },
    { label: '真人感要点', observation: '句子有自然的参差和不完全表达，偶尔有口语化的补充。', rule: '避免整齐排比、总结式旁白和每段都升华的“AI 腔”。' },
    { label: '章末语气', observation: '章末常停在一个具体物件或一句短话上，不总结意义。', rule: '结尾用画面或台词收束，把问题留给读者。' },
  ],
  dos: [
    '用平静的陈述写异常事件，让规则本身制造不安。',
    '动作句写短，环境句可以稍长；关键转折前留一个单句段落。',
    '对白要口语化、留潜台词，不要让角色替作者解释设定。',
    '情绪优先用动作、停顿和视线侧写。',
    '章末停在具体画面或一句短话上，不总结道理。',
  ],
  donts: [
    '避免连续使用“仿佛、似乎、不禁、竟然”等套话。',
    '避免总结式旁白，比如“他意识到事情并不简单”。',
    '避免整齐排比和每段都升华的写法。',
    '避免所有人物都用同一种句式和同一种幽默。',
  ],
  stylePrompt: '请用克制、具体的中文写作：叙述保持冷静，用平静的陈述写异常；句子长短交错，动作句短，环境句稍长；对白口语化、留潜台词；情绪通过动作、停顿和视线侧写，不要直接解释；章末停在具体画面或一句短话上。避免“仿佛、似乎、不禁”堆叠、总结式旁白、整齐排比和网络套话，让文字更像真人。',
};

async function seedLibrary(root, options = {}) {
  const book = await library.createBookFromText(root, {
    title: '午夜书店（文风样例）',
    author: '示例作者',
    sourceFile: '午夜书店.txt',
    sourceFormat: 'txt',
    text: REFERENCE_TEXT,
  });
  if (options.learning !== false) {
    await library.saveAnalysis(root, book.id, {
      styleProfile: REFERENCE_STYLE,
      sampleMeta: {
        chapterCount: book.chapterCount,
        sampledChapterCount: Math.min(10, book.chapterCount),
        sampleChars: Math.min(book.totalChars, 3200),
        totalChars: book.totalChars,
        chapters: book.chapters.slice(0, 10).map((c) => ({ number: c.number, title: c.title, sourceChars: c.chars, sampledChars: Math.min(c.chars, 1600), excerpted: c.chars > 1600 })),
      },
      completedAt: new Date().toISOString(),
    });
  }
  return book;
}

const NAV_LIBRARY = `document.querySelector('#nav-library-btn').click(); await waitFor(() => document.querySelector('.library-card'), 'library-card');`;
const OPEN_REF_BOOK = `${NAV_LIBRARY} document.querySelector('.library-card').click(); await waitFor(() => document.querySelector('#style-prompt-editor'), 'style-prompt');`;
const OPEN_MEMORY = `document.querySelector('[data-view-tab="memory"]').click(); await waitFor(() => document.querySelector('#memory-editor'), 'memory-editor');`;
const OPEN_CHAT = `document.querySelector('[data-view-tab="chapters"]').click(); await waitFor(() => document.querySelector('.chapters-side .chat-card #chat-input'), 'chat-input');`;
const OPEN_SCRIPT = `document.querySelector('[data-view-tab="script"]').click(); await waitFor(() => document.querySelector('[data-script-episode-content="1"]'), 'script-episode');`;
const CHAT_MESSAGES = [
  { id: 'chat-1', role: 'user', content: '接下来三章怎么走？我担心无字书的悬念拖太久。', createdAt: '2026-12-18T05:30:00.000Z' },
  { id: 'chat-2', role: 'assistant', content: '推荐把“借书卡”作为下一章的唯一推进点：\n\n1. 第2章：林默检查借书卡，发现办卡日期是明天。\n2. 第3章：他去找老沈，却只在旧仓库里找到一张相同字迹的便条。\n3. 第4章：陌生来客再次出现，这次主动归还一张借书卡。\n\n这样每章都推进同一个悬念，但每次只揭开一小块，不会原地打转。', createdAt: '2026-12-18T05:31:00.000Z' },
];

const STATES = {
  create: { seed: null },
  outline: { seed: { confirmed: false } },
  chapter: { seed: { confirmed: true, withDraft: true } },
  review: { seed: { confirmed: true, withDraft: true, review: REVIEW_SAMPLE }, after: `await waitFor(() => document.querySelector('.review-card'), 'review-card'); document.querySelector('.review-card').scrollIntoView({ block: 'start' });` },
  approved: { seed: { confirmed: true, withApproved: true } },
  memory: { seed: { confirmed: true, withApproved: true, memory: MEMORY_TEXT }, after: OPEN_MEMORY },
  chat: { seed: { confirmed: true, withApproved: true, memory: MEMORY_TEXT, chat: CHAT_MESSAGES }, after: OPEN_CHAT },
  script: { seed: { confirmed: true, withApproved: true, script: SCRIPT_EPISODES }, after: OPEN_SCRIPT },
  export: { seed: { confirmed: true, withApproved: true }, after: `document.querySelector('[data-view-tab="export"]').click();` },
  settings: { seed: { confirmed: true, withApproved: true }, after: `document.querySelector('#settings-btn').click();` },
  library: { seedLibrary: {}, after: NAV_LIBRARY },
  'book-style': { seedLibrary: {}, after: OPEN_REF_BOOK },
  'book-preview': { seedLibrary: {}, after: `${OPEN_REF_BOOK} document.querySelector('[data-action="open-library-tab"][data-tab="chapters"]').click(); await waitFor(() => document.querySelector('.reader-body'), 'reader-body');` },
};

function prepScriptFor(state) {
  const cfg = STATES[state];
  const libraryStates = Boolean(cfg.seedLibrary);
  const waitSelector = libraryStates ? '#nav-library-btn'
    : state === 'create' ? '#create-form'
      : state === 'outline' ? '#outline-editor'
        : (state === 'chapter' || state === 'review') ? '#draft-input'
          : (state === 'approved' || state === 'memory' || state === 'chat' || state === 'script') ? '.reader-body'
            : state === 'export' ? '.reader-body'
              : state === 'settings' ? '.reader-body'
                : '#create-form';
  const after = cfg.after || '';
  return `(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const waitFor = async (fn, label) => {
      const start = Date.now();
      while (Date.now() - start < 15000) {
        let v = false;
        try { v = fn(); } catch { v = false; }
        if (v) return v;
        await wait(80);
      }
      throw new Error('timeout: ' + label);
    };
    await waitFor(() => document.querySelector('${waitSelector}'), '${waitSelector}');
    await wait(200);
    ${after}
    await wait(700);
    return { ok: true, state: '${state}', title: document.title };
  })().catch((error) => ({ ok: false, error: String((error && error.stack) || error) }))`;
}

async function shootState(state) {
  const cfg = STATES[state];
  if (!cfg) throw new Error(`未知状态：${state}`);
  const tempRoot = await fsp.mkdtemp(path.join(os.tmpdir(), `mojian-shot-${state}-`));
  const userData = path.join(tempRoot, 'userData');
  const workspace = path.join(tempRoot, 'workspace');
  await fsp.mkdir(userData, { recursive: true });
  await fsp.mkdir(workspace, { recursive: true });
  if (cfg.seed) {
    await seedProject(workspace, cfg.seed);
  }
  if (cfg.seedLibrary) {
    await seedLibrary(path.join(path.dirname(workspace), '参考书库'), cfg.seedLibrary);
  }
  await fsp.writeFile(path.join(userData, 'config.json'), JSON.stringify({
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-chat',
    maxTokens: 0,
    workspaceRoot: workspace,
    theme: 'dark',
    apiKeyCipher: `plain:${Buffer.from('screenshot-demo-key', 'utf8').toString('base64')}`,
  }, null, 2), 'utf8');
  const prepPath = path.join(tempRoot, 'prep.js');
  await fsp.writeFile(prepPath, prepScriptFor(state), 'utf8');
  const shotPath = path.join(outDir, `${state}.png`);
  fs.mkdirSync(outDir, { recursive: true });

  const env = {
    ...process.env,
    MOJIAN_USER_DATA: userData,
    MOJIAN_SMOKE: '1',
    MOJIAN_E2E_SCRIPT: prepPath,
    MOJIAN_SHOT_FILE: shotPath,
  };
  delete env.ELECTRON_RUN_AS_NODE;

  const child = spawn(require('electron'), ['.', '--smoke-test'], {
    cwd: projectRoot,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (c) => { stdout += c.toString(); });
  child.stderr.on('data', (c) => { stderr += c.toString(); });
  const code = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
      reject(new Error(`截图超时：${state}`));
    }, 60000);
    child.on('error', reject);
    child.on('exit', (c) => {
      clearTimeout(timer);
      resolve(c);
    });
  });
  await fsp.rm(tempRoot, { recursive: true, force: true }).catch(() => {});
  const line = stdout.split(/\r?\n/).find((l) => l.startsWith('SMOKE_RESULT '));
  if (!line) throw new Error(`状态 ${state} 未输出 SMOKE_RESULT\n${stderr}`);
  const result = JSON.parse(line.slice('SMOKE_RESULT '.length));
  if (!result.ok || code !== 0) throw new Error(`状态 ${state} 渲染失败：${JSON.stringify(result)}\n${stderr}`);
  if (!fs.existsSync(shotPath)) throw new Error(`截图未生成：${shotPath}`);
  console.log(`OK ${state} -> ${shotPath}`);
}

async function main() {
  const args = process.argv.slice(2);
  const names = args.length ? args : Object.keys(STATES);
  for (const name of names) {
    await shootState(name);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
