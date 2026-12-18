'use strict';

/**
 * 写作语气学习（精简版拆书）：只读取前 10 章样本，只分析语言风格。
 * 主进程与渲染器共用（不依赖 Electron / Node 专有 API）。
 */

function str(value) {
  return typeof value === 'string' ? value : value == null ? '' : String(value);
}

function stringArray(value, max = 10, itemMax = 400) {
  let list = [];
  if (Array.isArray(value)) list = value;
  else if (typeof value === 'string' && value.trim()) list = value.split(/\n+/);
  const out = [];
  for (const item of list) {
    let text;
    if (item && typeof item === 'object') {
      text = str(item.text || item.content || item.title || item.name || item.description || JSON.stringify(item));
    } else {
      text = str(item);
    }
    text = text.trim();
    if (!text) continue;
    if (text.length > itemMax) text = text.slice(0, itemMax);
    out.push(text);
    if (out.length >= max) break;
  }
  return out;
}

function extractJsonValue(raw) {
  const text = str(raw).trim();
  if (!text) return null;
  const candidates = [];
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) candidates.push(fenced[1].trim());
  candidates.push(text);
  const firstObj = text.indexOf('{');
  const lastObj = text.lastIndexOf('}');
  if (firstObj >= 0 && lastObj > firstObj) candidates.push(text.slice(firstObj, lastObj + 1));
  const firstArr = text.indexOf('[');
  const lastArr = text.lastIndexOf(']');
  if (firstArr >= 0 && lastArr > firstArr) candidates.push(text.slice(firstArr, lastArr + 1));
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      // try next
    }
  }
  return null;
}

/* ==========================================================================
 * 写作语气学习（精简版拆书：只读前 10 章，只学语言风格，不做剧情/大纲/线索分析）
 * ========================================================================== */

const STYLE_MAX_CHAPTERS = 10;
const STYLE_PER_CHAPTER_CHARS = 2200;

const STYLE_SYSTEM = `你是一位资深的中文小说语言风格编辑和写作教练。
你的唯一任务是学习作者的“写作语气与语言习惯”，帮助另一个 AI 把小说写得更像真人，而不是做剧情分析。
要求：
- 只依据提供的原文样本，不要虚构原作里没有的语言特征。
- 只关注语言层面：叙述口吻、语气温度、句式与节奏、用词与口语度、描写密度、对话写法、情绪表达、段落留白、标点与语气词习惯、真人感的来源。
- 不要分析故事大纲、分卷结构、人物弧光、伏笔线索、主题思想，也不要复述剧情。
- 建议必须具体、可执行；避免“生动形象”“语言优美”“富有感染力”这类空话。
- 可以学习语言风格，但不能要求照抄原句、人物、设定或情节。
- 只输出任务要求的 JSON，不要输出解释或 Markdown 代码块。`;

function styleChapterHeading(chapter, index) {
  const number = chapter && Number(chapter.number) ? Number(chapter.number) : index + 1;
  let title = str(chapter && chapter.title).trim();
  title = title.replace(/^第\s*[0-9一二三四五六七八九十百千万零两]+\s*章[\s：:、.·-]*/u, '').trim();
  return `第${number}章${title ? ` ${title}` : ''}`;
}

