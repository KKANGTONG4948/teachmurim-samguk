/* 삼국지 독해·형세도 — 자료 연결
   · 사전 후보 판별(중국어 원문으로 뜻 고르기)
   · 상태창에서 연호·계절·장소 읽기
   · 사건·지역 자료를 시점에 맞춰 접어 형세 만들기
   자료: 삼국지 확장 자료집 v2 (data/*.json). 이 파일은 화면(DOM)을 건드리지 않는다. */

const HAN_RE = /[㐀-鿿]/;
const HANGUL_RE = /[가-힣]/;
const escRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const T2S_SRC = '陽阳內内東东農农馮冯風风潁颍陳陈魯鲁濟济陰阴廣广樂乐萊莱齊齐鉅巨間间趙赵漁渔遼辽黨党雲云門门隴陇漢汉張张為为巂嶲長长廬庐吳吴會会蒼苍鬱郁許许鄴邺業业壽寿鄭郑薊蓟晉晋臨临菑淄龍龙編编譙谯陸陆麥麦軍军倉仓關关馬马壺壶鄲郸鮮鲜隸隶兗兖荊荆揚扬涼凉縣县國国';
const T2S = new Map();
for (let i = 0; i < T2S_SRC.length; i += 2) T2S.set(T2S_SRC[i], T2S_SRC[i + 1]);
export const simp = s => Array.from(String(s || ''), c => T2S.get(c) || c).join('');
const list = (x, ...keys) => {
  if (Array.isArray(x)) return x;
  if (!x || typeof x !== 'object') return [];
  for (const k of keys) if (Array.isArray(x[k])) return x[k];
  return Object.values(x).find(Array.isArray) || [];
};
const uniq = a => [...new Set(a)];
// (Object.hasOwn은 iOS 15.3 이하 Safari에 없다)
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

const FILES = {
  calendar: 'calendar.json', eventsH: 'events.history.json', eventsR: 'events.romance.json',
  links: 'event-links.json', views: 'event-views.json', overviews: 'regional-overviews.json',
  aliases: 'map-and-aliases.json', peopleCards: 'people.snapshots.json', glossary: 'glossary.json',
  lookup: 'glossary.lookup.json', policies: 'policies.json', map: 'map.json', strongholds: 'strongholds.json',
};
export async function loadPack(v) {
  const out = {};
  await Promise.all(Object.entries(FILES).map(async ([k, f]) => {
    try {
      const r = await fetch(new URL(`../data/${f}?v=${v}`, import.meta.url));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      out[k] = await r.json();
    } catch (e) { console.warn('[삼국지 형세도] 자료 읽기 실패: ' + f, e); out[k] = null; }
  }));
  return out;
}

/* ───────── 사전: 표기 → 후보, 원문 한자로 뜻 고르기 ───────── */
export function buildLexicon(pack) {
  const lookup = pack.lookup || {}, refs = lookup.references || {}, forms = lookup.forms || {};
  const hanOf = new Map(), koForms = new Map(), hanIndex = new Map();
  const addHan = (key, h) => {
    if (!h || !HAN_RE.test(h)) return;
    for (const v of uniq([h, simp(h)])) {
      (hanOf.get(key) || hanOf.set(key, new Set()).get(key)).add(v);
      if (v.length >= 2) { const a = hanIndex.get(v) || hanIndex.set(v, []).get(v); if (!a.includes(key)) a.push(key); }
    }
  };
  for (const [form, ids] of Object.entries(forms)) {
    const keys = uniq(ids.map(id => refs[id] && refs[id].popupKey).filter(Boolean));
    if (!keys.length) continue;
    if (HANGUL_RE.test(form)) { if (form.length >= 2) koForms.set(form, keys); }
    else if (HAN_RE.test(form)) keys.forEach(k => addHan(k, form));
  }
  for (const r of Object.values(refs)) String(r.hanja || '').split(/[·,\/\s()（）]+/).forEach(h => addHan(r.popupKey, h));
  const byKey = new Map();
  for (const g of list(pack.glossary, 'entries')) if (g && g.popupKey) byKey.set(g.popupKey, g);
  let maxHan = 2;
  for (const k of hanIndex.keys()) if (k.length > maxHan) maxHan = k.length;
  const formsByKey = new Map();
  for (const [form, keys] of koForms) keys.forEach(k => (formsByKey.get(k) || formsByKey.set(k, []).get(k)).push(form));
  return { koForms, hanOf, hanIndex, byKey, formsByKey, maxHan: Math.min(maxHan, 10) };
}

/** 원문(중국어)에서 사전 한자 표기를 찾는다. 긴 표기 우선. → [{form, keys}] */
export function scanHan(lex, text, limit = 24) {
  const out = [], seen = new Set();
  const t = String(text || '');
  for (let i = 0; i < t.length && out.length < limit; i++) {
    if (!HAN_RE.test(t[i])) continue;
    for (let n = Math.min(lex.maxHan, t.length - i); n >= 2; n--) {
      const f = t.substr(i, n), keys = lex.hanIndex.get(f);
      if (!keys) continue;
      if (!seen.has(keys[0])) { seen.add(keys[0]); out.push({ form: f, keys }); }
      i += n - 1;
      break;
    }
  }
  return out;
}

/** 같은 표기가 한 대목에 여러 번 나오고 원문에도 후보 한자가 같은 수만큼 나오면, 나온 순서대로 짝짓는다.
 *  ko: { text: 그 대사(또는 문단)의 번역문, at: 그 안에서 지금 보는 표기의 자리 } → 후보 열쇠 | null */
function pickByOrder(lex, form, m, text, ko) {
  if (!ko || !ko.text || ko.at == null) return null;
  const kpos = [];
  for (let i = ko.text.indexOf(form); i >= 0; i = ko.text.indexOf(form, i + form.length)) kpos.push(i);
  if (kpos.length < 2) return null;
  let nth = kpos.findIndex(p => ko.at >= p - 1 && ko.at < p + form.length);
  if (nth < 0) nth = kpos.findIndex(p => p >= ko.at - 2);
  if (nth < 0) return null;
  const zpos = [];
  for (const k of m) for (const h of lex.hanOf.get(k) || []) for (let i = text.indexOf(h); i >= 0; i = text.indexOf(h, i + h.length)) if (!zpos.some(x => x.at === i)) zpos.push({ at: i, key: k });
  zpos.sort((a, b) => a.at - b.at);
  return zpos.length === kpos.length ? zpos[nth].key : null;
}
/** 한국어 표기 하나의 뜻을 고른다. ev: {quote, para, full, han, koQuote, koPara} — 그 대사·문단·메시지 전체의 원문, 원문에 한자가 있는지,
 *  그리고 그 대사·문단의 번역문에서 이 표기가 놓인 자리(같은 표기가 여러 번 나올 때 순서로 가리는 데 쓴다) */
export function resolveForm(lex, form, cands, ev, tail, flags = {}) {
  if (!cands || !cands.length) return null;
  const inText = (keys, text) => !text ? [] : keys.filter(k => { const hs = lex.hanOf.get(k); if (hs) for (const h of hs) if (text.includes(h)) return true; return false; });
  const hit = text => inText(cands, text);
  // flags.rivals: 표기는 같지만 지금 꺼 둔 사전·숨긴 용어라 후보에서 빠진 말(삼국지만 켰을 때의 官道 = 무협 사전의 ‘큰길’).
  // 이 자리의 원문 한자가 그쪽이면 켜 둔 후보로 단정하지 않고 { rival: 그 열쇠 }를 돌려준다
  const rivals = (flags.rivals || []).filter(k => !cands.includes(k) && lex.hanOf.get(k));
  const paren = /^\s*[(（\[]\s*([㐀-鿿]{1,8})\s*[)）\]]/.exec(tail || '');
  if (paren) {
    const has = k => { const hs = lex.hanOf.get(k); return hs && (hs.has(paren[1]) || hs.has(simp(paren[1]))); };
    const m = cands.filter(has);
    if (m.length) return { key: m[0], others: [], sure: true };
    const r = rivals.find(has);
    if (r) return { rival: r, others: cands.slice(), sure: true, via: 'paren' };
  }
  const exact = cands.includes(form) ? form : null;
  if (ev && ev.han) {
    // 고른 자리에 가까운 원문부터 본다: 그 대사 → 그 문단 → 메시지 전체. 켜 둔 후보든 꺼 둔 말이든 한자가 처음 나오는 범위에서 멈춘다
    let m = [], rv = [], via = '', src = '', ko = null;
    for (const [name, text, k] of [['quote', ev.quote, ev.koQuote], ['para', ev.para, ev.koPara], ['full', ev.full, null]]) { if (!text) continue; m = hit(text); rv = inText(rivals, text); if (m.length || rv.length) { via = name; src = text; ko = k || null; break; } }
    if (rv.length) {
      if (!m.length) return { rival: rv[0], others: cands.slice(), sure: true, via };
      // 같은 범위에 켜 둔 후보와 꺼 둔 말의 한자가 함께 나온다: 순서로 가리고, 못 가리면 확정하지 않는다
      const byOrder = pickByOrder(lex, form, [...m, ...rv], src, ko);
      if (byOrder && rv.includes(byOrder)) return { rival: byOrder, others: m.slice(), sure: false, why: 'order', via };
      if (byOrder) return { key: byOrder, others: m.filter(k => k !== byOrder), rivals: rv, sure: false, why: 'order', via };
      const key = exact && m.includes(exact) ? exact : m[0];
      return { key, others: m.filter(k => k !== key), rivals: rv, sure: false, why: 'both', via };
    }
    if (m.length === 1) return { key: m[0], others: [], sure: true, via };
    if (m.length > 1) {
      // 한 대목에 官渡·官道처럼 후보가 둘 다 나온다: 번역문에서 몇 번째 ‘관도’인지와 원문의 순서를 맞춰 고른다
      const byOrder = pickByOrder(lex, form, m, src, ko);
      if (byOrder) return { key: byOrder, others: m.filter(k => k !== byOrder), sure: false, why: 'order', via };
      const key = exact && m.includes(exact) ? exact : m[0];
      return { key, others: m.filter(k => k !== key), sure: false, why: 'both', via };
    }
    if (flags.common) return null;
    if (exact) return { key: exact, others: cands.filter(k => k !== exact), sure: false, why: 'none' };
    if (cands.length === 1) return form.length >= 3 ? { key: cands[0], others: [], sure: false, why: 'none' } : null;
    return { key: cands[0], others: cands.slice(1), sure: false, why: 'none' };
  }
  if (flags.common) return null;
  if (exact) return { key: exact, others: cands.filter(k => k !== exact), sure: cands.length === 1, why: cands.length > 1 ? 'nohan' : '' };
  if (cands.length === 1) return form.length >= 3 ? { key: cands[0], others: [], sure: true } : null;
  return { key: cands[0], others: cands.slice(1), sure: false, why: 'nohan' };
}

