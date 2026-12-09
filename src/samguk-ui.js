/* 삼국지 독해·형세도 — 화면
   · 대사 각주 [1][2] → 대사 풀이 창 (쉬운 풀이 · 추가 해설 · 책략 분석)
   · 추가 해설: 메시지 원문 전체를 읽고 인물별 해설 → 질문과 답 → 이 장면의 정책·책략 목록
   · 책략 분석: 내장 자료가 있으면 바로 열고, 없으면 한 번 확인한 뒤 모델이 분석
   · 형세도: 작중 로그 / 정사 / 연의, 큰 지도 → 지역 상세
   모델 호출은 사용자가 버튼을 눌렀을 때만 한다. 결과는 요청을 시작한 채팅·메시지·스와이프에만 붙인다. */

export function initSamguk(api, D, M, pack, lex) {
  const { H, CFG } = api;
  // 주둔 판정 모듈은 index.js가 다른 모듈처럼 버전을 붙여 불러서 넘겨준다(업데이트 뒤 예전 파일이 캐시에서 섞이지 않게)
  const resolveGarrisons = api.resolveGarrisons;
  const ctx = api.ctx;
  const map = pack.map || null;
  const atlas = map ? D.makeAtlas(pack, map) : null;
  const HAN_RE = /[㐀-鿿]/g;
  const short = (s, n) => { s = String(s || '').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, Number.isFinite(+v) ? +v : a));
  const arr = x => (Array.isArray(x) ? x : x ? [x] : []);
  const SYS_READ = '너는 삼국지 배경 이야기를 처음 읽는 독자를 돕는 독해 도우미다. 초등 고학년도 이해할 쉬운 한국어로, 반말 서술체(~다)로 쓴다. 주어진 글에 없는 사실을 지어내지 않는다. 요청한 형식만 출력한다.';
  const chatIdNow = () => { try { const c = ctx(); return String((c.getCurrentChatId && c.getCurrentChatId()) || ''); } catch { return ''; } };

  /* ───────── 원문 찾기: 화면의 번역문 ↔ 메시지 원문 ───────── */
  const evCache = new WeakMap();
  const msgOf = el => { const mes = el && el.closest ? el.closest('.mes[mesid]') : null; const id = mes ? mes.getAttribute('mesid') : null; return id == null ? null : { id: +id, msg: ctx().chat[id] }; };
  const BLOCKS = 'p,li,blockquote,h1,h2,h3,h4';
  // 본문이 아닌 것: 이 확장이 붙인 각주 번호, 코드, 그리고 봇이 그려 넣은 상태 위젯(끼워 넣은 화면·추적 표시줄)
  const SKIP = '.wx-fn,.wx-n,code,pre,.tm-un,script,style,textarea,iframe,button,.TH-render,[class*="tracker"]';
  const QCH = /[\s“”"「」『』]/g;
  /** 요소의 글자만 모은다. 용어 각주 번호 ‘(4)’나 대사 번호처럼 확장이 붙인 표시는 뺀다 */
  const plainText = el => {
    if (!el.querySelector(SKIP)) return el.textContent;
    const c = el.cloneNode(true);
    c.querySelectorAll(SKIP).forEach(x => x.remove());
    return c.textContent;
  };
  function sceneCache(root) {
    const m = msgOf(root);
    if (!m || !m.msg || typeof m.msg.mes !== 'string') return null;
    let c = evCache.get(root);
    if (!c || c.mes !== m.msg.mes) {
      const body = D.splitMessage(m.msg.mes).body;
      const han = (body.match(HAN_RE) || []).length;
      const paras = [];
      body.replace(/[^\n]+/g, (line, at) => { if (line.trim()) paras.push({ text: line.trim(), at }); return line; });
      // 한자가 몇 자 안 되는 짧은 원문(‘曹操说：“走官道。”’)도 원문으로 본다. 한국어 글에 한자 몇 자가 병기된 것은 비율로 가린다
      c = { mes: m.msg.mes, full: body, han: han >= 4 && han > body.replace(/\s/g, '').length * 0.3, paras, quotes: D.quotesOf(body), ko: null, at: 0, al: null };
      evCache.set(root, c);
    }
    return c;
  }
  /** 화면에 보이는 번역문을 글자 순서대로 모은다(각주 번호는 뺀다). 줄바꿈은 문단 경계와 <br> */
  function koScene(root, c, force) {
    const now = performance.now();
    if (!force && c.ko && now - c.at < 400) return c.ko;
    const nodes = [], qRange = new Map();
    let text = '', lastBlock = null;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: n => (n.nodeType === 3 ? NodeFilter.FILTER_ACCEPT : n.matches(SKIP) ? NodeFilter.FILTER_REJECT : n.tagName === 'BR' ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP),
    });
    while (w.nextNode()) {
      const n = w.currentNode;
      if (n.nodeType === 1) { if (text && !text.endsWith('\n')) text += '\n'; continue; }
      const b = n.parentElement.closest(BLOCKS) || root;
      if (lastBlock && b !== lastBlock && text && !text.endsWith('\n')) text += '\n';
      lastBlock = b;
      const qel = n.parentElement.closest('q');
      if (qel && root.contains(qel)) { const r = qRange.get(qel); if (r) r.b = text.length + n.nodeValue.length; else qRange.set(qel, { a: text.length, b: text.length + n.nodeValue.length }); }
      nodes.push({ n, a: text.length, b: text.length + n.nodeValue.length });
      text += n.nodeValue;
    }
    const clean = s => s.replace(/^[“"「『\s]+|[”"」』\s]+$/g, '');
    let quotes = [...qRange].filter(([, r]) => text.slice(r.a, r.b).trim().length >= 2).map(([el, r]) => ({ el, a: r.a, b: r.b, text: clean(text.slice(r.a, r.b)) }));
    // <q>로 감싸이지 않은 따옴표 대사도 함께 센다(<q>가 아예 없는 글, 앞 대사만 <q>이고 뒤 대사는 그냥 따옴표인 글)
    const loose = D.quotesOf(text).filter(x => x.text.length >= 2 && !quotes.some(q => x.at < q.b && x.end > q.a)).map(x => ({ el: null, a: x.at, b: x.end, text: x.text }));
    if (loose.length) quotes = [...quotes, ...loose].sort((x, y) => x.a - y.a);
    const lines = [];
    text.replace(/[^\n]+/g, (line, at) => { if (line.trim()) lines.push({ text: line.trim(), a: at, b: at + line.length }); return line; });
    c.ko = { text, nodes, quotes, lines };
    c.at = now;
    return c.ko;
  }
  /** 번역문의 대사·줄을 원문의 대사·문단에 잇는다. 번역에서 대사가 둘로 나뉘거나 따옴표 하나가 빠져도 나머지는 이어지게,
   *  길이·위치·사전 용어·병기 한자를 보고 순서대로 맞춘다. 믿기 어려운 자리는 sure:false 로 두고 후보를 남긴다. */
  function alignment(root) {
    const c = sceneCache(root);
    if (!c) return null;
    const ko = koScene(root, c);
    if (c.al && c.al.text === ko.text) return c.al;
    const KL = Math.max(1, ko.text.length), ZL = Math.max(1, c.full.length);
    const link = (A, B, tA, tB, pA, pB, nearA, nearB, sep) => {
      if (!A.length) return [];
      const s11 = (i, j) => D.pairScore(lex, tA(i), tB(j), pA(i), pB(j));
      const s21 = (i, j) => (nearA(i) ? D.pairScore(lex, tA(i) + ' ' + tA(i + 1), tB(j), pA(i), pB(j)) : -1);
      const s12 = (i, j) => (nearB(j) ? D.pairScore(lex, tA(i), tB(j) + tB(j + 1), pA(i), pB(j)) : -1);
      const mp = B.length ? D.alignSeq(A.length, B.length, s11, s21, s12) : new Array(A.length).fill(null);
      const equal = A.length === B.length && mp.every((x, i) => x && x.kind === '1:1' && x.j[0] === i);
      const near = (i, x) => {
        const mid = x ? x.j[0] : Math.round((i / Math.max(1, A.length - 1 || 1)) * (B.length - 1));
        return [...new Set([...(x ? x.j : []), mid, mid - 1, mid + 1])].filter(j => j >= 0 && j < B.length).slice(0, 3);
      };
      return mp.map((x, i) => {
        if (!x) return { j: [], orig: '', sure: false, s: 0, kind: '', cands: near(i, null) };
        const sure = x.kind === '1:1' ? (x.s >= 0.5 || (equal && x.s >= 0.3)) : x.s >= 0.5;
        return { j: x.j, orig: x.j.map(tB).join(sep), sure, s: x.s, kind: x.kind, cands: sure ? [] : near(i, x) };
      });
    };
    const kq = ko.quotes, zq = c.quotes, kl = ko.lines, zp = c.paras;
    const q = link(kq, zq, i => kq[i].text, j => zq[j].text, i => kq[i].a / KL, j => zq[j].at / ZL,
      i => kq[i + 1].a - kq[i].b <= 24 && !ko.text.slice(kq[i].b, kq[i + 1].a).includes('\n'),
      j => zq[j + 1].at - zq[j].end <= 16 && !c.full.slice(zq[j].end, zq[j + 1].at).includes('\n'), ' ');
    const l = link(kl, zp, i => kl[i].text, j => zp[j].text, i => kl[i].a / KL, j => zp[j].at / ZL, () => true, () => true, '\n');
    c.al = { text: ko.text, q, l };
    return c.al;
  }
  /** 화면의 한 지점(글자 노드·오프셋)이 모은 번역문의 몇 번째 글자인지 */
  function offsetOf(root, c, node, off) {
    const at = k => {
      if (node.nodeType === 3) { const e = k.nodes.find(x => x.n === node); return e ? e.a + Math.min(off || 0, node.nodeValue.length) : null; }
      const child = node.childNodes[off] || null;
      if (child) { const e = k.nodes.find(x => x.n === child || child.contains(x.n) || (child.compareDocumentPosition(x.n) & Node.DOCUMENT_POSITION_FOLLOWING)); if (e) return e.a; }
      const inside = k.nodes.filter(x => node.contains(x.n));
      return inside.length ? inside[inside.length - 1].b : null;
    };
    let v = at(c.ko || koScene(root, c));
    if (v == null) v = at(koScene(root, c, true));
    return v;
  }
  /** 원문 문단에서 대사(따옴표 안)를 뺀 지문 부분 */
  const narrOf = para => { let s = String(para || ''); for (const q of D.quotesOf(s).slice().sort((x, y) => y.at - x.at)) s = s.slice(0, q.at) + ' ' + s.slice(q.end); return s.replace(/[“”"「」『』]/g, ' ').trim(); };
  /** 본문 글자 하나가 놓인 대사·문단의 원문(확실할 때만)과 메시지 원문 전체. 자동 각주와 드래그가 같이 쓴다 */
  function evidence(root, node, at = 0) {
    const c = sceneCache(root);
    if (!c) return null;
    const out = { full: c.full, han: c.han, para: '', quote: '' };
    if (!c.han || !node) return out;
    try {
      const al = alignment(root);
      // at: 그 글자 노드 안에서의 자리. 한 문단(같은 글자 노드)에 같은 표기가 두 번 나와도 각각 제 대사의 원문을 본다
      const off = offsetOf(root, c, node, at);
      if (off == null) return out;
      const ko = c.ko;
      const qi = ko.quotes.findIndex(x => off >= x.a && off < x.b);
      if (qi >= 0 && al.q[qi] && al.q[qi].sure) { out.quote = al.q[qi].orig; out.koQuote = { text: ko.text.slice(ko.quotes[qi].a, ko.quotes[qi].b), at: off - ko.quotes[qi].a }; }
      const li = ko.lines.findIndex(x => off >= x.a && off <= x.b);
      if (li >= 0 && al.l[li] && al.l[li].sure) { out.para = al.l[li].orig; out.koPara = { text: ko.text.slice(ko.lines[li].a, ko.lines[li].b), at: off - ko.lines[li].a }; }
      // 지문(대사 밖)의 글자라면 그 문단 원문에서 대사를 뺀 지문 부분을 먼저 본다
      if (qi < 0 && out.para) out.quote = narrOf(out.para);
    } catch (e) { console.warn('[삼국지 독해] 원문 대조 실패', e); }
    return out;
  }
  /** 드래그로 고른 범위에 대응하는 원문을 찾는다.
   *  → { id, han, full, quote(그 대사의 원문), para(그 문단의 원문), seg(풀이에 쓸 원문 구간), sure, whole(대사 전체를 골랐는가), inQuote, koQuote, cands[] } */
  function selectionInfo(range) {
    try {
      const n0 = range.startContainer, e0 = n0.nodeType === 1 ? n0 : n0.parentElement;
      const root = e0 && e0.closest ? e0.closest('#chat .mes_text') : null;
      const m = root && msgOf(root), c = root && sceneCache(root);
      if (!m || !c) return null;
      const base = { id: m.id, han: c.han, full: c.full, quote: '', para: '', seg: '', sure: false, whole: false, inQuote: false, koQuote: '', cands: [] };
      const al = alignment(root);
      const a = offsetOf(root, c, n0, range.startOffset);
      let b = offsetOf(root, c, range.endContainer, range.endOffset);
      if (a == null) return base;
      if (b == null || b <= a) b = a + 1;
      const ko = c.ko;
      const qi = ko.quotes.map((x, i) => i).filter(i => ko.quotes[i].a < b && ko.quotes[i].b > a);
      const li = ko.lines.map((x, i) => i).filter(i => ko.lines[i].a < b && ko.lines[i].b > a);
      const inQuote = qi.length === 1 && a >= ko.quotes[qi[0]].a - 1 && b <= ko.quotes[qi[0]].b + 1;
      const kq = inQuote ? ko.quotes[qi[0]] : null, aq = inQuote ? al.q[qi[0]] : null;
      const picked = ko.text.slice(a, b).replace(QCH, '').length;
      const lineOrig = c.han && li.length && li.length <= 4 && li.every(i => al.l[i] && al.l[i].sure) ? [...new Set(li.flatMap(i => al.l[i].j))].map(j => c.paras[j].text).join('\n') : '';
      const quote = c.han && aq && aq.sure ? aq.orig : '';
      const seg = inQuote ? quote : lineOrig;
      let cands = [];
      if (c.han && !seg) {
        if (inQuote && aq) cands = aq.cands.map(j => c.quotes[j].text);
        else if (li.length && al.l[li[0]]) cands = (al.l[li[0]].sure ? al.l[li[0]].j : al.l[li[0]].cands).map(j => c.paras[j].text);
      }
      // after: 고른 글 바로 뒤의 글자 (‘관도(官道)’처럼 옆에 적힌 한자를 확인하는 데 쓴다)
      // koQ·koL: 그 대사·문단의 번역문과 그 안에서 고른 자리(같은 표기가 여러 번 나올 때 원문의 순서와 맞춘다)
      const one = li.length === 1 ? ko.lines[li[0]] : null;
      return { ...base, quote, para: lineOrig, seg, sure: !!seg, whole: !!kq && picked >= kq.text.replace(QCH, '').length * 0.85, inQuote, koQuote: kq ? kq.text : '', cands, after: ko.text.slice(b, b + 14).split('\n')[0],
        koQ: kq && quote ? { text: ko.text.slice(kq.a, kq.b), at: a - kq.a } : null, koL: one && lineOrig ? { text: ko.text.slice(one.a, one.b), at: a - one.a } : null,
        partial: !!(aq && aq.kind === '2:1'), narr: !qi.length && lineOrig ? narrOf(lineOrig) : '' };
    } catch (e) { console.warn('[삼국지 독해] 선택 범위의 원문 찾기 실패', e); return null; }
  }
  /** 본문에 끼워 넣은 화면(선택지·상태 화면을 그리는 iframe) 안에서 고른 글. 본문이 아니므로 대사·문단 자리는 없고,
   *  그 메시지의 선택지·상태 원문을 근거로 삼는다. 선택지 원문 줄 가운데 고른 글이 든 줄과 잘 맞는 줄을 찾고, 확실하지 않으면 후보로 남긴다.
   *  block: 고른 글이 들어 있는 줄(칸)의 글 */
  function frameSelection(id, text, block, ftext, row) {
    try {
      const m = (ctx().chat || [])[id];
      if (!m || typeof m.mes !== 'string') return null;
      const sp = D.splitMessage(m.mes);
      const raw = [sp.choices, sp.status].filter(Boolean).join('\n');
      const han = (raw.match(HAN_RE) || []).length >= 4;
      const base = { id, han, full: raw, quote: '', para: '', seg: '', sure: false, whole: false, inQuote: false, koQuote: '', cands: [], after: '', frame: true };
      const hanLines = (s, min) => [...new Set(String(s || '').split('\n').map(x => x.trim()).filter(x => (x.match(HAN_RE) || []).length >= min))];
      const cLines = hanLines(sp.choices, 4);
      // 상태창 원문은 한 줄에 여러 칸이 붙어 있곤 하다(◆era: 建安二年◆season: 春◆seat: …). 칸마다 나누어 견준다
      // 값이 한자 한 글자인 칸(season: 春)도 후보로 둔다
      const sLines = hanLines(sp.status.replace(/[◆◇■□▪●•｜|]+/g, '\n'), 1);
      // 고른 글이 든 칸이 선택지 칸인지 상태창 칸인지: 칸 전체의 글을 두 원문과 견주어 더 잘 맞는 쪽으로 본다.
      // 상태창에서 고른 글에 행동 선택지를 원문 후보로 내밀지 않는다
      // inner: 고른 글이 든 가장 안쪽 칸. one: 그 칸을 감싼 줄(선택지의 번호·꼬리표가 형제로 나뉘어 있을 때 그것까지 든 한 줄).
      // 감싼 줄이 안쪽 칸보다 훨씬 길면 여러 칸이 묶인 것(상태창 전체)이므로 쓰지 않는다 — 길이가 우연히 긴 선택지 줄과 맞아떨어진다
      const inner = String(block || text || '').replace(/\s+/g, ' ').trim(), outer = String(row || '').replace(/\s+/g, ' ').trim();
      const one = outer && outer.length <= inner.length + 24 ? outer : inner;
      const fit = z => Math.max(D.pairScore(lex, inner, z, 0, 0), one !== inner ? D.pairScore(lex, one, z, 0, 0) : 0);
      const tagsOf = z => z.match(/[가-힣]{2,}/g) || [];
      let lines = cLines.length ? cLines : sLines, isChoice = !!cLines.length;
      if (cLines.length && sLines.length) {
        const all = String(ftext || block || text || '').replace(/\s+/g, ' ').trim();
        const best = ls => Math.max(0, ...ls.map(fit));
        // 선택지 화면에는 줄마다 붙은 꼬리표([대화 對話] 등)가 대부분 그대로 보인다. 한두 낱말이 우연히 겹친 것으로는 치지 않는다
        const tagHit = cLines.filter(z => tagsOf(z).some(t => all.includes(t))).length >= Math.max(2, Math.ceil(cLines.length / 2));
        if (tagHit) {
          // 꼬리표가 보이는 화면: 고른 줄의 머리에 꼬리표가 있으면 선택지다. 없으면(상태와 선택지를 한 화면에 그리는 카드의 상태 칸) 뚜렷이 더 잘 맞을 때만 선택지로 본다
          const rowTag = cLines.some(z => tagsOf(z).some(t => { const i = one.indexOf(t); return i >= 0 && i < 16; }));
          isChoice = rowTag || best(cLines) >= best(sLines) + 0.2;
        } else {
          // 꼬리표가 없는 화면: 화면 전체의 글을 원문 덩어리 전체와 견주어 본 쪽에 조금 더 무게를 둔다(한 줄씩만 견주면 긴 선택지 줄이 길이로 이기기 쉽다)
          const joined = ls => D.pairScore(lex, all, ls.join('，'), 0, 0);
          const lean = joined(cLines) > joined(sLines) ? 'c' : 's';
          isChoice = best(cLines) + (lean === 'c' ? 0.15 : 0) >= best(sLines) + (lean === 's' ? 0.15 : 0);
        }
        lines = isChoice ? cLines : sLines;
      }
      if (!han || !lines.length) return base;
      const ko = one;
      // 줄 머리의 꼬리표(예: [대화 對話])처럼 번역문에 글자 그대로 남는 말이 한 줄에만 있으면 그 줄이다
      const tags = lines.map(z => (z.match(/[가-힣]{2,}/g) || []).filter(t => ko.includes(t)));
      const tagged = tags.map((t, j) => (t.length ? j : -1)).filter(j => j >= 0);
      const scored = lines.map((z, j) => ({ z, s: fit(z) + (tagged.length === 1 && tagged[0] === j ? 0.5 : 0) })).sort((a, b) => b.s - a.s);
      const top = scored[0], next = scored[1];
      // 고른 글이 그 줄의 대부분이면 통째로 고른 것으로 본다
      const whole = String(text || '').replace(/\s+/g, '').length >= inner.replace(/\s+/g, '').length * 0.7;
      if (top.s >= 0.55 && (!next || top.s - next.s >= 0.12)) return { ...base, para: top.z, seg: top.z, sure: true, whole, partial: !whole };
      return { ...base, cands: scored.slice(0, 6).map(x => x.z) };
    } catch (e) { console.warn('[삼국지 독해] 선택지 원문 찾기 실패', e); return null; }
  }
  /** 고른 글이 낱말인지 문장(짧은 대사 포함)인지. 글자 수가 아니라 생김새로 가른다 */
  function selectionKind(text, info) {
    const t = String(text || '').trim();
    if (t.length > 20) return 'sentence';
    const words = t.replace(/[“”"「」『』'‘’]/g, ' ').trim().split(/\s+/).filter(Boolean);
    if (/[.!?…。！？]/.test(t) && (words.length >= 2 || t.length >= 6)) return 'sentence';
    if (info && info.whole && words.length >= 2) return 'sentence';
    const last = (words[words.length - 1] || '').replace(/[^가-힣]/g, '');
    if (words.length >= 2 && /(다|요|까|라|자|지|네|군|구나|오|소|죠|냐|니|어|아|게|세|마|렴|걸|데|군요|라고)$/.test(last)) return 'sentence';
    return 'word';
  }

  /* ───────── 대사 각주 ───────── */
  const mkSup = () => { const s = document.createElement('sup'); s.className = 'tm-un'; s.setAttribute('role', 'button'); s.tabIndex = 0; return s; };
  const setSup = (s, i, text) => {
    if (s.dataset.u !== String(i)) { s.dataset.u = String(i); s.dataset.n = `[${i + 1}]`; s.setAttribute('aria-label', `대사 ${i + 1} 풀이`); }
    s._tmText = text;
  };
  const strip = (root = document) => root.querySelectorAll('.tm-un').forEach(x => x.remove());
  /** <q>와 이 확장이 붙인 표시를 뺀 나머지 글자(그냥 따옴표로 적힌 대사가 더 있는지 볼 때 쓴다) */
  const looseText = el => { const c = el.cloneNode(true); c.querySelectorAll('q,' + SKIP).forEach(x => x.remove()); return c.textContent; };
  function decorate(el) {
    if (!CFG.ON || CFG.UTTER === false) { if (el.querySelector('.tm-un')) strip(el); return; }
    const qs = [...el.querySelectorAll('q')].filter(q => !q.closest(SKIP) && plainText(q).trim().length >= 2);
    // 앞 대사는 <q>, 뒤 대사는 그냥 따옴표로 그려진 글: 둘을 글에 나온 순서대로 함께 센다
    if (qs.length && /[“"「『]/.test(looseText(el))) {
      const nodes = [], span = new Map();
      let text = '', lastBlock = null;
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: n => (n.parentElement && !n.parentElement.closest(SKIP) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
      while (w.nextNode()) {
        const n = w.currentNode, b = n.parentElement.closest(BLOCKS) || el;
        if (lastBlock && b !== lastBlock) text += '\n';
        lastBlock = b;
        const q = n.parentElement.closest('q');
        if (q && qs.includes(q)) { const r = span.get(q); if (r) r.b = text.length + n.nodeValue.length; else span.set(q, { a: text.length, b: text.length + n.nodeValue.length }); }
        nodes.push({ n, a: text.length, b: text.length + n.nodeValue.length });
        text += n.nodeValue;
      }
      const inQ = [...span.values()];
      const loose = D.quotesOf(text).filter(x => x.text.length >= 2 && !inQ.some(r => x.at < r.b && x.end > r.a));
      if (loose.length) {
        const items = [...qs.filter(q => span.has(q)).map(q => ({ q, a: span.get(q).a, text: plainText(q).trim().replace(/^[“"「『]|[”"」』]$/g, '').trim() })), ...loose.map(x => ({ a: x.at, end: x.end, text: x.text }))].sort((x, y) => x.a - y.a);
        const sig = 'm' + text.length + ':' + items.map(x => (x.q ? 'q' + x.a : x.end)).join(',');
        const have = el.querySelectorAll('.tm-un');
        if (el.dataset.tmUsig === sig && have.length === items.length) { have.forEach((s, i) => { s._tmText = items[i].text; }); return; }
        have.forEach(x => x.remove());
        el.dataset.tmUsig = sig;
        for (let i = items.length - 1; i >= 0; i--) {
          const it = items[i], s = mkSup();
          setSup(s, i, it.text);
          if (it.q) { it.q.after(s); continue; }
          const hit = nodes.find(x => it.end > x.a && it.end <= x.b);
          if (!hit) continue;
          const off = it.end - hit.a;
          if (off >= hit.n.nodeValue.length) hit.n.after(s); else hit.n.splitText(off).before(s);
        }
        return;
      }
    }
    if (qs.length) {
      const keep = new Set();
      qs.forEach((q, i) => {
        let s = q.nextSibling;
        if (!(s && s.nodeType === 1 && s.classList.contains('tm-un'))) { s = mkSup(); q.after(s); }
        setSup(s, i, plainText(q).trim().replace(/^[“"「『]|[”"」』]$/g, '').trim());
        keep.add(s);
      });
      el.querySelectorAll('.tm-un').forEach(x => { if (!keep.has(x)) x.remove(); });
      delete el.dataset.tmUsig;
      return;
    }
    // <q>가 없으면 따옴표 글자로 찾는다
    const nodes = [];
    let text = '', lastBlock = null;
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: n => (n.parentElement && !n.parentElement.closest(SKIP) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
    while (w.nextNode()) {
      const n = w.currentNode, b = n.parentElement.closest(BLOCKS) || el;
      if (lastBlock && b !== lastBlock) text += '\n';
      lastBlock = b;
      nodes.push({ n, a: text.length, b: text.length + n.nodeValue.length });
      text += n.nodeValue;
    }
    const found = D.quotesOf(text).filter(x => x.text.length >= 2);
    const sig = text.length + ':' + found.map(x => x.end).join(',');
    const have = el.querySelectorAll('.tm-un');
    if (el.dataset.tmUsig === sig && have.length === found.length) { have.forEach((s, i) => { s._tmText = found[i].text; }); return; }
    have.forEach(x => x.remove());
    el.dataset.tmUsig = sig;
    for (let i = found.length - 1; i >= 0; i--) {
      const end = found[i].end, hit = nodes.find(x => end > x.a && end <= x.b);
      if (!hit) continue;
      const s = mkSup(), off = end - hit.a;
      setSup(s, i, found[i].text);
      if (off >= hit.n.nodeValue.length) hit.n.after(s); else hit.n.splitText(off).before(s);
    }
  }

  /* ───────── 풀이 창 ───────── */
  const panel = document.createElement('div');
  panel.id = 'tm-panel';
  panel.innerHTML = '<div class="tm-ph"><b class="tm-pt"></b><button type="button" class="tm-px" aria-label="닫기"><i class="fa-solid fa-xmark"></i></button></div><div class="tm-pb"></div>';
  document.body.append(panel);
  const pTitle = panel.querySelector('.tm-pt'), pBody = panel.querySelector('.tm-pb');
  const openPanel = (title, html) => {
    const ref = document.querySelector('#chat .mes_text');
    const px = ref ? parseFloat(getComputedStyle(ref).fontSize) : NaN;
    if (Number.isFinite(px) && px > 6) panel.style.fontSize = px + 'px';
    pTitle.textContent = title;
    pBody.innerHTML = html;
    pBody.scrollTop = 0;
    panel.classList.add('show');
    dropOutsideSelection(panel);
  };
  /** 창이 열릴 때, 창 밖(채팅)에 남아 있는 선택을 푼다. 폰에서는 선택 손잡이가 창 위에 그려져 글을 가린다 */
  function dropOutsideSelection(box) {
    try {
      const s = window.getSelection();
      if (!s || !s.rangeCount || s.isCollapsed) return;
      const n = s.getRangeAt(0).commonAncestorContainer;
      if (!box.contains(n)) s.removeAllRanges();
    } catch {}
  }
  const closePanel = () => panel.classList.remove('show');
  panel.querySelector('.tm-px').onclick = closePanel;

  /* ───────── 모델 호출 (연결 확인 → 요청 → 실패 안내) ───────── */
  const connName = conn => api.connLabel(conn ? conn.profile : CFG.PROFILE);
  let ownCalls = 0; // 이 확장이 보낸 분석 요청은 ‘마지막 RP 요청’으로 잡지 않는다
  /* 응답이 끝까지 왔는지 알아채기: 서버는 ‘한도에 걸려 끊겼다’는 표시를 돌려주지 않는 경우가 많다(생각하는 모델이 특히 그렇다).
     그래서 답 끝에 마침 표시를 적게 하고, 표시가 없으면 글·JSON의 생김새로 끊겼는지 가린다. */
  const END_NOTE = '\n\n답을 모두 쓴 뒤 마지막 줄에 [끝] 이라고만 적는다.';
  const END_RE = /\s*[\[［【]\s*끝\s*[\]］】]\s*$/;
  /** → { text, done } done: 모델이 마침 표시까지 적었는가 */
  async function callModel(sys, prompt, maxTokens, conn, effort) {
    ownCalls++;
    try {
      const reply = await api.ask(sys, prompt + END_NOTE, { maxTokens, profile: conn ? conn.profile : CFG.PROFILE, effort });
      let s = String(reply || '').replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '').trim();
      const done = END_RE.test(s) || END_RE.test(s.replace(/\s*```\s*$/, ''));
      s = s.replace(/\s*```\s*$/, m => (END_RE.test(s.slice(0, s.length - m.length)) ? '' : m)).replace(END_RE, '').trim();
      if (!s) throw new Error('빈 응답');
      return { text: s, done };
    } finally { ownCalls--; }
  }
  /** → { d, whole } whole: JSON이 끝까지 닫혀 있는가. 중간에 끊긴 JSON은 읽을 수 있는 데까지만 건진다(whole:false) */
  function readJson(reply) {
    const s = String(reply || '').replace(/```(?:json)?/gi, '').trim();
    const a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a >= 0 && b > a) { try { return { d: JSON.parse(s.slice(a, b + 1)), whole: true }; } catch {} }
    if (a >= 0) {
      try { const d = api.loose ? api.loose(s.slice(a)) : null; if (d && typeof d === 'object' && !Array.isArray(d) && Object.keys(d).length) return { d, whole: false }; } catch {}
    }
    return { d: null, whole: false };
  }
  const cutError = () => new Error('응답이 중간에 끊겼습니다 (truncated)');
  /** 글로 된 답이 문장 끝에서 끝났는가 */
  const endsClean = s => /[.!?…。！？~”"’'」』)\]]\s*$/.test(String(s || '').trim());
  /** 실패 안내: 원인, 사용한 연결, 그리고 그 자리에서 최대 토큰을 바꿔 다시 시도하는 칸 */
  function failHtml(err, conn, withRetry) {
    const f = api.failInfo(err);
    return `<div class="tm-err">실패 · ${H(f.text)}` + (f.raw ? `<small class="tm-raw">${H(short(f.raw, 260))}</small>` : '') +
      `<small>사용한 연결: ${H(connName(conn))}. 다른 모델로 대신 보내지 않았어요.</small>` +
      (withRetry ? `<div class="tm-tok"><label>응답 최대 토큰 <input type="number" inputmode="numeric" min="256" max="200000" value="${f.limit || CFG.MAX_TOKENS || ''}" placeholder="자동"></label><button type="button" class="tm-btn" data-tok="1">저장하고 다시 시도</button></div><small>${H(f.hint)}</small>` : '') + '</div>';
  }
  function failBox(box, err, conn, retry) {
    box.innerHTML = failHtml(err, conn, !!retry);
    const b = retry && box.querySelector('[data-tok]');
    if (b) b.onclick = () => { const v = parseInt(box.querySelector('.tm-tok input').value, 10); api.setMaxTokens(Number.isFinite(v) && v > 0 ? v : 0); retry(); };
  }
  /** 끊긴 답에서 건진 부분은 보여 주되, 그 아래에 끊겼다는 것과 한도를 올려 다시 받는 칸을 붙인다 */
  function cutBox(box, conn, retry, lead) {
    const d = document.createElement('div');
    box.append(d);
    failBox(d, cutError(), conn, retry);
    const e = d.querySelector('.tm-err');
    if (e) { e.classList.add('tm-cut'); e.insertAdjacentHTML('afterbegin', `<b>${H(lead)}</b>`); }
  }

  /** 확인창에서 취소했을 때: 부르지 않았다고 알린다. keep이면 이미 보이던 결과는 그대로 두고 그 아래에 한 줄만 붙인다 */
  function cancelled(box, retry, keep) {
    box.querySelectorAll('.tm-cancel').forEach(x => x.remove());
    const d = document.createElement('div');
    d.className = 'tm-note tm-cancel';
    d.innerHTML = '취소했어요.' + (keep ? '' : ' <button type="button" class="tm-link">다시 묻기</button>');
    if (keep) box.append(d); else { box.innerHTML = ''; box.append(d); d.querySelector('button').onclick = retry; }
    try { d.scrollIntoView({ block: 'nearest' }); } catch {}
  }

  /* ───────── 결과를 붙일 자리: 요청을 시작한 채팅·메시지·스와이프 ───────── */
  function bindOf(id) {
    const msg = (ctx().chat || [])[id];
    return msg && typeof msg.mes === 'string' ? { chatId: chatIdNow(), id, msg, swipe: msg.swipe_id ?? 0, mes: msg.mes } : null;
  }
  /** 그 채팅의 그 메시지가 지금도 같은 자리에 같은 글로 있는가 (다른 채팅으로 옮겼거나, 스와이프·수정으로 글이 바뀌었으면 거짓) */
  const bindLive = b => !!b && chatIdNow() === b.chatId && (ctx().chat || [])[b.id] === b.msg && (b.msg.swipe_id ?? 0) === b.swipe && b.msg.mes === b.mes;
  /** 기다리는 사이 그 메시지가 바뀌었으면(스와이프·수정) 받은 답을 그 화면에 그리지 않는다 */
  const bindGone = (b, box) => { if (!b || bindLive(b)) return false; if (box && box.isConnected) box.innerHTML = '<div class="tm-note">그사이 메시지가 바뀌어 답을 붙이지 않았어요.</div>'; return true; };
  const memo = new Map(); // 채팅|메시지|열쇠 → 결과. 응답이 왔을 때 다른 채팅에 있어도 요청한 채팅의 것으로 기억한다
  const mkey = (b, key) => b.chatId + '\u0001' + b.id + '\u0001' + key;
  // 응답이 왔을 때 다른 채팅에 있어서 메시지에 적지 못한 결과. 그 채팅으로 돌아오면 적는다.
  // 그 전에 새로고침해도 잃지 않게 이 브라우저에 함께 적어 둔다(채팅·메시지 번호·스와이프·글의 서명으로만 찾는다)
  const OWED_KEY = 'tm_samguk_owed';
  const owed = new Map();
  try { for (const o of JSON.parse(localStorage.getItem(OWED_KEY) || '[]')) if (o && o.chatId && o.key) owed.set(o.chatId + '\u0001' + o.id + '\u0001' + o.key, o); } catch {}
  const saveOwed = () => { try { localStorage.setItem(OWED_KEY, JSON.stringify([...owed.values()].slice(-20))); } catch { try { localStorage.removeItem(OWED_KEY); } catch {} } };
  // 같은 브라우저의 다른 탭과 결과를 나눈다(같은 요청을 두 탭이 함께 승인해도 한 번만 보낸다)
  const TAB = Math.random().toString(36).slice(2);
  let chan = null;
  try { chan = new BroadcastChannel('tm_samguk'); } catch {}
  const waiters = new Map(); // 열쇠 → [{ ok, no }]
  const recent = new Map(); // 다른 탭이 방금 끝낸 요청의 답(열쇠를 다투는 짧은 사이에 도착한 답을 놓치지 않게 잠깐 둔다)
  if (chan) chan.onmessage = e => {
    const m = e.data || {};
    if (m.type === 'set' && m.k) {
      memo.set(m.k, m.val);
      // 이 탭에도 같은 메시지가 열려 있으면 화면의 메시지에 적어 둔다(저장은 답을 받은 탭이 한다)
      try { const msg = chatIdNow() === m.chatId ? (ctx().chat || [])[m.id] : null; if (msg && (msg.swipe_id ?? 0) === m.swipe && D.hash53(msg.mes) === m.h) { msg.extra = msg.extra || {}; (msg.extra.tm_samguk = msg.extra.tm_samguk || {})[m.key] = m.val; } } catch {}
    } else if (m.type === 'gone' && m.k) {
      const list = waiters.get(m.k) || []; waiters.delete(m.k);
      list.forEach(w => w.self && w.self());
    } else if ((m.type === 'done' || m.type === 'fail') && m.k) {
      if (m.type === 'done') { const r = { res: m.res }; recent.set(m.k, r); setTimeout(() => { if (recent.get(m.k) === r) recent.delete(m.k); }, 10000); }
      const list = waiters.get(m.k) || []; waiters.delete(m.k);
      list.forEach(w => (m.type === 'done' ? w.ok(m.res) : w.no(new Error(m.msg || '다른 탭의 요청이 실패했습니다'))));
    }
  };
  function cacheGet(b, key) {
    if (!b) return null;
    if (owed.size) flushOwed();
    const k = mkey(b, key);
    if (memo.has(k)) return memo.get(k);
    const box = b.msg.extra && b.msg.extra.tm_samguk;
    return (box && box[key]) || null;
  }
  function writeBox(m, key, val) {
    try {
      m.extra = m.extra || {};
      const box = m.extra.tm_samguk = m.extra.tm_samguk || {};
      const keys = Object.keys(box);
      if (keys.length >= 16 && !(key in box)) delete box[keys[0]];
      box[key] = val;
      const c = ctx();
      (c.saveChatDebounced || c.saveChat || (() => {})).call(c);
      return true;
    } catch (e) { console.warn('[삼국지 독해] 풀이 저장 실패', e); return false; }
  }
  function cacheSet(b, key, val) {
    if (!b) return false;
    const k = mkey(b, key);
    memo.set(k, val);
    try { if (chan) chan.postMessage({ type: 'set', k, key, val, chatId: b.chatId, id: b.id, swipe: b.swipe, h: D.hash53(b.mes) }); } catch {}
    // 지금 열린 채팅의 메시지에는 쓰지 않는다. 요청한 채팅으로 돌아오면 그때 적는다(새로고침 뒤에 같은 요청이 또 나가지 않게)
    if (!bindLive(b)) { owed.set(k, { chatId: b.chatId, id: b.id, swipe: b.swipe, h: D.hash53(b.mes), key, val }); if (owed.size > 60) owed.delete(owed.keys().next().value); saveOwed(); return false; }
    if (owed.delete(k)) saveOwed();
    return writeBox(b.msg, key, val);
  }
  /** 다른 채팅에 있는 동안 받아 둔 결과를 그 채팅의 메시지에 적는다. 같은 메시지·같은 스와이프·같은 글일 때만 */
  function flushOwed() {
    if (!owed.size) return;
    const id = chatIdNow(), chat = ctx().chat || [];
    let changed = false;
    for (const [k, o] of [...owed]) {
      if (o.chatId !== id) continue;
      const m = chat[o.id];
      if (!m || typeof m.mes !== 'string') { if (chat.length) { owed.delete(k); changed = true; } continue; }
      // 스와이프·수정으로 글이 달라져 있으면 그대로 둔다. 같은 스와이프로 돌아오면 그때 적는다
      if (D.hash53(m.mes) !== o.h || (m.swipe_id ?? 0) !== o.swipe) continue;
      owed.delete(k); changed = true;
      memo.set(k, o.val);
      writeBox(m, o.key, o.val);
    }
    if (changed) saveOwed();
  }
  /** 같은 채팅·메시지·열쇠의 요청이 이미 가고 있으면 새로 보내지 않고 그 답을 함께 기다린다(단추를 연달아 눌러도 요청은 한 번).
   *  다른 탭이 같은 요청을 먼저 보냈으면 그 탭의 답을 기다린다 */
  const flying = new Map();
  const fkey = (b, key) => (b ? mkey(b, key) : '\u0001' + key);
  const flyingOf = (b, key) => flying.get(fkey(b, key)) || null;
  // LOCK_MS: 열쇠가 살아 있다고 보는 시간. BEAT_MS: 보내는 탭이 열쇠 시각을 새로 적는 간격이자, 기다리는 탭이 열쇠를 다시 살피는 간격
  const LOCK = 'tm_samguk_lock:', LOCK_MS = 180000, BEAT_MS = 30000;
  const mine = new Set(); // 이 탭이 보내고 있는 요청의 열쇠
  const lockOf = k => { try { const o = JSON.parse(localStorage.getItem(LOCK + D.hash53(k)) || 'null'); return o && Date.now() - o.t < LOCK_MS ? o : null; } catch { return null; } };
  // 이 탭을 닫거나 새로고침하면, 이 탭의 답을 기다리던 다른 탭이 곧바로 직접 보내게 한다.
  // 그 사이 다른 탭이 잡은 열쇠는 건드리지 않는다(두 탭이 거의 동시에 승인해 이 탭이 물러나는 중일 때)
  window.addEventListener('pagehide', () => { for (const kk of mine) { try { const o = lockOf(kk); if (o && o.tab !== TAB) continue; localStorage.removeItem(LOCK + D.hash53(kk)); if (chan) chan.postMessage({ type: 'gone', k: kk }); } catch {} } });
  function fly(b, key, conn, run) {
    // 탭끼리 나누는 열쇠에는 연결 프로필도 넣는다(다른 프로필로 승인한 요청은 따로 보낸다)
    const k = fkey(b, key), kk = k + '\u0001' + ((conn && conn.profile) || ''), job = { conn, p: null }, lk = LOCK + D.hash53(kk);
    const own = async () => {
      // 보내는 동안 열쇠 시각을 새로 적는다. 답이 3분 넘게 걸려도, 이 탭이 살아 있는 한 기다리는 탭이 따로 보내지 않는다
      const beat = setInterval(() => { try { const o = lockOf(kk); if (!o || o.tab === TAB) localStorage.setItem(lk, JSON.stringify({ tab: TAB, t: Date.now() })); } catch {} }, BEAT_MS);
      try {
        const res = await run();
        try { if (chan) chan.postMessage({ type: 'done', k: kk, res }); } catch {}
        return res;
      } catch (err) { try { if (chan) chan.postMessage({ type: 'fail', k: kk, msg: String((err && err.message) || err) }); } catch {} throw err; }
      finally { clearInterval(beat); mine.delete(kk); try { const o = lockOf(kk); if (!o || o.tab === TAB) localStorage.removeItem(lk); } catch {} }
    };
    job.p = (async () => {
      if (!chan || !b) return run();
      let waited = false;
      for (;;) {
        let other = lockOf(kk);
        if (!other || other.tab === TAB) {
          try { localStorage.setItem(lk, JSON.stringify({ tab: TAB, t: Date.now() })); mine.add(kk); } catch { return run(); }
          // 두 탭이 거의 동시에 승인한 경우: 잠깐 뒤 다시 읽어, 나중에 적은 탭이 보내고 다른 탭은 기다린다
          await new Promise(r => setTimeout(r, 40 + Math.random() * 80));
          other = lockOf(kk);
          if (!other || other.tab === TAB) {
            // 기다리다 넘겨받으려는 사이에 그 탭의 답이 도착했으면 다시 보내지 않고 그 답을 쓴다
            const r = waited ? recent.get(kk) : null;
            if (r) { mine.delete(kk); try { localStorage.removeItem(lk); } catch {} return r.res; }
            return own();
          }
          mine.delete(kk);
        }
        // 다른 탭의 답을 기다린다. 그 탭이 닫혔다고 알리거나(gone) 30초가 지나면 위로 돌아가 열쇠를 다시 살핀다.
        // 그 탭이 살아서 열쇠 시각을 새로 적고 있으면 계속 기다리고, 3분 넘게 소식이 없으면 이 탭이 열쇠를 잡고 보낸다.
        // 넘겨받는 탭도 열쇠를 잡고 보내므로 요청은 한 번만 나가고, 기다리던 탭이 여럿이어도 한 탭만 보낸다
        waited = true;
        const got = await new Promise((ok, no) => {
          let t = 0;
          const w = { ok: v => { clearTimeout(t); ok({ v }); }, no: e => { clearTimeout(t); no(e); }, self: () => { clearTimeout(t); ok(null); } };
          (waiters.get(kk) || waiters.set(kk, []).get(kk)).push(w);
          t = setTimeout(() => { const l = waiters.get(kk) || []; const i = l.indexOf(w); if (i >= 0) l.splice(i, 1); ok(null); }, BEAT_MS);
        });
        if (got) return got.v;
      }
    })();
    const done = () => { if (flying.get(k) === job) flying.delete(k); };
    job.p.then(done, done);
    flying.set(k, job);
    return job;
  }
  /** 이 장면의 시점·장소 표시(해설 요청에 함께 보내는 것). 저장한 해설이 어느 시점을 보고 쓴 것인지 남기는 데 쓴다 */
  const timeTag = tf => (tf && tf.T && tf.T.year ? `${atlas ? atlas.timeLabel(tf.T) : tf.T.year + '년'}${tf.T.seat ? ' · ' + short(tf.T.seat, 40) : ''}${tf.T.anchor ? '|' + tf.T.anchor : ''}` : '');
  /** 저장한 결과가 지금과 다른 시점을 보고 쓴 것이면 알린다(자동으로 다시 묻지는 않는다) */
  const staleTime = (hit, now) => (hit && typeof hit.t === 'string' && hit.t !== now
    ? `<div class="tm-note tm-stale">이 결과는 작중 시점·장소를 ‘${H(hit.t.split('|')[0] || '시점 미상')}’(으)로 읽었을 때 받은 것이에요. 지금 상태 정보는 ‘${H(now.split('|')[0] || '시점 미상')}’입니다. 바뀐 쪽으로 보려면 아래에서 다시 받으세요(모델 1회).</div>` : '');
  /** 확인창에 적는 실제 전송 범위: ‘앞 2개 + 현재 1개 + 뒤 1개, 총 4개 메시지’ */
  const rangeText = r => { const a = (r && r.prev) || 0, n = (r && r.next) || 0; return a || n ? `${a ? `앞 ${a}개 + ` : ''}현재 1개${n ? ` + 뒤 ${n}개` : ''}, 총 ${a + n + 1}개 메시지` : '현재 메시지 1개'; };
  /** 저장한 결과를 받은 연결이 지금 쓰도록 정한 프로필과 다르면 알린다(자동으로 다시 묻지는 않는다) */
  const staleConn = (hit, hi) => {
    const was = hit && typeof hit.conn === 'string' ? hit.conn : '';
    const now = api.connLabel(hi && api.hiProfile ? api.hiProfile() : CFG.PROFILE), nm = t => String(t).split(' (모델')[0];
    return was && /프로필|모델/.test(was) && nm(was) !== nm(now) ? `<div class="tm-note tm-stale">이 결과는 ${H(nm(was))}(으)로 받은 것이에요. 지금 정해 둔 ${hi ? '정밀' : '기본'} 프로필은 ${H(nm(now))}입니다. 지금 프로필의 답으로 보려면 아래에서 다시 받으세요(모델 1회).</div>` : '';
  };
  /** 기다리는 동안 창을 닫았거나 다른 것을 열었으면 화면은 건드리지 않는다 */
  const claim = box => { const t = {}; box._tm = t; return () => box._tm === t && box.isConnected; };

  /* ───────── 장면 자료 모으기 ───────── */
  const originalOf = m => (m && typeof m.mes === 'string' ? m.mes : '');
  function statusNear(id) {
    const chat = ctx().chat || [];
    for (let i = Math.min(id, chat.length - 1), n = 0; i >= 0 && n < 40; i--, n++) {
      const m = chat[i];
      if (!m || typeof m.mes !== 'string') continue;
      const sp = D.splitMessage(m.mes);
      const t = sp.status ? D.readTime(pack, sp.status, '') : null;
      if (t) return { t, status: sp.status, from: i };
    }
    const m = chat[id];
    if (m && typeof m.mes === 'string') { const sp = D.splitMessage(m.mes); const t = D.readTime(pack, '', sp.body); if (t && t.year) return { t, status: '', from: id }; }
    return null;
  }
  function timeFor(id) {
    const s = statusNear(id);
    const T = { year: null, month: null, day: null, season: null, eraKo: '', anchor: null, here: null, seat: '', src: '' };
    if (s) {
      Object.assign(T, { year: s.t.year, month: s.t.month, day: s.t.month ? s.t.day || null : null, season: s.t.season, eraKo: s.t.eraKo || '', seat: s.t.seat || '', src: s.t.src, alts: s.t.alts });
      if (atlas && T.seat) { const l = atlas.geo.locateHan(T.seat) || atlas.geo.locate(T.seat); if (l) { T.here = l.areas[0]; T.hereCity = l.city || null; } }
    }
    // ‘○○ 전투 뒤’처럼 사건과 때 표현이 직접 이어진 단서가 있으면 그 사건 뒤의 형세를 고른다.
    // 연도·계절만 있는 장면은 같은 계절의 사건을 미리 반영하지 않는다. 단서는 이 메시지와, 같은 계절인 앞 메시지에서만 찾는다(뒤 메시지는 보지 않음).
    let clue = null;
    if (atlas && T.year) {
      try {
        const view = atlas.fold('history', T);
        if (view.maybe.length) {
          const chat = ctx().chat || [];
          const same = t => t.year === T.year && (t.season || null) === (T.season || null) && (t.month || null) === (T.month || null);
          for (let i = Math.min(id, chat.length - 1), n = 0; i >= 0 && n < 12; i--, n++) {
            const m = chat[i];
            if (!m || m.is_system || typeof m.mes !== 'string') continue;
            const sp = D.splitMessage(m.mes);
            if (sp.status) { const t = D.readTime(pack, sp.status, ''); if (t && t.year && !same(t)) break; }
            const shown = String((m.extra && m.extra.display_text) || '').replace(/<[^>]+>/g, ' ');
            const c = atlas.clueFor(view, [sp.status, sp.body, shown].join('\n'), lex);
            if (c && c.after) { clue = { ...c, from: i }; break; }
            if (c && !clue) clue = { ...c, from: i };
          }
          if (clue && clue.after) T.anchor = clue.ev.id;
        }
      } catch (e) { console.warn('[삼국지 형세도]', e); }
    }
    return { T, status: s ? s.status : '', from: s ? s.from : -1, clue };
  }
  /** 글에 직접 나온 정책·책략 자료만 고른다. 정책 이름이나 그 정책만의 말이 있어야 하고, 인물·지명·물자처럼 흔한 말만 겹친 자료는 뺀다 */
  function topicPolicies(text) {
    if (!atlas) return [];
    const t = String(text || '');
    if (!t.trim()) return [];
    return atlas.policies.filter(p => {
      const kws = p.keywords || [], title = kws[0] || '';
      return kws.some((k, i) => {
        if (!k || !t.includes(k)) return false;
        if (i === 0) return true;
        if (k.length < 2) return false;
        const keys = lex.hanIndex.get(k) || lex.koForms.get(k) || [];
        if (title && keys.some(x => x === title || x.startsWith(title))) return true;
        if (atlas.geo.locate(k) || atlas.geo.locateHan(k)) return false;
        if (atlas.personNames.has(k) || keys.some(x => atlas.personNames.has(x))) return false;
        const g = keys.length ? lex.byKey.get(keys[0]) : null;
        return !(g && /인물|호칭|지명/.test(g.category || ''));
      });
    });
  }
  function termDigest(texts, limit = 12, noteLen = 90) {
    const keys = [], joined = texts.join('\n');
    const push = k => { if (!keys.includes(k) && api.term(k)) keys.push(k); };
    for (const h of D.scanHan(lex, joined, 80)) h.keys.slice(0, 2).forEach(push);
    if (!/[㐀-鿿]{6}/.test(joined)) for (const [form, ks] of lex.koForms) if (form.length >= 2 && joined.includes(form)) push(ks[0]);
    keys.sort((a, b) => (lex.byKey.has(b) ? 1 : 0) - (lex.byKey.has(a) ? 1 : 0));
    return keys.slice(0, limit).map(k => { const [, h, m, n] = api.term(k); return `- ${k}${h ? `(${h})` : ''}: ${m}${n ? ' / ' + short(n, noteLen) : ''}`; });
  }
  const TRACK_KO = { classical: '고전', history: '정사', romance: '연의' };
  function policyDigest(ps, full) {
    const n = full ? 400 : 140;
    return ps.slice(0, 3).map(p => `[정책자료 id=${p.id}] ${p.title}\n 쉬운 뜻: ${short(p.reader_meaning, 260)}\n` + arr(p.versions).map(v =>
      ` · ${TRACK_KO[v.track] || v.track}(${short(v.status, 40)}): 상황 ${short(v.setting, n)} / 목표 ${short(v.goal, n)} / 입안 ${arr(v.proposers).join(', ') || '기록 없음'} / 결정 ${arr(v.decision_makers).join(', ') || '기록 없음'} / 실행 ${arr(v.implementers).join(', ') || '기록 없음'}` +
      (full ? ` / 비용·부담 ${arr(v.costs).map(c => c.text || '').join(' ') || '기록 없음'} / 이익 ${arr(v.beneficiaries).join(', ') || '기록 없음'}` : '') +
      ` / 결과 ${short(v.outcome || '기록 없음', n)} / 영향 ${short(v.effect, n)}` + (full ? ` / 출전 ${arr(v.sources).map(s => (s.title || '') + (s.locator ? ' — ' + s.locator : '')).join('; ') || '없음'}` : '')).join('\n')).join('\n');
  }
  function situation(T) {
    if (!atlas || !T.year || !T.here) return '';
    try {
      const view = atlas.fold('history', T), card = atlas.areaCard(view, T.here);
      if (!card) return '';
      const lines = [];
      card.blocks.forEach(b => {
        const head = b.place ? b.place + ' — ' : '';
        if (b.officers.length) lines.push(head + '관리: ' + b.officers.map(o => `${o.name}(${o.title})`).join(', '));
        if (b.deFacto.length) lines.push(head + '실세: ' + b.deFacto.map(o => o.name + (o.where ? `(${o.where})` : '')).join(', '));
        if (b.stationed.length) lines.push(head + '주둔: ' + b.stationed.map(o => `${o.name}(${o.where})`).join(', '));
        if (b.coop.length) lines.push(head + '협력: ' + b.coop.map(c => `${c.a}→${c.b}`).join(', '));
        if (b.support.length) lines.push(head + '지지: ' + b.support.map(s => `${s.who}→${s.whom}`).join(', '));
      });
      if (!lines.length) return '';
      return `${T.here} · ${view.label}${view.anchor ? ' · ' + view.anchor.name + ' 뒤' : ' 기준(같은 계절의 사건은 반영 전)'}\n` + lines.join('\n') + (view.maybe.length ? '\n같은 시기의 사건(일어났는지 불확실): ' + view.maybe.map(e => e.name).join(', ') : '');
    } catch (e) { console.warn('[삼국지 형세도]', e); return ''; }
  }
  function sceneParts(id) {
    const chat = ctx().chat || [];
    const N = clamp(CFG.CTX_PREV, 0, 10), Mx = clamp(CFG.CTX_NEXT, 0, 10);
    const ok = m => m && !m.is_system && typeof m.mes === 'string' && m.mes.trim();
    const before = [], after = [];
    for (let i = id - 1; i >= 0 && before.length < N; i--) if (ok(chat[i])) before.unshift(i);
    for (let i = id + 1; i < chat.length && after.length < Mx; i++) if (ok(chat[i])) after.push(i);
    return [...before, id, ...after].map(i => ({ id: i, focus: i === id, name: chat[i].name || (chat[i].is_user ? '사용자' : '상대'), body: D.splitMessage(originalOf(chat[i])).body }));
  }
  /** 해설에 들어가는 글이 한 글자라도 달라지면 달라지는 서명 (같은 글자 수로 고친 경우도 가려낸다) */
  const sceneSig = parts => parts.map(p => p.id + ':' + D.hash53(p.body)).join(',');
  const sceneText = parts => parts.map((p, i) => `〈메시지 ${i + 1}/${parts.length}${p.focus ? ' · 독자가 읽는 메시지' : ''} · ${p.name}〉\n${p.body}`).join('\n\n');
  const readRange = parts => { const at = parts.findIndex(p => p.focus); return { prev: at, next: parts.length - 1 - at }; };

  /* ───────── 쉬운 풀이 (고른 대목만 보냄) ───────── */
  const paraHtml = out => `<div class="tm-para">${H(out)}</div>`;
  // 같은 줄을 고르면서 앞뒤 괄호·구두점·빈칸이 한두 글자 더 딸려 와도 같은 풀이로 본다
  const PARA_EDGE = /^[\s\[\]【】()（）「」『』“”"'‘’·•\-–—:：,，.。!！?？…~]+|[\s\[\]【】()（）「」『』“”"'‘’·•\-–—:：,，.。!！?？…~]+$/g;
  const paraKey = (ko, orig) => 'p:' + D.hash53(String(ko || '').replace(PARA_EDGE, '').replace(/\s+/g, ' ') + '\u0001' + String(orig || '').replace(PARA_EDGE, '').replace(/\s+/g, ' '));
  /** 고른 대목을 쉬운 한국어로 다시 쓰라는 요청문. 원문 구간을 짚었으면 뜻을 확인하는 근거로 함께 보낸다 */
  function paraPrompt(src) {
    const terms = termDigest([src.orig || '', src.ko], 6, 70);
    return '아래 [고른 글]을 어린 독자도 이해할 수 있는 한국어로 다시 써라.\n' +
      '- 고른 글만 다룬다. 앞뒤 사정을 지어내지 않는다.\n' +
      '- 대사라면 누가 누구에게 무엇을 요구하거나 불평하는지 그대로 살린다. 말하는 사람의 처지를 다른 것으로 바꾸지 않는다(예: 군사들을 먹일 군량 걱정을 자기 가족의 생계 걱정으로 바꾸면 안 된다).\n' +
      '- 옛말·비유·고사·관직 이름은 쉬운 말로 푼다. 자·별호는 본명을 함께 적는다.\n' +
      '- 대사는 큰따옴표 안에 말하듯이, 지문은 지문처럼 쓴다. 해설이나 머리말을 덧붙이지 않는다.\n' +
      (src.orig ? '- 번역문과 원문의 뜻이 어긋나면 원문을 따른다. 같은 소리의 낱말(예: 관도 = 官渡 나루 이름 / 官道 큰길)은 원문 한자로 가린다.\n' : '') +
      (terms.length ? '\n[참고 사전]\n' + terms.join('\n') + '\n' : '') +
      (src.orig ? (src.part ? '\n[고른 글이 들어 있는 원문 — 뜻을 확인하는 데만 쓰고, 고른 글에 없는 부분은 풀이에 넣지 않는다]\n' : '\n[고른 글의 원문]\n') + src.orig + '\n' : '') +
      '\n[고른 글]\n' + src.ko;
  }
  /** 저장된 풀이 찾기. 예전 판이 고른 글자 그대로 만든 열쇠로 저장한 것도 찾는다(다시 받지 않게) */
  const paraHit = (b, ko, orig) => cacheGet(b, paraKey(ko, orig)) || cacheGet(b, 'p:' + D.hash53(ko + '\u0001' + (orig || '')));
  async function paraphrase(src, box, force) {
    const b = src.id != null ? bindOf(src.id) : null;
    const key = paraKey(src.ko, src.orig);
    const redo = () => paraphrase(src, box, true);
    // whole: 모델이 끝까지 보낸 답. 짧은 구절처럼 마침표 없이 끝나도 끊긴 것이 아니다.
    // 예전 판이 저장한 풀이(글자만 저장)는 끝까지 받았는지 알 수 없어, 그때만 끝 모양으로 가린다
    const show = (out, whole, note = '') => {
      box.innerHTML = paraHtml(out) + note + `<div class="tm-redo">${whole || endsClean(out) ? '' : '<span>예전에 받은 풀이가 문장 중간에서 끊겨 있어요.</span> '}<button type="button" class="tm-link">다시 풀이</button></div>`;
      box.querySelector('.tm-redo button').onclick = redo;
    };
    const hit = !force && paraHit(b, src.ko, src.orig);
    // 저장한 풀이를 받은 프로필이 지금 기본 프로필과 다르면 함께 알린다(conn은 sam.7부터 저장)
    if (hit) { if (typeof hit === 'string') show(hit, false); else show(hit.x, true, staleConn(hit, false)); return; }
    // 같은 풀이 요청이 이미 가고 있으면 새로 보내지 않고 그 답을 기다린다
    let job = flyingOf(b, key);
    if (!job) {
      const c = await api.ensureConn({ title: '쉬운 풀이', what: '고른 대목만 보냅니다.' });
      if (!c.ok) { cancelled(box, redo, !!box.querySelector('.tm-para')); return; }
      job = flyingOf(b, key) || fly(b, key, c, async () => {
        const r = await callModel(SYS_READ, paraPrompt(src), 4000, c, 'low');
        // 문장 중간에서 끊긴 답은 온전한 풀이로 저장하지 않는다
        const cut = !r.done && !endsClean(r.text);
        if (!cut) cacheSet(b, key, { x: r.text, done: 1, conn: connName(c) });
        return { text: r.text, cut };
      });
    }
    const conn = job.conn, mine = claim(box);
    box.innerHTML = `<div class="tm-wait">쉬운 말로 풀어 쓰는 중… <small>${H(connName(conn))}</small></div>`;
    try {
      const r = await job.p;
      if (!mine() || bindGone(b, box)) return;
      if (r.cut) { box.innerHTML = paraHtml(r.text + ' …'); cutBox(box, conn, redo, '풀이가 문장 중간에서 끊겼어요. 위는 받은 데까지입니다.'); }
      else show(r.text, true);
    } catch (err) { if (mine()) failBox(box, err, conn, redo); }
  }

  /* ───────── 정책·책략 자료 보여 주기 ───────── */
  const srcHtml = list => arr(list).filter(Boolean).map(s => `<span class="tm-src">${s.url ? `<a href="${H(s.url)}" target="_blank" rel="noopener noreferrer">${H(s.title || '출전')}</a>` : H(s.title || '')}${s.locator ? ` <small>${H(short(s.locator, 80))}</small>` : ''}</span>`).join('');
  const kvRow = (k, v) => (v ? `<div class="tm-kv"><span>${k}</span><div>${v}</div></div>` : '');
  /** 내장 자료 한 건: 쉬운 뜻 → 기록별(고전·정사·연의) 상황·목표·입안·채택·실행·대가·결과·출전. 모델을 부르지 않는다 */
  function policyHtml(p, withScene) {
    const names = x => arr(x).map(H).join('<br>');
    return `<div class="tm-pol"><div class="tm-polt">${H(p.title)} <small class="tm-badge">내장 자료</small></div><div class="tm-polm">${H(p.reader_meaning || '')}</div>` + arr(p.versions).map((v, i) =>
      `<details class="tm-ver"${i === 0 ? ' open' : ''}><summary><b>${H(TRACK_KO[v.track] || v.track)}</b> <small>${H(v.status || '')}</small></summary>` +
      kvRow('상황', H(v.setting || '')) + kvRow('목표', H(v.goal || '')) + kvRow('입안', names(v.proposers) || '<i>기록 없음</i>') + kvRow('채택', names(v.decision_makers) || '<i>기록 없음</i>') +
      kvRow('실행', names(v.implementers) || '<i>기록 없음</i>') + kvRow('비용·부담', arr(v.costs).map(c => H((c.type ? c.type + ': ' : '') + (c.text || ''))).join('<br>')) +
      kvRow('이익', names(v.beneficiaries)) + kvRow('결과', H(v.outcome || '') || '<i>시행·성패 기록 없음</i>') + kvRow('달라진 형세', H(v.effect || '')) + kvRow('근거', srcHtml(v.sources)) + '</details>').join('') +
      (withScene ? `<div class="tm-polnote">위 내용은 원전의 기록입니다. 이 장면에서 누가 어디까지 진행했는지는 내장 자료만으로는 알 수 없어요.</div><div class="tm-acts"><button type="button" class="tm-btn tm-ghost" data-act="plan-scene" data-pid="${H(p.id)}">이 장면에서의 의미 분석 (모델 1회)</button></div><div class="tm-out" data-out="scene" data-pid="${H(p.id)}"></div>` : '') + '</div>';
  }
  const STAGES = ['인용', '구상', '제안', '채택', '실행', '결과'];
  const stageOf = s => STAGES.find(x => String(s || '').includes(x)) || '';
  /** 모델이 짚은 방안에 대응하는 내장 자료. 그 방안의 이름·근거 구절에 그 정책만의 말이 있을 때만 잇는다
   *  (인물 이름이나 ‘소금’ 같은 소재가 겹치는 것만으로는 같은 책략으로 보지 않는다) */
  function planPolicies(pl) {
    const local = topicPolicies([pl.name, pl.quote].filter(Boolean).join(' '));
    const byId = pl.id && atlas ? atlas.policies.find(p => p.id === pl.id) : null;
    return byId && local.includes(byId) ? [byId, ...local.filter(p => p !== byId)].slice(0, 2) : local.slice(0, 2);
  }
  function analysisHtml(d, meta) {
    const plans = arr(d && d.plans).filter(x => x && (x.name || x.what));
    if (!plans.length) return `<div class="tm-note">${H((d && (d.none || d.x)) || '이 대목에서 분석할 정책·책략·거래 방안을 찾지 못했어요.')}</div>`;
    const kv = (k, v) => kvRow(k, v ? H(v) : '');
    // 모델이 ‘자료’에서 왔다고 적어도 그대로 믿지 않는다. 이 요청에 내장 자료를 실제로 붙였고, 그 전례의 이름·출전이 그 자료와 이어질 때만 자료집 기록으로 표시한다
    const pol = meta.policy || null;
    const packText = pol ? [pol.title, pol.reader_meaning, ...arr(pol.versions).flatMap(v => [v.setting, v.outcome, ...arr(v.proposers), ...arr(v.decision_makers), ...arr(v.implementers), ...arr(v.sources).map(x => x && x.title)])].filter(Boolean).join(' ') : '';
    // ‘자료집의 기록’은 붙인 내장 자료의 같은 사건·같은 권/편/회를 가리킬 때만 표시한다.
    // 책 이름만 같거나(관자 제1편 목민), 출전만 빌려 온 다른 사건(이름·수치가 자료에 없음)은 모델의 기억으로 본다
    const wordsOf = t => String(t || '').match(/[가-힣]{2,}|[㐀-鿿]{2,}/g) || [];
    const packSrcs = pol ? arr(pol.versions).flatMap(v => arr(v.sources)).filter(x => x && x.title).map(x => {
      let path = ''; try { path = decodeURIComponent(String(x.url || '').split('/wiki/')[1] || ''); } catch {}
      const ko = String(x.title).replace(/[『』《》〈〉「」]/g, '').split(/\s+/), hz = path.split('/');
      const strip = t => String(t || '').replace(/第?\s*[0-9０-９一二三四五六七八九十百]+\s*[篇卷回章]|卷\s*[0-9]+|제?\s*\d+\s*[편권회장]|권\s*\d+|[篇편]$/g, '').trim();
      const num = (String(x.title).match(/\d+/) || path.match(/\d+/) || [''])[0];
      // han: 자료에 적어 둔 한자 책·편 이름(史記 貨殖列傳). 없으면 주소에서 읽는다
      const hn = String(x.han || '').split(/\s+/).filter(Boolean);
      const chKo = strip(ko.slice(1).join(' ')).replace(/\s+/g, '').split(/[,(]/)[0];
      return hn.length
        ? { bookKo: ko[0], bookHan: D.simp(hn[0]), chKo, chHan: D.simp(hn.slice(1).join('')), num, bookS: String(x.hanS || '').split(' ')[0], chS: String(x.hanS || '').split(' ').slice(1).join('') }
        : { bookKo: ko[0], bookHan: D.simp(hz[0] || ''), chKo, chHan: D.simp(strip(hz.slice(1).join(''))), num };
    }) : [];
    // 第七十二篇 · 卷一百二十九 · 第三十回처럼 한자 숫자로 적은 권·편·회 번호
    const hanNum = s => { const v = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }; let n = 0, cur = 0; for (const ch of s) { if (ch in v) cur = v[ch]; else if (ch === '十') { n += (cur || 1) * 10; cur = 0; } else if (ch === '百') { n += (cur || 1) * 100; cur = 0; } } return n + cur; };
    const srcMatch = text => {
      const raw = String(text || ''), t = raw.replace(/[\s『』《》〈〉「」·・]+/g, ''), z = D.simp(t);
      // 출전이 연의를 가리키는가: ‘연의’·演義라고 적었거나 회(回)로 센다(정사는 권·卷, 연의는 회·回).
      // 우리말로는 소설도 ‘삼국지’라 부르므로 ‘삼국지 제1회’는 연의의 회차다. ‘자연의’ 같은 말의 ‘연의’는 치지 않는다.
      // 회차는 띄어쓰기를 지우기 전의 글에서 찾는다(‘권14 회남’의 회는 회차가 아니다)
      const hoe = /\d회|제\s*\d+\s*회|제[일이삼사오육칠팔구십백]+\s*회|[0-9零〇一二两兩三四五六七八九十百]回/.test(raw);
      const yanT = hoe || /(?:삼국지?|통속|[\s『《「〈(（,·]|^)연의/.test(raw) || /演[義义]/.test(z);
      // 三國志演義·三國志通俗演義도 三國演義와 같은 책으로 읽는다
      const yn = s => s.replace(/志(?:通俗)?演(?=[義义])/g, '演'), zn = yn(z), tn = yn(t);
      return packSrcs.some(p => {
        const yanP = /연의/.test(p.bookKo || '') || /演[義义]/.test((p.bookHan || '') + (p.bookS || ''));
        // 연의 출전은 연의 자료에만, 정사·고전 출전은 그 책의 자료에만 댄다(『삼국지』 자료에 연의 회차를 대지 않는다)
        if (yanT !== yanP) return false;
        // 연의 자료: 삼국지연의·삼국연의·삼국지통속연의·(회차로 적은) 삼국지를 같은 책으로 읽는다
        const base = String(p.bookKo || '').replace(/연의$/, ''), hb = yanP ? String(p.bookHan || '').replace(/演[義义]$/, '') : '';
        const koHit = !!p.bookKo && (t.includes(p.bookKo) || (yanP && !!base && (t.includes(base) || t.includes(base.replace(/지$/, '') + '연의'))));
        // hanS: 자료에 적어 둔 간체 표기(史记 货殖列传). 모델이 간체로 출전을 적는 경우
        const hanHit = (p.bookHan && (z.includes(p.bookHan) || zn.includes(p.bookHan))) || (p.bookS && (t.includes(p.bookS) || tn.includes(p.bookS))) || (!!hb && hoe && z.includes(hb + '志'));
        if (!(koHit || hanHit)) return false;
        if (!p.chKo && !p.chHan && !p.num) return true;
        const nums = [...(t.match(/\d+/g) || []).map(Number), ...(z.match(/[第卷][零〇一二两兩三四五六七八九十百]+/g) || []).map(m => hanNum(m.slice(1)))];
        // 편·권 번호를 적었는데 자료와 다르면 다른 대목이다
        if (p.num && nums.length && !nums.includes(Number(p.num))) return false;
        return (p.chS && t.includes(p.chS)) || (p.chKo && t.includes(p.chKo)) || (p.chHan && z.includes(p.chHan)) || (p.num && nums.includes(Number(p.num)));
      });
    };
    const stem = w => (/[가-힣]/.test(w) && w.length > 2 ? w.replace(/(?:에서|으로|에게|과의|와의|[은는이가을를의와과도로에])$/, '') : w);
    const packAll = pol ? packText + ' ' + JSON.stringify(pol) : '';
    const inPack = w => packAll.includes(w) || packAll.includes(stem(w)) || D.simp(packAll).includes(D.simp(w));
    const fromPack = x => {
      if (!pol || !/자료/.test(x.from || '') || !srcMatch(x.source)) return false;
      const tw = wordsOf(x.title);
      if (!tw.length || tw.filter(inPack).length < Math.max(1, Math.ceil(tw.length * 0.6))) return false;
      // 자료에 없는 수치(병력·연도·금액)가 들어 있으면 검증된 기록으로 표시하지 않는다
      const body = Object.entries(x).filter(([k]) => k !== 'source' && k !== 'from').map(([, v]) => (typeof v === 'string' ? v : '')).join(' ');
      return !(body.match(/\d{2,}/g) || []).some(n => !packAll.includes(n));
    };
    let h = '';
    plans.forEach(pl => {
      const st = stageOf(pl.stage), at = STAGES.indexOf(st);
      const done = at >= STAGES.indexOf('실행');
      h += `<div class="tm-ana"><div class="tm-anat"><b>${H(pl.name || '방안')}</b>${st ? `<em>${st} 단계</em>` : ''}${pl.who ? `<small>${H(pl.who)}${pl.to ? ' → ' + H(pl.to) : ''}</small>` : ''}</div>` +
        '<h5>① 내용과 작동 방식</h5>' + kv('무엇을', pl.what) + kv('어떻게', pl.how) +
        '<h5>② 목표와 이해관계</h5>' + kv('목표', pl.goal) + kv('왜 지금', pl.why_now) + kv('이익', pl.gain) + kv('손해', pl.lose) +
        '<h5>③ 실행 조건과 대가</h5>' + kv('승인·협력', pl.approval) + kv('맡을 사람', pl.people) + kv('드는 것', pl.resources) + kv('수량', pl.estimate) + kv('부담하는 쪽', pl.bearer) +
        kvRow('어긋날 조건', arr(pl.fail_if).filter(Boolean).map(x => '· ' + H(x)).join('<br>')) +
        '<h5>④ 정사·연의의 전례와 결과</h5>';
      const pre = arr(pl.precedents).filter(x => x && (x.title || x.process || x.result));
      if (!pre.length && !meta.policy) h += '<div class="tm-none">이 방안에 바로 대응하는 전례는 짚지 못했어요.</div>';
      pre.forEach(x => {
        const mem = !fromPack(x);
        h += `<div class="tm-pre"><div class="tm-pret"><em>${H(x.kind || '전례')}</em>${x.track ? `<i>${H(x.track)}</i>` : ''}<b>${H(x.title || '')}</b></div>` +
          kv('입안', x.planner) + kv('채택', x.adopter) + kv('실행', x.executor) + kv('과정', x.process) + kv('성패', x.result) + kv('달라진 형세', x.changes) + kv('출전', x.source) +
          `<small class="tm-from">${mem ? '모델의 기억 — 원전 확인 필요' : '자료집 기록'} · 원전의 결과이며 작중 결과가 아님</small></div>`;
      });
      if (meta.policy) h += policyHtml(meta.policy, false);
      h += '<h5>⑤ 현재 장면의 단계</h5><div class="tm-stage">' + STAGES.map((s, i) => `<span class="${i === at ? 'on' : i < at ? 'past' : ''}">${s}</span>`).join('') + '</div>' +
        (pl.stage_note ? `<p class="tm-p">${H(pl.stage_note)}</p>` : '') +
        (pl.expected ? `<div class="tm-exp"><b>${done ? '작중에서 벌어진 일' : '예상 효과 (작중에서는 아직 실행 전)'}</b>${H(pl.expected)}</div>` : '') + '</div>';
    });
    h += `<div class="tm-foot">읽은 범위: 이 메시지 원문 전체${meta.prev || meta.next ? ` + 앞 ${meta.prev}개 · 뒤 ${meta.next}개` : ''}${meta.policy ? ' + 내장 자료' : ''} · ${H(meta.conn || '')}</div>`;
    return h;
  }
  /** 방안 하나(또는 고른 대목의 방안)를 모델로 분석한다. 내장 자료가 없으면 먼저 한 번 묻는다 */
  async function analyzePlan(target, box, opt = {}) {
    if (!cur) return;
    const id = cur.id, b = bindOf(id), pol = target.policy || null;
    const parts = b ? sceneParts(id) : [];
    if (!b || !parts.some(p => p.body.trim())) { box.innerHTML = '<div class="tm-err">이 메시지의 원문을 찾지 못했어요.</div>'; return; }
    const key = 's:' + D.hash53([b.swipe, target.name || '', target.quote || '', target.ko || '', target.orig || '', pol ? pol.id : '', sceneSig(parts)].join('\u0001'));
    const range = readRange(parts);
    const tf = timeFor(id), tnow = timeTag(tf);
    const again = () => analyzePlan(target, box, { ...opt, force: true });
    const draw = (d, conn, note = '') => {
      box.innerHTML = analysisHtml(d, { policy: pol, ...range, conn }) + note + '<div class="tm-acts"><button type="button" class="tm-btn tm-ghost" data-redo="1">다시 분석</button></div>';
      box.querySelector('[data-redo]').onclick = again;
    };
    const hit = !opt.force && cacheGet(b, key);
    if (hit) { draw(hit.d, hit.conn, staleTime(hit, tnow) + staleConn(hit, true)); return; }
    // 같은 분석 요청이 이미 가고 있으면 새로 보내지 않고 그 답을 기다린다
    let job = flyingOf(b, key);
    if (!job) {
      const prompt = planPrompt();
      const c = await api.ensureConn({ title: '책략 분석', tier: 'hi', est: { calls: 1, text: SYS_READ + prompt + END_NOTE, max: 8000 } });
      if (!c.ok && box.querySelector('.tm-ana, .tm-acts [data-redo]')) { cancelled(box, again, true); return; }
      if (!c.ok) {
        box.innerHTML = '<div class="tm-note">취소했어요. <button type="button" class="tm-link" data-redo="1">다시 묻기</button></div>';
        box.querySelector('[data-redo]').onclick = () => analyzePlan(target, box, opt);
        // 작은 화면에서는 이 안내가 창 아래쪽에 그려져 안 보일 수 있다. 보이는 곳으로 옮긴다
        try { box.scrollIntoView({ block: 'nearest' }); } catch {}
        return;
      }
      job = flyingOf(b, key) || fly(b, key, c, () => ask(c, prompt));
    }
    const conn = job.conn, mine = claim(box);
    box.innerHTML = `<div class="tm-wait">방안을 분석하는 중… <small>${H(connName(conn))}</small></div>`;
    try {
      const r = await job.p;
      if (!mine() || bindGone(b, box)) return;
      draw(r.d, r.label);
      if (r.cut) cutBox(box, conn, again, '분석이 중간에 끊겼어요. 위는 받은 데까지입니다(뒤쪽 항목이 빠졌을 수 있어요).');
    } catch (err) { if (mine()) failBox(box, err, conn, again); }
    /** 모델에 보낼 글(확인창이 뜨기 전에 만든다) */
    function planPrompt() {
      const body = parts.map(p => p.body).join('\n');
      const terms = termDigest([target.orig || '', target.quote || '', body], 10, 90);
      const sit = situation(tf.T);
      const named = !!(target.name || target.quote);
      return '[장면 원문]\n' + sceneText(parts) +
        (named ? `\n\n[분석할 방안]\n이름: ${target.name || '(이름 없음)'}${target.who ? `\n꺼낸 사람: ${target.who}` : ''}${target.quote ? `\n근거가 된 원문 구절: ${target.quote}` : ''}${target.gist ? `\n요약: ${target.gist}` : ''}` : '') +
        (target.ko ? `\n\n[독자가 고른 대목 — 한국어 번역문]\n${target.ko}` : '') + (target.orig ? `\n[고른 대목의 원문]\n${target.orig}` : '') +
        (tf.T.year ? `\n\n[작중 시점·장소 — 상태 정보에서 읽은 것]\n${atlas ? atlas.timeLabel(tf.T) : tf.T.year + '년'}${tf.T.seat ? ' · ' + short(tf.T.seat, 40) : ''}` : '') +
        (terms.length ? '\n\n[참고: 사전]\n' + terms.join('\n') : '') +
        (pol ? '\n\n[참고: 정책·책략 자료 — 원전의 기록]\n' + policyDigest([pol], true) : '') +
        (sit ? '\n\n[참고: 정사 형세 — 작중 전개와 다를 수 있음. 본문과 어긋나면 본문을 따른다]\n' + sit : '') +
        '\n\n' + (named ? '위 장면에 나온 [분석할 방안] 하나를 처음 읽는 독자에게 풀어 준다. plans에는 그 방안 하나만 적는다.'
          : '독자가 고른 대목에 들어 있는 정책·책략·거래 방안을 처음 읽는 독자에게 풀어 준다. 서로 다른 방안이 둘이면 따로 적는다(최대 2개). 대목에 방안이 없으면 plans를 빈 배열로 두고 none에 그 까닭을 한 문장으로 적는다.') +
        ' 아래 JSON만 출력한다.\n' +
        '{"plans":[{"name":"방안 이름(짧게)","who":"꺼낸 사람","to":"누구에게(혼잣속이면 속으로)","stage":"인용|구상|제안|채택|실행|결과","stage_note":"이 장면에서 어디까지 진행됐는지 1~2문장",' +
        '"what":"누가 누구에게 무엇을 하자고 했나","how":"그 행동이 어떤 과정을 거쳐 원하는 결과를 만드는가","goal":"무엇을 얻거나 막으려 하나","why_now":"지금 형세에서 왜 이 방법이 유리하다고 보나","gain":"이익을 보는 쪽","lose":"손해를 보는 쪽",' +
        '"approval":"누구의 승인·협력이 필요한가","people":"어떤 능력·권한을 가진 장수·관리·상인이 맡아야 하나","resources":"필요한 병력·군량·자금·물자·수송·시간","estimate":"수량 추산 또는 계산에 필요한 정보","bearer":"비용과 위험을 실제로 지는 쪽","fail_if":["방안이 어긋날 조건"],"expected":"예상 효과 또는 작중 결과",' +
        '"precedents":[{"kind":"같은 사건|비슷한 전례|인용한 고전","track":"정사|연의|고전","title":"사례 이름","planner":"처음 입안한 사람","adopter":"채택한 사람","executor":"실행한 장수·관리","process":"실행 과정","result":"원래 목표에 비춘 성공·실패·부분 성과","changes":"영토·병력·군량·재정·동맹·주도권이 어떻게 달라졌나","source":"권·회차","from":"자료|기억"}]}],"none":""}\n' +
        '규칙:\n' +
        '1. what·how — 본문에 적힌 대로 누가 누구에게 무엇을 하자는 것인지, 그리고 그 행동이 어떤 단계를 거쳐 바라는 결과로 이어지는지 차례대로 쓴다.\n' +
        '2. goal·why_now·gain·lose — 이 수를 낸 사람이 무엇을 얻거나 막으려는지, 지금 형세에서 왜 유리하다고 보는지, 누구에게 이익이고 누구에게 손해인지 본문에서 읽히는 만큼 쓴다. 본문에서 확인되지 않으면 "이 장면에서는 확인되지 않는다"고 쓴다.\n' +
        '3. approval·people·resources·bearer·fail_if — 누구의 승인과 협력이 있어야 하는지, 어떤 능력이나 권한을 가진 사람이 맡아야 하는지, 병력·군량·자금·물자·수송·시간이 얼마나 드는지, 비용과 위험을 실제로 지는 쪽이 누구인지, 어떤 경우에 어긋나는지 쓴다.\n' +
        '4. estimate — 본문이나 참고 자료에 수량을 따질 근거(인원·날수·거리·값)가 있으면 가정을 밝히고 계산 과정을 보인다. 근거가 모자라면 숫자를 지어내지 말고, 무엇을 알아야 계산할 수 있는지 적는다.\n' +
        '5. stage — 이 장면에서 실제로 어디까지 갔는지 하나만 고른다. 옛일이나 고사를 끌어온 것은 인용, 속으로만 떠올린 것은 구상, 남에게 말로 꺼낸 것은 제안, 결정할 사람이 받아들이면 채택, 손을 대기 시작했으면 실행, 결과가 나왔으면 결과. 아직 실행하지 않은 일은 expected에 예상 효과로만 쓰고 일어난 일처럼 쓰지 않는다. 성사되지 않은 거래는 성사되지 않았다고 쓴다.\n' +
        '6. precedents — 정사·연의·고전에 대응하는 사례가 있을 때만 쓴다. [참고: 정책·책략 자료]가 있으면 그 기록을 근거로 쓰고 from을 "자료"로 한다. 자료에 없는 사례를 기억으로 적을 때는 from을 "기억"으로 하고, 권·회차를 확실히 모르면 source를 빈 문자열로 둔다(출전을 지어내지 않는다). 작중 방안이 원전의 바로 그 사건이면 kind를 "같은 사건", 닮았을 뿐이면 "비슷한 전례", 인물이 끌어온 옛글이면 "인용한 고전"으로 구별한다. 정사와 연의에서 주체나 결과가 다르면 따로 적는다. 여기 적는 결과는 원전에서 벌어진 일이며 작중 결과가 아니다. 마땅한 사례가 없으면 빈 배열.\n' +
        '7. 인물 이름이나 소금·곡식 같은 소재가 겹친다는 것만으로 서로 다른 방안을 같은 책략으로 묶지 않는다. 선택지·상태창은 뺀 본문이다. 지명·인명은 원문 한자를 보고 구별한다.\n' +
        '8. 독자가 방안을 이해하도록 돕는 글이다. 주인공에게 무엇을 하라고 권하지 않는다. 한국어, 쉬운 말, 반말 서술체(~다).';
    }
    /** 모델에 한 번 묻고 결과를 요청한 채팅·메시지에 저장한다 → { d, label, cut } */
    async function ask(conn, prompt) {
      const r = await callModel(SYS_READ, prompt, 8000, conn, 'low');
      const j = readJson(r.text), label = connName(conn);
      if (!j.d) {
        // JSON이 아예 아니다: 마침 표시까지 온 글이면 그 글을 보여 주고, 아니면 끊긴 것으로 본다
        if (!r.done) throw cutError();
        const d = { plans: [], none: r.text };
        cacheSet(b, key, { d, conn: label, t: tnow });
        return { d, label };
      }
      // 중간에 끊긴 분석: 받은 데까지만 보여 주고 저장하지 않는다
      if (!j.whole) return { d: j.d, label, cut: true };
      cacheSet(b, key, { d: j.d, conn: label, t: tnow });
      return { d: j.d, label };
    }
  }
  /** [책략 분석] — 고른 대목에 직접 나온 내장 자료를 먼저 연다(모델 호출 없음). 없으면 한 번 확인한 뒤 모델로 분석한다 */
  function showPlans(box) {
    if (!cur) return;
    const local = topicPolicies([cur.orig, cur.ko].join('\n'));
    if (local.length) {
      // 글에 그 정책의 이름·용어가 나왔다는 것만으로 연다. 이름만 같은 다른 것(예: ‘둔전’이라는 이름의 장부)일 수 있음을 밝힌다
      const word = p => { const t = [cur.orig, cur.ko].join('\n'); return (p.keywords || []).find(k => k && t.includes(k)) || p.title; };
      box.innerHTML = '<div class="tm-lab">이름이 같은 정책·책략 <small>· 내장 자료</small></div>' +
        `<div class="tm-none">글에 ‘${H(local.map(word).join('’ · ‘'))}’(이)라는 말로 연 자료예요. 같은 정책이 아닐 수 있습니다.</div>` + local.map(p => policyHtml(p, true)).join('') +
        '<div class="tm-note">다른 방안이 있다면 따로 분석할 수 있어요.<div class="tm-acts"><button type="button" class="tm-btn tm-ghost" data-act="plan-free">이 대목의 방안 분석</button></div></div><div class="tm-out" data-out="planfree"></div>';
      return;
    }
    box.innerHTML = '<div class="tm-out" data-out="planfree"></div>';
    analyzePlan({ ko: cur.ko, orig: cur.orig }, box.firstChild);
  }

  /* ───────── 추가 해설 ───────── */
  function commentaryHtml(d, meta) {
    let h = '';
    if (d.focus) h += `<div class="tm-focus">${H(d.focus)}</div>`;
    arr(d.people).forEach(p => {
      const name = String(p.name || p.h || '').replace(/의 생각(과 말)?$/, '').trim();
      if (!name || !p.text) return;
      h += `<h4 class="tm-h">${H(name)}의 ${p.silent ? '생각' : '생각과 말'}</h4><p class="tm-p">${H(p.text)}</p>`;
    });
    const qa = arr(d.qa).filter(x => x && x.q && x.a);
    if (qa.length) h += '<div class="tm-lab">질문과 답</div>' + qa.map(x => `<div class="tm-qa"><b>${H(x.q)}</b><p>${H(x.a)}</p></div>`).join('');
    const plans = arr(d.plans).filter(x => x && (x.name || x.gist));
    const listed = new Set();
    let chips = plans.map((pl, i) => {
      const pols = planPolicies(pl), st = stageOf(pl.how || pl.stage);
      pols.forEach(p => listed.add(p.id));
      return `<button type="button" class="tm-planchip" data-act="plan-chip" data-i="${i}">${st ? `<em>${st}</em>` : ''}<b>${H(short(pl.name || '방안', 40))}</b>${pl.who ? `<small>${H(short(pl.who, 24))}</small>` : ''}` +
        `${pl.gist ? `<span>${H(short(pl.gist, 140))}</span>` : ''}<i>${pols.length ? '내장 자료 있음 · 바로 열기' : '내장 자료 없음 · 확인 뒤 모델로 분석'}</i></button>`;
    }).join('');
    chips += meta.policies.filter(p => !listed.has(p.id)).map(p => `<button type="button" class="tm-planchip" data-act="plan-pol" data-pid="${H(p.id)}"><em>자료</em><b>${H(p.title)}</b><i>원문에 나온 말 · 내장 자료 바로 열기</i></button>`).join('');
    if (chips) h += '<div class="tm-lab">이 장면의 정책·책략 <small>· 하나씩 눌러서 열기</small></div><div class="tm-plans">' + chips + '</div><div class="tm-out" data-out="planview"></div>';
    if (!h) h = `<p class="tm-p">${H(d.x || d.text || '')}</p>`;
    h += `<div class="tm-foot">읽은 범위: 이 메시지 원문 전체${meta.prev || meta.next ? ` + 앞 ${meta.prev}개 · 뒤 ${meta.next}개` : ''} · ${H(meta.conn)}</div>`;
    return h;
  }
  async function commentary(src, box, force) {
    const id = src.id, b = bindOf(id);
    const parts = b ? sceneParts(id) : [];
    const body = parts.map(p => p.body).join('\n');
    if (!b || !body.trim()) { box.innerHTML = '<div class="tm-err">이 메시지의 원문을 찾지 못했어요.</div>'; return; }
    // 스와이프·원문·앞뒤 문맥·고른 대목 가운데 하나라도 달라지면 열쇠가 달라져 새로 읽는다
    const key = 'c:' + D.hash53([b.swipe, src.ko, src.orig || '', sceneSig(parts)].join('\u0001'));
    const pol = topicPolicies(body + '\n' + src.ko);
    const meta = { ...readRange(parts), policies: pol, conn: '' };
    const redo = '<div class="tm-acts"><button type="button" class="tm-btn tm-ghost" data-act="recomm">다시 해설</button></div>';
    const tf = timeFor(id), tnow = timeTag(tf);
    const again = () => commentary(src, box, true);
    const draw = (d, conn, note = '') => { src.plans = arr(d.plans).filter(x => x && (x.name || x.gist)); box.innerHTML = commentaryHtml(d, { ...meta, conn }) + note + redo; };
    const hit = !force && cacheGet(b, key);
    if (hit) {
      let d = hit.d || hit;
      // 예전 판이 끊긴 응답을 통째로 저장해 둔 경우: 읽을 수 있는 데까지 건지고, 못 건지면 없는 것으로 본다
      if (d && typeof d.x === 'string' && !d.people && !d.focus) {
        const j = readJson(d.x);
        if (j.d && (j.d.people || j.d.focus)) {
          draw(j.d, hit.conn || '저장된 해설');
          if (!j.whole) cutBox(box, null, () => commentary(src, box, true), '예전에 받은 해설이 중간에 끊겨 있어요. 위는 받은 데까지입니다.');
          return;
        }
        if (/^\s*[{`]|\*\s{3,}|->|\bWait\b/.test(d.x)) d = null;
      }
      if (d) { draw(d, hit.conn || '저장된 해설', staleTime(hit, tnow) + staleConn(hit, false)); return; }
    }
    // 같은 해설 요청이 이미 가고 있으면(단추를 연달아 누름) 새로 보내지 않고 그 답을 기다린다
    let job = flyingOf(b, key);
    if (!job) {
      const c = await api.ensureConn({ title: '추가 해설', what: `${rangeText(meta)}의 원문을 보냅니다.` });
      if (!c.ok) { cancelled(box, again, !!box.querySelector('[data-act="recomm"]')); return; }
      job = flyingOf(b, key) || fly(b, key, c, () => ask(c));
    }
    const conn = job.conn, mine = claim(box);
    box.innerHTML = `<div class="tm-wait">메시지 원문 전체를 읽고 해설하는 중… <small>${H(connName(conn))}</small></div>`;
    try {
      const r = await job.p;
      if (!mine() || bindGone(b, box)) return;
      draw(r.d, r.label);
      if (r.cut) cutBox(box, conn, again, '해설이 중간에 끊겼어요. 위는 받은 데까지입니다(뒤쪽 인물·질문·책략 목록이 빠졌을 수 있어요).');
    } catch (err) { if (mine()) failBox(box, err, conn, again); }
    /** 모델에 한 번 묻고 결과를 요청한 채팅·메시지에 저장한다 → { d, label, cut } */
    async function ask(conn) {
      const terms = termDigest([body, src.ko], 12, 90);
      const sit = situation(tf.T);
      const prompt = '[장면 원문]\n' + sceneText(parts) +
        `\n\n[독자가 고른 대목 — 한국어 번역문]\n${src.ko}` + (src.orig ? `\n[고른 대목의 원문]\n${src.orig}` : '') +
        (tf.T.year ? `\n\n[작중 시점·장소 — 상태 정보에서 읽은 것]\n${atlas ? atlas.timeLabel(tf.T) : tf.T.year + '년'}${tf.T.seat ? ' · ' + short(tf.T.seat, 40) : ''}` : '') +
        (terms.length ? '\n\n[참고: 사전]\n' + terms.join('\n') : '') +
        (pol.length ? '\n\n[참고: 정책·책략 자료]\n' + policyDigest(pol) : '') +
        (sit ? '\n\n[참고: 정사 형세 — 작중 전개와 다를 수 있음. 본문과 어긋나면 본문을 따른다]\n' + sit : '') +
        '\n\n위 장면을 처음 읽는 독자에게 해설한다. 아래 JSON만 출력한다.\n' +
        '{"focus":"고른 대목이 이 장면에서 무슨 말인지 2~3문장","people":[{"name":"인물 이름","silent":false,"text":"해설문"}],"qa":[{"q":"질문","a":"답"}],' +
        '"plans":[{"name":"방안 이름(짧게)","who":"꺼낸 사람","how":"인용|구상|제안|채택|실행|결과","gist":"무엇을 어떻게 하자는 것인지 한두 문장","quote":"그 방안이 나온 원문 구절(원문 그대로 4~24자)","id":"정책자료 id 또는 빈 문자열"}]}\n' +
        '규칙:\n' +
        '1. people — 장면에서 말하거나 속마음이 드러난 인물마다 하나(최대 5명, 고른 대목을 말한 인물 먼저). 그 인물이 처한 사정, 누구와 어떤 관계인지, 무엇이 아쉬워 협력하는지, 무엇을 얻고 어떤 부담을 지는지, 왜 하필 지금 그 말을 꺼냈는지를 본문에서 읽히는 만큼만 4~6문장으로. 말없이 생각만 드러난 인물은 silent를 true로. 본문에서 확인되지 않는 조건·속셈은 "이 대화에서는 확인되지 않는다"고 쓴다.\n' +
        '2. qa — 이 장면을 읽는 독자가 실제로 궁금해할 질문 3~5개와 답. 이 장면에만 맞는 질문이어야 하고, 고른 대목과 닿은 질문을 먼저 둔다.\n' +
        '3. 누가 요구했고, 누가 옛 고사를 인용했고, 누가 속으로 방안을 떠올렸고, 누가 결정·실행했는지 단계를 섞지 않는다. 떠올리기만 한 일을 실행했다고 쓰지 않는다. 아직 성사되지 않은 거래는 성사되지 않았다고 쓴다.\n' +
        '4. 별명·통칭이 한 사람이 아니라 무리를 가리킬 수 있으면 특정 인물로 단정하지 않는다. 이익을 보는 쪽과 부담을 지는 쪽을 본문대로 구별한다.\n' +
        '5. 선택지·상태창은 뺀 본문이다. 아직 일어나지 않은 일을 일어난 일로 쓰지 않는다.\n' +
        '6. 지명·인명은 원문 한자를 보고 구별한다(예: 荊襄과 南陽은 다른 곳). 참고 자료는 뜻을 풀 때만 쓰고, 작중에 없는 역사 사실을 장면에 덧씌우지 않는다.\n' +
        '7. plans — 대사나 지문에 나온 개별 정책·책략·거래 방안을 하나씩 따로 적는다(최대 5개). 이름난 계책이나 인용한 고사도, 인물이 그 자리에서 처음 떠올린 제안도 적는다. 참고 자료에 없는 방안도 빠뜨리지 않는다(그때 id는 빈 문자열). id는 참고 자료의 정책과 정확히 같은 정책일 때만 적는다. 인물 이름이나 소금·곡식 같은 소재만 겹치면 같은 정책이 아니다. how는 이 장면에서 그 방안이 어디까지 갔는지다(옛일을 끌어온 것은 인용, 속으로만 떠올린 것은 구상, 남에게 말한 것은 제안). 여기서는 목록과 한두 문장 요약만 적고 자세한 분석은 하지 않는다. 방안이 하나도 없으면 빈 배열.\n' +
        '8. 한국어, 쉬운 말, 반말 서술체(~다).';
      const r = await callModel(SYS_READ, prompt, 10000, conn, 'low');
      const j = readJson(r.text), label = connName(conn);
      if (!j.d) {
        // JSON이 아예 아니다: 마침 표시까지 온 글이면 그 글을 해설로 보여 주고, 아니면 끊긴 것으로 본다(생각만 적다 끝난 답 포함)
        if (!r.done || /[{}]/.test(r.text.slice(0, 40))) throw cutError();
        const d = { x: r.text };
        cacheSet(b, key, { d, conn: label, t: tnow });
        return { d, label };
      }
      // 중간에 끊긴 해설: 받은 데까지만 보여 주고 저장하지 않는다
      if (!j.whole) return { d: j.d, label, cut: true };
      cacheSet(b, key, { d: j.d, conn: label, t: tnow });
      return { d: j.d, label };
    }
  }

  /* ───────── 대목 창 (대사 각주 · 드래그한 대목) ───────── */
  let cur = null; // { id, title, ko, orig, part, cands[], who, keys[], fromOrig:Set, plans[] }
  function guessSpeaker(c, q) {
    if (!atlas || !c || !q) return '';
    // 원문이 간체든 번체든 같은 이름으로 찾도록 둘 다 간체로 바꿔 견준다(글자 수는 그대로다)
    const before = D.simp(c.full.slice(Math.max(0, q.at - 48), q.at).split('\n').pop());
    const hits = [];
    for (const p of atlas.people) for (const raw of [p.hanja, ...(p.aliases || [])]) {
      if (!raw || !/[㐀-鿿]/.test(raw)) continue;
      const n = D.simp(raw);
      for (let i = before.indexOf(n); i >= 0; i = before.indexOf(n, i + 1)) hits.push({ at: i, len: n.length, name: p.name });
    }
    // 대사에 가장 가까운 이름을 고르되, ‘曹操对刘备说’의 刘备처럼 듣는 사람 표지(对·向·问 등) 바로 뒤에 온 이름은 말한 이로 보지 않는다
    hits.sort((x, y) => y.at - x.at || y.len - x.len);
    const sp = hits.find(h => !LISTENER.test(before.slice(0, h.at)));
    return sp ? sp.name : '';
  }
  const LISTENER = /(?:[对對向朝冲衝跟问問谓謂]|告诉|告訴|看着|看著|望着|望著|指着|指著|盯着|盯著)\s*$/;
  function termChips(keys, fromOrig) {
    return keys.map(k => { const r = api.term(k); return r ? `<button type="button" class="tm-term${fromOrig.has(k) ? ' tm-fromorig' : ''}" data-k="${H(k)}" style="--c:${api.catColor(r[0])}">${H(k)}${r[1] ? ` <small>${H(r[1])}</small>` : ''}</button>` : ''; }).join('');
  }
  const outBox = name => pBody.querySelector(`[data-out="${name}"]`);
  function renderCur(auto) {
    if (!cur) return;
    const keys = cur.keys.slice(), fromOrig = new Set(cur.fromOrig || []);
    if (cur.orig && cur.scan) for (const h of D.scanHan(lex, cur.orig, 12)) { const k = h.keys.find(x => api.term(x)); if (k && !keys.includes(k)) { keys.push(k); fromOrig.add(k); } }
    let sub = '';
    if (cur.who) sub += `말한 이(원문 앞글로 추정) <b>${H(cur.who)}</b>`;
    if (cur.orig) sub += `<details${cur.picked ? ' open' : ''}><summary>${cur.picked ? '원문 (후보에서 직접 고름)' : cur.part ? '이 대목이 들어 있는 원문 보기' : '원문 보기'}</summary><div lang="zh">${H(cur.orig)}</div></details>`;
    let unsure = '';
    if (!cur.orig && cur.han) {
      unsure = '<div class="tm-usub tm-unsure">번역문과 원문의 대사·문단이 꼭 맞지 않아 이 대목의 원문 자리를 확실히 짚지 못했어요. ' +
        (cur.cands.length ? '아래 후보 가운데 맞는 원문을 누르면 그 원문으로 풀이합니다. 고르지 않아도 추가 해설은 메시지 원문 전체를 읽어요.' : '추가 해설은 메시지 원문 전체를 읽습니다.') + '</div>' +
        cur.cands.map((t, i) => `<button type="button" class="tm-cand" data-act="cand" data-j="${i}" lang="zh">${H(short(t, 160))}</button>`).join('');
    }
    openPanel(cur.title,
      `<div class="tm-uq${cur.clip ? ' tm-clip' : ''}">${cur.quoted ? '“' + H(cur.ko.replace(/^[“"「『\s]+|[”"」』\s]+$/g, '')) + '”' : H(cur.ko)}</div>` + (sub ? `<div class="tm-usub">${sub}</div>` : '') + unsure +
      (keys.length ? `<div class="tm-lab">이 대목에 나온 말${fromOrig.size ? ' <small>· 점선은 원문에서 찾은 말</small>' : ''}</div><div class="tm-terms">${termChips(keys, fromOrig)}</div><div class="tm-termbox"></div>` : '') +
      '<div class="tm-acts"><button type="button" class="tm-btn" data-act="para">쉬운 풀이</button><button type="button" class="tm-btn tm-accent" data-act="comm">추가 해설</button><button type="button" class="tm-btn" data-act="plan">책략 분석</button></div>' +
      (cur.wordAlt ? '<div class="tm-alt">낱말 하나의 뜻이 궁금했다면 <button type="button" class="tm-link" data-act="asword">낱말 뜻으로 보기</button></div>' : '') +
      '<div class="tm-out" data-out="para"></div><div class="tm-out" data-out="comm"></div><div class="tm-out" data-out="plan"></div>');
    const b = bindOf(cur.id);
    const hit = paraHit(b, cur.ko, cur.orig);
    if (hit) paraphrase(cur, outBox('para'), false); // 저장된 풀이를 그대로 보여 준다(모델을 부르지 않음)
    if (auto === 'comm') commentary(cur, outBox('comm'), false);
    else if (auto === 'plan') showPlans(outBox('plan'));
    else if (auto === 'para' && !hit) paraphrase(cur, outBox('para'), false);
  }
  function openUtterance(sup) {
    const el = sup.closest('.mes_text'), m = msgOf(sup);
    if (!el || !m) return;
    const i = +sup.dataset.u, ko = sup._tmText || '';
    const c = sceneCache(el);
    const al = c ? alignment(el) : null;
    const qEl = sup.previousElementSibling && sup.previousElementSibling.tagName === 'Q' ? sup.previousElementSibling : null;
    const flat = s => String(s || '').replace(QCH, '');
    let qi = -1;
    if (c && c.ko) {
      qi = qEl ? c.ko.quotes.findIndex(x => x.el === qEl) : -1;
      if (qi < 0) qi = c.ko.quotes[i] && flat(c.ko.quotes[i].text) === flat(ko) ? i : c.ko.quotes.findIndex(x => flat(x.text) === flat(ko));
    }
    const aq = qi >= 0 && al ? al.q[qi] : null;
    const orig = c && c.han && aq && aq.sure ? aq.orig : '';
    const keys = [];
    (qEl ? qEl.querySelectorAll('.wx[data-k]') : []).forEach(s => { if (!keys.includes(s.dataset.k)) keys.push(s.dataset.k); });
    cur = { id: m.id, title: `대사 [${i + 1}]`, ko, orig, part: !!(orig && aq && aq.kind === '2:1'), quoted: true, scan: true, han: !!(c && c.han), who: orig ? guessSpeaker(c, c.quotes[aq.j[0]]) : '',
      cands: c && c.han && aq && !orig ? aq.cands.map(j => c.quotes[j].text) : [], keys, fromOrig: [], plans: [] };
    renderCur('');
  }
  /** 드래그한 대목에서 여는 창. auto: 'comm'(추가 해설) | 'plan'(책략 분석) | 'para' */
  function openPassage(id, ko, auto, sel) {
    id = Number(id);
    if (!Number.isInteger(id) || !ctx().chat[id]) { api.notify('info', '채팅 메시지 안에서 고른 글만 쉬운 풀이·추가 해설·책략 분석을 볼 수 있어요.'); return false; }
    const s = sel || {};
    // 대사 하나를 통째로 골랐으면 그 대사의 원문이 곧 고른 글의 원문이고, 일부만 골랐으면 ‘고른 글이 들어 있는 원문’이다
    cur = { id, title: auto === 'plan' ? '책략 분석' : auto === 'comm' ? '추가 해설' : '고른 대목', ko, orig: s.seg || '', part: !!s.seg && (!s.whole || !!s.partial), quoted: !!s.whole, clip: true, scan: false,
      han: !!s.han, who: '', cands: s.seg ? [] : (s.cands || []), keys: [], fromOrig: [], plans: [], wordAlt: String(ko).trim().length <= 20, sel: s };
    renderCur(auto);
    return true;
  }
  const openCommentary = (id, focus, sel) => openPassage(id, focus, 'comm', sel);
  panel.addEventListener('click', e => {
    const t = e.target.closest('.tm-term');
    if (t) {
      const r = api.term(t.dataset.k), box = pBody.querySelector('.tm-termbox');
      if (r && box) box.innerHTML = `<div class="tm-tcard" style="--c:${api.catColor(r[0])}"><b>${H(t.dataset.k)}</b>${r[1] ? ` <span lang="zh">${H(r[1])}</span>` : ''}<p>${H(r[2])}</p>${r[3] ? `<small>${H(r[3])}</small>` : ''}</div>`;
      return;
    }
    const b = e.target.closest('[data-act]');
    if (!b || !cur) return;
    const act = b.dataset.act;
    if (act === 'para') paraphrase(cur, outBox('para'), false);
    else if (act === 'comm' || act === 'recomm') commentary(cur, outBox('comm'), act === 'recomm');
    else if (act === 'plan') showPlans(outBox('plan'));
    else if (act === 'plan-free') analyzePlan({ ko: cur.ko, orig: cur.orig }, outBox('planfree'));
    else if (act === 'cand') { cur.orig = cur.cands[+b.dataset.j] || ''; cur.picked = true; cur.part = !cur.quoted; renderCur(''); }
    else if (act === 'asword') { const ko = cur.ko, sel = cur.sel || null; closePanel(); api.lookupWord(ko, sel); }
    else if (act === 'plan-scene') {
      const p = atlas && atlas.policies.find(x => x.id === b.dataset.pid), slot = b.closest('.tm-pol').querySelector('[data-out="scene"]');
      if (p && slot) analyzePlan({ name: p.title, policy: p, ko: cur.ko, orig: cur.orig }, slot);
    } else if (act === 'plan-chip' || act === 'plan-pol') {
      const slot = outBox('planview');
      if (!slot) return;
      pBody.querySelectorAll('.tm-planchip.on').forEach(x => x.classList.remove('on'));
      b.classList.add('on');
      if (act === 'plan-pol') { const p = atlas.policies.find(x => x.id === b.dataset.pid); if (p) slot.innerHTML = policyHtml(p, true); }
      else {
        const pl = cur.plans[+b.dataset.i];
        if (!pl) return;
        const pols = planPolicies(pl);
        // 내장 자료가 있으면 모델을 부르지 않고 바로 연다. 없으면 한 번 확인한 뒤 모델로 분석한다
        if (pols.length) slot.innerHTML = `<div class="tm-lab">${H(pl.name || '방안')} <small>· 내장 자료 (모델 호출 없음)</small></div>` + pols.map(p => policyHtml(p, true)).join('');
        else analyzePlan({ name: pl.name, who: pl.who, quote: pl.quote, gist: pl.gist }, slot);
      }
      slot.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });

  /* ───────── 형세도 ───────── */
  const INK = M.MAP_THEMES.ink;
  const hueColor = hue => (M.FACTION_HUES[hue] || M.FACTION_HUES.gray)[2];
  // 창은 열 때마다 body의 맨 끝에 붙인다(다른 확장·테마의 창 밑에 깔리지 않게). 닫으면 떼어 낸다.
  const at = document.createElement('div');
  at.id = 'tm-atlas';
  at.setAttribute('role', 'dialog');
  at.setAttribute('aria-label', '삼국지 형세도');
  at.innerHTML = '<div class="tm-at"></div>';
  const atBox = at.firstChild;
  // latest: 가장 최근 답변까지를 기준으로 보는가(참) / 예전 메시지 하나의 시점을 보는가(거짓)
  const S = { open: false, mode: 'history', T: null, area: null, mesId: 0, latest: true, manual: false, edit: false, clue: null, logErr: null, tabNote: '', pop: null, status: '', readErr: '', pushed: false };
  // colorPoint: 열려 있는 ‘지배 세력 고치기’ 칸. landTarget: 그 칸에서 고른 곳(주 전체·성). 지역을 옮기면 비운다
  let colorPoint = null, lastAreaTap = null, landTarget = null;
  const emptyT = () => ({ year: null, month: null, day: null, season: null, eraKo: '', anchor: null, here: null, seat: '', src: '' });
  const okMsg = m => !!m && !m.is_system && typeof m.mes === 'string' && !!m.mes.trim();
  const lastOk = () => { const chat = ctx().chat || []; for (let i = chat.length - 1; i >= 0; i--) if (okMsg(chat[i])) return i; return Math.max(0, chat.length - 1); };
  const squash = s => String(s).replace(/\s+/g, '');
  const bodyOf = m => squash(D.splitMessage(m.mes).body || m.mes);
  /** 그 메시지가 요청문(공백을 뺀 글)에 들어 있는가: 본문 세 군데에서 뗀 구절 가운데 둘 이상이 있으면 들어 있다고 본다(정규식 확장이 조금 바꿔도 견디게) */
  const inHay = (hay, m) => {
    const b = bodyOf(m);
    if (!b) return true;
    if (b.length < 24) return hay.includes(b);
    const cut = r => b.substr(Math.floor((b.length - 20) * r), 20);
    return [0.15, 0.5, 0.85].filter(r => hay.includes(cut(r))).length >= 2;
  };

  /* 지금 RP 모델이 받는 맥락을 채팅별로 기억한다.
     · real: 본 RP 생성 때 실제로 나간 요청문 (요약 확장이 끼워 넣은 것까지 그대로)
     · dry : 실리태번이 보내지 않고 조립만 해 본 요청문(토큰을 셀 때 수시로 만든다. 형세도를 읽기 직전에도 한 번 만들게 한다)
     다른 확장의 요약·번역 요청과 이 확장의 분석 요청에도 같은 이벤트가 오므로, 본 RP 생성이 진행되는 동안 온 것 가운데
     최근 대화가 들어 있고 가장 큰 것만 RP 요청으로 잡는다. */
  const prompts = new Map(); // chatId → { real, dry } 각각 { raw|parts, n(그때의 메시지 수), seq, win }
  let rpOpen = false, rpWin = 0, promptSeq = 0;
  const flatContent = c => (typeof c === 'string' ? c : arr(c).map(x => (x && typeof x.text === 'string' ? x.text : '')).join('\n'));
  const partsOf = e => (e ? e.parts || (e.parts = arr(e.raw).map(m => ({ role: (m && m.role) || '', text: flatContent(m && m.content) })).filter(p => p.text.trim())) : []);
  const sizeOf = e => (e.size != null ? e.size : (e.size = partsOf(e).reduce((a, p) => a + p.text.length, 0)));
  const hasChat = parts => {
    const chat = ctx().chat || [], hay = squash(parts.map(p => p.text).join('\n'));
    let seen = 0;
    for (let i = chat.length - 1; i >= 0 && seen < 4; i--) { if (!okMsg(chat[i]) || !bodyOf(chat[i])) continue; seen++; if (inHay(hay, chat[i])) return true; }
    return seen === 0;
  };
  const chatIn = e => (e.hc != null ? e.hc : (e.hc = partsOf(e).length > 0 && hasChat(partsOf(e))));
  try {
    const { eventSource, eventTypes } = ctx();
    const keep = (entry, kind) => {
      if (ownCalls > 0) return;
      const id = chatIdNow(), cur = prompts.get(id) || {};
      entry.n = (ctx().chat || []).length;
      entry.seq = ++promptSeq;
      // 이 요청문을 조립할 때의 주입 글. 나중에 주입 변수가 바뀌어도, 실제로 조립된 글을 기준으로 삼는다
      entry.inj = {};
      try { for (const [k, v] of Object.entries(ctx().extensionPrompts || {})) if (v && typeof v.value === 'string' && v.value.trim()) entry.inj[k] = v.value; } catch {}
      if (kind === 'real') {
        if (!rpOpen || !chatIn(entry)) return;
        entry.win = rpWin;
        if (cur.real && cur.real.win === rpWin && sizeOf(cur.real) > sizeOf(entry)) return;
      }
      cur[kind] = entry;
      prompts.delete(id);
      prompts.set(id, cur);
      if (prompts.size > 4) prompts.delete(prompts.keys().next().value);
    };
    const shut = () => { rpOpen = false; };
    if (eventTypes.GENERATION_STARTED) eventSource.on(eventTypes.GENERATION_STARTED, (type, _opt, dry) => { if (dry || type === 'quiet') return; rpOpen = true; rpWin++; });
    if (eventTypes.GENERATION_ENDED) eventSource.on(eventTypes.GENERATION_ENDED, shut);
    if (eventTypes.GENERATION_STOPPED) eventSource.on(eventTypes.GENERATION_STOPPED, shut);
    if (eventTypes.CHAT_COMPLETION_PROMPT_READY) eventSource.on(eventTypes.CHAT_COMPLETION_PROMPT_READY, d => { if (d && Array.isArray(d.chat)) keep({ raw: d.chat.slice() }, d.dryRun ? 'dry' : 'real'); });
    if (eventTypes.GENERATE_AFTER_COMBINE_PROMPTS) eventSource.on(eventTypes.GENERATE_AFTER_COMBINE_PROMPTS, d => { if (d && typeof d.prompt === 'string' && d.prompt.trim()) keep({ parts: [{ role: 'prompt', text: d.prompt }] }, d.dryRun ? 'dry' : 'real'); });
  } catch {}
  /** 실리태번에게 ‘보내지는 않고 요청문만 조립’해 보게 한다(실리태번이 토큰을 셀 때 스스로 하는 일과 같다). 모델을 부르지 않는다 */
  async function dryPrompt() {
    const c = ctx();
    if (typeof c.generate !== 'function' || document.body.dataset.generating) return false;
    try { await Promise.race([c.generate('normal', {}, true), new Promise(r => setTimeout(r, 7000))]); return true; }
    catch (e) { console.warn('[삼국지 형세도] 요청문 미리 조립 실패', e); return false; }
  }
  /** 이 채팅에서 지금 쓸 RP 맥락: 최근 대화가 들어 있는 것 가운데 가장 나중에 만들어진 요청문 */
  function contextNow() {
    const lp = prompts.get(chatIdNow());
    if (!lp) return null;
    const list = [['real', lp.real], ['dry', lp.dry]].filter(x => x[1] && chatIn(x[1])).sort((a, b) => b[1].seq - a[1].seq);
    return list.length ? { e: list[0][1], kind: list[0][0] } : null;
  }

  const tidy = s => String(s || '')
    .replace(/<(choices?|options?|think(?:ing)?|style|script)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/```(?:html|css|js|javascript|xml|svg)\b[\s\S]*?```/gi, '')
    .replace(/!\[[^\]]*\]\([^)]*\)|<img\b[^>]*>/gi, '').trim();
  const pointKey = () => (S.latest ? 'now' : 'm' + S.mesId);

  function controlAnchor(msg) {
    if (!msg || typeof msg.mes !== 'string') return '';
    return D.hash53(JSON.stringify([msg.send_date || msg.mes, msg.name, !!msg.is_user, msg.swipe_id ?? 0]));
  }
  function controlIndices(chat) {
    const indices = new Map();
    chat.forEach((msg, i) => {
      const anchor = controlAnchor(msg);
      if (anchor) indices.set(anchor, indices.has(anchor) ? -1 : i);
    });
    return indices;
  }
  function controlPoint() {
    const mesId = S.latest ? lastOk() : S.mesId;
    const c = ctx(), msg = (c.chat || [])[mesId], chatId = chatIdNow();
    if (!msg || !c.chatMetadata) return null;
    return { chatId, metadata: c.chatMetadata, mesId, anchor: controlAnchor(msg), textHash: D.hash53(msg.mes || '') };
  }
  function controlPointIsCurrent(point) {
    if (!S.open || S.mode !== 'log' || !point?.anchor) return false;
    const current = controlPoint();
    return !!current && point.chatId === current.chatId && point.metadata === current.metadata &&
      point.mesId === current.mesId && point.anchor === current.anchor && point.textHash === current.textHash;
  }
  /* ───────── 작중 지배권: 독자가 고친 값과 모델이 원문에서 확인한 판단의 이력 ─────────
     채팅 기록(chatMetadata.tm_samguk)에 거점별로 쌓는다. 거점 id는 주 이름, 'region:군 id', 'city:성 이름'이다.
     · territory[id] — 독자가 직접 고친 값 { mesId, anchor, key, name, hue, t }. key가 ''이면 그 시점부터 그 범위의 앞선 기록을 걷는다.
       (주 단위 줄은 rc.4가 저장하던 모양 그대로라 예전 지정이 이어진다)
     · events[id]    — 모델이 인용과 함께 적은 판단 { mesId, anchor, key, name, hue, ruler, quote, at, memo, st, seen, ref, no, clash, read, t }.
       st: 모델의 판단 그대로다. 'now' 그 읽기의 기준 시점에 이 세력이 주인이라고 확정 · 'past' 있었던 일이지만 기준 시점의 상태는 아님 ·
           'open' 소문·계획이거나 사실인지·언제 일인지 가릴 수 없음 · 'no' 글이 사실이 아니라고 밝힘. 지도에는 'now'만 쓴다.
       memo: 인용이 대화가 아니라 줄거리 기억에 있다(근거가 든 메시지를 짚을 수 없어 읽은 시점의 메시지에 건다).
       seen: 이 줄을 ‘지금의 주인’이라고 확정한 읽기들의 기준 시점(메시지). ref: 그 읽기에서 모델에게 알려 준 이 거점의 상태.
       no: 사실이 아니라고 한 근거 구절. clash: 한 답에 서로 다른 세력이 함께 ‘지금의 주인’으로 적혀 하나로 이을 수 없었다(st는 'open').
       (rc.8까지의 줄은 st 대신 held·after를 쓴다. 읽을 때 landSt가 그때의 뜻대로 옮겨 읽는다)
     어느 줄이 이기는지는 볼 때마다 가린다(landState). 다시 읽어도 앞서 적은 줄을 먼저 지우지 않는다: 새 답에 빠졌다는 것은 바뀌었다는 근거가 아니다.
     줄이 힘을 잃는 것은 ① 모델이 같은 근거를 다시 읽고 확정을 거두거나 사실이 아니라고 했을 때 ② 더 나중 시점의 확정이 생겼을 때
     ③ 근거가 든 메시지가 고쳐지거나 지워지거나 스와이프로 바뀌었을 때(볼 때마다 그 메시지의 지금 본문에 인용이 남아 있는지 확인한다)뿐이다. */
  const LAND = new Map();
  if (map) {
    const areas = map.overview.areas;
    for (const a of areas) LAND.set(a.id, { tid: a.id, lv: 'area', rank: 1, area: a.id, name: a.id.replace(/\(.*\)/, ''), unit: '주 전체' });
    map.regions.forEach(r => {
      const a = areas[r.macro];
      if (a) LAND.set('region:' + r.id, { tid: 'region:' + r.id, lv: 'region', rank: 2, area: a.id, region: r.id, name: r.name || r.id, unit: '군' });
    });
    map.cities.forEach(c => {
      const a = areas[c.macro], r = map.regions[c.region];
      if (a && r) LAND.set('city:' + c.name, { tid: 'city:' + c.name, lv: 'city', rank: 3, area: a.id, region: r.id, city: c.name, name: c.name, unit: '성', x: c.x, y: c.y });
    });
  }
  const landIdOf = loc => !loc || !loc.areas || loc.areas.length !== 1 ? '' : loc.lv === 'area' ? loc.areas[0] : loc.lv + ':' + (loc.lv === 'city' ? loc.city : loc.region);
  /** 그 거점을 덮는 범위: 좁은 것부터(성 → 군 → 주) */
  const landScopes = info => (info.lv === 'city' ? [info, LAND.get('region:' + info.region), LAND.get(info.area)]
    : info.lv === 'region' ? [info, LAND.get(info.area)] : [info]).filter(Boolean);
  const landLabel = info => (info.lv === 'area' ? info.name : `${info.name}(${info.unit})`);

  const LAND_ST = new Set(['now', 'past', 'open', 'no']);
  /** 이력 한 줄의 상태. rc.8까지의 줄(held·after)은 그때의 뜻대로 옮겨 읽는다: 반영하던 줄은 확정, 앞선 일이라던 줄은 과거, 나머지 보류는 미확정 */
  const landSt = raw => (LAND_ST.has(raw.st) ? raw.st : raw.held ? (raw.after === false ? 'past' : 'open') : 'now');
  /** 저장된 이력을 읽어, 어느 시점에 어느 줄이 지도에 쓰이는지 가린다. 모델은 부르지 않는다.
   *  사건의 뜻이나 선후는 여기서 다시 따지지 않는다. 모델이 ‘지금의 주인’이라고 확정한 줄(st 'now')만 쓰고, 가리는 것은 ‘어느 메시지 시점의 판단인가’뿐이다.
   *  규칙: ① 독자가 고친 값은 더 좁은 범위의 것이 넓은 것보다 앞선다(성 > 군 > 주). 같은 범위에서는 나중 것.
   *        ② 모델이 확정한 줄이 독자가 고친 값을 넘으려면: 고친 범위와 같거나 더 좁은 거점의 것이고, 모델이 그 고친 값(또는 그 뒤의 상태)을 전달받은 채로 확정했고(ref),
   *           대화에서 나온 것이면 고친 메시지보다 뒤의 메시지에 근거가 있다. 넘지 못한 줄은 확인할 후보로 남는다.
   *        ③ 모델이 확정한 줄끼리는 더 나중 시점의 판단이 앞선다. 줄의 시점은 근거가 적힌 메시지(i)다. 다만 모델이 어느 메시지까지 읽고 확정했는지(seen)를 함께 본다:
   *           보는 시점이 그 읽기 시점 이후면 그 줄은 그 읽기 시점의 판단으로 친다(#3까지 읽고 ‘#2에서 수복한 유비가 지금 주인’이라고 했다면 #3 시점의 주인은 유비다).
   *           시점이 같으면 더 좁은 범위, 그다음은 더 나중에 내린 판단. 본문에서의 자리나 응답 배열의 순서는 보지 않는다.
   *        ④ 확정이 아닌 줄(과거 'past' · 미확정 'open' · 사실 아님 'no')은 어느 시점에도 지도에 쓰지 않는다. 이력에는 남는다. */
  function landState(point) {
    const chat = ctx().chat || [], box = point?.metadata?.tm_samguk || {};
    const cache = new Map();
    let indices = null; // 이력이 있을 때에만 메시지 자리를 센다
    const indexOf = row => {
      if (!row || !Number.isInteger(row.mesId) || row.mesId < 0 || !row.anchor) return -1;
      const i = (indices ||= controlIndices(chat)).get(row.anchor);
      // 날짜가 없는 옛 메시지는 같은 자리에 같은 본문이 있을 때에만 신뢰한다.
      return i == null || i < 0 || (i !== row.mesId && !chat[i].send_date) ? -1 : i;
    };
    const rowsOf = tid => {
      if (cache.has(tid)) return cache.get(tid);
      const info = LAND.get(tid), out = [];
      const add = (list, src) => {
        if (!Array.isArray(list)) return;
        for (const raw of list) {
          if (!raw || typeof raw !== 'object') continue;
          const key = typeof raw.key === 'string' ? raw.key : '';
          if (src === 'model' && !key) continue;
          const i = indexOf(raw);
          const talk = src === 'model' && !raw.memo;
          // 예전 판이 같은 메시지의 같은 변화를 두 줄로 적어 둔 것은 한 줄로 본다(지우면 함께 지운다).
          // 같은 구절일 때만 그렇다: 같은 메시지·같은 세력이라도 구절이 다르면 다른 사건이다(‘차지했다는 소문’과 그 뒤 ‘실제로 차지함’)
          const twin = talk && raw.anchor ? out.find(r => r.src === 'model' && !r.memo && r.raw.anchor === raw.anchor && r.key === key && quoteSame(r.raw.quote, raw.quote)) : null;
          if (twin) { twin.dups.push(raw); continue; }
          // gone: 대화에서 인용한 줄인데 그 메시지의 지금 본문에 인용이 없다(읽은 뒤 본문이 고쳐졌다)
          // moved: 인용은 남아 있지만 인용이 든 문단이 읽을 때와 다르다(‘…는 헛소문이다’가 덧붙었을 수 있다). 다시 확인하기 전에는 쓰지 않는다
          const spot = talk && i >= 0 ? quoteSpot(raw.quote, chat[i]) : null;
          const st = src === 'model' ? landSt(raw) : 'now';
          // seen: 이 줄을 확정한 읽기들의 기준 시점 가운데 지금 채팅에서 자리를 찾을 수 있는 것
          const seen = src === 'model' && Array.isArray(raw.seen) ? raw.seen.map(indexOf).filter(n => n >= 0) : [];
          out.push({ tid, info, src, raw, i, key, clear: !key, memo: !!raw.memo, st, held: st !== 'now', seen, t: Number(raw.t) || 0, dups: [],
            gone: talk && i >= 0 && !spot, moved: !!spot && !!raw.ctx && spot.ctx !== raw.ctx, pos: spot ? spot.pos : -1 });
        }
      };
      if (info) { add(box.territory?.[tid], 'manual'); add(box.events?.[tid], 'model'); }
      cache.set(tid, out);
      return out;
    };
    const p0 = point ? point.mesId : -1;
    const later = (a, b) => a.i > b.i || (a.i === b.i && a.t >= b.t);
    function resolve(tid, p = p0) {
      const info = LAND.get(tid), rows = [];
      if (!info || p < 0) return { info, row: null, manual: null, rows };
      for (const scope of landScopes(info)) {
        const own = rowsOf(scope.tid).filter(r => r.i >= 0 && r.i <= p && !r.gone && !r.moved);
        // ‘여기부터 바탕으로’: 그 범위에서 그때까지 쌓인 줄을 걷는다
        const cut = Math.max(-1, ...own.filter(r => r.clear).map(r => r.i));
        for (const r of own) if (!r.clear && r.i > cut) rows.push(r);
      }
      let manual = null;
      for (const r of rows) {
        if (r.src !== 'manual') continue;
        if (!manual || r.info.rank > manual.info.rank || (r.info.rank === manual.info.rank && later(r, manual))) manual = r;
      }
      // (rc.8까지의 줄은 모델이 ‘고친 값보다 뒤의 일’이라고 답했을 때에만 고친 값을 넘는다. 새 줄은 확정이라는 판단이 곧 그 뜻이다)
      const beats = r => r.st === 'now' && (!manual || (r.info.rank >= manual.info.rank && (r.raw.st ? true : r.raw.after === true) &&
        indexOf(r.raw.ref) >= manual.i && (r.memo || r.i > manual.i)));
      // 줄의 시점: 근거가 적힌 메시지. 보는 시점까지의 읽기에서 확정됐다면 그 읽기의 기준 시점
      const when = r => Math.max(r.i, ...r.seen.filter(n => n <= p));
      let event = null, at = -1;
      for (const r of rows) {
        if (r.src !== 'model' || !beats(r)) continue;
        const w = when(r);
        if (!event || w > at || (w === at && (r.info.rank > event.info.rank || (r.info.rank === event.info.rank && r.t >= event.t)))) { event = r; at = w; }
      }
      return { info, row: event || manual, manual, rows };
    }
    /** 지도에 쓰지 않았지만 독자가 확인해 볼 만한 모델의 줄: 모델이 확정하지 않은 후보(미확정)와, 확정했지만 독자가 고친 값을 넘지 못한 줄.
     *  지금 쓰는 줄과 세력이 다르고 그 줄보다 앞선 메시지의 것이 아닐 때에만 묻는다. 과거·사실 아님으로 판단된 줄은 묻지 않는다(이력에는 남는다) */
    function asks(tid, p = p0) {
      const res = resolve(tid, p), cur = res.row;
      return res.rows.filter(r => r.tid === tid && r.src === 'model' && r !== cur && r.key !== (cur ? cur.key : null) &&
        (r.st === 'open' || (r.st === 'now' && !!cur && cur.src === 'manual')) &&
        (!cur || r.i > cur.i || (r.i === cur.i && r.t >= cur.t)));
    }
    const ids = new Set([...Object.keys(box.territory || {}), ...Object.keys(box.events || {})].filter(id => LAND.has(id)));
    return { point, p: p0, ids, rowsOf, resolve, asks, indexOf };
  }

  const landSaving = new WeakSet();
  /** 이력을 고치고 채팅 기록에 저장한다. change(box)는 되돌리는 함수를 돌려준다(바꿀 것이 없으면 null). 저장에 실패하면 되돌린다 */
  async function landEdit(point, change) {
    const c = ctx(), md = point?.metadata, save = c.saveMetadata || c.saveChat;
    if (!md || md !== c.chatMetadata || point.chatId !== chatIdNow() || landSaving.has(md)) return false;
    if (point.chatId && typeof save !== 'function') return false;
    const undo = change(md.tm_samguk ||= {});
    if (!undo || !point.chatId) return true;
    landSaving.add(md);
    try {
      if (await save.call(c) !== false) return true;
    } catch (error) {
      console.warn('[삼국지 형세도] 지배 세력 저장 실패', error);
    } finally {
      landSaving.delete(md);
    }
    undo();
    return false;
  }
  const landList = (box, name, tid) => (Array.isArray(box[name]?.[tid]) ? box[name][tid] : []);
  const landPut = (box, name, tid, rows) => {
    const table = box[name] ||= {}, old = table[tid];
    if (rows.length) table[tid] = rows; else delete table[tid];
    return () => { if (old === undefined) delete table[tid]; else table[tid] = old; };
  };
  /** 지금 보는 시점에서 그 거점의 세력을 직접 정한다. choice가 없으면 ‘여기부터 바탕으로’ */
  function setLand(point, tid, choice) {
    if (!controlPointIsCurrent(point) || !LAND.has(tid)) return false;
    const chat = ctx().chat || [];
    if (controlIndices(chat).get(point.anchor) !== point.mesId) return false;
    const { mesId, anchor } = point, dated = !!chat[mesId].send_date;
    const atPoint = row => row?.anchor === anchor && (row.mesId === mesId || dated);
    return landEdit(point, box => {
      const edit = { mesId, anchor, key: choice ? choice.key : '', ...(choice && { name: choice.name, hue: choice.hue }), t: Date.now() };
      return landPut(box, 'territory', tid, [...landList(box, 'territory', tid).filter(row => !atPoint(row)), edit]);
    });
  }
  /** 이력의 한 줄을 지운다(직접 고친 값을 물리거나, 모델의 줄을 버린다) */
  function dropLand(point, row) {
    const name = row.src === 'manual' ? 'territory' : 'events';
    if (!point || row.i > point.mesId) return false; // 보고 있는 시점보다 뒤의 기록은 여기서 지우지 않는다
    return landEdit(point, box => {
      const rows = landList(box, name, row.tid);
      const gone = new Set([row.raw, ...(row.dups || [])]);
      // 예전 판(rc.8까지)이 같은 메시지의 같은 변화를 구절만 달리해 두 줄로 적어 둔 것은 함께 지운다(한 줄만 지우면 남은 줄로 그대로 그려진다)
      if (name === 'events' && !row.raw.st && !row.raw.memo && row.raw.anchor) for (const x of rows) if (x && !x.st && !x.memo && x.anchor === row.raw.anchor && x.key === row.raw.key) gone.add(x);
      return rows.includes(row.raw) ? landPut(box, name, row.tid, rows.filter(x => !gone.has(x))) : null;
    });
  }

  /** 읽기 전에: 지금 지도에 이미 반영된 작중 지배(독자가 고친 값, 앞선 읽기에서 확정한 상태).
   *  모델은 이 상태에서 출발해 그 뒤의 변화만 가린다. 같은 시점에서 다시 읽을 때에도 지난번에 확정한 줄을 빼지 않는다:
   *  빼고 물으면 모델은 이미 확인된 사실을 모르는 채 읽고, 새 답에 그 사실이 빠지면 지도가 뒤집힌다.
   *  응답이 오면 무엇을 알려 주고 받은 판단인지 함께 적어 둔다(ref) */
  function landShown(upto, redo = null) {
    const c = ctx(), msg = (c.chat || [])[upto];
    if (!msg || !c.chatMetadata) return [];
    const st = landState({ metadata: c.chatMetadata, mesId: upto });
    const out = [];
    for (const tid of st.ids) {
      const row = st.resolve(tid, upto).row;
      if (!row || row.tid !== tid) continue;
      // 재분석: 이번에 보내는 글에서 나온 자동 판단은 전제로 알려 주지 않는다(직접 고친 값과, 보내는 글에 실리지 않은 기록은 알려 준다)
      if (redo && row.src === 'model' && sentHas(redo.segs, row.raw.quote, row.memo, row.raw.anchor)) continue;
      out.push({ tid, key: row.key, name: row.raw.name || row.key, src: row.src, memo: row.memo, mesId: row.i, anchor: row.raw.anchor });
    }
    // 독자가 직접 고친 값은 빠뜨리지 않는다(빠지면 모델이 그 값을 모른 채 옛일을 새 변화로 적는다). 모델이 확인한 변화는 최근 것부터 싣는다
    const by = (a, b) => a.mesId - b.mesId;
    return [...out.filter(x => x.src === 'manual').sort(by).slice(-90), ...out.filter(x => x.src !== 'manual').sort(by).slice(-40)].sort(by);
  }
  /** 그 구절이 이번에 보낸 글에 실려 있는가. 재분석이 다시 가리는 범위다: 모델이 다시 읽지 못한 기록(한도로 빠진 앞부분, 끈 출처, 범위 밖)은 건드리지 않는다 */
  const sentHas = (segs, quote, memo, anchor) => {
    const parts = quoteParts(quote);
    return !!parts && (segs || []).some(s => s && (memo ? s.messageId == null : s.anchor != null && s.anchor === anchor) && partsAt(parts, s.sq3 || (s.sq3 = qNorm(s.sq))) >= 0);
  };
  /** 두 인용이 같은 구절을 가리키는가(한쪽이 다른 쪽을 품어도 같다) */
  const quoteSame = (a, b) => { a = qNorm(a); b = qNorm(b); return !!a && !!b && (a.includes(b) || b.includes(a)); };
  /** 읽은 결과의 지배 판단을 이력에 적는다. 세력의 열쇠·이름·색은 그 시점의 지도(factionOf)로 정한다.
   *  무엇이 지금의 상태인지는 모델의 판단(st)을 그대로 따른다. 여기서 하는 일은 그 판단을 이 채팅의 맞는 메시지·맞는 거점에 거는 것뿐이다.
   *  · 앞서 적은 줄은 먼저 지우지 않는다. 새 답에 빠진 사실은 그대로 유효하다(바뀌었다는 근거가 없다).
   *  · 확정('now'): 근거가 적힌 메시지에 걸고, 이 읽기의 기준 시점(seen)을 함께 적는다. 이미 그렇게 그려져 있으면 줄을 늘리지 않는다.
   *  · 과거('past')·미확정('open'): 기록으로만 남긴다. 이미 확정된 줄을 후보나 옛 기록으로 내리지 않는다.
   *  · 사실 아님('no'): 같은 근거에서 나온 줄과, 모델에게 ‘이미 반영된 상태’로 알려 준 그 세력의 줄을 거둔다(독자가 직접 확정한 값은 거두지 않는다).
   *    같은 답이 그 세력을 다른 근거로 확정했으면(헛소문 뒤의 실제 점령) 확정이 그대로 반영된다.
   *  답 안의 순서는 결과에 영향을 주지 않는다(사실 아님 → 과거·미확정 → 확정의 차례로, 확정은 근거의 자리 순으로 처리한다) */
  function landSync(entry, T) {
    const c = ctx(), chat = c.chat || [], md = c.chatMetadata, msg = chat[entry.upto];
    const list = entry.data && entry.data.controllers;
    if (!md || typeof md !== 'object' || !Array.isArray(list) || entry.ev || !msg) return;
    if (D.hash53(entry.upto + ':' + (msg.swipe_id ?? 0) + ':' + msg.mes) !== entry.sig) return; // 읽은 뒤 그 메시지가 바뀌었다
    const read = controlAnchor(msg);
    if (!read) return;
    const view = logView(entry, T && T.year ? T : timeFor(entry.upto).T || emptyT(), { metadata: md, mesId: entry.upto });
    const box = md.tm_samguk ||= {};
    if (!box.events || typeof box.events !== 'object') box.events = {};
    const events = box.events;
    for (const tid of Object.keys(events)) if (!Array.isArray(events[tid])) delete events[tid];
    const shown = new Map((entry.shown || []).map(s => [s.tid, s]));
    const indices = controlIndices(chat), lost = [], t = Date.now(), here = { mesId: entry.upto, anchor: read };
    const rowsOf = tid => (events[tid] ||= []);
    // 이력을 고친 뒤에는 새로 읽는다(landState는 읽은 줄을 기억해 둔다)
    const current = tid => landState({ metadata: md, mesId: entry.upto }).resolve(tid, entry.upto).row;
    const drawn = (tid, key) => { const now = current(tid); return (now ? now.key : view.control.baseKey(tid)) === key; };
    const items = [];
    for (const x of list) {
      const info = LAND.get(x.tid);
      if (!info || !x.ruler) continue;
      const choice = view.control.choiceFor(x.ruler);
      if (!choice) continue;
      // (rc.8까지의 답은 state 대신 after를 썼다. 뒤의 일이라고 확인한 것만 확정으로 옮긴다)
      const st = LAND_ST.has(x.st) ? x.st : x.clash ? 'open' : x.after === true ? 'now' : x.after === false ? 'past' : 'open';
      const memo = x.messageId == null || !x.anchor;
      // 답을 기다리는 사이 그 메시지가 고쳐지거나 지워졌으면 적지 않는다. 인용 문자열이 남아 있어도 모델이 읽은 글과 지금 글이 다르면
      // (본문이 뒤집혔을 수 있다) 그 판단을 이 채팅에 걸지 않는다
      const at = memo ? entry.upto : indices.get(x.anchor);
      const spot = memo || at == null || at < 0 ? null : quoteSpot(x.quote, chat[at]);
      if (!memo && (!spot || (x.msig && D.hash53(chat[at].mes) !== x.msig))) {
        if (st === 'now' || st === 'no') lost.push(`${x.place || info.name}: ${x.ruler} 지배 — 읽는 사이 그 메시지가 바뀌어 반영하지 않음(다시 읽으면 지금 내용으로 가립니다)`);
        continue;
      }
      items.push({ x, info, choice, st, memo, at, spot, clash: !!x.clash, id: x.tid + '\u0001' + choice.key, label: x.place || info.name });
    }
    // 한 거점에 서로 다른 세력이 함께 ‘현재’로 적혀 있으면 하나로 이을 수 없는 답이다: 어느 쪽도 확정으로 받지 않고 후보로 남긴다.
    // 같은 세력인지는 적힌 이름이 아니라 그 시점의 지도에서 견준다(손책·손권처럼 한 세력의 두 이름은 엇갈린 답이 아니다)
    const nowKeys = new Map();
    for (const it of items) if (it.st === 'now') (nowKeys.get(it.x.tid) || nowKeys.set(it.x.tid, new Set()).get(it.x.tid)).add(it.choice.key);
    for (const [tid, keys] of nowKeys) {
      if (keys.size < 2) continue;
      const these = items.filter(it => it.x.tid === tid && it.st === 'now');
      lost.push(`${these[0].label}: 한 답에 ${[...new Set(these.map(it => it.x.ruler))].join('·')}의 지배가 모두 지금의 상태로 적혀 있어 지도에는 반영하지 않고 확인을 기다림`);
      for (const it of these) { it.st = 'open'; it.clash = true; }
    }
    // 같은 근거인가: 줄거리 기억은 겹치는 구절, 대화는 같은 메시지에서 자리가 겹치는 구절.
    // (같은 메시지·같은 문단이라도 자리가 다른 구절은 다른 근거다: ‘조조가 차지했다는 헛소문’과 그 뒤 ‘조조가 실제로 차지함’이 한 문단에 있을 수 있다)
    const spanOf = (quote, i) => { const sp = quoteSpot(quote, chat[i]); return sp ? [sp.pos, sp.pos + qNorm(quote).length] : null; };
    const meet = (a, b) => !!a && !!b && a[0] < b[1] && b[0] < a[1];
    const sameSpot = (q1, q2, i) => quoteSame(q1, q2) || meet(spanOf(q1, i), spanOf(q2, i));
    // 두 판단이 같은 근거를 두고 한 말인가
    const evSame = (a, b) => a.memo === b.memo && (a.memo ? quoteSame(a.x.quote, b.x.quote) : a.x.anchor === b.x.anchor && sameSpot(a.x.quote, b.x.quote, a.at));
    // 이력의 줄이 이 판단과 같은 근거에서 나왔는가
    const rowSame = (r, it) => !!r && r.key === it.choice.key && !!r.memo === it.memo &&
      (it.memo ? quoteSame(r.quote, it.x.quote) : r.anchor === it.x.anchor && sameSpot(r.quote, it.x.quote, it.at));
    // 같은 사건의 줄: 같은 세력이고 같은 근거에서 나온 줄(대화는 같은 메시지에서 자리가 겹치는 구절, 줄거리 기억은 같은 구절).
    // 같은 메시지·같은 세력이라도 구절이 다르면 다른 사건이다: ‘손책이 차지했다는 소문’의 줄을 그 뒤 ‘손책이 실제로 차지함’의 근거로 다시 쓰지 않는다
    const sameOf = it => {
      const q = qNorm(it.x.quote);
      const rows = rowsOf(it.x.tid).filter(r => r && r.key === it.choice.key && (it.memo ? !!r.memo && qNorm(r.quote) === q : !r.memo && r.anchor === it.x.anchor && sameSpot(r.quote, it.x.quote, it.at)));
      return rows.find(r => qNorm(r.quote) === q) || rows[0];
    };
    // 답 안의 순서가 결과에 영향을 주지 않게, 판단은 근거의 자리 순으로 처리한다(대화는 메시지 순, 줄거리 기억은 맨 뒤, 같은 자리면 구절 순)
    const pos = it => (it.memo ? chat.length : it.at);
    const byPos = (a, b) => pos(a) - pos(b) || (qNorm(a.x.quote) < qNorm(b.x.quote) ? -1 : qNorm(a.x.quote) > qNorm(b.x.quote) ? 1 : 0);
    const fresh = it => {
      const row = { mesId: it.at, anchor: it.memo ? read : it.x.anchor, key: it.choice.key, name: it.choice.name, hue: it.choice.hue,
        ruler: it.x.ruler, quote: it.x.quote, at: it.x.at || '', read, conn: entry.conn || '', t, st: it.st };
      if (it.memo) row.memo = true; else row.ctx = it.spot.ctx; // ctx: 인용이 든 문단의 서명. 그 문단이 바뀌면 이 줄은 다시 확인할 때까지 쓰지 않는다
      if (it.clash) row.clash = true;
      return row;
    };
    // 재분석: 이 답을 반영하기 전에 지도에 적용 중이던 자동 줄(거점마다 하나). 그 아래에 깔린 옛 줄은 과거 이력이다
    let redoApplied = null;
    if (entry.mode === 'redo' && Array.isArray(entry.segs)) {
      redoApplied = new Set();
      for (const tid of Object.keys(events)) {
        const cur = current(tid);
        if (cur && cur.src === 'model' && cur.tid === tid) for (const r of [cur.raw, ...cur.dups]) redoApplied.add(r);
      }
    }
    // ① 사실 아님: 그 판단이 가리키는 줄만 거둔다
    for (const it of items) {
      if (it.st !== 'no') continue;
      // 같은 근거를 두고 확정과 ‘사실 아님’을 함께 적은 답은 하나로 이을 수 없다
      const twins = items.filter(o => o.st === 'now' && o.id === it.id && evSame(o, it));
      if (twins.length) { for (const o of twins) o.off = true; lost.push(`${it.label}: ${it.x.ruler} 지배 — 같은 구절에 확정과 ‘사실 아님’이 함께 적혀 있어 어느 쪽도 반영하지 않음`); continue; }
      const deny = r => { r.st = 'no'; r.no = { quote: it.x.quote, at: it.x.at || '' }; r.t = t; delete r.held; delete r.clash; delete r.seen; };
      // 같은 근거에서 나온 줄(확정이든 후보든)
      for (const r of rowsOf(it.x.tid)) if (rowSame(r, it) && landSt(r) !== 'no') deny(r);
      // 같은 답이 그 세력을 다른 근거로 ‘현재’라고도 적었으면(헛소문이 돌았고, 그 뒤에 실제로 차지함) 지금의 주인은 그 판단을 따른다
      if (items.some(o => o.st === 'now' && o.id === it.id)) continue;
      // 모델에게 ‘이미 반영된 상태’로 알려 준 줄을 모델이 사실이 아니라고 답했으면 그 줄을 거둔다(요청문 규칙 4-1).
      // 독자가 직접 확정한 값은 거두지 않는다. 대화에서 확인한 줄을 다른 메시지의 구절로 부정한 답은 어느 소식을 두고 한 말인지 이을 수 없어 그대로 둔다
      const cur = current(it.x.tid), was = shown.get(it.x.tid);
      if (!cur || cur.key !== it.choice.key || landSt(cur.raw) === 'no') continue;
      if (cur.src === 'manual') { if (cur.tid === it.x.tid) lost.push(`${it.label}: 모델은 ${it.x.ruler} 지배를 사실이 아니라고 보았지만, 직접 확정한 값이라 그대로 둠`); continue; }
      if (cur.tid !== it.x.tid) { lost.push(`${it.label}: 모델은 ${it.x.ruler} 지배를 사실이 아니라고 보았지만, 지도에는 더 넓은 범위(${landLabel(cur.info)})의 기록으로 반영돼 있어 그대로 둠 — 필요하면 그 거점을 직접 고치세요`); continue; }
      if (!was || was.src === 'manual' || was.key !== it.choice.key) continue;
      if (it.memo || cur.memo) { for (const r of [cur.raw, ...cur.dups]) if (landSt(r) !== 'no') deny(r); }
      // 부정된 구절이 지금 줄의 근거보다 앞에 적혀 있으면(앞선 메시지, 같은 메시지의 앞 구절) 그 줄보다 먼저 돈 다른 소식이다(헛소문 뒤의 실제 점령): 알릴 것이 없다
      else if (!(it.at < cur.i || (it.at === cur.i && it.spot && cur.pos >= 0 && it.spot.pos < cur.pos))) lost.push(`${it.label}: 모델은 ${it.x.ruler} 지배를 사실이 아니라고 보았지만, 앞서 메시지 #${cur.i}에서 확인한 줄과 근거 구절이 달라 그대로 둠 — 그 줄이 틀렸다면 이력에서 지우세요`);
    }
    // ② 과거·미확정: 기록으로만 남긴다. 근거가 다르면 줄도 따로 둔다(옛 점령의 기록과 새로 도는 소문이 한 메시지에 있을 수 있다).
    //    같은 근거를 과거와 미확정으로 함께 적은 답은 미확정으로 남긴다(확인할 후보): 과거를 먼저, 미확정을 나중에 적는다
    for (const it of items.filter(o => o.st === 'open' || o.st === 'past').sort((a, b) => (a.st === 'open') - (b.st === 'open') || byPos(a, b))) {
      // 같은 답이 그 거점·그 세력을 확정으로도 적었거나, 같은 근거를 사실이 아니라고도 적었으면 그쪽이 답이다
      if (items.some(o => o !== it && o.id === it.id && (o.st === 'now' || (o.st === 'no' && evSame(o, it))))) continue;
      const same = sameOf(it);
      if (same) {
        const had = landSt(same);
        // 이미 확정된 줄은 과거·미확정 답으로 내리지 않는다: 확정을 거두는 것은 ‘사실 아님’과 그 뒤의 새 ‘현재’뿐이다(불확실한 답이 확정된 변화를 밀어내지 않는다).
        // 하나로 이을 수 없는 답(clash)도 그 줄에 대한 판단이 아니다
        if (had !== 'now' && had !== it.st && !it.clash) {
          same.st = it.st; same.t = t;
          delete same.held; delete same.clash; delete same.seen; delete same.no;
        }
        continue;
      }
      // 이미 그 세력으로 그려져 있으면 옛 기록·후보를 따로 쌓지 않는다
      if (!drawn(it.x.tid, it.choice.key)) rowsOf(it.x.tid).push(fresh(it));
    }
    if (redoApplied) {
      // 재분석: 틀린 것으로 확인된 확정만 후보(미확정)로 내린다. 새 답이 그 거점을 적지 않은 것(누락)은 틀렸다는 근거가 아니다: 그대로 둔다.
      // 같은 세력을 더 나중 근거로 지금의 주인이라고 확인한 답도 앞선 점령을 부정한 것이 아니다(점령이 시작된 시점은 그대로다).
      // 틀린 것으로 보는 경우 ─ ① 같은 근거를 새 답이 미확정으로 보았거나, 같은 근거로 다른 세력·다른 범위(주 ↔ 성)의 지금 주인을 적었다(‘사실 아님’은 위에서 거뒀다)
      //   ② 검토 판정이 ‘아님’·‘불확실’이다  ③ 적용 중이던 줄인데, 새 답이 다른 세력을 지금의 주인으로 적었고 그 근거가 이 줄보다 앞이다
      // 새 답이 같은 근거로 다시 확정했거나 ‘과거’(실제로 있었던 옛일)라고 했거나 검토 판정이 ‘맞음’이면 그대로 둔다. 보낸 글에 실리지 않은 줄과 독자가 고친 값은 건드리지 않는다.
      // 지우지 않으므로 ‘확인이 필요한 지배 기록’에서 다시 채택할 수 있다. 확정(③)보다 먼저 한다: 틀린 줄이 내려간 뒤에야 새 확정이 그 자리에 적힌다
      const verdict = verdictOf(entry);
      const told = items.filter(o => !o.off && !o.clash);
      const again = told.filter(o => o.st === 'now');
      const near = (a, b) => { const x = LAND.get(a), y = LAND.get(b); return !!x && !!y && (landScopes(x).some(sc => sc && sc.tid === b) || landScopes(y).some(sc => sc && sc.tid === a)); };
      for (const tid of Object.keys(events)) for (const r of events[tid]) {
        if (!r || landSt(r) !== 'now') continue;
        const i = indices.get(r.anchor);
        if (i == null || i < 0 || i > entry.upto || !sentHas(entry.segs, r.quote, !!r.memo, r.anchor)) continue;
        const sameEv = it => !!r.memo === it.memo && (it.memo ? quoteSame(r.quote, it.x.quote) : r.anchor === it.x.anchor && sameSpot(r.quote, it.x.quote, it.at));
        const judged = told.filter(it => it.x.tid === tid && sameEv(it));
        if (judged.some(it => it.choice.key === r.key && (it.st === 'now' || it.st === 'past'))) continue;
        let wrong = judged.some(it => (it.choice.key === r.key ? it.st === 'open' : it.st === 'now')) ||
          again.some(it => it.x.tid !== tid && near(tid, it.x.tid) && sameEv(it));
        if (!wrong) {
          const twin = events[tid].find(o => o && o !== r && o.key === r.key && o.anchor === r.anchor && !!o.memo === !!r.memo && quoteSame(o.quote, r.quote) && verdict('l', landKey(tid, o)));
          const v = verdict('l', landKey(tid, r)) || (twin ? verdict('l', landKey(tid, twin)) : undefined);
          if (v === 'ok') continue;
          wrong = v === 'no' || v === 'unsure';
        }
        if (!wrong && redoApplied.has(r) && !r.memo) {
          const sp = quoteSpot(r.quote, chat[i]);
          wrong = again.some(it => it.x.tid === tid && it.choice.key !== r.key && !it.memo && (it.at < i || (it.at === i && !!it.spot && !!sp && it.spot.pos < sp.pos)));
        }
        if (!wrong) continue;
        r.st = 'open'; r.t = t; r.redo = 1; delete r.held; delete r.seen;
      }
    }
    // ③ 확정: 이 읽기의 기준 시점에 이 세력이 주인이다. 근거가 적힌 메시지부터 반영한다.
    //    한 세력의 근거가 여럿이면 가장 앞선 메시지에 건다(답 안의 순서와 무관하게 같은 결과가 나오게 근거의 자리 순으로 처리한다)
    for (const it of items.filter(o => o.st === 'now' && !o.off).sort(byPos)) {
      // 이미 그렇게 그려져 있으면(정사·앞선 확인·독자가 고친 값과 같으면) 새 줄을 쌓지 않는다
      if (drawn(it.x.tid, it.choice.key)) continue;
      // 모델에게 알려 준 상태 가운데 이 거점을 덮는 가장 좁은 것(하비라면 하비 → 하비국 → 서주). 알려 준 상태가 없으면 독자가 고친 값을 넘지 못한다
      const was = landScopes(it.info).map(scope => shown.get(scope.tid)).find(Boolean);
      const ref = was ? { mesId: was.mesId, anchor: was.anchor } : null;
      const same = sameOf(it);
      if (same) {
        // 확정한 사건의 근거는 방금 지금 본문에서 확인된 인용과 그 인용이 든 문단으로 적는다(그 문단이 고쳐지거나 지워지면 이 줄은 힘을 잃는다)
        if (!it.memo) { same.mesId = it.at; same.quote = it.x.quote; same.at = it.x.at || ''; same.ctx = it.spot.ctx; }
        same.st = 'now'; same.t = t; same.read = read;
        if (entry.conn) same.conn = entry.conn;
        same.seen = [...(Array.isArray(same.seen) ? same.seen : []).filter(s => s && s.anchor !== read), here].slice(-6);
        if (ref) same.ref = ref; else delete same.ref;
        delete same.held; delete same.clash; delete same.no; delete same.redo;
        continue;
      }
      rowsOf(it.x.tid).push({ ...fresh(it), seen: [here], ...(ref && { ref }) });
    }
    for (const tid of Object.keys(events)) {
      // 확정이 아닌 기록이 한없이 쌓이지 않게 거점마다 40줄까지 둔다. 넘으면 오래된 과거·미확정·사실 아님 기록부터 덜어 낸다(확정한 줄은 덜지 않는다)
      const rows = events[tid];
      if (rows.length > 40) {
        const spare = new Set(rows.filter(r => r && landSt(r) !== 'now').sort((a, b) => (Number(a.t) || 0) - (Number(b.t) || 0)).slice(0, rows.length - 40));
        events[tid] = rows.filter(r => !spare.has(r));
      }
      if (!events[tid].length) delete events[tid];
    }
    if (!Object.keys(events).length) delete box.events;
    if (lost.length) entry.data.landSkipped = [...(entry.data.landSkipped || []), ...lost].slice(0, 8);
    entry.ev = TERRITORY_VERSION;
  }

  /* 요약·주입 글 가운데 줄거리 기억인 글을 가린다(글 단위). 그 글 안에서 문장을 고르지는 않는다.
     RP 요청문에는 규칙·설정·인물 사전이 훨씬 많다(수십만 자). 분석 모델에는 삼국지 인물·지명이 실제로 나오는 주입 글만 보내고, 그 글은 통째로 보낸다. */
  const STATIC_KEYS = /^(DEPTH_PROMPT|PERSONA_DESCRIPTION|QUIET_PROMPT|__STORY_STRING__|customDepthWI|customWIOutlet|chromadb)/;
  /* 주입 글의 출처(주입 이름)로 가른다. 줄거리 기억으로 알려진 이름은 그대로 싣고, 규칙·설정·작가 노트로 보이는 이름은 기본으로 싣지 않는다.
     어느 쪽도 아닌 이름은 삼국지 인물·지명이 나올 때만 싣는다. 독자가 확인창에서 켜고 끈 것(CFG.LOG_SRC)이 가장 앞선다 */
  const MEMORY_KEYS = /memory|summar|recap|요약|기억|줄거리|qvink|chronicle|timeline|story_?so_?far/i;
  const RULE_KEYS = /rule|규칙|instruct|지침|guide|style|문체|format|서식|system|jailbreak|persona|character|card|설정|world|lore|nsfw|prompt|author|note|floating|secret|private|비공개|ooc|preset|template/i;
  const SRC_NAMES = { '1_memory': '요약', '2_floating_prompt': '작가 노트', '3_vectors': '벡터 기억', '4_vectors_data_bank': '데이터 뱅크' };
  const srcName = k => SRC_NAMES[k] || String(k).replace(/^script_inject_/, '/inject ');
  const SUR2 = ['諸葛', '司馬', '夏侯', '公孫', '太史', '皇甫', '毌丘'];
  const SUR1 = '曹劉孫袁呂張關趙馬黃龐法徐姜蔣費董孟賈華高陶韓顏文田沮許荀郭程滿樂于典鄧鍾陸甘周魯朱凌陳糜麋楊宋魏侯郝李丁伊樊審逢辛崔毛王吳步闞虞顧潘全簡孔臧紀橋喬嚴雷廖蔡蒯伏耿祖車胡鮑邢管何盧蘇秦牛段范薛任杜梁棗衛閻傅霍向羅卓彭鄒尹禰邊金吉穆士';
  const NOT_PERSON = new Set(['복병', '황건적', '황숙', '위왕', '오왕', '위장군', '관내후', '손오', '조위', '초루', '문전', '전조', '조연', '금조', '고수']);
  /** 사전에 실린 삼국지 인물 이름(자·별칭 포함). 한자 표기가 성씨로 시작하는 두세 글자 이름만 인물로 본다 */
  const personKeys = new Set(atlas ? atlas.personNames : []);
  if (atlas) {
    try {
      for (const [k, hs] of lex.hanOf) {
        if (personKeys.has(k) || NOT_PERSON.has(k) || !/^[가-힣]{2,4}$/.test(k) || atlas.geo.isName(k)) continue;
        const t = api.term ? api.term(k) : null, g = lex.byKey.get(k);
        if (!(t && t[0] === '삼국지') && !(g && /인물/.test(g.category || ''))) continue;
        for (const h of hs) if ((h.length >= 3 && h.length <= 4 && SUR2.includes(h.slice(0, 2))) || (h.length >= 2 && h.length <= 3 && SUR1.includes(h[0]))) { personKeys.add(k); break; }
      }
    } catch (e) { console.warn('[삼국지 형세도]', e); }
  }
  // 한국어 글에서 이름을 셀 때는 흔한 낱말과 겹치는 이름(장수·정보·이유…)을 뺀다
  const KO_AMBIG = new Set(['장수', '정보', '이전', '이유', '장보', '장제', '진공', '조인', '서서', '전위', '장량', '이통', '마충', '오의', '오반', '장익', '왕기', '문앙', '공명', '주유', '장비', '조진', '조표', '고람', '유기', '유선', '유우', '정욱', '성도', '한수', '이각',
    '장소', '법정', '노숙', '조성', '차주', '등지',
    // 지명: 한글로는 흔한 낱말과 같은 것(‘어느 정도’·‘그렇게 해서’·‘주제’·‘사례’·‘안정’·‘상당히’). 한자로 적힌 글에서는 그대로 센다
    '가정', '강하', '경조', '고장', '공안', '관중', '교주', '교지', '금성', '남해', '동해', '북해', '무도', '무위', '백마', '사례', '상당', '선비', '안정', '양주', '역경', '유성', '임상',
    '장가', '장사', '장판', '전지', '정도', '제국', '조국', '조선', '주제', '중산', '진국', '진창', '청주', '태산', '평원', '하구', '한가', '한양', '한중', '해서', '회계', '회수', '파동', '완성', '번성', '시상']);
  const KO_NAMES = atlas ? [...new Set([...personKeys, ...map.overview.areas.map(a => a.id.replace(/\(.*\)/, '')), ...map.cities.map(c => c.name)])].filter(n => n.length >= 2 && !KO_AMBIG.has(n)) : [];
  const HAS_HAN = /[㐀-鿿]/;
  /** 주입 글 하나가 이 이야기의 줄거리 기억인지 확인한다 → 보낼 글(그대로) | null.
   *  보는 것은 하나다: 삼국지 인물·지명이 글에 실제로 나오는가.
   *  · 한자 표기(曹操·下邳)는 하나라도 나오면 된다.
   *  · 한글 표기는 흔한 낱말과 겹치기 쉬워, 겹치는 이름을 뺀 서로 다른 이름이 둘 이상이어야 한다(한자 표기와 합쳐 센다). 200자 이하의 짧은 글은 하나로도 된다.
   *  RP 요청문에는 규칙·설정 프롬프트가 훨씬 많다(수십만 자). 그런 글을 분석 모델에 통째로 보내지 않기 위한 범위 확인일 뿐, 글의 뜻은 보지 않는다.
   *  줄거리 기억으로 본 글에서는 문장을 고르지 않는다. 이름이 없는 줄, 괄호로 싼 줄, 사건·정정을 가리키는 낱말이 없는 줄도 빼지 않고 적힌 순서 그대로 보낸다.
   *  어느 문장이 사건이고 어느 문장이 그 사건을 뒤집는 말인지는 모델이 읽고 가린다(확장이 낱말 목록으로 미리 고르면 ‘那封军报是假的’ 같은 정정이 빠진다) */
  const STORY_SHORT = 200;
  const storyBody = text => tidy(text).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  function storyBlock(text) {
    const body = storyBody(text);
    if (!body) return null;
    const seen = new Set();
    if (HAS_HAN.test(body)) for (const h of D.scanHan(lex, body, 1e6)) { const k = h.keys.find(x => personKeys.has(x) || atlas.geo.isName(x)); if (k) return body; }
    if (/[가-힣]/.test(body)) for (const name of KO_NAMES) if (body.includes(name) && seen.add(name).size >= 2) return body;
    return seen.size && body.length <= STORY_SHORT ? body : null;
  }
  /** 한도를 넘는 글에서 뒤쪽을 남긴다 → { text, cut: 싣지 않은 글자 수 }.
   *  문단을 통째로 남긴다(문단 가운데를 줄이지 않는다). 남은 자리에는 그 앞 문단의 끝 문장들을 문장 단위로 채운다.
   *  뒤쪽을 남기는 까닭: 요약은 오래된 일부터 적히고 정정은 소식 뒤에 온다. 앞쪽부터 빼면 소식만 남고 그 정정이 빠지는 일이 없다 */
  function fitTail(text, max) {
    if (text.length <= max) return { text, cut: 0 };
    if (!(max > 0)) return { text: '', cut: text.length };
    // 뒤에서부터 한도에 드는 단위만큼: 남기기 시작하는 자리
    const from = (units, room) => { let i = units.length, used = 0; while (i > 0 && used + units[i - 1].length <= room) used += units[--i].length; return i; };
    const paras = text.split(/(?<=\n)/);
    const i = from(paras, max);
    let kept = paras.slice(i).join('');
    if (i > 0) {
      const sents = paras[i - 1].split(/(?<=[。！？!?…])|(?<=\.)(?=\s)/);
      const tail = sents.slice(from(sents, max - kept.length)).join('');
      // 문장 하나가 한도보다 길어 아무것도 남지 않으면 글자 수로 자른다(마지막 수단)
      kept = (tail || (kept ? '' : paras[i - 1].slice(-max))) + kept;
    }
    kept = kept.replace(/^\s+/, '');
    return { text: kept, cut: text.length - kept.length };
  }

  /** 작중 형세도가 읽을 글.
   *  · 최신 시점: 지금 RP 모델이 받는 맥락 가운데 ① 요약 확장 등이 넣은 줄거리 기억 ② 맥락에 실린 최근 대화 ③ 방금 화면에 나온 답변
   *  · 예전 메시지 시점: 그 메시지까지의 대화만 (뒤 메시지와, 뒤 사건이 섞일 수 있는 요약 주입은 넣지 않는다)
   *  → { point, upto, fresh[], sig, n, text, basis, segs:[{label, sq}] } segs는 근거 구절이 어디에 있는지 되짚을 때 쓴다 */
  let inputCache = null;
  /** 메시지 from~upto의 내용(스와이프 포함)이 그대로인지 가리는 서명 */
  const rangeSig = (chat, from, upto) => D.hash53(chat.slice(Math.max(0, from), upto + 1).map(m => (m && typeof m.mes === 'string' ? (m.swipe_id ?? 0) + ':' + m.mes : '')).join('\u0001'));
  function logInput() {
    const budget = clamp(CFG.LOG_CHARS || 24000, 4000, 80000);
    const c = ctx(), chat = c.chat || [];
    const sigOf = i => { const m = chat[i]; return m ? D.hash53(i + ':' + (m.swipe_id ?? 0) + ':' + m.mes) : '0'; };
    const last = lastOk();
    const cn = S.latest ? contextNow() : null;
    // 앞쪽 메시지를 고치거나 스와이프를 바꿔도 읽을 글을 새로 모으게, 최근 메시지들의 내용도 열쇠에 넣는다
    const upTo = S.latest ? last : S.mesId;
    // 요약 확장이 주입한 글만 바뀐 경우도 알아채게, 주입 글의 서명도 열쇠에 넣는다
    let ext = '0';
    try { ext = D.hash53(Object.entries(c.extensionPrompts || {}).map(([k, v]) => k + ':' + (v && typeof v.value === 'string' ? v.value : '')).join('\u0001')); } catch {}
    const ckey = [chatIdNow(), pointKey(), chat.length, sigOf(upTo), rangeSig(chat, Math.max(0, upTo - 60), upTo), cn ? cn.e.seq : 0, budget, ext, JSON.stringify(CFG.LOG_SRC || {}), CFG.LOG_LOOSE ? 1 : 0].join('|');
    if (inputCache && inputCache.key === ckey) return inputCache.val;
    const val = buildInput(budget, c, chat, sigOf, last, cn);
    inputCache = { key: ckey, val };
    return val;
  }
  function buildInput(budget, c, chat, sigOf, last, cn) {
    const who = i => chat[i].name || (chat[i].is_user ? '사용자' : '상대');
    const HEAD = 460; // 머리말 줄들이 쓰는 자리. 읽을 글 전체가 설정한 한도를 넘지 않게 미리 뺀다
    const num = n => n.toLocaleString();
    /** 메시지 하나 → { text, cut }. 한도를 넘으면 뒤쪽을 남긴다(가운데를 덜어내지 않는다: 가운데의 사건이나 정정만 빠지는 일이 없게) */
    const rowFit = (i, full, max) => {
      const head = `〈#${i} ${who(i)}〉\n`, body = full ? tidy(chat[i].mes) : (D.splitMessage(chat[i].mes).body || tidy(chat[i].mes));
      if (head.length + body.length <= max) return { text: head + body, cut: 0 };
      const fit = fitTail(body, Math.max(0, max - head.length - 60));
      return { text: head + `(한도로 이 글의 앞부분 ${num(fit.cut)}자는 싣지 않았다)\n` + fit.text, cut: fit.cut };
    };
    const segs = [];
    const seg = (label, text, messageId = null) => {
      // sig: 요청할 때 그 메시지의 본문 서명. 답이 왔을 때 본문이 그대로인지 가린다
      segs.push({ label, sq: squash(text), messageId, anchor: messageId == null ? null : controlAnchor(chat[messageId]), sig: messageId == null ? null : D.hash53(chat[messageId].mes) });
      return text;
    };
    if (!S.latest) {
      const rows = [], cuts = [];
      let used = 80, first = S.mesId;
      for (let i = Math.min(S.mesId, chat.length - 1); i >= 0; i--) {
        if (!okMsg(chat[i])) continue;
        const r = rowFit(i, i === S.mesId, rows.length ? Math.floor(budget * 0.3) : budget - used - 2);
        if (used + r.text.length + 2 > budget) break;
        if (r.cut) cuts.push(`#${i} 앞 ${num(r.cut)}자`);
        rows.unshift(seg('대화 #' + i, r.text, i)); used += r.text.length + 2; first = i;
      }
      return { point: 'm' + S.mesId, upto: S.mesId, fresh: [], sig: sigOf(S.mesId), n: rows.length, segs: segs.reverse(), memo: 0, from: first, ms: rangeSig(chat, first, S.mesId),
        text: '[메시지 #' + S.mesId + '까지의 대화 — 이 뒤의 메시지는 싣지 않았다. 아래로 갈수록 최근]\n' + rows.join('\n\n'),
        rows: [{ label: `대화 #${first}~#${S.mesId} · ${rows.length}개`, note: num(used) + '자' }, ...(cuts.length ? [{ label: '한도로 줄임', note: cuts.join(' / ') }] : [])],
        basis: `대화 #${first}~#${S.mesId} (${rows.length}개)` + (cuts.length ? ` · 한도로 줄임 ${cuts.length}곳` : '') };
    }
    const parts = cn ? partsOf(cn.e) : [];
    // ① 맥락에 실린 대화와 그 뒤에 새로 나온 답변
    let inCtx = [], fresh = [];
    const offs = [];
    let hay = '';
    if (parts.length) {
      for (const p of parts) { offs.push(hay.length); hay += squash(p.text) + '\u0001'; }
      let found = false;
      for (let i = chat.length - 1, n = 0; i >= 0 && n < 60; i--) {
        if (!okMsg(chat[i])) continue;
        n++;
        if (inHay(hay, chat[i])) { found = true; inCtx.unshift(i); } else if (!found) fresh.unshift(i);
      }
      // 요청문에서 아무 메시지도 찾지 못했으면(요청문이 크게 가공된 경우) 요청 때의 메시지 수를 기준으로 그 뒤 것만 새 답변으로 본다
      if (!found) { const from = Math.max(0, Math.min(cn.e.n, chat.length) - 1); fresh = fresh.filter(i => i >= from); inCtx = []; for (let i = from - 1, n = 0; i >= 0 && n < 8; i--) if (okMsg(chat[i])) { inCtx.unshift(i); n++; } }
    } else {
      for (let i = chat.length - 1, n = 0; i >= 0 && n < 40; i--) if (okMsg(chat[i])) { inCtx.unshift(i); n++; }
    }
    const ids = [...inCtx, ...fresh];
    if (!ids.includes(last) && okMsg(chat[last])) { ids.push(last); fresh.push(last); }
    // ② 줄거리 기억: 이름이 있는 주입 글 가운데 RP 요청문에 실제로 조립돼 들어간 것.
    //    견주는 것은 요청문을 조립할 때의 주입 글(inj)이고, 요청문에 통째로 들어 있을 때에만 통째로 싣는다.
    //    일부만 들어 있으면(매크로가 바뀌었거나 그 뒤에 주입 글이 달라졌으면) 요청문에 실제로 있는 문장만 싣는다. 요청문에 없는 글은 싣지 않는다
    const pref = CFG.LOG_SRC && typeof CFG.LOG_SRC === 'object' ? CFG.LOG_SRC : {};
    const cur = {}, snap = (cn && cn.e.inj) || {};
    try { for (const [k, v] of Object.entries(c.extensionPrompts || {})) if (v && typeof v.value === 'string' && v.value.trim()) cur[k] = v.value; } catch {}
    const unitsOf = val => String(val).split(/(?<=[。！？!?…\n])|(?<=\.)(?=\s)/);
    const inPrompt = val => {
      if (!hay || hay.includes(squash(val))) return { text: val, whole: true };
      const units = unitsOf(val), sq = units.map(squash), ok = sq.map(q => q.length >= 6 && hay.includes(q));
      // 짧은 토막은 바로 옆 문장이 요청문에 있을 때에만 함께 싣는다
      return { text: units.filter((u, i) => ok[i] || (sq[i].length < 6 && (!sq[i] || hay.includes(sq[i])) && (ok[i - 1] || ok[i + 1]))).join('').trim(), whole: false };
    };
    const blocks = [], sources = [], known = [];
    for (const k of new Set([...Object.keys(snap), ...Object.keys(cur)])) {
      const vals = [snap[k], cur[k]].filter((v, i, a) => typeof v === 'string' && v.trim() && a.indexOf(v) === i);
      // 이름이 있는 주입 글의 문장들: 대화 사이에서 이 문장이 든 글은 ‘출처 없는 글’로 세지 않는다(끈 출처가 다른 길로 들어가지 않게)
      for (const v of vals) { const all = squash(v); if (all.length >= 4) known.push(all); for (const u of unitsOf(v)) { const q = squash(u); if (q.length >= 8) known.push(q); } }
      if (STATIC_KEYS.test(k)) continue; // 인물 설정·페르소나·월드인포는 줄거리 기억이 아니다
      let best = null;
      for (const v of vals) { const r = inPrompt(v); if (!best || r.whole || r.text.length > best.text.length) best = r; if (r.whole) break; }
      const plain = best ? storyBody(best.text) : '';
      if (!plain) continue;
      const set = Object.hasOwn(pref, k) ? !!pref[k] : MEMORY_KEYS.test(k) ? true : RULE_KEYS.test(k) ? false : null;
      // RP 요청문을 얻지 못했으면 그 글이 실제로 요청문에 들어가는지 알 수 없다: 요약·기억으로 알려진 주입만 싣고 나머지는 독자가 켤 때만 싣는다
      const on = set == null ? !!hay && !!storyBlock(plain) : set;
      sources.push({ id: k, label: srcName(k), len: plain.length, on, note: on ? (best.whole ? '' : '요청문에 있는 문장만') : set === false ? (Object.hasOwn(pref, k) ? '' : '기본 제외') : !hay ? '요청문 확인 못 함' : '삼국지 이름 없음' });
      if (on) blocks.push({ label: k, text: plain, part: !best.whole });
    }
    // 요청문에서 대화 사이에 끼워진, 이름 없는 글: 어디서 온 글인지 알 수 없으므로 기본으로 싣지 않는다(확인창에서 켤 수 있다)
    if (parts.length > 1 && hay) {
      const idxOf = at => { let lo = 0; for (let j = 0; j < offs.length; j++) if (offs[j] <= at) lo = j; return lo; };
      const hit = new Set(), loose = [];
      for (const i of inCtx) { const b = bodyOf(chat[i]); const at = b.length >= 24 ? hay.indexOf(b.substr(Math.floor((b.length - 20) * 0.5), 20)) : hay.indexOf(b); if (at >= 0) hit.add(idxOf(at)); }
      if (hit.size) {
        const lo = Math.min(...hit), hi = Math.max(...hit);
        for (let j = lo + 1; j < hi; j++) {
          if (hit.has(j)) continue;
          const sq = squash(parts[j].text);
          if (known.some(q => sq.includes(q))) continue;
          const body = storyBlock(parts[j].text);
          if (body) loose.push(body);
        }
      }
      if (loose.length) {
        const on = !!CFG.LOG_LOOSE;
        sources.push({ id: '*', label: `출처 없는 글 ${loose.length}건`, len: loose.reduce((a, t) => a + t.length, 0), on, note: on ? '' : '대화 사이' });
        if (on) for (const t of loose) blocks.push({ label: '대화 사이에 끼워진 글', text: t });
      }
    }
    // 실을 글은 통째로 싣는다(같은 글이 두 번 주입돼 있으면 한 번만)
    const seen = new Set(), memo = [];
    for (const b of blocks) {
      const k = D.hash53(squash(b.text));
      if (seen.has(k)) continue;
      seen.add(k);
      memo.push({ label: b.label, text: b.text, part: !!b.part, over: b.label.length + 9 + (b.part ? 36 : 0) });
    }
    // ③ 분량 나누기 — 읽을 글 전체가 설정한 한도를 넘지 않는다.
    //    가장 최근 답변(한도에 들면 통째로) → 요청 뒤 새 답변 → 최근 대화(남은 자리의 절반쯤까지) → 줄거리 기억.
    //    줄일 때는 늘 뒤쪽을 남긴다: 앞의 소식만 남고 뒤의 정정이 빠지는 일이 없다. 줄인 곳은 글 안과 확인창에 밝힌다
    const cuts = [];
    let room = Math.max(0, budget - HEAD);
    const lastFit = okMsg(chat[last]) ? rowFit(last, true, room) : null;
    if (lastFit) { room -= lastFit.text.length + 2; if (lastFit.cut) cuts.push(`최근 답변 #${last} 앞 ${num(lastFit.cut)}자`); }
    const freshSet = new Set(fresh), older = ids.filter(i => i !== last);
    const memoLen = memo.reduce((a, m) => a + m.text.length + m.over, 0);
    const logCap = Math.max(room * 0.5, room - memoLen);
    const logRows = [];
    let used = 0;
    for (let k = older.length - 1; k >= 0; k--) {
      const i = older[k], r = rowFit(i, false, Math.floor(budget * 0.3));
      if (used + r.text.length + 2 > (freshSet.has(i) ? room : logCap)) break;
      logRows.unshift({ i, text: r.text }); used += r.text.length + 2;
      if (r.cut) cuts.push(`#${i} 앞 ${num(r.cut)}자`);
    }
    // 한도 안이면 모두 통째로. 넘으면 짧은 글부터 통째로 싣고 남은 자리를 긴 글들이 고르게 나눈다. 그래도 모자라면 먼저 주입된 글부터 뺀다
    const NOTE = 70, MIN = 300, share = new Map();
    const left = Math.max(0, room - used);
    if (memoLen > left) {
      const rest = [...memo].sort((a, b) => a.text.length - b.text.length);
      for (let free = left; rest.length;) {
        const fair = Math.floor(free / rest.length), need = rest[0].text.length + rest[0].over;
        if (need <= fair) { free -= need; rest.shift(); continue; }
        if (fair < MIN + NOTE) { const first = memo.find(x => rest.includes(x)); share.set(first, 0); rest.splice(rest.indexOf(first), 1); continue; }
        for (const m of rest) share.set(m, Math.max(0, fair - m.over - NOTE));
        break;
      }
    }
    const memoText = [], memoIn = [];
    for (const m of memo) {
      const cap = share.get(m);
      if (cap === 0) { cuts.push(`${srcName(m.label)} 전부(${num(m.text.length)}자)`); continue; }
      const fit = cap == null ? { text: m.text, cut: 0 } : fitTail(m.text, cap);
      if (fit.cut) cuts.push(`${srcName(m.label)} 앞 ${num(fit.cut)}자`);
      memoIn.push(m.label);
      memoText.push(seg('줄거리 기억', `〈주입: ${m.label}〉\n` + (fit.cut ? `(분량 한도로 이 글의 앞부분 ${num(fit.cut)}자는 싣지 않았다. 아래는 그 뒤부터 끝까지다)\n` : '') + (m.part ? '(이 글 가운데 RP 요청문에 실제로 들어 있는 문장만 실었다)\n' : '') + fit.text));
    }
    const logText = logRows.map(r => seg(freshSet.has(r.i) ? `새 답변 #${r.i}` : `대화 #${r.i}`, r.text, r.i));
    const lastText = lastFit ? seg(`가장 최근 답변 #${last}`, lastFit.text, last) : '';
    const text = (memoText.length ? '[줄거리 기억 — RP 모델이 받는 맥락에 들어 있는 요약·주입 글. 문장을 고르지 않고 주입된 그대로, 적힌 순서대로 실었다(오래된 일부터 적혀 있는 경우가 많다). 어떤 문장이 다른 문장을 헛소문·거짓·정정된 내용이라고 밝히면 그 내용은 일어난 일이 아니다. 주입 글에 이야기의 요약이 아닌 규칙·설정 설명이 섞여 있으면 그 안의 예시 문장은 사건이 아니다]\n' + memoText.join('\n\n') + '\n\n' : '') +
      (logText.length ? '[최근 대화 — 아래로 갈수록 최근]\n' + logText.join('\n\n') + '\n\n' : '') +
      (lastText ? '[가장 최근 답변 — 방금 화면에 나온 것. 위 내용과 어긋나면 이쪽이 더 최신이다]\n' + lastText : '');
    if (text.length > budget) console.warn('[삼국지 형세도] 읽을 글이 한도를 넘음', text.length, budget);
    const firstId = logRows.length ? logRows[0].i : last;
    const nChat = logRows.length + (lastFit ? 1 : 0);
    const basis = `줄거리 기억 ${memoText.length}건${memoIn.length ? `(${memoIn.map(srcName).join(', ')})` : ''} · 대화 #${firstId}~#${last} (${nChat}개)` + (fresh.length ? ` · 새 답변 ${fresh.length}개` : '') + (cuts.length ? ` · 한도로 줄임 ${cuts.length}곳` : '') + (cn ? '' : ' · RP 요청문 없이 모음');
    // rows: 확인창의 ‘보낼 글’ 목록. 주입 글은 출처별로 켜고 끌 수 있다
    const rows = [
      ...sources.map(x => ({ id: x.id, label: x.label, note: [num(x.len) + '자', x.note].filter(Boolean).join(' · '), on: x.on, toggle: true })),
      { label: `대화 #${firstId}~#${last} · ${nChat}개`, note: num(used + (lastFit ? lastFit.text.length : 0)) + '자' },
      ...(cuts.length ? [{ label: '한도로 줄임', note: cuts.slice(0, 3).join(' / ') + (cuts.length > 3 ? ` 외 ${cuts.length - 3}곳` : '') }] : []),
    ];
    return { point: 'now', upto: last, fresh, sig: sigOf(last), n: chat.length, text, basis, segs, rows, hasCtx: !!cn, memo: memoText.length, from: firstId, ms: rangeSig(chat, firstId, last),
      // mh·msrc: 읽은 줄거리 기억의 서명과 그것을 모은 방법(같은 방법으로 모았을 때만 견준다)
      mh: D.hash53(memoText.join('\u0001')), msrc: !cn ? 'none' : cn.kind };
  }

  /* 읽은 결과는 요청을 시작한 채팅·시점에만 붙인다 */
  const LOG_V = 2;
  const logMem = new Map();
  const logKey = (chatId, point) => chatId + '\u0001' + point;
  const okEntry = e => !!e && e.v === LOG_V && !!e.data && typeof e.data === 'object' && Array.isArray(e.data.people) && Array.isArray(e.data.places);
  function logGet(point) {
    const chatId = chatIdNow(), k = logKey(chatId, point);
    try {
      const md = ctx().chatMetadata;
      if (logMem.has(k)) {
        const e = logMem.get(k);
        // 다른 채팅에 있는 동안 응답이 와서 기억만 해 둔 결과는, 그 채팅에 돌아왔을 때 채팅 기록에 적어 둔다
        return e && e.pending ? logFlush(chatId, point, e) : e;
      }
      const saved = md && md.tm_samguk && md.tm_samguk.log && md.tm_samguk.log[point];
      if (okEntry(saved)) {
        // 예전 판이 저장한 결과는 그때의 판정 그대로 둔다: 모델을 다시 부르지 않고 확장이 뜻을 고쳐 읽지 않는다.
        // 주둔 칸이 없던 아주 옛 결과만 그 칸을 채워 둔다
        if (saved.data.jv !== JUDGE_V) {
          try {
            if (!Array.isArray(saved.data.garrisons)) saved.data.garrisons = mapGarrisons(undefined, saved.data.people, saved.data.places);
            saved.data.jv = JUDGE_V;
            logPut(chatId, point, saved);
          } catch (e) { console.warn('[삼국지 형세도] 저장된 결과 옮기기 실패', e); }
        }
        logMem.set(k, saved);
        return saved;
      }
    } catch {}
    return logMem.get(k) || null;
  }
  /* ───────── 작중 사실 이력: 소속·주둔·관리·협력·지원 ─────────
     읽은 결과에서 확정된 사실을 근거(메시지·인용·그 인용이 든 문단의 서명)와 함께 채팅 기록(tm_samguk.facts)에 쌓는다. 지배권 이력(events)과 같은 규칙이다.
     · 다시 읽은 답에 빠졌다는 것은 바뀌었다는 근거가 아니다: 앞서 확인한 사실은 근거가 유효한 동안 그대로 쓴다.
     · 근거가 든 메시지가 고쳐지거나 지워지거나 스와이프로 바뀌면 그 근거에 기댄 사실만 풀리고, 그 앞의 유효한 사실(없으면 정사)로 돌아간다. 볼 때마다 가린다(모델을 부르지 않는다).
     · 같은 대상에 사실이 여럿이면 더 나중 시점의 것이 앞선다. 시점은 근거가 적힌 메시지, 또는 그 사실을 확정한 읽기의 기준 시점(seen)이다. 응답 배열의 순서는 보지 않는다.
     · 재분석은 틀린 것으로 확인된 사실만 거둔다(off): 검토 판정이 ‘아님’·‘불확실’이거나, 새 답이 같은 구절을 확정하지 못했거나, 같은 대상의 지금 값을 더 앞선 근거로 다르게 확정한 경우. 새 답에 빠진 것(누락)은 그대로 둔다.
     · 독자가 직접 지운 줄(x)은 다시 읽어도 되살아나지 않는다. 지운 시점보다 뒤의 메시지에서 새로 확인된 같은 주장만 다시 받는다.
     · 재분석이 거둔 줄에는 까닭(rd)을 적어 두고 화면에서 되살릴 수 있게 한다. 독자가 되살린 줄(keep)은 재분석이 다시 거두지 않고 검토 목록에도 넣지 않으며,
       직접 적은 값처럼 그 근거 메시지까지의 글에서 나온 다른 자동 기록보다 앞선다(그 뒤의 메시지에서 확인된 것만 넘는다).
     줄: { k: 'p' 사람 | 'g' 주둔 | 'a' 지역, id, v, mesId, anchor, quote, at, ctx | memo, seen, t, off, rd, keep, x, man } */
  const FACT_MAX = 900;
  const factOf = (k, x) => (k === 'p' ? { id: x.name, v: { name: x.name, lord: x.lord, rel: x.rel, where: x.where, state: x.state, why: x.why } }
    : k === 'g' ? { id: x.force + '|' + ((x.loc && x.loc.city) || x.place || ''), v: { force: x.force, place: x.place, loc: x.loc, action: x.action } }
      : { id: x.place + '|' + D.hash53(JSON.stringify([x.officer, x.title, x.coop, x.support])), v: { place: x.place, loc: x.loc, officer: x.officer, title: x.title, coop: x.coop, support: x.support, note: x.note } });
  /** 사실 줄 하나를 가리키는 이름표(화면의 ‘지우기’, 재분석의 검토 목록이 이 값으로 줄을 찾는다) */
  const factKey = r => String(D.hash53([r.k, r.id, r.anchor || '', r.memo ? 'm' : r.man ? 'M' : '', qNorm(r.quote)].join('\u0001')));
  const landKey = (tid, raw) => String(D.hash53([tid, raw.key, raw.anchor || '', raw.memo ? 'm' : '', qNorm(raw.quote)].join('\u0001')));
  /** 사실 줄을 한 줄 글로 */
  const factText = r => {
    const v = r.v || {};
    if (r.k === 'p') return `${v.name || r.id} — ${[v.lord ? v.lord + ' 휘하' : v.lord === '' ? '따르는 주군 없음' : '', v.where ? v.where + '에 있음' : '', v.state || ''].filter(Boolean).join(' · ') || '확인됨'}`;
    if (r.k === 'g') return `${v.place || ''} — ${v.force}군 ${v.action === 'withdraw' ? '철수' : '주둔'}`;
    return `${v.place || ''} — ${[v.officer ? `관리 ${v.officer}${v.title ? `(${v.title})` : ''}` : '', (v.coop || []).length ? `협력 ${v.coop.map(c => c.who).join('·')}` : '',
      (v.support || []).length ? `지지 ${v.support.map(x => `${x.who}→${x.whom}${x.what ? ' ' + x.what : ''}`).join('·')}` : ''].filter(Boolean).join(' · ') || '확인됨'}`;
  };
  /** 같은 대상에 대한 같은 주장인가를 견주는 값(독자가 지운 기록과 같은 주장은 다시 적지 않는다) */
  const factClaim = (k, v) => (k === 'p' ? (v.lord != null ? 'l:' + v.lord : 'w:' + (v.where || '') + '|s:' + (v.state || '')) : k === 'g' ? String(v.action)
    : (v.officer ? 'o:' + v.officer : '') + '|' + (v.support || []).map(x => x.who + '>' + x.whom).join(',') + '|' + (v.coop || []).map(c => c.who).join(','));
  /** 재분석의 검토 판정: (종류 'l'|'f', 이름표) → 'ok' | 'no' | 'unsure' | undefined(판정하지 않음) */
  const verdictOf = entry => {
    const got = new Map((entry && entry.data && Array.isArray(entry.data.review) ? entry.data.review : []).map(x => [x.n, x.v]));
    const by = new Map((entry && Array.isArray(entry.review) ? entry.review : []).map(x => [x.kind + x.id, got.get(x.n)]));
    return (kind, id) => by.get(kind + id);
  };
  /** 읽은 결과의 확정된 사실을 이력에 적는다(결과마다 한 번). old: 예전 판이 저장한 결과를 옮기는 중(모델을 부르지 않는다) → 적었으면 true */
  function factSync(entry, old = false) {
    const c = ctx(), chat = c.chat || [], md = c.chatMetadata, d = entry && entry.data;
    if (!md || typeof md !== 'object' || !d || entry.fx) return false;
    const all = [...(d.people || []), ...(d.garrisons || []), ...(d.places || [])].filter(x => x && x.ok && x.quote);
    // 예전 판(rc.9까지)이 저장한 결과에는 근거 메시지가 적혀 있지 않다(anchor 칸이 없다): 어느 길로 들어오든 옮기는 방식으로 다룬다
    if (!old) old = all.length > 0 && !all.some(x => Object.hasOwn(x, 'anchor'));
    const msg = chat[entry.upto];
    const sigOk = !!msg && D.hash53(entry.upto + ':' + (msg.swipe_id ?? 0) + ':' + msg.mes) === entry.sig;
    const read = sigOk ? controlAnchor(msg) : null;
    const note = line => { const list = d.landSkipped = Array.isArray(d.landSkipped) ? d.landSkipped : []; if (!list.includes(line) && list.length < 12) list.push(line); };
    // 읽은 뒤 기준 메시지가 바뀌었다: 새 결과는 적지 않는다. 옛 저장분은 사실마다 근거 메시지를 따로 확인하므로 옮길 수 있는 것은 옮긴다(줄거리 기억에서 확인한 것은 뺀다)
    if (!read && !old) { if (all.length) note('소속·주둔 — 읽는 사이 기준 메시지가 바뀌어 반영하지 않음(다시 읽으면 지금 내용으로 가립니다)'); return false; }
    entry.fx = 1;
    const box = md.tm_samguk ||= {};
    if (!Array.isArray(box.facts)) box.facts = [];
    const facts = box.facts, indices = controlIndices(chat), t = entry.rq || Date.now(), here = read ? { mesId: entry.upto, anchor: read } : null;
    const items = [];
    const nameOf = (k, x) => (k === 'p' ? x.name : k === 'g' ? `${x.place || ''} ${x.force || ''} 주둔` : x.place) || '기록';
    const take = (k, x) => {
      if (!x || !x.ok || !x.quote) return;
      // 예전 판이 저장한 결과에는 근거 메시지가 적혀 있지 않다: 출처 표시(‘대화 #12’)로 되짚는다
      let anchor = x.anchor || null;
      const tag = /#(\d+)/.exec(String(x.at || ''));
      if (!anchor && old && tag && chat[+tag[1]]) anchor = controlAnchor(chat[+tag[1]]);
      const memo = !anchor;
      if (memo && (tag || !read)) return;
      const at = memo ? entry.upto : indices.get(anchor);
      const spot = memo || at == null || at < 0 ? null : quoteSpot(x.quote, chat[at]);
      // 읽는 사이(또는 읽은 뒤) 그 메시지가 바뀌었으면 적지 않는다(새 결과라면 그 사실을 알린다)
      if (!memo && (!spot || (x.msig && D.hash53(chat[at].mes) !== x.msig))) { if (!old) note(`${nameOf(k, x)} — 읽는 사이 근거 메시지가 바뀌어 반영하지 않음`); return; }
      items.push({ k, ...factOf(k, x), memo, at, anchor: memo ? read : anchor, quote: x.quote, label: x.at || '', ctx: spot ? spot.ctx : null });
    };
    for (const p of d.people || []) if (p && (p.lord != null || p.where || p.state)) take('p', p);
    for (const g of d.garrisons || []) take('g', g);
    for (const r of d.places || []) if (r && (r.officer || (r.coop || []).length || (r.support || []).length)) take('a', r);
    const tgOf = (k, id, v) => (k === 'a' ? (v && v.place) || '' : id);
    const kindOf = (k, v) => (k === 'a' ? (v.officer ? 'o' : '') + ((v.coop || []).length ? 'c' : '') + ((v.support || []).length ? 's' : '') : '');
    const redo = entry.mode === 'redo' && !old && Array.isArray(entry.segs);
    // 재분석: 이 답을 적기 전에 적용 중이던 사실(대상마다 가장 나중 줄. 사람은 소속·있는 곳·생사마다)
    const prior = new Set();
    if (redo) {
      const last = new Map();
      for (const x of factLive(md, entry.upto)) {
        const r = x.r, v = r.v;
        if (r.k !== 'p') last.set(r.k + '|' + r.id, r);
        else { if (v.lord != null) last.set('pl|' + r.id, r); if (v.where) last.set('pw|' + r.id, r); if (v.state) last.set('ps|' + r.id, r); }
      }
      for (const r of last.values()) prior.add(r);
    }
    const touched = new Set();
    // 같은 대상(사람, 세력|거점, 지역의 같은 종류 사실)을 같은 근거로 적은 줄은 한 줄이다: 모델이 같은 일을 읽을 때마다 인용의 길이나 낱말을 조금 달리 적어도 줄이 늘지 않는다.
    // 같은 근거: 줄거리 기억은 겹치는 구절, 대화는 같은 메시지에서 자리가 겹치는 구절(같은 메시지라도 자리가 다른 구절은 다른 일이다)
    const spanAt = (quote, i) => { const sp = i == null || i < 0 ? null : quoteSpot(quote, chat[i]); return sp ? [sp.pos, sp.pos + qNorm(quote).length] : null; };
    const lap = (a, b) => !!a && !!b && a[0] < b[1] && b[0] < a[1];
    // 독자가 직접 지운 기록(x): 같은 대상의 같은 주장은 다시 적지 않는다. 지운 시점보다 뒤의 메시지에서 새로 확인된 것만 받는다
    const vetoes = facts.filter(r => r && r.x && r.v);
    const xAt = r => { const i = r.x.anchor ? indices.get(r.x.anchor) : null; return i == null || i < 0 ? -1 : i; };
    for (const it of items) {
      const q = qNorm(it.quote), tg = tgOf(it.k, it.id, it.v), kd = kindOf(it.k, it.v), sp = it.memo ? null : spanAt(it.quote, it.at), cl = factClaim(it.k, it.v);
      if (vetoes.some(r => r.k === it.k && tgOf(r.k, r.id, r.v) === tg && factClaim(r.k, r.v) === cl && (it.memo || r.anchor === it.anchor || it.at <= xAt(r)))) { it.veto = true; continue; }
      // (독자가 되살린 줄은 내용이 같을 때에만 이 답으로 고쳐 적는다: 소속·있는 곳·생사가 하나라도 다르면 따로 적는다)
      const kept = r => factClaim(r.k, r.v) === cl && (r.k !== 'p' || ((r.v.where || '') === (it.v.where || '') && (r.v.state || '') === (it.v.state || '')));
      const mine = r => !!r && !r.x && !r.man && r.k === it.k && !!r.v && tgOf(r.k, r.id, r.v) === tg && kindOf(r.k, r.v) === kd && !!r.memo === it.memo && (it.memo || r.anchor === it.anchor) && (!r.keep || kept(r));
      let row = facts.find(r => mine(r) && r.id === it.id && qNorm(r.quote) === q)
        || facts.find(r => mine(r) && !touched.has(r) && (quoteSame(r.quote, it.quote) || (!it.memo && lap(spanAt(r.quote, it.at), sp))));
      if (row) { row.id = it.id; row.v = it.v; row.quote = it.quote; if (it.label) row.at = it.label; row.t = t; delete row.off; delete row.rd; if (!it.memo) { row.mesId = it.at; row.ctx = it.ctx; } }
      else { row = { k: it.k, id: it.id, v: it.v, mesId: it.at, anchor: it.anchor, quote: it.quote, at: it.label, t, ...(it.memo ? { memo: true } : { ctx: it.ctx }) }; facts.push(row); }
      if (here) row.seen = [...(Array.isArray(row.seen) ? row.seen : []).filter(x => x && x.anchor !== read), here].slice(-6);
      touched.add(row);
    }
    if (redo) {
      // 재분석: 틀린 것으로 확인된 사실만 거둔다(off). 새 답이 그 사실을 적지 않은 것(누락)은 틀렸다는 근거가 아니다: 그대로 둔다.
      // 틀린 것으로 보는 경우 ─ ① 검토 판정이 ‘아님’·‘불확실’이다  ② 새 답이 같은 대상을 같은 구절로 다시 판단했는데 확정하지 못했다(sure가 참이 아니다)
      //   ③ 적용 중이던 사실인데, 새 답이 같은 대상의 지금 값을 다르게 확정했고 그 근거가 이 사실의 근거보다 뒤가 아니다(새로 읽은 판단은 이 구절을 변화로 받아들이지 않았다)
      // 검토 판정이 ‘맞음’이면 그대로 둔다. 더 나중 근거로 바뀐 옛 상태(과거 이력), 보낸 글에 실리지 않은 사실, 독자가 지우거나 되살린 기록은 건드리지 않는다
      // 거둔 줄에는 까닭을 적는다(rd): 'no'·'unsure' 검토 판정 · 'doubt' ② · 'fix' ③
      const verdict = verdictOf(entry);
      const doubt = [];
      const see = (k, x) => {
        if (!x || x.ok || !x.quote || !x.at) return;
        const i = x.anchor ? indices.get(x.anchor) : null;
        if (x.anchor && (i == null || i < 0)) return;
        const f = factOf(k, x);
        doubt.push({ k, tg: tgOf(k, f.id, f.v), memo: !x.anchor, i, quote: x.quote });
      };
      for (const x of d.people || []) see('p', x);
      for (const x of d.garrisons || []) see('g', x);
      for (const x of d.places || []) see('a', x);
      const good = items.filter(it => !it.veto);
      const differs = (k, a, b) => (k === 'p' ? (a.lord != null && b.lord != null && a.lord !== b.lord) || (!!a.state && !!b.state && a.state !== b.state) || (!!a.where && !!b.where && a.where !== b.where)
        : k === 'g' ? a.action !== b.action : false);
      for (const r of facts) {
        if (!r || r.off || r.man || r.keep || touched.has(r) || !r.v) continue;
        const i = indices.get(r.anchor);
        if (i == null || i < 0 || i > entry.upto || !sentHas(entry.segs, r.quote, !!r.memo, r.anchor)) continue;
        const v = verdict('f', factKey(r));
        if (v === 'ok') continue;
        const tg = tgOf(r.k, r.id, r.v);
        let wrong = v === 'no' || v === 'unsure' ? v : doubt.some(f => f.k === r.k && f.tg === tg && f.memo === !!r.memo &&
          (f.memo ? quoteSame(f.quote, r.quote) : f.i === i && (quoteSame(f.quote, r.quote) || lap(spanAt(f.quote, i), spanAt(r.quote, i))))) ? 'doubt' : '';
        if (!wrong && prior.has(r) && !r.memo) {
          const rs = spanAt(r.quote, i);
          if (good.some(it => it.k === r.k && tgOf(it.k, it.id, it.v) === tg && !it.memo && differs(r.k, r.v, it.v) &&
            (it.at < i || (it.at === i && !!rs && (spanAt(it.quote, i) || [Infinity])[0] <= rs[0])))) wrong = 'fix';
        }
        if (wrong) { r.off = t; r.rd = wrong; }
      }
    }
    if (facts.length > FACT_MAX) {
      // (독자가 직접 적거나 지우거나 되살린 줄은 덜어 내지 않는다)
      const spare = new Set(facts.filter(r => !r || (!r.man && !r.x && !r.keep)).sort((a, b) => (!!(b && b.off) - !!(a && a.off)) || (Number(a && a.t) || 0) - (Number(b && b.t) || 0)).slice(0, facts.length - FACT_MAX));
      box.facts = facts.filter(r => !spare.has(r));
    }
    return items.length > 0;
  }
  /** 예전 판이 저장한 읽기 결과를 사실 이력으로 옮긴다(채팅마다 한 번, 모델 호출 없음) */
  function factSeed(md) {
    const box = md && md.tm_samguk;
    if (!box || box.fxv === 1 || md !== ctx().chatMetadata) return;
    box.fxv = 1;
    let any = false;
    for (const e of Object.values(box.log || {}).filter(okEntry).sort((a, b) => (a.rq || 0) - (b.rq || 0))) {
      if (e.fx) continue;
      try { any = factSync(e, true) || any; } catch (err) { console.warn('[삼국지 형세도] 사실 이력 옮기기 실패', err); }
    }
    if (any) { const c = ctx(); try { (c.saveMetadataDebounced || c.saveMetadata || (() => {})).call(c); } catch {} }
  }
  /** 그 시점에 유효한 사실의 줄(오래된 것부터: 뒤의 것이 앞의 것을 덮는다) */
  function factLive(md, p) {
    const facts = md && md.tm_samguk && md.tm_samguk.facts;
    if (!Array.isArray(facts) || !facts.length || !(p >= 0)) return [];
    const chat = ctx().chat || [], indices = controlIndices(chat);
    const idx = a => { const i = a ? indices.get(a) : null; return i == null ? -1 : i; };
    const live = [];
    for (const r of facts) {
      if (!r || r.off || !r.v) continue;
      const i = idx(r.anchor);
      // (날짜가 없는 옛 메시지는 같은 자리에 있을 때에만 신뢰한다)
      if (i < 0 || i > p || (i !== r.mesId && !chat[i].send_date)) continue;
      if (r.man) { live.push({ r, i, when: i, t: Number(r.t) || 0, man: 1 }); continue; }
      if (!r.memo) { const spot = quoteSpot(r.quote, chat[i]); if (!spot || (r.ctx && spot.ctx !== r.ctx)) continue; }
      // 독자가 되살린 자동 기록(keep): 직접 적은 값과 같은 자리에 선다(그 근거 메시지부터 적용)
      if (r.keep) { live.push({ r, i, when: i, t: Number(r.t) || 0, man: 1 }); continue; }
      const when = Math.max(i, ...(Array.isArray(r.seen) ? r.seen : []).map(x => idx(x && x.anchor)).filter(n => n >= 0 && n <= p));
      live.push({ r, i, when, t: Number(r.t) || 0, man: 0 });
    }
    // 독자가 직접 적은 값·되살린 기록은 그 시점까지의 글에서 나온 자동 기록보다 앞선다: 나중 읽기가 그 앞의 구절을 다시 확인해도 넘지 못한다.
    // 그 시점보다 뒤의 메시지에서 확인된 것만 넘는다.
    // 견주는 상대 ─ 사람: 같은 사람의 줄 가운데 같은 속성(소속·있는 곳·생사)을 말하는 것(직접 적은 줄은 소속만 말한다) · 주둔: 같은 세력|거점
    //   · 지역: 같은 줄(되살린 지역 사실은 같은 곳의 자동 기록 모두: 관직의 주인은 곳마다 하나다)
    const mans = live.filter(x => x.man);
    const says = v => (v.lord != null ? 1 : 0) | (v.where ? 2 : 0) | (v.state ? 4 : 0);
    const rival = (m, x) => m.r.k === x.r.k && (m.r.k === 'p' ? m.r.id === x.r.id && (says(m.r.v) & says(x.r.v)) !== 0
      : m.r.k === 'a' && !m.r.man ? (m.r.v.place || '') === (x.r.v.place || '') : m.r.id === x.r.id);
    if (mans.length) for (const x of live) {
      if (x.man) continue;
      for (const m of mans) if (rival(m, x) && x.i <= m.i && x.when > m.i) x.when = m.i;
    }
    return live.sort((a, b) => a.when - b.when || a.man - b.man || a.t - b.t);
  }
  /** 독자가 직접 고친 사실 가운데 그 시점까지의 것(지운 자동 기록, 직접 적은 값, 되살린 기록) → [{ fid, text, quote, man, kept, i }] */
  function factFixes(point) {
    const md = point && point.metadata, p = point ? point.mesId : -1;
    const facts = md && md.tm_samguk && md.tm_samguk.facts;
    if (!Array.isArray(facts) || !(p >= 0)) return [];
    const indices = controlIndices(ctx().chat || []), out = [];
    for (const r of facts) {
      if (!r || !r.v || !(r.x || r.man || r.keep)) continue;
      const i = r.anchor ? indices.get(r.anchor) : null;
      if (i != null && i >= 0 && i <= p) out.push({ fid: factKey(r), text: factText(r), quote: r.quote || '', man: !!r.man, kept: !r.man && !r.x && !!r.keep, i });
    }
    return out;
  }
  /** 재분석이 거둔 사실 가운데 그 시점까지의 것(근거가 지금도 글에 있는 것만, 나중에 거둔 것부터) → [{ fid, text, quote, at, why }] */
  const DROP_WHY = { no: '판정 ‘아님’', unsure: '판정 ‘불확실’', doubt: '확정하지 못함', fix: '다른 값으로 고침' };
  function factDrops(point) {
    const md = point && point.metadata, p = point ? point.mesId : -1;
    const facts = md && md.tm_samguk && md.tm_samguk.facts;
    if (!Array.isArray(facts) || !(p >= 0)) return [];
    const chat = ctx().chat || [], indices = controlIndices(chat), out = [];
    for (const r of facts) {
      if (!r || !r.v || !r.off || r.x || r.man) continue;
      const i = r.anchor ? indices.get(r.anchor) : null;
      if (i == null || i < 0 || i > p || (i !== r.mesId && !chat[i].send_date)) continue;
      if (!r.memo) { const spot = quoteSpot(r.quote, chat[i]); if (!spot || (r.ctx && spot.ctx !== r.ctx)) continue; }
      out.push({ fid: factKey(r), text: factText(r), quote: r.quote || '', at: r.memo ? r.at || '줄거리 기억' : '대화 #' + i, why: DROP_WHY[r.rd] || '', t: Number(r.off) || 0, i });
    }
    return out.sort((a, b) => b.t - a.t || b.i - a.i);
  }
  let factBusy = false;
  let factForm = { key: '', open: false, msg: '', err: false, vals: {} };
  let factOpen = { key: '', fix: false, drop: false };
  /** 사실 한 줄을 지우거나 되살린다. 자동 기록은 지워도 다시 읽을 때 되살아나지 않게 표시만 해 둔다(x). 직접 적은 줄은 그대로 없앤다.
      재분석이 거둔 줄을 되살리면 다음 재분석이 다시 거두지 않게 표시해 둔다(keep).
      how: 'del' 지우기 · 'undel' 직접 지운 줄 되살리기 · 'keep' 재분석이 거둔 줄 되살리기 */
  async function factAct(fid, how) {
    const point = controlPoint();
    if (factBusy || !point || !controlPointIsCurrent(point)) return;
    factBusy = true;
    let ok = false;
    try {
      ok = await landEdit(point, box => {
        const facts = Array.isArray(box.facts) ? box.facts : [];
        // (같은 구절에서 다른 주장이 나와 이름표가 같은 줄이 둘일 수 있다: 단추가 놓인 목록에 맞는 줄을 고른다.
        //  지울 때에는 유효한 줄(화면에 보이는 것은 되살린 줄이 먼저다), 되살릴 때에는 직접 지운 줄과 재분석이 거둔 줄을 가린다)
        const same = facts.filter(x => x && x.v && factKey(x) === fid);
        const byT = (a, b) => (Number(b.t) || 0) - (Number(a.t) || 0);
        const r = how === 'keep' ? same.find(x => x.off && !x.x && !x.man) : how === 'undel' ? same.find(x => x.off && x.x && !x.man)
          : same.find(x => x.man) || same.filter(x => !x.off && x.keep).sort(byT)[0] || same.find(x => !x.off);
        if (!r) return null;
        if (r.man) {
          const at = facts.indexOf(r);
          facts.splice(at, 1);
          return () => { facts.splice(at, 0, r); };
        }
        if (how !== 'del') {
          const was = { off: r.off, x: r.x, rd: r.rd, keep: r.keep };
          delete r.off; delete r.x;
          if (how === 'keep') { delete r.rd; r.keep = 1; }
          return () => { r.off = was.off; for (const k of ['x', 'rd', 'keep']) { if (was[k] === undefined) delete r[k]; else r[k] = was[k]; } };
        }
        if (r.off) return null;
        r.off = Date.now(); r.x = { mesId: point.mesId, anchor: point.anchor };
        return () => { delete r.off; delete r.x; };
      });
    } catch (e) { console.warn('[삼국지 형세도] 사실 고치기 실패', e); }
    factBusy = false;
    if (!ok) { try { toastr.error('저장하지 못했어요.'); } catch {} }
    if (S.open) renderAtlas();
  }
  /** 소속·주둔·지지(지원)를 지금 보는 시점에 직접 적는다(kind: lord | st | wd | sup). 같은 대상을 같은 시점에 다시 적으면 바꿔 적는다 */
  async function factAdd(kind) {
    const point = controlPoint();
    if (factBusy || !point || !controlPointIsCurrent(point)) return;
    const vals = {};
    for (const k of ['fa-p', 'fa-l', 'fa-f', 'fa-c', 'fa-a', 'fa-w', 'fa-m']) vals[k] = String(atBox.querySelector(`[data-e="${k}"]`)?.value || '').trim();
    const geo = atlas.geo;
    const locOf = n => { n = cleanNm(n); if (!n) return null; if (geo.areaById.has(n)) return { lv: 'area', areas: [n] }; return geo.locate(n) || (HAS_HAN.test(n) ? geo.locateHan(n) : null); };
    let k = '', fact = null, err = '';
    if (kind === 'lord') {
      const name = koName(vals['fa-p']), raw = cleanNm(vals['fa-l']), lord = NONE_RE.test(raw) ? '' : koName(raw);
      if (!name) err = '인물 이름을 적어 주세요(예: 장료).';
      else { k = 'p'; fact = factOf('p', { name, lord: lord === name ? '' : lord, rel: '', where: '', state: '', why: '' }); }
    } else if (kind === 'st' || kind === 'wd') {
      const force = koName(cleanNm(vals['fa-f']).replace(/(?:의\s*병력|부대|군)$/u, '').trim()), loc = locOf(vals['fa-c']);
      if (!force) err = '세력을 이끄는 사람의 이름을 적어 주세요(예: 손책).';
      else if (!loc || !loc.city) err = '지도에 있는 성 이름을 적어 주세요(예: 하비).';
      else { k = 'g'; fact = factOf('g', { force, place: loc.city, loc, action: kind === 'st' ? 'station' : 'withdraw' }); }
    } else {
      const place = cleanNm(vals['fa-a']), loc = locOf(place), who = cleanNm(vals['fa-w']), whom = koName(vals['fa-m']);
      if (!loc) err = '지도에 있는 지역이나 성 이름을 적어 주세요(예: 서주).';
      else if (!who || !whom) err = '누가 누구를 지지하는지 적어 주세요.';
      else { k = 'a'; fact = factOf('a', { place, loc: { lv: loc.lv, areas: loc.areas.slice(), city: loc.city || '', region: loc.region || '' }, officer: '', title: '', coop: [], support: [{ who, whom, what: '' }], note: '' }); }
    }
    const key = factForm.key;
    if (!fact) { factForm = { key, open: true, msg: err, err: true, vals }; renderAtlas(); return; }
    const row = { k, id: fact.id, v: fact.v, mesId: point.mesId, anchor: point.anchor, quote: '', at: '', man: 1, t: Date.now() };
    factBusy = true;
    let ok = false;
    try {
      ok = await landEdit(point, box => {
        if (!Array.isArray(box.facts)) box.facts = [];
        const facts = box.facts, old = facts.filter(r => r && r.man && r.k === k && r.id === row.id && r.anchor === row.anchor);
        for (const r of old) facts.splice(facts.indexOf(r), 1);
        facts.push(row);
        return () => { facts.splice(facts.indexOf(row), 1); facts.push(...old); };
      });
    } catch (e) { console.warn('[삼국지 형세도] 사실 적기 실패', e); }
    factBusy = false;
    factForm = ok ? { key, open: true, msg: `적었어요 — ${factText(row)}`, err: false, vals: {} } : { key, open: true, msg: '저장하지 못했어요.', err: true, vals };
    if (S.open) renderAtlas();
  }
  /** 그 시점에 유효한 사실 → { people, places, garrisons } (읽기 결과와 같은 모양). 모델은 부르지 않는다 */
  function factState(point) {
    const out = { people: [], places: [], garrisons: [] };
    const md = point && point.metadata, p = point ? point.mesId : -1;
    if (!md || !md.tm_samguk || p < 0) return out;
    factSeed(md);
    const live = factLive(md, p);
    if (!live.length) return out;
    // 출처는 지금 보는 시점을 기준으로 적는다: 읽을 때 ‘가장 최근 답변’이던 글도 그 뒤에 답변이 더 오면 ‘대화 #n’이다
    const manTag = x => (x.r.man ? `메시지 #${x.i}에서 직접 적음` : '');
    const ev = x => ({ quote: x.r.quote || '', at: x.r.man ? '' : x.r.memo ? x.r.at || '줄거리 기억' : (x.i === p ? '가장 최근 답변 #' : '대화 #') + x.i, ok: true, fid: factKey(x.r), man: manTag(x) });
    const people = new Map(), gar = new Map(), area = new Map();
    for (const x of live) {
      const v = x.r.v;
      if (x.r.k === 'p') {
        // 사람은 속성별로 가장 나중 값을 쓴다(나중 사실이 소속을 말하지 않았다고 앞서 확인한 소속이 지워지지 않는다)
        const o = people.get(x.r.id) || { name: v.name, lord: null, rel: '', where: '', state: '', why: '', quote: '', at: '', ok: true };
        const lead = v.lord != null || !o.quote;
        if (v.lord != null) { o.lord = v.lord; o.rel = v.rel || ''; o.fl = factKey(x.r); }
        if (v.where) o.where = v.where;
        // (생사는 그 줄의 근거를 따로 들고 간다: 소속을 말한 줄과 생사를 말한 줄이 다를 수 있다)
        if (v.state) { o.state = v.state; o.fs = factKey(x.r); const e = ev(x); o.se = { quote: e.quote, at: e.at, why: manTag(x) || v.why || '' }; }
        if (lead) { o.why = manTag(x) || v.why || ''; Object.assign(o, ev(x)); }
        people.set(x.r.id, o);
      } else if (x.r.k === 'g') gar.set(x.r.id, { ...v, ...ev(x) });
      else { area.delete(x.r.id); area.set(x.r.id, { ...v, coop: v.coop || [], support: v.support || [], ...ev(x) }); }
    }
    // 한 곳의 같은 자리(관직)는 가장 나중에 확인된 사람 하나만 남긴다
    const posts = new Map(), places = [];
    for (const row of [...area.values()].reverse()) {
      let r = row;
      if (r.officer) {
        const taken = posts.get(r.place) || posts.set(r.place, []).get(r.place);
        if (taken.some(tt => !tt || !r.title || tt === r.title)) r = { ...r, officer: '', title: '' }; else taken.push(r.title || '');
      }
      if (r.officer || r.coop.length || r.support.length) places.unshift(r);
    }
    out.people = [...people.values()];
    out.garrisons = [...gar.values()];
    out.places = places;
    return out;
  }

  function logPut(chatId, point, entry, T = null) {
    logMem.set(logKey(chatId, point), entry);
    if (chatIdNow() !== chatId) { entry.pending = true; return false; } // 다른 채팅으로 옮겼으면 그 채팅의 기록에는 쓰지 않는다
    try {
      const c = ctx(), md = c.chatMetadata;
      if (!md || typeof md !== 'object') return false;
      // 모델이 확인한 지배 변화를 이 채팅의 이력에 적는다(한 번만). 그림은 이력을 보고 그린다
      // 사실 이력(소속)을 먼저 적는다: 지배 변화의 세력은 이 답이 확인한 소속까지 반영해 정한다(여포가 유비에게 귀순했고 하비를 쥐었다면 유비 세력의 땅이다)
      try { factSync(entry); } catch (e) { console.warn('[삼국지 형세도] 사실 이력 적기 실패', e); }
      try { landSync(entry, T); } catch (e) { console.warn('[삼국지 형세도] 지배 변화 적기 실패', e); }
      const box = md.tm_samguk = md.tm_samguk || {}, log = box.log = box.log || {};
      log[point] = entry;
      const olds = Object.keys(log).filter(k => k !== 'now');
      while (olds.length > 3) delete log[olds.shift()];
      (c.saveMetadataDebounced || c.saveMetadata || (() => {})).call(c);
      return true;
    } catch (e) { console.warn('[삼국지 형세도] 저장 실패', e); return false; }
  }

  const cleanNm = s => String(s == null ? '' : s).replace(/\s*[(（][^)）]*[)）]\s*/g, '').replace(/[?？]+$/, '').replace(/\s+(?:등|일행|세력|군|부대)$/, '').trim();
  /** 모델이 한자로 적은 이름은 사전에서 한국어 표기를 찾아 바꾼다 */
  const koName = s => {
    s = cleanNm(s);
    if (!s || !HAS_HAN.test(s) || /[가-힣]/.test(s)) return s;
    const keys = lex.hanIndex.get(s) || lex.hanIndex.get(D.simp(s));
    if (keys) return keys.find(k => personKeys.has(k)) || keys[0];
    return s;
  };
  const nameOf = x => (typeof x === 'string' ? x : (x && (x.name || x.who)) || '');
  const NONE_RE = /^(?:없음|없다|무|독립|자립|스스로|none|self)?$/i;
  const UNKNOWN_RE = /^(?:모름|불명|미상|불분명|알\s*수\s*없음|해당\s*없음|null|n\/a|unknown|-|\?)$/i;
  const QSTRIP = /[“”"'‘’「」『』\s，,。.！!？?；;：:、·—\-~（）()《》〈〉\[\]]/g;
  const qNorm = s => D.simp(String(s || '').replace(QSTRIP, ''));
  /** 구절을 줄임표로 나눈 조각들. 조각 하나라도 글에 없으면 근거로 치지 않으므로 한 글자짜리 조각도 버리지 않는다
   *  (‘刘备收复下邳…狼’의 ‘狼’처럼 원문에 없는 꼬리를 붙인 구절을 거른다) */
  function quoteParts(quote) {
    const parts = String(quote || '').split(/…+|\.{3,}/).map(qNorm).filter(Boolean);
    return parts.length && parts.join('').length >= 4 ? parts : null;
  }
  /** 조각들이 차례대로 한 글 안에 모두 있으면 첫 조각의 자리, 아니면 -1 */
  function partsAt(parts, hay) {
    let cursor = hay.length;
    for (let j = parts.length - 1; j >= 0; j--) {
      const offset = hay.slice(0, cursor).lastIndexOf(parts[j]);
      if (offset < 0) return -1;
      cursor = offset;
    }
    return cursor;
  }
  /** 모델이 적은 근거 구절이 실제로 보낸 글에 있는지, 있다면 어디(줄거리 기억·대화 #n·가장 최근 답변)에 있는지.
   *  구절 전체가 한 대목 안에 있어야 한다: 앞머리 몇 글자만 진짜 글과 맞추고 뒤를 지어 붙인 구절은 근거로 치지 않는다.
   *  모델이 ‘…’로 가운데를 줄였으면 줄임표로 나뉜 조각이 모두 같은 대목에 있어야 한다. 문장부호·간체/번체 차이는 보지 않는다 */
  function locateQuote(quote, segs) {
    const parts = quoteParts(quote);
    if (!parts) return null;
    for (let i = segs.length - 1; i >= 0; i--) {
      const cursor = partsAt(parts, segs[i].sq3 || (segs[i].sq3 = qNorm(segs[i].sq)));
      if (cursor >= 0) return { label: segs[i].label, order: i * 10000000 + cursor, index: i };
    }
    return null;
  }
  /** 메시지에서 분석에 보내는 것과 같은 범위의 글(선택지·생각·그림처럼 본문 밖의 글은 뺀다). 인용은 이 범위에서만 확인한다:
   *  본문에서 지운 문장이 선택지 안에만 남아 있다면 그것은 지배의 근거가 아니다 */
  const quoteHay = new WeakMap();
  function sourceTexts(msg) {
    let hay = quoteHay.get(msg);
    if (!hay || hay.mes !== msg.mes) {
      let body = '';
      try { body = D.splitMessage(msg.mes).body || ''; } catch {}
      hay = { mes: msg.mes, texts: [...new Set([tidy(msg.mes), body].filter(Boolean))].map(text => ({ full: qNorm(text), lines: text.split(/\n+/).map(qNorm).filter(Boolean) })) };
      quoteHay.set(msg, hay);
    }
    return hay.texts;
  }
  /** 그 구절이 메시지의 ‘지금’ 본문에 남아 있으면 { pos: 본문에서의 자리, ctx: 인용이 든 문단의 서명 }, 없으면 null. 모델은 부르지 않는다.
   *  읽은 뒤 본문이 고쳐져 인용이 사라졌으면 옛 인용은 지배의 근거가 아니다. 인용이 든 문단이 바뀌었으면(ctx가 다르면) 뜻이 뒤집혔을 수 있다 */
  function quoteSpot(quote, msg) {
    if (!msg || typeof msg.mes !== 'string') return null;
    const parts = quoteParts(quote);
    if (!parts) return null;
    for (const text of sourceTexts(msg)) {
      const pos = partsAt(parts, text.full);
      if (pos < 0) continue;
      let line = '';
      for (const l of text.lines) if (partsAt(parts, l) >= 0) line = l;
      return { pos, ctx: D.hash53(line || text.full) };
    }
    return null;
  }
  /** 모델이 적은 거점 이름을 지도의 한 곳으로 짚는다. 지도와 사전에 그대로 실린 이름만 받는다.
   *  받는 것: ‘양주(涼州)’처럼 지도 표제 그대로, 괄호 안에 곁들인 한자, ‘하비성’·‘下邳城’, ‘서주 하비’처럼 넓은 곳과 그 안의 한 곳을 나란히 적은 이름.
   *  받지 않는 것: ‘하비와 소패 사이’처럼 이름이 섞인 글(글 속에서 이름 하나를 골라내지 않는다) */
  function landPlace(raw, scope) {
    const geo = atlas.geo, text = String(raw == null ? '' : raw).trim();
    if (!text) return null;
    // 괄호 안의 이름은 모두 본다(‘하비(下邳)(小沛)’처럼 괄호가 둘 이상이면 하나라도 다른 곳을 가리킬 때 고르지 않는다)
    const inners = [...text.matchAll(/[(（]([^)）]+)[)）]/g)].map(m => m[1].trim()).filter(Boolean);
    const one = name => {
      if (geo.areaById.has(name)) return { lv: 'area', areas: [name] };
      for (const n of new Set([name, name.replace(/(?:城|縣|县|성|현)$/, '')])) {
        // 한 글자 이름(허·업·완)은 성 이름으로 그대로 실린 것만 받는다
        const loc = (scope && geo.locateScope(n, scope)) || (n.length >= 2 ? geo.locateExact(n) : geo.locateScope(n, 'city'));
        if (loc) return loc;
      }
      // ‘서주의 하비’: 넓은 곳 이름에 붙은 ‘의’
      if (/[가-힣]{2,}의$/.test(name)) return one(name.slice(0, -1));
      return null;
    };
    // big이 small을 품는 더 넓은 곳인가
    const holds = (big, small) => LAND_RANK[big.lv] < LAND_RANK[small.lv] && small.areas.length === 1 && big.areas.includes(small.areas[0]) && (big.lv !== 'region' || big.region === small.region);
    const pick = name => {
      const locs = name ? name.split(/\s+/).filter(Boolean).map(one) : [];
      if (!locs.length || locs.some(loc => !loc)) return null;
      const best = locs.reduce((a, b) => (LAND_RANK[b.lv] > LAND_RANK[a.lv] ? b : a));
      // 나란히 적힌 다른 이름은 모두 그 한 곳을 품는 더 넓은 곳이어야 한다
      return locs.every(loc => loc === best || holds(loc, best)) ? best : null;
    };
    const whole = pick(text); // 지도 표제 그대로(‘양주(涼州)’)
    if (whole) return whole;
    const agree = (a, b) => landIdOf(a) === landIdOf(b) || holds(a, b) || holds(b, a);
    const deeper = (a, b) => (LAND_RANK[b.lv] > LAND_RANK[a.lv] ? b : a);
    // 괄호 안의 낱말 하나: 지명이면 그곳(‘하비와’처럼 조사가 붙은 것도 본다)
    const word = w => { if (!w) return null; const bare = w.replace(/(?:이랑|랑|와|과|및)$/, ''); return one(w) || (bare && bare !== w ? one(bare) : null); };
    // 괄호 안에 적힌 지명들. 가운뎃점·빗금·쉼표·공백으로 나란히 적은 낱말을 하나씩 본다(‘下邳·小沛’·‘下邳/小沛’·‘下邳 小沛’).
    // 지명으로 읽히는 낱말들이 한 곳으로 모이지 않으면 두 곳을 한 대상으로 적은 것이다: 겉이름만 떼어 쓰지 않고 어느 곳도 고르지 않는다.
    // 지명이 하나도 없는 괄호(‘하비(성)’)는 덧말로 보고 넘어간다
    // 한자로 이어 쓴 낱말(‘下邳与小沛’·‘下邳城和小沛城’·‘下邳或者小沛’)은 그 안에 든 지명을 모두 본다
    const inside = w => {
      if (!HAS_HAN.test(w)) return [];
      const out = [];
      for (let a = 0; a < w.length; a++) for (let n = 4; n >= 2; n--) {
        const loc = a + n <= w.length ? one(w.slice(a, a + n)) : null;
        if (loc && !out.some(o => landIdOf(o) === landIdOf(loc))) out.push(loc);
      }
      return out;
    };
    const hans = [];
    for (const inner of inners) {
      const locs = inner.split(/[\s·・‧,，、;；\/／|&＆+~～→↔=\-–—]+/).flatMap(w => { const loc = word(w); return loc ? [loc] : inside(w); });
      if (!locs.length) continue;
      const best = locs.reduce(deeper);
      if (!locs.every(loc => agree(loc, best))) return null;
      hans.push(best);
    }
    const bare = cleanNm(text), outer = pick(bare);
    // 한글 이름과 괄호 안의 이름이 서로 다른 곳을 가리키면(‘하비(小沛)’·‘하비(下邳)(小沛)’·‘소패(下邳·小沛)’) 어느 쪽도 고르지 않는다
    if (outer) return hans.every(h => agree(outer, h)) ? outer : null;
    // 괄호 밖의 글을 한 곳으로 짚지 못했으면(‘하비와 소패 사이(小沛)’·‘하비 소패(小沛)’) 괄호 안 이름만으로 고르지 않는다
    if (bare || !hans.length || !hans.every(h => agree(hans[0], h))) return null;
    return hans.reduce(deeper);
  }
  const TERRITORY_VERSION = 2;
  const LAND_RANK = { area: 1, region: 2, city: 3 };
  const CONTROL_ST = new Map([['현재', 'now'], ['과거', 'past'], ['미확정', 'open'], ['아님', 'no']]);
  /** 모델이 control에 적은 지배 판단을 지도에 걸 수 있는 줄로 옮긴다.
   *  누가 주인인지, 실제 일인지 소문·옛일인지, 무엇이 기준 시점의 상태인지는 모델의 판단(state)을 그대로 받는다.
   *  확장이 보는 것: ① 응답 형식(세력 이름, 정해진 state 값) ② 거점과 범위를 지도에서 한 곳으로 짚을 수 있는가 ③ 인용이 실제로 보낸 글에 있는가(있다면 어느 메시지인가).
   *  본문에서의 자리, 응답 배열의 순서, 인용에 든 낱말로 뜻을 다시 가리지 않는다. 한 거점에 확정과 후보가 함께 와도 서로 밀어내지 않는다.
   *  (한 거점에 서로 다른 세력이 함께 ‘현재’로 적힌 답은 이력에 적을 때 가린다: 같은 세력인지는 그 시점의 지도로 견준다 — landSync)
   *  → { list: 이력에 적을 줄(현재·과거·미확정·아님 모두), skipped: 받지 못한 것과 까닭 } */
  function readControllers(control, segs) {
    const found = new Map(), skipped = [], dup = new Set();
    for (const a of control) {
      if (!a || typeof a.ruler !== 'string') continue;
      const ruler = koName(a.ruler), place = cleanNm(a.place || a.area);
      if (!place || !ruler || NONE_RE.test(ruler) || UNKNOWN_RE.test(ruler)) continue;
      const st = CONTROL_ST.get(typeof a.state === 'string' ? a.state.trim() : '');
      // 받지 못한 까닭은 지도를 바꾸는 판단(현재·아님)일 때에만 적는다. 과거·미확정은 어차피 지도에 쓰지 않는다
      const loud = st !== 'past' && st !== 'open';
      const skip = why => { if (loud) skipped.push(`${place}: ${ruler} 지배 — ${why}`); };
      if (!st) { skip(`상태 표시(state)가 정해진 값(현재·과거·미확정·아님)이 아니라${typeof a.state === 'string' && a.state.trim() ? `(‘${short(a.state.trim(), 14)}’)` : ''} 지배권은 그대로 둠`); continue; }
      // 범위: 모델이 고른 단위에 꼭 맞는 이름이 있으면 그곳, 없으면 이름이 가리키는 곳. 이름보다 좁은 범위(‘서주’의 성 하나)는 짚을 수 없다
      const scope = Object.hasOwn(LAND_RANK, a.scope) ? a.scope : '';
      let loc = landPlace(a.place || a.area, scope);
      if (loc && (loc.seat || (scope && LAND_RANK[scope] > LAND_RANK[loc.lv]))) loc = null;
      const tid = landIdOf(loc);
      // (짚지 못한 이름은 모델이 적은 그대로 보여 준다: ‘소패(下邳·小沛)’처럼 두 곳을 한 대상으로 적은 경우를 알아볼 수 있게)
      if (!tid || !LAND.has(tid)) { if (loud) skipped.push(`${short(String(a.place || a.area || place).trim(), 24)}: ${ruler} 지배 — 어느 거점인지 지도에서 한 곳으로 짚지 못함`); continue; }
      const quote = String(a.quote || a.evidence || '').trim(), source = locateQuote(quote, segs);
      if (!source) { skip('근거 구절을 보낸 글에서 찾지 못함'); continue; }
      const seg = segs[source.index];
      const id = [tid, ruler, st, seg.anchor ?? source.label, qNorm(quote)].join('\u0001');
      if (dup.has(id)) continue;
      dup.add(id);
      (found.get(tid) || found.set(tid, []).get(tid)).push({ tid, place: LAND.get(tid).name, scope: LAND.get(tid).lv, ruler, st, quote, at: source.label,
        messageId: seg.messageId ?? null, anchor: seg.anchor ?? null, msig: seg.sig ?? null, note: short(String(a.note || '').trim(), 120) });
    }
    return { list: [...found.values()].flat(), skipped };
  }
  /** 모델 응답을 다듬는다: 이름 정리, 근거 구절 확인(at), 확실한 것(ok)만 지도에 반영하도록 표시 */
  function normalizeLog(d, segs, T = S.T) {
    const geo = atlas.geo;
    const locOf = s => { s = cleanNm(s); if (!s) return null; if (geo.areaById.has(s)) return { lv: 'area', areas: [s] }; return geo.locate(s) || (HAS_HAN.test(s) ? geo.locateHan(s) : null); };
    const mark = x => {
      x.quote = String(x.quote || '').trim();
      const source = locateQuote(x.quote, segs);
      x.at = source?.label || null;
      x.sourceOrder = source?.order ?? null;
      // 근거가 든 메시지(줄거리 기억이면 없음). 사실 이력에 적을 때 그 메시지의 지금 본문과 견준다
      const from = source ? segs[source.index] : null;
      x.anchor = from?.anchor ?? null; x.mid = from?.messageId ?? null; x.msig = from?.sig ?? null;
      // 확실성(sure)은 참일 때만 확정으로 받는다. 값이 없으면 참으로 본다. 그 밖의 값("false"·"불확실"·0)은 확정이 아니다
      x.ok = (x.sure == null || x.sure === true || (typeof x.sure === 'string' && /^\s*true\s*$/i.test(x.sure))) && !!source;
      return x;
    };
    const people = [], places = [];
    for (const p of arr(d.people)) {
      const name = koName(p && p.name);
      if (!name) continue;
      const raw = p.lord == null ? null : cleanNm(p.lord);
      const lord = raw == null || UNKNOWN_RE.test(raw) ? null : NONE_RE.test(raw) ? '' : koName(raw);
      people.push(mark({ name, lord: lord === name ? '' : lord, rel: String(p.rel || p.role || '').trim(), where: cleanNm(p.where), state: String(p.state || '').trim(), why: short(String(p.why || p.note || '').trim(), 90), sure: p.sure, quote: p.quote || p.evidence }));
    }
    for (const a of arr(d.areas)) {
      const placeName = cleanNm(a && (a.place || a.area));
      const loc = locOf(placeName);
      if (!loc) continue;
      const officer = cleanNm(a.officer);
      places.push(mark({ place: placeName, loc: { lv: loc.lv, areas: loc.areas.slice(), city: loc.city || '', region: loc.region || '' },
        officer: NONE_RE.test(officer) || UNKNOWN_RE.test(officer) ? '' : koName(officer), title: String(a.title || '').trim(),
        coop: arr(a.coop).map(x => ({ who: koName(nameOf(x)), withWhom: koName(x && (x.with || x.whom)), what: String((x && x.what) || '').trim() })).filter(x => x.who),
        support: arr(a.support).map(x => ({ who: cleanNm(x && x.who), whom: koName(x && x.whom), what: String((x && x.what) || '').trim() })).filter(x => x.who && x.whom),
        note: short(String(a.note || '').trim(), 120), sure: a.sure, quote: a.quote || a.evidence }));
    }
    const hereLoc = locOf(d.here);
    const forceName = raw => {
      const name = koName(raw);
      if (personKeys.has(name)) return name;
      return koName(cleanNm(raw).replace(/(?:의\s*병력|부대|군|軍|军)$/u, '').trim());
    };
    // 주둔은 모델이 garrisons에 적은 것만 쓴다. 적지 않았으면 없는 것이다(인물·지역의 인용에서 확장이 주둔을 따로 찾아내지 않는다)
    const claims = arr(d.garrisons).filter(x => x && typeof x === 'object').map(x => ({ ...x, force: forceName(x.force) }));
    const data = judgeLog({ manualTerritory: true, time: String(d.time || '').trim(), here: hereLoc ? hereLoc.areas[0] : '', people, places, garrisons: mapGarrisons(claims, people, places, mark), moved: arr(d.moved).map(String).filter(Boolean).slice(0, 6), unclear: arr(d.unclear).map(String).filter(Boolean).slice(0, 8) });
    // 재분석의 검토 판정(번호 → 맞음·아님·불확실). 그 밖의 값은 판정하지 않은 것으로 본다
    const VERDICT = { 맞음: 'ok', 아님: 'no', 불확실: 'unsure' };
    data.review = arr(d.review).map(x => ({ n: Number(x && x.n), v: VERDICT[String((x && x.v) || '').trim()] })).filter(x => Number.isInteger(x.n) && x.v).slice(0, 60);
    const lands = readControllers(arr(d.control).filter(x => x && typeof x === 'object'), segs);
    // 예전 응답 형식(areas의 ruler)으로 온 지배는 받지 않는다: 지금의 상태인지 옛 기록인지에 대한 모델의 판단(state)이 없다
    if (!Array.isArray(d.control) && arr(d.areas).some(a => a && typeof a.ruler === 'string' && a.ruler.trim())) lands.skipped.push('지배 세력이 예전 응답 형식(areas의 ruler)으로 와서 반영하지 않음 — 지금의 상태인지에 대한 판단(control의 state)이 없습니다');
    data.territoryVersion = TERRITORY_VERSION;
    data.controllers = lands.list;
    data.landSkipped = lands.skipped.slice(0, 8);
    return data;
  }
  /** 모델이 적은 주둔·철수를 지도의 거점에 건다. 세력과 거점이 사전·지도에 있는지, 인용이 보낸 글에 있는지만 확인한다(samguk-garrisons.js).
   *  claims가 없으면(주둔 칸이 없던 옛 저장 결과를 옮길 때) 인물·지역의 인용에서 주둔을 찾아 그 칸을 채운다 */
  function mapGarrisons(claims, people, places, mark) {
    const geo = atlas.geo;
    return resolveGarrisons({
      claims, people, places, mark, forms: personForms,
      ownName: n => { personForms(n); const h = (personRec.get(n) || {}).hanja || (lex.hanOf.get(n) || [])[0] || ''; return h ? [h, D.simp(h)] : []; },
      locate: n => geo.locate(n) || (HAS_HAN.test(n) ? geo.locateHan(n) : null),
      placeForms: l => { const n = geo.namesOf(l); return [...n.ko, ...n.han, ...n.han.map(h => D.simp(h))]; },
      known: n => {
        personForms(n);
        if (personRec.has(n)) return true;
        // 지도 인물 카드가 없는 후대 군주도 사전의 인물명과 내장 세력 명단이 함께 확인해 준다.
        return personKeys.has(n) && (D.factionOf(n).def?.names.includes(n) || /인물/.test(lex.byKey.get(n)?.category || ''));
      },
      order: x => x.sourceOrder ?? (Number(String(x.at || '').match(/#(\d+)/)?.[1] || 0) * 10000000),
    });
  }
  /* 모델의 답을 지도에 쓰기 전의 확인. 뜻은 다시 따지지 않는다.
     누가 누구를 따르는지(귀순인지 거절·바람·옛 소속인지), 누가 어디에 있는지는 모델이 글을 읽고 판단해 적는다.
     rc.8까지는 인용 구절을 확장이 다시 뜯어보고(귀순·임명을 가리키는 표현 목록, 부정·의사·회고를 가리키는 낱말 목록, 이름이 나온 자리)
     목록에 없는 표현으로 적힌 일을 물렸다. 같은 판단을 두 번 하는 것이고, 목록에 없는 말로 적힌 실제 변화를 뒤집는 일이어서 걷어 냈다.
     남긴 것: 한 답에 같은 사람이 서로 다른 주군·위치로 두 번 적혀 하나로 이을 수 없는 경우. 배열 순서나 본문에서의 자리로 하나를 고르지 않고 둘 다 보류한다. */
  const JUDGE_V = 7;
  let personRec = null;
  /** 한 사람을 가리키는 표기들(한글·한자·간체·자·별칭). 두 글자 이상만 */
  const personForms = n => {
    if (!personRec) { personRec = new Map(); (atlas.people || []).forEach(p => personRec.set(p.name, p)); }
    const out = new Set([n]);
    (lex.formsByKey.get(n) || []).forEach(f => out.add(f));
    (lex.hanOf.get(n) || []).forEach(h => out.add(h));
    const p = personRec.get(n);
    if (p) [p.hanja, ...(p.aliases || [])].forEach(h => { if (h) { out.add(h); if (HAS_HAN.test(h)) out.add(D.simp(h)); } });
    return [...out].filter(f => f && f.length >= 2);
  };
  function judgeLog(data) {
    const byName = new Map();
    for (const p of data.people) (byName.get(p.name) || byName.set(p.name, []).get(p.name)).push(p);
    for (const rows of byName.values()) {
      if (rows.length < 2) continue;
      const sure = rows.filter(p => p.ok);
      if (new Set(sure.filter(p => p.lord != null).map(p => p.lord)).size > 1) {
        for (const p of sure) if (p.lord != null) { p.lordGuess = p.lord; p.lord = null; p.lordWhy = '같은 답에 이 사람의 소속이 두 가지로 적혀 있어 가리지 못함'; }
      }
      // 위치는 적힌 글자가 아니라 가리키는 곳으로 견준다(‘하비’와 ‘下邳’는 같은 곳이다)
      const spot = w => { const loc = atlas.geo.locate(w) || (HAS_HAN.test(w) ? atlas.geo.locateHan(w) : null); return loc ? [loc.lv, loc.areas.join('+'), loc.region || '', loc.city || ''].join('|') : w; };
      if (new Set(sure.filter(p => p.where).map(p => spot(p.where))).size > 1) {
        for (const p of sure) if (p.where) { p.whereGuess = p.where; p.where = ''; p.guessWhy = '같은 답에 이 사람의 위치가 두 가지로 적혀 있어 가리지 못함'; }
      }
    }
    // 인물 카드는 같은 이름의 첫 줄을 쓴다. 소속이 확인된 줄을 앞에 두고, 그 밖의 순서는 답 그대로 둔다
    const first = p => p.ok && p.lord != null;
    data.people = [...data.people.filter(first), ...data.people.filter(p => !first(p))];
    data.jv = JUDGE_V;
    return data;
  }
  const iga = s => { const c = String(s).charCodeAt(String(s).length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? '이' : '가'; };

  /** 작중 형세: 작중 시점의 정사 형세를 바탕으로, 맥락에서 확실히 확인된 작중 상황(소속·실세·관리·협력·생사)을 덮어쓴다.
   *  언급이 없는 지역·인물은 정사 그대로다. entry가 없으면(아직 읽지 않음) 정사 형세만 보여 준다. */
  function logView(entry, T, at = null) {
    const geo = atlas.geo;
    const base = T && T.year ? atlas.fold('history', T) : null;
    const d0 = entry ? entry.data : { people: [], places: [], moved: [], unclear: [], here: '', time: '' };
    // 소속·주둔·관리·협력·지원은 이 채팅의 사실 이력에서 지금 시점에 유효한 것을 쓴다(이번 답에 빠진 사실도 근거가 유효하면 남는다).
    // 이 시점의 읽기 결과에서는 확정하지 못한 줄(확인 필요 목록)만 가져온다
    // (이력을 적을 때에는 화면에 보이는 시점이 아니라 그 읽기의 기준 시점으로 본다)
    const point = at || controlPoint(), fx = factState(point);
    const d = { ...d0, people: [...fx.people, ...d0.people.filter(p => !p.ok || p.lordGuess || p.whereGuess)], places: [...fx.places, ...d0.places.filter(r => !r.ok)], garrisons: fx.garrisons };
    const baseLord = base ? atlas.lordIndex(base) : new Map();
    const P = new Map();
    d.people.forEach(p => { if (p.ok && !P.has(p.name)) P.set(p.name, p); });
    const isDeadLog = n => { const p = P.get(n); return !!p && /사망|전사|처형|자결|죽/.test(p.state); };
    const lordNow = n => { const p = P.get(n); if (p && p.lord != null) return p.lord === n ? '' : p.lord; return baseLord.get(n) || ''; };
    const top = n => { n = cleanNm(n); const seen = new Set(); let l; while ((l = lordNow(n)) && !seen.has(n)) { seen.add(n); n = l; } return n; };
    const baseTop = n => { n = cleanNm(n); const seen = new Set(); let l; while ((l = baseLord.get(n)) && !seen.has(n)) { seen.add(n); n = l; } return n; };
    // 소속이 정사와 다른가: 정사 쪽 소속을 아는 사람만 ‘달라졌다’고 한다
    const lordChanged = n => { const p = P.get(n), b = baseLord.get(n) || ''; return !!p && p.lord != null && !!b && p.lord !== b; };
    // 색: 정사 화면의 색을 그대로 쓰고, 작중에 새로 선 우두머리에게는 남는 색을 준다
    const factions = {};
    if (base) Object.entries(base.factions).forEach(([k, v]) => { factions[k] = { ...v }; });
    const usedHue = new Set(Object.values(factions).map(f => f.hue));
    const FREE = ['olive', 'brown', 'gray2', 'aqua', 'pink', 'purple', 'yellow', 'orange', 'gray'];
    const facKey = n => {
      n = cleanNm(n);
      if (!n) return '';
      const p = P.get(n), t = top(n);
      // 작중에서 스스로 선 사람(주군 없음으로 확인)은 옛 주군의 색으로 칠하지 않는다
      const own = t === n && p && p.lord === '' && !!baseLord.get(n);
      const fac = own ? { key: n, def: null } : D.factionOf(t);
      if (!factions[fac.key]) {
        let hue = fac.def ? fac.def.hue : null;
        if (!hue || usedHue.has(hue)) hue = FREE.find(x => !usedHue.has(x)) || 'gray';
        usedHue.add(hue);
        factions[fac.key] = { name: fac.def && fac.def.label && T && T.year ? fac.def.label(T.year, t) : t, hue };
      }
      return fac.key;
    };
    const srcTag = x => x.at || '';
    const changes = [], added = [], same = [];
    const ov = { factions, areas: {}, courts: base ? base.ov.courts.slice() : [], here: d.here || (T && T.here) || null };
    const fills = {}, hatch = base ? { ...base.detail.hatch } : {}, cities = {};
    if (base) {
      Object.entries(base.detail.fills).forEach(([r, v]) => { fills[r] = { ...v }; });
      Object.entries(base.detail.cities).forEach(([c, list]) => { cities[c] = list.map(x => ({ ...x })); });
      Object.entries(base.ov.areas).forEach(([a, list]) => { ov.areas[a] = list.map(x => ({ ...x })); });
    }
    const whereLoc = w => (w ? geo.locate(w) || (HAS_HAN.test(w) ? geo.locateHan(w) : null) : null);
    // 사람: 소속이 바뀌었거나, 자리를 옮겼거나, 생사가 정사와 다른 경우
    for (const p of P.values()) {
      const b = baseLord.get(p.name) || '';
      const deadBase = base ? base.isDead(p.name) : false;
      const ev = { who: p.name, quote: p.quote, at: srcTag(p), why: p.why, fid: p.fl || '' };
      if (isDeadLog(p.name)) { if (!deadBase) changes.push({ ...ev, ...(p.se || {}), fid: p.fs || '', kind: '생사', text: `${p.name}: 작중에서는 죽었다 (정사에서는 이때 살아 있음)` }); continue; }
      if (deadBase && !/행방불명|불명/.test(p.state)) changes.push({ ...ev, ...(p.se || {}), fid: p.fs || '', kind: '생사', text: `${p.name}: 작중에서는 살아 있다 (정사에서는 이때 이미 죽음)` });
      if (p.lord != null) {
        const relTxt = p.rel && !/휘하/.test(p.rel) ? `(${short(p.rel, 14)})` : '';
        if (b && p.lord !== b) changes.push({ ...ev, kind: '소속', text: p.lord ? `${p.name}: 정사 ${b} 휘하 → 작중 ${p.lord} 휘하${relTxt}` : `${p.name}: 정사 ${b} 휘하 → 작중에서는 따르는 주군 없음${relTxt}` });
        else if (b && p.lord === b) same.push(`${p.name} → ${p.lord}`);
        else if (p.lord) added.push({ ...ev, kind: '소속', text: `${p.name}: ${p.lord} 휘하${relTxt}` });
      }
    }
    // 주둔은 지휘관 개인의 생사나 위치와 별도로, 세력과 거점별로 바꾼다.
    const deployments = d.garrisons || [];
    const sameSite = (a, b) => !!a && !!b && !!a.city && a.city === b.city;
    const historicalForce = n => D.factionOf(baseTop(n)).key;
    const withdrawn = (site, n) => deployments.some(g => g.action === 'withdraw' &&
      sameSite(g.loc, site) && D.factionOf(g.force).key === historicalForce(n));
    // 세력의 지배권은 정사와 직접 지정한 값만 쓴다. 종전 캐시의 점령 후보도 적용하지 않는다.
    const rowsByArea = new Map();
    for (const row of d.places) {
      if (!row.ok || !(row.officer || row.coop.length || row.support.length)) continue;
      for (const area of row.loc.areas) {
        if (!rowsByArea.has(area)) rowsByArea.set(area, []);
        rowsByArea.get(area).push(row);
      }
    }
    for (const g of deployments) {
      const site = g.loc.city, area = g.loc.areas[0], f = D.factionOf(g.force).key;
      if (!site) continue;
      // Register the colour without reassigning the deployed force to a general's personal lord.
      if (!factions[f]) {
        const def = D.factionOf(g.force).def;
        factions[f] = { name: g.force, hue: def?.hue || FREE.find(h => !usedHue.has(h)) || 'gray' };
        usedHue.add(factions[f].hue);
      }
      let marks = cities[site] || [];
      let areaMarks = ov.areas[area] || [];
      if (g.action === 'withdraw') {
        marks = marks.filter(x => x.kind !== 'station' || x.f !== f);
        const another = base?.areas[area]?.sts.some(s => historicalForce(s.name) === f && !withdrawn(s.loc, s.name))
          || deployments.some(s => s.action === 'station' && s.force === g.force && s.loc.areas[0] === area);
        if (!another) areaMarks = areaMarks.filter(x => !(x.st && x.f === f));
      } else {
        if (!marks.some(x => x.kind === 'station' && x.f === f)) marks.push({ f, kind: 'station' });
        if (!areaMarks.some(x => x.f === f)) areaMarks.push({ f, name: g.force, st: true });
      }
      cities[site] = marks;
      ov.areas[area] = areaMarks;
      const inBase = base?.areas[area]?.sts.some(s => sameSite(s.loc, g.loc) && historicalForce(s.name) === f);
      if ((g.action === 'withdraw') === !!inBase) {
        changes.push({ kind: '주둔', where: site, quote: g.quote, at: srcTag(g), fid: g.fid || '', why: g.man || '',
          text: site + ' · ' + g.force + '군 ' + (g.action === 'withdraw' ? '철수' : '주둔') });
      }
    }
    Object.keys(cities).forEach(c => { if (!cities[c].length) delete cities[c]; });

    /* 지배권: 정사 바탕 위에 이 채팅의 이력을 지금 시점까지 덮는다.
       주 단위의 줄은 주 전체를, 군 단위는 그 군만, 성 단위는 그 성의 표식만 바꾼다(하비성의 변화는 하비성에만). */
    const land = landState(point);
    // 정사 바탕(실세)만 쓴다: 성은 그 성의 기록 → 그 군의 색, 군은 그 군의 색, 주는 주 이름표의 첫 실세.
    // 관직만 있는 쪽(nominal, 예: 196~197년 예주목 유비)과 머물기만 한 군대(st)는 바탕으로 치지 않고,
    // 군에 색이 없으면 주의 다른 거점 주인을 끌어오지 않는다(허의 조조를 소패에 옮기지 않는다)
    const baseKey = tid => {
      const info = LAND.get(tid);
      if (!info || !base) return '';
      if (info.lv === 'city') { const hold = (base.detail.cities[info.city] || []).find(m => m.kind === 'hold'); if (hold) return hold.f; }
      if (info.lv !== 'area') { const fill = base.detail.fills[info.region]; return fill ? fill.f : ''; }
      return (base.ov.areas[info.area] || []).find(x => !x.st && !x.nominal)?.f || '';
    };
    /** 저장된 줄의 세력을 이 그림의 색에 올린다. 이름과 색을 알 수 없는 옛 줄은 쓰지 않는다 */
    const landKey = row => {
      if (!row) return '';
      if (!factions[row.key]) {
        if (typeof row.raw.name !== 'string' || typeof row.raw.hue !== 'string') return '';
        const hue = usedHue.has(row.raw.hue) ? FREE.find(x => !usedHue.has(x)) || row.raw.hue : row.raw.hue;
        usedHue.add(hue);
        factions[row.key] = { name: row.raw.name, hue };
      }
      return row.key;
    };
    const ownCache = new Map();
    /** 지금 시점에 그 거점을 쥔 세력과, 그렇게 정한 이력의 줄(없으면 정사 바탕) */
    const ownerOf = tid => {
      if (!ownCache.has(tid)) {
        const res = land.resolve(tid), key = landKey(res.row);
        ownCache.set(tid, key ? { key, row: res.row } : { key: baseKey(tid), row: null });
      }
      return ownCache.get(tid);
    };
    const landWon = new Map(); // 주 → 그 주에서 자기 범위의 줄로 정해진 거점들
    for (const a of new Set([...land.ids].map(id => LAND.get(id).area))) {
      const won = [];
      const own = ownerOf(a);
      let list = (ov.areas[a] || []).slice();
      if (own.row) {
        won.push({ info: LAND.get(a), ...own });
        list = [{ f: own.key, name: factions[own.key].name }, ...list.filter(x => x.st && x.f !== own.key)];
        for (const region of geo.regionsOf(a)) {
          fills[region] = { f: own.key, lv: 'solid' };
          delete hatch[region];
        }
      }
      for (const region of geo.regionsOf(a)) {
        const info = LAND.get('region:' + region), o = info && ownerOf(info.tid);
        if (!o?.row || o.row.tid !== info.tid) continue;
        won.push({ info, ...o });
        fills[region] = { f: o.key, lv: 'solid' };
        delete hatch[region];
      }
      for (const city of geo.citiesOf(a)) {
        const info = LAND.get('city:' + city.name), o = info && ownerOf(info.tid);
        if (!o?.row) continue;
        const marks = cities[city.name] || [], mine = o.row.tid === info.tid;
        if (mine) won.push({ info, ...o });
        if (mine || marks.some(mark => mark.kind === 'hold')) cities[city.name] = [{ f: o.key, kind: 'hold' }, ...marks.filter(mark => mark.kind !== 'hold')];
      }
      // 큰 지도: 주의 색은 주 단위의 줄만 바꾼다. 성·군만 바뀐 세력은 이름으로만 곁들인다
      for (const w of won) if (w.info.lv !== 'area' && !list.some(x => x.f === w.key)) list.push({ f: w.key, name: factions[w.key].name, st: true });
      if (list.length) ov.areas[a] = list;
      if (won.length) landWon.set(a, won);
    }
    const facName = key => (key && factions[key] ? factions[key].name : '');
    const lands = [], asks = [];
    for (const [a, won] of landWon) for (const w of won) {
      const b = baseKey(w.info.tid), row = w.row;
      lands.push({ tid: w.info.tid, area: a, info: w.info, row, key: w.key, changed: w.key !== b,
        text: `${landLabel(w.info)}: ${w.key !== b ? `${b ? `정사 ${facName(b)} → ` : ''}작중 ${facName(w.key)}` : `${facName(w.key)} (정사와 같음)`}`,
        // 출처는 읽을 때의 이름표(‘가장 최근 답변’) 대신 메시지 번호로 적는다: 같은 대목이 읽은 때에 따라 다른 이름으로 보이지 않게
        quote: row.src === 'model' ? row.raw.quote : '', at: row.src === 'model' ? (row.memo ? '줄거리 기억' : '메시지 #' + row.i) : `메시지 #${row.i}에서 직접 지정` });
    }
    for (const tid of land.ids) {
      const cur = ownerOf(tid);
      for (const row of land.asks(tid)) {
        if (row.key === cur.key || !landKey(row)) continue;
        // 확장은 이 기록이 실제 일인지, 언제 일인지 단정하지 않는다: 모델이 지금의 상태로 확정하지 않았다는 것과 그래서 그대로 두었다는 것만 말한다
        const label = landLabel(LAND.get(tid)), held = facName(cur.key) || '정사 기준';
        const keep = `${label}${eun(label.replace(/\(.*\)$/, ''))} ${held}${euro(held)} 유지했습니다.`;
        const why = row.st === 'now' ? `직접 고친 시점${cur.row ? `(#${cur.row.i})` : ''} 뒤의 일로 확인된 것이 아니어서 ${keep}`
          : row.raw.clash ? `한 답에 다른 세력도 지금의 주인으로 적혀 있어 가리지 못했습니다. ${keep}`
          : row.raw.redo ? `재분석에서 확정하지 않았습니다. ${keep}`
          : `모델이 지금의 상태로 확정하지 않았습니다(소문·계획이거나, 언제 일인지 글로 가릴 수 없음). ${keep}`;
        asks.push({ tid, area: LAND.get(tid).area, info: LAND.get(tid), row, key: row.key,
          text: `${label}: ${facName(row.key)}의 지배 기록이 있습니다`, why,
          quote: row.raw.quote, at: row.memo ? '줄거리 기억' : '메시지 #' + row.i });
      }
    }
    // 고를 수 있는 세력: 지도에 있는 세력, 읽은 글에 나온 우두머리, 이 채팅에서 써 본 세력
    const palette = new Map();
    const offer = key => { if (key && factions[key] && !palette.has(key)) palette.set(key, { key, name: factions[key].name, hue: factions[key].hue }); };
    // (고쳐서 지도에서 사라진 세력도 다시 고를 수 있게, 고치기 전의 정사 지도에 있던 세력을 먼저 싣는다)
    for (const m of base ? [base.ov.areas, base.detail.fills, base.detail.cities, ov.areas, fills, cities] : [ov.areas, fills, cities]) {
      Object.values(m).flat().forEach(x => offer(x.f));
    }
    for (const p of P.values()) if (p.lord) offer(facKey(p.lord));
    for (const tid of land.ids) for (const row of land.rowsOf(tid)) if (row.key && (row.i >= 0 || row.src === 'manual')) offer(landKey(row));
    /** 이름(우두머리·세력)을 이 그림의 세력으로 바꾼다. 처음 보는 이름이면 남는 색을 준다 */
    const choiceFor = raw => {
      const name = koName(raw);
      if (!name || NONE_RE.test(name) || UNKNOWN_RE.test(name)) return null;
      const key = factions[name] ? name : facKey(name);
      return key && factions[key] ? { key, name: factions[key].name, hue: factions[key].hue } : null;
    };
    const control = { point, land, choices: [...palette.values()], ownerOf, baseKey, choiceFor, facName, lands, asks, won: landWon };

    const person = (n, extra = {}) => { n = cleanNm(n); return { name: n, f: facKey(n), lord: lordNow(n), chg: lordChanged(n), ...extra }; };
    function card(a) {
      const bc = base ? atlas.areaCard(base, a) : null;
      const out = bc ? JSON.parse(JSON.stringify(bc)) : { id: a, blocks: [], lost: [], notes: [], sources: [], basis: '' };
      out.logs = [];
      if (!out.blocks.length) out.blocks.push({ place: '', officers: [], deFacto: [], stationed: [], support: [], coop: [] });
      // 1) 정사 칸의 사람들: 작중에서 죽었거나 다른 곳으로 옮겼으면 빼고, 소속이 달라졌으면 색과 꼬리표를 고친다
      for (const b of out.blocks) {
        for (const key of ['officers', 'stationed']) {
          b[key] = b[key].filter(o => {
            const n = cleanNm(o.name);
            if (key === 'stationed') return !withdrawn(whereLoc(o.where) || whereLoc(b.place), n);
            if (isDeadLog(n)) { const p = P.get(n); out.logs.push({ text: n + ': 작중에서 죽어 이 지역 명단에서 뺐어요', quote: p.quote, at: srcTag(p) }); return false; }
            return true;
          }).map(o => { const n = cleanNm(o.name); if (!P.has(n) && !baseLord.has(n)) return o; if (key === 'stationed') return o; const pr = person(n); return { ...o, f: P.has(n) ? pr.f || o.f : o.f, lord: pr.lord, chg: pr.chg }; });
        }
      }
      // 2) 이 지역에서 확인된 실세·관리·협력·지지
      for (const r of rowsByArea.get(a) || []) {
        const scope = r.loc;
        const siteName = scope.city || (scope.lv === 'area' ? a : r.place);
        let b = out.blocks.find(block => {
          if (block.place === siteName) return true;
          const loc = whereLoc(block.place);
          return loc?.lv === scope.lv && (scope.lv === 'city' ? loc.city === scope.city :
            scope.lv === 'region' ? loc.region === scope.region : loc.areas.includes(a));
        });
        if (!b && scope.lv === 'area') b = out.blocks.find(block => !block.place);
        if (!b) {
          b = { place: siteName, officers: [], deFacto: [], stationed: [], support: [], coop: [] };
          out.blocks.push(b);
        }

        const coopFor = n => r.coop.filter(c => !c.withWhom || c.withWhom === n).map(c => ({ name: c.who, role: c.what }));
        const tag = { log: true, quote: r.quote, at: srcTag(r) };
        if (r.officer) {
          const keep = b.officers.find(o => cleanNm(o.name) === r.officer);
          if (keep) { keep.okLog = true; if (r.title && !keep.title) keep.title = r.title; }
          else {
            // ‘사군(使君)’은 자사·주목을 부르는 말이라 같은 자리로 본다
            const gov = t => /사군|使君|자사|주목|[주州]\s*목|牧|刺史/.test(t) || /목$/.test(t.split(/[ (·]/)[0]);
            const samePost = o => !!r.title && !!o.title && (o.title.includes(r.title) || r.title.includes(o.title.split(' · ')[0]) || (gov(r.title) && gov(o.title)));
            b.officers = [{ ...person(r.officer), title: r.title || '', coop: coopFor(r.officer), ...tag, chg: b.officers.some(samePost) }, ...b.officers.filter(o => !samePost(o))];
          }
        }
        r.coop.filter(c => c.withWhom && c.withWhom !== r.officer).forEach(c => { if (!b.coop.some(x => x.a === c.who && x.b === c.withWhom)) b.coop.push({ a: c.who, b: c.withWhom, role: c.what, log: true }); });
        r.support.forEach(s => { if (!b.support.some(x => x.who === s.who && x.whom === s.whom)) b.support.push({ who: s.who, whom: s.whom, note: s.what, log: true }); });
        out.logs.push({ text: `${r.place}: ${[r.officer ? `관리 ${r.officer}${r.title ? `(${r.title})` : ''}` : '', r.coop.length ? `협력 ${r.coop.map(c => c.who).join('·')}` : '', r.support.length ? `지지 ${r.support.map(s => `${s.who}→${s.whom}`).join('·')}` : ''].filter(Boolean).join(' · ') || '확인됨'}`, quote: r.quote, at: srcTag(r), fid: r.fid || '', why: r.man || '' });
      }
      for (const g of deployments.filter(x => x.loc.areas[0] === a && x.action === 'station')) {
        const site = g.loc.city;
        const existing = out.blocks.some(b => b.stationed.some(o =>
          sameSite(whereLoc(o.where) || whereLoc(b.place), g.loc) && historicalForce(o.name) === D.factionOf(g.force).key));
        if (existing) continue;
        let b = out.blocks.find(x => sameSite(whereLoc(x.place), g.loc) || x.place === site);
        if (!b) {
          b = { place: site, officers: [], deFacto: [], stationed: [], support: [], coop: [] };
          out.blocks.push(b);
        }
        b.stationed.push({ name: g.force, f: D.factionOf(g.force).key, where: site, log: true, quote: g.quote, at: srcTag(g) });
      }
      // 3) 이 채팅의 지배권 이력: 주 단위는 실세 줄을 통째로, 군·성 단위는 그 거점의 줄만 갈아 끼운다
      const won = landWon.get(a) || [];
      // 기존 실세에 달린 협력자는 관계로 보존한다.
      const keepAllies = (block, holder) => {
        for (const ally of holder.coop || []) {
          if (!block.coop.some(x => x.a === ally.name && x.b === holder.name)) block.coop.push({ a: ally.name, b: holder.name, role: ally.role || '' });
        }
      };
      const inside = (loc, info) => !!loc && loc.lv !== 'area' && (info.lv === 'city' ? loc.city === info.city : loc.region === info.region);
      const landRow = w => ({ name: factions[w.key].name, f: w.key, where: w.info.name, land: w.row });
      for (const w of won.slice().sort((x, y) => x.info.rank - y.info.rank)) {
        if (w.info.lv === 'area') {
          for (const block of out.blocks) { block.deFacto.forEach(holder => keepAllies(block, holder)); block.deFacto = []; }
          out.blocks.unshift({ place: a, officers: [], deFacto: [landRow(w)], stationed: [], support: [], coop: [] });
          continue;
        }
        for (const block of out.blocks) {
          const placeLoc = whereLoc(block.place);
          block.deFacto = block.deFacto.flatMap(holder => {
            if (holder.land) return [holder]; // 더 넓은 범위의 줄은 그 범위의 나머지 거점에 여전히 유효하다
            const parts = String(holder.where || '').split('·').filter(Boolean);
            const rest = parts.filter(part => !inside(whereLoc(part), w.info));
            if (parts.length ? rest.length === parts.length : !inside(placeLoc, w.info)) return [holder];
            if (rest.length) return [{ ...holder, where: rest.join('·') }];
            keepAllies(block, holder);
            return [];
          });
        }
        let b = out.blocks.find(block => block.place === w.info.name || inside(whereLoc(block.place), w.info) && whereLoc(block.place).lv === w.info.lv);
        if (!b) {
          b = { place: w.info.name, officers: [], deFacto: [], stationed: [], support: [], coop: [] };
          out.blocks.push(b);
        }
        b.deFacto.unshift(landRow(w));
      }
      for (const w of won) {
        if (w.row.src === 'model') out.logs.push({ text: `${landLabel(w.info)}: 지배 세력 ${factions[w.key].name}`, quote: w.row.raw.quote, at: w.row.raw.at || '' });
      }
      const seenStations = new Set();
      for (const block of out.blocks) {
        block.stationed = block.stationed.flatMap(o => {
          const leader = o.log ? o.name : baseTop(o.name);
          const faction = D.factionOf(leader);
          const loc = whereLoc(o.where) || whereLoc(block.place);
          const key = JSON.stringify([loc?.city || o.where || block.place, faction.key]);
          if (seenStations.has(key)) return [];
          seenStations.add(key);
          const label = faction.def?.label && T?.year ? faction.def.label(T.year, leader) : leader;
          return [{ ...o, name: leader, f: faction.key, forceLabel: label + '군' }];
        });
      }
      out.blocks = out.blocks.filter((b, i) => i === 0 || b.officers.length || b.deFacto.length || b.stationed.length || b.support.length || b.coop.length);
      return out;
    }
    function personView(name) {
      name = cleanNm(name);
      const bi = base ? atlas.personInfo(base, name) : null;
      const out = bi ? JSON.parse(JSON.stringify(bi)) : { name, when: '', subs: [], backers: [], coop: [], sources: [], old: false, dead: false, deadYear: null };
      const p = P.get(name) || null;
      out.log = !!p;
      out.lord = lordNow(name);
      out.baseLord = baseLord.get(name) || '';
      out.lordChanged = lordChanged(name);
      out.rel = p ? p.rel : '';
      out.where = p ? p.where : '';
      out.why = p ? p.why : '';
      out.quote = p ? p.quote : '';
      out.at = p ? srcTag(p) : '';
      if (isDeadLog(name)) { if (!out.dead) out.deadLog = true; out.dead = true; }
      else if (out.dead && p && !/행방불명|불명/.test(p.state)) { out.dead = false; out.aliveLog = true; }
      // 휘하: 정사 명단에서 작중에 떠난 사람을 빼고, 작중에 들어온 사람을 더한다
      out.left = [];
      out.subs = out.subs.filter(x => {
        const n = cleanNm(x.name), pp = P.get(n);
        if (isDeadLog(n)) { out.left.push({ name: n, why: '작중에서 죽음', quote: pp.quote, at: srcTag(pp) }); return false; }
        if (pp && pp.lord != null && pp.lord !== name) { out.left.push({ name: n, why: pp.lord ? `작중에서 ${pp.lord} 휘하` : '작중에서 떠남', quote: pp.quote, at: srcTag(pp) }); return false; }
        return true;
      });
      const have = new Set(out.subs.map(x => cleanNm(x.name)));
      for (const q of P.values()) if (q.lord === name && !have.has(q.name) && !isDeadLog(q.name)) { have.add(q.name); out.subs.push({ name: q.name, role: q.rel || '', note: q.why || '', log: true, chg: lordChanged(q.name), quote: q.quote, at: srcTag(q) }); }
      return out;
    }
    const why = x => (x.quote && !x.at ? '근거 구절을 보낸 글에서 찾지 못함' : '불확실하다고 표시됨');
    const unsure = [
      // (같은 내용이 지금 적용 중이면 적지 않는다: 앞선 읽기가 확인했거나 독자가 되살린 기록이다)
      ...d.people.filter(p => !p.ok && (p.lord != null || /사망|전사|처형|자결|죽/.test(p.state)) && !(p.lord != null && fx.people.some(q => q.name === p.name && q.lord === p.lord))).map(p => `${p.name}: ${p.lord ? p.lord + ' 휘하' : p.lord === '' ? '따르는 주군 없음' : p.where ? p.where + '에 있음' : p.state} — ${why(p)}`),
      ...d.places.filter(r => !r.ok && r.officer && !fx.places.some(q => q.place === r.place && q.officer === r.officer)).map(r => `${r.place}: 관리 ${r.officer} — ${why(r)}`),
      // (정사에서도 그 주군을 따르던 사람이면 휘하 명단은 이미 그렇게 나오므로 적지 않는다)
      ...d.people.filter(p => p.lordGuess && (baseLord.get(p.name) || '') !== p.lordGuess).map(p => `${p.name}: ${p.lordGuess} 휘하 — ${p.lordWhy}`),
      ...d.people.filter(p => p.whereGuess).map(p => `${p.name}: ${p.whereGuess}에 있음 — ${p.guessWhy}`),
      ...(d.landSkipped || []),
    ];
    // 이전 프롬프트의 자유 서술에는 실세 추정도 포함돼 있다. 새 형식의 불확실한 점만 표시한다.
    const unclear = d.manualTerritory ? d.unclear || [] : [];
    return {
      log: true, control, pending: !entry, base, track: 'history', T,
      label: base ? base.label : (d.time || '시점 미상'),
      factions, ov, detail: { factions, fills, hatch, cities, courtCities: base ? base.detail.courtCities.slice() : [] },
      card, person: personView, topOf: top, baseTop,
      maybe: base ? base.maybe : [], anchor: base ? base.anchor : null, lastPast: base ? base.lastPast : null, next: base ? base.next : null,
      // 자유 서술에는 폐기한 점령·지배 후보가 섞일 수 있어, 채택한 구조화 항목만 개관에 표시한다.
      changes, added, same, unsure, unclear, timeText: d.time, fixes: factFixes(point), drops: factDrops(point), canFix: !!(point && point.anchor), fixAt: point ? point.mesId : -1,
      moved: [...lands.filter(x => x.row.src === 'model' && x.changed && !x.row.memo && !!point && x.row.i === point.mesId), ...[...changes, ...added].filter(x => /최근 답변/.test(x.at))].map(x => x.text),
    };
  }

  /** 분석 모델에게 줄 ‘같은 시점의 정사 형세’ 요약 (비교용 기본값) */
  function baseDigest(T) {
    if (!T || !T.year) return '';
    let base;
    try { base = atlas.fold('history', T); } catch { return ''; }
    const lines = [];
    for (const a of map.overview.areas) {
      const A = base.areas[a.id];
      if (!A) continue;
      const hs = A.holders.map(h => h.name + (h.nominal ? '(관직만)' : '')).slice(0, 3);
      const st = A.sts.map(s => `${s.name}${s.where ? `(${short(s.where, 12)})` : ''}`).slice(0, 3);
      if (hs.length || st.length) lines.push(`${a.id}: ${hs.length ? '실세 ' + hs.join(', ') : '실세 기록 없음'}${st.length ? ' / 주둔 ' + st.join(', ') : ''}`);
    }
    const byLord = new Map();
    atlas.lordIndex(base).forEach((lord, who) => (byLord.get(lord) || byLord.set(lord, []).get(lord)).push(who));
    const subs = [...byLord].map(([l, ws]) => `${l} ← ${ws.slice(0, 12).join(', ')}`);
    return `${atlas.timeLabel(T)} 기준\n` + lines.join('\n') + (subs.length ? '\n소속(주군 ← 휘하): ' + subs.join(' / ') : '');
  }
  /* 읽는 중인 요청은 채팅마다 하나만 둔다. 다른 채팅에 다녀와도 남아 있어서, 답을 기다리는 같은 분석을 또 부르지 않는다.
     rq는 요청을 시작한 순서다. 늦게 돌아온 옛 요청의 답이 더 나중 요청의 답을 덮지 못하게 저장 전에 견준다 */
  const logFlights = new Map();
  /* 다른 탭에서 같은 채팅을 읽는 중인지는 localStorage로만 알 수 있다(탭끼리는 기억을 나누지 않는다).
     채팅 이름은 적지 않고 서명만 적는다. 탭이 닫혀 남은 표시는 10분 뒤 무시한다 */
  // 읽는 중 표시는 요청을 승인한 뒤에만 세우고, 읽는 동안 TAB_BEAT마다 다시 찍는다. TAB_STALE 동안 소식이 없으면(탭이 닫힘) 무시한다
  const TAB_ID = Math.random().toString(36).slice(2), TAB_KEY = 'tm_samguk_reading', TAB_TTL = 10 * 60 * 1000, TAB_STALE = 150 * 1000, TAB_BEAT = 20 * 1000;
  const tabKey = chatId => D.hash53('chat:' + chatId);
  const tabRead = raw => { try { const o = JSON.parse(raw || '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
  /** 이 탭이 그 채팅을 읽기 시작했다(state 'on') / 결과를 저장하고 끝냈다('done') / 저장 없이 끝냈다('off') */
  function tabMark(chatId, state) {
    if (!chatId) return;
    try {
      const all = tabRead(localStorage.getItem(TAB_KEY)), now = Date.now(), k = tabKey(chatId);
      for (const key of Object.keys(all)) if (!all[key] || now - all[key].t > TAB_TTL) delete all[key];
      if (state === 'off') { if (all[k] && all[k].tab === TAB_ID) delete all[k]; }
      else all[k] = { tab: TAB_ID, t: now, ...(state === 'done' && { done: true }) };
      localStorage.setItem(TAB_KEY, JSON.stringify(all));
    } catch {}
  }
  /** 다른 탭이 그 채팅에 남긴 표시: 읽는 중이면 { busy: true }, 방금 읽기를 마쳤으면 { done: true } */
  function tabOther(chatId, raw) {
    if (!chatId) return null;
    try {
      const f = tabRead(raw === undefined ? localStorage.getItem(TAB_KEY) : raw)[tabKey(chatId)];
      const age = f ? Date.now() - f.t : 0;
      return f && f.tab !== TAB_ID && age <= (f.done ? TAB_TTL : TAB_STALE) ? { busy: !f.done, done: !!f.done, left: f.done ? 0 : TAB_STALE - age } : null;
    } catch { return null; }
  }
  window.addEventListener('storage', e => {
    if (e.key !== TAB_KEY) return;
    // 다른 탭이 이 채팅을 읽고 저장했다: 이 탭의 채팅 기록에는 그 결과가 없으니 알려 준다
    const id = chatIdNow(), was = tabOther(id, e.oldValue), now = tabOther(id, e.newValue);
    if (now && now.done && !(was && was.done)) S.tabNote = id;
    // 읽는 중 표시를 다시 찍은 것뿐이면(상태가 그대로면) 화면을 다시 그리지 않는다
    if (S.open && (!!was?.busy !== !!now?.busy || !!was?.done !== !!now?.done)) renderAtlas();
  });
  // 이 탭이 닫히면 읽는 중 표시를 거둔다
  window.addEventListener('pagehide', () => { for (const [id, f] of logFlights) if (f.locked) tabMark(id, 'off'); });
  /** 다른 탭의 읽는 중 표시가 낡아 풀리는 때에 맞춰 열린 화면을 다시 그린다(탭이 닫혀 끝내 소식이 오지 않는 경우) */
  let tabTimer = 0;
  function tabWatch(left) {
    clearTimeout(tabTimer);
    tabTimer = setTimeout(() => { if (S.open) renderAtlas(); }, Math.max(0, left) + 300);
  }
  /** 다른 채팅에 있는 동안 응답이 와서 기억만 해 둔 결과를, 그 채팅이 열려 있는 지금 채팅 기록에 적는다.
   *  그 사이 더 나중 요청의 결과가 저장돼 있으면 버린다. 저장하고 나서야 다른 탭에 ‘읽었다’고 알린다 */
  function logFlush(chatId, point, e) {
    const md = ctx().chatMetadata;
    if (!e || !e.pending || chatIdNow() !== chatId || !md || typeof md !== 'object') return e;
    const cur = md.tm_samguk?.log?.[point];
    if (cur && cur !== e && cur.rq > e.rq) { logMem.set(logKey(chatId, point), cur); return cur; }
    delete e.pending;
    if (logPut(chatId, point, e)) tabMark(chatId, 'done');
    return e;
  }
  function logFlushAll() {
    const chatId = chatIdNow(), head = chatId + '\u0001';
    for (const [k, e] of [...logMem]) if (e && e.pending && k.startsWith(head)) logFlush(chatId, k.slice(head.length), e);
  }
  let logClock = 0;
  const nextRq = () => (logClock = Math.max(Date.now(), logClock + 1));
  /** 그 채팅·시점에 지금 들어 있는 결과(기억해 둔 것, 없으면 그 채팅이 열려 있을 때 채팅 기록의 것) */
  function logHeld(chatId, point) {
    const k = logKey(chatId, point);
    if (logMem.has(k)) return logMem.get(k);
    if (chatIdNow() !== chatId) return null;
    try { return ctx().chatMetadata?.tm_samguk?.log?.[point] || null; } catch { return null; }
  }
  const LOG_SYS = '너는 롤플레이 기록을 읽고 작중 세력 형세를 확인하는 분석가다. 글에 근거가 있는 것만 쓰고 요청한 JSON만 출력한다.';
  /** 재분석 때 모델에게 검토를 맡길 앞선 자동 판단: 이번에 보내는 글에서 나온 확정 지배 줄과 유효한 사실 줄(많으면 나중 것부터 40개) */
  function reviewList(input) {
    const c = ctx(), md = c.chatMetadata, out = [];
    if (!md || !md.tm_samguk || !Array.isArray(input.segs)) return out;
    const st = landState({ metadata: md, mesId: input.upto });
    for (const tid of st.ids) for (const row of st.rowsOf(tid)) {
      if (row.src !== 'model' || row.st !== 'now' || row.gone || row.moved || row.i < 0 || row.i > input.upto) continue;
      if (!sentHas(input.segs, row.raw.quote, row.memo, row.raw.anchor)) continue;
      out.push({ kind: 'l', id: landKey(tid, row.raw), i: row.i, text: `${landLabel(row.info)} — ${row.raw.name || row.raw.ruler || row.key} 세력이 차지해 다스림`, quote: row.raw.quote });
    }
    for (const x of factLive(md, input.upto)) {
      const r = x.r;
      if (!r.man && !r.keep && sentHas(input.segs, r.quote, !!r.memo, r.anchor)) out.push({ kind: 'f', id: factKey(r), i: x.i, text: factText(r), quote: r.quote });
    }
    const list = out.sort((a, b) => a.i - b.i).slice(-40);
    list.forEach((x, n) => { x.n = n + 1; });
    return list;
  }
  /** mode 'update' 갱신: 확인된 것은 그대로 두고 새로 확인된 변화만 더한다 · 'redo' 재분석: 같은 범위를 다시 읽고, 앞선 자동 판단을 하나씩 검토한다(틀린 것으로 확인된 것만 내린다) */
  async function runLog(mode = 'update') {
    const redo = mode === 'redo';
    const chatId = chatIdNow();
    if (logFlights.has(chatId)) return;
    const elsewhere = () => { if (!tabOther(chatId)?.busy) return false; try { toastr.info('다른 탭에서 이 채팅을 읽는 중이에요.'); } catch {} return true; };
    if (elsewhere()) return;
    // locked: 다른 탭에 읽는 중이라고 알렸는가(요청을 승인한 뒤에만). stored: 결과가 이 채팅의 기록에 실제로 적혔는가
    const flight = { phase: '', rq: nextRq(), stored: false, locked: false };
    logFlights.set(chatId, flight);
    let beat = 0;
    const phase = p => { flight.phase = p; if (S.open && chatIdNow() === chatId) renderAtlas(); };
    S.logErr = null;
    let conn = null, point = pointKey();
    try {
      // 읽기 직전에, 보내지는 않고 요청문만 조립해 보게 해서 ‘지금’ RP 모델이 받는 맥락을 얻는다(모델 호출 아님)
      if (S.latest) { phase('prep'); await dryPrompt(); }
      if (chatIdNow() !== chatId) return;
      const make = () => {
      const input = logInput();
      const geo = atlas.geo;
      const T = S.T || emptyT();
      const areaList = map.overview.areas.map(a => `${a.id}(${a.hanja}${geo.citiesOf(a.id).slice(0, 5).map(c => ' ' + c.name).join('')})`).join(', ');
      const digest = baseDigest(T);
      // 지금 지도에 반영된 작중 지배(독자가 고친 값·앞선 읽기에서 확정한 상태)를 알려 준다. 모델은 이 상태에서 출발해 그 뒤의 변화만 가린다
      const shown = landShown(input.upto, redo ? input : null);
      // 재분석: 앞서 자동으로 적어 둔 것(지배·소속·주둔·관리·지원) 가운데 이번에 보내는 글에서 나온 것을 번호를 붙여 보여 주고 하나씩 판정을 받는다.
      // 모델이 새 답에 빠뜨린 것과 틀렸다고 본 것을 구분하기 위해서다
      const review = redo ? reviewList(input) : [];
      const reviewText = review.map(x => `${x.n}. ${x.text} · 근거로 적어 둔 구절 “${x.quote}”`).join('\n');
      const shownText = shown.map(s => `- ${landLabel(LAND.get(s.tid))}: ${s.name} — ` +
        (s.src === 'manual' ? `독자가 메시지 #${s.mesId} 시점에 직접 확정함` : s.memo ? `앞선 읽기에서 줄거리 기억으로 확인함(메시지 #${s.mesId} 시점)` : `앞선 읽기에서 메시지 #${s.mesId}의 원문으로 확인함`)).join('\n');
      const prompt = (input.point === 'now' ? '[읽을 글 — 지금 RP 모델이 이야기의 맥락으로 받는 내용]\n' : '[읽을 글 — 이야기의 이 시점까지의 대화]\n') + input.text +
        (digest ? '\n\n[같은 시점의 정사 형세 — 비교용 기본값. 위 글에 나오지 않는 것은 지도에서 이대로 둔다]\n' + digest : '') +
        (shownText ? '\n\n[이미 지도에 반영된 작중 지배 — 이 이야기에서 정사와 달라진 곳. 지금 지도는 이 상태다]\n' + shownText : '') +
        (reviewText ? '\n\n[앞선 자동 판단 — 검토 대상. 예전에 이 글을 읽고 자동으로 적어 둔 것이며 정답이 아니다]\n' + reviewText : '') +
        '\n\n위 [읽을 글]에서 확실히 확인되는 작중 상황만 뽑는다. 지도는 정사 형세를 바탕으로 그리고, 인물·지배권·주둔·관계에서 확인한 차이를 표시한다. ' +
        (input.point === 'now'
          ? '기준 시점은 [가장 최근 답변]이 끝난 때다. 줄거리 기억에 적힌 일이라도 그 뒤 대화에서 뒤집혔으면(귀순했다가 떠남, 주둔했다가 철수함, 죽음) 가장 나중 상태를 쓴다.'
          : '기준 시점은 여기 실린 마지막 메시지가 끝난 때다. 그 뒤에 일어날 일은 모르는 것으로 본다.') +
        ' 무엇이 실제로 일어난 일이고 무엇이 소문·계획·회고인지, 어느 일이 먼저이고 기준 시점의 마지막 상태가 무엇인지는 네가 글 전체를 읽고 판단한다. 네 판단은 다시 검토되지 않고 그대로 지도에 반영되므로, 확정할 수 없는 것은 확정으로 적지 않는다.' +
        '\n규칙:\n' +
        '1. [읽을 글]에 직접 적힌 것만 쓴다. [정사 형세]에만 있고 글에 나오지 않는 사람·지역은 쓰지 않는다. 정사나 연의에서 원래 어땠는지로 빈칸을 채우지 않는다. 규칙·설정 설명이나 예시로 든 문장은 사건으로 보지 않는다. 어떤 문장이 다른 문장을 헛소문·거짓·정정된 내용이라고 밝히면(멀리 떨어져 있어도, 괄호 안에 적혀 있어도) 그 내용은 일어난 일이 아니다.\n' +
        '2. 지도 시점의 정사 형세에 그때까지 확인된 로그의 차이를 반영한다. 소속은 한 장수가 현재 따르는 한 세력이다. 처음 확인된 소속이 정사와 다르거나 정사에 기록이 없으면 반영한다. 이후 확인된 실제 변경 중 작중 시간상 마지막 값을 쓴다. 현재 소속의 직접 근거를 인용한다. 귀순 수락이나 실제 자군 지휘관 임명을 확인하고, 거절·바람·제안·옛 소속·명예관직만으로 옮기지 않는다. 스스로 섰으면 lord는 빈 문자열, 소속을 모르면 null이다. 실제로 일어났는지 확신할 수 없으면 sure를 false로 둔다.\n' +
        '3. 주둔은 거점에 배치된 세력의 병력이다. 지배권과 소속은 별개다. 같은 세력의 병력이 여러 거점에 있으면 garrisons에 거점마다 적는다. 기준 시점에 그 거점에 병력이 주둔해 있으면 station, 해당 거점의 그 병력이 모두 철수한 것이 확인되면 withdraw다(한 세력·한 거점에는 기준 시점의 상태 하나만 적는다). 분견이나 증원은 원래 거점의 철수가 아니다. force에는 실제 삼국지 세력을 대표하는 이름을 적는다. 개인의 위치는 people.where이며, 개인 방문이나 군량의 발송지·수령지만으로 군대를 배치하지 않는다. 계획·소문·옛 주둔은 적지 않는다. 주둔이 확인되지 않으면 빈 배열로 둔다.\n' +
        '4. 지배권은 어느 세력이 그 거점을 실제로 손에 넣어 다스리는가다. 네가 글을 읽고 판단해 control에 적는다. 어떤 세력이 거점을 차지했다·잃었다·다스린다는 말이 글에 나오면, 그 말이 실제로 일어난 일인지(소문·보고·계획·명령·가정·예시가 아닌지), 지금 벌어진 일인지 옛일을 돌아보는 말인지, 그 뒤에 다시 뒤집히지 않았는지를 가려 state를 정한다.\n' +
        '   · "현재": 기준 시점에 그 세력이 그 거점을 쥐고 있다. 점령·함락·수복·항복을 받음·통치권을 넘겨받음처럼 주인이 정해지는 일이 실제로 일어난 일로 글에 적혀 있고, 기준 시점까지 다시 바뀌지 않았다. 한 거점에 "현재"는 하나뿐이다(주인이 여러 번 바뀌었으면 마지막 세력만 "현재", 앞선 세력은 "과거").\n' +
        '   · "과거": 실제로 있었던 일이지만 기준 시점의 상태는 아니다(그 뒤 주인이 다시 바뀌었거나, 옛일을 돌아보는 말이다).\n' +
        '   · "미확정": 소문·전해 들은 말·계획·명령·가정이거나, 실제로 일어났는지 또는 언제 일인지를 글만으로 가릴 수 없다. 정황으로 미루어 짐작한 것도 여기에 적는다.\n' +
        '   · "아님": 글이 그 일을 사실이 아니라고 밝힌다(헛소문·날조·오보·정정). quote에는 사실이 아니라고 밝혀진 그 소식의 구절을 옮긴다(그 구절이 글에 없을 때에만 그것을 바로잡는 구절). 헛소문과 별개로 그 세력이 실제로 그 거점을 차지한 일이 글에 있으면 그 일은 따로 "현재"로 적는다.\n' +
        '   지도에는 "현재"만 반영되고 나머지는 기록으로만 남는다. 같은 거점에 지금의 상태와 옛 기록이 함께 나오면 둘 다 적되 state로 구분한다. 군량 지원·협력·수비를 맡김·주둔·통과·방문·관직 임명만으로는 주인이 바뀌지 않는다: control에 적지 않고 areas의 officer·coop·support나 garrisons에 적는다. ruler에는 그 세력의 우두머리를 적는다(장수가 주군의 명으로 차지했으면 주군). scope는 글이 말하는 범위다: 성 하나면 "city", 군·국 하나면 "region", 주 전체면 "area". 성 하나의 일을 주 전체로 넓히지 않는다(하비성을 얻었다고 서주를 얻은 것이 아니다). 한 항목에는 한 거점만 적는다(두 성을 한 항목에 묶어 적지 않는다). quote는 그 판단의 근거가 되는 구절이다.\n' +
        (shownText ? '4-1. [이미 지도에 반영된 작중 지배]의 거점은 그 상태에서 출발한다(주가 적혀 있으면 그 안의 성도 같다). 글에 비추어 지금도 그대로면 다시 적지 않는다: 네가 적지 않은 거점은 지도에서 그대로 유지된다. 목록의 상태 뒤에 주인이 실제로 바뀐 것이 글에서 확인될 때에만 새 세력을 "현재"로 적는다. 목록의 상태보다 앞선 옛일이면 "과거", 어느 쪽이 먼저인지 글만으로 가릴 수 없으면 "미확정"이다(줄거리 기억에는 그 일이 언제였는지 적혀 있지 않은 경우가 많다. 선후가 글에 없으면 단정하지 않는다). "독자가 직접 확정"한 줄은 그 메시지 시점의 사실로 받아들인다. "앞선 읽기에서 확인"한 줄이 글에 비추어 사실이 아니면(소문·날조·정정된 내용을 사실로 읽은 것이면) 그 거점과 세력을 "아님"으로 적는다.\n' : '') +
        '5. quote에는 [읽을 글]에 있는 구절을 글자 그대로 옮긴다(8~40자. 번역하거나 고치지 않는다. 글이 중국어·영어면 그 언어 그대로). 근거를 댈 수 없으면 그 항목을 쓰지 않는다. 글이 엇갈리거나 추측이 섞이면 sure를 false로 두거나 unclear에 적는다. quote는 그 항목의 사람·땅을 직접 말하는 구절이어야 한다. 한 사람의 위치나 소속을 말하는 구절을 다른 사람의 위치·지배의 근거로 돌려 쓰지 않는다(부하가 어느 성에 있다는 구절은 주군이 그 성에 있다는 근거가 아니다).\n' +
        '6. 이름은 한국어 한자음으로 적는다(张辽 → 장료, 曹昂 → 조앙, 徐州 → 서주, 小沛 → 소패). 자(字)·별명·가명으로 불리면 본명으로 적는다. place는 다음 지역 이름이거나 그 안의 성 이름이다: ' + areaList +
        '\n7. 글에 나온 인물 가운데 소속·있는 곳·생사가 확인되는 사람은 주인공 일행을 포함해 빠짐없이 people에 적는다(많아도 30명까지). 어느 세력에도 속하지 않은 평민·가족은 lord를 null로 둔다. 같은 이름으로 두 사람을 적지 않는다(한 사람에게는 기준 시점의 소속·위치 하나만 적는다).' +
        '\n8. moved에는 [가장 최근 답변]에서 새로 벌어진 형세의 변화만 적는다: 소속이 바뀜(귀순·이탈), 죽음·생환, 군대의 거점 이동, 거점의 주인이 바뀜. 누가 누구를 만났다, 무엇을 조사했다 같은 장면 내용은 적지 않는다. 그런 변화가 없으면 빈 배열로 둔다.' +
        (reviewText ? '\n9. [앞선 자동 판단]은 정답으로 전제하지 않는다. 먼저 위 규칙대로 글만 보고 people·garrisons·control·areas를 채운다. 그다음 목록의 항목을 하나씩 [읽을 글]과 대조해 review에 번호(n)와 판정(v)을 적는다. "맞음": 글이 그 일을 실제로 일어난 일로 적고 있다(그 뒤에 상태가 다시 바뀌었어도 그때 그 일이 있었으면 맞음). "아님": 글에 그런 일이 없거나, 소문·계획·가정·헛소문이거나, 글이 다르게 말한다. "불확실": 글만으로 가릴 수 없다(글에 적히지 않은 것을 정황으로 미루어 짐작한 경우도 여기에 넣는다). 가릴 수 없는 항목을 "맞음"으로 적지 않는다.' : '') +
        '\nJSON만 출력:\n{"time":"작중 시점(예: 건안 2년 3월)","here":"주인공이 지금 있는 지역",' +
        '"people":[{"name":"인물","lord":"지금 따르는 주군(스스로 섰으면 빈 문자열, 모르면 null)","rel":"휘하 장수|책사|관리|가족|객장|포로|독립 등","where":"지금 있는 성·지역(글에 있을 때만)","state":"생존|사망|행방불명(글에 있을 때만)","why":"한 줄 설명","sure":true,"quote":"근거 구절"}],' +
        '"garrisons":[{"force":"세력의 대표 이름","place":"병력이 배치된 거점 성","action":"station 또는 withdraw","sure":true,"quote":"시점과 세력·병력·거점이 드러나는 원문"}],' +
        '"control":[{"place":"거점 하나(성·군·주)","scope":"city|region|area","ruler":"그 세력의 우두머리","state":"현재|과거|미확정|아님","note":"그렇게 판단한 까닭 한 줄","quote":"근거 구절"}],' +
        '"areas":[{"place":"지역 또는 성","officer":"관직으로 맡은 사람","title":"그 관직","coop":[{"who":"협력자","with":"누구와","what":"무엇을"}],"support":[{"who":"대 주는 쪽","whom":"받는 쪽","what":"군량 등"}],"note":"한 줄 설명","sure":true,"quote":"근거 구절"}],' +
        '"moved":["가장 최근 답변에서 새로 벌어진 소속·생사·주둔·지배의 변화. 없으면 빈 배열"],"unclear":["확인되지 않거나 엇갈리는 점"]' + (reviewText ? ',"review":[{"n":1,"v":"맞음|아님|불확실"}]' : '') + '}';
      return { input, T, shown, prompt, review };
      };
      let job = make();
      const pref = { src: CFG.LOG_SRC, loose: CFG.LOG_LOOSE, dirty: false };
      point = job.input.point;
      phase('ask');
      const detail = () => ({ rows: job.input.rows, text: LOG_SYS + job.prompt + END_NOTE });
      conn = await api.ensureConn({ title: redo ? '작중 로그 재분석' : okEntry(logHeld(chatId, point)) ? '작중 로그 갱신' : '작중 로그 읽기', tier: 'hi', est: { calls: 1, max: 10000 }, detail,
        // 보낼 글의 출처를 켜고 끄면 그 선택을 기억하고 보낼 글을 다시 모은다
        onToggle: (id, on) => { pref.dirty = true; if (id === '*') CFG.LOG_LOOSE = !!on; else CFG.LOG_SRC = { ...(CFG.LOG_SRC || {}), [id]: !!on }; job = make(); return detail(); } });
      // 출처 선택은 요청을 승인했을 때에만 기억한다(취소하면 고르기 전으로 돌린다)
      if (!conn.ok) { if (pref.dirty) { CFG.LOG_SRC = pref.src; CFG.LOG_LOOSE = pref.loose; } try { toastr.info('취소했어요.'); } catch {} return; }
      if (pref.dirty) api.saveCfg();
      if (chatIdNow() !== chatId) return;
      // 확인창을 띄워 둔 동안에는 다른 탭을 막지 않는다(확인창만 띄우고 탭을 닫아도 표시가 남지 않게). 승인한 지금, 그 사이 다른 탭이 읽기 시작했는지 다시 본다
      if (elsewhere()) return;
      flight.locked = true;
      tabMark(chatId, 'on');
      beat = setInterval(() => tabMark(chatId, 'on'), TAB_BEAT);
      phase('call');
      const { input, T, shown, prompt } = job;
      const r = await callModel(LOG_SYS, prompt, 10000, conn, 'medium');
      const j = readJson(r.text);
      if (!j.d || !j.whole) throw (j.d || !r.done ? cutError() : new Error('응답 형식 오류'));
      if (!Array.isArray(j.d.people) && !Array.isArray(j.d.areas) && !Array.isArray(j.d.control)) throw new Error('응답 형식 오류');
      // 요청을 시작한 채팅·시점의 것으로만 기억한다. 그 사이 다른 채팅으로 옮겼다면 화면에는 그리지 않는다
      // from·ms: 읽은 메시지 범위와 그 내용의 서명(읽은 뒤 앞쪽 메시지가 바뀌었는지 가린다). tl: 읽을 때의 작중 시점
      // shown: 읽을 때 모델에게 알려 준 지배 상태. 응답의 state는 이 상태에서 출발해 내린 판단이다
      // 더 나중에 시작한 요청의 답이 이미 들어와 있으면 이 답은 버린다(화면·저장값·이력 어느 것도 건드리지 않는다)
      const held = logHeld(chatId, point);
      if (held && held.rq > flight.rq) return;
      // 다른 채팅에 가 있으면 기억만 해 둔다(pending). 그 결과는 아직 저장된 것이 아니므로 다른 탭에 ‘읽었다’고 알리지 않는다
      const entry = { v: LOG_V, data: normalizeLog(j.d, input.segs, T), sig: input.sig, basis: input.basis, conn: connName(conn), n: input.n, upto: input.upto, fresh: input.fresh.length, chars: input.text.length,
        from: input.from, ms: input.ms, tl: T.year ? atlas.timeLabel(T) : '', ta: T.anchor || '', mh: input.mh, msrc: input.msrc, shown, rq: flight.rq, memoN: input.memo, ...(redo && { mode: 'redo' }) };
      // 재분석이 다시 가릴 범위는 이번에 실제로 보낸 글이다. 이력을 적을 때만 쓰고 저장하지는 않는다
      if (redo) { Object.defineProperty(entry, 'segs', { value: input.segs, enumerable: false }); Object.defineProperty(entry, 'review', { value: job.review, enumerable: false }); }
      flight.stored = logPut(chatId, point, entry, T) === true;
    } catch (err) { if (chatIdNow() === chatId) S.logErr = { err, conn, key: logKey(chatId, point), mode }; }
    finally {
      clearInterval(beat);
      if (logFlights.get(chatId) === flight) logFlights.delete(chatId);
      if (flight.locked) tabMark(chatId, flight.stored ? 'done' : 'off');
      if (S.open && chatIdNow() === chatId) renderAtlas();
    }
  }

  function currentView() {
    // 작중 로그: 같은 시점의 정사 형세 위에, 이 채팅·이 시점에서 이미 읽어 둔 결과를 덮어쓴다(여기서는 모델을 부르지 않는다)
    if (S.mode === 'log') { const e = logGet(pointKey()); return logView(okEntry(e) ? e : null, S.T || emptyT()); }
    const v = atlas.fold(S.mode, S.T);
    v.card = a => atlas.areaCard(v, a);
    v.person = n => atlas.personInfo(v, n);
    return v;
  }
  const eun = s => { const c = String(s).charCodeAt(String(s).length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? '은' : '는'; };
  const euro = s => { const c = String(s).charCodeAt(String(s).length - 1), j = c >= 0xAC00 && c <= 0xD7A3 ? (c - 0xAC00) % 28 : 0; return j && j !== 8 ? '으로' : '로'; };
  const dot = (view, f) => (f && view.factions[f] ? `<i style="background:${hueColor(view.factions[f].hue)}"></i>` : '');
  const pu = (view, n, f) => `${dot(view, f)}<u data-p="${H(n)}">${H(n)}</u>`;
  /** 작중 맥락에서 확인한 것 한 줄: 무엇이 → 한 줄 설명 → 어디에 적힌 어떤 구절 때문인지 */
  const evHtml = (x, fix) => `<div class="ev"><span>${H(x.text)}${x.why ? `<small class="y">${H(short(x.why, 100))}</small>` : ''}${x.quote ? `<small class="q">${x.at ? H(x.at) + ' · ' : ''}“${H(short(x.quote, 90))}”</small>` : ''}</span>${fix === true && x.fid ? `<button type="button" class="tm-btn tm-ghost" data-fx="${H(x.fid)}" title="틀린 기록이면 지웁니다. 다시 읽어도 되살아나지 않아요">지우기</button>` : ''}</div>`;
  // 작중 표시: 작중 맥락에서 나온 줄(작중), 그 가운데 정사와 달라진 줄(작중 변화)
  const lgTag = (view, o) => (view.log && (o.log || o.chg) ? ` <small class="lg${o.chg ? ' chg' : ''}">${o.chg ? '작중 변화' : '작중'}</small>` : '');
  function cardHtml(view, a, areaMeta) {
    const card = view.card(a);
    const hereTag = view.ov.here === a ? '<span class="here">현재 위치</span>' : '';
    let h = `<div class="ttl"><span>${H(areaMeta.id.replace(/\(.*\)/, ''))}</span><em>${H(areaMeta.hanja)} · ${areaMeta.regions.length}군국</em>${hereTag}</div>`;
    const co = (list, wrap = true) => (list && list.length ? `<span class="ar">→</span><span class="co">${wrap ? '협력 ' : ''}${list.map(c => `<u data-p="${H(c.name)}">${H(c.name)}</u>${c.role ? ` <small>${H(short(c.role, 30))}</small>` : ''}`).join(', ')}</span>` : '');
    // 지금 임금과 그 기록의 주인이 다르면(230년의 조예와 200년 조조의 기록) 누구 때의 기록인지 밝힌다
    const older = o => !!(o.head && o.orig && o.when && !o.log && o.orig !== o.head.name && (o.orig !== o.name || o.inherited));
    const yr = o => (o.when && !o.log ? ` <small>${o.when}년 ${older(o) ? H(o.orig) + ' 때 ' : ''}기록</small>` : '');
    // 나라 이름으로 묶인 땅은 그 시점의 임금을 함께 적는다(죽은 사람을 실세로 적지 않는다)
    const hd = o => (o.head ? ` <span class="hd">${H(o.head.title)} <u data-p="${H(o.head.name)}">${H(o.head.name)}</u></span>` : '');
    // 작중 로그: 그 사람이 지금 누구 편인지
    const ld = o => (view.log && o.lord ? ` <small class="ld">${H(o.lord)} 휘하</small>` : '');
    const lg = o => lgTag(view, o);
    const row = (k, v, c = '') => `<div class="rel"><span class="k">${k}</span><span class="v">${v}</span>${c}</div>`;
    let any = false;
    if (card) card.blocks.forEach(b => {
      const inner = [];
      b.officers.forEach(o => inner.push(row('관리', `${pu(view, o.name, o.f)}${ld(o)}${lg(o)}${o.title ? ` <small>${H(short(o.title, 34))}</small>` : ''}${yr(o)}`, co(o.coop))));
      b.deFacto.forEach(o => {
        // 이 채팅의 이력으로 정해진 줄: 독자가 직접 고친 것인지, 모델이 원문에서 확인한 변화인지 밝힌다
        const tag = o.land && (o.land.src === 'manual'
          ? `<small class="lg">직접 지정${o.land.i !== view.control.land.p ? ` · #${o.land.i}부터` : ''}</small>`
          : `<small class="lg chg">작중 변화 · ${o.land.memo ? '줄거리 기억' : '#' + o.land.i}</small>`);
        const owner = o.land ? `${dot(view, o.f)}<b>${H(o.name)}</b> ${tag}` : `${pu(view, o.name, o.f)}${hd(o)}${ld(o)}${lg(o)}`;
        inner.push(row('실세', `${owner}${o.where ? ` <small>${H(o.where)}</small>` : ''}${yr(o)}`, co(o.coop)));
      });
      b.stationed.forEach(o => {
        const unit = o.forceLabel ? `${dot(view, o.f)}<u data-p="${H(o.name)}">${H(o.forceLabel)}</u>` : pu(view, o.name, o.f) + ld(o);
        inner.push(row('주둔', `${unit}${lg(o)}${o.where ? ` <small>${H(short(o.where, 24))}</small>` : ''}${o.why ? `<div class="why">${H(short(o.why, 90))}</div>` : ''}`));
      });
      b.coop.forEach(c => inner.push(row('협력', `<u data-p="${H(c.a)}">${H(c.a)}</u> <span class="ar">→</span> <u data-p="${H(c.b)}">${H(c.b)}</u>${lg(c)}${c.role ? ` <small>${H(short(c.role, 40))}</small>` : ''}`)));
      b.support.forEach(s => inner.push(row('지지', `${H(short(s.who, 30))} <span class="ar">→</span> <u data-p="${H(s.whom)}">${H(s.whom)}</u>${lg(s)}${s.note ? `<div class="why">${H(short(s.note, 90))}</div>` : ''}`)));
      if (!inner.length) return;
      any = true;
      h += (b.place && card.blocks.length > 1 ? `<div class="plc">${H(b.place)}</div>` : '') + inner.join('');
    });
    if (!any) h += `<div class="none">${view.log ? '이 시점에 표시할 지역 기록이 없어요.' : '이 시점의 이 지역 기록이 자료집에 없어요. 지도에서는 회색으로 둡니다.'}</div>`;
    if (view.log) {
      const logs = (card && card.logs) || [];
      if (logs.length) h += `<div class="maybe diff logs"><b>작중 맥락에서 확인한 것</b>${logs.map(x => evHtml(x, !!view.canFix)).join('')}</div>`;
      else if (!view.control?.won.has(a)) h += `<div class="note">${view.pending ? '아직 읽지 않아 정사 기록입니다.' : '지배 세력은 정사 기준입니다. 틀린 곳은 ‘고치기’에서 바로잡을 수 있어요.'}</div>`;
    }
    if (card) {
      card.lost.forEach(l => { h += `<div class="note">지난 기록: ${H(l.name)} (${l.when ? l.when + '년' : l.chapter ? '제' + l.chapter + '회' : ''} ${H(l.what || '')}) — 그 뒤 세력이 사라져 지금 주인으로 보지 않음.</div>`; });
      const old = card.blocks.flatMap(b => b.deFacto).find(older);
      if (old) h += `<div class="note">이 지역의 마지막 기록은 ${old.when}년 ${H(old.orig)} 때의 것이에요. ` +
        (old.inherited ? `그 뒤 ${H(old.orig)}의 땅을 ${H(old.name)}(${H(old.head.title)} ${H(old.head.name)}) 쪽이 이어받은 것으로 봅니다.` : `그 뒤 주인이 바뀐 기록이 자료집에 없어 ${H(old.name)}(${H(old.head.title)} ${H(old.head.name)}) 쪽이 이어 가진 것으로 봅니다.`) +
        ` 아래 메모와 근거도 ${H(old.orig)} 때의 것입니다.</div>`;
      if (card.notes.length) h += `<div class="note">${view.log ? '정사 자료의 메모: ' : ''}${card.notes.map(H).join(' · ')}</div>`;
      if (card.basis) h += `<div class="note">${view.log ? '정사 기준' : '기준'}: ${H(card.basis)}</div>`;
      if (card.sources.length) h += `<div class="srcs">근거 ${srcHtml(card.sources)}</div>`;
    }
    return h;
  }
  function popHtml(view, name) {
    const p = view.person(name);
    const qd = x => (x && x.quote ? `<div class="q">${x.at ? H(x.at) + ' · ' : ''}“${H(short(x.quote, 90))}”</div>` : '');
    const li = x => `<li><b>${H(x.name)}</b>${x.role ? ` <small>${H(short(x.role, 40))}</small>` : ''}${lgTag(view, x)}${x.when && !x.log ? ` <small>(${x.when}년 ${H(short(x.ev || '', 16))})</small>` : ''}${x.note ? `<div>${H(short(x.note, 110))}</div>` : ''}${view.log ? qd(x) : ''}</li>`;
    let h = `<div class="tm-poph"><b>${H(name)}</b><small>${view.log ? '작중 기준(정사 바탕)' : view.track === 'romance' ? '연의 기준' : '정사 기준'} · ${H(view.label)}</small><button type="button" class="tm-popx" aria-label="닫기">✕</button></div>`;
    const isLog = !!view.log;
    const mine = isLog && p && p.quote ? `<div class="note">근거 — ${H(p.at || '작중 맥락')}: “${H(short(p.quote, 110))}”</div>` : '';
    if (p && p.dead) {
      if (p.deadLog) return h + `<div class="note dead">${H(name)}${eun(name)} 작중에서 이미 세상을 떠났어요. (정사에서는 이때 살아 있습니다)</div>${mine}`;
      return h + `<div class="note dead">${H(name)}${eun(name)} 이 시점에는 이미 세상을 떠났어요${view.track === 'history' && p.deadYear ? ` (${p.deadYear}년)` : ''}. 그래서 휘하·지지 세력을 지금 것으로 보이지 않습니다.</div>${mine}`;
    }
    const logHas = isLog && p && (p.log || (p.left && p.left.length));
    if (!p || (!p.subs.length && !p.backers.length && !p.coop.length && !p.lord && !logHas)) return h + `<div class="none">${isLog ? '같은 시점의 정사 자료와 작중 맥락 어디에서도 이 사람의 소속·휘하·지지 세력을 확인하지 못했어요.' : '이 시점까지의 기록에서 확인되는 휘하·지지 세력이 자료집에 없어요.'}</div>`;
    if (isLog && p.aliveLog) h += '<div class="note alive">정사에서는 이때 이미 세상을 떠났지만, 작중에서는 살아 있어요.</div>';
    if (p.lord) h += `<div class="lab">지금 따르는 주군</div><ul><li><b>${H(p.lord)}</b>${p.rel ? ` <small>${H(short(p.rel, 24))}</small>` : ''}${isLog && p.log ? (p.lordChanged ? ' <small class="lg chg">작중 변화</small>' : !p.baseLord ? ' <small class="lg">작중</small>' : '') : ''}${isLog && p.lordChanged ? `<div>정사에서는 ${H(p.baseLord)} 휘하</div>` : ''}</li></ul>`;
    else if (isLog && p.lordChanged) h += `<div class="lab">지금 따르는 주군</div><ul><li><b>없음</b> <small class="lg chg">작중 변화</small><div>정사에서는 ${H(p.baseLord)} 휘하였지만, 작중에서는 따르는 주군이 없어요.</div></li></ul>`;
    if (isLog && (p.where || p.why)) h += `<div class="note">${p.where ? `작중 위치: ${H(p.where)}` : ''}${p.where && p.why ? ' — ' : ''}${p.why ? H(p.why) : ''}</div>`;
    h += mine;
    if (p.subs.length) h += `<div class="lab">휘하</div><ul>${p.subs.map(li).join('')}</ul>`;
    if (isLog && p.left && p.left.length) h += `<div class="lab">정사 명단에서 뺀 사람</div><ul>${p.left.map(x => `<li><b>${H(x.name)}</b> <small>${H(x.why)}</small>${qd(x)}</li>`).join('')}</ul>`;
    if (p.backers.length) h += `<div class="lab">지지한 세력</div><ul>${p.backers.map(li).join('')}</ul>`;
    if (p.coop.length) h += `<div class="lab">협력</div><ul>${p.coop.map(li).join('')}</ul>`;
    if (p.when) h += `<div class="note">${isLog ? '정사 ' : ''}기준 시점: ${H(p.when)}${p.old ? ' — 몇 해 전 기록이라 그 뒤의 변동은 사건 기록(연도 표시)을 함께 보세요.' : ''}</div>`;
    h += isLog
      ? `<div class="note">‘작중’ 표시가 없는 줄은 정사 그대로입니다.</div>`
      : '<div class="note">고른 시점까지 일어난 사건만 반영했어요.</div>';
    if (p.sources && p.sources.length) h += `<div class="srcs">근거 ${srcHtml(p.sources)}</div>`;
    return h;
  }
  const barHtml = areaMeta => `<div class="bar">${areaMeta ? '<button type="button" class="back" data-a="back">‹ 전체 지도</button>' : ''}<span class="t">${areaMeta ? `${H(areaMeta.id.replace(/\(.*\)/, ''))}<small>${H(areaMeta.hanja)}</small>` : '형세도'}</span><button type="button" class="x" data-a="close" aria-label="닫기">✕</button></div>`;
  /** 그 주에서 고칠 수 있는 곳: 주 전체, 그 안의 성, 이력이 있는 군 */
  function landTargets(control, area) {
    const out = [LAND.get(area)];
    for (const city of atlas.geo.citiesOf(area)) out.push(LAND.get('city:' + city.name));
    for (const tid of control.land.ids) { const info = LAND.get(tid); if (info.lv === 'region' && info.area === area) out.push(info); }
    return out.filter(Boolean);
  }
  const landTargetOf = (control, area) => (landTarget && landTargets(control, area).some(x => x.tid === landTarget) ? landTarget : area);
  /** 그 거점의 지금 상태 한 줄: 누가 쥐고 있고, 그것이 정사인지·직접 고친 것인지·작중 변화인지 */
  function landStatus(control, tid) {
    const own = control.ownerOf(tid), row = own.row, name = control.facName(own.key) || '기록 없음';
    if (!row) return `정사 기준 · ${name}`;
    const via = row.tid !== tid ? `${landLabel(row.info)}의 ` : '';
    if (row.src === 'manual') return `${via}직접 지정 · ${name}${row.i !== control.land.p ? ` (메시지 #${row.i}부터)` : ''}`;
    return `${via}작중 변화 · ${name} (${row.memo ? `줄거리 기억 · #${row.i}에 읽음` : `메시지 #${row.i}`})`;
  }
  /** 상세 지도 아래의 ‘지배 세력’ 칸: 고칠 곳(주 전체·성)을 고르고, 세력을 고르고, 그 거점의 이력을 본다. 모델은 부르지 않는다 */
  let landRows = [];
  function landPanel(view, area) {
    const control = view.control;
    landRows = [];
    if (!control?.point?.anchor) return '';
    const st = control.land, targets = landTargets(control, area), tid = landTargetOf(control, area), info = LAND.get(tid);
    const own = control.ownerOf(tid), open = !!colorPoint, busy = open && colorPoint.saving;
    const dotOf = key => `<i style="background:${key && view.factions[key] ? hueColor(view.factions[key].hue) : INK.none}"></i>`;
    const askIn = control.asks.filter(x => x.area === area);
    const title = `${H(LAND.get(area).name)} 지배 세력`;
    let html = `<section class="tm-area-color" aria-label="${title}"><div class="color-head"><div><b>지배 세력 · ${H(landLabel(info))}</b><small>${H(landStatus(control, tid))}</small></div>` +
      `<button type="button" class="tm-btn tm-ghost" data-a="color-edit" aria-label="${title} ${open ? '고치기 닫기' : '고치기'}" aria-expanded="${open}" aria-controls="tm-area-palette">${open ? '닫기' : '고치기'}</button></div>`;
    if (!open && askIn.length) html += `<p class="land-askn">확인이 필요한 변화 ${askIn.length}건 — ${H(short(askIn.map(x => landLabel(x.info)).join(', '), 30))}</p>`;
    html += `<div id="tm-area-palette"${open ? '' : ' hidden'}>`;
    if (open) {
      html += '<div class="land-targets" role="group" aria-label="고칠 곳">' + targets.map(x => {
        const ask = askIn.some(y => y.tid === x.tid);
        return `<button type="button" data-land="${H(x.tid)}" aria-pressed="${x.tid === tid}"${busy ? ' disabled' : ''}>${dotOf(control.ownerOf(x.tid).key)}${H(x.lv === 'area' ? '주 전체' : landLabel(x))}${ask ? '<em>확인</em>' : ''}</button>`;
      }).join('') + '</div>';
      const guide = info.lv === 'area' ? `${info.name} 전체를 다스리는 세력을 고르세요. 따로 고친 성은 그대로 둡니다.` : `${landLabel(info)}만 바뀝니다. 다스리는 세력을 고르세요.`;
      html += `<p role="status">${H(busy ? '저장하고 있어요…' : colorPoint.error || colorPoint.note || guide)}</p><div class="facs color-choices">`;
      for (const f of control.choices) {
        html += `<button type="button" data-faction="${H(f.key)}" aria-pressed="${own.key === f.key}"${busy ? ' disabled' : ''}><i style="background:${hueColor(f.hue)}"></i>${H(f.name)}</button>`;
      }
      html += `</div><div class="land-more"><input type="text" data-e="land-name" maxlength="12" placeholder="목록에 없는 세력의 우두머리" aria-label="목록에 없는 세력의 우두머리 이름"${busy ? ' disabled' : ''}><button type="button" class="tm-btn tm-ghost" data-a="land-add"${busy ? ' disabled' : ''}>이 세력으로</button></div>`;
      // 되돌리기: 이 시점에서 고친 것이 있으면 그것을 지우고, 물려받은 값이면 여기부터 바탕(정사·더 넓은 범위)으로 돌린다
      const mine = st.rowsOf(tid).find(r => r.src === 'manual' && r.i === st.p);
      const back = mine ? '이 시점에서 고친 것 지우기' : own.row && own.row.tid === tid ? `여기부터 ${info.lv === 'area' ? '정사 기준으로' : '주 전체·정사를 따르기'}` : '';
      if (back) html += `<button type="button" class="tm-btn tm-ghost" data-a="color-clear"${busy ? ' disabled' : ''}>${back}</button>`;
      // 이력: 이 거점에서 누가 언제 직접 고쳤고, 어떤 대목에서 다시 바뀌었는지
      // 보고 있는 시점까지의 기록만 보여 준다. 그 뒤의 기록은 여기서 보이지도 지워지지도 않는다(그 시점이나 최신 시점에서 다룬다)
      const all = st.rowsOf(tid), later = all.filter(r => r.i > st.p).length;
      const rows = all.filter(r => !(r.i > st.p)).sort((x, y) => (x.i < 0) - (y.i < 0) || y.i - x.i || (y.pos ?? -1) - (x.pos ?? -1) || y.t - x.t);
      const res = st.resolve(tid);
      const act = (row, kind, label) => `<button type="button" class="tm-btn tm-ghost" data-row="${landRows.push({ row, kind }) - 1}"${busy ? ' disabled' : ''}>${label}</button>`;
      // 모델의 줄이 지금 값이 아닌 까닭
      const why = row => {
        const m = res.manual && own.row === res.manual ? res.manual : null;
        if (row.st === 'no') return '모델이 사실이 아니라고 봄(헛소문·정정) — 쓰지 않음';
        if (row.st === 'past') return '모델이 지난 일로 봄(읽은 시점의 상태가 아님) — 반영 안 함';
        if (row.st === 'open') return row.raw.clash ? '한 답에 다른 세력도 지금의 주인으로 적혀 있어 가리지 못함 — 반영 안 함' : '모델이 확정하지 않음(소문·계획이거나 언제 일인지 알 수 없음) — 반영 안 함';
        if (m && !row.memo && row.i <= m.i) return '직접 고치기 전의 기록';
        if (m) return '직접 고친 뒤의 일로 확인되지 않아 반영 안 함';
        return '지난 기록';
      };
      const line = row => {
        const cur = own.row === row, lost = row.i < 0, gone = !!row.gone, moved = !!row.moved;
        const kind = row.src === 'manual' ? (row.clear ? '여기부터 바탕으로' : '직접 지정') : row.memo ? '줄거리 기억에서 확인' : '원문에서 확인';
        const state = lost ? '원래 메시지를 찾을 수 없어 쓰지 않음(스와이프·삭제)' : gone ? '그 메시지의 본문이 바뀌어 이 구절이 남아 있지 않음 — 쓰지 않음'
          : moved ? '인용이 든 문단이 읽은 뒤에 바뀜 — 다시 읽거나 직접 확정하기 전에는 쓰지 않음' : cur ? '지금 적용 중' : row.clear ? ''
          : !res.rows.includes(row) ? '그 뒤에 바탕으로 돌림'
          : row.src === 'model' ? why(row) : '지난 기록';
        const name = row.clear ? '' : `${dotOf(row.key)}<b>${H(control.facName(row.key) || row.raw.name || row.key)}</b> `;
        const quote = (row.src === 'model' && row.raw.quote ? `<small class="q">${gone ? '예전 본문 · ' : row.memo ? '줄거리 기억 · ' : ''}“${H(short(row.raw.quote, 80))}”</small>` : '') +
          (row.st === 'no' && row.raw.no && row.raw.no.quote ? `<small class="q">사실이 아니라는 근거 · “${H(short(row.raw.no.quote, 80))}”</small>` : '');
        // 지금 값과 다른 줄만 ‘확정’할 수 있다(모델의 줄이 지금 적용 중이면 그 줄도 직접 확정해 둘 수 있다). 본문에서 사라진 인용은 확정할 근거가 아니다
        const fix = !row.clear && !gone && (cur ? row.src === 'model' : row.key !== own.key || lost);
        const acts = (fix ? act(row, 'apply', lost ? '지금 시점에 적용' : '이대로 확정') : '') + act(row, 'drop', '지우기');
        return `<li class="${cur ? 'on' : lost || gone || moved ? 'dim' : ''}"><span class="w">${lost ? '—' : '#' + row.i}</span><span class="v">${name}<small class="lg${row.src === 'model' ? ' chg' : ''}">${kind}</small> <small>${state}</small>${quote}</span><span class="acts">${acts}</span></li>`;
      };
      const laterLine = later ? `<li class="dim"><span class="w">뒤</span><span class="v"><small>#${st.p} 뒤의 기록 ${later}건은 그 시점에서 볼 수 있어요.</small></span></li>` : '';
      html += `<div class="land-hist"><b>${H(landLabel(info))}의 이력</b><ul>${laterLine}${rows.map(line).join('')}` +
        `<li class="${own.row ? '' : 'on'}"><span class="w">바탕</span><span class="v">${dotOf(control.baseKey(tid))}<b>${H(control.facName(control.baseKey(tid)) || '기록 없음')}</b> <small class="lg">정사</small>${own.row ? '' : ' <small>지금 적용 중</small>'}</span></li></ul></div>`;
    }
    return html + '</div></section>';
  }
  /** 그리다 오류가 나도 빈 화면으로 두지 않는다: 닫기 단추와 오류 글귀를 보여 준다 */
  function renderAtlas() {
    if (!S.open) return;
    try { drawAtlas(); }
    catch (e) {
      console.error('[삼국지 형세도]', e);
      atBox.innerHTML = barHtml(null) + `<div class="empty"><b>형세도를 그리지 못했어요.</b><br>아래 글귀를 제작자에게 알려 주시면 고칠 수 있어요.<br><small>${H(String((e && (e.stack || e.message)) || e).slice(0, 500))}</small></div>`;
    }
  }
  function drawAtlas() {
    const W = Math.min(560, at.clientWidth || window.innerWidth || 360);
    const T = S.T || emptyT(), areas = map.overview.areas;
    let view = null, err = '';
    try { view = currentView(); } catch (e) { console.error('[삼국지 형세도]', e); err = String(e && e.message || e); }
    const areaMeta = S.area ? areas.find(a => a.id === S.area) : null;
    const isLog = S.mode === 'log';
    let input = null, entry = null;
    if (isLog) { try { input = logInput(); const e = logGet(input.point); entry = okEntry(e) ? e : null; } catch (e) { console.error('[삼국지 형세도]', e); } }
    // 이 채팅에서 답을 기다리는 요청이 있으면(다른 채팅에 다녀왔어도) 읽는 중으로 보이고 다시 부를 수 없다
    const flight = logFlights.get(chatIdNow()), otherTab = flight ? null : tabOther(chatIdNow()), elsewhere = !!otherTab?.busy, busy = !!flight || elsewhere;
    if (elsewhere) tabWatch(otherTab.left);
    const errHtml = isLog && S.logErr && input && S.logErr.key === logKey(chatIdNow(), input.point) ? failHtml(S.logErr.err, S.logErr.conn, true) : '';
    let h = barHtml(areaMeta);
    h += '<div class="seg3">' + [['log', '작중 로그'], ['history', '정사'], ['romance', '연의']].map(([k, n]) => `<button type="button" data-m="${k}"${S.mode === k ? ' class="on"' : ''}>${n}</button>`).join('') + '</div>';
    // 시점: 세 지도 모두 상태창에서 읽은 같은 시점을 쓴다(작중 로그는 그 시점의 정사 형세가 바탕)
    const chips = [];
    chips.push(`<span class="chip">${H(T.year ? atlas.timeLabel(T) : '시점 미상')}</span>`);
    if (view && view.anchor) chips.push(`<span class="chip on" title="${H(view.anchor.name)}">${H(short(view.anchor.name, 18))} 뒤 <button type="button" data-a="unanchor" aria-label="되돌리기">✕</button></span>`);
    else if (T.year && T.month) chips.push(`<span class="chip dim">${T.month}월 전 사건까지 반영</span>`);
    else if (T.year && T.season) chips.push(`<span class="chip dim">${T.season} 이전까지 반영</span>`);
    else if (T.year) chips.push('<span class="chip dim">전년도까지 반영</span>');
    if (isLog) chips.push(S.latest ? '<span class="chip dim">가장 최근 답변까지</span>' : `<span class="chip on">메시지 #${S.mesId} 시점 <button type="button" data-a="tolatest" aria-label="최신 시점으로">✕</button></span>`);
    h += `<div class="when">${chips.join('')}<button type="button" class="link" data-a="edit">시점 바꾸기</button></div>`;
    if (view && view.anchor && S.clue && S.clue.after && S.clue.ev.id === view.anchor.id && !S.manual) h += `<div class="cluenote">로그의 ‘${H(S.clue.phrase)}’${S.clue.from != null ? ` (메시지 #${S.clue.from})` : ''}을(를) 보고 이 사건 뒤의 형세로 맞췄어요. 아니라면 ✕로 되돌리세요.</div>`;
    if (S.edit) {
      const opts = (list, cur) => list.map(([v, n]) => `<option value="${H(v)}"${String(cur ?? '') === String(v) ? ' selected' : ''}>${H(n)}</option>`).join('');
      const maybe = view ? view.maybe : [];
      h += `<div class="editor"><label>서기 <input type="number" min="184" max="280" data-e="year" value="${T.year || ''}" inputmode="numeric"></label>` +
        `<label>계절 <select data-e="season">${opts([['', '모름'], ['봄', '봄'], ['여름', '여름'], ['가을', '가을'], ['겨울', '겨울']], T.month ? '' : T.season)}</select></label>` +
        `<label>현재 위치 <select data-e="here">${opts([['', '모름'], ...areas.map(a => [a.id, a.id])], T.here)}</select></label>` +
        `<label class="wide">어느 사건 뒤인가 <select data-e="anchor">${opts([['', '정하지 않음 (확실한 사건까지만)'], ...maybe.map(e => [e.id, e.name + ' 뒤'])], T.anchor)}</select></label>` +
        '<button type="button" class="tm-btn" data-a="apply">적용</button><button type="button" class="tm-btn tm-ghost" data-a="reread">상태창 다시 읽기</button></div>';
    }
    const phaseLabel = { prep: '맥락 모으는 중…', ask: '확인 중…', call: '읽는 중…' }[flight ? flight.phase : ''] || (elsewhere ? '다른 탭에서 읽는 중…' : '읽는 중…');
    // 읽은 적이 없으면 [읽기] 하나, 있으면 [갱신](확인된 것은 두고 새 변화만 더함)과 [재분석](같은 범위를 처음부터 다시 읽음)
    const off = busy ? ' disabled' : '';
    const runBtns = (first, hot) => '<div class="tm-acts">' + (first
      ? `<button type="button" class="tm-btn tm-accent" data-a="runlog"${off}>${busy ? phaseLabel : '읽기'}</button>`
      : `<button type="button" class="tm-btn ${hot ? 'tm-accent' : 'tm-ghost'}" data-a="runlog" title="확인된 것은 그대로 두고 새로 확인된 변화만 더합니다"${off}>${busy ? phaseLabel : '갱신'}</button>` +
        `<button type="button" class="tm-btn tm-ghost" data-a="relog" title="같은 범위를 다시 읽어 앞선 자동 판단이 맞는지 검토합니다"${off}>재분석</button>`) + '</div>' +
      (first ? '' : '<small class="tm-hint">갱신: 새 변화만 더함 · 재분석: 처음부터 다시 읽음</small>');
    if (!T.year) {
      h += `<div class="empty"><b>시점을 읽지 못했어요.</b><br>최근 메시지의 상태창에서 연호(예: 建安二年)를 찾지 못했습니다. ‘시점 바꾸기’에서 서기 연도를 직접 넣어 주세요.${isLog ? '<br>작중 형세도는 그 시점의 정사 형세를 바탕으로 그리므로 먼저 시점이 있어야 해요.' : ''}${S.readErr ? `<br><small>읽는 중 오류: ${H(short(S.readErr, 200))}</small>` : ''}</div>`;
    } else if (!view) {
      h += `<div class="empty">형세를 만들지 못했어요.<br><small>${H(err)}</small></div>`;
    } else if (!areaMeta) {
      const stale = isLog && entry && input && entry.sig !== input.sig;
      // 마지막 메시지는 그대로인데 읽은 범위의 앞쪽 메시지가 바뀌었거나, 읽을 때와 다른 시점을 보고 있는 경우. 자동으로 다시 읽지는 않고 알리기만 한다
      const edited = isLog && !!entry && !stale && !!entry.ms && entry.from != null && rangeSig(ctx().chat || [], entry.from, entry.upto) !== entry.ms;
      const tNow = T.year && atlas ? atlas.timeLabel(T) : '';
      const shifted = isLog && !!entry && !stale && !!entry.tl && !!tNow && entry.tl !== tNow;
      // 연·계절은 같은데 ‘어느 사건 뒤인가’의 기준만 바뀐 경우, 대화는 그대로인데 주입된 줄거리 기억만 바뀐 경우
      const anchored = isLog && !!entry && !stale && !shifted && entry.ta != null && (T.anchor || '') !== entry.ta;
      const memoed = isLog && !!entry && !stale && !!input && entry.mh != null && input.mh != null && entry.msrc === input.msrc && entry.mh !== input.mh;
      if (isLog && !entry) {
        h += `<div class="stale base"><b>아직 읽지 않았어요.</b> 지금은 정사 형세와 저장된 기록입니다.${input ? `<small>읽을 글 약 ${input.text.length.toLocaleString()}자</small>` : ''}${errHtml}${runBtns(true)}</div>`;
      } else if (stale) {
        h += `<div class="stale"><b>읽은 뒤 ${S.latest ? '새 글이 있어요.' : '이 메시지가 바뀌었어요.'}</b>${errHtml}${runBtns(false, true)}</div>`;
      } else if (edited || shifted || anchored || memoed) {
        h += `<div class="stale"><b>${edited ? '읽은 뒤 앞쪽 메시지가 바뀌었어요.' : shifted ? `읽을 때 시점(${H(entry.tl)})과 지금(${H(tNow)})이 달라요.` : anchored ? '읽을 때와 사건 기준이 달라요.' : '읽은 뒤 줄거리 기억이 바뀌었어요.'}</b>${errHtml}${runBtns(false, true)}</div>`;
      }
      if (isLog && S.tabNote && S.tabNote === chatIdNow()) h += '<div class="stale"><b>다른 탭에서 방금 읽었어요.</b> 새로고침하면 보입니다.</div>';
      h += `<div class="map">${M.renderOverview(map, view.ov, { k: W / map.overview.w, ts: 1, idp: 'tmov' })}</div><div class="hint">${isLog && view.control?.point?.anchor ? '지역을 누르면 확대 · 성을 누르면 지배 세력 수정' : '지역을 누르면 상세 지도'}</div>`;
      const used = new Set();
      Object.values(view.ov.areas).forEach(hs => hs.forEach(x => used.add(x.f)));
      let leg = Object.keys(view.factions).filter(f => used.has(f)).map(f => `<span><i style="background:${hueColor(view.factions[f].hue)}"></i>${H(view.factions[f].name)}</span>`).join('');
      if (areas.some(a => !view.ov.areas[a.id])) leg += `<span><i style="background:${INK.none}"></i>이 시점 기록 없음</span>`;
      if (view.ov.here) leg += '<span><i style="background:transparent;border:2px solid #f4ecd6"></i>현재 위치</span>';
      h += `<div class="facs">${leg}</div>`;
      if (!isLog) {
        if (S.clue && !view.anchor && view.maybe.some(e => e.id === S.clue.ev.id)) h += `<div class="maybe clue">로그에 ‘${H(S.clue.phrase || S.clue.word)}’${S.clue.after ? '' : ' 언급'}이 있어요${S.clue.after ? '' : ' (그 일이 끝났다는 말은 아니에요)'}. <button type="button" class="tm-btn" data-anchor="${H(S.clue.ev.id)}">‘${H(S.clue.ev.name)}’ 뒤로 보기</button></div>`;
        if (view.maybe.length) h += `<div class="maybe"><b>${T.season && !T.month ? `같은 ${T.season}의 사건` : '같은 시기의 사건'} — 일어났는지 알 수 없어 아직 반영하지 않았어요</b>` + view.maybe.map(e => `<div class="ev"><span>${H(e.name)} <small>${H(short(e.when || '', 26))}</small></span><button type="button" class="tm-btn tm-ghost" data-anchor="${H(e.id)}">이 뒤로 보기</button></div>`).join('') + '</div>';
        h += `<div class="basis">${view.lastPast ? `마지막으로 반영한 사건: ${H(view.lastPast.name)}${view.lastPast.year ? ` (${view.lastPast.year}년)` : view.lastPast.chapter ? ` (제${view.lastPast.chapter}회)` : ''}` : '반영한 사건 없음'}${view.next ? ` · 다음 사건: ${H(view.next.name)}` : ''}${S.mode === 'romance' && T.anchor && !view.anchor ? ' · 고른 사건에 대응하는 연의 장면이 자료집에 없어 계절 기준으로 보여 줍니다' : ''}</div>`;
      } else {
        const plain = u => `<div class="ev"><span>${H(u)}</span></div>`;
        // 이 채팅의 지배권 이력은 읽은 결과가 없어도(직접 고친 값만 있어도) 보여 준다. 줄을 누르면 그 거점의 이력이 열린다
        const landLine = x => `<div class="ev"><span>${H(x.text)}<small class="y">${H(x.why || (x.row.src === 'manual' ? `메시지 #${x.row.i}에서 직접 지정` : `작중 변화 · ${x.at}`))}</small>${x.quote ? `<small class="q">${x.ask && x.at ? H(x.at) + ' · ' : ''}“${H(short(x.quote, 90))}”</small>` : ''}</span><button type="button" class="tm-btn tm-ghost" data-go="${H(x.tid)}">${x.ask ? '확인하기' : '이력'}</button></div>`;
        const lands = view.control.lands, asks = view.control.asks;
        if (asks.length) h += `<div class="maybe ask"><b>확인 필요 — 지도에 반영하지 않은 지배 기록</b>${asks.map(x => landLine({ ...x, ask: true })).join('')}</div>`;
        if (lands.length) h += `<div class="maybe diff"><b>지배 세력 — 직접 고쳤거나 작중에서 바뀐 곳</b>${lands.map(landLine).join('')}</div>`;
        // 소속·주둔 등은 이 채팅의 사실 이력에서 오므로, 이 시점을 따로 읽지 않았어도 확인된 것이 있으면 보여 준다
        const facts = view.changes.length || view.added.length || view.same.length;
        if (entry || facts) {
          if (entry && view.moved.length) h += `<div class="maybe moved"><b>최근 답변에서 달라진 점</b>${view.moved.map(plain).join('')}</div>`;
          if (view.changes.length) h += `<div class="maybe diff"><b>정사와 달라진 점</b>${view.changes.map(x => evHtml(x, view.canFix)).join('')}</div>`;
          else if (entry && !view.added.length && !lands.some(x => x.row.src === 'model')) h += '<div class="maybe"><b>새로 반영할 변화가 없어요</b></div>';
          if (view.added.length) h += `<div class="maybe"><b>작중에서 확인된 소속</b>${view.added.slice(0, 16).map(x => evHtml(x, view.canFix)).join('')}</div>`;
          if (view.same.length) h += `<div class="maybe same"><b>정사와 같다고 확인된 것</b><div class="ev"><span>${H(view.same.slice(0, 16).join(' · '))}${view.same.length > 16 ? ' …' : ''}</span></div></div>`;
          if (entry && view.unsure.length) h += `<div class="maybe"><b>확인하지 못해 반영하지 않은 것</b>${view.unsure.slice(0, 8).map(plain).join('')}</div>`;
          if (entry && view.unclear.length) h += `<div class="maybe"><b>엇갈리거나 불분명한 점</b>${view.unclear.map(plain).join('')}</div>`;
        }
        // 직접 고치기: 틀린 자동 기록은 줄의 ‘지우기’로, 빠진 것은 여기에서 적는다(지금 보는 메시지 시점부터 적용)
        const fk = chatIdNow() + ':' + view.fixAt;
        if (factOpen.key !== fk) factOpen = { key: fk, fix: false, drop: false };
        // (data-fx 지우기 · data-fr 직접 지운 줄 되살리기 · data-fk 재분석이 내린 줄 되살리기)
        const fbtn = (how, fid, title = '') => (view.canFix ? `<button type="button" class="tm-btn tm-ghost" data-${how}="${H(fid)}"${title ? ` title="${title}"` : ''}>${how === 'fx' ? '지우기' : '되살리기'}</button>` : '');
        if (view.fixes.length) h += `<details class="maybe gone" data-fo="fix"${factOpen.fix ? ' open' : ''}><summary>직접 고친 기록 ${view.fixes.length}건</summary>${view.fixes.map(x => `<div class="ev"><span>${H(x.text)}<small class="q">${x.man ? `메시지 #${x.i}에서 직접 적음` : `${x.kept ? '되살림' : '지움'}${x.quote ? ` · “${H(short(x.quote, 80))}”` : ''}`}</small></span>${fbtn(x.man || x.kept ? 'fx' : 'fr', x.fid)}</div>`).join('')}</details>`;
        // 재분석이 내린 기록: 맞는 기록이 내려갔으면 여기에서 되살린다(되살린 기록은 재분석이 다시 내리지 않는다)
        if (view.drops.length) h += `<details class="maybe gone" data-fo="drop"${factOpen.drop ? ' open' : ''}><summary>재분석에서 내린 기록 ${view.drops.length}건</summary>${view.drops.slice(0, 20).map(x => `<div class="ev"><span>${H(x.text)}<small class="q">${x.why ? H(x.why) + ' · ' : ''}${H(x.at)}${x.quote ? ` · “${H(short(x.quote, 80))}”` : ''}</small></span>${fbtn('fk', x.fid, '다시 적용합니다. 재분석해도 내려가지 않아요')}</div>`).join('')}${view.drops.length > 20 ? '<p>최근에 내린 20건만 보입니다.</p>' : ''}</details>`;
        if (view.canFix) {
          if (factForm.key !== fk) factForm = { key: fk, open: false, msg: '', err: false, vals: {} };
          const fin = (k, ph) => `<input type="text" data-e="${k}" maxlength="16" placeholder="${ph}" aria-label="${ph}" value="${H(factForm.vals[k] || '')}">`;
          const fbt = (a, label) => `<button type="button" class="tm-btn" data-a="${a}">${label}</button>`;
          h += `<details class="maybe fixadd"${factForm.open ? ' open' : ''}><summary>소속·주둔·지지 직접 적기</summary>` +
            `<p role="status"${factForm.err ? ' class="err"' : ''}>${H(factForm.msg || '이 메시지 시점부터 적용됩니다.')}</p>` +
            `<div class="fa">${fin('fa-p', '인물')}<span class="ar">→</span>${fin('fa-l', '주군(없으면 비움)')}${fbt('fa-lord', '소속')}</div>` +
            `<div class="fa">${fin('fa-f', '세력 우두머리')}${fin('fa-c', '성')}${fbt('fa-st', '주둔')}${fbt('fa-wd', '철수')}</div>` +
            `<div class="fa">${fin('fa-a', '곳')}${fin('fa-w', '누가')}<span class="ar">→</span>${fin('fa-m', '누구를')}${fbt('fa-sup', '지지')}</div></details>`;
        }
        h += `<div class="basis">바탕: 정사 형세${view.lastPast ? ` (${H(view.lastPast.name)} 뒤)` : ''}` +
          (entry ? `<br>읽은 것: ${H(entry.basis)} · 약 ${(entry.chars || 0).toLocaleString()}자 · ${H(entry.conn)}` : '') +
          (entry && !stale && !edited && !shifted && !anchored && !memoed ? errHtml + runBtns(false, false) : '') + '</div>';
      }
    } else {
      const mapH = Math.round(W * 0.8), vw = M.areaView(map, S.area, W / mapH, 0.21);
      const focus = areaMeta.regions.map(i => map.regions[i].id);
      const courts = view.detail.courtCities || [];
      const state = { factions: view.detail.factions, fills: view.detail.fills, hatch: view.detail.hatch, cities: view.detail.cities,
        court: courts.find(c => { const l = atlas.geo.locate(c); return l && l.areas[0] === S.area; }) || courts[0] || null,
        here: view.ov.here ? { regions: atlas.geo.regionsOf(view.ov.here), label: '' } : null };
      h += `<div class="map">${M.renderMap(map, state, { theme: 'ink', view: vw, k: W / vw[2], detail: 1, ts: 0.92, focus, provLabels: false, idp: 'tmdt' })}</div>`;
      if (isLog) h += landPanel(view, S.area);
      const sw = inner => `<svg width="22" height="14" viewBox="0 0 22 14">${inner}</svg>`;
      const ex = hueColor('purple');
      h += '<div class="keys">' + [
        [sw(`<rect x=".5" y=".5" width="21" height="13" rx="3" fill="${ex}" fill-opacity="${INK.fillLight}" stroke="${INK.comm}"/>`), '세력권'],
        [sw(`<defs><pattern id="tmkh" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="${hueColor('blue')}" stroke-width="2.2"/></pattern></defs><rect x=".5" y=".5" width="21" height="13" rx="3" fill="${INK.land}" stroke="${INK.comm}"/><rect x=".5" y=".5" width="21" height="13" rx="3" fill="url(#tmkh)"/>`), '관직만 확인'],
        [sw(`<circle cx="11" cy="7" r="4.6" fill="${ex}" stroke="${INK.dotRing}" stroke-width="1.4"/>`), '거점'],
        [sw(`<circle cx="11" cy="7" r="5.4" fill="none" stroke="${hueColor('green')}" stroke-width="1.8" stroke-dasharray="2.6 1.8"/><circle cx="11" cy="7" r="2.2" fill="${INK.dot}"/>`), '주둔'],
        [sw(`<rect x="5" y="1" width="12" height="12" rx="2" fill="${INK.accent}"/><text x="11" y="10.6" font-size="9" font-weight="700" text-anchor="middle" fill="#fff">帝</text>`), '조정'],
      ].map(it => `<span>${it[0]}${it[1]}</span>`).join('') + '</div>';
      h += `<div class="card">${cardHtml(view, S.area, areaMeta)}</div>`;
    }
    h += '<div class="credit">지도는 이 확장을 위해 새로 그린 개략도입니다(실제 경계와 다를 수 있음) · 자료: 삼국지 확장 자료집 v2 · 원작 확장 teachmurim by Myo</div>';
    if (S.pop && view) h += `<div class="tm-pop">${popHtml(view, S.pop)}</div>`;
    const top = at.scrollTop;
    atBox.innerHTML = h;
    const overview = atBox.querySelector('.tm-overview');
    if (overview) {
      overview.setAttribute('role', 'group');
      // (이름표의 누름 자리는 터치용이다. 키보드 초점과 읽어 주기는 권역 모양 하나에만 준다)
      for (const path of overview.querySelectorAll('path[data-a]:not(.tm-labhit)')) {
        path.setAttribute('tabindex', '0');
        path.setAttribute('role', 'button');
        path.setAttribute('aria-label', path.dataset.a + ' 상세 지도');
      }
    }
    at.scrollTop = top;
  }
  function readScene() {
    colorPoint = null;
    lastAreaTap = null;
    S.readErr = '';
    try {
      const tf = timeFor(S.mesId);
      S.T = tf.T; S.status = tf.status; S.manual = false; S.clue = tf.clue;
    } catch (e) {
      // 상태창을 읽다 오류가 나도 창은 연다(시점은 ‘시점 바꾸기’로 직접 넣을 수 있다)
      console.error('[삼국지 형세도] 시점 읽기 실패', e);
      S.T = emptyT(); S.status = ''; S.manual = false; S.clue = null; S.readErr = String((e && e.message) || e);
    }
  }
  function openAtlas(mesEl) {
    if (!atlas) { api.notify('warning', '형세도 자료(data 폴더)를 읽지 못했어요. 확장을 다시 설치해 주세요.'); return; }
    try {
      const last = lastOk();
      const id = mesEl && mesEl.getAttribute ? Number(mesEl.getAttribute('mesid')) : last;
      S.mesId = Number.isInteger(id) && id >= 0 ? id : last;
      S.latest = !mesEl || S.mesId >= last;
      S.area = null; S.pop = null; S.edit = false; S.logErr = null;
      readScene();
      S.open = true;
      document.body.append(at);
      at.classList.add('show');
      at.scrollTop = 0;
      // 휴대폰의 ‘뒤로’ 단추로 닫을 수 있게 한다
      if (!S.pushed) { try { history.pushState({ tmAtlas: true }, ''); S.pushed = true; } catch {} }
      renderAtlas();
      dropOutsideSelection(at);
    } catch (e) {
      console.error('[삼국지 형세도] 열기 실패', e);
      api.notify('error', '형세도를 여는 중 오류가 났어요: ' + String((e && e.message) || e).slice(0, 160));
    }
  }
  function closeAtlas(fromPop) {
    if (!S.open) return;
    S.open = false;
    colorPoint = null;
    lastAreaTap = null;
    factForm = { key: '', open: false, msg: '', err: false, vals: {} };
    factOpen = { key: '', fix: false, drop: false };
    at.classList.remove('show');
    at.remove();
    atBox.innerHTML = '';
    if (S.pushed) { S.pushed = false; if (fromPop !== true) { try { if (history.state && history.state.tmAtlas) history.back(); } catch {} } }
  }
  window.addEventListener('popstate', () => { if (S.open) { S.pushed = false; closeAtlas(true); } });
  function toggleColorEditor(keyboard, open = !colorPoint) {
    if (S.mode !== 'log' || !atBox.querySelector('[data-a="color-edit"]')) return;
    if (open && colorPoint) return;
    colorPoint = open ? { point: currentView().control.point, saving: false, error: '', note: '' } : null;
    renderAtlas();
    const toggle = atBox.querySelector('[data-a="color-edit"]');
    if (!toggle) return;
    if (colorPoint) {
      const first = atBox.querySelector('[data-faction][aria-pressed="true"]') || atBox.querySelector('[data-faction]');
      (first || toggle).scrollIntoView({ block: 'nearest' });
      if (keyboard) (first || toggle).focus({ preventScroll: true });
    } else if (keyboard) toggle.focus({ preventScroll: true });
  }
  /** 고치기 칸에서 한 가지를 고치고 저장한다. run(point, 지금 그림) → 저장됐으면 알릴 말, 못 했으면 false */
  async function landAct(run, keyboard) {
    const editor = colorPoint, area = S.area;
    if (!editor || editor.saving) return;
    editor.saving = true; editor.error = ''; editor.note = '';
    const view = currentView();
    renderAtlas();
    let saved = false;
    try { saved = await run(editor.point, view); }
    catch (error) { console.error('[삼국지 형세도] 지배 세력 저장 실패', error); }
    if (editor !== colorPoint || !S.open || S.mode !== 'log' || S.area !== area || editor.point.chatId !== chatIdNow()) return;
    if (!controlPointIsCurrent(editor.point)) {
      colorPoint = null;
      renderAtlas();
      return;
    }
    editor.saving = false;
    if (saved) editor.note = typeof saved === 'string' ? saved : '고쳤어요.';
    else editor.error = '저장하지 못했어요. 연결과 보고 있는 시점을 확인해 주세요.';
    renderAtlas();
    if (keyboard) (atBox.querySelector('[data-faction][aria-pressed="true"]') || atBox.querySelector('[data-a="color-edit"]'))?.focus({ preventScroll: true });
  }
  /** 고른 곳의 세력을 정한다. choice는 { key, name, hue }, 없으면 되돌리기(이 시점에서 고친 것을 지우거나, 여기부터 바탕으로) */
  function saveColor(choice, keyboard) {
    return landAct(async (point, view) => {
      const control = view.control, tid = landTargetOf(control, S.area), info = LAND.get(tid);
      if (choice) return await setLand(point, tid, choice) && `고쳤어요 — ${landLabel(info)}: ${choice.name}`;
      const mine = control.land.rowsOf(tid).find(r => r.src === 'manual' && r.i === control.land.p);
      if (mine) return await dropLand(point, mine) && `이 시점에서 고친 것을 지웠어요 — ${landLabel(info)}`;
      return await setLand(point, tid, null) && `여기부터 바탕을 따릅니다 — ${landLabel(info)}`;
    }, keyboard);
  }
  /** 지도에서 누른 자리 가까이에 있는(손가락 폭 안) 이 지역의 성 */
  function cityAt(e) {
    const svg = atBox.querySelector('.map svg');
    const m = svg && svg.getScreenCTM && svg.getScreenCTM();
    if (!m || !svg.createSVGPoint || !e.detail) return '';
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const at = pt.matrixTransform(m.inverse()), reach = 26 / (Math.hypot(m.a, m.b) || 1);
    let best = '', bestD = reach;
    for (const g of svg.querySelectorAll('.tm-city[data-c]')) {
      const info = LAND.get('city:' + g.dataset.c);
      if (!info || info.area !== S.area) continue;
      const d = Math.hypot(info.x - at.x, info.y - at.y);
      if (d < bestD) { best = info.tid; bestD = d; }
    }
    return best;
  }
  /** 그 거점의 고치기 칸을 연다(큰 지도의 ‘이력’ 단추, 상세 지도에서 성을 누름) */
  function openLand(tid, keyboard) {
    const info = LAND.get(tid);
    if (!info || S.mode !== 'log') return;
    if (S.area !== info.area) { colorPoint = null; S.area = info.area; at.scrollTop = 0; }
    landTarget = tid;
    if (colorPoint) { colorPoint.error = ''; colorPoint.note = ''; renderAtlas(); }
    else { renderAtlas(); toggleColorEditor(keyboard, true); }
    atBox.querySelector('.tm-area-color')?.scrollIntoView({ block: 'nearest' });
  }
  function openArea(id, e) {
    colorPoint = null;
    landTarget = null;
    S.area = id;
    at.scrollTop = 0;
    renderAtlas();
    if (e.detail === 0) {
      const button = atBox.querySelector('[data-a="color-edit"]') || atBox.querySelector('[data-a="back"]');
      button?.focus({ preventScroll: true });
    } else if (S.mode === 'log') {
      // 확대하면 SVG와 화면 좌표 아래의 지역이 바뀐다. 빠른 두 번째 탭은 처음 고른 지역에 보낸다.
      lastAreaTap = { x: e.clientX, y: e.clientY, time: e.timeStamp, area: id, scroll: at.scrollTop };
    }
  }
  at.addEventListener('pointercancel', () => { lastAreaTap = null; });
  at.addEventListener('toggle', e => { if (e.target.matches?.('details.fixadd')) factForm.open = e.target.open; else if (e.target.matches?.('details[data-fo]')) factOpen[e.target.dataset.fo] = e.target.open; }, true);
  at.addEventListener('input', e => { const k = e.target.dataset?.e; if (k && /^fa-/.test(k)) factForm.vals[k] = e.target.value; });
  at.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.matches?.('.fa input')) { e.preventDefault(); e.target.closest('.fa')?.querySelector('button')?.click(); return; }
    if (e.key === 'Enter' && e.target.matches?.('[data-e="land-name"]')) {
      e.preventDefault();
      atBox.querySelector('[data-a="land-add"]')?.click();
      return;
    }
    const area = e.target.closest('path.tm-area[data-a]');
    if (!area || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    if (!e.repeat) openArea(area.dataset.a, e);
  });
  at.addEventListener('click', e => {
    const t = e.target;
    const previousTap = lastAreaTap;
    lastAreaTap = null;
    if (previousTap && !S.pop && previousTap.area === S.area && previousTap.scroll === at.scrollTop &&
        e.detail > 0 && e.timeStamp - previousTap.time <= 500 &&
        Math.hypot(e.clientX - previousTap.x, e.clientY - previousTap.y) <= 18) {
      toggleColorEditor(false, true);
      return;
    }
    if (S.pop && !t.closest('.tm-pop')) { S.pop = null; renderAtlas(); return; }
    if (t.closest('.tm-popx')) { S.pop = null; renderAtlas(); return; }
    const tok = t.closest('[data-tok]');
    if (tok) { const inp = tok.closest('.tm-tok').querySelector('input'), v = parseInt(inp && inp.value, 10); api.setMaxTokens(Number.isFinite(v) && v > 0 ? v : 0); const again = (S.logErr && S.logErr.mode) || 'update'; S.logErr = null; runLog(again); return; }
    if (t.closest('.tm-tok')) return;
    const fx = t.closest('button[data-fx], button[data-fr], button[data-fk]');
    if (fx) { void factAct(fx.dataset.fx || fx.dataset.fr || fx.dataset.fk, fx.dataset.fk ? 'keep' : fx.dataset.fr ? 'undel' : 'del'); return; }
    const p = t.closest('u[data-p]');
    if (p) { S.pop = p.dataset.p; renderAtlas(); return; }
    const m = t.closest('[data-m]');
    if (m) { colorPoint = null; landTarget = null; if (S.mode !== m.dataset.m) { S.area = null; S.pop = null; at.scrollTop = 0; } S.mode = m.dataset.m; S.edit = false; renderAtlas(); return; }
    const an = t.closest('[data-anchor]');
    if (an) { colorPoint = null; S.T = { ...S.T, anchor: an.dataset.anchor }; S.manual = true; renderAtlas(); return; }
    const faction = t.closest('button[data-faction], button[data-a="color-clear"]');
    if (faction && colorPoint) {
      const key = faction.dataset.faction, choice = key ? currentView().control.choices.find(x => x.key === key) : null;
      if (!key || choice) void saveColor(choice, e.detail === 0);
      return;
    }
    const place = t.closest('button[data-land]');
    if (place && colorPoint) { openLand(place.dataset.land, e.detail === 0); return; }
    const go = t.closest('button[data-go]');
    if (go) { openLand(go.dataset.go, e.detail === 0); return; }
    const hist = t.closest('button[data-row]');
    if (hist && colorPoint) {
      const item = landRows[Number(hist.dataset.row)];
      if (item) void landAct(async (point, view) => {
        const row = item.row, name = view.control.facName(row.key) || row.raw.name || row.key;
        if (item.kind === 'drop') return await dropLand(point, row) && '이력에서 지웠어요.';
        const choice = view.control.choices.find(x => x.key === row.key) || (typeof row.raw.name === 'string' && typeof row.raw.hue === 'string' ? { key: row.key, name: row.raw.name, hue: row.raw.hue } : null);
        return !!choice && await setLand(point, row.tid, choice) && `확정했어요 — ${landLabel(row.info)}: ${name}`;
      }, e.detail === 0);
      return;
    }
    if (t.closest('.land-more') && !t.closest('button')) return;
    const a = t.closest('[data-a]');
    if (a && a.tagName !== 'path') {
      const act = a.dataset.a;
      if (act === 'close') closeAtlas();
      else if (act === 'back') { colorPoint = null; landTarget = null; S.area = null; at.scrollTop = 0; renderAtlas(); }
      else if (act === 'color-edit') toggleColorEditor(e.detail === 0);
      else if (act === 'land-add' && colorPoint) {
        // 목록에 없는 세력: 우두머리 이름을 적으면 그 세력의 색으로 정한다
        const name = String(atBox.querySelector('[data-e="land-name"]')?.value || '').trim();
        const choice = name ? currentView().control.choiceFor(name) : null;
        if (choice) void saveColor(choice, e.detail === 0);
        else { colorPoint.note = ''; colorPoint.error = '세력을 이끄는 사람의 이름을 적어 주세요(예: 유비).'; renderAtlas(); }
      }
      else if (act === 'edit') { colorPoint = null; S.edit = !S.edit; renderAtlas(); }
      else if (act === 'unanchor') { colorPoint = null; S.T = { ...S.T, anchor: null }; S.manual = true; renderAtlas(); }
      else if (act === 'reread') { readScene(); S.edit = false; renderAtlas(); }
      else if (act === 'tolatest') { S.latest = true; S.mesId = lastOk(); S.logErr = null; readScene(); renderAtlas(); }
      else if (act === 'runlog') runLog();
      else if (act === 'relog') runLog('redo');
      else if (/^fa-(?:lord|st|wd|sup)$/.test(act)) void factAdd(act.slice(3));
      else if (act === 'apply') {
        const g = k => { const el = atBox.querySelector(`[data-e="${k}"]`); return el ? el.value : ''; };
        const y = parseInt(g('year'), 10);
        S.T = { ...S.T, year: y >= 150 && y <= 300 ? y : S.T.year, season: g('season') || null, month: null, day: null, here: g('here') || null, anchor: g('anchor') || null, eraKo: y === S.T.year ? S.T.eraKo : '' };
        colorPoint = null; S.manual = true; S.edit = false; renderAtlas();
      }
      return;
    }
    const area = t.closest('path[data-a]');
    if (area) { openArea(area.dataset.a, e); return; }
    const reg = t.closest('[data-r]');
    if (reg && S.area) {
      const r = map.regions[Number(reg.dataset.r)];
      const to = r && map.overview.areas[r.macro]?.id;
      if (to && to !== S.area) openArea(to, e);
      else if (to === S.area && S.mode === 'log') {
        // 성 가까이를 누르면 그 성을, 그 밖의 자리면 지금 고른 곳(처음에는 주 전체)을 고친다
        const city = cityAt(e);
        if (city) openLand(city, false);
        else toggleColorEditor(false, true);
      }
    }
  });
  // (글을 적는 중에는 다시 그리지 않는다: 화면 자판이 열리며 창 크기가 바뀌어도 입력란이 지워지지 않게)
  window.addEventListener('resize', () => { if (S.open && !document.activeElement?.matches?.('#tm-atlas input[type="text"]')) renderAtlas(); });

  /* ───────── 버튼·공통 동작 ───────── */
  /** 메시지의 형세도 단추(圖). ‘…’ 메뉴 안이 아니라 연필(편집) 단추 바로 옆에 둔다 — 한 번에 누를 수 있고, 좁은 화면에서 잘리지 않는다 */
  function addMesButton(textEl) {
    const mes = textEl.closest('.mes');
    if (!mes || !atlas) return;
    const bar = mes.querySelector('.mes_buttons'), edit = bar && bar.querySelector(':scope > .mes_edit');
    let b = mes.querySelector('.tm-mes-btn');
    if (b && (edit ? b.nextElementSibling === edit : true)) return;
    if (b) b.remove();
    b = document.createElement('div');
    b.className = 'mes_button tm-mes-btn interactable';
    b.textContent = '圖';
    b.title = '형세도 (이 메시지 시점)';
    b.setAttribute('role', 'button');
    b.setAttribute('aria-label', '형세도');
    b.tabIndex = 0;
    if (edit) edit.before(b);
    else if (bar) bar.append(b);
    else { const box = mes.querySelector('.extraMesButtons'); if (box) box.prepend(b); }
  }
  /** 메뉴 등록: 채팅 입력칸 왼쪽 햄버거(☰) 메뉴 맨 위. 메뉴가 아직 없으면 생길 때까지 기다린다 (마술봉 메뉴에는 넣지 않는다) */
  function addMenuEntry() {
    if (!atlas) return true;
    const jq = window.jQuery || window.$;
    const opt = document.querySelector('#options .options-content');
    if (opt && !document.getElementById('tm_atlas_opt')) {
      const a = document.createElement('a');
      a.id = 'tm_atlas_opt';
      a.className = 'interactable';
      a.tabIndex = 0;
      a.title = '삼국지 형세도';
      a.innerHTML = '<i class="fa-lg fa-solid fa-map"></i><span>삼국지 형세도</span>';
      a.addEventListener('click', () => { openAtlas(null); try { if (jq) jq('#options').fadeOut(150); } catch {} });
      opt.insertBefore(a, opt.firstChild);
    }
    return !!opt;
  }
  if (!addMenuEntry()) {
    try {
      const obs = new MutationObserver(() => { if (addMenuEntry()) obs.disconnect(); });
      obs.observe(document.body, { childList: true, subtree: true });
      setTimeout(() => obs.disconnect(), 15000);
    } catch {}
    setTimeout(addMenuEntry, 3000);
  }
  // 슬래시 명령: /samguk (형세도 열기)
  try {
    const c = ctx();
    if (atlas && c.SlashCommandParser && c.SlashCommand) c.SlashCommandParser.addCommandObject(c.SlashCommand.fromProps({ name: 'samguk', callback: () => { openAtlas(null); return ''; }, helpString: '삼국지 형세도를 엽니다.' }));
  } catch (e) { console.warn('[삼국지 형세도] 슬래시 명령 등록 실패', e); }
  document.addEventListener('click', e => {
    const t = e.target;
    if (!t || !t.closest) return;
    const sup = t.closest('#chat .tm-un');
    if (sup) { e.preventDefault(); openUtterance(sup); return; }
    const mb = t.closest('.tm-mes-btn');
    if (mb) { openAtlas(mb.closest('.mes')); return; }
    if (panel.classList.contains('show') && !panel.contains(t) && !e.composedPath().includes(panel) && !t.closest('#wx-sheet,.wx-selbtn,#tm-atlas,#tm-ask')) closePanel();
  });
  document.addEventListener('keydown', e => {
    if (document.getElementById('tm-ask')) return; // 확인창이 떠 있을 때는 확인창이 먼저 받는다
    if (e.key === 'Escape') { if (S.pop) { S.pop = null; renderAtlas(); } else if (colorPoint) toggleColorEditor(true, false); else if (S.open) closeAtlas(); else closePanel(); }
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches) {
      if (e.target.matches('#chat .tm-un')) { e.preventDefault(); openUtterance(e.target); }
      else if (e.target.matches('.tm-mes-btn')) { e.preventDefault(); openAtlas(e.target.closest('.mes')); }
    }
  });
  // 채팅을 옮기면 열려 있던 창을 닫고 내용을 비운다. 아직 오지 않은 응답은 요청한 채팅의 것으로만 기억된다
  try {
    const { eventSource, eventTypes } = ctx();
    if (eventTypes.CHAT_CHANGED) eventSource.on(eventTypes.CHAT_CHANGED, () => {
      // 답을 기다리는 요청(logFlights)은 지우지 않는다: 그 채팅에 돌아왔을 때 읽는 중으로 보이고, 같은 분석을 또 부르지 않게 한다
      closePanel(); pBody.innerHTML = ''; cur = null; if (S.open) closeAtlas(); S.logErr = null; S.tabNote = ''; rpOpen = false; inputCache = null;
      // 다른 채팅에 있는 동안 받아 둔 풀이·해설이 있으면, 그 채팅으로 돌아온 지금 메시지에 적어 둔다
      setTimeout(() => { try { flushOwed(); } catch (e) { console.warn('[삼국지 독해] 풀이 저장 실패', e); } }, 0);
      // 다른 채팅에 있는 동안 받아 둔 형세 읽기 결과도, 지도를 다시 열 때까지 미루지 않고 지금 그 채팅의 기록에 적는다
      setTimeout(() => { try { logFlushAll(); } catch (e) { console.warn('[삼국지 형세도] 받아 둔 결과 저장 실패', e); } }, 0);
    });
  } catch {}

  return {
    atlas, decorate, strip, evidence, selectionInfo, frameSelection, selectionKind, openAtlas, closeAtlas, openPassage, openCommentary, addMesButton, closePanel, timeFor, connName, topicPolicies,
    paraCached: (id, ko, orig) => paraHit(bindOf(Number(id)), ko, orig),
    _S: S, _t: { logInput, logGet, logView, alignment, sceneCache, bindOf, cacheGet, prompts, memo, logMem },
  };
}