/** 只取前 10 章；每章截取开头与结尾的样本，防止整本书撑爆上下文。 */
function sampleStyleChapters(chapters) {
  const source = Array.isArray(chapters) ? chapters : [];
  const picked = source.slice(0, STYLE_MAX_CHAPTERS);
  const parts = [];
  const chaptersMeta = [];
  let sampleChars = 0;
  let totalChars = 0;
  picked.forEach((chapter, index) => {
    const raw = String((chapter && chapter.content) || '').replace(/\r\n?/g, '\n').trim();
    if (!raw) return;
    totalChars += raw.length;
    let clipped = raw;
    let excerpted = false;
    if (raw.length > STYLE_PER_CHAPTER_CHARS) {
      excerpted = true;
      const headLen = Math.round(STYLE_PER_CHAPTER_CHARS * 0.65);
      const tailLen = STYLE_PER_CHAPTER_CHARS - headLen;
      let head = raw.slice(0, headLen);
      const headBreak = head.lastIndexOf('\n');
      if (headBreak > headLen * 0.55) head = head.slice(0, headBreak);
      let tail = raw.slice(-tailLen);
      const tailBreak = tail.indexOf('\n');
      if (tailBreak >= 0 && tailBreak < tail.length * 0.45) tail = tail.slice(tailBreak + 1);
      clipped = `${head}\n……（中略）……\n${tail}`;
    }
    const heading = styleChapterHeading(chapter, index);
    parts.push(`【${heading}${excerpted ? '（节选）' : ''}】\n${clipped}`);
    chaptersMeta.push({
      number: Number(chapter.number) || index + 1,
      title: str(chapter.title),
      sourceChars: raw.length,
      sampledChars: clipped.length,
      excerpted,
    });
    sampleChars += clipped.length;
  });
  return {
    sample: parts.join('\n\n'),
    chapters: chaptersMeta,
    sampledChapterCount: chaptersMeta.length,
    totalChapterCount: picked.length,
    sampleChars,
    totalChars,
  };
}

function normalizeStyleProfile(value) {
  const src = value && typeof value === 'object' ? value : {};
  const dimensions = (Array.isArray(src.dimensions) ? src.dimensions : []).map((item) => {
    if (typeof item === 'string') return { label: '', observation: str(item), rule: '' };
    const d = item && typeof item === 'object' ? item : {};
    return {
      label: str(d.label || d.name || '').trim(),
      observation: str(d.observation || d.analysis || '').trim(),
      rule: str(d.rule || d.instruction || d.imitation || '').trim(),
    };
  }).filter((d) => d.label || d.observation || d.rule).slice(0, 12);
  const dos = stringArray(src.dos || src.rules || src.instructions, 12, 300);
  const donts = stringArray(src.donts || src.avoid, 12, 300);
  const summary = str(src.summary || src.description || '').trim();
  let stylePrompt = str(src.stylePrompt || src.prompt || '').trim();
  if (!stylePrompt) {
    const bits = [];
    if (summary) bits.push(summary);
    if (dos.length) bits.push(`写作时：${dos.join('；')}`);
    if (donts.length) bits.push(`避免：${donts.join('；')}`);
    const rules = dimensions.map((d) => d.rule).filter(Boolean);
    if (rules.length) bits.push(rules.join('；'));
    stylePrompt = bits.join('\n');
  }
  if (!summary && !dimensions.length && !dos.length && !donts.length && !stylePrompt) return null;
  return {
    name: str(src.name || src.title || '').trim() || '未命名写作语气',
    summary,
    dimensions,
    dos,
    donts,
    stylePrompt: stylePrompt.slice(0, 4000),
  };
}

function parseStyleProfile(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  const found = extractJsonValue(text);
  if (found && typeof found === 'object') {
    const candidate = found.styleProfile || found.profile || found;
    const profile = normalizeStyleProfile(candidate);
    if (profile) return profile;
  }
  // JSON 解析失败时，保留 AI 的文字作为可注入的语气要求，避免分析直接失败
  const cleaned = text.replace(/^```[a-zA-Z]*\s*|\s*```$/g, '').trim();
  if (!cleaned) return null;
  return normalizeStyleProfile({
    name: '写作语气（AI 原文）',
    summary: cleaned.slice(0, 500),
    stylePrompt: cleaned.slice(0, 2400),
  });
}