/* ───────── 메시지 본문 다듬기: 상태창·선택지·이미지 호출을 걷어낸다 ───────── */
const META_TAGS = 'state|status|statusblock|status_block|stat|stats|info|infoblock|panel|hud|choices|choice|options|option|select|selection|branch|details|summary|updatevariable|variables?|memo|notes?|image|images|img|pic|picture|illust|gen_?image|think|thinking|reasoning|tableedit|meta|system|ooc|plot|recap|tracker|scene_?tracker|datetime|calendar|statusbar|status_bar';
export function splitMessage(raw) {
  let s = String(raw || '');
  const status = [], choices = [];
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(new RegExp(`<(${META_TAGS})\\b[^>]*>([\\s\\S]*?)<\\/\\1\\s*>`, 'gi'), (m, tag, inner) => {
    const t = tag.toLowerCase();
    if (/choice|option|select|branch/.test(t)) choices.push(inner);
    else if (/^(state|status|stat|info|panel|hud|plot|recap|memo|note|meta|system|details|summary|tracker|scene|datetime|calendar)/.test(t)) status.push(inner);
    return '\n';
  });
  s = s.replace(/```[\s\S]*?```/g, m => { status.push(m.replace(/```\w*/g, '')); return '\n'; });
  const more = moreStatus(s);
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/<img\b[^>]*>/gi, '')
    .replace(/\[(?:img|image|pic|이미지)\s*[:=][^\]]*\]/gi, '').replace(/\{\{(?:img|image|pic)[^}]*\}\}/gi, '');
  s = s.split('\n').filter(line => {
    if (/^\s*[◆◇■□▶▷►]\s*[\w가-힣一-鿿 ]{1,14}\s*[:：]/.test(line)) { status.push(line); return false; }
    return true;
  }).join('\n');
  s = s.replace(/<\/?[a-z][^>]*>/gi, '');
  return { body: s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(), status: status.join('\n'), choices: choices.join('\n'), more };
}
/* 날짜·장소를 읽을 때만 상태창으로 치는 것(본문에서 걷어내지 않고, 독해에는 쓰지 않는다). 상태창을 그려 주는 정규식 스크립트들이 쓰는 꼴이다
   · 태그 쌍: <loc>0197.03.15 수|하비</loc>, <date>…</date>, <vnstat>…</vnstat>, <watch>…</watch>
     이름이 날짜·장소·상태를 뜻하거나(여러 줄이어도 된다), 한 줄 안에서 칸을 ‘|’로 나눈 것. HTML 꾸밈 태그와 선택지, <thought> 같은 것은 뺀다
   · 대괄호 블록: [PHONEBAR]…[/PHONEBAR], [STATUS]…[/STATUS] (이름이 그렇거나 칸을 ‘|’로 나눈 것). 길면 앞부분만 본다
   · ‘|’로 칸을 나눈 대괄호 한 줄(머리말이 상태창 이름인 것): [Status|0197-03-15 …|☀️|하비|…], [HUD|…], [Status: … | … | …]
   · 📅·🗓·📆·📍로 시작하는 줄, ‘🗓 날짜⏎📍 장소’ 두 줄
   선택지·미니홈피 블록 안은 보지 않는다.
   이 글에서는 날짜 자리에 적은 날짜만 읽는다(readTime의 opt.more) */
const HTML_TAG = /^(?:a|abbr|article|aside|audio|b|big|blockquote|br|button|caption|center|cite|code|col|colgroup|dd|del|div|dl|dt|em|figcaption|figure|font|footer|form|h[1-6]|header|hr|i|iframe|img|input|ins|kbd|label|li|link|main|mark|nav|ol|p|pre|q|rp|rt|ruby|s|script|section|small|source|span|strike|strong|style|sub|sup|table|tbody|td|tfoot|th|thead|tr|tt|u|ul|video)$/i;
// 날짜 칸이 없는 블록: 선택지·연표·속마음, 미니홈피([BLUE_MINI_STATUS])
const NOT_STATUS = /choice|option|select|branch|timeline|history|thought|think|mini/i;
const STATUS_NAME = /stat|date|time|loc|place|hud|bar|info|watch|scene|when|where|상태|날짜|시간|장소|위치|정보/i;
// 여러 줄짜리 태그·블록에서는 첫 줄과 ‘이름: 값’ 줄만 본다(메모·속마음을 이어 쓴 줄의 날짜는 보지 않는다)
const KEY_LINE = /^[^\p{L}\p{N}]{0,6}[\p{L}\p{N}][\p{L}\p{N} _]{0,19}[ \t]*[:：=]/u;
const keyLines = inner => { let first = true; return inner.split('\n').filter(l => { if (!l.trim()) return false; if (first) { first = false; return true; } return KEY_LINE.test(l); }).join('\n'); };
function moreStatus(s) {
  const out = [], cut = []; // cut: 블록으로 읽은 자리와, 읽지 않는 블록(선택지·미니홈피)의 자리. 아래의 한 줄 꼴은 그 밖에서만 찾는다
  // 여는 것의 자리를 적어 두었다가 닫는 것을 만나면 그 사이를 본다(글 길이에 비례하는 만큼만 일한다)
  const pairs = (re, max, lines, html) => {
    const open = new Map();
    for (let m; (m = re.exec(s));) {
      const name = m[2].toLowerCase();
      if (html && HTML_TAG.test(name)) continue;
      if (!m[1]) { open.set(name, [m.index, re.lastIndex]); continue; }
      const o = open.get(name);
      if (!o) continue;
      open.delete(name);
      if (NOT_STATUS.test(name)) { cut.push([o[0], re.lastIndex]); continue; }
      const inner = s.slice(o[1], Math.min(m.index, o[1] + max)); // 길면 앞부분만 본다(날짜·장소는 앞쪽에 적는다)
      if (STATUS_NAME.test(name) || ((lines || !inner.includes('\n')) && /[|｜]/.test(inner))) { out.push(inner.includes('\n') ? keyLines(inner) : inner); cut.push([o[0], re.lastIndex]); }
    }
  };
  if (s.includes('</')) pairs(/<(\/?)([^\s<>\/!?=|]{1,30})(?:\s[^<>\n]*)?>/g, 2000, false, true);
  if (s.includes('[/')) pairs(/\[(\/?)([^\[\]\n\/|]{1,30})\]/g, 3000, true, false);
  let rest = s;
  if (cut.length) {
    cut.sort((a, b) => a[0] - b[0]);
    const keep = [];
    let p = 0;
    for (const [a, b] of cut) { if (a < p) continue; keep.push(s.slice(p, a)); p = b; }
    keep.push(s.slice(p));
    rest = keep.join('\n');
  }
  // ‘|’로 칸을 나눈 대괄호 한 줄. 머리말이 상태창 이름일 때만 본다([Status|…], [HUD|…], [Status: … | …]).
  // 본문에 적은 ‘[군량 인수 기록 | 0194/09/02 | 낙양]’ 같은 글은 상태창이 아니다. 그 줄 끝까지 본다(칸 안에 ‘[’·‘]’가 들어 있어도 된다)
  if (rest.includes('[')) { const rec = /\[([^\[\]\n|｜:：]{1,40})([|｜:：][^\n]{0,800})/g; for (let m; (m = rec.exec(rest));) if (STATUS_NAME.test(m[1]) && /[|｜]/.test(m[2])) out.push((m[1] + m[2]).replace(/\]\s*$/, '')); }
  // 달력 그림 글자. 바로 아랫줄이 📍이면(🗓 날짜⏎📍 장소) 문장 끝에 붙어 있어도 읽고, 그것을 먼저 본다. 그 밖에는 줄의 맨 앞에 있을 때만 읽는다
  if (/🗓|📅|📆|📍/.test(rest)) {
    const blk = /(?:🗓|📅|📆)[^\n]{1,300}\n[ \t]*📍[^\n]{1,300}/g;
    for (let m; (m = blk.exec(rest));) out.push(m[0]);
    const line = /^[ \t]*(?:🗓|📅|📆|📍)[^\n]{1,300}/gm;
    for (let m; (m = line.exec(rest));) out.push(m[0].trim());
  }
  return out.join('\n');
}

/** 따옴표로 묶인 대사를 차례로 뽑는다. → [{text, at, end}] */
const QUOTE_RE = /[“"「『]([^“”"「」『』\n]{1,600})[”"」』]/g;
export function quotesOf(text) {
  const out = [];
  const t = String(text || '');
  QUOTE_RE.lastIndex = 0;
  let m;
  while ((m = QUOTE_RE.exec(t))) out.push({ text: m[1].trim(), at: m.index, end: m.index + m[0].length });
  return out;
}

/* ───────── 번역문 ↔ 원문 잇기 ───────── */
/** 내용이 같을 때만 같은 값이 나오는 해시(cyrb53). 저장한 해설이 지금 글과 같은 글에서 나온 것인지 가릴 때 쓴다 */
export function hash53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  const t = String(str || '');
  for (let i = 0; i < t.length; i++) {
    const ch = t.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
const bigrams = t => { const out = new Set(); for (let i = 0; i < t.length - 1; i++) out.add(t.substr(i, 2)); return out; };
// 문장 비교표의 한 행이나 열에서 계속 쓰는 값이다. 상대 위치에 따른 점수는 매번 계산한다.
const compact = text => String(text || '').replace(/\s+/g, '');
function koreanPart(text) {
  const k = compact(text);
  return { k, han: (k.match(/[㐀-鿿]{2,}/g) || []).map(x => simp(x)), ask: /[?？]/.test(k.slice(-2)) };
}
function originalPart(lex, text) {
  const z = compact(text);
  if (!z || (z.match(/[㐀-鿿]/g) || []).length <= z.length * 0.3) return { z };
  const terms = lex ? scanHan(lex, z, 10).map(h => {
    const forms = [];
    for (const key of h.keys) {
      forms.push(compact(key));
      for (const f of lex.formsByKey.get(key) || []) forms.push(compact(f));
    }
    return forms;
  }) : [];
  return { z, terms, simple: simp(z), ask: /[?？吗嗎乎耶]/.test(z.slice(-2)) };
}
function compareParts(left, right, pa, pb) {
  const { k } = left, { z, terms } = right;
  if (!k || !z) return 0;
  const pos = 1 - Math.min(1, Math.abs(pa - pb) * 3);
  if (!terms) { // 원문도 한국어인 채팅
    if (k === z) return 1;
    const a = left.grams || (left.grams = bigrams(k)), b = right.grams || (right.grams = bigrams(z));
    let n = 0;
    a.forEach(x => { if (b.has(x)) n++; });
    return 0.8 * (n / Math.max(1, Math.min(a.size, b.size))) + 0.2 * pos;
  }
  const len = Math.exp(-Math.abs(Math.log(k.length / (z.length * 1.9))) * 1.1);
  const seen = terms.length;
  let hit = 0;
  for (const forms of terms) if (forms.some(f => k.includes(f))) hit++;
  for (const x of left.han) if (right.simple.includes(x)) hit += 1.5;
  const anc = seen || hit ? Math.min(1, hit / Math.max(1, Math.min(seen, 3))) : 0;
  const ask = left.ask === right.ask ? 1 : 0;
  return Math.min(1, 0.4 * len + 0.22 * pos + 0.28 * anc + 0.1 * ask + (seen && !hit && k.length > 12 ? -0.06 : 0));
}
/** 드래그 풀이 등 한 쌍만 비교할 때. */
export function pairScore(lex, ko, zh, pa = 0, pb = 0) {
  return compareParts(koreanPart(ko), originalPart(lex, zh), pa, pb);
}
/** 한 메시지의 대사·문단 대조가 끝나면 두 표도 함께 해제된다. */
export function createPairScorer(lex) {
  const left = new Map(), right = new Map();
  return (ko, zh, pa = 0, pb = 0) => {
    if (!left.has(ko)) left.set(ko, koreanPart(ko));
    if (!right.has(zh)) right.set(zh, originalPart(lex, zh));
    return compareParts(left.get(ko), right.get(zh), pa, pb);
  };
}
/** 순서를 지키며 두 줄(n개 ↔ m개)을 잇는다. 1:1, 둘↔하나, 하나↔둘, 건너뛰기를 허용한다.
 *  → map[i] = { j:[원문 순번…], s:점수, kind:'1:1'|'2:1'|'1:2' } | null */
export function alignSeq(n, m, s11, s21 = null, s12 = null, gap = 0.12, base = 0.34) {
  const NEG = -1e9;
  const dp = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(NEG));
  const bk = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
  dp[0][0] = 0;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    if (!i && !j) continue;
    let best = NEG, b = 0, v;
    if (i && j) { v = dp[i - 1][j - 1] + s11(i - 1, j - 1) - base; if (v > best) { best = v; b = 1; } }
    if (i) { v = dp[i - 1][j] - gap; if (v > best) { best = v; b = 2; } }
    if (j) { v = dp[i][j - 1] - gap; if (v > best) { best = v; b = 3; } }
    if (s21 && i > 1 && j) { v = dp[i - 2][j - 1] + s21(i - 2, j - 1) - base; if (v > best) { best = v; b = 4; } }
    if (s12 && i && j > 1) { v = dp[i - 1][j - 2] + s12(i - 1, j - 2) - base; if (v > best) { best = v; b = 5; } }
    dp[i][j] = best; bk[i][j] = b;
  }
  const map = new Array(n).fill(null);
  let i = n, j = m;
  while (i > 0 || j > 0) {
    const b = bk[i][j];
    if (b === 1) { map[i - 1] = { j: [j - 1], s: s11(i - 1, j - 1), kind: '1:1' }; i--; j--; }
    else if (b === 2) i--;
    else if (b === 3) j--;
    else if (b === 4) { const sc = s21(i - 2, j - 1); map[i - 1] = { j: [j - 1], s: sc, kind: '2:1' }; map[i - 2] = { j: [j - 1], s: sc, kind: '2:1' }; i -= 2; j--; }
    else if (b === 5) { map[i - 1] = { j: [j - 2, j - 1], s: s12(i - 1, j - 2), kind: '1:2' }; i--; j -= 2; }
    else break;
  }
  return map;
}

/* ───────── 연호·계절·장소 읽기 ───────── */
const SEASONS = ['봄', '여름', '가을', '겨울'];
const SI = { 봄: 0, 여름: 1, 가을: 2, 겨울: 3 };
export const seasonOfMonth = m => (m ? SEASONS[Math.min(3, Math.floor((m - 1) / 3))] : null);
/** 형세도가 다루는 서기 연도(‘시점 바꾸기’로 고를 수 있는 범위, 연호 없이 적은 연도를 읽는 범위) */
export const YEAR_MIN = 180, YEAR_MAX = 289;
// 연호 없이 서기 연도만 적은 것은 상태창에서, 날짜를 적는 자리일 때만 읽는다(본문에서는 읽지 않는다).
//  · 자리: 칸의 맨 앞(‘197년 3월 15일 | 하비’, ‘📅 197年 春’)이거나 날짜 칸 이름 바로 뒤(‘날짜: 197년 3월’, ‘[시간] 197년’, ‘year: 197’)
//  · 꼴: 해 바로 뒤가 달·계절이거나(‘197년 3월’, ‘197年 春’, ‘197年初’) 칸이 끝나야 한다(줄 끝, ‘|’·‘,’·‘/’·‘◆’·괄호 따위)
//  · 그 밖의 칸(출생·수령·생몰·건국 따위)과 문장 속의 수는 읽지 않는다. 날짜를 다 읽어 내려 하지 않는다:
//    못 읽으면 앞 상태창의 날짜를 쓰거나 ‘시점 바꾸기’로 고른다
const YEAR_TAIL = '(?=[*_]{0,3}[^\\S\\r\\n]{0,3}(?:$|[\\r\\n|｜,，、·・/)）\\]】」』}"\'<(（;；◆◇•●▪■□]' +
  '|(?:[윤閏闰]\\s?)?(?:\\d{1,2}|[正元腊臘一二三四五六七八九十]{1,3})\\s{0,2}[월月]|정월' +
  '|(?:[초늦한]|이른\\s?|[初早仲晚暮孟季盛深隆])?(?:[春夏秋冬]|봄|여름|가을|겨울)|(?:spring|summer|autumn|fall|winter)\\b' +
  '|(?:[初末底]|초|말)(?:[\\s,，。.]|$)))';
const YEAR_BARE = new RegExp('(^|[^\\d.,])0?(\\d{3})(?!\\d|[.,]\\d)(\\s{0,2}[년年])?' + YEAR_TAIL, 'gi');
// 숫자로만 적은 날짜(‘0197/03/15’, ‘197.3.15’, ‘197-03-15’). 해는 세 자리(앞에 0을 붙여도 된다), 가름 기호는 두 번 같아야 한다
const DATE_NUM = /(^|[^\d.,\/\-])0?(\d{3})([.\/\-])\s?(\d{1,2})\3\s?(\d{1,2})(?!\d|[.\/\-]\d)/g;
const AD_AT = new RegExp('(?:公元|西元|서기|기원후|AD)\\s*0?(\\d{3})(?!\\d|[.,]\\d)(?:\\s{0,2}[년年])?' + YEAR_TAIL, 'gi');
// 칸을 나누는 것: 줄바꿈, ‘|’, ◆ 같은 머리표, 줄을 바꾸는 태그
const FIELD_CHARS = '\r\n|｜◆◇•●▪■□▶▷►';
const FIELD_CODES = new Set(Array.from(FIELD_CHARS, c => c.charCodeAt(0)));
const FIELD_SPLIT = new RegExp('[' + FIELD_CHARS + ']');
const PIPE_SPLIT = /[\r\n|｜]/;
/** 글을 앞에서부터 한 번만 훑으며, 물은 자리가 든 칸의 처음(start), 그 줄에서 앞에 놓인 ‘|’의 수(pipes), ‘|’로 칸을 나눈 줄인가(piped)를 알려 준다.
 *  자리는 늘어나는 차례로 물어야 한다. ‘|’로 칸을 나눈 줄에서는 ‘|’만 칸을 나눈다(칸 안의 •·◆·▶는 꾸밈이다).
 *  ‘|’로 시작하는 줄(표)은 pipes를 세지 않는다 */
function fieldsOf(s) {
  let seen = 0, start = 0, pipes = 0, piped = false, table = false, blank = true, line = -1;
  const enter = i => {
    let e = s.indexOf('\n', i);
    if (e < 0) e = s.length;
    line = i; start = i; pipes = 0; table = false; blank = true; piped = /[|｜]/.test(s.slice(i, e));
  };
  return at => {
    if (line < 0) enter(0);
    for (; seen < at; seen++) {
      const c = s.charCodeAt(seen);
      if (c === 10) enter(seen + 1);
      else if (c === 124 || c === 65372) { if (blank) table = true; else if (!table) pipes++; blank = false; start = seen + 1; }
      else { if (blank && c !== 32 && c !== 9 && c !== 13) blank = false; if (c === 13 || (!piped && FIELD_CODES.has(c))) start = seen + 1; }
    }
    return { start, pipes, piped };
  };
}
const FIELD_TAG = /<\/?(?:br|div|p|li|tr|hr|h[1-6])\b[^<>]*>/gi;
const DATE_WORD = '작중|극중|현재|지금|오늘|날짜|일시|일자|시간|시각|시점|시기|때|연도|년도|연월일|연월|년월일|년월|연호|기년|상태|정보|current|ingame|inworld|date|time|year|era|when|now|today|status|info' +
  '|当前|當前|现在|現在|今日|日期|日时|日時|时间|時間|时刻|時刻|时期|時期|年份|年月日|年月|纪年|紀年|年号|年號|日付';
const DATE_LABEL = new RegExp('^(?:' + DATE_WORD + '){0,3}$', 'i');
const YEAR_LABEL = new RegExp('^(?:' + DATE_WORD + '){0,2}(?:연도|년도|year|年份)$', 'i');
/** 해 앞에 적힌 칸 이름(그 칸의 처음 start부터 해 at까지에서 태그와, 글자·숫자가 아닌 것을 뺀다. 앞뒤의 ‘:’도 뺀다).
 *  칸의 맨 앞이면 ''. 범위의 끝 해(‘~212년’)이거나 칸이 400자를 넘게 길어 처음을 가릴 수 없으면 null(읽지 않는다) */
function fieldLabel(s, start, at) {
  if (at === start) return '';
  const far = at - start > 400, p = s.slice(far ? at - 400 : start, at);
  if (/[~～∼〜]\s{0,3}$/.test(p)) return null;
  let cut = far ? -1 : 0;
  if (p.includes('<')) { FIELD_TAG.lastIndex = 0; for (let m; (m = FIELD_TAG.exec(p));) cut = m.index + m[0].length; }
  if (cut < 0) return null;
  return p.slice(cut).replace(/<[^<>]*>|&[#\w]{1,8};/g, '').replace(/[^\p{L}\p{N}:：=]/gu, '').replace(/^[:：=]+|[:：=]+$/g, '');
}
// 날짜 앞에 먼저 적은 시각·요일(‘Date: 07:24, Wed, 0197-03-15’, ‘… Wednesday, …’)
const CLOCK_END = /(?:\d{1,2}[:：]\d{2}(?:[:：]\d{2})?|am|pm|오전|오후|[上下]午|午[前後后]|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|[월화수목금토일]요일|[月火水木金土日]曜日?|星期.|周.)$/i;
/** 날짜 자리의 칸 이름: 칸의 맨 앞이면 '', 칸 이름이 want(날짜를 뜻하는 낱말)이면 그 이름, 날짜 자리가 아니면 null. 날짜 앞의 시각·요일은 칸 이름에서 뺀다 */
function dateLabel(s, start, at, want) {
  let lab = fieldLabel(s, start, at);
  if (lab == null) return null;
  for (let i = 0; i < 4 && lab && !want.test(lab); i++) { const m = CLOCK_END.exec(lab); if (!m) return null; lab = lab.slice(0, m.index).replace(/[:：=]+$/, ''); }
  return want.test(lab) ? lab : null;
}
// 해 뒤에 이어 적은 달·날(‘(197년) 봄 3월 15일’)
const DATE_REST = /(?:[ \t]*[(（][^)）\n]{0,10}[)）])?[ \t·・,，]*(?:(?:[春夏秋冬]|봄|여름|가을|겨울)[ \t·・,，]*)?(?:(?:正|元|腊|臘|[一二三四五六七八九十]{1,3}|\d{1,2})[ \t]*[월月](?:[ \t]*(?:[一二三四五六七八九十廿卅]{1,3}|\d{1,2})[ \t]*[일日号號])?)?/y;
const restEnd = (s, i) => { DATE_REST.lastIndex = i; const m = DATE_REST.exec(s); return m ? i + m[0].length : i; };
/** 날짜 바로 뒤에 조사가 붙어 문장으로 이어지는가(‘195년 8월 8일의 비보’, ‘겨울잠’, ‘建安元年的那封信’). 요일과 ‘초·말·상순’은 날짜의 일부로 본다 */
const trails = (s, end) => end > 0 && end < s.length && /[년年월月일日号號\d봄름을울春夏秋冬]/.test(s[end - 1]) &&
  (/[가-힣]/.test(s[end]) ? !'월화수목금토일초말중상하경쯤'.includes(s[end]) : '的之のにへでがをはも'.includes(s[end]));
// 달·계절을 적은 칸: 달·계절로 시작하거나(‘3월 15일’, ‘三月十五日’, ‘孟冬’), 칸 이름이 달·계절인 것(‘월 : 4월’, ‘季=夏’).
// 한자 달·계절 뒤에 다른 한자가 이어지면 지명 따위로 본다(‘五月亭’, ‘夏口’)
const PART_FIRST = new RegExp('^[^\\p{L}\\p{N}]{0,4}(?:(?:월|달|月份?|month|계절|季[节節]?|[时時][节節]|season)\\s*[:：=]\\s*\\S' +
  '|(?:正|元|腊|臘|[一二三四五六七八九十]{1,3}|\\d{1,2})\\s*(?:월(?:\\s*\\d{1,2}\\s*일)?|月(?:\\s*初?[一二三四五六七八九十廿卅]{1,3}[日号號]?|\\s*\\d{1,2}\\s*[日号號]|[上中下]旬|[初末底中])?(?![㐀-鿿]))' +
  '|(?:[초늦한]|이른\\s?|[初早仲晚暮孟季盛深隆])?(?:[春夏秋冬][季天]?(?:(?=\\s*(?:正|元|腊|臘|[一二三四五六七八九十]{1,3})\\s*月)|(?![㐀-鿿]))|봄|여름|가을|겨울))', 'iu');
// 시각·요일만 적은 칸(‘07:24 PM’, ‘2 PM’, ‘오후 1시 30분’, ‘정오’, ‘수요일’, ‘(수)’)
const DAY_PART = 'a\\.?m\\.?|p\\.?m\\.?|오전|오후|새벽|아침|저녁|심야|정오|자정|noon|midnight|dawn|morning|afternoon|evening|night|[上下中正]午|午[前後后夜]|凌晨|早上|傍晚|晚上';
const TIME_TOKEN = new RegExp('(?:' + DAY_PART + ')\\s*\\d{1,2}(?![\\d:：시時时点點])|\\d{1,2}\\s*(?:a\\.?m\\.?|p\\.?m\\.?)|\\d{1,2}\\s?[:：]\\s?\\d{2}(?:\\s?[:：]\\s?\\d{2})?|\\d{1,2}\\s?[시時时点點](?:\\s?\\d{1,2}\\s?[분分])?(?:\\s?반)?|' + DAY_PART +
  '|[월화수목금토일]요일|[月火水木金土日]曜日?|星期.|周[一二三四五六日天]|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|[월화수목금토일月火水木金土日낮밤]', 'gi');
const timeOnly = c => { const r = c.replace(TIME_TOKEN, ''); return r !== c && !/[\p{L}\p{N}]/u.test(r); };
// 장소 칸 이름
const SEAT_WORD = 'seat|location|loc|place|where|地点|地點|位置|所在地?|场所|場所|现在位置|現在地|现在地|현재\\s*위치|현재지|소재지|장소|위치';
const SEAT_RX = new RegExp('(?:' + SEAT_WORD + ')\\s*[:：=]\\s*([^\\n◆|]+)', 'gi');
const SEAT_LEAD = new RegExp('현재|지금|current|当前|當前|现在|現在|' + SEAT_WORD, 'gi');
/** 장소 이름표가 붙은 글 → { val, end }. strict: 칸의 맨 앞에 붙은 것만. 아니면 rc.1처럼 칸 가운데의 것도 읽되,
 *  ‘|’로 칸을 나눈 줄의 넷째 칸부터는 칸의 맨 앞에 붙은 것만 읽는다(속마음·날씨에 섞인 ‘장소: 허도’는 지금 있는 곳이 아니다) */
function seatIn(s, strict) {
  if (!s) return null;
  const field = fieldsOf(s);
  SEAT_RX.lastIndex = 0;
  for (let m; (m = SEAT_RX.exec(s));) {
    const f = field(m.index);
    if ((m.index - f.start <= 40 && !/[\p{L}\p{N}]/u.test(s.slice(f.start, m.index).replace(SEAT_LEAD, ''))) || (!strict && f.pipes <= 2)) return { val: m[1], end: m.index + m[0].length };
  }
  return null;
}
const PIN_AT = /(?:^|[\n|｜])[^\p{L}\p{N}\n|｜]{0,12}📍[^\p{L}\p{N}\n|｜]*([^\n]{1,300})/u;
/* 날짜 뒤에 적은, 이름 없는 장소 칸(같은 줄). 지도에 있는 곳일 때만 장소로 본다. 모르겠으면 비워 둔다(지도에 현재 위치를 그리지 않는다) */
const restLine = (s, from) => s.slice(from, from + 400).split(/[\r\n]/)[0].replace(/<[^<>]*>/g, '');
const placeOk = (c, isPlace) => { const k = c.search(/[:：=]/); return isPlace(k < 0 ? c : c.slice(0, k)); }; // ‘Time: …’처럼 이름이 붙은 칸은 장소가 아니다(‘하비: 성루’는 장소)
/** 다음 칸(‘이름|날짜|장소|날씨’): 시각·요일 칸과 글자 없는 칸(☀️)을 건너뛴 첫 칸만 본다 */
function placeNext(s, from, isPlace) {
  for (const f of restLine(s, from).split(/[|｜]/).slice(1, 4)) {
    const c = f.trim();
    if (!/[\p{L}\p{N}]/u.test(c) || timeOnly(c)) continue;
    return placeOk(c, isPlace) ? c : '';
  }
  return '';
}
/** 날짜 칸 안(‘… pm 2:00 · ☀️ / 하비 성루’): ‘/’·‘·’ 뒤의 글 */
function placeIn(s, from, isPlace) {
  for (const f of restLine(s, from).split(/[|｜]/)[0].split(/[\/·]/).slice(1)) { const c = f.trim(); if (c && placeOk(c, isPlace)) return c; }
  return '';
}
const CN = { '〇': 0, '零': 0, '一': 1, '二': 2, '两': 2, '兩': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
function cnNum(s) {
  if (!s) return null;
  if (/^\d+$/.test(s)) return +s;
  if (s === '元' || s === '원' || s === '正') return 1;
  if (s === '腊' || s === '臘') return 12;
  s = s.replace(/廿/g, '二十').replace(/卅/g, '三十');
  const i = s.indexOf('十');
  if (i >= 0) {
    const n = (i > 0 ? (CN[s[i - 1]] ?? 0) : 1) * 10 + (i < s.length - 1 ? (CN[s[i + 1]] ?? 0) : 0);
    return n || null;
  }
  let out = '';
  for (const c of s) { if (CN[c] == null) return null; out += CN[c]; }
  return out ? +out : null;
}
const SEASON_WORD = { 春: '봄', 夏: '여름', 秋: '가을', 冬: '겨울', 봄: '봄', 여름: '여름', 가을: '가을', 겨울: '겨울', spring: '봄', summer: '여름', autumn: '가을', fall: '가을', winter: '겨울' };

// 날짜 칸이 고정된 두 형식만 따로 본다. 부제·날씨가 ‘날짜: …’로 시작해도 현재 날짜가 아니다.
// 원문을 바꾸지 않고 날짜 검색용 문자열에서만 다른 칸을 비운다. 위치를 찾을 때 쓸 글자 위치는 그대로다.
function dateFieldsOnly(text) {
  if (!text || !text.includes('|')) return text;
  return text.replace(/^[^|\r\n]*\|[^\r\n]*/gm, line => {
    const cells = line.split('|', 11);
    let slot;
    // Matcha: 이름 | 날짜 | 장소 | 날씨 | 감정. 같은 stat 태그를 쓰는 보석의 Date 칸은 일반 규칙을 따른다.
    if (cells.length === 5 && /^(?:—|(?:[💚😊😌😠😢😨😳😲🤔🤨😑😴🥺😏😣😐] ?){1,2})$/u.test(cells[4].trim())) slot = 1;
    // 몹싸: MM/DD | 요일 | 때 | 장소 | 날씨 | 부제 | 단계 | 곁말. 코드 블록 안에서는 태그가 남아 있다.
    else if (cells.length >= 5 && cells.length <= 10 &&
      /^(?:<mp100>)?(?:\d{4}[./-])?(?:\d{1,2}|\?{1,2})\/(?:\d{1,2}|\?{1,2})$/i.test(cells[0].replace(/[\s\p{Cf}]/gu, '')) &&
      /^(?:sun|cloud|rain|snow|storm|fog|wind|맑음|흐림|비|눈|뇌우|안개|바람|晴れ|曇り|雨|雪|雷雨|霧|風)$/i.test(cells[4].replace(/[\s\p{Cf}]/gu, ''))) slot = 0;
    else return line;
    // ‘건안 2년 | 3월 15일’처럼 다음 칸 전체가 달·계절인 기존 표기도 허용한다.
    const part = cells[2].trim();
    const match = slot === 1 && PART_FIRST.exec(part);
    const split = match && match[0] === part;
    return cells.map((c, i) => i === slot || (split && i === 2) ? c : ' '.repeat(c.length)).join('|');
  });
}

export function readTime(pack, statusText, bodyText, opt) {
  // opt.more: 날짜를 읽을 때만 상태창으로 치는 글(splitMessage의 more). opt.isPlace(글): 지도에 있는 곳인가
  const more = (opt && opt.more) || '', isPlace = opt && opt.isPlace;
  const eras = list(pack.calendar, 'eras');
  const names = new Map();
  eras.forEach(e => uniq([e.ko, e.traditional, e.simplified].filter(Boolean)).forEach(n => (names.get(n) || names.set(n, []).get(n)).push(e)));
  if (!names.size) return null;
  const alt = [...names.keys()].sort((a, b) => b.length - a.length).map(escRe).join('|');
  const reSrc = `(${alt})\\s*(元|원|[〇零一二两兩三四五六七八九十廿卅]{1,4}|\\d{1,3})\\s*(?:年|년)`;
  const re = new RegExp(reSrc), reAll = new RegExp(reSrc, 'g');
  const inRange = y => y >= YEAR_MIN && y <= YEAR_MAX;
  // 연호 표기 하나를 해로 바꾼다. ‘건안 0년’처럼 쓸 수 없는 표기면 null
  const eraOf = (m, text, src) => {
    const n = cnNum(m[2]);
    if (!n) return null;
    let c = names.get(m[1]).map(e => ({ e, y: e.firstEraYearCE + n - 1 }));
    const fit = c.filter(x => x.e.lastEraYearCE == null || x.y <= x.e.lastEraYearCE);
    if (fit.length) c = fit;
    return { year: c[0].y, eraKo: c[0].e.ko, eraHan: c[0].e.traditional, court: c[0].e.court, eraYear: n, alts: c.slice(1).map(x => ({ year: x.y, court: x.e.court })), at: m.index, len: m[0].length, text, src };
  };
  // ① 날짜 자리(칸의 맨 앞이거나 날짜를 뜻하는 이름 뒤)에 적은 날짜. 앞에 적힌 날짜 칸이 먼저다. 같은 칸 안에서는 연호·公元이 먼저이고,
  //    없으면 서기 연도(‘197년 3월’, ‘year: 197’)와 숫자 날짜(‘0197/03/15’) 가운데 앞에 나온 것. 다른 칸(출생·수령·속마음·메모)과 문장 속의 수는 읽지 않는다.
  //    ‘|’로 칸을 나눈 줄의 넷째 칸부터는(속마음·날씨·소지품 같은 글이 오는 자리) 이름표가 붙은 날짜만 본다
  const dated = text => {
    const s = text || '';
    if (!s) return null;
    // c: { at, len, want(칸 이름이 맞아야 할 꼴), rest(뒤에 달·날이 이어질 수 있는가), t(읽은 값을 만든다. 못 쓰는 표기면 null) }. limit: 이 자리보다 앞의 것만 찾는다
    const first = (rx, read, limit) => {
      if (!limit) return null;
      const src = limit < s.length ? s.slice(0, limit) : s, field = fieldsOf(s);
      rx.lastIndex = 0;
      for (let m; (m = rx.exec(src));) {
        const c = read(m);
        if (!c) continue;
        const end = c.at + c.len;
        if (trails(s, c.rest ? restEnd(s, end) : end)) continue;
        const f = field(c.at), lab = dateLabel(s, f.start, c.at, c.want);
        if (lab == null || (!lab && f.pipes > 2)) continue;
        const t = c.t();
        if (t) return { ...t, at: c.at, len: c.len, text: s, src: 'status', pos: true, fs: f.start, piped: f.piped };
      }
      return null;
    };
    const yearAt = (m, y, skip, want) => inRange(y) && { at: m.index + skip, len: m[0].length - skip, want, rest: true, t: () => ({ year: y, alts: [] }) };
    let best = first(new RegExp(reSrc + YEAR_TAIL, 'gi'), m => ({ at: m.index, len: m[0].length, want: DATE_LABEL, rest: true, t: () => eraOf(m, s, 'status') }), Infinity);
    best = first(AD_AT, m => yearAt(m, +m[1], 0, DATE_LABEL), best ? best.fs : Infinity) || best;
    const lim = best ? best.fs : Infinity; // 연호·公元이 든 칸보다 앞 칸에 적힌 서기 연도·숫자 날짜만 그것을 이긴다
    const bare = first(YEAR_BARE, m => yearAt(m, +m[2], m[1].length, m[3] ? DATE_LABEL : YEAR_LABEL), lim);
    const num = first(DATE_NUM, m => inRange(+m[2]) && +m[4] >= 1 && +m[4] <= 12 && +m[5] >= 1 && +m[5] <= 31 &&
      { at: m.index + m[1].length, len: m[0].length - m[1].length, want: DATE_LABEL, rest: false, t: () => ({ year: +m[2], month: +m[4], day: +m[5], alts: [] }) }, lim);
    return (bare && num ? (bare.at <= num.at ? bare : num) : bare || num) || best;
  };
  // ② 날짜 자리에서 못 찾았으면 rc.1처럼 읽는다: 글 어디에 있든 처음 나온 쓸 수 있는 연호(‘건안 0년’·‘公元100年’처럼 못 쓰는 표기는 넘긴다), 없으면 公元·서기.
  //    다만 ‘|’로 칸을 나눈 줄에서는 앞의 세 칸 안이거나 날짜 이름표가 붙은 칸의 것만 읽는다(‘유비|날짜 미상|하비|건안 2년 홍수 흔적…’의 날씨 칸은 읽지 않는다)
  const late = (s, f, at) => f.pipes > 2 && !dateLabel(s, f.start, at, DATE_LABEL);
  const anyEra = (text, src) => {
    const s = text || '', field = src === 'status' ? fieldsOf(s) : null;
    reAll.lastIndex = 0;
    for (let m; (m = reAll.exec(s));) { if (field && late(s, field(m.index), m.index)) continue; const e = eraOf(m, s, src); if (e) return e; }
    return null;
  };
  const anyAd = (text, src) => {
    const s = text || '', field = src === 'status' ? fieldsOf(s) : null, ad = /(?:公元|西元|서기|기원후|AD)\s*(\d{3})/gi;
    for (let m; (m = ad.exec(s));) if (inRange(+m[1]) && !(field && late(s, field(m.index), m.index))) return { year: +m[1], at: m.index, len: m[0].length, text: s, src, alts: [] };
    return null;
  };
  // 날짜만 읽는 글(more)에서는 ①만 본다. 본문에서는 연호·公元만 읽는다
  const statusDates = dateFieldsOnly(statusText), moreDates = dateFieldsOnly(more), bodyDates = dateFieldsOnly(bodyText);
  const t = dated(statusDates) || dated(moreDates) || anyEra(statusDates, 'status') || anyEra(bodyDates, 'body') || anyAd(statusDates, 'status') || anyAd(bodyDates, 'body');
  const st = t && t.src === 'status' ? t.text : String(statusDates || '');
  const out = t ? { year: t.year, eraKo: t.eraKo || '', eraYear: t.eraYear || 0, court: t.court || '', alts: t.alts, src: t.src } : { year: null, alts: [], src: '' };
  // 계절·달: 상태창의 season 항목 → 연호 바로 뒤 → 상태창 안
  let near = t ? t.text.slice(t.at + t.len, t.at + t.len + (t.src === 'status' ? 40 : 10)) : '';
  // 날짜 자리에서 읽은 날짜면 달·계절을 그 칸에서 찾는다. 바로 뒤 칸이 달·계절을 적은 칸이면(‘建安二年｜春｜下邳’, ‘건안 2년 | 3월 15일’, ‘월 : 4월’) 그 칸도 본다(cont).
  // 시각·요일 칸은 건너뛴다(‘건안 2년 | 시각: 정오 | 三月十五日’). 다른 칸의 글에 섞인 것(‘6월의 장마’, ‘五月亭’)은 읽지 않는다
  const cont = [];
  if (t && t.pos) {
    const parts = near.split(t.piped ? PIPE_SPLIT : FIELD_SPLIT);
    near = parts[0];
    for (let i = 1; i < parts.length; i++) {
      const p = parts[i];
      if (!/[\p{L}\p{N}]/u.test(p) || timeOnly(p) || timeOnly(p.replace(/^[^:：=]{1,12}[:：=]/, ''))) continue;
      const m = PART_FIRST.exec(p);
      if (!m || trails(p, m[0].length)) break;
      cont.push(p);
    }
  }
  let season = null, month = (t && t.month) || null;
  const sk = /(?:season|季节|季節|계절|时节|時節)\s*[:：=]\s*([^\s◆|,，;；]+)/i.exec(st);
  if (sk) for (const [w, v] of Object.entries(SEASON_WORD)) if (sk[1].toLowerCase().includes(w)) { season = v; break; }
  const monthIn = x => /(正|元|腊|臘|[一二三四五六七八九十]{1,3}|\d{1,2})\s*月(?![亮光色下余餘])/.exec(x) || /(\d{1,2})\s*월/.exec(x);
  const mm = monthIn(near) || cont.map(monthIn).find(Boolean) ||
    /(?:month|月份|달)\s*[:：=]\s*(正|腊|臘|[一二三四五六七八九十]{1,3}|\d{1,2})/i.exec(st);
  if (mm && !month) { const n = cnNum(mm[1]); if (n >= 1 && n <= 12) month = n; }
  // 해 바로 뒤에 붙은 달·날만 읽는다(같은 줄의 다른 글에 섞인 ‘○월’은 지난 일을 적은 것일 수 있다)
  // 해와 달 사이의 괄호 풀이(‘(197년)’), 가름 기호, 계절 낱말(‘봄 3월’, ‘· 3월’)은 건너뛴다
  let day = (t && t.day) || null;
  const monthDay = tail => {
    tail = tail.replace(/^\s*[(（][^)）]{0,10}[)）]/, '').replace(/^[\s·・,，]*(?:(?:[春夏秋冬]|봄|여름|가을|겨울)[\s·・,，]*)?/, '');
    const dm = /^\s*(\d{1,2})\s*월\s*(?:(\d{1,2})\s*일)?/.exec(tail) || /^\s*(正|元|腊|臘|[一二三四五六七八九十]{1,3}|\d{1,2})\s*月(?![亮光色下余餘])\s*(?:([一二三四五六七八九十廿卅]{1,3}|\d{1,2})\s*[日号號])?/.exec(tail);
    const n = dm ? cnNum(dm[1]) : 0;
    if (!(n >= 1 && n <= 12)) return false;
    if (!month) month = n;
    if (month === n && dm[2]) { const dd = cnNum(dm[2]); if (dd >= 1 && dd <= 31) day = dd; }
    return true;
  };
  // 읽은 날짜의 바로 뒤를 먼저 보고, 없으면 날짜를 따로 적은 추적 줄(예: ‘건안 2년(197년) 3월 15일 | 정오 | …’)에서 찾는다
  const after = out.year && !day && t.src === 'status' && (monthDay(st.slice(t.at + t.len, t.at + t.len + 26).split(/[\r\n]/)[0]) ||
    cont.some(p => monthDay(p.replace(/^[^\p{L}\p{N}]*(?:(?:월|달|月份?|month)\s*[:：=]\s*)?/iu, ''))));
  if (out.year && !day && !after) for (const line of st.split(/\n/)) {
    const ym = re.exec(line) || new RegExp('(?:^|\\D)0?' + out.year + '\\s*(?:年|년)').exec(line);
    if (ym && monthDay(line.slice(ym.index + ym[0].length, ym.index + ym[0].length + 26))) break;
  }
  if (!season && !(t && t.month)) { const sm = /[春夏秋冬]|봄|여름|가을|겨울/.exec(near) || /[春夏秋冬]|봄|여름|가을|겨울/.exec(cont.join(' ')); if (sm) season = SEASON_WORD[sm[0]]; }
  if (!season && month) season = seasonOfMonth(month);
  out.season = season; out.month = month; out.day = day;
  // 장소. 모르겠으면 비워 둔다(지도에 현재 위치를 그리지 않는다). 날짜를 읽은 상태창에서는 ‘이름|날짜|장소|날씨’처럼 이름 없는 장소 칸과 📍 줄도 읽는다(지도에 있는 곳일 때만)
  const hit = (rx, text) => { const m = rx.exec(text || ''); return m ? m[1] : ''; };
  const dateEnd = t ? t.at + t.len : 0, pos = !!(out.year && isPlace && t.src === 'status');
  let seat = '';
  if (out.year) {
    // 칸의 맨 앞에 이름표가 붙은 장소. 장소 글의 끝은 rc.1과 같게 둔다(‘｜’에서 끊는 것은 새 꼴에서만)
    let from = String(statusText || ''), a = seatIn(from, true);
    if (!a) { from = more; a = seatIn(from, true); }
    if (a) {
      let end = a.end;
      seat = a.val;
      if (from === more) { const k = seat.indexOf('｜'); if (k >= 0) { end -= seat.length - k; seat = seat.slice(0, k); } }
      // 장소 글이 지도에 없는데 바로 뒤 칸이 이름표 없는 지명이면 그 칸을 쓴다(‘Location: 성루 | 하비 | Weather: 잔비’)
      if (isPlace && !isPlace(seat)) { const nx = /^[|｜]([^|｜\n:：=]{1,80})(?=[|｜\n]|$)/.exec(from.slice(end, end + 90)); if (nx && isPlace(nx[1])) seat = nx[1]; }
    }
  }
  const original = st === statusDates ? String(statusText || '') : more;
  if (!seat && pos) seat = placeNext(original, dateEnd, isPlace) || placeIn(original, dateEnd, isPlace);
  if (!seat) { const a = seatIn((out.year ? statusText : statusDates) || '', false); if (a) seat = a.val; } // rc.1: 날짜가 없어도 장소만 읽는다
  if (!seat && out.year) {
    // 📍 뒤의 글(그 줄 끝까지). 날짜 뒤에 나온 것을 먼저 본다(본문에 섞인 ‘📍 허도 사공부’가 상태창의 📍보다 앞에 있을 수 있다).
    // ‘|’·‘◆’로 나뉘어 있으면 첫 조각을 보고(‘·’로 또 나뉘면 지도에 있는 쪽), 거기 없으면 이름표 없는 바로 뒤 조각까지 본다(‘📍 성루 | 하비’)
    const segs = ((t.src === 'status' && hit(PIN_AT, original.slice(dateEnd))) || hit(PIN_AT, statusText) || hit(PIN_AT, more)).split(/[|｜◆]/);
    const cand = segs[0].split(/[·・]/).concat(segs.length > 1 && !/[:：=]/.test(segs[1]) ? [segs[1]] : []).map(x => x.trim()).filter(Boolean);
    seat = (isPlace && cand.find(x => isPlace(x))) || cand[0] || '';
  }
  out.seat = seat.trim();
  return (out.year || out.seat) ? out : null;
}

/* ───────── 세력 ───────── */
/* label(해, 이름, 단계): 정사 지도는 단계(ph: 그 시점에 끝난 사건)로 국호를 정한다. 단계가 없으면(연의) 해로 어림한다.
   조조가 죽은 220년 정월부터 10월 선양 전까지는 조비가 이은 조씨 세력이고, 국호 위는 선양 뒤부터다(촉한 221년 4월, 오 229년 4월도 같다). */
const FACS = [
  { key: '조조', hue: 'blue', names: ['조조', '조비', '조예', '조방', '조모', '조환', '위', '조위', '위나라', '조씨', '차주', '조인', '하후돈', '사마의', '사마사', '사마소'], label: (y, n, ph) => (ph ? (ph.wei ? '위' : ph.caoDead ? '조비' : '조조') : y >= 220 ? '위' : y ? '조조' : n), end: 265 },
  { key: '유비', hue: 'green', names: ['유비', '유선', '촉한', '촉', '제갈량', '관우'], label: (y, n, ph) => ((ph ? ph.shu : y >= 221) ? '촉한' : y ? '유비' : n), end: 263 },
  { key: '손씨', hue: 'red', names: ['손견', '손책', '손권', '손량', '손휴', '손호', '오', '동오', '손씨', '주유', '노숙', '여몽', '육손'], label: (y, n, ph) => ((ph ? ph.wu : y >= 229) ? '오' : !y ? n : y > 200 ? '손권' : y > 191 ? '손책' : '손견'), end: 280 },
  // 고간은 204년 조조에게 항복했다가 205년 겨울 따로 거병했으므로 원씨 세력으로 묶지 않는다
  // personal: 원소가 죽은 뒤 원담·원상·원희는 서로 싸웠으므로, 원소 본인이 아닌 형제의 거점은 그 사람이 죽거나 쫓겨나면 끝난다
  { key: '원소', hue: 'orange', names: ['원소', '원담', '원상', '원희'], label: (y, n) => (y >= 203 && n === '원소' ? '원씨(원상·원담)' : n), end: 207, personal: true },
  { key: '유표', hue: 'yellow', names: ['유표', '유종'], end: 208 },
  { key: '원술', hue: 'aqua', names: ['원술'], end: 199 },
  { key: '여포', hue: 'purple', names: ['여포', '진궁', '고순'], end: 198 },
  { key: '유장', hue: 'pink', names: ['유언', '유장'], end: 214 },
  { key: '동탁', hue: 'brown', names: ['동탁', '이각', '곽사'], end: 198 },
  { key: '마등', hue: 'olive', names: ['마등', '한수', '마초'], end: 215 },
  { key: '장로', hue: 'gray2', names: ['장로'], end: 215 },
  { key: '장수', hue: 'gray', names: ['장수'], end: 199 },
  { key: '공손씨', hue: 'gray', names: ['공손씨', '공손도', '공손강', '공손공', '공손연'], label: () => '공손씨', end: 238 },
  { key: '서진', hue: 'purple', names: ['진', '서진', '사마염'] },
];
/* 죽은 해(정사). 항복·귀순으로 자기 세력만 끝난 사람은 여기 넣지 않고 HOLD_END에 둔다.
   장수는 199년 귀순 뒤 207년 오환 원정 중 죽었고, 마등은 212년 5월 처형됐다. 유종·유장·장로는 항복 뒤에도 살았으나 죽은 해가 확인되지 않는다. */
const PERSON_END = { 장각: 184, 손견: 191, 한복: 191, 동탁: 192, 왕윤: 192, 도겸: 194, 유언: 194, 장막: 195, 곽사: 197, 이각: 198, 여포: 198, 진궁: 198, 공손찬: 199, 원술: 199, 장수: 207, 손책: 200, 원소: 202, 원담: 205, 고간: 206, 원상: 207, 원희: 207, 유표: 208, 유기: 209, 마등: 212, 한수: 215, 사섭: 226, 공손연: 238,
  전위: 197, 고순: 198, 태사자: 206, 곽가: 207, 공융: 208, 주유: 210, 순욱: 212, 방통: 214, 순유: 214, 노숙: 217, 악진: 218, 하후연: 219, 관우: 219, 여몽: 219, 조조: 220, 하후돈: 220, 황충: 220, 법정: 220, 장비: 221, 우금: 221, 미축: 221, 장료: 222, 마초: 222, 조인: 223, 유비: 223, 가후: 223, 조비: 226, 서황: 227, 조운: 229, 장합: 231, 조홍: 232, 제갈량: 234, 조예: 239, 육손: 245, 보즐: 247, 사마의: 251, 손권: 252, 사마사: 255, 강유: 264, 사마소: 265 };
/* 자기 땅·관직·주둔이 끝난 해(죽음과 따로). 이 해가 지나면 그 사람 이름으로 남은 거점·관직·주둔 기록은 쓰지 않지만, 사람은 살아 있는 것으로 둔다.
   공주·왕광은 191년 뒤 기록이 끊기지만 죽은 해는 확인되지 않는다. 반동탁 연합군은 사람이 아니라 연합이다. */
const HOLD_END = { 공주: 191, 왕광: 191, '반동탁 연합군': 191, 장수: 199, 유종: 208, 유장: 214, 장로: 215 };
/* 자료집에 거점 기록이 없어 지도가 비는 큰 변화만 최소한으로 보탠다(정사 지도 전용).
   같은 해에는 달이 확인될 때만(m), 달이 확인되지 않으면(m: null) 이듬해부터 반영한다.
   사료 감사(a0f70e2) 뒤: 원전에 없는 12월·1월을 지우고, 한 거점의 기록을 주 전체로 넓히던 줄은 그 거점·군으로 좁혔다. */
const SUPP = [
  { y: 190, m: null, place: '요동', who: '공손씨', note: '요동태수 공손도가 요동을 나눠 다스리고 요동후·평주목을 일컬으며 독자 세력을 이뤘다. 자립한 달은 확인되지 않는다.', src: '삼국지 권8 위서 공손도전' },
  { y: 200, m: null, place: '합비', who: '조조', note: '양주자사 유복이 말 한 필로 빈 성이던 합비에 가 주의 치소를 세웠다. 달은 확인되지 않는다.', src: '삼국지 권15 위서 유복전' },
  // who가 없는 줄: 그 주를 쥐던 정권이 끝난 것만 확인될 때 주 단위 기록을 비운다(새 주인을 그달로 칠하지 않는다)
  { y: 205, m: 1, place: '청주', who: null, note: '205년 정월 원담이 남피에서 죽어 청주의 원씨 지배가 끝났다. 군현별로 넘어간 날은 확인되지 않는다.', src: '삼국지 권1 위서 무제기', loc: '건안 10년 정월' },
  { y: 205, m: 1, place: '유주', who: null, note: '205년 정월 초촉·장남에게 공격받은 원희·원상이 삼군 오환으로 달아나 유주의 원씨 지배가 끝났다. 초촉 등은 거느린 현만 들어 항복했다.', src: '삼국지 권1 위서 무제기', loc: '건안 10년 정월' },
  { y: 205, m: null, place: '청주', who: '조조', note: '205년 정월 원담이 남피에서 죽은 뒤 청주의 원씨 지배가 무너졌다. 군현별로 넘어간 달은 확인되지 않아 이듬해부터 칠한다.', src: '삼국지 권1 위서 무제기', loc: '건안 10년' },
  { y: 205, m: null, place: '유주', who: '조조', note: '초촉·장남은 거느린 현들을 들어 조조에게 항복했다. 고안·광평에서는 그해에도 싸움이 이어졌고 삼군 오환은 207년까지 맞섰으며 요동은 공손씨였다. 이듬해부터 칠한다.', src: '삼국지 권1 위서 무제기', loc: '건안 10년' },
  { y: 210, m: null, place: '교주', who: '손권', note: '보즐이 교주자사로 내려간 뒤 사섭 형제가 손권에게 복속했다. 7군을 손권이 직접 다스린 것은 아니며 현지에서는 사섭 일가의 힘이 이어졌다.', src: '삼국지 권49 오서 사섭전', loc: '건안 15년' },
  { y: 211, m: 12, place: '장안', who: '조조', note: '동관·위남에서 이긴 뒤 12월 하후연을 장안에 남겨 지키게 했다. 농우·양주(涼州)까지 넓히지 않는다.', src: '삼국지 권1 위서 무제기', loc: '건안 16년 12월' },
  { y: 214, m: null, place: '한양군', who: '조조', note: '하후연이 기성 일대의 마초 세력을 물리치고 겨울에 포한의 송건을 평정했다. 서부 양주와 하서 여러 군의 귀속은 따로 보며 한수는 215년까지 살아 있었다.', src: '삼국지 권9 위서 하후연전', loc: '건안 19년' },
  { y: 215, m: 5, place: '양주(涼州)', who: '조조', note: '서평·금성의 장수 국연·장석 등이 한수의 머리를 베어 보내 양주의 마지막 독자 세력이 무너졌다. 하서 여러 군에서는 그 뒤에도 현지 세력의 반란이 있었다(220~221년 장기가 진압).', src: '삼국지 권1 위서 무제기', loc: '건안 20년 5월' },
  { y: 219, m: null, place: '영릉군', who: '손권', note: '여몽이 형주를 차지한 뒤 영릉도 손권 쪽으로 들어왔다. 군치가 항복한 날은 확인되지 않는다(215년 학보의 항복과 다른 일).', src: '삼국지 권54 오서 여몽전', loc: '건안 24년' },
  { y: 219, m: null, place: '무릉군', who: '손권', note: '형주를 차지한 뒤 무릉도 손권 쪽으로 들어왔다. 무릉부종사 번주가 유비 쪽에 붙으려다 반준에게 진압된 일이 있어 한 달에 고스란히 넘어간 것은 아니다.', src: '삼국지 권54 오서 여몽전 / 권61 반준전', loc: '건안 24년' },
].sort((a, b) => a.y - b.y || (a.m ?? 13) - (b.m ?? 13));
/* 연의 지도용 보충: 그 회를 지난 뒤(다음 사건이 반영될 때)부터 쓴다. */
const SUPP_R = [
  { ch: 53, place: '합비', who: '조조', note: '장료가 합비를 지키며 손권의 공격을 막는다.', src: '삼국지연의 제53회' },
  { ch: 77, place: '양양', who: '조조', note: '관우가 패한 뒤 양양·번성 일대는 조조 쪽에 남는다.', src: '삼국지연의 제76~77회' },
  { ch: 77, place: '영릉군', who: '손권', note: '형주를 잃은 뒤 강남의 군들도 손권에게 넘어간다.', src: '삼국지연의 제75~77회' },
  { ch: 77, place: '무릉군', who: '손권', note: '형주를 잃은 뒤 강남의 군들도 손권에게 넘어간다.', src: '삼국지연의 제75~77회' },
];
/* 나라 이름으로 칠한 땅의 그때 임금(자료집에 없는 보충). 죽은 사람이 실세로 남지 않게 지역 카드에서 쓴다. [서기, 달, 이름, 칭호] */
const HEADS = {
  조조: [[220, 2, '조비', '위왕'], [220, 10, '조비', '위 황제'], [226, 5, '조예', '위 황제'], [239, 1, '조방', '위 황제'], [254, 10, '조모', '위 황제'], [260, 6, '조환', '위 황제']],
  유비: [[221, 4, '유비', '촉한 황제'], [223, 5, '유선', '촉한 황제']],
  손씨: [[229, 4, '손권', '오 황제'], [252, 4, '손량', '오 황제'], [258, 10, '손휴', '오 황제'], [264, 7, '손호', '오 황제']],
  서진: [[265, 12, '사마염', '진 황제']],
};
const FREE_HUES = ['olive', 'brown', 'gray2', 'aqua', 'pink', 'purple', 'yellow', 'orange', 'gray'];
const tokens = s => String(s || '').replace(/\([^)]*\)|（[^）]*）/g, '').split(/[·,\/]|\s등\b|\s등$|\s+및\s+|와\s|과\s/).map(x => x.replace(/\s+등$/, '').trim()).filter(Boolean);
export function factionOf(holder) {
  const tk = tokens(holder);
  for (const def of FACS) if (tk.some(t => def.names.includes(t) || def.names.some(n => t.startsWith(n + ' ') || (n.length >= 2 && t.startsWith(n + '의'))))) return { key: def.key, def };
  return { key: tk[0] || String(holder || '').trim(), def: null };
}
const cleanName = s => String(s || '').replace(/\s+등$/, '').trim();

/* ───────── 지리: 지명 → 지도 위 위치 ───────── */
const PROV_AREAS = {
  '사례': ['사례', '관중'], '형주': ['형주', '형남'], '양주(揚州)': ['회남', '강동', '예장'], '익주': ['익주', '남중'],
  '하북': ['기주', '청주', '유주', '병주'], '강남': ['강동'], '농우': ['양주(涼州)'], '옹주': ['관중'], '서천': ['익주'], '동천': ['한중'],
  '삼보': ['관중'], '교지자사부': ['교주'], '회남': ['회남'], '강동': ['강동'],
};
const CITY_ALIAS = {
  '허': ['허현', '허도', '허창', '허 일대'], '업': ['업성', '업현'], '완': ['완성', '완현', '남양 완'], '환': ['완성(皖城)', '환성', '환현', '여강군 완현', '완성(여강군)'],
  '계': ['계현'], '기': ['기성', '기현'], '초': ['초현'], '담': ['담현', '담성'], '강릉': ['남군성', '형주성'], '건업': ['석두성', '석두', '말릉', '건강'],
  '백제성': ['영안궁', '영안', '어복', '백제'], '가맹': ['가맹관'], '번성': ['번성 전선', '형주 번'], '소패': ['패성', '패현', '패 일대'],
  '이릉': ['의도'], '양현(穰)': ['양(穰)', '양현'], '산음': ['회계성'], '오': ['오현'], '임상': ['장사성'], '용편': ['교지성'], '낙성': ['낙현'], '남정': ['한중 남정'],
};
const HAN_CITY_ALIAS = { '許': ['許都', '許昌', '許縣', '許城'], '鄴': ['鄴城', '鄴縣', '鄴都'], '宛': ['宛城', '宛縣'], '皖': ['皖城', '皖縣'], '吳': ['吳縣', '吳城'], '薊': ['薊城', '薊縣'], '冀': ['冀城', '冀縣'], '譙': ['譙縣', '譙城'], '郯': ['郯城', '郯縣'], '穰': ['穰城', '穰縣'], '江陵': ['荊州城', '南郡城'], '建業': ['石頭城', '秣陵', '建康'], '白帝城': ['永安', '魚復'], '小沛': ['沛城', '沛縣'] };
const HAN_PROV = { '司隸': ['사례', '관중'], '荊州': ['형주', '형남'], '揚州': ['회남', '강동', '예장'], '益州': ['익주', '남중'], '河北': ['기주', '청주', '유주', '병주'], '江南': ['강동'], '隴右': ['양주(涼州)'], '雍州': ['관중'], '西川': ['익주'], '東川': ['한중'], '豫州': ['예주'], '冀州': ['기주'], '兗州': ['연주'], '徐州': ['서주'], '青州': ['청주'], '涼州': ['양주(涼州)'], '并州': ['병주'], '幽州': ['유주'], '交州': ['교주'] };

function buildGeo(map) {
  const areas = map.overview.areas, regs = map.regions, cities = map.cities;
  const areaOfRegion = i => areas[regs[i].macro].id;
  const ko = new Map(), han = new Map();
  const put = (m, k, v) => { if (k && !m.has(k)) m.set(k, v); };
  for (const a of areas) {
    const v = { lv: 'area', areas: [a.id] };
    put(ko, a.id, v);
    if (a.hanja) { put(han, a.hanja, v); put(han, simp(a.hanja), v); }
  }
  for (const [k, ids] of Object.entries(PROV_AREAS)) put(ko, k, { lv: 'area', areas: ids });
  for (const [k, ids] of Object.entries(HAN_PROV)) { const v = { lv: 'area', areas: ids }; han.set(k, v); han.set(simp(k), v); }
  cities.forEach(c => {
    const v = { lv: 'city', city: c.name, region: regs[c.region].id, areas: [areas[c.macro].id] };
    put(ko, c.name, v);
    (c.aliases || []).forEach(a => put(HANGUL_RE.test(a) ? ko : han, a, v));
    (CITY_ALIAS[c.name] || []).forEach(a => put(ko, a, v));
    if (c.hanja) {
      if (c.hanja.length >= 2) { put(han, c.hanja, v); put(han, simp(c.hanja), v); }
      (HAN_CITY_ALIAS[c.hanja] || []).forEach(a => { put(han, a, v); put(han, simp(a), v); });
    }
  });
  regs.forEach((r, i) => {
    const v = { lv: 'region', region: r.id, areas: [areaOfRegion(i)] };
    const base = [];
    String(r.name).split(/[()]/).map(x => x.trim()).filter(Boolean).forEach(n => base.push(n));
    base.forEach(n => {
      const bare = n.replace(/[군국]$/, '');
      if (bare.length >= 2) { put(ko, bare + '군', v); put(ko, bare + '국', v); put(ko, bare, v); }
      put(ko, n, v);
    });
    for (const h of uniq([r.id, simp(r.id)])) {
      if (h.length >= 2) put(han, h, v);
      const hb = h.replace(/[郡國国]$/, '');
      ['郡', '國', '国'].forEach(sfx => put(han, hb + sfx, v));
    }
  });
  put(ko, '서주성', { lv: 'area', areas: ['서주'], seat: true });
  han.set('徐州城', { lv: 'area', areas: ['서주'], seat: true });
  put(ko, '천수', ko.get('한양'));
  put(han, '天水', ko.get('한양'));
  put(ko, '상규', ko.get('한양'));
  put(ko, '북평', ko.get('우북평'));
  put(ko, '면죽', { lv: 'region', region: '廣漢', areas: ['익주'] });
  put(ko, '산조', { lv: 'region', region: '陳留', areas: ['연주'] });
  const RANK = { city: 3, region: 2, area: 1 };
  const koList = [...ko.entries()].filter(([k]) => k.length >= 2).sort((a, b) => b[0].length - a[0].length);
  const hanList = [...han.entries()].filter(([k]) => k.length >= 2).sort((a, b) => b[0].length - a[0].length);
  const find = (s, table, exact) => {
    if (!s) return null;
    s = String(s).trim();
    if (exact.has(s)) return exact.get(s);
    if (s === '오' || s === '위' || s === '촉' || s === '촉한') return null;
    let best = null, used = [], areaHits = [];
    for (const [name, v] of table) {
      const at = s.indexOf(name);
      if (at < 0) continue;
      if (used.some(([a, b]) => at < b && at + name.length > a)) continue;
      used.push([at, at + name.length]);
      if (v.lv === 'area') areaHits.push(v);
      if (!best || RANK[v.lv] > RANK[best.lv]) best = v;
    }
    if (best && best.lv === 'area' && areaHits.length > 1) return { lv: 'area', areas: uniq(areaHits.flatMap(v => v.areas)) };
    return best;
  };
  const locate = s => {
    if (!s) return null;
    if (/皖|여강/.test(s) && /완성|완현|皖/.test(s)) return ko.get('환') || null;
    return find(s, koList, ko);
  };
  const locateHan = s => find(s, hanList, han) || find(simp(s), hanList, han);
  const cityByName = new Map(cities.map(c => [c.name, c]));
  const areaById = new Map(areas.map(a => [a.id, a]));
  const regionsOf = id => (areaById.get(id) ? areaById.get(id).regions.map(i => regs[i].id) : []);
  const citiesOf = id => cities.filter(c => areas[c.macro].id === id);
  const sameLoc = (v, l) => v.lv === l.lv && (l.lv === 'city' ? v.city === l.city : l.lv === 'region' ? v.region === l.region : v.areas.length === l.areas.length && v.areas.every(a => l.areas.includes(a)));
  // 영토 후보는 모델이 고른 지리 단위와 정확히 일치하는 한 곳만 받는다.
  const scopedNames = { area: new Map(), region: new Map(), city: new Map() };
  function addScoped(name, loc) {
    if (!name || !loc || loc.seat || loc.areas.length !== 1) return;
    const table = scopedNames[loc.lv], key = simp(name);
    const old = table.get(key);
    if (!table.has(key)) table.set(key, loc);
    else if (old && !sameLoc(old, loc)) table.set(key, null);
  }
  for (const [name, loc] of [...ko, ...han]) addScoped(name, loc);
  for (const a of areas) addScoped(a.id, { lv: 'area', areas: [a.id] });
  for (const r of regs) {
    const loc = { lv: 'region', region: r.id, areas: [areas[r.macro].id] };
    addScoped(r.id, loc); addScoped(r.name, loc);
  }
  for (const c of cities) {
    const loc = { lv: 'city', city: c.name, region: regs[c.region].id, areas: [areas[c.macro].id] };
    addScoped(c.name, loc); addScoped(c.hanja, loc);
  }
  const locateScope = (name, scope) => hasOwn(scopedNames, scope) ? scopedNames[scope].get(simp(String(name || '').trim())) || null : null;
  /** 이름이 사전에 그대로 실려 있을 때에만 그 곳. locate와 달리 글 속에서 이름을 찾아내지 않는다(‘하비와 소패 사이’는 어느 곳도 아니다) */
  const locateExact = name => { const s = String(name || '').trim(); return (s && (ko.get(s) || han.get(s) || han.get(simp(s)))) || null; };
  /** 한 곳을 가리키는 모든 이름(한글·한자). 로그에서 그 곳을 찾을 때 쓴다 */
  const namesOf = l => (!l ? { ko: [], han: [] } : { ko: [...ko].filter(([k, v]) => k.length >= 2 && sameLoc(v, l)).map(x => x[0]), han: [...han].filter(([k, v]) => k.length >= 2 && sameLoc(v, l)).map(x => x[0]) });
  return { locate, locateHan, locateScope, locateExact, namesOf, isName: k => ko.has(k), cityByName, areaById, regionsOf, citiesOf, areaIds: areas.map(a => a.id), intersects: (a, b) => a && b && a.areas.some(x => b.areas.includes(x)), RANK };
}

/* ───────── 형세 접기 ───────── */
export function makeAtlas(pack, map) {
  const geo = buildGeo(map);
  const cal = pack.calendar || {};
  const eras = list(cal, 'eras');
  const links = list(pack.links, 'links');
  const hOfR = new Map(), rOfH = new Map();
  links.forEach(l => { if (l.scope === 'shared-event') { hOfR.set(l.romanceId, l.historyId); if (!rOfH.has(l.historyId)) rOfH.set(l.historyId, l.romanceId); } });
  const overviews = list(pack.overviews, 'overviews', 'maps');
  const snaps = list(pack.aliases && pack.aliases.snapshots);
  const mapsById = new Map();
  overviews.forEach(o => mapsById.set(o.id, { type: 'overview', data: o }));
  snaps.forEach(s => mapsById.set(s.id, { type: 'snapshot', data: s }));
  const viewRows = list(pack.views && pack.views.eventViews);
  const unpaired = list(pack.views && pack.views.unpairedChapterViews);
  const people = list(pack.aliases && pack.aliases.people);
  const personNames = new Set(people.map(p => p.name));
  const cards = list(pack.peopleCards, 'snapshots', 'people');

  const tracks = {};
  for (const track of ['history', 'romance']) {
    const evs = list(track === 'history' ? pack.eventsH : pack.eventsR, 'events').slice().sort((a, b) => (a.recordOrder || 0) - (b.recordOrder || 0));
    const byId = new Map(evs.map(e => [e.id, e]));
    const extra = new Map();
    const attach = (id, m) => { if (m.data.track && m.data.track !== track) return; (extra.get(id) || extra.set(id, []).get(id)).push(m); };
    const attached = new Set();
    viewRows.forEach(v => { if (byId.has(v.eventId) && mapsById.has(v.mapId)) { attach(v.eventId, mapsById.get(v.mapId)); attached.add(v.mapId); } });
    for (const [id, m] of mapsById) {
      if (attached.has(id) || m.data.track !== track) continue;
      const u = unpaired.find(x => x.mapId === id);
      const ch = (u && u.chapter) || m.data.chapter, yr = m.data.year;
      let host = null;
      for (const e of evs) {
        // 같은 회차라도 그 지도의 해보다 뒤에 일어난 사건에는 붙이지 않는다(제119회 264년 개관이 265년 진 건국 뒤로 밀려 건국을 덮어쓰던 문제)
        if (track === 'romance' && ch != null ? (e.chapter != null && e.chapter <= ch && (yr == null || e.year == null || e.year <= yr)) : (yr != null && e.year != null && e.year <= yr)) host = e;
      }
      if (host) attach(host.id, m);
    }
    tracks[track] = { evs, byId, extra };
  }

  const cmp = (ev, T) => {
    if (ev.year == null) return null;
    if (ev.year < T.year) return 'past';
    if (ev.year > T.year) return 'future';
    const es = ev.season || seasonOfMonth(ev.month), ts = T.season || seasonOfMonth(T.month);
    if (T.month && ev.month) return ev.month < T.month ? 'past' : ev.month > T.month ? 'future' : 'maybe';
    if (ts && es) return SI[es] < SI[ts] ? 'past' : SI[es] > SI[ts] ? 'future' : 'maybe';
    return 'maybe';
  };
  /** 사건마다 past(확실히 지남)·maybe(같은 계절이라 불확실)·future */
  function statuses(track, T) {
    const { evs, byId } = tracks[track];
    const st = new Map();
    let anchor = T.anchor ? (byId.get(T.anchor) || null) : null;
    if (!anchor && T.anchor) {
      const other = track === 'romance' ? rOfH.get(T.anchor) : hOfR.get(T.anchor);
      anchor = other ? byId.get(other) || null : null;
    }
    if (track === 'history') {
      evs.forEach(e => st.set(e.id, cmp(e, T) || 'maybe'));
      if (anchor) evs.forEach(e => { if (e.recordOrder <= anchor.recordOrder && st.get(e.id) !== 'future') st.set(e.id, 'past'); });
    } else {
      const raw = evs.map(e => { const h = hOfR.get(e.id), he = h && tracks.history.byId.get(h); return he ? cmp(he, T) : cmp(e, T); });
      let lastPast = -1, firstFuture = evs.length;
      raw.forEach((s, i) => { if (s === 'past') lastPast = i; });
      for (let i = 0; i < evs.length; i++) if (raw[i] === 'future') { firstFuture = i; break; }
      if (anchor) { const ai = evs.indexOf(anchor); if (ai > lastPast) lastPast = ai; }
      evs.forEach((e, i) => st.set(e.id, i <= lastPast ? 'past' : i >= firstFuture && i > lastPast ? 'future' : 'maybe'));
    }
    return { st, anchor };
  }

  const eraLabel = (year, pref) => {
    const fit = eras.filter(e => e.firstEraYearCE <= year && (e.lastEraYearCE == null || year <= e.lastEraYearCE));
    const e = fit.find(x => pref && x.ko === pref) || fit.find(x => x.court === '후한') || fit.find(x => /위/.test(x.court || '')) || fit[fit.length - 1];
    if (!e) return year + '년';
    const n = year - e.firstEraYearCE + 1;
    return `${e.ko} ${n === 1 ? '원' : n}년(${year})`;
  };
  const timeLabel = T => (T.year ? eraLabel(T.year, T.eraKo) + (T.month ? ` ${T.month}월${T.day ? ` ${T.day}일` : ''}` : T.season ? ' ' + T.season : '') : '시점 미상');

  function fold(track, T) {
    const { evs, extra } = tracks[track];
    const { st, anchor } = statuses(track, T);
    const ctrl = new Map(), offices = [], stations = new Map(), rels = [], dead = new Map(), ended = new Map(), areaSnap = new Map();
    // 사건이 건드린 곳·사람. 예전 상세 기록(스냅숏)의 칸이 그 뒤 사건으로 낡았는지 가릴 때 쓴다
    const touches = [];
    let hanCourt = '낙양'; const courts = new Map();
    let lastPast = null;
    const srcOf = (ev, m) => (m ? { id: m.data.id, name: m.type === 'snapshot' ? '상세 기록' : '권역 개관', when: m.data.when || '', year: m.data.year ?? ev.year, chapter: m.data.chapter ?? ev.chapter, sources: m.data.sources } : { id: ev.id, name: ev.name, when: ev.when || '', year: ev.year, chapter: ev.chapter, sources: ev.sources });
    const place = (subject, plc) => {
      const ls = geo.locate(subject), lp = geo.locate(plc);
      if (ls && lp) return geo.intersects(ls, lp) ? (geo.RANK[ls.lv] >= geo.RANK[lp.lv] ? ls : lp) : lp;
      return ls || lp;
    };
    const setCtrl = (loc, holder, ord, src, note, scope) => {
      if (!loc || !holder) return;
      const fac = factionOf(holder);
      const f = { loc, holder: cleanName(holder), fac, ord, src, note: note || '', scope: scope || '' };
      touches.push({ ord, kind: 'control', loc, fac: fac.key, persons: [] });
      if (loc.lv === 'city') {
        ctrl.set('C:' + loc.city, f);
        // 군의 중심 성이 넘어가면 그 군의 옛 주인 기록은 지운다
        const c = geo.cityByName.get(loc.city), r = loc.region != null ? ctrl.get('R:' + loc.region) : null;
        if (r && c && c.rank <= 2 && r.fac.key !== fac.key && r.ord < ord) ctrl.delete('R:' + loc.region);
        // 주의 중심 성(업·성도·허 등)이 넘어가면 그 주 전체를 쥐었다던 옛 주인 기록도 끝난다(업 함락 뒤의 원소, 성도 항복 뒤의 유장).
        // 그 주의 다른 성·군 기록은 그대로 둔다
        if (c && c.rank === 1) loc.areas.forEach(ar => { const g = ctrl.get('A:' + ar); if (g && g.fac.key !== fac.key && g.ord < ord) ctrl.delete('A:' + ar); });
      } else if (loc.lv === 'region') {
        ctrl.set('R:' + loc.region, f);
        // 군 전체가 넘어가면 그 안의 옛 성 기록도 지운다
        for (const [k, g] of [...ctrl]) if (k[0] === 'C' && g.loc.region === loc.region && g.fac.key !== fac.key && g.ord < ord) ctrl.delete(k);
      } else loc.areas.forEach((a, i) => {
        ctrl.set('A:' + a, i ? { ...f, derived: true } : f);
        for (const [k, g] of [...ctrl]) { // 권역 전체의 주인이 바뀌면 그 안의 옛 거점 기록은 지운다
          if (k[0] === 'A' || g.ord >= ord || g.fac.key === fac.key) continue;
          if (g.loc.areas[0] === a) ctrl.delete(k);
        }
      });
      if (loc.lv === 'city') for (const [k, s] of [...stations]) if (s.loc && s.loc.city === loc.city && s.fac.key !== fac.key && s.ord < ord) stations.delete(k);
    };
    const applyChange = (c, ord, src) => {
      const k = c.kind;
      if (k === 'control') setCtrl(place(c.subject, c.place), c.object, ord, src, c.note);
      else if (k === 'office') {
        const loc = geo.locate(c.place);
        for (let i = offices.length - 1; i >= 0; i--) if (offices[i].name === c.subject && offices[i].plc === c.place) offices.splice(i, 1);
        offices.push({ name: c.subject, title: c.object, loc, plc: c.place, ord, src, note: c.note || '' });
      } else if (k === 'station') {
        // 연의 자료는 '누구 밑에서(object) 어디에(place)' 꼴로도 적는다
        const objIsPlace = !(factionOf(c.object).def && geo.locate(c.place)) && !!geo.locate(c.object);
        const loc = objIsPlace ? place(c.object, c.place) : geo.locate(c.place);
        const where = objIsPlace ? c.object : (c.place || c.object || '');
        if (/조정|헌제/.test(c.subject || '')) { if (loc && loc.city) hanCourt = loc.city; return; }
        touches.push({ ord, kind: 'move', loc, persons: tokens(c.subject) });
        // '철수·후퇴'처럼 그곳을 떠났다는 기록이면 주둔 표시를 지운다
        if (/철수|후퇴|퇴각|떠나|떠남|패주|달아/.test(c.object || '')) {
          const back = /방면으로/.test(c.object) ? geo.locate(String(c.object).split(' 방면')[0]) || geo.locate(c.place) : null;
          tokens(c.subject).forEach(n => { if (back) stations.set(n, { name: n, where: (c.place || '').split('·').pop() || c.object, loc: back, ord, src, note: c.note || '', fac: factionOf(n) }); else stations.delete(n); });
          return;
        }
        if (/수도|도읍/.test(c.note || '') && loc && loc.city && factionOf(c.subject).def) courts.set(factionOf(c.subject).key, loc.city);
        const lord = !objIsPlace && c.object && factionOf(c.object).def ? factionOf(c.object) : null;
        tokens(c.subject).forEach(n => stations.set(n, { name: n, where, loc, ord, src, note: c.note || '', fac: factionOf(n).def ? factionOf(n) : (lord || factionOf(n)) }));
      } else if (k === 'service' || k === 'cooperation' || k === 'support') {
        if (k === 'service') { touches.push({ ord, kind: 'serve', loc: null, persons: tokens(c.subject), to: tokens(c.object) }); for (let i = rels.length - 1; i >= 0; i--) if (rels[i].kind === 'service' && rels[i].a === c.subject) rels.splice(i, 1); }
        rels.push({ kind: k, a: c.subject, b: c.object, loc: geo.locate(c.place), plc: c.place || '', ord, src, note: c.note || '' });
      } else if (k === 'state') {
        const o = String(c.object || '');
        if (/사망|전사|처형|병사|자결/.test(o)) { tokens(c.subject).forEach(n => dead.set(n, { ord, src })); touches.push({ ord, kind: 'gone', loc: null, persons: tokens(c.subject) }); }
        else if (/멸망|^항복$/.test(o)) { tokens(c.subject).forEach(n => ended.set(n, { ord, src })); touches.push({ ord, kind: 'gone', loc: null, persons: tokens(c.subject) }); }
        if (/천도/.test(o)) { const l = geo.locate(c.place) || geo.locate(o); if (l && l.city) hanCourt = l.city; }
        if (/황제로 즉위|건국|황제국 선포/.test(o)) { const fk = factionOf(c.subject).def || factionOf(o).def; const l = geo.locate(c.place); if (fk && l && l.city) courts.set(fk.key, l.city); }
      }
    };
    const mNow = T.month || ({ 봄: 2, 여름: 5, 가을: 8, 겨울: 11 })[T.season] || 0;
    const supp = track === 'history' && T.year ? SUPP.filter(x => T.year > x.y || (T.year === x.y && x.m != null && mNow >= x.m)) : [];
    let prevOrd = 0;
    const suppR = track === 'romance' ? SUPP_R.slice() : [];
    const applySupp = x => (!x.who ? endArea(x) : setCtrl(geo.locate(x.place), x.who, prevOrd + 0.7, { id: 'supp-' + (x.y || 'r' + x.ch) + '-' + x.place, name: '보충 기록(확장에 넣은 큰 흐름)', when: x.y ? x.y + '년' : '제' + x.ch + '회', year: x.y || null, chapter: x.ch || null, sources: [{ title: x.src, locator: x.loc || '' }], supp: true }, x.note, '보충'));
    // 그 주를 쥐던 정권이 끝난 것만 확인되고 새 주인은 확인되지 않을 때(205년 정월 원담 사망 뒤의 청주 등):
    // 주 단위 기록과, 그 주 안에서 같은 세력이 쥐던 성·군 기록을 비운다
    function endArea(x) {
      const l = geo.locate(x.place);
      if (!l || l.lv !== 'area') return;
      l.areas.forEach(a => {
        const g = ctrl.get('A:' + a);
        if (!g) return;
        for (const [k, h] of [...ctrl]) if (h.loc.areas[0] === a && h.fac.key === g.fac.key) ctrl.delete(k);
      });
    }
    for (const ev of evs) {
      if (st.get(ev.id) !== 'past') continue;
      while (supp.length && (supp[0].y < ev.year || (supp[0].y === ev.year && ev.month != null && supp[0].m != null && supp[0].m < ev.month))) applySupp(supp.shift());
      while (suppR.length && ev.chapter != null && suppR[0].ch < ev.chapter) applySupp(suppR.shift());
      lastPast = ev;
      const ord = ev.recordOrder; prevOrd = ord;
      // 패해서 달아나거나 남에게 의탁한 사람은 그 전에 쥐고 있던 거점·주둔 기록을 내려놓는다
      const fled = new Set();
      const fm = /^.*(?:^| )([가-힣]{2,4})[이가] (?:[^ ]+ )*?(?:의탁하|달아나|귀순)/.exec(ev.name || '');
      if (fm) fled.add(fm[1]);
      (ev.changes || []).forEach(c => { if ((c.kind === 'cooperation' || c.kind === 'service') && /패한 뒤|패해 의탁|패한 [가-힣]+[을를] [가-힣]+[이가] 받아들/.test(c.note || '')) tokens(c.subject).forEach(n => fled.add(n)); });
      if (fled.size) touches.push({ ord, kind: 'gone', loc: null, persons: [...fled] });
      fled.forEach(n => {
        for (const [k, g] of [...ctrl]) if (g.ord < ord && tokens(g.holder).includes(n)) ctrl.delete(k);
        const s = stations.get(n); if (s && s.ord < ord) stations.delete(n);
      });
      (ev.changes || []).forEach(c => applyChange(c, ord, srcOf(ev)));
      for (const m of extra.get(ev.id) || []) {
        // 사건보다 뒤 해의 지도(263년 항복 사건에 붙은 264년 개관)는 보는 시점이 그 해에 이르기 전에는 쓰지 않는다
        if (m.data.year != null && ev.year != null && m.data.year > ev.year && T.year && T.year < m.data.year) continue;
        const src0 = srcOf(ev, m);
        for (const r0 of m.data.regions || []) {
          // 권역 개관은 출전을 칸마다 따로 적는다. 그 칸의 출전을 그대로 들고 간다
          const r = r0, src = r.sources && r.sources.length ? { ...src0, sources: r.sources } : src0;
          const loc = geo.locate(r.place);
          if (r.controller && /주둔/.test(r.scope || '') && m.type === 'overview') { if (loc) tokens(r.controller).forEach(n => stations.set(n, { name: n, where: r.place, loc, ord: ord + 0.5, src, note: r.scope || '', fac: factionOf(n) })); }
          else if (r.controller) setCtrl(loc, r.controller, ord + 0.5, src, r.note, r.scope);
          if (m.type === 'snapshot' && loc) {
            const a = loc.areas[0];
            const cur = areaSnap.get(a);
            const row = { place: r.place, loc, region: r };
            if (cur && cur.src.id === src.id) cur.rows.push(row);
            else areaSnap.set(a, { ord: ord + 0.5, src, rows: [row] });
            (r.stationed || []).forEach(s => { const sl = geo.locate(s.location) || loc; stations.set(s.name, { name: s.name, where: s.location || r.place, loc: sl, ord: ord + 0.5, src, note: s.note || s.basis || '', fac: factionOf(s.name) }); });
          }
        }
      }
    }
    while (supp.length) applySupp(supp.shift());
    const year = T.year || (lastPast && lastPast.year) || 0;
    // 정사 지도의 단계: 국호·승계·조정은 해가 아니라 그 사건이 끝났는지로 정한다(220년 정월에 10월 선양을 미리 쓰지 않는다).
    // 사건이 자료에 없으면 해로 어림한다(그 해가 지나면 끝난 것으로).
    const phaseOf = (id, y) => (tracks.history.byId.has(id) ? st.get(id) === 'past' : year > y);
    const ph = track === 'history' ? {
      caoDead: phaseOf('h-0220-caocao-death', 220), wei: phaseOf('h-0220-wei', 220), shu: phaseOf('h-0221-shu', 221), wu: phaseOf('h-0229-wu', 229),
      shuEnd: phaseOf('h-0263-shu-surrender', 263), jin: phaseOf('h-0265-jin', 265), wuEnd: phaseOf('h-0280-wu-surrender', 280),
    } : null;
    // 죽음과 항복을 나눈다: 항복한 사람(유선·손호·유장 등)은 살아 있는 사람으로 두고,
    // 그 이름으로 남은 거점·관직·주둔 기록만 끝난 것으로 본다(heldOut)
    const isDead = n => dead.has(n) || (PERSON_END[n] != null && year > PERSON_END[n]);
    const heldOut = n => ended.has(n) || (HOLD_END[n] != null && year > HOLD_END[n]);
    const stale = f => {
      const d = f.fac.def;
      if (d && d.end != null && year > d.end) return true;
      // 세력 자체가 망하거나 항복한 뒤(238년 8월 공손씨, 215년 11월 장로): 그 전의 기록은 끝난다
      const fx = d && ended.get(d.key);
      if (fx && fx.ord > f.ord) return true;
      // 손견의 장사처럼 뒤를 이은 사람이 물려받지 못한 자리
      if (f.loc.lv !== 'area' && /^손견$/.test(f.holder) && year > PERSON_END['손견']) return true;
      if (d && d.label && !(d.personal && !tokens(f.holder).includes(d.key))) return false;
      const tk = tokens(f.holder);
      return tk.length > 0 && tk.every(n => { const x = dead.get(n) || ended.get(n); return (x && x.ord > f.ord) || (PERSON_END[n] != null && year > PERSON_END[n]) || (HOLD_END[n] != null && year > HOLD_END[n]); });
    };
    const yLab = year === 200 && (dead.has('손책') || mNow >= 5) ? 201 : year;
    const nameOf = f => (f.fac.def && f.fac.def.label ? f.fac.def.label(yLab, f.holder, ph) : f.holder);
    const recent = f => (track === 'history' ? (f.src.year == null || year - f.src.year <= 2) : (lastPast && f.src.chapter != null ? lastPast.chapter - f.src.chapter <= 8 : true));

    // 촉한 → 위(263), 위 → 서진(265), 오 → 서진(280): 망한 나라의 땅은 이어받은 쪽 것으로 본다.
    // 정사 지도는 항복·선양 사건이 끝난 때부터(263년 11월·265년 12월·280년 3월), 연의 지도는 이듬해부터
    const SUCC = { 유비: ['조조', 263, 'shuEnd'], 조조: ['서진', 265, 'jin'], 손씨: ['서진', 280, 'wuEnd'] };
    const inherit = f => {
      let g = f;
      for (let i = 0; i < 3; i++) {
        const sc = g.fac.def && SUCC[g.fac.key];
        if (!sc || !(ph ? ph[sc[2]] : year > sc[1])) break;
        const def = FACS.find(d => d.key === sc[0]);
        g = { ...g, fac: { key: def.key, def }, holder: def.key === '서진' ? '서진' : '위', inherited: true, from: g.from || g.holder };
      }
      return g;
    };
    // 주둔 장수의 색: 자기 세력이 따로 없으면 그때 섬기던 주군의 색
    const lordFac = n => { const me = factionOf(n); if (me.def) return me; for (let i = rels.length - 1; i >= 0; i--) { const r = rels[i]; if (r.kind === 'service' && tokens(r.a).includes(n)) { const lf = factionOf(r.b); if (lf.def) return lf; } } return me; };
    // 색: 정해 둔 세력은 늘 같은 색, 나머지는 이 화면에서 남는 색을 차례로
    const factions = {}, usedHue = new Set();
    const needFree = [];
    const useFac = (fac, shown) => {
      if (factions[fac.key]) return fac.key;
      const nm = cleanName(shown || fac.key);
      if (fac.def) { factions[fac.key] = { name: fac.def.label ? fac.def.label(yLab, nm, ph) : nm, hue: fac.def.hue }; usedHue.add(fac.def.hue); }
      else { factions[fac.key] = { name: fac.key, hue: null }; needFree.push(fac.key); }
      return fac.key;
    };

    const view = { track, T, label: timeLabel(T), anchor, lastPast, areas: {}, cardsOf: {}, people: null };
    const ovAreas = {}, fills = {}, hatch = {}, cityMarks = {};
    const mark = (c, f, kind) => { const a = cityMarks[c] || (cityMarks[c] = []); if (!a.some(x => x.f === f && x.kind === kind)) a.push({ f, kind }); };
    for (const a of geo.areaIds) {
      const cs = geo.citiesOf(a), rs = geo.regionsOf(a);
      let facts = [];
      const af = ctrl.get('A:' + a);
      if (af) facts.push(af);
      cs.forEach(c => { const f = ctrl.get('C:' + c.name); if (f) facts.push(f); });
      rs.forEach(r => { const f = ctrl.get('R:' + r); if (f) facts.push(f); });
      facts = facts.map(inherit);
      const live = facts.filter(f => !stale(f));
      const lost = facts.filter(f => stale(f));
      const major = f => f.loc.lv === 'area' || (f.loc.lv === 'city' && geo.cityByName.get(f.loc.city).rank <= 2);
      const byFac = new Map();
      live.forEach(f => { const g = byFac.get(f.fac.key) || byFac.set(f.fac.key, { fac: f.fac, facts: [], top: -Infinity, n: 0, name: '' }).get(f.fac.key); g.facts.push(f); g.n++; const w = major(f) ? f.ord : f.ord - 1000; if (w > g.top) { g.top = w; g.name = nameOf(f); } });
      // 주 전체 기록과 그 주의 큰 성(등급 2 이상)을 함께 쥔 세력은, 다른 세력이 그 주의 다른 큰 성 하나를 새로 얻어도 주의 주인으로 남는다
      // (198년 10월 팽성만 잃고 하비를 지킨 여포의 서주). 주 전체 기록만 남은 세력(238년 양평을 잃은 공손씨 등)에는 해당하지 않는다
      const anchored = g => (g.facts.some(f => f.loc.lv === 'area') && g.facts.some(f => f.loc.lv === 'city' && geo.cityByName.get(f.loc.city).rank <= 2) ? 1 : 0);
      const groups = [...byFac.values()].sort((x, y) => anchored(y) - anchored(x) || y.top - x.top || y.n - x.n);
      const offs = offices.filter(o => o.loc && o.loc.areas[0] === a && officeLive(o));
      // 주둔(머문 군대): 끝난 세력·자기 땅을 내놓은 사람의 옛 주둔은 뺀다
      const sts = [...stations.values()].filter(s => s.loc && s.loc.areas[0] === a && !isDead(s.name) && !heldOut(s.name) && !(s.fac.def && s.fac.def.end != null && year > s.fac.def.end) && recentStation(s) && !movedOn(s)).map(s => (s.fac.def ? s : { ...s, fac: lordFac(s.name) }));
      // 주 단위 관직(목·자사 등)만 있는 경우: 지도에는 빗금으로만 보이고 실세로 치지 않는다.
      // 다른 세력의 거점 기록이 있어도, 관직을 받은 쪽 군대가 그 주에 머물러 있으면(196~198년 예주목 유비의 소패) 함께 보인다
      let nominal = null;
      const office = offices.filter(x => x.loc && x.loc.lv === 'area' && x.loc.areas.includes(a) && officeLive(x) && /목|자사|감독|도독/.test(x.title || '')).sort((x, y) => y.ord - x.ord)[0];
      if (office) {
        const ok = factionOf(office.name).key;
        if (!groups.length) nominal = office;
        else if (!groups.some(g => g.fac.key === ok) && !live.some(f => f.loc.lv === 'area' && f.ord > office.ord) && sts.some(s => s.fac.key === ok)) nominal = office;
      }
      const holders = groups.map(g => ({ f: useFac(g.fac, g.name), name: g.name, facts: g.facts }));
      if (nominal) holders.push({ f: useFac(factionOf(nominal.name), nominal.name), name: nominal.name, nominal: true, title: nominal.title || '', facts: [] });
      // 상세 지도용 색
      if (holders.length) {
        const p = holders[0];
        if (p.nominal) rs.forEach(r => { hatch[r] = p.f; });
        else if (p.facts.some(f => f.loc.lv === 'area')) rs.forEach(r => { fills[r] = { f: p.f, lv: 'light' }; });
        // 한 세력의 거점 기록만 있으면 주 전체를 옅게 칠하되, 다른 세력의 관직(빗금)이 걸렸거나 다른 세력 군대가 머무는 군에는 넓히지 않는다
        // (196~197년 허의 조조 기록이 예주목 유비가 머무는 소패까지 조조로 칠하던 문제)
        else if (groups.length === 1 && !nominal) rs.forEach(r => { if (!sts.some(s => s.loc.region === r && s.fac.key !== p.f)) fills[r] = { f: p.f, lv: 'light' }; });
        // 한 군에 여러 성 기록이 있으면 치소처럼 등급이 높은 성이, 같은 등급이면 나중 기록이 그 군의 색을 정한다(203~204년 여양만 넘어간 위군은 업의 원상)
        const byCity = {};
        live.forEach(f => {
          const k = useFac(f.fac);
          if (f.loc.lv === 'region') fills[f.loc.region] = { f: k, lv: 'solid' };
          if (f.loc.lv === 'city') {
            mark(f.loc.city, k, 'hold');
            const r = f.loc.region, rk = (geo.cityByName.get(f.loc.city) || {}).rank || 9, cur = byCity[r];
            if ((groups.length > 1 || !fills[r] || cur) && (!cur || rk < cur.rk || (rk === cur.rk && f.ord >= cur.ord))) { byCity[r] = { rk, ord: f.ord }; fills[r] = { f: k, lv: 'light' }; }
          }
        });
        if (nominal && !p.nominal) rs.forEach(r => { if (!fills[r]) hatch[r] = useFac(factionOf(nominal.name), nominal.name); });
      }
      sts.forEach(s => { if (s.loc.city) mark(s.loc.city, useFac(s.fac, s.name), 'station'); else useFac(s.fac, s.name); });
      // 큰 지도 이름표: 관직만 있는 쪽은 nominal로 표시한다(로그 형세도의 ‘정사 바탕’은 이 줄을 실세로 쓰지 않는다).
      // 실제 거점을 쥔 세력이 따로 있으면 관직 쪽은 점과 이름(○○목)으로만 곁들인다
      const ovList = holders.map(h => (h.nominal ? { f: h.f, name: groups.length ? `${h.name}(${h.title})` : h.name, nominal: true, ...(groups.length ? { st: true } : {}) } : { f: h.f, name: h.name }));
      sts.forEach(s => { if (ovList.length < 3 && !ovList.some(x => x.f === s.fac.key)) ovList.push({ f: s.fac.key, name: s.name, st: true }); });
      if (ovList.length) ovAreas[a] = ovList;
      view.areas[a] = { holders, lost, offs, sts, snap: areaSnap.get(a) || null, groups };
    }
    // 관직 기록: 죽은 사람·사라진 세력의 것은 빼고, 그 뒤 소식이 없는 오래된 임명(정사 8년·연의 24회)은 지금 관리로 보지 않는다.
    // 생몰이 확인되는 사람(PERSON_END)은 살아 있는 동안 둔다. 같은 곳의 같은 관직은 나중 사람만 남긴다.
    function officeLive(o) {
      if (isDead(o.name) || heldOut(o.name)) return false;
      const d = factionOf(o.name).def;
      if (d && d.end != null && year > d.end) return false;
      if (offices.some(x => x !== o && x.ord > o.ord && x.plc === o.plc && x.title === o.title && x.name !== o.name)) return false;
      if (PERSON_END[o.name] != null) return true;
      return track === 'history' ? (o.src.year == null || year - o.src.year <= 8) : (!lastPast || lastPast.chapter == null || o.src.chapter == null || lastPast.chapter - o.src.chapter <= 24);
    }
    function recentStation(s) { return track === 'history' ? (s.src.year == null || year - s.src.year <= 4) : (!lastPast || lastPast.chapter == null || s.src.chapter == null || lastPast.chapter - s.src.chapter <= 12); }
    // 잠시 머문 곳: 그 사람이 나중에 다른 성의 주인으로 기록되면 옛 주둔 표시는 뺀다
    function movedOn(s) { for (const f of ctrl.values()) if (f.ord > s.ord && f.loc.lv === 'city' && f.loc.city !== s.loc.city && tokens(f.holder).includes(s.name)) return true; return false; }
    // 남는 색 배정
    needFree.forEach(k => { const h = FREE_HUES.find(x => !usedHue.has(x)) || 'gray'; usedHue.add(h); factions[k].hue = h; });

    // 조정: 정사 지도는 즉위·선양·항복 사건이 끝났는지로 연다·닫는다(280년 3월 항복 뒤 건업의 오 조정이 남던 문제)
    const courtCities = [];
    const defCourt = { 조조: [220, 265, '낙양', 'wei', 'jin'], 유비: [221, 263, '성도', 'shu', 'shuEnd'], 손씨: [229, 280, '건업', 'wu', 'wuEnd'], 서진: [265, 999, '낙양', 'jin', null] };
    if (ph) {
      if (year && !ph.wei) courtCities.push(hanCourt);
      for (const [k, [, , c, open, close]] of Object.entries(defCourt)) if (ph[open] && !(close && ph[close])) courtCities.push(courts.get(k) || c);
    } else {
      if (year && year <= 220 && !(year === 220 && courts.has('조조'))) courtCities.push(hanCourt);
      for (const [k, [a, b, c]] of Object.entries(defCourt)) if (courts.has(k) ? year <= b : (year > a && year <= b)) courtCities.push(courts.get(k) || c);
    }
    const courtAreas = uniq(courtCities.map(c => { const l = geo.locate(c); return l ? l.areas[0] : null; }).filter(Boolean));

    view.factions = factions;
    view.ov = { factions, areas: ovAreas, courts: courtAreas, here: T.here || null };
    view.detail = { factions, fills, hatch, cities: cityMarks, courtCities };
    view.maybe = evs.filter(e => st.get(e.id) === 'maybe');
    view.next = evs.find(e => st.get(e.id) === 'future') || null;
    view.dead = dead; view.rels = rels; view.recent = recent; view.isDead = isDead; view.heldOut = heldOut; view.year = year; view.offices = offices;
    view.touches = touches; view.st = st; view.mNow = mNow;
    /** 나라 이름으로 묶인 세력의 그때 임금 → {name, title} (없으면 null) */
    view.headOf = key => { let h = null; for (const [y, m, n, t] of HEADS[key] || []) if (year > y || (year === y && mNow >= m)) h = { name: n, title: t }; return h && !isDead(h.name) && !heldOut(h.name) ? h : null; };
    return view;
  }

  /** 지역 카드: 관리 → 협력자, 실세 → 협력자, 주둔, 지지 */
  function areaCard(view, a) {
    const A = view.areas[a];
    if (!A) return null;
    const out = { id: a, blocks: [], lost: [], notes: [], sources: [], basis: '' };
    const facKey = n => { const f = factionOf(n); return view.factions[f.key] ? f.key : ''; };
    const person = (n, extra = {}) => ({ name: cleanName(n), f: facKey(n), ...extra });
    const coopOf = (who, rows) => rows.filter(c => c.withWhom === who).map(c => ({ name: c.name, role: c.role || '' }));
    const alive = n => !view.isDead(cleanName(n));
    const primaryNow = A.holders[0] && !A.holders[0].nominal ? A.holders[0].f : null;
    const snap = A.snap;
    // 상세 기록(그 시점의 스냅숏)은 그 뒤 사건이 같은 곳·같은 사람을 건드렸으면 그 칸을 낡은 것으로 본다.
    // 같은 세력이 땅을 이어 가도 관리·실세·주둔은 바뀔 수 있으므로, 죽은 사람과 오래된 기록도 걷어 낸다.
    const tooOld = snap && (view.track === 'history'
      ? (snap.src.year != null && view.year - snap.src.year > 3)
      : (view.lastPast && view.lastPast.chapter != null && snap.src.chapter != null && view.lastPast.chapter - snap.src.chapter > 8));
    const rowStale = row => {
      const r = row.region, L = row.loc, rf = r.controller ? factionOf(r.controller).key : null;
      const names = new Set([...tokens(r.controller), ...(r.officers || []).map(o => o.name), ...(r.deFacto || []).map(d => (typeof d === 'string' ? d : d.name)), ...(r.stationed || []).map(s => s.name)].map(cleanName));
      return view.touches.some(t => {
        if (t.ord <= snap.ord) return false;
        if (t.kind === 'control') {
          if (!t.loc || t.fac === rf) return false;
          if (t.loc.lv === 'area') return t.loc.areas.includes(a);
          if (L.lv === 'area') return t.loc.areas[0] === a;
          if (L.lv === 'city') return t.loc.lv === 'city' ? t.loc.city === L.city : t.loc.region === L.region;
          return t.loc.region === L.region;
        }
        if (!t.persons.some(n => names.has(n))) return false;
        if (t.kind === 'move') return !(t.loc && (L.lv === 'city' ? t.loc.city === L.city : t.loc.areas[0] === a));
        if (t.kind === 'serve') return !(t.to || []).some(n => names.has(n));
        return true;
      });
    };
    const rows = snap && !tooOld ? snap.rows.filter(row => !rowStale(row)) : [];
    const blocks = [], notes = [], srcs = [];
    for (const row of rows) {
      const r = row.region, co = (r.cooperators || []).filter(c => alive(c.name) && alive(c.withWhom));
      const b = { place: r.place, officers: [], deFacto: [], stationed: [], support: [], coop: [] };
      (r.officers || []).filter(o => alive(o.name)).forEach(o => b.officers.push(person(o.name, { title: o.title || '', basis: o.basis || o.appointmentStatus || '', coop: coopOf(o.name, co) })));
      (r.deFacto || []).forEach(d => { const n = typeof d === 'string' ? d : d.name; if (alive(n)) b.deFacto.push(person(n, { basis: typeof d === 'string' ? '' : d.basis || '', coop: coopOf(n, co) })); });
      const shown = new Set([...b.officers, ...b.deFacto].map(x => x.name));
      co.filter(c => !shown.has(c.withWhom)).forEach(c => b.coop.push({ a: c.name, b: c.withWhom, role: c.role || '' }));
      (r.stationed || []).filter(s => alive(s.name)).forEach(s => b.stationed.push(person(s.name, { where: s.location || '', why: s.note || s.basis || '' })));
      (r.support || []).filter(s => !s.person || alive(s.person)).forEach(s => b.support.push({ who: s.group || s.name || '', whom: s.person || '', note: s.note || s.evidence || '' }));
      if (!b.officers.length && !b.deFacto.length && !b.stationed.length && !b.support.length && !b.coop.length) continue;
      if (r.note) notes.push(r.note);
      (r.sources || []).forEach(s => srcs.push(s));
      // 같은 권역 안에서 앞 칸과 내용이 겹치는 거점 칸(같은 실세·같은 주둔)은 따로 보이지 않는다
      const same = blocks.find(p => !b.officers.length && !b.coop.length && !b.support.length && b.deFacto.length > 0
        && b.deFacto.every(d => p.deFacto.some(x => x.name === d.name && !d.coop.length)) && b.stationed.every(s => p.stationed.some(x => x.name === s.name)));
      if (!same) blocks.push(b);
    }
    const snapValid = blocks.length > 0 && (!primaryNow || A.groups.every(g => g.facts.every(f => f.ord <= snap.ord)) || rows.some(r => r.region.controller && factionOf(r.region.controller).key === primaryNow));
    const holderRow = (h, facts) => {
      const where = uniq(facts.map(f => (f.loc.lv === 'area' ? '' : f.loc.city || f.loc.region)).filter(Boolean));
      // 나라 이름(위·촉한·오·서진)으로 묶인 땅은 그때의 임금을 함께 적는다
      const head = /^(위|촉한|오|서진)$/.test(h.name) && view.headOf ? view.headOf(h.f) : null;
      // orig: 그 기록에 적힌 그때의 주인(예: 200년의 조조, 나라가 바뀌기 전의 위). 지금 임금(head)과 다르면 화면에서 ‘○○ 때 기록’이라고 밝힌다
      return { name: h.name, f: h.f, head, orig: cleanName(tokens(facts[0].from || facts[0].holder)[0] || ''), inherited: !!facts[0].inherited, where: where.join('·'), when: facts[0].src.year, chapter: facts[0].src.chapter, basis: facts[0].scope || '' };
    };
    if (snapValid) {
      out.basis = snap.src.when;
      out.blocks = blocks; out.notes = notes; out.sources = srcs;
      (snap.src.sources || []).forEach(s => out.sources.push(s));
      // 상세 기록 뒤에 생긴 거점 변화는 따로 한 칸으로 덧붙인다
      const later = { place: '그 뒤의 기록', officers: [], deFacto: [], stationed: [], support: [], coop: [] };
      A.holders.filter(h => !h.nominal).forEach(h => {
        const fs = h.facts.filter(f => f.ord > snap.ord);
        if (!fs.length) return;
        later.deFacto.push({ ...holderRow(h, fs), coop: [] });
        fs.forEach(f => { if (f.note) out.notes.push(f.note); (f.src.sources || []).forEach(s => out.sources.push(s)); });
      });
      if (later.deFacto.length) out.blocks.push(later);
      // 관직만 확인된 쪽(196~197년 예주목 유비)이 상세 기록에 관리로 없으면 주 단위 줄로 맨 앞에 밝힌다
      // (큰 지도 이름표는 좁은 화면에서 관직을 빼므로, 관직은 이 카드에서 보존해 보인다)
      const nom = A.holders.find(h => h.nominal), no = nom && A.offs.find(o => o.name === nom.name && o.loc.lv === 'area');
      if (no && !out.blocks.some(b => b.officers.some(o => o.name === cleanName(no.name)))) out.blocks.unshift({ place: '', officers: [person(no.name, { title: no.title, basis: no.note, when: no.src.year, coop: [] })], deFacto: [], stationed: [], support: [], coop: [] });
    } else {
      const b = { place: '', officers: [], deFacto: [], stationed: [], support: [], coop: [] };
      const rels = view.rels.filter(r => r.loc && r.loc.areas.includes(a) && view.recent(r) && !view.isDead(r.a) && !tokens(r.b).every(view.isDead));
      const coopFor = n => rels.filter(r => r.kind === 'cooperation' && (r.b === n || r.a === n)).map(r => ({ name: r.b === n ? r.a : r.b, role: r.note, when: r.src.year }));
      A.offs.slice().sort((x, y) => y.ord - x.ord).slice(0, 4).forEach(o => b.officers.push(person(o.name, { title: o.title + (o.loc.lv !== 'area' ? ` · ${o.plc}` : ''), basis: o.note, when: o.src.year, coop: coopFor(o.name) })));
      A.holders.filter(h => !h.nominal).forEach(h => {
        b.deFacto.push({ ...holderRow(h, h.facts), coop: coopFor(tokens(h.facts[0].holder)[0]) });
        h.facts.forEach(f => { if (f.note) out.notes.push(f.note); (f.src.sources || []).forEach(s => out.sources.push(s)); });
      });
      rels.filter(r => r.kind === 'support').forEach(r => b.support.push({ who: r.a, whom: r.b, note: r.note, when: r.src.year }));
      out.blocks.push(b);
      const f0 = A.holders[0] && A.holders[0].facts && A.holders[0].facts[0];
      out.basis = f0 ? (f0.src.when || f0.src.name) : '';
    }
    const b0 = out.blocks[0];
    const have = new Set(out.blocks.flatMap(b => b.stationed.map(s => s.name)));
    A.sts.forEach(s => { if (!have.has(s.name)) b0.stationed.push(person(s.name, { where: s.where, why: s.note, when: s.src.year })); });
    A.lost.forEach(f => out.lost.push({ name: f.holder, when: f.src.year, chapter: f.src.chapter, what: f.src.name }));
    out.sources = uniqSources(out.sources).slice(0, 6);
    out.notes = uniq(out.notes).slice(0, 3);
    return out;
  }
  const uniqSources = arr => { const seen = new Set(); return arr.filter(s => { if (!s) return false; const k = (s.title || '') + '|' + (s.locator || ''); if (seen.has(k)) return false; seen.add(k); return true; }); };

  /* 사건 이름에서 사람·땅 이름만 뽑는다(조사는 뗀다) */
  const specCache = new Map();
  function nounsOf(ev) {
    if (specCache.has(ev.id)) return specCache.get(ev.id);
    const chNames = new Set();
    (ev.changes || []).forEach(c => [...tokens(c.subject), ...tokens(c.object)].forEach(n => chNames.add(n)));
    const persons = [], places = [];
    for (const w of String(ev.name || '').split(/[^가-힣]+/)) {
      for (let cutN = 0; cutN <= 3 && w.length - cutN >= 2; cutN++) {
        const x = w.slice(0, w.length - cutN);
        if (personNames.has(x) || (chNames.has(x) && !geo.isName(x))) { if (!persons.includes(x)) persons.push(x); break; }
        if (geo.isName(x)) { const l = geo.locate(x); if (l) places.push({ name: x, loc: l }); break; }
      }
    }
    const deads = uniq((ev.changes || []).filter(c => c.kind === 'state' && /사망|전사|처형|병사|자결/.test(c.object || '')).flatMap(c => tokens(c.subject)));
    const out = { persons, places, deads };
    specCache.set(ev.id, out);
    return out;
  }

  /* 인물 카드가 가리키는 때: when 글에서 달·계절을 읽고, 같은 해(회)의 사건 가운데 그 글이 말하는 사건을 찾는다 */
  const cardMeta = new Map();
  function metaOfCard(c) {
    if (cardMeta.has(c)) return cardMeta.get(c);
    const when = String(c.when || '');
    const mm = /(정월|(\d{1,2})\s*월)/.exec(when);
    const month = mm ? (mm[2] ? +mm[2] : 1) : null;
    const sm = /(봄|여름|가을|겨울)/.exec(when);
    const tr = tracks[c.track];
    const pool = tr ? tr.evs.filter(e => (c.track === 'history' ? e.year === c.year : (c.chapter != null && e.chapter === c.chapter))) : [];
    let ev = null, top = 0;
    for (const e of pool) {
      const n = nounsOf(e);
      let sc = 0;
      [...n.persons, ...n.places.map(p => p.name)].forEach(w => { if (when.includes(w)) sc++; });
      if (sc && String(e.name || '').includes(c.person)) sc += 0.5;
      if (sc > top) { top = sc; ev = e; }
    }
    if (top < 1) ev = null;
    // 카드가 놓인 자리(사건 순서): 가리키는 사건의 바로 뒤(‘…전’이면 바로 앞), 없으면 그 해·그 회의 마지막 사건 뒤
    const before = /(기 전|직전|이전|전의 명단|패전 전)/.test(when);
    let ord = 0;
    if (ev) ord = ev.recordOrder + (before ? -0.5 : 0.5);
    else if (tr) for (const e of tr.evs) { if (c.track === 'history' ? (e.year != null && e.year <= c.year) : (c.chapter != null && e.chapter != null && e.chapter <= c.chapter)) ord = e.recordOrder + 0.5; }
    const m = { month, season: month ? seasonOfMonth(month) : sm ? sm[1] : null, before, ev, ord };
    cardMeta.set(c, m);
    return m;
  }
  /** 이 시점에 그 인물 카드의 내용이 이미 벌어진 일인가 */
  function cardReached(view, c) {
    const m = metaOfCard(c);
    if (view.track === 'history') {
      if (c.year == null || !view.year || c.year > view.year) return false;
      if (c.year < view.year || m.before) return true;
      if (m.ev) return view.st.get(m.ev.id) === 'past';
      return cmp({ year: c.year, month: m.month, season: m.season }, view.T) === 'past';
    }
    const lp = view.lastPast;
    if (!lp) return false;
    if (c.chapter == null) return c.year != null && c.year <= view.year;
    if (lp.chapter == null || c.chapter > lp.chapter) return false;
    if (c.chapter < lp.chapter || m.before || !m.ev) return true;
    return view.st.get(m.ev.id) === 'past';
  }

  /** 인물: 그 시점의 휘하·지지 세력 */
  function personInfo(view, name) {
    const { track, year, lastPast } = view;
    const alive = n => !view.isDead(cleanName(n));
    // 그 뒤 다른 주군을 섬기게 된 사람은 예전 카드의 휘하 명단에서 뺀다
    const movedAway = (x, ord) => { let last = null; for (const r of view.rels) if (r.kind === 'service' && r.ord > ord && tokens(r.a).includes(x)) last = r; return !!last && !tokens(last.b).includes(name); };
    const fit = cards.filter(c => c.track === track && c.person === name && cardReached(view, c));
    fit.sort((x, y) => metaOfCard(y).ord - metaOfCard(x).ord);
    let card = fit[0] || null;
    // 이 시점에 붙은 상세 기록(그 인물 항목)이 인물 카드보다 새것이면 상세 기록을 기준으로 삼는다
    let pdBest = null;
    for (const A of Object.values(view.areas)) {
      if (!A.snap) continue;
      const old = track === 'history' ? (A.snap.src.year != null && year - A.snap.src.year > 3) : (lastPast && lastPast.chapter != null && A.snap.src.chapter != null && lastPast.chapter - A.snap.src.chapter > 8);
      if (old) continue;
      const m = A.snap.src.id && mapsById.get(A.snap.src.id);
      for (const pd of (m && m.data.peopleDetails) || []) if (pd.person === name && (!pdBest || A.snap.ord > pdBest.ord)) pdBest = { pd, ord: A.snap.ord, src: A.snap.src };
    }
    const newer = pdBest && (!card || pdBest.ord > metaOfCard(card).ord);
    const older = newer ? card : null;
    if (newer) card = null;
    const out = { name, when: card ? card.when : '', subs: [], backers: [], coop: [], sources: card ? (card.sources || []).slice() : [], old: false, dead: view.isDead(name), deadYear: PERSON_END[name] || (view.dead.get(name) && view.dead.get(name).src.year) || null };
    if (out.dead) { out.when = ''; out.sources = []; return out; }
    if (card) {
      const ord = metaOfCard(card).ord;
      (card.subordinates || []).filter(x => alive(x.name) && !movedAway(x.name, ord)).forEach(x => out.subs.push({ name: x.name, role: x.role || '', note: x.note || '' }));
      (card.supporters || []).forEach(x => out.backers.push({ name: x.name, role: x.role || '', note: x.note || '' }));
      (card.cooperators || []).filter(x => alive(x.name)).forEach(x => out.coop.push({ name: x.name, role: x.role || '', note: x.note || '' }));
      out.old = track === 'history' && card.year != null && year - card.year >= 3;
    }
    const have = new Set(out.subs.map(x => x.name));
    const haveB = new Set(out.backers.map(x => x.name));
    if (pdBest) {
      const pd = pdBest.pd;
      (pd.subordinates || []).forEach(x => { if (!have.has(x.name) && alive(x.name) && !movedAway(x.name, pdBest.ord)) { have.add(x.name); out.subs.push({ name: x.name, role: x.role || '', note: x.note || '' }); } });
      (pd.support || []).forEach(x => { const g = x.group || x.name; if (g && !haveB.has(g)) { haveB.add(g); out.backers.push({ name: g, role: '', note: x.evidence || x.note || '' }); } });
      if (!out.when) out.when = pdBest.src.when;
      (pd.sources || []).forEach(s => out.sources.push(s));
      (pd.support || []).forEach(x => (x.sources || []).forEach(s => out.sources.push(s)));
    }
    const afterOld = r => !older || r.ord > metaOfCard(older).ord;
    view.rels.filter(r => r.kind === 'service' && tokens(r.b).includes(name) && alive(r.a)).forEach(r => { if (!have.has(r.a)) { have.add(r.a); out.subs.push({ name: r.a, role: '', note: r.note, when: r.src.year, chapter: r.src.chapter, ev: r.src.name }); } });
    view.rels.filter(r => r.kind === 'support' && tokens(r.b).includes(name) && view.recent(r) && afterOld(r)).forEach(r => { if (![...haveB].some(h => h.includes(r.a) || r.a.includes(h))) { haveB.add(r.a); out.backers.push({ name: r.a, role: '', note: r.note, when: r.src.year, ev: r.src.name }); } });
    out.sources = uniqSources(out.sources).slice(0, 5);
    return out;
  }

  /* ───────── 로그에서 ‘어느 사건 뒤’인지 읽기 ─────────
     땅·사람 이름(닻) 바로 뒤에 그 사건을 가리키는 말(전투·함락·칭제…)이 있고,
     ‘뒤·후·之后’ 같은 때 표현이 바로 그 사건 말에 붙어 있을 때만 ‘사건 뒤’로 본다.
     “완성에서 점심을 먹은 후”의 ‘후’는 점심에 붙은 말이므로 단서가 아니다. */
  const CLUE_CLASSES = [
    { id: 'battle', on: ev => /전투|기습|함락|격파|패해|패하|물리|대파|평정|빼앗|차지하|공격|포위|무너지|싸우/.test(ev.name || ''), anchor: 'place',
      koNoun: '전투|싸움|전쟁|교전|대전|기습|습격|야습|함락|패전|패배|대패|참패|승전|대첩|포위전|공방전|공성전|결전|변란|난리',
      koDone: '패한|패하고|패했|패배한|패배했|이긴|이겼|승리한|승리했|함락된|함락됐|함락되었|함락한|함락했|함락시킨|함락시켰|무너진|무너졌|빼앗긴|빼앗겼|빼앗은|빼앗았|깨진|깨졌|격파한|격파했|격파된|격파됐|기습당한|기습당했|기습한|기습했|기습을 당한|기습을 당했|기습을 받은|기습을 받았',
      zhNoun: '之[战戰役败敗变變乱亂围圍]|一[战戰役败敗]|[那这這]一?[场場仗]|[战戰]役|大[战戰]|血[战戰]|[战戰]事|夜[袭襲]|偷[袭襲]|突[袭襲]|奇[袭襲]|[战戰][斗鬥鬪]|交[战戰锋鋒兵]|激[战戰]|鏖[战戰]|混[战戰]|[恶惡][战戰]|苦[战戰]|[厮廝][杀殺]|[战戰](?=之?[后後])',
      zhDone: '新[败敗]|兵[败敗]|大[败敗]|[战戰][败敗]|[败敗][于於北走退]|[败敗]了|失利|失陷|陷落|城破|被破|攻破|破了|失守|大[胜勝]|大捷|吃了[败敗]仗' },
    { id: 'death', on: ev => nounsOf(ev).deads.length > 0, anchor: 'dead',
      koNoun: '죽음|사망|전사|최후',
      koDone: '죽은|죽었|죽고|죽자|전사한|전사했|숨진|숨졌|세상을 떠난|세상을 떠났|목숨을 잃은|목숨을 잃었|살해된|살해됐|처형된|처형됐|잃은|잃었',
      zhNoun: '之死|之亡|死(?=[后後])',
      zhDone: '[战戰]死|[阵陣]亡|身死|身亡|死了|已死|死[于於]|[殒殞]命|遇害|被[杀殺]|伏[诛誅]|[丧喪]命|[战戰][殁歿]' },
    { id: 'throne', on: ev => /황제|즉위|칭제|건국/.test(ev.name || ''), anchor: 'person',
      koNoun: '칭제|즉위|참칭|등극|건국',
      koDone: '칭한|칭했|칭제한|칭제했|즉위한|즉위했|황제가 된|황제가 됐|황제가 되었|황제에 오른|제위에 오른|자칭한|자칭했|참칭한|참칭했',
      zhNoun: '[称稱]帝|僭[号號位]|即位|登基|[称稱]尊|建[号號]',
      zhDone: '[称稱]了帝|僭[号號]自立' },
    { id: 'capital', on: ev => /천도|옮겨가|옮겨 가/.test(ev.name || ''), anchor: 'place',
      koNoun: '천도',
      koDone: '천도한|천도했|옮긴|옮겼|옮겨 간|옮겨간|옮겨 온|옮겨온',
      zhNoun: '[迁遷]都|移都|徙都|移[驾駕]',
      zhDone: '[迁遷]了都' },
    { id: 'yield', on: ev => /항복|귀순|의탁|달아나|귀부/.test(ev.name || ''), anchor: 'person',
      koNoun: '항복|귀순|투항|의탁|귀부',
      koDone: '항복한|항복했|귀순한|귀순했|투항한|투항했|의탁한|의탁했|달아난|달아났|도망친|도망쳤',
      zhNoun: '投降|[归歸]降|[归歸][顺順]|[归歸]附|投奔|出奔',
      zhDone: '降了|已降|[来來]投|[败敗]走|[败敗]逃' },
  ];
  const KO_TAIL = '(?=$|[^가-힣]|에|로|의|부터|엔|였|라|이다|이었|인|면|도|는|가)';
  const KO_JOSA = '(?:에서의|에서|에게|으로|로|이|가|을|를|은|는|의|에|도|과|와)?';
  // 닻과 사건 말 사이에 올 수 있는 꾸밈말: ‘-고·-며·후·뒤’처럼 다른 일로 넘어가는 말은 안 된다
  const KO_MOD = '(?:(?![^\\s]*(?:고|며|면서|다가|후|뒤|다음|나서)(?=\\s|$))[^\\s.,!?…。，]{1,8}\\s+)';
  const KO_AFTER = new RegExp('^(?:[이가을를은는도]|에서|에)?\\s*(?:(?:막|이미|다)\\s*)?(?:(?:벌어진|벌어지고|벌어지고\\s*난|일어난|일어나고|터진|터지고|끝난|끝나고|끝낸|끝내고|치른|치르고|겪은|겪고|있은|있었던|난|지난|지나고|마친|마무리된)\\s*)?(?:바로\\s*|얼마\\s*|한참\\s*)?(?:이후|직후|이래|뒤|후|다음|나서)' + KO_TAIL);
  const KO_HAPPENED = /^(?:[이가은는도])?\s*(?:이미\s*|막\s*)?(?:끝났|끝나자|끝난|벌어졌|일어났|터졌|있었)/;
  const KO_BEFORE = /^(?:[이가을를은는도])?\s*(?:(?:벌어지기|일어나기|시작되기|터지기|끝나기|치르기)\s*)?(?:이전|직전|전에|전까지|전이|전의|전(?![가-힣])|앞두|앞둔)/;
  const KO_IRREAL = /^(?:다면|으면|더라면|을지|을까|다고\s*(?:치|가정))/;
  const ZH_AFTER = /^(?:之|以|過|过)?[后後](?![悔退撤方面门門])|^(?:[刚剛已既])?(?:[过過]|[罢罷]|[毕畢]|[结結]束|打完|完了|平息|落幕)|^以[来來]|^了/;
  const ZH_BEFORE = /^(?:之|以)?前(?![锋鋒军軍部队隊线線])|^前夕|^在即|^[将將][起至]/;
  const ZH_IRREAL = /(?:若|如果|倘|假如|万一|萬一|恐|怕|欲|想|要|[将將]|未|[没沒]|不曾|尚未|[准準][备備]|打算|[图圖][谋謀])[^，,。！？\s]{0,3}$/;
  const ZH_SINCE = /(?:自|自[从從]|打[从從]|[经經]|[历歷])$/;
  const ZH_ALREADY = /[已既]|早已|[刚剛]/;
  const clauseOf = s => s.split(/[.!?。！？\n]/)[0];
  /** 닻(이름) 뒤 글에서 사건 말과 때 표현의 관계를 읽는다 → 'after' | 'before' | 'mention' | null */
  function koRelation(cl, rest) {
    const c0 = clauseOf(rest), s = c0.replace(/^(?:성)?\s*[(（][^)）]{1,8}[)）]/, ''), pre = c0.length - s.length;
    const mark = tail => { const a = /^\s*(?:바로\s*)?(?:이후|직후|이래|뒤로|뒤|후|다음|나서)/.exec(tail); return a ? a[0].length : 0; };
    const done = new RegExp('^(?:성)?' + KO_JOSA + '\\s*' + KO_MOD + '{0,3}?(' + cl.koDone + ')').exec(s);
    if (done && !KO_IRREAL.test(s.slice(done[0].length))) return { rel: 'after', len: pre + done[0].length + mark(s.slice(done[0].length)) };
    const noun = new RegExp('^(?:성)?' + KO_JOSA + '\\s*' + KO_MOD + '{0,2}?(' + cl.koNoun + ')').exec(s);
    if (!noun) return null;
    const tail = s.slice(noun[0].length);
    if (KO_BEFORE.test(tail)) return { rel: 'before', len: pre + noun[0].length + 6 };
    const a = KO_AFTER.exec(tail) || KO_HAPPENED.exec(tail);
    if (a) return { rel: 'after', len: pre + noun[0].length + a[0].length };
    // ‘전투에서 패한 뒤’처럼 사건 말 뒤에 결과가 이어지는 경우
    const d2 = new RegExp('^(?:에서|에|으로|로|을|를|이|가)?\\s*(' + cl.koDone + ')').exec(tail);
    if (d2 && !KO_IRREAL.test(tail.slice(d2[0].length))) return { rel: 'after', len: pre + noun[0].length + d2[0].length + mark(tail.slice(d2[0].length)) };
    return { rel: 'mention', len: pre + noun[0].length };
  }
  function zhRelation(cl, before, rest) {
    const s = clauseOf(rest);
    const irreal = ZH_IRREAL.test(before);
    const done = new RegExp('^(?:城|[县縣])?([^，,。！？\\s]{0,6}?)(' + cl.zhDone + ')').exec(s);
    if (done && !irreal && !ZH_IRREAL.test(done[1])) return { rel: 'after', len: done[0].length };
    const noun = new RegExp('^(?:城|[县縣])?([^，,。！？\\s]{0,4}?)(' + cl.zhNoun + ')').exec(s);
    if (!noun) return null;
    const tail = s.slice(noun[0].length);
    if (ZH_BEFORE.test(tail)) return { rel: 'before', len: noun[0].length + 2 };
    if (irreal || ZH_IRREAL.test(noun[1])) return null; // ‘若…一战失利’·‘欲称帝’: 아직 일어나지 않은 일
    const a = ZH_AFTER.exec(tail);
    if (a) return { rel: 'after', len: noun[0].length + a[0].length };
    if (ZH_SINCE.test(before) || ZH_ALREADY.test(noun[1])) return { rel: 'after', len: noun[0].length };
    return { rel: 'mention', len: noun[0].length };
  }
  /** 로그 글에서 ‘어느 사건 뒤’인지 짚을 단서를 찾는다(같은 계절이라 일어났는지 알 수 없는 사건만 대상).
   *  → { ev, word, phrase, after } | null. after가 참일 때만 그 사건 뒤로 본다. lex를 주면 인물의 한자 표기도 찾는다. */
  function clueFor(view, text, lex = null) {
    const t = String(text || '');
    if (!t) return null;
    const hanOfPerson = n => {
      const out = [];
      const p = people.find(x => x.name === n);
      if (p) [p.hanja, ...(p.aliases || [])].forEach(h => { if (h && HAN_RE.test(h)) out.push(h, simp(h)); });
      if (lex && lex.hanOf.get(n)) lex.hanOf.get(n).forEach(h => out.push(h));
      return uniq(out).filter(h => h.length >= 2);
    };
    let best = null;
    const offer = (ev, r, word, at, len) => {
      if (!r || r.rel === 'before') return;
      const c = { ev, word, after: r.rel === 'after', at, phrase: t.slice(at, at + len).replace(/\s+/g, ' ').trim().slice(0, 30) };
      // 확실한 ‘뒤’가 먼저, 그다음은 더 나중 사건, 그다음은 글에서 더 뒤에 나온 말
      const rank = x => (x.after ? 1e9 : 0) + (x.ev.recordOrder || 0) * 1e4 + Math.min(9999, x.at / 10);
      if (!best || rank(c) > rank(best)) best = c;
    };
    const eachAt = (key, fn) => { for (let at = t.indexOf(key); at >= 0; at = t.indexOf(key, at + key.length)) fn(at); };
    for (const ev of view.maybe) {
      const n = nounsOf(ev);
      for (const cl of CLUE_CLASSES) {
        if (!cl.on(ev)) continue;
        const names = cl.anchor === 'place' ? null : cl.anchor === 'dead' ? n.deads : n.persons;
        let ko = [], han = [];
        if (cl.anchor === 'place') n.places.forEach(p => { const x = geo.namesOf(p.loc); ko.push(p.name, ...x.ko); han.push(...x.han); });
        else names.forEach(p => { ko.push(p); han.push(...hanOfPerson(p)); });
        uniq(ko).filter(k => k.length >= 2).forEach(k => eachAt(k, at => {
          if (/[가-힣]/.test(t[at - 1] || '') && !/\s/.test(t[at - 1] || '')) return; // 다른 낱말의 한가운데
          const r = koRelation(cl, t.slice(at + k.length, at + k.length + 60));
          offer(ev, r, k, at, k.length + (r ? r.len : 0));
        }));
        uniq(han).filter(h => h.length >= 2).forEach(h => eachAt(h, at => {
          const before = t.slice(Math.max(0, at - 6), at);
          let r = zhRelation(cl, before, t.slice(at + h.length, at + h.length + 20));
          // ‘折了典韦’처럼 사람 이름 앞에 결과가 오는 꼴
          if (!r && cl.anchor === 'dead' && /(?:折了|失了|[杀殺]了|[斩斬]了|[痛哭祭悼]|[丧喪]了)[^，,。！？\s]{0,2}$/.test(before)) r = { rel: 'after', len: 0 };
          offer(ev, r, h, at, h.length + (r ? r.len : 0));
        }));
      }
    }
    return best ? { ev: best.ev, word: best.word, phrase: best.phrase || best.word, after: best.after } : null;
  }

  const policies = list(pack.policies, 'policies');
  function findPolicies(text) {
    const t = String(text || '');
    return policies.filter(p => (p.keywords || []).some(k => k && t.includes(k)));
  }

  return { geo, tracks, statuses, fold, areaCard, personInfo, clueFor, findPolicies, timeLabel, eraLabel, eras, policies, people, personNames, rOfH, hOfR };
}
