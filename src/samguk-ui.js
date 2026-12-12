/* 삼국지 독해·형세도 — 화면
   · 대사 각주 [1][2] → 대사 풀이 창 (쉬운 풀이 · 추가 해설 · 책략 분석)
   · 추가 해설: 메시지 원문 전체를 읽고 인물별 해설 → 질문과 답 → 이 장면의 정책·책략 목록
   · 책략 분석: 내장 자료가 있으면 바로 열고, 없으면 한 번 확인한 뒤 모델이 분석
   · 형세도: 작중 로그 / 정사 / 연의, 큰 지도 → 지역 상세
   작중 로그 자동 갱신은 사용자가 채팅별로 켰을 때만 한다. 결과는 요청을 시작한 채팅·메시지·스와이프에만 붙인다. */

export function initSamguk(api, D, M, pack, lex, O) {
  const { H, CFG } = api;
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
    const score = D.createPairScorer(lex);
    const KL = Math.max(1, ko.text.length), ZL = Math.max(1, c.full.length);
    const link = (A, B, tA, tB, pA, pB, nearA, nearB, sep) => {
      if (!A.length) return [];
      const s11 = (i, j) => score(tA(i), tB(j), pA(i), pB(j));
      const s21 = (i, j) => (nearA(i) ? score(tA(i) + ' ' + tA(i + 1), tB(j), pA(i), pB(j)) : -1);
      const s12 = (i, j) => (nearB(j) ? score(tA(i), tB(j) + tB(j + 1), pA(i), pB(j)) : -1);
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
  /* 응답이 끝까지 왔는지 알아채기: 서버는 ‘한도에 걸려 끊겼다’는 표시를 돌려주지 않는 경우가 많다(생각하는 모델이 특히 그렇다).
     그래서 답 끝에 마침 표시를 적게 하고, 표시가 없으면 글·JSON의 생김새로 끊겼는지 가린다. */
  const END_NOTE = '\n\n답을 모두 쓴 뒤 마지막 줄에 [끝] 이라고만 적는다.';
  const END_RE = /\s*[\[［【]\s*끝\s*[\]］】]\s*$/;
  /** → { text, done } done: 모델이 마침 표시까지 적었는가 */
  let ownCalls = 0; // 독해 요청 중에는 로그 지도의 자동 갱신을 시작하지 않는다.
  async function callModel(sys, prompt, maxTokens, conn, effort) {
    ownCalls++;
    try {
      const reply = await api.ask(sys, prompt + END_NOTE, { maxTokens, profile: conn ? conn.profile : CFG.PROFILE, effort, occupation: sys === LOG_SYS });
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
  const isPlace = s => !!(atlas && (atlas.geo.locateHan(s) || atlas.geo.locate(s)));
  function statusNear(id) {
    const chat = ctx().chat || [];
    for (let i = Math.min(id, chat.length - 1), n = 0; i >= 0 && n < 40; i--, n++) {
      const m = chat[i];
      if (!okMsg(m)) continue; // 일반 RP 글(숨긴 것 포함)의 상태창만 읽는다
      // 독해가 쓰는 상태창(status)에, 날짜를 읽을 때만 상태창으로 치는 꼴(more: 태그 쌍·대괄호 기록·📅 줄)을 더해 읽는다
      const sp = D.splitMessage(m.mes);
      const t = sp.status || sp.more ? D.readTime(pack, sp.status, '', { more: sp.more, isPlace }) : null;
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
            if (!okMsg(m)) continue;
            const sp = D.splitMessage(m.mes);
            if (sp.status || sp.more) { const t = D.readTime(pack, sp.status, '', { more: sp.more }); if (t && t.year && !same(t)) break; }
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
  // mode: 'history'(정사) | 'romance'(연의) | 'log'(작중 로그). mesId: 시점을 읽을 메시지(mes: 열 때 그 자리에 있던 글). T: 지도에 쓰는 시점. read: 상태창에서 읽은 시점(직접 고른 것과 견준다).
  // picks: 직접 고른 시점 — 그 메시지(채팅에 올라와 있는 글 자체)에 붙여 둔다. 메모리에만 두고 채팅에는 저장하지 않는다
  const S = { open: false, mode: 'history', T: null, read: null, picks: new WeakMap(), anchors: {}, shown: 'history', area: null, mesId: 0, mes: null, latest: false, logErr: '', tabNote: '', edit: false, clue: null, pop: null, status: '', readErr: '', pushed: false };
  const emptyT = () => ({ year: null, month: null, day: null, season: null, eraKo: '', anchor: null, here: null, seat: '', src: '' });
  // 시점(연·월·계절)이 같은가. 달이 있으면 계절은 그 달의 계절로 본다(‘시점 바꾸기’ 칸에 보이는 대로). 날·연호는 시점을 고를 때 따라 바뀌는 칸이다
  const TIME_KEYS = ['year', 'month', 'day', 'season', 'eraKo', 'alts'];
  const seasonOf = t => (t.month ? D.seasonOfMonth(t.month) : t.season || null);
  const sameTime = (a, b) => (a.year || null) === (b.year || null) && (a.month || null) === (b.month || null) && seasonOf(a) === seasonOf(b);
  /** 일반 RP 글인가. 사용자와 캐릭터가 주고받은 글이면 숨겨 둔 것도 읽는다: 숨김 표시(is_system) 하나로 가르지 않는다.
   *  시스템이 넣은 글(주석·안내·도움말처럼 종류(extra.type)가 붙은 글, 시스템 이름으로 적힌 숨은 글)은 읽지 않는다. 내레이터(/sys) 글은 이야기의 지문이므로 숨긴 것도 읽는다 */
  const SYS_NAMES = new Set(['SillyTavern System', 'System', 'Note']);
  const okMsg = m => {
    if (!m || typeof m.mes !== 'string' || !m.mes.trim()) return false;
    const type = m.extra && m.extra.type;
    if (type) return type === 'narrator';
    return !(m.is_system && !m.is_user && SYS_NAMES.has(m.name));
  };
  /** 완료된 일반 RP 봇 답변인가(이것 하나가 1턴이다) */
  const isBot = m => okMsg(m) && !m.is_user && !(m.extra && m.extra.type);
  const lastOk = () => { const chat = ctx().chat || []; for (let i = chat.length - 1; i >= 0; i--) if (okMsg(chat[i])) return i; return Math.max(0, chat.length - 1); };

  const tidy = s => String(s || '')
    .replace(/<(choices?|options?|think(?:ing)?|style|script)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/```(?:html|css|js|javascript|xml|svg)\b[\s\S]*?```/gi, '')
    .replace(/!\[[^\]]*\]\([^)]*\)|<img\b[^>]*>/gi, '').trim();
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
  const LOG_MAX = 10000; // 한 번 호출의 최대 출력 토큰
  const logTurns = () => clamp(Math.round(Number(CFG.LOG_TURNS)) || 20, 1, 200);
  /** 메시지 from~upto의 내용(스와이프 포함)이 그대로인지 가리는 서명 */
  const rangeSig = (chat, from, upto) => D.hash53(chat.slice(Math.max(0, from), upto + 1).map(m => (m && typeof m.mes === 'string' ? (m.swipe_id ?? 0) + ':' + m.mes : '')).join('\u0001'));
  /** from~upto의 턴 수(완료된 일반 RP 봇 답변의 수) */
  const turnsIn = (chat, from, upto) => { let n = 0; for (let i = Math.max(0, from); i <= upto && i < chat.length; i++) if (isBot(chat[i])) n++; return n; };
  /** 이 채팅의 마지막 완료 지점. -1이면 아직 읽지 않았다. */
  function scanOf(md, chat) {
    const box = md && md.tm_occupation, last = chat.length - 1;
    if (!box) return { done: -1 };
    const sc = box.scan;
    if (sc && Number.isInteger(sc.done)) {
      let done = sc.done;
      if (sc.anchor && done >= 0) {
        const idx = controlIndices(chat), i = idx.get(sc.anchor);
        if (i != null && i >= 0) done = i;
        // 읽은 곳의 메시지를 찾지 못하면(스와이프·삭제·갈래 복사) 그 앞에 찍어 둔 표시 가운데 남아 있는 가장 뒤의 것으로 자리를 잡는다.
        // 바로 앞(세 글 안)의 표시면 그만큼 뒤까지(끝 글을 스와이프한 경우), 더 떨어진 표시면 그 표시까지만 읽은 것으로 본다(읽지 않은 글을 읽은 것으로 넘기지 않는다)
        else for (const m of arr(sc.marks).slice().reverse()) {
          if (!Array.isArray(m) || !Number.isInteger(m[0]) || m[0] > sc.done) continue;
          const j = m[1] ? idx.get(m[1]) : null;
          if (j != null && j >= 0) { done = sc.done - m[0] <= 3 ? j + (sc.done - m[0]) : j; break; }
        }
      }
      return { done: Math.min(done, last), saved: sc };
    }
    return {done:-1};
  }
  const scanPut = (box, chat, done) => {
    // 표시(marks): 읽은 글 가운데 끝의 40개와, 그 앞은 띄엄띄엄. 읽은 곳의 메시지가 바뀌거나 사라져도 자리를 다시 찾는 데 쓴다
    const ids = [];
    for (let i = 0; i <= done && i < chat.length; i++) if (okMsg(chat[i])) ids.push(i);
    const step = Math.max(10, Math.ceil(ids.length / 30));
    const marks = ids.filter((i, k) => k >= ids.length - 40 || k % step === 0).map(i => [i, controlAnchor(chat[i])]);
    box.scan = { v: 1, done, anchor: done >= 0 && chat[done] ? controlAnchor(chat[done]) : '', t: Date.now(), ...(marks.length && { marks }) };
  };
  /** 읽을 구간을 나눈다: from~upto의 일반 RP 원문을 per턴마다 한 번에 읽는다 → [{ from, upto, ids, turns }] */
  function planChunks(chat, from, upto, per) {
    const out = [];
    let cur = null;
    for (let i = Math.max(0, from); i <= upto && i < chat.length; i++) {
      if (!okMsg(chat[i])) continue;
      if (!cur) cur = { from: i, upto: i, ids: [], turns: 0 };
      cur.ids.push(i);
      cur.upto = i;
      if (isBot(chat[i]) && ++cur.turns >= per) { out.push(cur); cur = null; }
    }
    // 봇 답변 없이 남은 꼬리(사용자 글뿐)는 따로 부르지 않고 앞 구간에 붙인다
    if (cur) { const prev = out[out.length - 1]; if (!cur.turns && prev) { prev.ids.push(...cur.ids); prev.upto = cur.upto; } else out.push(cur); }
    return out;
  }
  const logFlights = new Map();
  /* 다른 탭에서 같은 채팅을 읽는 중인지는 localStorage로만 알 수 있다(탭끼리는 기억을 나누지 않는다).
     채팅 이름은 적지 않고 서명만 적는다. 탭이 닫혀 남은 표시는 10분 뒤 무시한다 */
  // 읽는 중 표시는 요청을 승인한 뒤에만 세우고, 읽는 동안 TAB_BEAT마다 다시 찍는다. TAB_STALE 동안 소식이 없으면(탭이 닫힘) 무시한다
  const TAB_ID = Math.random().toString(36).slice(2), TAB_KEY = 'tm_occupation_reading', TAB_TTL = 10 * 60 * 1000, TAB_STALE = 150 * 1000, TAB_BEAT = 20 * 1000;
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
    if (S.open && S.mode === 'log' && (!!was?.busy !== !!now?.busy || !!was?.done !== !!now?.done)) renderAtlas(true);
  });
  // 이 탭이 닫히면 읽는 중 표시를 거둔다
  window.addEventListener('pagehide', () => { for (const [id, f] of logFlights) if (f.locked) tabMark(id, 'off'); });
  /** 다른 탭의 읽는 중 표시가 낡아 풀리는 때에 맞춰 열린 화면을 다시 그린다(탭이 닫혀 끝내 소식이 오지 않는 경우) */
  let tabTimer = 0;
  function tabWatch(left) {
    clearTimeout(tabTimer);
    tabTimer = setTimeout(() => { if (S.open) renderAtlas(true); }, Math.max(0, left) + 300);
  }
  function buildJob(md, chat, ch, T, blank) {
    const segs = new Map(), rows = [];
    let lastWhen = '', carry = '';
    for (const i of ch.ids) {
      const m = chat[i];
      // 지문·대사는 그대로 싣고, 선택지·생각·그림처럼 본문 밖의 글과 상태창은 뺀다(상태창의 때와 곳은 머리말에 옮겨 적는다)
      let body = '';
      try { body = tidy(D.splitMessage(m.mes).body || ''); } catch {}
      let when = '';
      try {
        const s = statusNear(i);
        if (s && s.t && s.t.year) when = atlas.timeLabel({ ...emptyT(), year: s.t.year, month: s.t.month, season: s.t.season, eraKo: s.t.eraKo || '' }) + (s.t.seat ? ' · ' + s.t.seat : '');
      } catch {}
      // 본문이 없는 글(상태창·추적 태그뿐인 글)은 보내지 않는다: 태그 안의 글은 원문이 아니어서 근거가 될 수 없다. 때와 곳만 다음 글의 머리말로 넘긴다
      if (!body) { if (when) carry = when; continue; }
      when = when || carry;
      carry = '';
      segs.set(i, { text: body, anchor: controlAnchor(m) });
      rows.push(`〈#${i} ${m.is_user ? '사용자' : '상대'} ${m.name || ''}${when && when !== lastWhen ? ` | ${when}` : ''}〉\n${body}`);
      if (when) lastWhen = when;
    }
    const records = blank ? [] : (md.tm_occupation?.records || []);
    const start = timeFor(ch.from).T;
    const stamp = start.year ? start : T && T.year ? T : null;
    const base = stamp ? board.base(atlas.fold('history',stamp)) : new Map();
    const previous = board.state(base, records, ch.from-1);
    const corrections = records.filter(r => r.manual && r.at >= ch.from && r.at <= ch.upto)
      .map(r => `#${r.at} ${board.byId.get(r.ids[0])?.name} → ${r.ruler || '미상'}`);
    const prompt = ['등록 권역 → 거점',board.catalog,'구간 시작 형세',board.digest(previous),
      ...(corrections.length ? ['구간 안의 직접 정정',...corrections] : []),'이번 원문',...rows].join('\n');
    return {segs,prompt};
  }

  const LOG_SYS = O?.SYSTEM;
  let board = null;
  try { if (O && pack.strongholds) board = O.createMap(pack.strongholds); }
  catch (e) { console.warn('[작중 로그] 거점 자료를 읽지 못했어요.', e); }
  const saving = new Set();
  // SillyTavern may return undefined even on an HTTP save failure. Verify the revision
  // from the same chat's header before committing the cursor or spending another call.
  async function verifySave(c,id,revision) {
    const char = c.characters?.[c.characterId];
    if (!c.groupId && !char?.avatar) return; // Temporary chats have no server file.
    if (!c.getRequestHeaders) throw new Error('채팅 저장을 확인할 수 없어요.');
    const body = c.groupId ? {id} : {avatar_url:char.avatar, ch_name:char.name, file_name:id};
    const r = await fetch(c.groupId ? '/api/chats/group/get' : '/api/chats/get', {
      method:'POST', headers:c.getRequestHeaders(), cache:'no-store', body:JSON.stringify(body)
    });
    if (!r.ok || (await r.json())?.[0]?.chat_metadata?.tm_occupation?.revision !== revision)
      throw new Error('서버에서 지도 저장을 확인하지 못했어요. 채팅을 다시 열어 확인해 주세요.');
  }
  const sameChat = p => chatIdNow() === p.chatId && ctx().chatMetadata === p.metadata;
  async function commitMap(point, change) {
    const {metadata:md,chatId} = point;
    if (!chatId || !sameChat(point) || saving.has(chatId)) throw new Error('채팅과 저장 상태를 확인해 주세요.');
    const c = ctx(), prev = md.tm_occupation, save = c.saveMetadata || c.saveChat;
    if (!save) throw new Error('이 채팅에는 저장할 수 없어요.');
    const next = JSON.parse(JSON.stringify(prev || {records:[]}));
    change(next);
    next.revision = Date.now()+'-'+Math.random().toString(36).slice(2);
    saving.add(chatId);
    md.tm_occupation = next;
    try {
      if (await save.call(c) === false) throw new Error('지도를 저장하지 못했어요.');
      await verifySave(c,chatId,next.revision);
    } catch (err) {
      if (md.tm_occupation === next) {
        if (prev === undefined) delete md.tm_occupation;
        else md.tm_occupation = prev;
      }
      throw err;
    } finally { saving.delete(chatId); }
  }
  function mapFailure(e) {
    S.logErr = String(e?.message || e);
    api.notify('error',S.logErr);
  }
  async function landEdit(point,change) {
    if (S.tabNote === point.chatId) return api.notify('warning','다른 탭에서 저장한 지도를 불러오려면 채팅을 다시 열어 주세요.');
    if (logFlights.has(point.chatId) || tabOther(point.chatId)?.busy || saving.has(point.chatId)) return;
    try { await commitMap(point,change); S.logErr = ''; }
    catch(e) { mapFailure(e); }
  }
  async function runScan(mode = 'update', pre = null) {
    const auto = mode === 'auto', full = mode === 'full';
    const chatId = chatIdNow(), c0 = ctx(), md = c0.chatMetadata, chat = c0.chat || [];
    const point = {chatId,metadata:md};
    if (!board || !chatId || !md || saving.has(chatId) || logFlights.has(chatId) || tabOther(chatId)?.busy) return;
    if (S.tabNote === chatId) return api.notify('warning','다른 탭에서 저장한 지도를 불러오려면 채팅을 다시 열어 주세요.');
    if (document.body.dataset.generating) return api.notify('info','답변이 끝나면 읽을 수 있어요.');
    const sc = scanOf(md,chat), upto = auto ? pre.chunk.upto : S.mesId;
    const chunks = auto ? [pre.chunk] : planChunks(chat,full ? 0 : sc.done+1,upto,logTurns());
    if (!chunks.length) {
      if (!full && (upto > sc.done || autoHeld.has(chatId))) {
        await landEdit(point,b => { if (upto > sc.done) scanPut(b,chat,upto); });
        autoHeld.delete(chatId);
      }
      api.notify('info','새로 읽을 원문이 없어요.');
      if (S.open) renderAtlas(true);
      return;
    }
    const flight = {n:0,of:0,locked:false,stop:false};
    logFlights.set(chatId,flight);
    const refresh = () => { if (S.open && S.mode === 'log' && sameChat(point)) renderAtlas(true); };
    const check = ch => {
      if (!sameChat(point)) throw new Error('채팅을 옮겨 읽기를 중단했어요.');
      if (rangeSig(chat,ch.from,ch.upto) !== ch.signature) throw new Error('원문이 바뀌어 읽기를 중단했어요.');
    };
    const getJob = ch => buildJob(md,chat,ch,auto ? null : S.T, false);
    let timer, stored = false, conn = pre?.conn, count = 0, dropped = 0;
    try {
      S.logErr = '';
      const estimates = [];
      for (const ch of chunks) {
        ch.signature = rangeSig(chat,ch.from,ch.upto);
        const job = buildJob(md,chat,ch,auto ? null : S.T,full);
        if (job.segs.size) estimates.push(LOG_SYS + job.prompt + END_NOTE);
      }
      flight.of = estimates.length;
      if (full && !flight.of) return api.notify('info','다시 읽을 본문이 없어요.');
      if (!auto && flight.of) {
        refresh();
        conn = await api.ensureConn({title:full ? '전체 재분석' : sc.done >= 0 ? '작중 로그 갱신' : '작중 로그 처음 읽기',
          tier:'hi', profileOnly:true,
          note:[...(full ? ['현재 지도와 직접 정정을 백업하고 처음부터 읽어요. 선택한 시점 이후의 기록도 초기화돼요.'] : []),
            '숨겨 둔 RP 원문도 포함해요.'],
          est:{calls:flight.of,text:estimates.join('\n'),max:LOG_MAX,each:flight.of>1,
            rows:[['메시지 범위',`#${chunks[0].from}~#${upto} · ${chunks.reduce((n,ch)=>n+ch.turns,0)}턴`]]}});
        if (!conn.ok) { if (api.profiles().length) api.notify('info','취소했어요. 모델을 부르지 않았습니다.'); return; }
        if (!conn.profile) throw new Error('정밀 프로필을 지정해 주세요.');
        if (tabOther(chatId)?.busy || !sameChat(point)) return;
      }
      flight.locked = true;
      tabMark(chatId,'on');
      timer = setInterval(() => tabMark(chatId,'on'),TAB_BEAT);
      check(chunks[0]);
      if (full) {
        // Save a durable backup first. Even the first model or save failure leaves the old map visible.
        await commitMap(point,b => { b.backup = {records:b.records,scan:b.scan}; });
      }
      for (const [i,ch] of chunks.entries()) {
        if (flight.stop) break;
        check(ch);
        const job = full && !i ? buildJob(md,chat,ch,S.T,true) : getJob(ch);
        let accepted = [];
        if (job.segs.size) {
          if (++flight.n > flight.of) throw new Error('호출 횟수가 달라져 중단했어요.');
          refresh();
          const {text} = await callModel(LOG_SYS,job.prompt,LOG_MAX,conn);
          check(ch);
          const events = O.parse(text);
          accepted = events.map(e=>board.event(e,job.segs)).filter(Boolean);
          dropped += events.length - accepted.length;
        }
        await commitMap(point,b => {
          if (full && !i) b.records = [];
          board.append(b.records,accepted,id => {
            const t = timeFor(id).T;
            const stamp = t.year ? t : (!auto && S.T?.year ? S.T : null);
            return stamp ? board.base(atlas.fold('history',stamp)) : new Map();
          });
          scanPut(b,chat,i === chunks.length-1 ? upto : ch.upto);
          b.last = {n:count+accepted.length,dropped};
        });
        count += accepted.length;
        stored = true;
        autoHeld.delete(chatId);
        refresh();
      }
      api.notify('info',flight.stop ? '완료된 구간까지 저장했어요.' : `형세도 저장 완료 · 사건 ${count}건${dropped ? ' · 제외 '+dropped+'건' : ''}`);
    } catch(e) {
      autoHeld.add(chatId);
      const done = md.tm_occupation?.scan?.done;
      const msg = `형세도 읽기 중단 · ${done == null ? '새로 저장한 구간이 없어요.' : '#'+done+'까지 저장됨'} ${e.message || e}`;
      if (sameChat(point)) mapFailure(new Error(msg));
      else api.notify('warning',msg);
    } finally {
      clearInterval(timer);
      if (flight.locked) tabMark(chatId,stored ? 'done' : 'off');
      logFlights.delete(chatId);
      refresh();
    }
  }

  let selected = null, reference = false;
  const clearZone = () => { selected = null; reference = false; };
  const baseColor = n => {
    if (!n) return '#505857';
    const hue = D.factionOf(n).def?.hue;
    if (hue === 'orange') return '#89683a';
    if (hue) return hueColor(hue);
    let seed = 0;
    for (const c of n) seed = (seed * 31 + c.codePointAt(0)) % 360;
    return `hsl(${seed} 34% 41%)`;
  };
  function occupationPalette(names) {
    // 원담·원상처럼 같은 집안의 두 이름도 분할 구획에서는 구분해야 한다.
    const colors = new Map(), used = new Set();
    const ranked = [...names].map(n=>[n,D.factionOf(n).def?.names[0]===n ? 0 : 1]);
    for (const [n] of ranked.sort(([a,x],[b,y])=>x-y || a.localeCompare(b,'ko'))) {
      let color = baseColor(n);
      if (used.has(color)) {
        let hue = parseInt(D.hash53(n),36)%360;
        do {
          color = `hsl(${hue} 40% 55%)`;
          hue += 137;
        } while (used.has(color));
      }
      colors.set(n,color);
      used.add(color);
    }
    return n=>colors.get(n) || baseColor(n);
  }
  const action = (key, label, disabled=false, style='') =>
    `<button type="button" data-occ="${key}" class="${style}"${disabled ? ' disabled' : ''}>${label}</button>`;
  function mapControls(box, busy, flight) {
    const au = autoOf(box), done = scanOf(ctx().chatMetadata,ctx().chat || []).done;
    const n = au?.on ? au.n : logTurns(), held = au?.on && autoHeld.has(chatIdNow());
    return `<div class="oc-controls">
      <div class="oc-row"><span>${done < 0 ? '아직 읽지 않음' : '#'+done+'까지 읽음'}${au?.on ? ' · 자동 '+n+'턴' : ''}</span>
      ${busy ? (flight?.locked ? action('stop',flight.stop ? '중단 중…' : '이 구간 뒤 중단',flight.stop) : '읽는 중…')
        : action('update',done < 0 ? '처음 읽기' : '갱신',false,'oc-primary')+action('full','재분석')}</div>
      ${held ? '<p>자동 갱신을 멈췄어요. 갱신을 눌러 다시 시작하세요.</p>' : ''}
      <details><summary>읽기 설정${box.backup ? ' · 백업' : ''}</summary>
        <p>숨긴 RP도 포함해요. 갱신은 안 읽은 글부터, 재분석은 처음부터 읽어요.</p>
        <div class="oc-row"><label>한 번에 <input type="number" min="1" max="200" inputmode="numeric" data-interval value="${n}">턴</label>
        ${action('interval','적용',busy)}${action('auto',au?.on ? '자동 갱신 끄기' : '자동 갱신 켜기',busy)}</div>
        ${box.backup ? action('restore','재분석 전으로 되돌리기',busy) : ''}
      </details></div>`;
  }
  function zoneMap(region,groups,cells,chipColor) {
    const shapes = [], labels = [], defs = [];
    const paintByZone = new Map();
    for (const g of groups) {
      const colors = g.owners.map(chipColor);
      const cuts = M.occupationCuts(g.zones,colors.length);
      const paint = M.occupationPaint('oc-color-'+g.zones[0].id,{colors,cuts,hatch:g.hatch},360);
      defs.push(paint.defs);
      for (const z of g.zones) paintByZone.set(z.id,{group:g,fill:paint.fill});
    }
    let outline = '';
    for (const z of region.zones) {
      const c = cells.get(z.id), on = selected === z.id;
      const {group,fill} = paintByZone.get(z.id);
      const desc = z.name+' · '+group.owners.map(n=>n ? (c.stripes.includes(n) ? '일부 ' : '')+n : '미상').join(' · ');
      const id = 'oc-cell-'+z.id;
      shapes.push(`<g data-zone="${z.id}" role="button" tabindex="0" aria-label="${H(desc)}" aria-pressed="${on}" fill="${fill}"
        stroke-linejoin="round" stroke="#d7cd99" stroke-width=".95"><polygon id="${id}" points="${z.contour || z.points}"/></g>`);
      if (on) outline = `<use href="#${id}" fill="none" stroke="#fff5ca" stroke-width="3.5" stroke-linejoin="round"/>`;
      const name = z.name.split('(')[0];
      const size = name.length > 3 ? 11.5 : name.length === 3 ? 13.5 : 15;
      // A symbolic split says nothing about which city each ruler holds.
      const caption = group.partial ? '' : short(c.owner,4);
      const y = z.y+(caption ? -2 : 5);
      labels.push(`<circle cx="${z.x-size*name.length/2-2}" cy="${y-5}" r="2.55" fill="#fff2cf" stroke="#10150d" stroke-width="1"/>
        <text x="${z.x+3}" y="${y}" font-size="${size}">${H(name)}</text>`);
      if (caption) labels.push(`<text x="${z.x}" y="${z.y+14}" font-size="${caption.length>=4 ? 10.5 : 12.5}" class="oc-owner">${H(caption)}</text>`);
    }
    const context = M.detailContext(map,region);
    return `<svg viewBox="0 0 360 ${region.height}" role="group" aria-label="${H(region.id)} 거점" class="oc-zones">
      <defs>${defs.join('')}</defs>${context.land}${shapes.join('')}${context.rivers}<g pointer-events="none">${outline}${labels.join('')}</g></svg>`;
  }
  function occupationHtml(view,area,W) {
    if (!board) return '<div class="empty">거점 자료를 불러오지 못했어요.</div>';
    const md = ctx().chatMetadata, id = chatIdNow(), box = md?.tm_occupation || {};
    const flight = logFlights.get(id), other = tabOther(id);
    if (other?.busy) tabWatch(other.left);
    const busy = !!flight || !!other?.busy;
    const history = board.base(view), cells = board.state(history,box.records || [],S.mesId);
    let h = '<div class="oc">';
    if (S.logErr) h += `<p role="alert">${H(S.logErr)}</p>`;
    if (flight?.locked) h += `<p role="status">읽는 중… ${flight.n} / ${flight.of}</p>`;
    if (other?.busy) h += '<p>다른 탭에서 읽는 중…</p>';
    else if (S.tabNote === id) h += '<p>다른 탭에서 저장했어요. 채팅을 다시 열어 주세요.</p>';
    const names = new Set(), byArea = new Map();
    for (const region of pack.strongholds.areas) {
      const groups = M.occupationGroups(region,cells);
      byArea.set(region.id,groups);
      for (const g of groups) for (const n of g.owners) if (n) names.add(n);
    }
    const chipColor = occupationPalette(names);
    const swatch = n => `<i style="background:${chipColor(n)}"></i>${H(n || '미상')}`;
    const partKey = (n,hatch) => hatch
      ? `<span><i class="oc-sample" style="--line:${M.hatchInk(chipColor(n))}"></i>${H(n)} 일부 점령</span>`
      : `<span>${swatch(n)}</span>`;
    if (!area) {
      const ov = {areas:{},here:view.ov.here,occupation:{},factions:Object.create(null)};
      for (const a of pack.strongholds.areas) {
        const groups = byArea.get(a.id);
        // Keep western rulers on the left, even when the source catalog is sorted by name.
        const centers = new Map();
        for (const g of groups) for (const name of g.owners) {
          const entry = centers.get(name) || {sum:0,count:0};
          for (const zone of g.zones) entry.sum += zone.x;
          entry.count+=g.zones.length;
          centers.set(name,entry);
        }
        const owners = [...centers].sort(([,p],[,q])=>p.sum/p.count-q.sum/q.count).map(([name])=>name);
        const known = owners.filter(Boolean);
        const hatch = known.length===1 && groups.some(g=>g.hatch);
        const colors = (hatch ? known : owners).map(chipColor);
        ov.occupation[a.id] = {colors,cuts:a.cuts?.[colors.length],hatch};
        ov.areas[a.id] = known.map(name => ({f:name, name:short(name,4)}));
        for (const name of known) ov.factions[name] = {name,color:chipColor(name)};
      }
      const hasHatch = Object.values(ov.occupation).some(p=>p.hatch);
      h += `<div class="map">${M.renderOverview(map,ov,{k:W/map.overview.w,ts:1,idp:'ocov'})}</div>
        <div class="hint">지역을 눌러 거점 보기${hasHatch ? ' · 빗금은 해당 세력의 일부 점령' : ''}</div>
        <div class="oc-list">${[...names,''].map(n=>`<span>${swatch(n)}</span>`).join('')}${view.ov.here?'<span><i class="oc-here"></i>현재 위치</span>':''}</div>`;
    } else {
      const region = board.regions.get(area.id), z = board.byId.get(selected);
      const groups = byArea.get(area.id);
      h += zoneMap(region,groups,cells,chipColor);
      const partial = new Set();
      for (const g of groups) if (g.partial) for (const n of g.owners) partial.add(partKey(n,g.hatch));
      if (partial.size) h += `<div class="oc-list">${[...partial].join('')}</div>`;
      if (z && z.area === area.id) {
        const c = cells.get(z.id), group = groups.find(g=>g.zones.some(v=>v.id===z.id));
        if (c.owner) names.add(c.owner);
        for (const f of Object.values(view.factions)) if (f.name) names.add(f.name);
        h += `<div class="oc-pick"><div class="oc-row" aria-live="polite"><b>${H(z.name)} <small>${H(z.names[0])}</small></b>
          ${group.owners.map(n=>partKey(n,group.hatch)).join('')}${action('ref','참고')}</div>
          ${group.partial && group.zones.length>1 ? '<p>색은 일대의 형세를 나타내요. 이 거점의 점령자는 확정되지 않았어요.</p>' : ''}
          <p>세력을 누르면 #${S.mesId}부터 이 거점 전체를 해당 세력으로 바꿔요.</p>
          <div class="oc-list">${[...names,''].map(n=>`<button type="button" data-owner="${H(n)}" aria-pressed="${!group.partial && n===c.owner}"${busy?' disabled':''}>${swatch(n)}</button>`).join('')}</div>
          <div class="oc-row"><input data-custom maxlength="20" placeholder="다른 수장 또는 국호" aria-label="다른 수장 또는 국호">${action('assign','직접 지정',busy)}</div></div>`;
        if (reference) {
          const romance = board.base(atlas.fold('romance',S.T));
          h += `<div class="oc-shade"><section class="oc-ref" role="dialog" aria-modal="true" aria-label="참고"><div class="oc-row"><b>${H(z.name)} · 참고</b>${action('ref','닫기')}</div>
            <p>${H(atlas.timeLabel(S.T))}</p>
            <div class="oc-row">정사<span>${swatch(history.get(z.id))}</span></div>
            <div class="oc-row">연의<span>${swatch(romance.get(z.id))}</span></div></section></div>`;
        }
      } else h += '<div class="hint">거점을 눌러 점령자를 확인하거나 바꿔 보세요.</div>';
    }
    return h+mapControls(box,busy,flight)+'</div>';
  }
  async function mapAction(t) {
    if (reference) {
      if (t.closest('[data-occ="ref"]') || t.matches('.oc-shade')) { reference=false; renderAtlas(true); atBox.querySelector('[data-occ="ref"]')?.focus({preventScroll:true}); }
      return;
    }
    const zone = t.closest('[data-zone]')?.dataset.zone, act = t.closest('[data-occ]')?.dataset.occ;
    if (zone) {
      selected = zone; renderAtlas(true);
      atBox.querySelector('.oc-pick .oc-row')?.scrollIntoView({block:'nearest'});
      return;
    }
    const point = {metadata:ctx().chatMetadata,chatId:chatIdNow()};
    if (act === 'ref') { reference = true; renderAtlas(true); atBox.querySelector('.oc-ref button')?.focus({preventScroll:true}); return; }
    if (!point.chatId || !point.metadata) return api.notify('warning','저장할 채팅을 먼저 열어 주세요.');
    if (act === 'stop') { const f=logFlights.get(point.chatId); if (f) f.stop = true; renderAtlas(true); return; }
    if (act === 'update' || act === 'full') return runScan(act);
    const au = autoOf(point.metadata.tm_occupation);
    const n = clamp(Math.round(Number(atBox.querySelector('[data-interval]')?.value)) || logTurns(),1,200);
    if (act === 'auto') return autoSet(!au?.on,n);
    if (act === 'interval') {
      if (au?.on) return autoSet(true,n);
      CFG.LOG_TURNS = n;
      api.saveCfg();
      api.notify('info',`한 번에 ${n}턴씩 읽어요.`);
      return;
    }
    if (act === 'restore') {
      if (!window.confirm('현재 지도 대신 재분석 전의 지도를 불러올까요?')) return;
      await landEdit(point,b => {
        if (!b.backup) return;
        const last = {records:b.records,scan:b.scan};
        Object.assign(b,{records:b.backup.records,scan:b.backup.scan,backup:last});
        delete b.last;
      });
    } else {
      const choice = t.closest('[data-owner]');
      if (!selected || (!choice && act !== 'assign')) return;
      const name = choice ? choice.dataset.owner : O.clean(atBox.querySelector('[data-custom]')?.value);
      if (!choice && !name) return api.notify('warning','수장이나 국호를 입력해 주세요.');
      const at = S.mesId, zoneId = selected;
      await landEdit(point,b => {
        b.records = b.records.filter(r => !(r.manual && r.at===at && r.ids[0]===zoneId));
        b.records.push({type:'점령',ruler:name === '미상' ? '' : name,at,ids:[zoneId],manual:true});
      });
    }
    if (S.open && S.mode === 'log' && sameChat(point)) renderAtlas(true);
  }
  const autoOf = box => { const au = box && box.auto; return au && typeof au === 'object' && au.chat === chatIdNow() ? au : null; };
  const autoNoted = new Set(), autoHeld = new Set(); // autoHeld: 이번에 켠 뒤로 자동 갱신이 실패한 채팅(저장하지 못한 경우에도 다시 부르지 않는다)
  let autoTimer = 0;
  function autoCheck() {
    try {
      const c = ctx(), md = c.chatMetadata, chat = c.chat || [], box = md && md.tm_occupation, au = autoOf(box), chatId = chatIdNow();
      if (!CFG.ON || !CFG.SAM || !board || !atlas || !au || !au.on || au.hold || !chatId || autoHeld.has(chatId) || logFlights.has(chatId) || ownCalls > 0 || document.body.dataset.generating) return;
      // 다른 탭이 이 채팅을 읽는 중이거나 방금 읽었으면(이 탭의 기록에는 그 결과가 없다) 부르지 않는다
      if (S.tabNote === chatId || tabOther(chatId)?.busy) return;
      const per = clamp(Math.round(Number(au.n)) || logTurns(), 1, 200), sc = scanOf(md, chat), last = lastOk();
      if (turnsIn(chat, sc.done + 1, last) < per) return;
      const say = msg => { const k = chatId + '\u0001' + msg; if (autoNoted.has(k)) return; autoNoted.add(k); try { toastr.info(msg); } catch {} };
      // 동의한 연결이 그대로일 때에만 부른다(다른 연결이나 본 RP 모델로 넘기지 않는다)
      if (!au.conn || au.conn !== api.hiProfile()) { au.on = false; (c.saveMetadataDebounced || c.saveMetadata || (() => {})).call(c); say('정밀 프로필이 바뀌어 형세도 자동 갱신을 껐어요.'); return; }
      const chunks = planChunks(chat, sc.done + 1, last, per), full = chunks.filter(ch => ch.turns >= per);
      if (full.length >= 2) { say(`형세도 자동 갱신이 밀렸어요(${full.length}회분). 형세도에서 갱신해 주세요.`); return; }
      if (!timeFor(full[0].upto).T.year) { say('시점을 읽지 못해 형세도 자동 갱신을 건너뛰었어요.'); return; }
      void runScan('auto', { chunk: full[0], per, conn: { ok: true, profile: au.conn } });
    } catch (e) { console.warn('[삼국지 형세도] 자동 갱신 확인 실패', e); }
  }
  const autoSoon = () => {
    clearTimeout(autoTimer);
    autoTimer = setTimeout(() => {
      if (S.open && S.mode === 'log' && S.latest && S.mesId !== lastOk() && !S.edit && !reference) {
        S.mesId = lastOk();
        readPickedScene();
        renderAtlas(true);
      }
      autoCheck();
    },1200);
  };
  /** 자동 갱신을 켜거나(동의를 받는다) 끈다. n: 턴 수 */
  async function autoSet(on, n) {
    const point = { chatId: chatIdNow(), metadata: ctx().chatMetadata };
    if (!point.metadata || !point.chatId || !board) return;
    const per = clamp(Math.round(Number(n)) || logTurns(), 1, 200);
    const cur = autoOf(point.metadata.tm_occupation);
    if (!on) {
      if (cur?.on) await landEdit(point, box => { box.auto.on = false; });
      if (S.open) renderAtlas(true);
      return;
    }
    // 켤 때 알린다: 실제 연결, 주기, 한 번에 보내는 범위와 어림 토큰. 승인해야 켜진다
    const chat = ctx().chat || [], last = lastOk();
    let from = last, turns = 0;
    for (; from > 0 && turns < per; from--) if (isBot(chat[from])) turns++;
    const sample = planChunks(chat, Math.max(0, from), last, per)[0];
    const T = (() => { try { return timeFor(last).T; } catch { return emptyT(); } })();
    const text = sample ? LOG_SYS + buildJob(point.metadata, chat, sample, T && T.year ? T : S.T || emptyT(), false).prompt + END_NOTE : '';
    const conn = await api.ensureConn({ title: '형세도 자동 갱신', tier: 'hi', profileOnly:true, ...(cur && cur.on ? { head: '자동 갱신 주기를 바꿀까요?', go: '바꾸기', ask: '바꾸시겠습니까?' } : { head: '자동 갱신을 켤까요?', go: '켜기', ask: '켜시겠습니까?' }),
      est: { calls: 1, per: `봇 답변 ${per}턴마다`, text, max: LOG_MAX, each: true, rows: [['보내는 글', `그 ${per}턴의 RP 원문`]] },
      note: ['이 채팅에서만 켜져요. 꺼 두면 스스로 요청하지 않아요.', '숨긴 RP 글도 원문으로 보내요.', '최근 분량으로 어림한 값이에요.'] });
    if (!conn.ok) { if (S.open) renderAtlas(true); return; }
    if (!conn.profile || conn.profile !== api.hiProfile()) { try { toastr.warning('자동 갱신은 정밀 프로필을 저장해 두어야 켤 수 있어요.'); } catch {} if (S.open) renderAtlas(true); return; }
    if (point.chatId !== chatIdNow() || point.metadata !== ctx().chatMetadata) return;
    if (CFG.LOG_TURNS !== per) { CFG.LOG_TURNS = per; api.saveCfg(); }
    autoHeld.delete(point.chatId);
    await landEdit(point, box => { box.auto = { on:true, n:per, conn:conn.profile, chat:point.chatId, t:Date.now() }; });
    if (S.open) renderAtlas(true);
  }
  try {
    const { eventSource, eventTypes } = ctx();
    for (const k of ['GENERATION_ENDED', 'CHARACTER_MESSAGE_RENDERED']) if (eventTypes[k]) eventSource.on(eventTypes[k], autoSoon);
    if (eventTypes.MESSAGE_DELETED) eventSource.on(eventTypes.MESSAGE_DELETED, () => {
      if (!S.open || S.mode !== 'log') return;
      S.mesId = Math.min(S.mesId,lastOk());
      readPickedScene();
      renderAtlas(true);
    });
  } catch {}

  /** 보는 형세: 고른 탭(정사·연의)의 자료를 보는 시점까지 접은 것. 내장 자료만 쓴다(모델을 부르지 않고, 채팅에 저장된 값도 읽지 않는다) */
  function currentView() {
    const v = atlas.fold(S.mode === 'romance' ? 'romance' : 'history', S.T);
    v.card = a => atlas.areaCard(v, a);
    v.person = n => atlas.personInfo(v, n);
    return v;
  }
  const eun = s => { const c = String(s).charCodeAt(String(s).length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? '은' : '는'; };
  const dot = (view, f) => (f && view.factions[f] ? `<i style="background:${hueColor(view.factions[f].hue)}"></i>` : '');
  const pu = (view, n, f) => `${dot(view, f)}<u data-p="${H(n)}">${H(n)}</u>`;
  function cardHtml(view, a, areaMeta) {
    const card = view.card(a);
    const hereTag = view.ov.here === a ? '<span class="here">현재 위치</span>' : '';
    let h = `<div class="ttl"><span>${H(areaMeta.id.replace(/\(.*\)/, ''))}</span><em>${H(areaMeta.hanja)} · ${areaMeta.regions.length}군국</em>${hereTag}</div>`;
    const co = (list, wrap = true) => (list && list.length ? `<span class="ar">→</span><span class="co">${wrap ? '협력 ' : ''}${list.map(c => `<u data-p="${H(c.name)}">${H(c.name)}</u>${c.role ? ` <small>${H(short(c.role, 30))}</small>` : ''}`).join(', ')}</span>` : '');
    // 지금 임금과 그 기록의 주인이 다르면(230년의 조예와 200년 조조의 기록) 누구 때의 기록인지 밝힌다
    const older = o => !!(o.head && o.orig && o.when && o.orig !== o.head.name && (o.orig !== o.name || o.inherited));
    const yr = o => (o.when ? ` <small>${o.when}년 ${older(o) ? H(o.orig) + ' 때 ' : ''}기록</small>` : '');
    // 나라 이름으로 묶인 땅은 그 시점의 임금을 함께 적는다(죽은 사람을 실세로 적지 않는다)
    const hd = o => (o.head ? ` <span class="hd">${H(o.head.title)} <u data-p="${H(o.head.name)}">${H(o.head.name)}</u></span>` : '');
    const row = (k, v, c = '') => `<div class="rel"><span class="k">${k}</span><span class="v">${v}</span>${c}</div>`;
    let any = false;
    if (card) card.blocks.forEach(b => {
      const inner = [];
      b.officers.forEach(o => inner.push(row('관리', `${pu(view, o.name, o.f)}${o.title ? ` <small>${H(short(o.title, 34))}</small>` : ''}${yr(o)}`, co(o.coop))));
      b.deFacto.forEach(o => inner.push(row('실세', `${pu(view, o.name, o.f)}${hd(o)}${o.where ? ` <small>${H(o.where)}</small>` : ''}${yr(o)}`, co(o.coop))));
      b.stationed.forEach(o => inner.push(row('주둔', `${pu(view, o.name, o.f)}${o.where ? ` <small>${H(short(o.where, 24))}</small>` : ''}${o.why ? `<div class="why">${H(short(o.why, 90))}</div>` : ''}`)));
      b.coop.forEach(c => inner.push(row('협력', `<u data-p="${H(c.a)}">${H(c.a)}</u> <span class="ar">→</span> <u data-p="${H(c.b)}">${H(c.b)}</u>${c.role ? ` <small>${H(short(c.role, 40))}</small>` : ''}`)));
      b.support.forEach(s => inner.push(row('지지', `${H(short(s.who, 30))} <span class="ar">→</span> <u data-p="${H(s.whom)}">${H(s.whom)}</u>${s.note ? `<div class="why">${H(short(s.note, 90))}</div>` : ''}`)));
      if (!inner.length) return;
      any = true;
      h += (b.place && card.blocks.length > 1 ? `<div class="plc">${H(b.place)}</div>` : '') + inner.join('');
    });
    if (!any) h += '<div class="none">이 시점의 이 지역 기록이 자료집에 없어요. 지도에서는 회색으로 둡니다.</div>';
    if (card) {
      card.lost.forEach(l => { h += `<div class="note">지난 기록: ${H(l.name)} (${l.when ? l.when + '년' : l.chapter ? '제' + l.chapter + '회' : ''} ${H(l.what || '')}) — 그 뒤 세력이 사라져 지금 주인으로 보지 않음.</div>`; });
      const old = card.blocks.flatMap(b => b.deFacto).find(older);
      if (old) h += `<div class="note">이 지역의 마지막 기록은 ${old.when}년 ${H(old.orig)} 때의 것이에요. ` +
        (old.inherited ? `그 뒤 ${H(old.orig)}의 땅을 ${H(old.name)}(${H(old.head.title)} ${H(old.head.name)}) 쪽이 이어받은 것으로 봅니다.` : `그 뒤 주인이 바뀐 기록이 자료집에 없어 ${H(old.name)}(${H(old.head.title)} ${H(old.head.name)}) 쪽이 이어 가진 것으로 봅니다.`) +
        ` 아래 메모와 근거도 ${H(old.orig)} 때의 것입니다.</div>`;
      if (card.notes.length) h += `<div class="note">${card.notes.map(H).join(' · ')}</div>`;
      if (card.basis) h += `<div class="note">기준: ${H(card.basis)}</div>`;
      if (card.sources.length) h += `<div class="srcs">근거 ${srcHtml(card.sources)}</div>`;
    }
    return h;
  }
  function popHtml(view, name) {
    const p = view.person(name);
    const li = x => `<li><b>${H(x.name)}</b>${x.role ? ` <small>${H(short(x.role, 40))}</small>` : ''}${x.when ? ` <small>(${x.when}년 ${H(short(x.ev || '', 16))})</small>` : ''}${x.note ? `<div>${H(short(x.note, 110))}</div>` : ''}</li>`;
    let h = `<div class="tm-poph"><b>${H(name)}</b><small>${view.track === 'romance' ? '연의 기준' : '정사 기준'} · ${H(view.label)}</small><button type="button" class="tm-popx" aria-label="닫기">✕</button></div>`;
    if (p && p.dead) return h + `<div class="note dead">${H(name)}${eun(name)} 이 시점에는 이미 세상을 떠났어요${view.track === 'history' && p.deadYear ? ` (${p.deadYear}년)` : ''}. 그래서 휘하·지지 세력을 지금 것으로 보이지 않습니다.</div>`;
    if (!p || (!p.subs.length && !p.backers.length && !p.coop.length && !p.lord)) return h + '<div class="none">이 시점까지의 기록에서 확인되는 휘하·지지 세력이 자료집에 없어요.</div>';
    if (p.lord) h += `<div class="lab">지금 따르는 주군</div><ul><li><b>${H(p.lord)}</b></li></ul>`;
    if (p.subs.length) h += `<div class="lab">휘하</div><ul>${p.subs.map(li).join('')}</ul>`;
    if (p.backers.length) h += `<div class="lab">지지한 세력</div><ul>${p.backers.map(li).join('')}</ul>`;
    if (p.coop.length) h += `<div class="lab">협력</div><ul>${p.coop.map(li).join('')}</ul>`;
    if (p.when) h += `<div class="note">기준 시점: ${H(p.when)}${p.old ? ' — 몇 해 전 기록이라 그 뒤의 변동은 사건 기록(연도 표시)을 함께 보세요.' : ''}</div>`;
    h += '<div class="note">고른 시점까지 일어난 사건만 반영했어요.</div>';
    if (p.sources && p.sources.length) h += `<div class="srcs">근거 ${srcHtml(p.sources)}</div>`;
    return h;
  }
  const barHtml = areaMeta => `<div class="bar">${areaMeta ? '<button type="button" class="back" data-a="back">‹ 전체 지도</button>' : ''}<span class="t">${areaMeta ? `${H(areaMeta.id.replace(/\(.*\)/, ''))}<small>${H(areaMeta.hanja)}</small>` : '형세도'}</span><button type="button" class="x" data-a="close" aria-label="닫기">✕</button></div>`;
  // ‘시점 바꾸기’의 칸. 달을 고르면 계절은 그 달로 정해진다(계절 칸은 잠근다)
  const DRAFT_KEYS = ['year', 'month', 'season', 'here', 'anchor'];
  function syncSeason() {
    const mEl = atBox.querySelector('[data-e="month"]'), s = atBox.querySelector('[data-e="season"]'), mo = mEl ? parseInt(mEl.value, 10) : 0;
    if (!s) return;
    if (mo) s.value = D.seasonOfMonth(mo);
    s.disabled = !!mo;
  }
  /** 그리다 오류가 나도 빈 화면으로 두지 않는다: 닫기 단추와 오류 글귀를 보여 준다.
   *  keep: 시점은 그대로인 채 다시 그린다(창 크기 변화·탭 전환·낱말 풀이·지역 이동). ‘시점 바꾸기’에 적어 두고 아직 적용하지 않은 값을 남긴다 */
  function renderAtlas(keep) {
    if (!S.open) return;
    try { drawAtlas(keep === true); }
    catch (e) {
      console.error('[삼국지 형세도]', e);
      atBox.innerHTML = barHtml(null) + `<div class="empty"><b>형세도를 그리지 못했어요.</b><br>아래 글귀를 제작자에게 알려 주시면 고칠 수 있어요.<br><small>${H(String((e && (e.stack || e.message)) || e).slice(0, 500))}</small></div>`;
    }
  }
  function drawAtlas(keep) {
    const W = Math.min(560, at.clientWidth || window.innerWidth || 360);
    const T = S.T || emptyT(), areas = map.overview.areas;
    let view = null, err = '';
    try { view = currentView(); } catch (e) { console.error('[삼국지 형세도]', e); err = String(e && e.message || e); }
    const areaMeta = S.area ? areas.find(a => a.id === S.area) : null;
    let h = barHtml(areaMeta);
    h += '<div class="seg3" role="group" aria-label="자료">' + [['log', '작중 로그'], ['history', '정사'], ['romance', '연의']].map(([k, n]) => `<button type="button" data-m="${k}" aria-pressed="${S.mode === k}"${S.mode === k ? ' class="on"' : ''}>${n}</button>`).join('') + '</div>';
    // 시점: 세 지도 모두 같은 시점을 쓴다(상태창에서 읽은 것, 또는 직접 고른 것)
    const chips = [], R = S.read || emptyT(), tl = H(T.year ? atlas.timeLabel(T) : '시점 미상');
    // 직접 고른 시점이면(상태창에서 읽은 것과 다르면) 표시하고, ✕로 상태창의 시점으로 되돌린다
    const picked = !!T.year && !sameTime(T, R);
    chips.push(picked ? `<span class="chip on">${tl} <small>직접 고름</small><button type="button" data-a="reread" aria-label="상태창의 시점으로 되돌리기">✕</button></span>` : `<span class="chip">${tl}</span>`);
    if (S.mode === 'log') chips.push('<span class="chip">메시지 #'+S.mesId+'</span>');
    if (view && view.anchor) chips.push(`<span class="chip on" title="${H(view.anchor.name)}">${H(short(view.anchor.name, 18))} 뒤 <button type="button" data-a="unanchor" aria-label="되돌리기">✕</button></span>`);
    else if (T.year && T.month) chips.push(`<span class="chip dim">${T.month}월 전 사건까지 반영</span>`);
    else if (T.year && T.season) chips.push(`<span class="chip dim">${T.season} 이전까지 반영</span>`);
    else if (T.year) chips.push('<span class="chip dim">전년도까지 반영</span>');
    h += `<div class="when">${chips.join('')}<button type="button" class="link" data-a="edit">시점 바꾸기</button></div>`;
    if (view && view.anchor && S.clue && S.clue.after && S.clue.ev.id === view.anchor.id && sameTime(T, R) && (T.anchor || null) === (R.anchor || null)) h += `<div class="cluenote">로그의 ‘${H(S.clue.phrase)}’${S.clue.from != null ? ` (메시지 #${S.clue.from})` : ''}을(를) 보고 이 사건 뒤의 형세로 맞췄어요. 아니라면 ✕로 되돌리세요.</div>`;
    if (S.edit) {
      // 연도·달(또는 계절)을 직접 고른다. 세 탭이 같은 시점을 쓴다
      const opts = (list, cur) => list.map(([v, n]) => `<option value="${H(v)}"${String(cur ?? '') === String(v) ? ' selected' : ''}>${H(n)}</option>`).join('');
      const maybe = view && T.year ? view.maybe : [];
      // 이미 고른 사건(지난 사건이라 목록에 없음)도 그대로 남긴다
      const anchors = [['', '정하지 않음 (확실한 사건까지만)'], ...(T.anchor && !maybe.some(e => e.id === T.anchor) ? [[T.anchor, (view && view.anchor ? view.anchor.name : '고른 사건') + ' 뒤']] : []), ...maybe.map(e => [e.id, e.name + ' 뒤'])];
      const months = [['', '모름'], ...Array.from({ length: 12 }, (_, i) => [String(i + 1), `${i + 1}월`])];
      h += `<div class="editor"><label>서기 <input type="number" min="${D.YEAR_MIN}" max="${D.YEAR_MAX}" step="1" data-e="year" value="${T.year || ''}" inputmode="numeric" placeholder="예: 200"></label>` +
        `<label>월 <select data-e="month">${opts(months, T.month || '')}</select></label>` +
        `<label>계절 <select data-e="season"${T.month ? ' disabled' : ''}>${opts([['', '모름'], ['봄', '봄'], ['여름', '여름'], ['가을', '가을'], ['겨울', '겨울']], T.month ? D.seasonOfMonth(T.month) : T.season)}</select></label>` +
        `<label class="wide">현재 위치 <select data-e="here">${opts([['', '모름'], ...areas.map(a => [a.id, a.id])], T.here)}</select></label>` +
        (anchors.length > 1 ? `<label class="wide">어느 사건 뒤인가 <select data-e="anchor">${opts(anchors, T.anchor)}</select></label>` : '') +
        '<button type="button" class="tm-btn" data-a="apply">적용</button><button type="button" class="tm-btn tm-ghost" data-a="reread">상태창 다시 읽기</button></div>';
    }
    if (!T.year) {
      h += `<div class="empty"><b>시점을 읽지 못했어요.</b><br>최근 메시지의 상태창에서 연호나 연도(예: 建安二年, 197年)를 찾지 못했어요. ${S.edit ? '위에서' : '‘시점 바꾸기’에서'} 연도와 달을 골라 주세요.${S.readErr ? `<br><small>읽는 중 오류: ${H(short(S.readErr, 200))}</small>` : ''}</div>`;
    } else if (!view) {
      h += `<div class="empty">형세를 만들지 못했어요.<br><small>${H(err)}</small></div>`;
    } else if (S.mode === 'log') {
      h += occupationHtml(view,areaMeta,W);
    } else if (!areaMeta) {
      h += `<div class="map">${M.renderOverview(map, view.ov, { k: W / map.overview.w, ts: 1, idp: 'tmov' })}</div><div class="hint">지역을 누르면 상세 지도</div>`;
      const used = new Set();
      Object.values(view.ov.areas).forEach(hs => hs.forEach(x => used.add(x.f)));
      let leg = Object.keys(view.factions).filter(f => used.has(f)).map(f => `<span><i style="background:${hueColor(view.factions[f].hue)}"></i>${H(view.factions[f].name)}</span>`).join('');
      if (areas.some(a => !view.ov.areas[a.id])) leg += `<span><i style="background:${INK.none}"></i>이 시점 기록 없음</span>`;
      if (view.ov.here) leg += '<span><i style="background:transparent;border:2px solid #f4ecd6"></i>현재 위치</span>';
      h += `<div class="facs">${leg}</div>`;
      if (S.clue && !view.anchor && view.maybe.some(e => e.id === S.clue.ev.id)) h += `<div class="maybe clue">로그에 ‘${H(S.clue.phrase || S.clue.word)}’${S.clue.after ? '' : ' 언급'}이 있어요${S.clue.after ? '' : ' (그 일이 끝났다는 말은 아니에요)'}. <button type="button" class="tm-btn" data-anchor="${H(S.clue.ev.id)}">‘${H(S.clue.ev.name)}’ 뒤로 보기</button></div>`;
      if (view.maybe.length) h += `<div class="maybe"><b>${T.season && !T.month ? `같은 ${T.season}의 사건` : '같은 시기의 사건'} — 일어났는지 알 수 없어 아직 반영하지 않았어요</b>` + view.maybe.map(e => `<div class="ev"><span>${H(e.name)} <small>${H(short(e.when || '', 26))}</small></span><button type="button" class="tm-btn tm-ghost" data-anchor="${H(e.id)}">이 뒤로 보기</button></div>`).join('') + '</div>';
      h += `<div class="basis">${view.lastPast ? `마지막으로 반영한 사건: ${H(view.lastPast.name)}${view.lastPast.year ? ` (${view.lastPast.year}년)` : view.lastPast.chapter ? ` (제${view.lastPast.chapter}회)` : ''}` : '반영한 사건 없음'}${view.next ? ` · 다음 사건: ${H(view.next.name)}` : ''}${S.mode === 'romance' && T.anchor && !view.anchor ? ' · 고른 사건에 대응하는 연의 장면이 자료집에 없어 계절 기준으로 보여 줍니다' : ''}</div>`;
    } else {
      const mapH = Math.round(W * 0.8), vw = M.areaView(map, S.area, W / mapH, 0.21);
      const focus = areaMeta.regions.map(i => map.regions[i].id);
      const courts = view.detail.courtCities || [];
      const state = { factions: view.detail.factions, fills: view.detail.fills, hatch: view.detail.hatch, cities: view.detail.cities,
        court: courts.find(c => { const l = atlas.geo.locate(c); return l && l.areas[0] === S.area; }) || courts[0] || null,
        here: view.ov.here ? { regions: atlas.geo.regionsOf(view.ov.here), label: '' } : null };
      h += `<div class="map">${M.renderMap(map, state, { theme: 'ink', view: vw, k: W / vw[2], detail: 1, ts: 0.92, focus, provLabels: false, idp: 'tmdt' })}</div>`;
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
    const fe = k => atBox.querySelector(`.editor [data-e="${k}"]`);
    const draft = keep && S.edit && fe('year') ? DRAFT_KEYS.map(k => (fe(k) ? fe(k).value : null)) : null;
    const focused = draft && atBox.contains(document.activeElement) ? document.activeElement.dataset.a || '' : '';
    // 적용 전에 고른 사건은 탭마다 따로 둔다(정사·연의는 사건 번호가 달라, 다른 탭에 다녀와도 남게)
    if (draft) { if (fe('anchor')) S.anchors[S.shown] = fe('anchor').value; } else S.anchors = {};
    atBox.innerHTML = h;
    S.shown = S.mode;
    if (draft && fe('year')) {
      DRAFT_KEYS.forEach((k, i) => { const e = fe(k), v = k === 'anchor' ? S.anchors[S.mode] : draft[i]; if (e && v != null && (!e.options || [...e.options].some(o => o.value === v))) e.value = v; });
      syncSeason();
      if (focused) atBox.querySelector(`.editor [data-a="${focused}"]`)?.focus({ preventScroll: true });
    }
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
    S.readErr = '';
    try {
      const tf = timeFor(S.mesId);
      S.T = tf.T; S.read = { ...tf.T }; S.status = tf.status; S.clue = tf.clue;
    } catch (e) {
      // 상태창을 읽다 오류가 나도 창은 연다(시점은 ‘시점 바꾸기’로 직접 넣을 수 있다)
      console.error('[삼국지 형세도] 시점 읽기 실패', e);
      S.T = emptyT(); S.read = emptyT(); S.status = ''; S.clue = null; S.readErr = String((e && e.message) || e);
    }
  }
  /* 직접 고른 시점. 고른 것은 그 메시지에 통째로 붙여 두고, 같은 메시지를 다시 열면 이어 쓴다.
     그 메시지까지의 상태창에서 읽은 것(시점·위치·사건 단서)이 고를 때와 달라지면 고른 것을 지우고 상태창을 따른다.
     지워진 자리에 새로 들어온 글은 본문이 같아도 다른 글이므로 잇지 않는다. 고른 시점은 지도에만 쓴다(추가 해설·책략 분석은 읽은 시점을 쓴다) */
  const READ_KEYS = ['year', 'month', 'day', 'season', 'eraKo', 'seat', 'here', 'hereCity', 'anchor'];
  const readKey = t => JSON.stringify(READ_KEYS.map(k => t[k] ?? null));
  /** 고를 때 읽은 것의 요약: 시점·연호·장소 글·위치·사건, 그리고 글에서 찾은 사건 단서 */
  const baseKey = () => readKey(S.read || emptyT()) + (S.clue ? `|${S.clue.ev.id}|${S.clue.after ? 1 : 0}|${S.clue.phrase || S.clue.word || ''}` : '');
  const mesNow = () => { const m = (ctx().chat || [])[S.mesId]; return m && typeof m === 'object' ? m : null; };
  /** 지금 S.T를 이 메시지의 고른 시점으로 둔다(읽은 것과 같으면 지운다). 열어 둔 사이에 그 자리의 글이 바뀌었으면 두지 않는다 */
  function keepPick() {
    const m = S.mes, R = S.read || emptyT();
    if (!m || mesNow() !== m) return;
    if (readKey(S.T) === readKey(R)) S.picks.delete(m);
    else S.picks.set(m, { base: baseKey(), T: { ...S.T } });
  }
  const dropPick = () => { if (S.mes) S.picks.delete(S.mes); };
  function readPickedScene() {
    readScene();
    // 이 메시지에서 직접 고른 것이 있으면 이어 쓴다. 그 뒤로 상태창에서 읽은 것이 달라졌으면 고른 것을 지우고 상태창을 따른다
    S.mes = mesNow();
    const kept = S.mes && S.picks.get(S.mes);
    if (kept && kept.base === baseKey()) S.T = { ...kept.T };
    else if (kept) S.picks.delete(S.mes);
  }
  /** 형세도를 연다. mesEl: 메시지의 圖로 열었으면 그 메시지(그 시점), 메뉴·명령·설정으로 열었으면 없음(가장 최근 글의 시점). 늘 정사 전체 지도부터 보인다 */
  function openAtlas(mesEl) {
    if (!atlas) { api.notify('warning', '형세도 자료(data 폴더)를 읽지 못했어요. 확장을 다시 설치해 주세요.'); return; }
    try {
      const last = lastOk();
      const id = mesEl && mesEl.getAttribute ? Number(mesEl.getAttribute('mesid')) : last;
      S.mesId = Number.isInteger(id) && id >= 0 ? id : last;
      S.mode = 'history'; S.area = null; S.pop = null; S.edit = false;
      clearZone(); S.logErr = ''; S.latest = !mesEl;
      readPickedScene();
      // 시점을 읽지 못했으면 연·월을 고르는 칸을 바로 펼친다
      if (!S.T.year) S.edit = true;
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
    clearZone();
    S.open = false;
    S.pop = null;
    at.classList.remove('show');
    at.remove();
    atBox.innerHTML = '';
    if (S.pushed) { S.pushed = false; if (fromPop !== true) { try { if (history.state && history.state.tmAtlas) history.back(); } catch {} } }
  }
  window.addEventListener('popstate', () => { if (S.open) { S.pushed = false; closeAtlas(true); } });
  function openArea(id, e) {
    clearZone();
    S.area = id;
    at.scrollTop = 0;
    renderAtlas(true);
    if (e.detail === 0) atBox.querySelector('[data-a="back"]')?.focus({ preventScroll: true });
  }
  at.addEventListener('keydown', e => {
    const zone = e.target.closest('[data-zone]');
    if (zone && ['Enter',' '].includes(e.key)) { e.preventDefault(); if (!e.repeat) void mapAction(zone); return; }
    const area = e.target.closest('path.tm-area[data-a]');
    if (!area || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    if (!e.repeat) openArea(area.dataset.a, e);
  });
  at.addEventListener('click', e => {
    const t = e.target;
    if (reference || t.closest('[data-zone],[data-occ],[data-owner]')) {
      void mapAction(t).catch(mapFailure); return;
    }
    if (S.pop && !t.closest('.tm-pop')) { S.pop = null; renderAtlas(true); return; }
    if (t.closest('.tm-popx')) { S.pop = null; renderAtlas(true); return; }
    const p = t.closest('u[data-p]');
    if (p) { S.pop = p.dataset.p; renderAtlas(true); return; }
    // 탭을 바꾸면 시점(직접 고른 것도)은 그대로 두고 전체 지도로 돌아간다
    const m = t.closest('[data-m]');
    if (m) { const to = m.dataset.m === 'log' ? 'log' : m.dataset.m === 'romance' ? 'romance' : 'history'; if (S.mode !== to) { clearZone(); S.area = null; S.pop = null; at.scrollTop = 0; } S.mode = to; renderAtlas(true); return; }
    const an = t.closest('[data-anchor]');
    if (an) { S.T = { ...S.T, anchor: an.dataset.anchor }; keepPick(); renderAtlas(); return; }
    const a = t.closest('[data-a]');
    if (a && a.tagName !== 'path') {
      const act = a.dataset.a;
      if (act === 'close') closeAtlas();
      else if (act === 'back') { clearZone(); S.area = null; at.scrollTop = 0; renderAtlas(true); }
      else if (act === 'edit') { S.edit = !S.edit; renderAtlas(); }
      else if (act === 'unanchor') { S.T = { ...S.T, anchor: null }; keepPick(); renderAtlas(); }
      else if (act === 'reread') { dropPick(); readScene(); S.edit = !S.T.year; renderAtlas(); }
      else if (act === 'apply') {
        const el = k => atBox.querySelector(`[data-e="${k}"]`), g = k => (el(k) ? el(k).value : '');
        const cur = S.T, R = S.read || emptyT(), here = g('here') || null;
        // 연도 칸을 건드리지 않았으면 범위를 따지지 않는다(범위 밖으로 읽은 글에서도 달·위치는 바꿀 수 있게)
        const yi = el('year'), raw = g('year').trim(), y = raw === String(cur.year || '') ? cur.year || null : Number(raw), mo = parseInt(g('month'), 10) || null;
        if (y !== (cur.year || null) && (!Number.isInteger(y) || y < D.YEAR_MIN || y > D.YEAR_MAX)) {
          // 다시 그리지 않고(적던 값이 지워지지 않게) 그 칸에서 알린다
          if (yi) { yi.setCustomValidity(`${D.YEAR_MIN}~${D.YEAR_MAX} 사이의 서기 연도를 적어 주세요.`); yi.reportValidity(); }
          return;
        }
        const when = { year: y, month: mo, season: mo ? D.seasonOfMonth(mo) : g('season') || null };
        const T = { ...cur };
        if (!sameTime(when, cur)) {
          // 때를 바꿨다. 읽은 때로 돌아왔으면 읽은 날짜·연호·사건을 그대로 쓴다.
          // 아니면 달이 바뀐 경우에만 날을 비우고, 그때의 ‘어느 사건 뒤’ 목록이 달라지므로 고른 사건도 비운다
          if (sameTime(when, R)) { TIME_KEYS.forEach(k => { T[k] = R[k] ?? null; }); T.anchor = R.anchor || null; }
          else Object.assign(T, when, { day: mo && mo === (cur.month || null) ? cur.day || null : null, eraKo: y === cur.year ? cur.eraKo : '', alts: y === cur.year ? cur.alts : [], anchor: null });
        } else if (el('anchor')) T.anchor = g('anchor') || null; // 칸에 보이던 때 그대로면 때는 건드리지 않는다(읽은 날짜도 그대로)
        if (here !== (cur.here || null)) Object.assign(T, here === (R.here || null) ? { here, hereCity: R.hereCity || null, seat: R.seat || '' } : { here, hereCity: null, seat: '' });
        S.T = T; S.edit = false; keepPick(); renderAtlas();
      }
      return;
    }
    const area = t.closest('path[data-a]');
    if (area) { openArea(area.dataset.a, e); return; }
    // 상세 지도에서 이웃 지역을 누르면 그 지역으로 옮긴다
    const reg = t.closest('[data-r]');
    if (reg && S.area) {
      const r = map.regions[Number(reg.dataset.r)];
      const to = r && map.overview.areas[r.macro]?.id;
      if (to && to !== S.area) openArea(to, e);
    }
  });
  // 연도를 고쳐 적으면 범위 안내를 지운다
  at.addEventListener('change', e => { if (e.target.matches && e.target.matches('[data-e="month"]')) syncSeason(); });
  at.addEventListener('input', e => { if (e.target.matches && e.target.matches('[data-e="year"]')) e.target.setCustomValidity(''); });
  // (값을 적거나 고르는 중에는 다시 그리지 않는다: 화면 자판이 열리며 창 크기가 바뀌어도 자판이 닫히지 않게. 다시 그릴 때도 적어 둔 값은 남긴다)
  window.addEventListener('resize', () => { if (S.open && !document.activeElement?.matches?.('#tm-atlas input, #tm-atlas select')) renderAtlas(true); });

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
    if (e.key === 'Escape') { if (reference) { reference = false; renderAtlas(true); } else if (S.pop) { S.pop = null; renderAtlas(true); } else if (S.open) closeAtlas(); else closePanel(); }
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches) {
      if (e.target.matches('#chat .tm-un')) { e.preventDefault(); openUtterance(e.target); }
      else if (e.target.matches('.tm-mes-btn')) { e.preventDefault(); openAtlas(e.target.closest('.mes')); }
    }
  });
  // 채팅을 옮기면 열려 있던 창을 닫고 내용을 비운다. 아직 오지 않은 응답은 요청한 채팅의 것으로만 기억된다
  try {
    const { eventSource, eventTypes } = ctx();
    if (eventTypes.CHAT_CHANGED) eventSource.on(eventTypes.CHAT_CHANGED, () => {
      S.tabNote = ''; closePanel(); pBody.innerHTML = ''; cur = null; if (S.open) closeAtlas();
      // 다른 채팅에 있는 동안 받아 둔 풀이·해설이 있으면, 그 채팅으로 돌아온 지금 메시지에 적어 둔다
      setTimeout(() => { try { flushOwed(); } catch (e) { console.warn('[삼국지 독해] 풀이 저장 실패', e); } }, 0);
    });
  } catch {}

  return {
    atlas, decorate, strip, evidence, selectionInfo, frameSelection, selectionKind, openAtlas, closeAtlas, openPassage, openCommentary, addMesButton, closePanel, timeFor, connName, topicPolicies,
    paraCached: (id, ko, orig) => paraHit(bindOf(Number(id)), ko, orig),
    _S: S, _t: { okMsg, alignment, sceneCache, bindOf, cacheGet, memo },
  };
}