function buildStyleAnalysisMessages({ title, author, sample, chapterCount, focus = [], custom = false }) {
  const focusLabels = { narration: '叙述语气与描写', dialogue: '对白与人物语言', rhythm: '句式与节奏' };
  const focusKeys = (Array.isArray(focus) ? focus : []).filter((f) => focusLabels[f]);
  const focusText = focusKeys.length ? focusKeys.map((f) => focusLabels[f]).join('、') : '全部语言层面';
  const sampleNote = custom
    ? '用户手动提供的自定义样本（只依据这段样本分析，不要假设样本之外的原作特征）'
    : `前 ${chapterCount || STYLE_MAX_CHAPTERS} 章；每章最多取约 ${STYLE_PER_CHAPTER_CHARS} 字样本`;
  const user = `【任务：只学习写作语气（${custom ? '自定义样本' : `前 ${STYLE_MAX_CHAPTERS} 章`}）】
下面是一本参考小说的写作样本，只用来分析作者的“写作语气与语言习惯”。
不要复述剧情，不要分析大纲、结构、人物、线索或伏笔。

【参考书】《${str(title) || '未命名'}》${author ? `／${str(author)}` : ''}
【本次只读取】${sampleNote}
【本次学习重点】${focusText}${focusKeys.length ? '（未选中的语言层面可以简略带过，但仍只做语言分析）' : '（默认全部）'}
【原文样本开始】
${str(sample)}
【原文样本结束】

【只关注这些语言层面】
1. 叙述语气与情绪温度：冷静/热烈、克制/直白、亲近/疏离、幽默/严肃等。
2. 句式与节奏：长短句比例、停顿方式、段落长度、句子衔接习惯。
3. 用词与口语度：书面/口语、动词是否具体、形容词密度、是否有方言或网感词。
4. 描写密度：动作、心理、环境、感官细节各占多少，什么时候留白。
5. 对话风格：人物说话的节奏、潜台词、标点与语气词、对白与动作的配合。
6. 情绪表达：直接说出，还是用动作/细节/停顿侧写。
7. 叙事视角：人称、视角人物的限制、叙述者介入程度。
8. 真人感来源：不完美但自然的地方、避免的“AI 腔”、作者独特的小习惯。
9. 标志性习惯：反复出现的句式、意象、标点、章末语气等。

【输出要求】
只输出一个 JSON 对象，不要使用代码块：
{
  "name": "给这种写作语气起个 16 字以内的名字",
  "summary": "两三句话概括它的语言气质，以及为什么读起来像真人",
  "dimensions": [
    { "label": "语气基调", "observation": "观察到的特征（说明依据，不要编造）", "rule": "写作时如何做到" },
    { "label": "句式与节奏", "observation": "...", "rule": "..." },
    { "label": "用词与口语度", "observation": "...", "rule": "..." },
    { "label": "描写密度", "observation": "...", "rule": "..." },
    { "label": "对话风格", "observation": "...", "rule": "..." },
    { "label": "情绪表达", "observation": "...", "rule": "..." },
    { "label": "叙事视角", "observation": "...", "rule": "..." },
    { "label": "真人感要点", "observation": "...", "rule": "..." }
  ],
  "dos": ["给写作者的 5–8 条具体可执行指令"],
  "donts": ["需要避免的 AI 腔、套话、过度解释或套路化写法"],
  "stylePrompt": "一段 150–300 字的中文写作语气要求，用第二人称写给 AI；要求它模仿这种语气、让文字更像真人；不要提到参考书名、原作人物和剧情，不要要求复述原句。"
}
【纪律】
- 不要分析剧情，不要输出大纲、人物弧光、伏笔清单或经验卡。
- 所有观察必须来自上面的语言样本；不确定时用“样本中未能确定”。
- dos/donts 必须具体到可以照着改稿，不能是空泛夸赞。`;
  return [
    { role: 'system', content: STYLE_SYSTEM },
    { role: 'user', content: user },
  ];
}

const AnalysisCore = {
  STYLE_MAX_CHAPTERS,
  STYLE_PER_CHAPTER_CHARS,
  STYLE_SYSTEM,
  sampleStyleChapters,
  normalizeStyleProfile,
  parseStyleProfile,
  buildStyleAnalysisMessages,
};

if (typeof module !== 'undefined' && module.exports) module.exports = AnalysisCore;
if (typeof window !== 'undefined') window.AnalysisCore = AnalysisCore;
