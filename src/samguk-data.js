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

const FILES = {
  calendar: 'calendar.json', eventsH: 'events.history.json', eventsR: 'events.romance.json',
  links: 'event-links.json', views: 'event-views.json', overviews: 'regional-overviews.json',
  aliases: 'map-and-aliases.json', peopleCards: 'people.snapshots.json', glossary: 'glossary.json',
  lookup: 'glossary.lookup.json', policies: 'policies.json', map: 'map.json',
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
  return { koForms, hanOf, hanIndex, byKey, maxHan: Math.min(maxHan, 10) };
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

/** 한국어 표기 하나의 뜻을 고른다. ev: {para, full, han} — 원문 문단·메시지 전체·원문에 한자가 있는지 */
export function resolveForm(lex, form, cands, ev, tail, flags = {}) {
  if (!cands || !cands.length) return null;
  const hit = text => !text ? [] : cands.filter(k => { const hs = lex.hanOf.get(k); if (hs) for (const h of hs) if (text.includes(h)) return true; return false; });
  const paren = /^\s*[(（\[]\s*([㐀-鿿]{1,8})\s*[)）\]]/.exec(tail || '');
  if (paren) {
    const m = cands.filter(k => { const hs = lex.hanOf.get(k); return hs && (hs.has(paren[1]) || hs.has(simp(paren[1]))); });
    if (m.length) return { key: m[0], others: [], sure: true };
  }
  const exact = cands.includes(form) ? form : null;
  if (ev && ev.han) {
    let m = hit(ev.para);
    if (!m.length) m = hit(ev.full);
    if (m.length === 1) return { key: m[0], others: [], sure: true };
    if (m.length > 1) { const key = exact && m.includes(exact) ? exact : m[0]; return { key, others: m.filter(k => k !== key), sure: false, why: 'both' }; }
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
const META_TAGS = 'state|status|statusblock|status_block|stat|stats|info|infoblock|panel|hud|choices|choice|options|option|select|selection|branch|details|summary|updatevariable|variables?|memo|notes?|image|images|img|pic|picture|illust|gen_?image|think|thinking|reasoning|tableedit|meta|system|ooc|plot|recap';
export function splitMessage(raw) {
  let s = String(raw || '');
  const status = [], choices = [];
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(new RegExp(`<(${META_TAGS})\\b[^>]*>([\\s\\S]*?)<\\/\\1\\s*>`, 'gi'), (m, tag, inner) => {
    const t = tag.toLowerCase();
    if (/choice|option|select|branch/.test(t)) choices.push(inner);
    else if (/^(state|status|stat|info|panel|hud|plot|recap|memo|note|meta|system|details|summary)/.test(t)) status.push(inner);
    return '\n';
  });
  s = s.replace(/```[\s\S]*?```/g, m => { status.push(m.replace(/```\w*/g, '')); return '\n'; });
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/<img\b[^>]*>/gi, '')
    .replace(/\[(?:img|image|pic|이미지)\s*[:=][^\]]*\]/gi, '').replace(/\{\{(?:img|image|pic)[^}]*\}\}/gi, '');
  s = s.split('\n').filter(line => {
    if (/^\s*[◆◇■□▶▷►]\s*[\w가-힣一-鿿 ]{1,14}\s*[:：]/.test(line)) { status.push(line); return false; }
    return true;
  }).join('\n');
  s = s.replace(/<\/?[a-z][^>]*>/gi, '');
  return { body: s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(), status: status.join('\n'), choices: choices.join('\n') };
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

/* ───────── 연호·계절·장소 읽기 ───────── */
const SEASONS = ['봄', '여름', '가을', '겨울'];
const SI = { 봄: 0, 여름: 1, 가을: 2, 겨울: 3 };
export const seasonOfMonth = m => (m ? SEASONS[Math.min(3, Math.floor((m - 1) / 3))] : null);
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

export function readTime(pack, statusText, bodyText) {
  const eras = list(pack.calendar, 'eras');
  const names = new Map();
  eras.forEach(e => uniq([e.ko, e.traditional, e.simplified].filter(Boolean)).forEach(n => (names.get(n) || names.set(n, []).get(n)).push(e)));
  if (!names.size) return null;
  const alt = [...names.keys()].sort((a, b) => b.length - a.length).map(escRe).join('|');
  const re = new RegExp(`(${alt})\\s*(元|원|[〇零一二两兩三四五六七八九十廿卅]{1,4}|\\d{1,3})\\s*(?:年|년)`);
  const pick = (text, src) => {
    const m = re.exec(text || '');
    if (!m) return null;
    const n = cnNum(m[2]);
    if (!n) return null;
    let c = names.get(m[1]).map(e => ({ e, y: e.firstEraYearCE + n - 1 }));
    const fit = c.filter(x => x.e.lastEraYearCE == null || x.y <= x.e.lastEraYearCE);
    if (fit.length) c = fit;
    return { year: c[0].y, eraKo: c[0].e.ko, eraHan: c[0].e.traditional, court: c[0].e.court, eraYear: n, alts: c.slice(1).map(x => ({ year: x.y, court: x.e.court })), at: m.index, len: m[0].length, text: text || '', src };
  };
  let t = pick(statusText, 'status') || pick(bodyText, 'body');
  if (!t) {
    for (const [text, src] of [[statusText, 'status'], [bodyText, 'body']]) {
      const m = /(?:公元|西元|서기|기원후|AD)\s*(\d{3})/i.exec(text || '');
      if (m && +m[1] >= 180 && +m[1] <= 285) { t = { year: +m[1], at: m.index, len: m[0].length, text, src, alts: [] }; break; }
    }
  }
  const st = String(statusText || '');
  const out = t ? { year: t.year, eraKo: t.eraKo || '', eraYear: t.eraYear || 0, court: t.court || '', alts: t.alts, src: t.src } : { year: null, alts: [], src: '' };
  // 계절·달: 상태창의 season 항목 → 연호 바로 뒤 → 상태창 안
  const near = t ? t.text.slice(t.at + t.len, t.at + t.len + (t.src === 'status' ? 40 : 10)) : '';
  let season = null, month = null;
  const sk = /(?:season|季节|季節|계절|时节|時節)\s*[:：=]\s*([^\s◆|,，;；]+)/i.exec(st);
  if (sk) for (const [w, v] of Object.entries(SEASON_WORD)) if (sk[1].toLowerCase().includes(w)) { season = v; break; }
  const mm = /(正|元|腊|臘|[一二三四五六七八九十]{1,3}|\d{1,2})\s*月(?![亮光色下余餘])/.exec(near) || /(\d{1,2})\s*월/.exec(near) ||
    /(?:month|月份|달)\s*[:：=]\s*(正|腊|臘|[一二三四五六七八九十]{1,3}|\d{1,2})/i.exec(st);
  if (mm) { const n = cnNum(mm[1]); if (n >= 1 && n <= 12) month = n; }
  if (!season) { const sm = /[春夏秋冬]|봄|여름|가을|겨울/.exec(near); if (sm) season = SEASON_WORD[sm[0]]; }
  if (!season && month) season = seasonOfMonth(month);
  out.season = season; out.month = month;
  const seat = /(?:seat|location|loc|place|where|地点|地點|位置|所在地?|场所|場所|现在位置|현재\s*위치|장소|위치)\s*[:：=]\s*([^\n◆|]+)/i.exec(st);
  out.seat = seat ? seat[1].trim() : '';
  return (out.year || out.seat) ? out : null;
}

/* ───────── 세력 ───────── */
const FACS = [
  { key: '조조', hue: 'blue', names: ['조조', '조비', '조예', '조방', '조모', '조환', '위', '조위', '위나라', '조씨', '차주', '조인', '하후돈', '사마의', '사마사', '사마소'], label: (y, n) => (y >= 220 ? '위' : y ? '조조' : n), end: 265 },
  { key: '유비', hue: 'green', names: ['유비', '유선', '촉한', '촉', '제갈량', '관우'], label: (y, n) => (y >= 221 ? '촉한' : y ? '유비' : n), end: 263 },
  { key: '손씨', hue: 'red', names: ['손견', '손책', '손권', '손량', '손휴', '손호', '오', '동오', '손씨', '주유', '노숙', '여몽', '육손'], label: (y, n) => (y >= 229 ? '오' : !y ? n : y > 200 ? '손권' : y > 191 ? '손책' : '손견'), end: 280 },
  { key: '원소', hue: 'orange', names: ['원소', '원담', '원상', '원희', '고간'], label: (y, n) => (y >= 203 && n === '원소' ? '원씨(원상·원담)' : n), end: 207 },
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
const PERSON_END = { 장각: 184, 손견: 191, 한복: 191, 공주: 191, 왕광: 191, '반동탁 연합군': 191, 동탁: 192, 왕윤: 192, 도겸: 194, 유언: 194, 장막: 195, 곽사: 197, 이각: 198, 여포: 198, 진궁: 198, 공손찬: 199, 원술: 199, 장수: 199, 손책: 200, 원소: 202, 원담: 205, 고간: 206, 원상: 207, 원희: 207, 유표: 208, 유종: 208, 유기: 209, 마등: 211, 유장: 214, 장로: 215, 한수: 215, 사섭: 226, 공손연: 238,
  전위: 197, 고순: 198, 태사자: 206, 곽가: 207, 공융: 208, 주유: 210, 순욱: 212, 방통: 214, 순유: 214, 노숙: 217, 악진: 218, 하후연: 219, 관우: 219, 여몽: 219, 조조: 220, 하후돈: 220, 황충: 220, 법정: 220, 장비: 221, 우금: 221, 미축: 221, 장료: 222, 마초: 222, 조인: 223, 유비: 223, 가후: 223, 조비: 226, 서황: 227, 조운: 229, 장합: 231, 조홍: 232, 제갈량: 234, 조예: 239, 육손: 245, 보즐: 247, 사마의: 251, 손권: 252, 사마사: 255, 강유: 264, 사마소: 265 };
/* 자료집에 거점 기록이 없어 지도가 비는 큰 변화만 최소한으로 보탠다(정사 지도 전용).
   같은 해에는 달이 확인될 때만, 아니면 이듬해부터 반영한다. */
const SUPP = [
  { y: 190, m: 12, place: '요동', who: '공손씨', note: '요동태수 공손도가 요동후·평주목을 일컬으며 독자 세력을 이뤘다.', src: '삼국지 권8 위서 공손도전' },
  { y: 200, m: 12, place: '합비', who: '조조', note: '양주자사 유복이 빈 성이던 합비에 주의 치소를 세웠다.', src: '삼국지 권15 위서 유복전' },
  { y: 205, m: 1, place: '청주', who: '조조', note: '남피에서 원담이 죽으면서 원씨의 청주 지배가 끝났다.', src: '삼국지 권1 위서 무제기', loc: '건안 10년 정월' },
  { y: 205, m: 1, place: '유주', who: '조조', note: '초촉·장남이 원희를 몰아내고 유주를 들어 조조에게 항복했다. 삼군 오환은 207년까지 맞섰다.', src: '삼국지 권1 위서 무제기', loc: '건안 10년 정월' },
  { y: 210, m: 12, place: '교주', who: '손권', note: '사섭 형제가 교주자사 보즐을 받아들여 손권에게 복속했다. 현지에서는 사섭 일가의 힘이 이어졌다.', src: '삼국지 권49 오서 사섭전', loc: '건안 15년' },
  { y: 211, m: 12, place: '관중', who: '조조', note: '동관·위남에서 이긴 뒤 하후연을 장안에 남겨 관중을 지키게 했다.', src: '삼국지 권1 위서 무제기', loc: '건안 16년' },
  { y: 214, m: 12, place: '양주(涼州)', who: '조조', note: '하후연이 마초·한수 세력과 송건을 차례로 물리쳐 농우를 평정했다. 하서 여러 군의 사정은 따로 본다.', src: '삼국지 권9 위서 하후연전', loc: '건안 19년' },
  { y: 219, m: 12, place: '영릉군', who: '손권', note: '여몽이 형주를 차지한 뒤 영릉도 손권에게 넘어갔다.', src: '삼국지 권54 오서 여몽전', loc: '건안 24년' },
  { y: 219, m: 12, place: '무릉군', who: '손권', note: '여몽이 형주를 차지한 뒤 무릉도 손권에게 넘어갔다.', src: '삼국지 권54 오서 여몽전', loc: '건안 24년' },
];
/* 연의 지도용 보충: 그 회를 지난 뒤(다음 사건이 반영될 때)부터 쓴다. */
const SUPP_R = [
  { ch: 53, place: '합비', who: '조조', note: '장료가 합비를 지키며 손권의 공격을 막는다.', src: '삼국지연의 제53회' },
  { ch: 77, place: '양양', who: '조조', note: '관우가 패한 뒤 양양·번성 일대는 조조 쪽에 남는다.', src: '삼국지연의 제76~77회' },
  { ch: 77, place: '영릉군', who: '손권', note: '형주를 잃은 뒤 강남의 군들도 손권에게 넘어간다.', src: '삼국지연의 제75~77회' },
  { ch: 77, place: '무릉군', who: '손권', note: '형주를 잃은 뒤 강남의 군들도 손권에게 넘어간다.', src: '삼국지연의 제75~77회' },
];
const FREE_HUES = ['olive', 'brown', 'gray2', 'aqua', 'pink', 'purple', 'yellow', 'orange', 'gray'];
const tokens = s => String(s || '').replace(/\([^)]*\)|（[^）]*）/g, '').split(/[·,\/]|\s등\b|\s등$|\s+및\s+|와\s|과\s/).map(x => x.replace(/\s+등$/, '').trim()).filter(Boolean);
export function factionOf(holder) {
  const tk = tokens(holder);
  for (const def of FACS) if (tk.some(t => def.names.includes(t) || def.names.some(n => t.startsWith(n + ' ') || (n.length >= 2 && t.startsWith(n + '의'))))) return { key: def.key, def };
  return { key: tk[0] || String(holder || '').trim(), def: null };
}
/** 이름 목록에 색을 붙인다(작중 형세도용). → { factions:{key:{name,hue}}, keyOf(name) } */
export function colorize(names, year = 0) {
  const factions = {}, used = new Set(), free = [];
  const keyOf = n => factionOf(n).key;
  for (const n of names) {
    const fac = factionOf(n);
    if (factions[fac.key]) continue;
    if (fac.def) { factions[fac.key] = { name: fac.def.label && year ? fac.def.label(year, cleanName(n)) : cleanName(n), hue: fac.def.hue }; used.add(fac.def.hue); }
    else { factions[fac.key] = { name: fac.key, hue: null }; free.push(fac.key); }
  }
  free.forEach(k => { const h = FREE_HUES.find(x => !used.has(x)) || 'gray'; used.add(h); factions[k].hue = h; });
  return { factions, keyOf };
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
  return { locate, locateHan, cityByName, areaById, regionsOf, citiesOf, areaIds: areas.map(a => a.id), intersects: (a, b) => a && b && a.areas.some(x => b.areas.includes(x)), RANK };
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
        if (track === 'romance' && ch != null ? (e.chapter != null && e.chapter <= ch) : (yr != null && e.year != null && e.year <= yr)) host = e;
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
  const timeLabel = T => (T.year ? eraLabel(T.year, T.eraKo) + (T.month ? ` ${T.month}월` : T.season ? ' ' + T.season : '') : '시점 미상');

  function fold(track, T) {
    const { evs, extra } = tracks[track];
    const { st, anchor } = statuses(track, T);
    const ctrl = new Map(), offices = [], stations = new Map(), rels = [], dead = new Map(), ended = new Map(), areaSnap = new Map();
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
      if (loc.lv === 'city') {
        ctrl.set('C:' + loc.city, f);
        // 군의 중심 성이 넘어가면 그 군의 옛 주인 기록은 지운다
        const c = geo.cityByName.get(loc.city), r = loc.region != null ? ctrl.get('R:' + loc.region) : null;
        if (r && c && c.rank <= 2 && r.fac.key !== fac.key && r.ord < ord) ctrl.delete('R:' + loc.region);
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
        if (k === 'service') for (let i = rels.length - 1; i >= 0; i--) if (rels[i].kind === 'service' && rels[i].a === c.subject) rels.splice(i, 1);
        rels.push({ kind: k, a: c.subject, b: c.object, loc: geo.locate(c.place), plc: c.place || '', ord, src, note: c.note || '' });
      } else if (k === 'state') {
        const o = String(c.object || '');
        if (/사망|전사|처형|병사|자결/.test(o)) tokens(c.subject).forEach(n => dead.set(n, { ord, src }));
        else if (/멸망|^항복$/.test(o)) tokens(c.subject).forEach(n => ended.set(n, { ord, src }));
        if (/천도/.test(o)) { const l = geo.locate(c.place) || geo.locate(o); if (l && l.city) hanCourt = l.city; }
        if (/황제로 즉위|건국|황제국 선포/.test(o)) { const fk = factionOf(c.subject).def || factionOf(o).def; const l = geo.locate(c.place); if (fk && l && l.city) courts.set(fk.key, l.city); }
      }
    };
    const mNow = T.month || ({ 봄: 2, 여름: 5, 가을: 8, 겨울: 11 })[T.season] || 0;
    const supp = track === 'history' && T.year ? SUPP.filter(x => T.year > x.y || (T.year === x.y && mNow >= x.m)) : [];
    let prevOrd = 0;
    const suppR = track === 'romance' ? SUPP_R.slice() : [];
    const applySupp = x => setCtrl(geo.locate(x.place), x.who, prevOrd + 0.7, { id: 'supp-' + (x.y || 'r' + x.ch) + '-' + x.place, name: '보충 기록(확장에 넣은 큰 흐름)', when: x.y ? x.y + '년' : '제' + x.ch + '회', year: x.y || null, chapter: x.ch || null, sources: [{ title: x.src, locator: x.loc || '' }], supp: true }, x.note, '보충');
    for (const ev of evs) {
      if (st.get(ev.id) !== 'past') continue;
      while (supp.length && (supp[0].y < ev.year || (supp[0].y === ev.year && ev.month != null && supp[0].m < ev.month))) applySupp(supp.shift());
      while (suppR.length && ev.chapter != null && suppR[0].ch < ev.chapter) applySupp(suppR.shift());
      lastPast = ev;
      const ord = ev.recordOrder; prevOrd = ord;
      // 패해서 달아나거나 남에게 의탁한 사람은 그 전에 쥐고 있던 거점·주둔 기록을 내려놓는다
      const fled = new Set();
      const fm = /^.*(?:^| )([가-힣]{2,4})[이가] (?:[^ ]+ )*?(?:의탁하|달아나|귀순)/.exec(ev.name || '');
      if (fm) fled.add(fm[1]);
      (ev.changes || []).forEach(c => { if ((c.kind === 'cooperation' || c.kind === 'service') && /패한 뒤|패해 의탁|패한 [가-힣]+[을를] [가-힣]+[이가] 받아들/.test(c.note || '')) tokens(c.subject).forEach(n => fled.add(n)); });
      fled.forEach(n => {
        for (const [k, g] of [...ctrl]) if (g.ord < ord && tokens(g.holder).includes(n)) ctrl.delete(k);
        const s = stations.get(n); if (s && s.ord < ord) stations.delete(n);
      });
      (ev.changes || []).forEach(c => applyChange(c, ord, srcOf(ev)));
      for (const m of extra.get(ev.id) || []) {
        const src = srcOf(ev, m);
        for (const r of m.data.regions || []) {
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
    const isDead = n => dead.has(n) || ended.has(n) || (PERSON_END[n] != null && year > PERSON_END[n]);
    const gone = n => { const x = dead.get(n) || ended.get(n); return !!x || (PERSON_END[n] != null && year > PERSON_END[n]); };
    const stale = f => {
      const d = f.fac.def;
      if (d && d.end != null && year > d.end) return true;
      // 손견의 장사처럼 뒤를 이은 사람이 물려받지 못한 자리
      if (f.loc.lv !== 'area' && /^손견$/.test(f.holder) && year > PERSON_END['손견']) return true;
      if (d && d.label) return false;
      const tk = tokens(f.holder);
      return tk.length > 0 && tk.every(n => { const x = dead.get(n) || ended.get(n); return (x && x.ord > f.ord) || (PERSON_END[n] != null && year > PERSON_END[n]); });
    };
    const yLab = year === 200 && (dead.has('손책') || mNow >= 5) ? 201 : year;
    const nameOf = f => (f.fac.def && f.fac.def.label ? f.fac.def.label(yLab, f.holder) : f.holder);
    const recent = f => (track === 'history' ? (f.src.year == null || year - f.src.year <= 2) : (lastPast && f.src.chapter != null ? lastPast.chapter - f.src.chapter <= 8 : true));

    // 촉한 → 위(263), 위 → 서진(265), 오 → 서진(280): 망한 나라의 땅은 이듬해부터 이어받은 쪽 것으로 본다
    const SUCC = { 유비: ['조조', 263], 조조: ['서진', 265], 손씨: ['서진', 280] };
    const inherit = f => {
      let g = f;
      for (let i = 0; i < 3; i++) {
        const sc = g.fac.def && SUCC[g.fac.key];
        if (!sc || year <= sc[1]) break;
        const def = FACS.find(d => d.key === sc[0]);
        g = { ...g, fac: { key: def.key, def }, holder: def.key === '서진' ? '서진' : '위', inherited: true };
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
      if (fac.def) { factions[fac.key] = { name: fac.def.label ? fac.def.label(yLab, nm) : nm, hue: fac.def.hue }; usedHue.add(fac.def.hue); }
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
      const groups = [...byFac.values()].sort((x, y) => y.top - x.top || y.n - x.n);
      // 관직만 확인되는 경우(실제 장악 기록 없음)
      const offs = offices.filter(o => o.loc && o.loc.areas[0] === a && !isDead(o.name) && !(factionOf(o.name).def && factionOf(o.name).def.end != null && year > factionOf(o.name).def.end));
      let nominal = null;
      if (!groups.length) { const o = offices.filter(x => x.loc && x.loc.lv === 'area' && x.loc.areas.includes(a) && !isDead(x.name) && !(factionOf(x.name).def && factionOf(x.name).def.end != null && year > factionOf(x.name).def.end) && /목|자사|감독|도독/.test(x.title || '')).sort((x, y) => y.ord - x.ord)[0]; if (o) nominal = o; }
      const holders = groups.map(g => ({ f: useFac(g.fac, g.name), name: g.name, facts: g.facts }));
      if (nominal) holders.push({ f: useFac(factionOf(nominal.name), nominal.name), name: nominal.name, nominal: true, facts: [] });
      // 상세 지도용 색
      if (holders.length) {
        const p = holders[0];
        if (p.nominal) rs.forEach(r => { hatch[r] = p.f; });
        else if (p.facts.some(f => f.loc.lv === 'area')) rs.forEach(r => { fills[r] = { f: p.f, lv: 'light' }; });
        else if (groups.length === 1) rs.forEach(r => { fills[r] = { f: p.f, lv: 'light' }; });
        live.forEach(f => {
          const k = useFac(f.fac);
          if (f.loc.lv === 'region') fills[f.loc.region] = { f: k, lv: 'solid' };
          if (f.loc.lv === 'city') { mark(f.loc.city, k, 'hold'); if (groups.length > 1) fills[f.loc.region] = { f: k, lv: 'light' }; }
        });
      }
      const sts = [...stations.values()].filter(s => s.loc && s.loc.areas[0] === a && !isDead(s.name) && recentStation(s) && !movedOn(s)).map(s => (s.fac.def ? s : { ...s, fac: lordFac(s.name) }));
      sts.forEach(s => { if (s.loc.city) mark(s.loc.city, useFac(s.fac, s.name), 'station'); else useFac(s.fac, s.name); });
      const ovList = holders.map(h => ({ f: h.f, name: h.name }));
      sts.forEach(s => { if (ovList.length < 3 && !ovList.some(x => x.f === s.fac.key)) ovList.push({ f: s.fac.key, name: s.name, st: true }); });
      if (ovList.length) ovAreas[a] = ovList;
      view.areas[a] = { holders, lost, offs, sts, snap: areaSnap.get(a) || null, groups };
    }
    function recentStation(s) { return track === 'history' ? (s.src.year == null || year - s.src.year <= 4) : (!lastPast || lastPast.chapter == null || s.src.chapter == null || lastPast.chapter - s.src.chapter <= 12); }
    // 잠시 머문 곳: 그 사람이 나중에 다른 성의 주인으로 기록되면 옛 주둔 표시는 뺀다
    function movedOn(s) { for (const f of ctrl.values()) if (f.ord > s.ord && f.loc.lv === 'city' && f.loc.city !== s.loc.city && tokens(f.holder).includes(s.name)) return true; return false; }
    // 남는 색 배정
    needFree.forEach(k => { const h = FREE_HUES.find(x => !usedHue.has(x)) || 'gray'; usedHue.add(h); factions[k].hue = h; });

    // 조정
    const courtCities = [];
    if (year && year <= 220 && !(year === 220 && courts.has('조조'))) courtCities.push(hanCourt);
    const defCourt = { 조조: [220, 265, '낙양'], 유비: [221, 263, '성도'], 손씨: [229, 280, '건업'], 서진: [265, 999, '낙양'] };
    for (const [k, [a, b, c]] of Object.entries(defCourt)) if (courts.has(k) ? year <= b : (year > a && year <= b)) courtCities.push(courts.get(k) || c);
    const courtAreas = uniq(courtCities.map(c => { const l = geo.locate(c); return l ? l.areas[0] : null; }).filter(Boolean));

    view.factions = factions;
    view.ov = { factions, areas: ovAreas, courts: courtAreas, here: T.here || null };
    view.detail = { factions, fills, hatch, cities: cityMarks, courtCities };
    view.maybe = evs.filter(e => st.get(e.id) === 'maybe');
    view.next = evs.find(e => st.get(e.id) === 'future') || null;
    view.dead = dead; view.rels = rels; view.recent = recent; view.isDead = isDead; view.year = year; view.offices = offices;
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
    const primaryNow = A.holders[0] && !A.holders[0].nominal ? A.holders[0].f : null;
    const snap = A.snap;
    const snapValid = snap && (!primaryNow || A.groups.every(g => g.facts.every(f => f.ord <= snap.ord)) || snap.rows.some(r => r.region.controller && factionOf(r.region.controller).key === primaryNow));
    if (snapValid) {
      out.basis = snap.src.when;
      for (const row of snap.rows) {
        const r = row.region, co = r.cooperators || [];
        const b = { place: r.place, officers: [], deFacto: [], stationed: [], support: [], coop: [] };
        (r.officers || []).forEach(o => b.officers.push(person(o.name, { title: o.title || '', basis: o.basis || o.appointmentStatus || '', coop: coopOf(o.name, co) })));
        (r.deFacto || []).forEach(d => { const n = typeof d === 'string' ? d : d.name; b.deFacto.push(person(n, { basis: typeof d === 'string' ? '' : d.basis || '', coop: coopOf(n, co) })); });
        const shown = new Set([...b.officers, ...b.deFacto].map(x => x.name));
        co.filter(c => !shown.has(c.withWhom)).forEach(c => b.coop.push({ a: c.name, b: c.withWhom, role: c.role || '' }));
        (r.stationed || []).forEach(s => b.stationed.push(person(s.name, { where: s.location || '', why: s.note || s.basis || '' })));
        (r.support || []).forEach(s => b.support.push({ who: s.group || s.name || '', whom: s.person || '', note: s.note || s.evidence || '' }));
        if (r.note) out.notes.push(r.note);
        (r.sources || []).forEach(s => out.sources.push(s));
        // 같은 권역 안에서 앞 칸과 내용이 겹치는 거점 칸(같은 실세·같은 주둔)은 따로 보이지 않는다
        const same = out.blocks.find(p => !b.officers.length && !b.coop.length && !b.support.length && b.deFacto.length > 0
          && b.deFacto.every(d => p.deFacto.some(x => x.name === d.name && !d.coop.length)) && b.stationed.every(s => p.stationed.some(x => x.name === s.name)));
        if (!same) out.blocks.push(b);
      }
      (snap.src.sources || []).forEach(s => out.sources.push(s));
    } else {
      const b = { place: '', officers: [], deFacto: [], stationed: [], support: [], coop: [] };
      const rels = view.rels.filter(r => r.loc && r.loc.areas.includes(a) && view.recent(r) && !view.isDead(r.a) && !tokens(r.b).every(view.isDead));
      const coopFor = n => rels.filter(r => r.kind === 'cooperation' && (r.b === n || r.a === n)).map(r => ({ name: r.b === n ? r.a : r.b, role: r.note, when: r.src.year }));
      A.offs.slice().sort((x, y) => y.ord - x.ord).slice(0, 4).forEach(o => b.officers.push(person(o.name, { title: o.title + (o.loc.lv !== 'area' ? ` · ${o.plc}` : ''), basis: o.note, when: o.src.year, coop: coopFor(o.name) })));
      A.holders.filter(h => !h.nominal).forEach(h => {
        const where = uniq(h.facts.map(f => (f.loc.lv === 'area' ? '' : f.loc.city || f.loc.region)).filter(Boolean));
        b.deFacto.push({ name: h.name, f: h.f, where: where.join('·'), when: h.facts[0].src.year, chapter: h.facts[0].src.chapter, basis: h.facts[0].scope || '', coop: coopFor(tokens(h.facts[0].holder)[0]) });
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

  /** 인물: 그 시점의 휘하·지지 세력 */
  function personInfo(view, name) {
    const { track, year, lastPast } = view;
    const fit = cards.filter(c => c.track === track && c.person === name && (track === 'history' ? (c.year != null && c.year <= year) : (lastPast && (c.chapter != null ? c.chapter <= lastPast.chapter : c.year != null && c.year <= year))));
    fit.sort((x, y) => (track === 'history' ? y.year - x.year : (y.chapter || 0) - (x.chapter || 0)));
    let card = fit[0] || null;
    const alive = n => !view.dead.has(n);
    // 이 시점에 붙은 상세 기록(그 인물 항목)이 인물 카드보다 새것이면 상세 기록을 기준으로 삼는다
    let pdBest = null;
    for (const A of Object.values(view.areas)) {
      if (!A.snap) continue;
      const m = A.snap.src.id && mapsById.get(A.snap.src.id);
      for (const pd of (m && m.data.peopleDetails) || []) if (pd.person === name && (!pdBest || A.snap.ord > pdBest.ord)) pdBest = { pd, ord: A.snap.ord, src: A.snap.src };
    }
    const newer = pdBest && (!card || (track === 'history' ? (pdBest.src.year || 0) > (card.year || 0) : (pdBest.src.chapter || 0) > (card.chapter || 0)));
    const older = newer ? card : null;
    if (newer) card = null;
    const out = { name, when: card ? card.when : '', subs: [], backers: [], coop: [], sources: card ? (card.sources || []).slice() : [], old: false, dead: view.dead.has(name) };
    if (card) {
      (card.subordinates || []).filter(x => alive(x.name)).forEach(x => out.subs.push({ name: x.name, role: x.role || '', note: x.note || '' }));
      (card.supporters || []).forEach(x => out.backers.push({ name: x.name, role: x.role || '', note: x.note || '' }));
      (card.cooperators || []).forEach(x => out.coop.push({ name: x.name, role: x.role || '', note: x.note || '' }));
      out.old = track === 'history' && card.year != null && year - card.year >= 3;
    }
    const have = new Set(out.subs.map(x => x.name));
    const haveB = new Set(out.backers.map(x => x.name));
    if (pdBest) {
      const pd = pdBest.pd;
      (pd.subordinates || []).forEach(x => { if (!have.has(x.name) && alive(x.name)) { have.add(x.name); out.subs.push({ name: x.name, role: x.role || '', note: x.note || '' }); } });
      (pd.support || []).forEach(x => { const g = x.group || x.name; if (g && !haveB.has(g)) { haveB.add(g); out.backers.push({ name: g, role: '', note: x.evidence || x.note || '' }); } });
      if (!out.when) out.when = pdBest.src.when;
      (pd.sources || []).forEach(s => out.sources.push(s));
      (pd.support || []).forEach(x => (x.sources || []).forEach(s => out.sources.push(s)));
    }
    const afterOld = r => !older || (track === 'history' ? (r.src.year || 0) > (older.year || 0) : (r.src.chapter || 0) > (older.chapter || 0));
    view.rels.filter(r => r.kind === 'service' && tokens(r.b).includes(name) && alive(r.a)).forEach(r => { if (!have.has(r.a)) { have.add(r.a); out.subs.push({ name: r.a, role: '', note: r.note, when: r.src.year, chapter: r.src.chapter, ev: r.src.name }); } });
    view.rels.filter(r => r.kind === 'support' && tokens(r.b).includes(name) && view.recent(r) && afterOld(r)).forEach(r => { if (![...haveB].some(h => h.includes(r.a) || r.a.includes(h))) { haveB.add(r.a); out.backers.push({ name: r.a, role: '', note: r.note, when: r.src.year, ev: r.src.name }); } });
    out.sources = uniqSources(out.sources).slice(0, 5);
    return out;
  }

  /** 로그 글에서 '어느 사건 뒤'인지 짚을 단서를 찾는다(같은 계절 후보 사건만 대상). */
  function clueFor(view, text) {
    const t = String(text || '');
    if (!t) return null;
    const generic = /^(전투|사건|사망|즉위|천도|함락|대전|이후|직후|세력|장악|분할|합의|항복|귀환|패전|점령|임명)$/;
    for (const ev of view.maybe) {
      const words = String(ev.name || '').split(/[\s·,()]+/).filter(w => w.length >= 2 && !generic.test(w));
      const hans = [];
      words.forEach(w => { const l = geo.locate(w); if (l && l.city) { const c = geo.cityByName.get(l.city); if (c.hanja) { hans.push(c.hanja, simp(c.hanja)); (HAN_CITY_ALIAS[c.hanja] || []).forEach(x => hans.push(x, simp(x))); } } });
      const keys = uniq([...words.filter(w => geo.locate(w) || personNames.has(w)), ...hans]).filter(k => k.length >= 2 || HAN_RE.test(k));
      for (const k of keys) {
        const at = t.indexOf(k);
        if (at < 0) continue;
        const around = t.slice(at, at + k.length + 16);
        const after = /(뒤|후|이후|직후|끝난|끝나고|패한|之[后後]|以[后後]|过后|過後|战后|戰後|败后|敗後|一[战戰]之[后後]|[战戰][罢罷]|刚过|剛過)/.test(around);
        return { ev, word: k, after };
      }
    }
    return null;
  }

  const policies = list(pack.policies, 'policies');
  function findPolicies(text) {
    const t = String(text || '');
    return policies.filter(p => (p.keywords || []).some(k => k && t.includes(k)));
  }

  return { geo, tracks, statuses, fold, areaCard, personInfo, clueFor, findPolicies, timeLabel, eraLabel, eras, policies, people, personNames, rOfH, hOfR };
}
