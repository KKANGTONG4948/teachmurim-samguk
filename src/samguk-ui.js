/* 삼국지 독해·형세도 — 화면
   · 대사 각주 [1][2] → 대사 풀이 창 (쉬운 풀이 · 추가 해설 · 책략 분석)
   · 추가 해설: 메시지 원문 전체를 읽고 인물별 해설 → 질문과 답 → 이 장면의 정책·책략 목록
   · 책략 분석: 내장 자료가 있으면 바로 열고, 없으면 한 번 확인한 뒤 모델이 분석
   · 형세도: 작중 로그 / 정사 / 연의, 큰 지도 → 지역 상세
   모델 호출은 사용자가 버튼을 눌렀을 때만 한다. 결과는 요청을 시작한 채팅·메시지·스와이프에만 붙인다. */

export function initSamguk(api, D, M, pack, lex) {
  const { H, CFG } = api;
  // 주둔 판정 모듈은 index.js가 다른 모듈처럼 버전을 붙여 불러서 넘겨준다(업데이트 뒤 예전 파일이 캐시에서 섞이지 않게)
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
  /** → { d, whole, tail } whole: JSON이 끝까지 닫혀 있는가. 중간에 끊긴 JSON은 읽을 수 있는 데까지만 건진다(whole:false).
   *  tail: 닫힌 JSON 뒤에 또 다른 JSON의 조각이 붙어 있다(답이 더 이어지다 끊긴 것). JSON의 시작처럼 생긴 것만 조각으로 본다:
   *  모델이 마침 표시를 ‘**[끝]**’·‘[끝].’처럼 적어 남은 꼬리나 덧붙인 말은 조각이 아니다 */
  const JSON_TAIL = /[{\[]\s*["{\[]|\{\s*$/;
  function readJson(reply) {
    const s = String(reply || '').replace(/```(?:json)?/gi, '').trim();
    const a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a >= 0 && b > a) { try { return { d: JSON.parse(s.slice(a, b + 1)), whole: true, tail: JSON_TAIL.test(s.slice(b + 1)) }; } catch {} }
    if (a >= 0) {
      try { const d = api.loose ? api.loose(s.slice(a)) : null; if (d && typeof d === 'object' && !Array.isArray(d) && Object.keys(d).length) return { d, whole: false }; } catch {}
    }
    return { d: null, whole: false };
  }
  const cutError = () => new Error('응답이 중간에 끊겼습니다 (truncated)');
  /** 답을 기다리는 사이 읽은 글이 바뀌어 그 답을 쓰지 않았다 */
  const movedError = () => Object.assign(new Error('읽는 사이 글이 바뀌어 반영하지 않았어요'), { moved: true });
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
      if (!okMsg(m)) continue; // 일반 RP 글(숨긴 것 포함)의 상태창만 읽는다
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
            if (!okMsg(m)) continue;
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
  /** 일반 RP 글인가. 사용자와 캐릭터가 주고받은 글이면 숨겨 둔 것(요약 확장이 숨긴 글, 직접 숨긴 글)도 읽는다: 숨김 표시(is_system) 하나로 가르지 않는다.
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
  /* ───────── 작중 이력: 원문에서 확인한 변화와 직접 고친 값을 시간순으로 ─────────
     채팅 기록(chatMetadata.tm_samguk)에 쌓는다. 지도·상세 지도·인물 카드·변화 이력은 모두 이 저장 결과에서 그린다(볼 때에는 모델을 부르지 않는다).
     · scan           — 분석 완료 지점 { v, done(그 메시지까지 읽음), anchor, t, conn }
     · territory[id]  — 직접 고친 지배 { mesId, anchor, key, name, hue, t, n }. key가 ''이면 그 시점부터 정사 기준으로 되돌린 것이다.
     · events[id]     — 원문에서 확인한 지배 변화 { mesId, anchor, key, name, hue, ruler, quote, st: 'now', q, y, t, n }
     · facts[]        — 소속·생사·주둔·관리·협력·지지·세력의 변화(아래 ‘작중 사실 이력’)
     · facs[]         — 직접 만든 세력 { key, name, hue, head, mesId, anchor, t, n }
     거점 id는 주 이름, 'region:군 id', 'city:성 이름'이다.
     줄은 그 일이 적힌 메시지에 건다(mesId·anchor). 저장한 때나 다시 본 때는 줄의 시점을 바꾸지 않는다.
     어느 줄이 이기는가: 더 나중 메시지의 줄. 같은 메시지에서는 직접 고친 값, 그다음 더 좁은 범위(성 > 군 > 주), 그다음 나중에 적은 것.
     읽은 뒤 그 메시지를 고치거나 스와이프해도 줄을 다시 가리지 않는다(n: 메시지를 찾지 못하면 적을 때의 번호에 둔다). 틀렸으면 직접 고치거나 전체 재분석한다.
     (rc.13까지의 줄은 그때의 표시(st·held·off)를 그대로 읽는다: 확정('now')이던 줄만 쓴다. 메시지를 찾지 못하는 옛 줄은 쓰지 않는다) */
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
  /** 이력 한 줄의 상태. rc.8까지의 줄(held·after)은 그때의 뜻대로 옮겨 읽는다 */
  const landSt = raw => (LAND_ST.has(raw.st) ? raw.st : raw.held ? (raw.after === false ? 'past' : 'open') : 'now');
  /** 저장된 줄이 걸린 메시지의 지금 자리(없으면 -1). 새 줄(n)은 메시지를 찾지 못해도 적을 때의 번호에 둔다 */
  function rowIndexer(chat) {
    let indices = null;
    return row => {
      if (!row || !Number.isInteger(row.mesId) || row.mesId < 0) return -1;
      const i = row.anchor ? (indices ||= controlIndices(chat)).get(row.anchor) : null;
      // (날짜가 없는 옛 메시지는 같은 자리에 있을 때에만 같은 메시지로 본다)
      if (i != null && i >= 0 && (i === row.mesId || chat[i].send_date)) return i;
      return row.n && row.mesId < chat.length ? row.mesId : -1;
    };
  }
  /** 두 인용이 같은 구절을 가리키는가(한쪽이 다른 쪽을 품어도 같다) */
  const quoteSame = (a, b) => { a = qNorm(a); b = qNorm(b); return !!a && !!b && (a.includes(b) || b.includes(a)); };
  /** 저장된 지배 이력을 읽어, 어느 시점에 어느 줄이 지도에 쓰이는지 가린다. 모델은 부르지 않고, 사건의 뜻도 다시 따지지 않는다 */
  function landState(point) {
    const chat = ctx().chat || [], box = point?.metadata?.tm_samguk || {};
    const cache = new Map(), indexOf = rowIndexer(chat);
    const rowsOf = tid => {
      if (cache.has(tid)) return cache.get(tid);
      const info = LAND.get(tid), out = [];
      const add = (list, src) => {
        if (!Array.isArray(list)) return;
        for (const raw of list) {
          if (!raw || typeof raw !== 'object') continue;
          const key = typeof raw.key === 'string' ? raw.key : '';
          if (src === 'model' && !key) continue;
          // 예전 판이 같은 메시지의 같은 변화를 두 줄로 적어 둔 것은 한 줄로 본다(지우면 함께 지운다)
          const twin = src === 'model' && !raw.n && !raw.memo && raw.anchor ? out.find(r => r.src === 'model' && !r.raw.n && !r.memo && r.raw.anchor === raw.anchor && r.key === key && quoteSame(r.raw.quote, raw.quote)) : null;
          if (twin) { twin.dups.push(raw); continue; }
          const st = src === 'model' ? landSt(raw) : 'now';
          out.push({ tid, info, src, raw, i: indexOf(raw), key, clear: !key, memo: !!raw.memo, st, held: st !== 'now', q: Number(raw.q) || 0, t: Number(raw.t) || 0, dups: [] });
        }
      };
      if (info) { add(box.territory?.[tid], 'manual'); add(box.events?.[tid], 'model'); }
      cache.set(tid, out);
      return out;
    };
    const p0 = point ? point.mesId : -1;
    /** a가 b보다 앞서는가 */
    const wins = (a, b) => a.i !== b.i ? a.i > b.i
      : a.src !== b.src ? a.src === 'manual'
        : a.info.rank !== b.info.rank ? a.info.rank > b.info.rank
          : a.q !== b.q ? a.q > b.q : a.t >= b.t;
    /** → { info, row: 지금 쓰는 줄(없으면 정사 바탕), reset: 정사 기준으로 되돌린 줄, rows: 그 시점까지의 유효한 줄 } */
    function resolve(tid, p = p0) {
      const info = LAND.get(tid), rows = [];
      if (!info || p < 0) return { info, row: null, reset: null, rows };
      for (const scope of landScopes(info)) for (const r of rowsOf(scope.tid)) if (r.i >= 0 && r.i <= p && r.st === 'now') rows.push(r);
      let best = null;
      for (const r of rows) if (!best || wins(r, best)) best = r;
      return { info, row: best && !best.clear ? best : null, reset: best && best.clear ? best : null, rows };
    }
    const ids = new Set([...Object.keys(box.territory || {}), ...Object.keys(box.events || {})].filter(id => LAND.has(id)));
    return { point, p: p0, ids, rowsOf, resolve, indexOf };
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
      console.warn('[삼국지 형세도] 저장 실패', error);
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
  /** 지금 보는 시점에서 그 거점의 세력을 직접 정한다. choice가 없으면 그 시점부터 정사 기준으로 되돌린다 */
  function setLand(point, tid, choice) {
    if (!controlPointIsCurrent(point) || !LAND.has(tid)) return false;
    const { mesId, anchor } = point, at = rowIndexer(ctx().chat || []);
    return landEdit(point, box => {
      const edit = { mesId, anchor, key: choice ? choice.key : '', ...(choice && { name: choice.name, hue: choice.hue }), t: Date.now(), n: 1 };
      return landPut(box, 'territory', tid, [...landList(box, 'territory', tid).filter(row => at(row) !== mesId), edit]);
    });
  }
  /** 이력의 한 줄을 지운다(직접 고친 값을 물리거나, 원문에서 확인한 줄을 버린다) */
  function dropLand(point, row) {
    const name = row.src === 'manual' ? 'territory' : 'events';
    if (!point || row.i > point.mesId) return false; // 보고 있는 시점보다 뒤의 기록은 여기서 지우지 않는다
    return landEdit(point, box => {
      const rows = landList(box, name, row.tid);
      const gone = new Set([row.raw, ...(row.dups || [])]);
      return rows.includes(row.raw) ? landPut(box, name, row.tid, rows.filter(x => !gone.has(x))) : null;
    });
  }

  const personKeys = new Set(atlas ? atlas.personNames : []);
  const HAS_HAN = /[㐀-鿿]/;

  /* ───────── 분석 완료 지점과 읽을 구간 ─────────
     형세는 일반 RP 원문만 읽어 만든다(요약·주입 글은 읽지 않는다). 채팅마다 ‘어디까지 읽었는가’ 하나만 기억한다(scan.done).
     갱신은 그 뒤의 원문만 읽고, 과거 메시지의 지도를 열어도 이 지점은 뒤로 가지 않는다. */
  const LOG_MAX = 10000; // 한 번 호출의 최대 출력 토큰
  const logTurns = () => clamp(Math.round(Number(CFG.LOG_TURNS)) || 20, 1, 200);
  /** 메시지 from~upto의 내용(스와이프 포함)이 그대로인지 가리는 서명 */
  const rangeSig = (chat, from, upto) => D.hash53(chat.slice(Math.max(0, from), upto + 1).map(m => (m && typeof m.mes === 'string' ? (m.swipe_id ?? 0) + ':' + m.mes : '')).join('\u0001'));
  /** from~upto의 턴 수(완료된 일반 RP 봇 답변의 수) */
  const turnsIn = (chat, from, upto) => { let n = 0; for (let i = Math.max(0, from); i <= upto && i < chat.length; i++) if (isBot(chat[i])) n++; return n; };
  /** 이 채팅을 어디까지 읽었는가 → { done(-1: 읽은 적 없음), old(예전 판이 읽어 둔 채팅) } */
  function scanOf(md, chat) {
    const box = md && md.tm_samguk, last = chat.length - 1;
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
    // 예전 판(rc.13까지)이 읽어 둔 채팅: 가장 멀리 읽은 메시지까지를 읽은 것으로 본다(다시 읽지 않고 그 뒤부터 잇는다)
    let done = -1;
    for (const e of Object.values(box.log && typeof box.log === 'object' ? box.log : {})) if (e && e.data && Number.isInteger(e.upto)) done = Math.max(done, e.upto);
    return { done: Math.min(done, last), old: done >= 0 };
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
  /** 채팅에 없는 글에 걸린 기록을 정리한다(메시지를 지웠을 때, 채팅을 열 때, 지도를 열 때, 읽기 전).
   *  · 채팅 끝보다 뒤의 번호에 걸려 있고 그 메시지를 찾을 수 없는 자동 기록은 걷는다: 지운 글에서 나온 것이다.
   *    (채팅이 다시 그 번호까지 길어졌을 때 다른 글에 붙지 않게 한다. 직접 고친 값은 남긴다)
   *  · 다른 채팅에서 복사돼 온 기록(갈래·체크포인트)이면 직접 고친 값·만든 세력·보관분도 같은 기준으로 걷는다: 이 채팅에 없는 뒤쪽 이야기에 건 것이다.
   *  · 읽은 곳의 메시지를 찾을 수 없으면 앞에 찍어 둔 표시로 읽은 곳을 다시 잡는다.
   *  고치거나 스와이프한 글은 다시 가리지 않는다. 이 판(rc.14)이 읽은 적 없는 채팅은 건드리지 않는다 */
  function scanTrim() {
    try {
      const c = ctx(), md = c.chatMetadata, chat = c.chat || [], box = md && md.tm_samguk, sc = box && box.scan, chatId = chatIdNow();
      if (!sc || !Number.isInteger(sc.done) || !chat.length || !chatId) return;
      const last = chat.length - 1, indices = controlIndices(chat);
      const found = r => { const i = r && r.anchor ? indices.get(r.anchor) : null; return i != null && i >= 0; };
      const copied = !!box.chat && box.chat !== chatId;
      const lost = (r, auto) => !!r && (auto || copied) && !!r.n && Number.isInteger(r.mesId) && r.mesId > last && !found(r);
      let changed = false;
      const prune = b => {
        if (!b || typeof b !== 'object') return;
        if (Array.isArray(b.facts)) { const keep = b.facts.filter(r => !lost(r, !(r && r.man))); if (keep.length !== b.facts.length) { b.facts = keep; changed = true; } }
        for (const name of ['events', 'territory']) {
          const book = b[name];
          if (!book || typeof book !== 'object') continue;
          for (const tid of Object.keys(book)) {
            const rows = arr(book[tid]), keep = rows.filter(r => !lost(r, name === 'events'));
            if (keep.length === rows.length) continue;
            changed = true;
            if (keep.length) book[tid] = keep; else delete book[tid];
          }
        }
      };
      prune(box);
      if (copied) {
        prune(box.bak);
        if (Array.isArray(box.facs)) { const keep = box.facs.filter(r => !lost(r, false)); if (keep.length !== box.facs.length) { box.facs = keep; changed = true; } }
      }
      if (box.chat !== chatId) { box.chat = chatId; changed = true; }
      if (sc.done >= 0 && sc.anchor && !found(sc)) { scanPut(box, chat, scanOf(md, chat).done); changed = true; }
      if (changed) (c.saveMetadataDebounced || c.saveMetadata || (() => {})).call(c);
    } catch (e) { console.warn('[삼국지 형세도] 없는 글의 기록 정리 실패', e); }
  }

  /* ───────── 작중 사실 이력: 소속·생사·주둔·관리·협력·지지·세력 ─────────
     원문에서 확인한 변화와 직접 적은 값을 그 일이 적힌 메시지에 걸어 채팅 기록(tm_samguk.facts)에 쌓는다.
     · 같은 대상에 줄이 여럿이면 더 나중 메시지의 것이 앞선다. 같은 메시지에서는 직접 적은 값, 그다음 나중에 적은 것.
     · 항목마다 따로 본다: 소속이 작중 기준이어도 생사는 정사일 수 있다. 줄이 없는 항목은 그 시점의 정사를 따른다.
     · 정사와 우연히 같아져도 작중 기준은 풀리지 않는다. ‘정사 기준으로’(reset 줄)를 적은 시점부터만 그 항목이 정사를 따른다.
     · 지운 줄(off·x)은 쓰지 않는다. 직접 고친 기록 목록에서 되살릴 수 있다.
     줄: { k: 'p' 사람 | 'g' 주둔 | 'a' 지역(관리·협력·지지) | 'f' 세력, id, v, mesId, anchor, quote, q, y(작중 연도), t, n, u, man, off, x }
     (rc.13까지의 줄에는 memo·seen·rd·keep 같은 표시가 남아 있다. 내려 둔 줄(off)은 그대로 쓰지 않고, 나머지는 걸린 메시지의 줄로 읽는다) */
  const FACT_MAX = 1500;
  let uidN = 0;
  const uid = () => Date.now().toString(36) + (uidN++).toString(36) + Math.random().toString(36).slice(2, 5);
  /** 세력을 부르는 이름: 사람 이름이면 ‘군’을 붙인다(유비 → 유비군). 나라 이름·직접 만든 세력 이름은 그대로 */
  const sideLabel = n => (!n ? '' : personKeys.has(n) ? n + '군' : n);
  const placeKey = v => (v && v.loc ? [v.loc.lv, (v.loc.areas || []).join('+'), v.loc.region || '', v.loc.city || ''].join('|') : String((v && v.place) || ''));
  const factOf = (k, x) => (k === 'p' ? { id: x.name, v: { name: x.name, ...(x.lord != null && { lord: x.lord, rel: x.rel || '' }), ...(x.state && { state: x.state }), ...(x.why && { why: x.why }) } }
    : k === 'g' ? { id: x.force + '|' + ((x.loc && x.loc.city) || x.place || ''), v: { force: x.force, place: x.place, loc: x.loc, action: x.action } }
      : k === 'f' ? { id: x.key, v: { name: x.name, change: x.change, ...(x.head && { head: x.head }) } }
        : { id: x.place + '|' + D.hash53(JSON.stringify([x.officer, x.title, x.coop, x.support, x.end ? 1 : 0])), v: { place: x.place, loc: x.loc, officer: x.officer || '', title: x.title || '', coop: x.coop || [], support: x.support || [], ...(x.end && { end: 1 }), ...(x.note && { note: x.note }) } });
  const FAC_CHANGE = { end: '멸망', split: '분열', head: '우두머리 교체', live: '존속' };
  const RESET_TEXT = { lord: '소속', state: '생사', o: '관리', c: '협력', s: '지지' };
  /** 사실 줄을 한 줄 글로 */
  const eul = s => { const c = String(s).charCodeAt(String(s).length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? '을' : '를'; };
  /** side: 적힌 주군 이름을 화면에 보이는 세력 이름으로 바꾸는 함수(없으면 이름 그대로) */
  const factText = (r, side) => {
    const v = r.v || {};
    if (v.reset) {
      if (r.k === 'p') { const w = RESET_TEXT[v.reset] || '소속'; return `${v.name || r.id} — ${w}${eul(w)} 정사 기준으로`; }
      if (r.k === 'g') return `${v.place || ''} — ${sideLabel(v.force)} 주둔을 정사 기준으로`;
      if (r.k === 'f') return `${sideLabel(v.name || r.id)} — 정사 기준으로`;
      const z = String(v.reset), what = z.split('').map(ch => RESET_TEXT[ch]).filter(Boolean).join('·') || '기록';
      if (!v.one) return `${v.place || ''} — ${what}${eul(what)} 정사 기준으로`;
      const who = [z.includes('o') && v.officer ? `관리 ${v.officer}` : '', ...(z.includes('c') ? (v.coop || []).map(c => `협력 ${c.who}${c.withWhom ? '→' + c.withWhom : ''}`) : []),
        ...(z.includes('s') ? (v.support || []).map(s => `지지 ${s.who}→${s.whom}`) : [])].filter(Boolean).join('·') || what;
      return `${v.place || ''} — ${who}: 정사 기준으로`;
    }
    if (r.k === 'p') return `${v.name || r.id} — ${[v.lord ? (side ? side(v.lord) : sideLabel(v.lord)) + ' 소속' : v.lord === '' ? '소속 없음' : '', v.where ? v.where + '에 있음' : '', v.state || ''].filter(Boolean).join(' · ') || '확인됨'}`;
    if (r.k === 'g') return `${v.place || ''} — ${sideLabel(v.force)} ${v.action === 'withdraw' ? '철수' : '주둔'}`;
    if (r.k === 'f') return `${sideLabel(v.name || r.id)} — ${FAC_CHANGE[v.change] || '변화'}${v.head ? `(우두머리 ${v.head})` : ''}`;
    return `${v.place || ''} — ${[v.officer ? `관리 ${v.officer}${v.title ? `(${v.title})` : ''}` : '', (v.coop || []).length ? `협력 ${v.coop.map(c => `${c.who}${c.withWhom ? '→' + c.withWhom : ''}${c.what ? ' ' + c.what : ''}`).join('·')}` : '',
      (v.support || []).length ? `지지 ${v.support.map(x => `${x.who}→${x.whom}${x.what ? ' ' + x.what : ''}`).join('·')}` : ''].filter(Boolean).join(' · ') || '확인됨'}${v.end ? ' 끝남' : ''}`;
  };
  const listSig = (list, keys) => JSON.stringify((list || []).map(x => keys.map(key => (x && x[key]) || '')));
  const COOP_KEYS = ['who', 'withWhom', 'what'], SUP_KEYS = ['who', 'whom', 'what'];
  /** 저장된 줄 하나만 가리키는 값(화면의 단추). 같은 메시지·같은 구절에서 나온 서로 다른 기록도 서로 다른 값을 가진다 */
  const factRid = r => {
    if (r.u) return 'u' + r.u;
    const v = r.v || {};
    return String(D.hash53([r.k, r.id, r.anchor || '', r.memo ? 'm' : r.man ? 'M' : '', qNorm(r.quote)].join('\u0001') + '\u0001' + (r.k === 'p' ? JSON.stringify([v.lord ?? null, v.rel || '', v.where || '', v.state || '']) : r.k === 'g' ? String(v.action)
      : JSON.stringify([v.officer || '', v.title || '']) + listSig(v.coop, COOP_KEYS) + listSig(v.support, SUP_KEYS))));
  };
  /** 그 시점까지의 유효한 사실 줄(앞의 것부터: 뒤의 것이 앞의 것을 덮는다) */
  function factLive(md, p) {
    const facts = md && md.tm_samguk && md.tm_samguk.facts;
    if (!Array.isArray(facts) || !facts.length || !(p >= 0)) return [];
    const at = rowIndexer(ctx().chat || []), live = [];
    for (const r of facts) {
      if (!r || r.off || !r.v) continue;
      const i = at(r);
      if (i >= 0 && i <= p) live.push({ r, i, man: r.man ? 1 : 0, q: Number(r.q) || 0, t: Number(r.t) || 0 });
    }
    return live.sort((a, b) => a.i - b.i || a.man - b.man || a.q - b.q || a.t - b.t);
  }
  /** 직접 만든 세력 가운데 그 시점에 있는 것 → [{ key, name, hue, head, i }] */
  function userFacs(md, p) {
    const list = md && md.tm_samguk && md.tm_samguk.facs;
    if (!Array.isArray(list) || !list.length || !(p >= 0)) return [];
    const at = rowIndexer(ctx().chat || []), out = [];
    for (const f of list) {
      if (!f || typeof f.key !== 'string' || typeof f.name !== 'string' || !f.name) continue;
      const i = at(f);
      if (i >= 0 && i <= p) out.push({ key: f.key, name: f.name, hue: typeof f.hue === 'string' ? f.hue : 'gray', head: typeof f.head === 'string' ? f.head : '', i, raw: f });
    }
    return out;
  }
  /** 직접 고친 것 가운데 그 시점까지의 것(직접 적은 값, 정사 기준으로 돌린 것, 지운 기록, 만든 세력) → [{ fid, text, quote, man, i }] */
  function factFixes(point, side) {
    const md = point && point.metadata, p = point ? point.mesId : -1, box = md && md.tm_samguk;
    if (!box || !(p >= 0)) return [];
    const at = rowIndexer(ctx().chat || []), out = [];
    for (const r of Array.isArray(box.facts) ? box.facts : []) {
      if (!r || !r.v || !(r.man || (r.off && r.x))) continue;
      const i = at(r);
      if (i >= 0 && i <= p) out.push({ fid: factRid(r), text: factText(r, side), quote: r.quote || '', man: !!r.man, i });
    }
    for (const f of userFacs(md, p)) out.push({ fid: 'F' + f.key, text: `새 세력 — ${f.name}${f.head ? `(우두머리 ${f.head})` : ''}`, quote: '', man: true, i: f.i });
    return out.sort((a, b) => b.i - a.i);
  }
  let factBusy = false;
  let factForm = { key: '', open: false, kind: 'lord', msg: '', err: false, vals: {} };
  let factOpen = { key: '', fix: false };
  /** 사실 줄 하나를 지우거나(del) 지운 줄을 되살린다(undel). 원문에서 확인한 줄은 표시만 해 두고(되살릴 수 있다), 직접 적은 줄과 만든 세력은 그대로 없앤다.
   *  fid: 그 줄 하나를 가리키는 값(factRid) */
  async function factAct(fid, how) {
    const point = controlPoint();
    if (factBusy || !point || !controlPointIsCurrent(point)) return;
    factBusy = true;
    let ok = false;
    try {
      ok = await landEdit(point, box => {
        if (fid[0] === 'F') {
          const list = Array.isArray(box.facs) ? box.facs : [], f = list.find(x => x && 'F' + x.key === fid);
          if (!f) return null;
          const n = list.indexOf(f);
          list.splice(n, 1);
          return () => { list.splice(n, 0, f); };
        }
        const facts = Array.isArray(box.facts) ? box.facts : [];
        const r = facts.find(x => x && x.v && (how === 'undel' ? !!x.off && !!x.x && !x.man : !x.off) && factRid(x) === fid);
        if (!r) return null;
        if (r.man) {
          const n = facts.indexOf(r);
          facts.splice(n, 1);
          return () => { facts.splice(n, 0, r); };
        }
        if (how === 'undel') { const was = { off: r.off, x: r.x }; delete r.off; delete r.x; return () => { r.off = was.off; r.x = was.x; }; }
        r.off = Date.now(); r.x = { mesId: point.mesId, anchor: point.anchor };
        return () => { delete r.off; delete r.x; };
      });
    } catch (e) { console.warn('[삼국지 형세도] 사실 고치기 실패', e); }
    factBusy = false;
    if (!ok) { try { toastr.error('저장하지 못했어요.'); } catch {} }
    if (S.open) renderAtlas();
  }
  /** 사실 줄을 지금 보는 시점에 적는다(같은 대상·같은 항목을 같은 시점에 다시 적으면 바꿔 적는다) → 저장됐는가 */
  async function factPut(point, k, fact) {
    const row = { k, id: fact.id, v: fact.v, mesId: point.mesId, anchor: point.anchor, quote: '', man: 1, n: 1, u: uid(), t: Date.now(), ...(S.T && S.T.year && { y: S.T.year }) };
    const attr = v => (v.reset ? 'z' : k === 'p' ? (v.lord != null ? 'l' : 's') : '');
    const item = v => (k === 'p' ? (v.reset ? (v.reset === 'lord' ? 'l' : 's') : attr(v)) : '');
    const at = rowIndexer(ctx().chat || []);
    return landEdit(point, box => {
      if (!Array.isArray(box.facts)) box.facts = [];
      const facts = box.facts, old = facts.filter(r => r && r.man && r.v && r.k === k && r.id === row.id && at(r) === point.mesId && item(r.v) === item(row.v));
      for (const r of old) facts.splice(facts.indexOf(r), 1);
      facts.push(row);
      return () => { facts.splice(facts.indexOf(row), 1); facts.push(...old); };
    }).then(ok => (ok ? row : null));
  }
  const FA_KEYS = ['fa-p', 'fa-l', 'fa-f', 'fa-c', 'fa-a', 'fa-o', 'fa-t', 'fa-w', 'fa-m', 'fa-x', 'fa-g', 'fa-h', 'fn-n', 'fn-h'];
  /** 소속·생사·주둔·관리·협력·지지·세력의 변화를 지금 보는 시점에 직접 적는다(kind: lord | dead | alive | st | wd | off | coop | coopx | sup | supx | fac. x: 그 관계가 끝남) */
  async function factAdd(kind) {
    const point = controlPoint();
    if (factBusy || !point || !controlPointIsCurrent(point)) return;
    const vals = { ...factForm.vals };
    for (const k of FA_KEYS) { const el = atBox.querySelector(`[data-e="${k}"]`); if (el) vals[k] = String(el.value || '').trim(); }
    const g = k => String(vals[k] || '').trim();
    const geo = atlas.geo;
    const locOf = n => { n = cleanNm(n); if (!n) return null; if (geo.areaById.has(n)) return { lv: 'area', areas: [n] }; return geo.locate(n) || (HAS_HAN.test(n) ? geo.locateHan(n) : null); };
    const packLoc = loc => ({ lv: loc.lv, areas: loc.areas.slice(), city: loc.city || '', region: loc.region || '' });
    let view0 = null;
    try { view0 = logView(point, S.T || emptyT()); } catch {}
    const users = new Set(userFacs(point.metadata, point.mesId).map(f => f.name));
    // 직접 만든 세력의 이름과 지금 우두머리의 이름은 적힌 그대로 받는다(모델의 답을 받을 때와 같은 규칙)
    const side = raw => sideIn(raw, users, view0 ? view0.heads : null);
    let k = '', fact = null, err = '';
    if (kind === 'lord') {
      const name = koName(g('fa-p')), raw = g('fa-l'), lord = NONE_RE.test(cleanNm(raw)) ? '' : side(raw);
      if (!name) err = '인물 이름을 적어 주세요(예: 장료).';
      else { k = 'p'; fact = factOf('p', { name, lord: lord === name ? '' : lord }); }
    } else if (kind === 'dead' || kind === 'alive') {
      const name = koName(g('fa-p'));
      if (!name) err = '인물 이름을 적어 주세요(예: 여포).';
      else { k = 'p'; fact = factOf('p', { name, state: kind === 'dead' ? '사망' : '생존' }); }
    } else if (kind === 'st' || kind === 'wd') {
      const force = side(g('fa-f')), loc = locOf(g('fa-c'));
      if (!force) err = '세력 이름을 적어 주세요(예: 손책).';
      else if (!loc || !loc.city) err = '지도에 있는 성 이름을 적어 주세요(예: 하비).';
      else { k = 'g'; fact = factOf('g', { force, place: loc.city, loc, action: kind === 'st' ? 'station' : 'withdraw' }); }
    } else if (kind === 'fac') {
      const name = side(g('fa-f')), change = FAC_KO[g('fa-g')] || '', head = change === 'head' ? koName(g('fa-h')) : '';
      let key = '';
      try { key = name && view0 ? view0.sideKey(name) : ''; } catch {}
      if (!name) err = '세력 이름을 적어 주세요(예: 손책).';
      else if (!change) err = '무엇이 바뀌었는지 골라 주세요.';
      else if (change === 'head' && !head) err = '새 우두머리의 이름을 적어 주세요.';
      else if (!key) err = '그 세력을 찾지 못했어요.';
      else { k = 'f'; fact = factOf('f', { key, name, change, head }); }
    } else {
      const place = cleanNm(g('fa-a')), loc = locOf(place);
      if (!loc) err = '지도에 있는 지역이나 성 이름을 적어 주세요(예: 서주).';
      else if (kind === 'off') {
        const officer = koName(g('fa-o'));
        if (!officer) err = '맡은 사람의 이름을 적어 주세요.';
        else { k = 'a'; fact = factOf('a', { place, loc: packLoc(loc), officer, title: g('fa-t') }); }
      } else {
        const co = kind === 'coop' || kind === 'coopx', end = kind === 'coopx' || kind === 'supx';
        const who = co ? koName(g('fa-w')) : cleanNm(g('fa-w')), whom = side(g('fa-m')), what = g('fa-x');
        if (!who || !whom) err = co ? '누가 누구와 협력하는지 적어 주세요.' : '누가 누구를 지지하는지 적어 주세요.';
        else { k = 'a'; fact = factOf('a', co ? { place, loc: packLoc(loc), coop: [{ who, withWhom: whom, what }], end } : { place, loc: packLoc(loc), support: [{ who, whom, what }], end }); }
      }
    }
    const key = factForm.key, fk = factForm.kind;
    if (!fact) { factForm = { key, open: true, kind: fk, msg: err, err: true, vals }; renderAtlas(); return; }
    factBusy = true;
    let row = null;
    try { row = await factPut(point, k, fact); } catch (e) { console.warn('[삼국지 형세도] 사실 적기 실패', e); }
    factBusy = false;
    // 안내는 지도에 보이는 세력 이름으로 적는다(우두머리 이름을 적었어도 그 세력의 이름으로)
    let said = '';
    try { if (row) said = factText(row, (v => n => sideLabel(v.sideName(n)))(logView(point, S.T || emptyT()))); } catch {}
    factForm = row ? { key, open: true, kind: fk, msg: `적었어요 — ${said || factText(row)}`, err: false, vals: {} } : { key, open: true, kind: fk, msg: '저장하지 못했어요.', err: true, vals };
    if (S.open) renderAtlas();
  }
  /** 그 항목을 지금 보는 시점부터 정사 기준으로 돌린다. spec: 'fid:항목'(항목: lord | state | o·c·s | '') */
  async function factReset(spec) {
    const point = controlPoint();
    if (factBusy || !point || !controlPointIsCurrent(point)) return;
    const cut = String(spec).lastIndexOf(':'), fid = spec.slice(0, cut), what = spec.slice(cut + 1);
    const r = (point.metadata.tm_samguk?.facts || []).find(x => x && x.v && !x.off && factRid(x) === fid);
    if (!r) return;
    const v = r.v;
    const fact = r.k === 'p' ? { id: r.id, v: { name: v.name || r.id, reset: what === 'state' ? 'state' : 'lord' } }
      : r.k === 'g' ? { id: r.id, v: { force: v.force, place: v.place, loc: v.loc, reset: 1 } }
        : r.k === 'f' ? { id: r.id, v: { name: v.name || r.id, reset: 1 } }
          : (() => {
            // 누른 그 줄의 관리·관계만 가리킨다(같은 곳의 다른 관리·다른 사람들의 관계는 그대로 둔다)
            const z = what || 'ocs';
            const one = { ...(z.includes('o') && v.officer && { officer: v.officer, title: v.title || '' }), ...(z.includes('c') && { coop: (v.coop || []).map(c => ({ who: c.who, withWhom: c.withWhom || '' })) }),
              ...(z.includes('s') && { support: (v.support || []).map(s => ({ who: s.who, whom: s.whom })) }) };
            return { id: 'z|' + placeKey(v) + '|' + z + '|' + D.hash53(JSON.stringify(one)), v: { place: v.place, loc: v.loc, reset: z, one: 1, ...one } };
          })();
    factBusy = true;
    let row = null;
    try { row = await factPut(point, r.k, fact); } catch (e) { console.warn('[삼국지 형세도] 정사 기준으로 돌리기 실패', e); }
    factBusy = false;
    if (!row) { try { toastr.error('저장하지 못했어요.'); } catch {} }
    if (S.open) renderAtlas();
  }
  /** 새 세력을 만든다(이름·색·우두머리). 지금 보는 시점부터 고를 수 있다 */
  async function facNew() {
    const point = controlPoint();
    if (factBusy || !point || !controlPointIsCurrent(point)) return;
    const vals = { ...factForm.vals };
    for (const k of FA_KEYS) { const el = atBox.querySelector(`[data-e="${k}"]`); if (el) vals[k] = String(el.value || '').trim(); }
    const name = String(vals['fn-n'] || '').trim().slice(0, 12), head = koName(vals['fn-h'] || ''), hue = M.FACTION_HUES[vals['fn-c']] ? vals['fn-c'] : '';
    const key = factForm.key, fk = factForm.kind;
    const fail = msg => { factForm = { key, open: true, kind: fk, msg, err: true, vals }; renderAtlas(); };
    if (!name) return fail('세력 이름을 적어 주세요.');
    if (!hue) return fail('색을 골라 주세요.');
    if (userFacs(point.metadata, Infinity).some(f => f.name === name) || (D.factionOf(name).def && D.factionOf(name).def.names.includes(name))) return fail('이미 있는 이름이에요.');
    const row = { key: 'u:' + uid(), name, hue, head, mesId: point.mesId, anchor: point.anchor, t: Date.now(), n: 1 };
    factBusy = true;
    let ok = false;
    try {
      ok = await landEdit(point, box => {
        if (!Array.isArray(box.facs)) box.facs = [];
        box.facs.push(row);
        return () => { box.facs.splice(box.facs.indexOf(row), 1); };
      });
    } catch (e) { console.warn('[삼국지 형세도] 세력 만들기 실패', e); }
    factBusy = false;
    factForm = ok ? { key, open: true, kind: fk, msg: `만들었어요 — ${name}`, err: false, vals: {} } : { key, open: true, kind: fk, msg: '저장하지 못했어요.', err: true, vals };
    if (S.open) renderAtlas();
  }
  /** 그 시점에 유효한 사실 → { people, places, garrisons, facs }. 모델은 부르지 않는다 */
  function factState(point) {
    const out = { people: [], places: [], garrisons: [], facs: new Map(), exHeads: new Map() };
    const md = point && point.metadata, p = point ? point.mesId : -1;
    if (!md || !md.tm_samguk || p < 0) return out;
    const live = factLive(md, p);
    if (!live.length) return out;
    const manTag = x => (x.r.man ? `메시지 #${x.i}에서 직접 적음` : '');
    const ev = x => ({ quote: x.r.quote || '', at: x.r.man ? '' : x.r.memo ? x.r.at || '줄거리 기억' : '메시지 #' + x.i, ok: true, fid: factRid(x.r), man: manTag(x), i: x.i, y: x.r.y ?? null });
    const people = new Map(), gar = new Map(), area = new Map();
    const same = (a, b, keys) => keys.every(k => (a[k] || '') === (b[k] || ''));
    let seq = 0; // 줄이 적용된 순서(같은 메시지 안의 앞뒤까지): 소속 줄(ls)과 우두머리 교체 줄(hs)의 앞뒤를 견줄 때 쓴다
    for (const x of live) {
      const v = x.r.v, k = x.r.k;
      seq++;
      if (k === 'p') {
        // 사람은 항목별로 가장 나중 값을 쓴다(나중 줄이 소속을 말하지 않았다고 앞서 확인한 소속이 지워지지 않는다)
        const o = people.get(x.r.id) || { name: v.name || x.r.id, lord: null, rel: '', where: '', state: '', why: '', quote: '', at: '', ok: true };
        people.set(x.r.id, o);
        if (v.reset) {
          if (v.reset === 'state') { o.state = ''; o.fs = ''; o.se = null; o.si = null; o.sy = null; }
          else { o.lord = null; o.rel = ''; o.fl = ''; o.li = null; o.ls = null; o.ly = null; o.led = 0; o.why = ''; o.quote = ''; o.at = ''; o.fid = ''; o.man = ''; }
          continue;
        }
        // (카드에 보일 근거는 소속을 말한 줄의 것을 쓴다)
        const lead = v.lord != null || !o.led;
        if (v.lord != null) { o.lord = v.lord; o.rel = v.rel || ''; o.fl = factRid(x.r); o.li = x.i; o.ls = seq; o.ly = x.r.y ?? null; }
        if (v.where) o.where = v.where;
        // (생사는 그 줄의 근거를 따로 들고 간다: 소속을 말한 줄과 생사를 말한 줄이 다를 수 있다)
        if (v.state) { o.state = v.state; o.fs = factRid(x.r); o.si = x.i; o.sy = x.r.y ?? null; const e = ev(x); o.se = { quote: e.quote, at: e.at, why: manTag(x) || v.why || '' }; }
        if (lead) { o.led = v.lord != null ? 1 : o.led; o.why = manTag(x) || v.why || ''; Object.assign(o, ev(x)); }
      } else if (k === 'g') { if (v.reset) gar.delete(x.r.id); else gar.set(x.r.id, { ...v, ...ev(x) }); }
      else if (k === 'f') {
        const prev = out.facs.get(x.r.id) || {}, was = prev.head || '';
        if (v.reset) { out.facs.delete(x.r.id); for (const [n, key] of [...out.exHeads]) if (key === x.r.id) out.exHeads.delete(n); }
        else {
          // 우두머리가 바뀐 뒤의 다른 변화(존속·분열·멸망)는 우두머리를 그대로 둔다. 물러난 우두머리(exHeads: 이름 → 세력)는 따로 적어 둔다
          const head = v.change === 'head' ? v.head || '' : was;
          if (was && was !== head) out.exHeads.set(was, x.r.id);
          if (head) out.exHeads.delete(head);
          // hs: 지금 우두머리가 세력을 맡은 줄의 순서
          out.facs.set(x.r.id, { ...v, ...(head && { head }), ...ev(x), hs: v.change === 'head' ? seq : prev.hs || 0 });
        }
      } else if (v.reset || v.end) {
        const pk = placeKey(v);
        for (const [id, row] of [...area]) {
          if (placeKey(row) !== pk) continue;
          let next = row;
          if (v.reset) {
            const z = String(v.reset);
            // 가리킨 관리·관계만 푼다(one). rc.14까지 적힌 줄은 그 곳의 그 종류를 모두 풀던 것이라 그대로 읽는다
            if (v.one) next = { ...row, ...(z.includes('o') && !!row.officer && row.officer === v.officer && (row.title || '') === (v.title || '') && { officer: '', title: '' }),
              coop: z.includes('c') ? row.coop.filter(c => !(v.coop || []).some(e => same(c, e, ['who', 'withWhom']))) : row.coop,
              support: z.includes('s') ? row.support.filter(s => !(v.support || []).some(e => same(s, e, ['who', 'whom']))) : row.support };
            else next = { ...row, officer: z.includes('o') ? '' : row.officer, title: z.includes('o') ? '' : row.title, coop: z.includes('c') ? [] : row.coop, support: z.includes('s') ? [] : row.support };
          } else {
            next = { ...row, coop: row.coop.filter(c => !(v.coop || []).some(e => same(c, e, ['who', 'withWhom']))), support: row.support.filter(s => !(v.support || []).some(e => same(s, e, ['who', 'whom']))),
              ...(v.officer && row.officer === v.officer && { officer: '', title: '' }) };
          }
          if (next.officer || next.coop.length || next.support.length) area.set(id, next); else area.delete(id);
        }
      } else {
        // 같은 곳의 같은 두 사람 사이 협력·지지는 나중 줄의 내용으로 바뀐다(앞선 줄에서는 그 관계를 뺀다)
        const nc = v.coop || [], ns = v.support || [];
        if (nc.length || ns.length) {
          const pk = placeKey(v);
          for (const [id, row] of [...area]) {
            if (id === x.r.id || placeKey(row) !== pk) continue;
            const coop = row.coop.filter(c => !nc.some(e => same(c, e, ['who', 'withWhom']))), support = row.support.filter(s => !ns.some(e => same(s, e, ['who', 'whom'])));
            if (coop.length === row.coop.length && support.length === row.support.length) continue;
            if (row.officer || coop.length || support.length) area.set(id, { ...row, coop, support }); else area.delete(id);
          }
        }
        area.delete(x.r.id);
        area.set(x.r.id, { ...v, officer: v.officer || '', title: v.title || '', coop: v.coop || [], support: v.support || [], ...ev(x) });
      }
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

  const cleanNm = s => String(s == null ? '' : s).replace(/\s*[(（][^)）]*[)）]\s*/g, '').replace(/[?？]+$/, '').replace(/\s+(?:등|일행|세력|군|부대)$/, '').trim();
  /** 모델이 한자로 적은 이름은 사전에서 한국어 표기를 찾아 바꾼다 */
  const koName = s => {
    s = cleanNm(s);
    if (!s || !HAS_HAN.test(s) || /[가-힣]/.test(s)) return s;
    const keys = lex.hanIndex.get(s) || lex.hanIndex.get(D.simp(s));
    if (keys) return keys.find(k => personKeys.has(k)) || keys[0];
    return s;
  };
  const NONE_RE = /^(?:없음|없다|무|독립|자립|스스로|none|self)?$/i;
  const UNKNOWN_RE = /^(?:모름|불명|미상|불분명|알\s*수\s*없음|해당\s*없음|null|n\/a|unknown|-|\?)$/i;
  const QSTRIP = /[“”"'‘’「」『』\s，,。.！!？?；;：:、·—\-~（）()《》〈〉\[\]]/g;
  const qNorm = s => D.simp(String(s || '').replace(QSTRIP, ''));
  const QDROP = /[“”"'‘’「」『』\s，,。.！!？?；;：:、·—\-~（）()《》〈〉\[\]…]/, QNUM = /[0-9０-９]/;
  /** 견줄 때의 글: 따옴표·문장부호·공백·줄임표를 지우고 간체/번체를 맞춘다. 숫자와 숫자 사이에 낀 부호는 지우지 않는다(1.5만과 15만은 다른 글이다).
   *  → { s: 견줄 글, at·end: 견줄 글의 글자마다 원래 글에서의 자리 } */
  function qPack(v) {
    const cps = Array.from(String(v == null ? '' : v)), at = [], end = [];
    let s = '', o = 0;
    const put = (c, a, b) => { s += c; for (let k = 0; k < c.length; k++) { at.push(a); end.push(b); } };
    for (let i = 0; i < cps.length; i++) {
      const c = cps[i], a = o;
      o += c.length;
      if (!QDROP.test(c)) { put(D.simp(c), a, o); continue; }
      let j = i, run = /\s/.test(c) ? '' : c;
      while (j + 1 < cps.length && QDROP.test(cps[j + 1])) { j++; o += cps[j].length; if (!/\s/.test(cps[j])) run += cps[j]; }
      if (s && QNUM.test(s[s.length - 1]) && j + 1 < cps.length && QNUM.test(cps[j + 1])) put(run || ' ', a, o);
      i = j;
    }
    return { s, at, end };
  }
  const qFlat = v => qPack(v).s;
  /** 근거 구절이 그 메시지의 보낸 글(seg)에 끊김 없이 그대로 있는가 → 그 자리의 원문 구절(없으면 ''). 글이 아닌 근거(배열·숫자)는 받지 않는다.
   *  따옴표·문장부호·공백·간체/번체 차이는 보지 않는다. 짚은 메시지에 없으면 없는 것이다: 다른 메시지에서 같은 문장을 찾아 옮기지 않는다 */
  const quoteIn = (quote, seg) => {
    if (typeof quote !== 'string' || !seg) return '';
    // 줄임표 글자는 양쪽에서 지우고 통째로 견준다: 원문의 ‘……’는 그대로 맞고, 떨어진 두 구절을 ‘…’로 이은 근거는 맞지 않는다
    const q = qFlat(quote);
    if (!q) return '';
    const p = seg.pk || (seg.pk = qPack(seg.text));
    // 숫자를 가운데서 자른 구절은 받지 않는다(‘可支10日’의 ‘可支1’, ‘3,200石’의 ‘200石’: 원문과 다른 수로 읽힌다). 견줄 글에 남은 부호는 숫자 사이의 것뿐이다
    const num = c => !!c && (QNUM.test(c) || QDROP.test(c));
    for (let k = p.s.indexOf(q); k >= 0; k = p.s.indexOf(q, k + 1)) {
      const e = k + q.length;
      if ((QNUM.test(q[0]) && num(p.s[k - 1])) || (QNUM.test(q[q.length - 1]) && num(p.s[e]))) continue;
      return seg.text.slice(p.at[k], p.end[e - 1]);
    }
    return '';
  };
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
  const LAND_RANK = { area: 1, region: 2, city: 3 };
  const iga = s => { const c = String(s).charCodeAt(String(s).length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? '이' : '가'; };

  /* 정사 형세는 시점만으로 정해진다. 한 번 만든 것을 몇 개 기억해 둔다(읽은 결과를 적을 때 같은 시점을 여러 번 본다) */
  const foldCache = new Map();
  const foldAt = T => {
    const k = JSON.stringify([T.year, T.month, T.day, T.season, T.anchor]);
    let v = foldCache.get(k);
    if (!v) { v = atlas.fold('history', T); foldCache.set(k, v); if (foldCache.size > 6) foldCache.delete(foldCache.keys().next().value); }
    return v;
  };
  /** 세력을 적은 이름을 다듬는다: 직접 만든 세력의 이름과 지금 우두머리의 이름(users·heads)은 적힌 그대로, ‘조조군’은 ‘조조’로.
   *  ‘군’으로 끝나는 이름은 그 앞부분이 아는 사람·세력일 때에만 깎는다 */
  const sideIn = (raw, users, heads) => {
    const s = String(raw == null ? '' : raw).trim();
    const own = n => !!n && ((!!users && users.has(n)) || (!!heads && heads.has(n)));
    if (own(s)) return s;
    const name = koName(s), bare = name.replace(/(?:의\s*병력|부대|군|軍|军)$/u, '').trim();
    if (own(name)) return name;
    if (own(bare)) return bare;
    return bare && bare !== name && (personKeys.has(bare) || D.factionOf(bare).def) ? bare : name;
  };
  /** 작중 형세: 그 시점의 정사 형세를 바탕으로, 이 채팅의 이력에서 그 시점까지 확인된 작중 변화(소속·생사·주둔·관리·협력·지지·지배)를 덮는다.
   *  이력이 없는 지역·인물·항목은 그 시점의 정사 그대로다. 모델은 부르지 않는다. point: { metadata, mesId } */
  function logView(point, T) {
    const geo = atlas.geo;
    const base = T && T.year ? foldAt(T) : null;
    const p0 = point ? point.mesId : -1;
    const fx = factState(point);
    const d = { people: fx.people, places: fx.places, garrisons: fx.garrisons };
    const land = landState(point);
    const baseLord = base ? atlas.lordIndex(base) : new Map();
    const P = new Map();
    d.people.forEach(p => { if (p.ok && (p.lord != null || p.state) && !P.has(p.name)) P.set(p.name, p); });
    // 직접 만든 세력: 이름으로, 그리고 지금 우두머리의 이름으로 찾는다
    const users = point ? userFacs(point.metadata, p0) : [];
    const userBy = new Map(), userHead = new Map();
    for (const u of users) userBy.set(u.name, u);
    // 작중에서 우두머리가 바뀐 세력: 새 우두머리의 이름이 그 세력을 가리킨다
    const alias = new Map();
    for (const [key, f] of fx.facs) if (f.head && !userBy.has(f.head)) alias.set(f.head, key);
    // 물러난 우두머리: 따로 적힌 소속이 없으면 그 세력에 남은 사람으로 본다
    const exHead = new Map(fx.exHeads);
    for (const u of users) {
      const now = (fx.facs.get(u.key) || {}).head || u.head;
      if (now && !userBy.has(now)) userHead.set(now, u);
      if (u.head && u.head !== now && !userBy.has(u.head)) exHead.set(u.head, u.key);
    }
    for (const n of [...exHead.keys()]) if (userHead.has(n) || alias.has(n) || userBy.has(n)) exHead.delete(n);
    const headNames = new Set([...userHead.keys(), ...alias.keys()]);
    /** 그 사람이 그 세력을 이끄는 이름인가(조조·손책처럼). 제갈량·관우처럼 세력 명단에만 든 이름은 아니다 */
    const isHead = (n, fac) => !!fac.def && (fac.key === n || (!!base && (base.headOf(fac.key) || {}).name === n)
      || (!!fac.def.label && !!T && !!T.year && fac.def.names.includes(n) && fac.def.label(T.year, n) === n));
    const facOf = n => {
      const u = userBy.get(n) || userHead.get(n);
      if (u) return { key: u.key, def: null, user: u };
      const p = P.get(n), k = alias.get(n) || (p && p.lord != null ? '' : exHead.get(n)) || '';
      if (k) { const u2 = users.find(x => x.key === k); return u2 ? { key: k, def: null, user: u2 } : { key: k, def: D.factionOf(k).def }; }
      const fac = D.factionOf(n);
      // 작중에서 소속이 따로 확인된 사람은 세력 명단에 이름이 있다는 것만으로 옛 세력으로 치지 않는다(스스로 그 세력을 이끄는 이름이 아니면 제 이름의 세력이다)
      if (p && p.lord != null && fac.def && !isHead(n, fac)) return { key: n, def: null };
      return fac;
    };
    // 소속의 사슬(세력이 끝났는지는 보지 않는다): 작중 줄이 있으면 그 값, 없으면 정사.
    // 지금 세력을 이끄는 사람은 사슬의 꼭대기다: 정사에서 따르던 사람에게로 더 올라가지 않는다(백로회를 이어받은 장비를 유비군으로 치지 않는다)
    const lord0 = n => { if (userHead.has(n) || userBy.has(n) || alias.has(n)) return ''; const p = P.get(n); if (p && p.lord != null) return p.lord === n ? '' : p.lord; return exHead.has(n) ? '' : baseLord.get(n) || ''; };
    const top0 = n => { n = cleanNm(n); const seen = new Set(); let l; while ((l = lord0(n)) && !seen.has(n)) { seen.add(n); n = l; } return n; };
    /* 세력을 이끌게 된 뒤에 그 사람의 소속이 다른 세력으로 따로 적혔는가(손책군을 이어받은 손권이 그 뒤 조조에게 귀순).
       그러면 그 사람은 제 소속 줄을 따른다. 세력은 그대로 남는다(그 이름을 따르던 사람들은 그 세력 소속 그대로: 소속은 세력 기준).
       소속 없음·독립으로 적힌 줄, 제 세력을 다시 가리킨 줄은 우두머리 그대로다. key: 그 사람이 이끄는 세력 */
    const headLeft = (n, key) => {
      const p = P.get(n);
      if (!p || !p.lord || p.lord === n) return false;
      const f = fx.facs.get(key), u = userHead.get(n);
      const later = f && f.head === n ? (p.ls || 0) > (f.hs || 0) : !!u && Number.isInteger(p.li) && p.li > u.mesId;
      return later && facOf(top0(p.lord)).key !== key;
    };
    const baseTop = n => { n = cleanNm(n); const seen = new Set(); let l; while ((l = baseLord.get(n)) && !seen.has(n)) { seen.add(n); n = l; } return n; };
    // 색: 정사 화면의 색을 그대로 쓰고, 작중에 새로 선 세력에게는 남는 색을 준다(직접 만든 세력은 고른 색)
    const factions = {};
    if (base) Object.entries(base.factions).forEach(([k, v]) => { factions[k] = { ...v }; });
    const renamed = new Map(); // 작중에서 우두머리가 바뀐 세력: 열쇠 → 정사의 이름(지도 글씨를 새 이름으로 바꿀 때 쓴다)
    for (const [key, f] of fx.facs) if (f.head && factions[key] && !/^(?:위|촉한|오|서진)$/.test(factions[key].name)) { renamed.set(key, factions[key].name); factions[key].name = f.head; }
    const usedHue = new Set(Object.values(factions).map(f => f.hue));
    const FREE = ['olive', 'brown', 'gray2', 'aqua', 'pink', 'purple', 'yellow', 'orange', 'gray'];
    /** 세력을 이 그림의 색에 올리고 열쇠를 돌려준다. t: 그 세력을 가리킨 이름 */
    const reg = (fac, t) => {
      if (!fac.key) return '';
      if (!factions[fac.key]) {
        if (fac.user) factions[fac.key] = { name: fac.user.name, hue: fac.user.hue };
        else {
          let hue = fac.def ? fac.def.hue : null;
          if (!hue || usedHue.has(hue)) hue = FREE.find(x => !usedHue.has(x)) || 'gray';
          const f = fx.facs.get(fac.key);
          factions[fac.key] = { name: f && f.head ? f.head : fac.def && fac.def.label && T && T.year ? fac.def.label(T.year, t) : fac.def && !fac.def.names.includes(t) ? fac.key : t, hue };
        }
        usedHue.add(factions[fac.key].hue);
      }
      return fac.key;
    };
    /** 이름(우두머리·세력·그 밑의 사람)이 가리키는 세력 */
    const sideFac = n => facOf(top0(n));
    const sideKey = n => sideFac(n).key;
    const sideName = n => { const t = top0(n), k = reg(facOf(t), t); return k ? factions[k].name : t; };
    /* 세력이 끝났는가(멸망·분열).
       · 작중에서 그 세력의 변화가 확인됐으면(세력 줄) 그대로 따른다: 멸망·분열이면 끝난 것, 우두머리 교체·존속이면 이어지는 것.
       · 작중에서 바뀌지 않은 세력은 그 시점의 정사를 따른다. 다만 정사에서 끝난 해보다 뒤의 작중 시점에 그 세력의 이름으로 확인된 사실(소속·주둔·지배)이 있으면
         작중에서 살아 있는 것이다: 정사의 멸망만으로 없애지 않는다. */
    const years = new Map();
    const yearAt = i => { if (!years.has(i)) { let y = null; try { const s = statusNear(i); y = s && s.t ? s.t.year || null : null; } catch {} years.set(i, y); } return years.get(i); };
    const rowYear = (y, i) => (y != null ? y : Number.isInteger(i) && i >= 0 ? yearAt(i) : null);
    let seenY = null;
    const lastSeen = key => {
      if (!seenY) {
        seenY = new Map();
        const put = (k, y) => { if (k && y != null && !(seenY.get(k) >= y)) seenY.set(k, y); };
        for (const p of P.values()) if (p.lord) put(facOf(top0(p.lord)).key, rowYear(p.ly, p.li));
        for (const g of d.garrisons) if (g.action === 'station') put(sideKey(g.force), rowYear(g.y, g.i));
        for (const tid of land.ids) { const r = land.resolve(tid).row; if (r && r.tid === tid) put(r.key, rowYear(r.raw.y, r.i)); }
      }
      return seenY.get(key);
    };
    const endCache = new Map();
    const ended = fac => {
      if (!fac || !fac.key) return false;
      if (endCache.has(fac.key)) return endCache.get(fac.key);
      let out = false;
      const f = fx.facs.get(fac.key);
      if (f) out = f.change === 'end' || f.change === 'split';
      else if (!fac.user && base && T.year) {
        let endY = null;
        if (fac.def) { if (fac.def.end != null && T.year > fac.def.end) endY = fac.def.end; }
        else if (base.isDead(fac.key) || base.heldOut(fac.key)) endY = (atlas.personInfo(base, fac.key) || {}).deadYear || T.year - 1;
        if (endY != null) { const y = lastSeen(fac.key); out = !(y != null && y > endY); }
      }
      endCache.set(fac.key, out);
      return out;
    };
    /** 그 사람의 지금 소속. log: 작중 기준인가 · none: 어느 세력에도 속하지 않음 · unknown: 소속이 달라진 뒤 그 세력이 끝나 지금 소속을 모름(last: 마지막 소속) */
    const sides = new Map();
    const sideOf = n => {
      n = cleanNm(n);
      if (sides.has(n)) return sides.get(n);
      let s;
      const p = P.get(n), uh = userHead.get(n);
      const hk = uh ? uh.key : alias.get(n) || '';
      // 지금 세력을 이끄는 사람(직접 만든 세력의 우두머리, 작중에서 세력을 이어받은 새 우두머리): 정사에서 따르던 사람이 아니라 그 세력의 사람이다.
      // 그 세력이 끝났으면(멸망·분열) 구성원과 같이 ‘현재 소속 미상’이다
      if (hk && !headLeft(n, hk)) {
        const fac = facOf(n), k = reg(fac, n), nm = k ? factions[k].name : n;
        s = ended(fac) ? { log: true, lord: '', key: '', name: '', unknown: true, last: sideLabel(nm) } : { log: true, lord: '', key: k, name: nm, head: true };
      } else if (p && p.lord != null) {
        if (!p.lord || p.lord === n) s = { log: true, lord: '', key: '', name: '', none: true };
        else {
          const t = top0(p.lord), fac = facOf(t);
          s = ended(fac) ? { log: true, lord: '', key: '', name: '', unknown: true, last: sideLabel(sideName(p.lord)) } : { log: true, lord: p.lord, key: fac.key, name: sideName(p.lord) };
        }
      } else if (exHead.has(n)) {
        const fac = facOf(n), k = reg(fac, n), nm = k ? factions[k].name : '';
        s = ended(fac) ? { log: true, lord: '', key: '', name: '', unknown: true, last: sideLabel(nm) } : { log: true, lord: (fx.facs.get(k) || {}).head || nm, key: k, name: nm };
      } else {
        const b = baseLord.get(n) || '';
        s = b ? { log: false, lord: b, key: facOf(top0(b)).key, name: sideName(b) } : { log: false, lord: '', key: '', name: '' };
      }
      sides.set(n, s);
      return s;
    };
    const isDeadLog = n => { const p = P.get(n); return !!p && /사망|전사|처형|자결|죽/.test(p.state); };
    /** 정사에서는 죽은 때인데 작중에서는 살아 있는가: 생존이 확인됐거나, 정사에서 죽은 해보다 뒤의 작중 시점에 소속이 확인됐다 */
    const aliveLog = n => {
      const p = P.get(n);
      if (!p || !base || !base.isDead(n) || isDeadLog(n)) return false;
      if (/생존|살아|생환/.test(p.state)) return true;
      if (p.lord == null) return false;
      const dy = (atlas.personInfo(base, n) || {}).deadYear, y = rowYear(p.ly, p.li);
      return dy != null && y != null && y > dy;
    };
    const lordNow = n => sideOf(n).lord;
    const top = n => { n = cleanNm(n); const seen = new Set(); let l; while ((l = lordNow(n)) && !seen.has(n)) { seen.add(n); n = l; } return n; };
    // 소속이 정사와 다른가: 정사 쪽 소속을 아는 사람만 ‘달라졌다’고 한다. 세력으로 견준다(같은 세력 안에서 따르는 사람이 달라진 것은 바뀐 것이 아니다)
    const lordChanged = n => {
      n = cleanNm(n);
      const s = sideOf(n), b = baseLord.get(n) || '';
      if (!s.log || s.head || !b) return false;
      return !!s.unknown || !!s.none || s.key !== facOf(baseTop(n)).key;
    };
    const facKey = n => {
      n = cleanNm(n);
      if (!n) return '';
      const u = userBy.get(n);
      if (u) return reg({ key: u.key, def: null, user: u }, n);
      const s = sideOf(n);
      if (s.head) return reg(facOf(n), n);
      if (s.unknown) return '';
      if (s.lord) { const t = top0(s.lord); return reg(facOf(t), t); }
      const fac = facOf(n);
      // 작중에서 어느 세력에도 속하지 않게 된 사람은 옛 주군의 색으로 칠하지 않는다(스스로 세력을 이끄는 이름이면 그 세력)
      if (s.none && !isHead(n, fac) && !fac.user) return reg({ key: n, def: null }, n);
      return reg(fac, n);
    };
    const srcTag = x => x.at || '';
    const changes = [], added = [], same = [];
    const ov = { factions, areas: {}, courts: base ? base.ov.courts.slice() : [], here: (T && T.here) || null };
    const fills = {}, hatch = base ? { ...base.detail.hatch } : {}, cities = {};
    if (base) {
      Object.entries(base.detail.fills).forEach(([r, v]) => { fills[r] = { ...v }; });
      Object.entries(base.detail.cities).forEach(([c, list]) => { cities[c] = list.map(x => ({ ...x })); });
      Object.entries(base.ov.areas).forEach(([a, list]) => { ov.areas[a] = list.map(x => (renamed.get(x.f) === x.name ? { ...x, name: factions[x.f].name } : { ...x })); });
    }
    const whereLoc = w => (w ? geo.locate(w) || (HAS_HAN.test(w) ? geo.locateHan(w) : null) : null);
    // 세력: 작중에서 확인된 멸망·분열·우두머리 교체
    for (const [key, f] of fx.facs) {
      const nm = (users.find(u => u.key === key) || {}).name || f.name || key;
      changes.push({ kind: '세력', quote: f.quote, at: srcTag(f), why: f.man || '', fid: f.fid || '', zk: '', text: `${sideLabel(nm)}: 작중에서 ${FAC_CHANGE[f.change] || '변화'}${f.head ? `(우두머리 ${f.head})` : ''}` });
    }
    // 사람: 항목별로(소속·생사) 작중 기준인 것
    for (const p of P.values()) {
      const b = baseLord.get(p.name) || '';
      const deadBase = base ? base.isDead(p.name) : false;
      if (p.state) {
        const sev = { who: p.name, ...(p.se || {}), fid: p.fs || '', zk: 'state', kind: '생사' };
        const dead = isDeadLog(p.name);
        if (dead && !deadBase) changes.push({ ...sev, text: `${p.name}: 작중에서는 죽었다 (정사에서는 이때 살아 있음)` });
        else if (!dead && deadBase && !/행방불명|불명/.test(p.state)) changes.push({ ...sev, text: `${p.name}: 작중에서는 살아 있다 (정사에서는 이때 이미 죽음)` });
        else same.push({ ...sev, text: `${p.name}: ${p.state}` });
      } else if (aliveLog(p.name)) changes.push({ who: p.name, quote: p.quote, at: srcTag(p), fid: p.fl || '', zk: 'lord', kind: '생사', text: `${p.name}: 작중에서는 살아 있다 (정사에서는 이때 이미 죽음)` });
      if (p.lord == null) continue;
      const ev = { who: p.name, quote: p.quote, at: srcTag(p), why: p.why, fid: p.fl || '', zk: 'lord', kind: '소속' };
      const s = sideOf(p.name);
      if (s.head) continue;
      const relTxt = p.rel && !/휘하/.test(p.rel) ? `(${short(p.rel, 14)})` : '';
      const now = s.unknown ? `현재 소속 미상 · 마지막 소속 ${s.last}` : s.none ? '소속 없음' : `${sideLabel(s.name)} 소속${relTxt}`;
      if (s.unknown || (b && lordChanged(p.name))) changes.push({ ...ev, text: `${p.name}: ${b ? `정사 ${sideLabel(sideName(b))} → 작중 ` : ''}${now}` });
      else if (b) same.push({ ...ev, text: `${p.name}: ${now}` });
      else added.push({ ...ev, text: `${p.name}: ${now}` });
    }
    // 주둔은 지휘관 개인의 생사나 위치와 별도로, 세력과 거점별로 바꾼다.
    const deployments = d.garrisons || [];
    const sameSite = (a, b) => !!a && !!b && !!a.city && a.city === b.city;
    const historicalForce = n => D.factionOf(baseTop(n)).key;
    const withdrawn = (site, n) => deployments.some(g => g.action === 'withdraw' &&
      sameSite(g.loc, site) && sideKey(g.force) === historicalForce(n));
    const rowsByArea = new Map();
    for (const row of d.places) {
      if (!row.ok || !(row.officer || row.coop.length || row.support.length)) continue;
      for (const area of row.loc.areas) {
        if (!rowsByArea.has(area)) rowsByArea.set(area, []);
        rowsByArea.get(area).push(row);
      }
    }
    for (const g of deployments) {
      const site = g.loc.city, area = g.loc.areas[0], f = reg(sideFac(g.force), top0(g.force));
      if (!site || !f) continue;
      let marks = cities[site] || [];
      let areaMarks = ov.areas[area] || [];
      if (g.action === 'withdraw') {
        marks = marks.filter(x => x.kind !== 'station' || x.f !== f);
        const another = base?.areas[area]?.sts.some(s => historicalForce(s.name) === f && !withdrawn(s.loc, s.name))
          || deployments.some(s => s.action === 'station' && sideKey(s.force) === f && s.loc.areas[0] === area);
        if (!another) areaMarks = areaMarks.filter(x => !(x.st && x.f === f));
      } else {
        if (!marks.some(x => x.kind === 'station' && x.f === f)) marks.push({ f, kind: 'station' });
        if (!areaMarks.some(x => x.f === f)) areaMarks.push({ f, name: factions[f].name, st: true });
      }
      cities[site] = marks;
      ov.areas[area] = areaMarks;
      const inBase = base?.areas[area]?.sts.some(s => sameSite(s.loc, g.loc) && historicalForce(s.name) === f);
      const item = { kind: '주둔', where: site, quote: g.quote, at: srcTag(g), fid: g.fid || '', zk: '', why: g.man || '',
        text: site + ' · ' + sideLabel(factions[f].name) + ' ' + (g.action === 'withdraw' ? '철수' : '주둔') };
      if ((g.action === 'withdraw') === !!inBase) changes.push(item); else same.push(item);
    }
    Object.keys(cities).forEach(c => { if (!cities[c].length) delete cities[c]; });

    /* 지배권: 정사 바탕 위에 이 채팅의 이력을 지금 시점까지 덮는다.
       주 단위의 줄은 주 전체를, 군 단위는 그 군만, 성 단위는 그 성의 표식만 바꾼다(하비성의 변화는 하비성에만). */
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
        const u = users.find(x => x.key === row.key);
        if (u) return reg({ key: u.key, def: null, user: u }, u.name);
        if (typeof row.raw.name !== 'string' || typeof row.raw.hue !== 'string') return '';
        const hue = usedHue.has(row.raw.hue) && !/^u:/.test(row.key) ? FREE.find(x => !usedHue.has(x)) || row.raw.hue : row.raw.hue;
        usedHue.add(hue);
        factions[row.key] = { name: row.raw.name, hue };
      }
      return row.key;
    };
    const ownCache = new Map();
    /** 지금 시점에 그 거점을 쥔 세력과, 그렇게 정한 이력의 줄(없으면 정사 바탕). reset: 정사 기준으로 되돌린 줄 */
    const ownerOf = tid => {
      if (!ownCache.has(tid)) {
        const res = land.resolve(tid), key = landKey(res.row);
        ownCache.set(tid, key ? { key, row: res.row } : { key: baseKey(tid), row: null, reset: res.reset });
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
        if (!o) continue;
        if (!o.row) {
          // 주 전체가 작중 기준이어도 정사 기준으로 되돌린 군은 정사의 색으로 둔다
          if (o.reset && own.row) { const fill = base && base.detail.fills[region]; if (fill) fills[region] = { ...fill }; else delete fills[region]; if (base && base.detail.hatch[region]) hatch[region] = base.detail.hatch[region]; }
          continue;
        }
        if (o.row.tid !== info.tid) continue;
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
    const lands = [];
    for (const [a, won] of landWon) for (const w of won) {
      const b = baseKey(w.info.tid), row = w.row;
      lands.push({ tid: w.info.tid, area: a, info: w.info, row, key: w.key, changed: w.key !== b,
        text: `${landLabel(w.info)}: ${w.key !== b ? `${b ? `정사 ${facName(b)} → ` : ''}작중 ${facName(w.key)}` : `${facName(w.key)} (정사와 같음)`}`,
        quote: row.src === 'model' ? row.raw.quote : '', at: row.src === 'model' ? (row.memo ? '줄거리 기억' : '메시지 #' + row.i) : `메시지 #${row.i}에서 직접 지정` });
    }
    // 고를 수 있는 세력: 지도에 있는 세력, 이 채팅에서 확인된 우두머리, 써 본 세력, 직접 만든 세력
    const palette = new Map();
    const offer = key => { if (key && factions[key] && !palette.has(key)) palette.set(key, { key, name: factions[key].name, hue: factions[key].hue }); };
    // (고쳐서 지도에서 사라진 세력도 다시 고를 수 있게, 고치기 전의 정사 지도에 있던 세력을 먼저 싣는다)
    for (const m of base ? [base.ov.areas, base.detail.fills, base.detail.cities, ov.areas, fills, cities] : [ov.areas, fills, cities]) {
      Object.values(m).flat().forEach(x => offer(x.f));
    }
    for (const p of P.values()) if (p.lord) offer(facKey(p.lord));
    for (const tid of land.ids) for (const row of land.rowsOf(tid)) if (row.key && row.i >= 0 && row.i <= p0) offer(landKey(row));
    for (const u of users) offer(reg({ key: u.key, def: null, user: u }, u.name));
    const userNames = new Set(users.map(u => u.name));
    /** 이름(우두머리·세력)을 이 그림의 세력으로 바꾼다. 처음 보는 이름이면 남는 색을 준다 */
    const choiceFor = raw => {
      const name = sideIn(raw, userNames, headNames);
      if (!name || NONE_RE.test(name) || UNKNOWN_RE.test(name)) return null;
      // (소속을 모르게 된 사람이 차지한 땅은 옛 세력의 색으로 칠하지 않는다: 제 이름의 세력으로 둔다)
      const key = userBy.has(name) ? reg(facOf(name), name) : factions[name] ? name
        : sideOf(name).unknown ? reg({ key: name, def: null }, name) : facKey(name) || reg(facOf(name), name);
      return key && factions[key] ? { key, name: factions[key].name, hue: factions[key].hue } : null;
    };
    const control = { point, land, choices: [...palette.values()], ownerOf, baseKey, choiceFor, facName, lands, won: landWon };

    const person = (n, extra = {}) => { n = cleanNm(n); const s = sideOf(n); return { name: n, f: facKey(n), lord: s.lord, side: s.unknown ? '소속 미상' : s.lord ? sideLabel(s.name) : '', chg: lordChanged(n), ...extra }; };
    const kindsOf = r => (r.officer ? 'o' : '') + (r.coop.length ? 'c' : '') + (r.support.length ? 's' : '');
    function card(a) {
      const bc = base ? atlas.areaCard(base, a) : null;
      const out = bc ? JSON.parse(JSON.stringify(bc)) : { id: a, blocks: [], lost: [], notes: [], sources: [], basis: '' };
      out.logs = [];
      if (!out.blocks.length) out.blocks.push({ place: '', officers: [], deFacto: [], stationed: [], support: [], coop: [] });
      // 1) 정사 칸의 사람들: 작중에서 죽었으면 빼고, 소속이 달라졌으면 정사의 관직을 그대로 붙이지 않는다(작중에서 맡은 자리가 확인되면 아래에서 다시 넣는다)
      for (const b of out.blocks) {
        for (const key of ['officers', 'stationed']) {
          b[key] = b[key].filter(o => {
            const n = cleanNm(o.name);
            if (key === 'stationed') return !withdrawn(whereLoc(o.where) || whereLoc(b.place), n);
            const pp = P.get(n);
            if (isDeadLog(n)) { out.logs.push({ text: n + ': 작중에서 죽어 이 지역 명단에서 뺐어요', ...(pp.se || {}) }); return false; }
            if (lordChanged(n)) { out.logs.push({ text: n + ': 작중에서 소속이 달라져 정사의 관직은 뺐어요', quote: pp.quote, at: srcTag(pp) }); return false; }
            return true;
          }).map(o => { const n = cleanNm(o.name); if (!P.has(n) && !baseLord.has(n)) return o; if (key === 'stationed') return o; const pr = person(n); return { ...o, f: P.has(n) ? pr.f || o.f : o.f, lord: pr.lord, side: pr.side, chg: pr.chg }; });
        }
      }
      // 2) 이 지역에서 확인된 관리·협력·지지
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
        r.coop.filter(c => c.withWhom && c.withWhom !== r.officer).forEach(c => { const old = b.coop.find(x => x.a === c.who && x.b === c.withWhom); if (old) Object.assign(old, { role: c.what || old.role || '', log: true }); else b.coop.push({ a: c.who, b: c.withWhom, role: c.what, log: true }); });
        r.support.forEach(s => { const old = b.support.find(x => x.who === s.who && x.whom === s.whom); if (old) Object.assign(old, { note: s.what || old.note || '', log: true }); else b.support.push({ who: s.who, whom: s.whom, note: s.what, log: true }); });
        out.logs.push({ text: `${r.place}: ${[r.officer ? `관리 ${r.officer}${r.title ? `(${r.title})` : ''}` : '', r.coop.length ? `협력 ${r.coop.map(c => `${c.who}${c.withWhom ? '→' + c.withWhom : ''}${c.what ? ' ' + c.what : ''}`).join('·')}` : '', r.support.length ? `지지 ${r.support.map(s => `${s.who}→${s.whom}${s.what ? ' ' + s.what : ''}`).join('·')}` : ''].filter(Boolean).join(' · ') || '확인됨'}`, quote: r.quote, at: srcTag(r), fid: r.fid || '', zk: kindsOf(r), why: r.man || '' });
      }
      for (const g of deployments.filter(x => x.loc.areas[0] === a)) {
        const site = g.loc.city, f = sideKey(g.force);
        out.logs.push({ text: `${site}: ${sideLabel(facName(f) || g.force)} ${g.action === 'withdraw' ? '철수' : '주둔'}`, quote: g.quote, at: srcTag(g), fid: g.fid || '', zk: '', why: g.man || '' });
        if (g.action !== 'station') continue;
        const existing = out.blocks.some(b => b.stationed.some(o =>
          sameSite(whereLoc(o.where) || whereLoc(b.place), g.loc) && historicalForce(o.name) === f));
        if (existing) continue;
        let b = out.blocks.find(x => sameSite(whereLoc(x.place), g.loc) || x.place === site);
        if (!b) {
          b = { place: site, officers: [], deFacto: [], stationed: [], support: [], coop: [] };
          out.blocks.push(b);
        }
        b.stationed.push({ name: g.force, f, where: site, log: true, quote: g.quote, at: srcTag(g) });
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
        if (w.row.src === 'model') out.logs.push({ text: `${landLabel(w.info)}: 지배 세력 ${factions[w.key].name}`, quote: w.row.raw.quote, at: w.row.memo ? '줄거리 기억' : '메시지 #' + w.row.i });
      }
      // 작중에서 우두머리가 바뀐 세력: 정사 칸의 실세 이름을 새 우두머리로 적는다(땅과 소속은 그대로 그 세력의 것이다)
      for (const block of out.blocks) block.deFacto = block.deFacto.map(o => {
        if (o.land || o.head) return o;
        const n = cleanNm(o.name), fk = D.factionOf(n).key, f = fx.facs.get(fk);
        // 작중에서 무너지거나 갈라진 세력: 땅의 기록은 그대로 두고, 그 사실만 밝힌다
        if (f && (f.change === 'end' || f.change === 'split')) return { ...o, side: f.change === 'end' ? '작중 멸망' : '작중 분열', log: true };
        if (f && f.head && n !== f.head) return { ...o, name: f.head, f: fk, log: true, chg: true };
        // 우두머리가 작중에서 죽었는데 뒤를 이은 사람이 확인되지 않았다: 땅은 그 세력의 것으로 그대로 두고, 죽었다는 것만 밝힌다
        return isDeadLog(n) ? { ...o, side: '작중 사망', log: true } : o;
      });
      const seenStations = new Set();
      for (const block of out.blocks) {
        block.stationed = block.stationed.flatMap(o => {
          const leader = o.log ? o.name : baseTop(o.name);
          const faction = o.log ? sideFac(leader) : D.factionOf(leader);
          const loc = whereLoc(o.where) || whereLoc(block.place);
          const key = JSON.stringify([loc?.city || o.where || block.place, faction.key]);
          if (seenStations.has(key)) return [];
          seenStations.add(key);
          const label = o.log ? facName(reg(faction, top0(leader))) || leader : faction.def?.label && T?.year ? faction.def.label(T.year, leader) : leader;
          return [{ ...o, name: leader, f: faction.key, forceLabel: sideLabel(label) }];
        });
      }
      out.blocks = out.blocks.filter((b, i) => i === 0 || b.officers.length || b.deFacto.length || b.stationed.length || b.support.length || b.coop.length);
      return out;
    }
    function personView(name) {
      name = cleanNm(name);
      const bi = base ? atlas.personInfo(base, name) : null;
      const out = bi ? JSON.parse(JSON.stringify(bi)) : { name, when: '', subs: [], backers: [], coop: [], sources: [], old: false, dead: false, deadYear: null };
      const p = P.get(name) || null, s = sideOf(name), b = baseLord.get(name) || '';
      out.log = !!p || !!s.head;
      out.lord = s.lord;
      out.side = s.head || s.lord ? sideLabel(s.name) : '';
      out.none = !!s.none; out.unknown = !!s.unknown; out.last = s.last || ''; out.head = !!s.head;
      out.sideLog = !!s.log;
      out.baseLord = b;
      out.baseSide = b ? sideLabel(sideName(b)) : '';
      out.lordChanged = lordChanged(name);
      out.rel = p ? p.rel : '';
      out.where = p ? p.where : '';
      out.why = p ? p.why : '';
      out.quote = p ? p.quote : '';
      out.at = p ? srcTag(p) : '';
      if (isDeadLog(name)) { if (!out.dead) out.deadLog = true; out.dead = true; }
      else if (out.dead && aliveLog(name)) { out.dead = false; out.aliveLog = true; }
      // 휘하: 정사 명단에서 작중에 떠난 사람을 빼고, 작중에 들어온 사람을 더한다
      out.left = [];
      out.subs = out.subs.filter(x => {
        const n = cleanNm(x.name), pp = P.get(n);
        if (isDeadLog(n)) { out.left.push({ name: n, why: '작중에서 죽음', ...(pp.se || {}) }); return false; }
        // 작중에서 다른 세력을 이끌게 됐거나(이어받은 우두머리) 다른 사람을 따르게 된 사람은 정사의 휘하 명단에서 뺀다
        const sn = sideOf(n);
        if (sn.log && (sn.head || (pp && pp.lord != null ? pp.lord : sn.lord) !== name)) { out.left.push({ name: n, why: sn.head ? `작중에서 ${sideLabel(sn.name)} 우두머리` : sn.unknown ? '작중에서 소속 미상' : sn.lord ? `작중에서 ${sideLabel(sn.name)} 소속` : '작중에서 떠남', quote: pp ? pp.quote : '', at: pp ? srcTag(pp) : '' }); return false; }
        return true;
      });
      const have = new Set(out.subs.map(x => cleanNm(x.name)));
      for (const q of P.values()) if (q.lord === name && !have.has(q.name) && !isDeadLog(q.name) && sideOf(q.name).lord === name) { have.add(q.name); out.subs.push({ name: q.name, role: q.rel || '', note: q.why || '', log: true, chg: lordChanged(q.name), quote: q.quote, at: srcTag(q) }); }
      return out;
    }
    return {
      log: true, control, base, track: 'history', T,
      label: base ? base.label : '시점 미상',
      factions, ov, detail: { factions, fills, hatch, cities, courtCities: base ? base.detail.courtCities.slice() : [] },
      card, person: personView, topOf: top, baseTop, sideOf, sideName, sideKey, changed: lordChanged, facts: fx, users,
      maybe: base ? base.maybe : [], anchor: base ? base.anchor : null, lastPast: base ? base.lastPast : null, next: base ? base.next : null,
      changes, added, same, fixes: factFixes(point, n => sideLabel(sideName(n))), canFix: !!(point && point.anchor), fixAt: p0, heads: headNames,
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
  /* 읽는 중인 요청은 채팅마다 하나만 둔다. 다른 채팅에 다녀와도 남아 있어서, 답을 기다리는 같은 분석을 또 부르지 않는다 */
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

  /* ───────── 원문 읽기: 원문 → 사건 → 세 가지 검사 → 이력 ─────────
     사건의 뜻(귀순인지 협력인지, 점령인지 주둔인지, 소문인지 실제인지, 회상인지 새 일인지)은 모델이 판단한다.
     확장은 ① 읽을 원문을 준비하고 ② 사건마다 근거 셋(이번에 보낸 메시지인가 · 근거가 비어 있지 않은가 · 근거가 바로 그 메시지의 보낸 글에 있는가)을 검사하고
     ③ 통과한 변화를 그 메시지에 걸어 저장한다. 하나라도 어긋난 사건은 그 사건만 버린다(다른 메시지에서 찾아 옮기거나, 보류하거나, 다시 묻지 않는다).
     호출이 실패하거나 답이 잘렸거나 답 전체를 읽을 수 없으면 그 구간의 답을 통째로 버리고 멈춘다(앞 구간까지의 결과는 남는다). */
  const LOG_SYS = '너는 삼국지 롤플레이의 원문을 읽고 세력 형세가 실제로 바뀐 사건을 찾아 적는 분석가다. 원문에 적힌 것만 쓰고 요청한 JSON만 출력한다.';
  /** 지금까지 확정된 작중 형세(정사와 달라졌거나 정사에 없는 것)를 줄글로. 직접 고친 값도 확정된 사실로 싣는다 */
  function startDigest(view) {
    const head = [], rest = [];
    const used = new Set([...view.control.lands.map(x => x.key), ...view.facts.garrisons.map(g => view.sideKey(g.force)), ...view.facts.people.map(p => view.sideOf(p.name).key)]);
    for (const u of view.users) if (used.has(u.key)) { const hd = (view.facts.facs.get(u.key) || {}).head || u.head; head.push(`- 세력 ‘${u.name}’${hd ? `(우두머리 ${hd})` : ''}: 이 이야기에서 새로 선 세력`); }
    for (const [key, f] of view.facts.facs) head.push(`- ${sideLabel((view.users.find(u => u.key === key) || {}).name || f.name || key)}: ${FAC_CHANGE[f.change] || '변화'}${f.head ? `, 지금 우두머리 ${f.head}` : ''}`);
    for (const x of view.control.lands) head.push(`- ${landLabel(x.info)}: ${sideLabel(view.control.facName(x.key))}이 지배`);
    for (const g of view.facts.garrisons) head.push(`- ${g.place}: ${sideLabel(g.force)} ${g.action === 'withdraw' ? '철수함(병력 없음)' : '주둔 중'}`);
    for (const r of view.facts.places) head.push('- ' + factText({ k: 'a', v: r }));
    for (const p of view.facts.people) {
      const s = view.sideOf(p.name);
      const side = p.lord == null ? '' : s.unknown ? `현재 소속 미상(마지막 소속 ${s.last})` : s.none ? '어느 세력에도 속하지 않음' : `${sideLabel(s.name)} 소속`;
      const bits = [side, p.state || ''].filter(Boolean);
      if (bits.length) rest.push(`- ${p.name}: ${bits.join(' · ')}`);
    }
    // 확정된 것은 줄이지 않고 모두 싣는다(빠진 것은 모델이 정사 그대로라고 읽는다). 길어지면 확인창의 예상 입력 토큰이 그만큼 늘어난다
    return [...head, ...rest];
  }
  /** 한 구간의 요청문을 만든다. segs: 메시지 번호 → 보낸 글(근거 구절은 이 글에서만 확인한다) */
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
        if (s && s.from === i && s.t && s.t.year) when = atlas.timeLabel({ ...emptyT(), year: s.t.year, month: s.t.month, season: s.t.season, eraKo: s.t.eraKo || '' }) + (s.t.seat ? ' · ' + s.t.seat : '');
      } catch {}
      // 본문이 없는 글(상태창·추적 태그뿐인 글)은 보내지 않는다: 태그 안의 글은 원문이 아니어서 근거가 될 수 없다. 때와 곳만 다음 글의 머리말로 넘긴다
      if (!body) { if (when) carry = when; continue; }
      when = when || carry;
      carry = '';
      segs.set(i, { text: body, anchor: controlAnchor(m) });
      rows.push(`〈#${i} ${m.is_user ? '사용자' : '상대'} ${m.name || ''}${when && when !== lastWhen ? ` | ${when}` : ''}〉\n${body}`);
      if (when) lastWhen = when;
    }
    const geo = atlas.geo;
    const areaList = map.overview.areas.map(a => `${a.id}(${a.hanja}${geo.citiesOf(a.id).slice(0, 5).map(c => ' ' + c.name).join('')})`).join(', ');
    const state = blank || ch.from <= 0 ? [] : startDigest(logView({ metadata: md, mesId: ch.from - 1 }, T));
    const digest = baseDigest(T);
    const first = ch.ids[0], last = ch.ids[ch.ids.length - 1];
    const prompt = `[지금까지 확정된 작중 형세${ch.from > 0 ? ` — 메시지 #${ch.from - 1}까지` : ''}]\n` +
      '이 이야기는 삼국지 정사를 바탕으로 흘러간다. 아래는 이 이야기에서 정사와 달라졌거나 정사에 없는 것으로 이미 확정된 사실이다. 여기에 없는 사람·땅은 그때의 정사 그대로다.\n' +
      (state.length ? state.join('\n') : '(아직 없음)') +
      (digest ? '\n\n[같은 때의 정사 형세 — 참고용 바탕]\n' + digest : '') +
      `\n\n[원문 — 메시지 #${first}~#${last}. 〈#번호 …〉는 채팅의 원래 메시지 번호다]\n` + rows.join('\n\n') +
      '\n\n[할 일]\n위 [원문]을 처음부터 끝까지 읽고, 그 안에서 형세가 실제로 바뀐 사건을 사건마다 하나씩 적는다. 무엇이 실제로 일어난 일이고 무엇이 소문·계획·명령·가정·거짓말·회상인지는 네가 글을 읽고 판단한다. 네 판단은 다시 검토되지 않고 그대로 지도에 반영되므로, 확정할 수 없는 것은 적지 않는다.\n' +
      '규칙:\n' +
      '1. [원문]에 실제로 일어난 일로 적힌 변화만 적는다. [지금까지 확정된 작중 형세]나 정사와 이미 같은 상태를 다시 말한 것, 옛일을 돌아보는 말은 새 변화가 아니다. 정사나 연의의 지식으로 빈칸을 채우지 않는다. 변화가 없으면 events를 빈 배열로 둔다.\n' +
      '2. 사건마다 at에 그 일이 적힌 메시지의 번호 하나를, quote에 바로 그 메시지에서 글자 그대로 옮긴 구절을 적는다(8~40자. 번역·요약하거나 줄임표로 줄이지 않는다. 글이 중국어면 중국어 그대로). 다른 메시지의 구절을 가져다 쓰지 않는다. 근거를 댈 수 없으면 그 사건을 적지 않는다.\n' +
      '3. 한 사람·한 거점이 이 구간 안에서 여러 번 바뀌면 바뀐 차례대로 모두 적는다(중간의 변화도 적는다).\n' +
      '4. 뒤늦게 드러난 사실(거짓 귀순이 들통남 등)은 그것이 드러난 메시지의 사건으로 적는다. 앞 메시지의 일로 거슬러 올려 적지 않는다.\n' +
      '5. 종류(type)와 뜻:\n' +
      '   · "소속": 사람이 따르는 세력이 바뀜(귀순을 받아들임·임관·이탈·독립). 협력·동행·손님 대접·관직 제안·명예 관직만으로는 소속이 바뀌지 않는다. lord에는 그 세력의 우두머리 이름을 적는다. 어느 세력도 따르지 않게 됐으면 빈 문자열.\n' +
      '   · "생사": 죽음, 또는 죽은 줄 알았던 사람이 살아 있음이 드러남. state는 "사망" 또는 "생존".\n' +
      '   · "지배": 거점의 주인이 바뀜(점령·함락·수복·항복을 받음·넘겨받음). 주둔·통과·방문·보급·협력·관직 임명만으로는 주인이 바뀌지 않는다. ruler에는 차지한 세력의 우두머리(장수가 주군의 명으로 차지했으면 주군)를 적는다. scope는 글이 말하는 범위다: 성 하나 "city", 군·국 하나 "region", 주 전체 "area". 성 하나의 일을 주 전체로 넓히지 않는다. 한 사건에는 한 거점만 적는다.\n' +
      '   · "주둔": 어느 세력의 병력이 거점 성에 머물기 시작함(action "주둔"), 또는 그 성에 있던 그 세력의 병력이 모두 물러남(action "철수"). 지배와는 별개다(병력이 물러나도 다스림은 그대로일 수 있다). 군주나 장수 개인의 이동·방문, 군량을 보내거나 받는 일은 주둔이 아니다.\n' +
      '   · "관리": 누가 그곳을 관직으로 맡게 됨. officer에 그 사람, title에 관직(글에 있을 때만).\n' +
      '   · "협력": 그곳에서 누가(who) 누구와(with) 손잡음. what에 무엇을. 그 관계가 끝났으면 "end": true.\n' +
      '   · "지지": 누가(who) 누구에게(whom) 군량·병력·명분을 대 줌. what에 무엇을. 끝났으면 "end": true.\n' +
      '   · "세력": 세력 자체의 변화. faction에 그 세력의 우두머리(또는 세력 이름), change는 "멸망" · "분열" · "계승"(우두머리가 바뀌고 세력은 이어짐. head에 새 우두머리) · "존속"(정사에서는 사라졌을 세력이 이 이야기에서는 이어지고 있음이 글로 확인됨).\n' +
      '6. 이름은 한국어 한자음으로 적는다(张辽 → 장료, 下邳 → 하비). 자(字)·별명·가명으로 불리면 본명으로 적는다. place는 다음 지역 이름이거나 그 안의 성 이름이다: ' + areaList + '\n' +
      'JSON만 출력:\n{"events":[' +
      '{"type":"소속","at":메시지번호,"quote":"그 메시지의 구절","who":"인물","lord":"따르게 된 세력의 우두머리","rel":"귀순|임관|이탈|독립 등"},' +
      '{"type":"생사","at":0,"quote":"","who":"인물","state":"사망|생존"},' +
      '{"type":"지배","at":0,"quote":"","place":"거점 하나","scope":"city|region|area","ruler":"차지한 세력의 우두머리"},' +
      '{"type":"주둔","at":0,"quote":"","force":"세력의 우두머리","place":"거점 성","action":"주둔|철수"},' +
      '{"type":"관리","at":0,"quote":"","place":"지역 또는 성","officer":"인물","title":"관직"},' +
      '{"type":"협력","at":0,"quote":"","place":"지역 또는 성","who":"누가","with":"누구와","what":"무엇을"},' +
      '{"type":"지지","at":0,"quote":"","place":"지역 또는 성","who":"대 주는 쪽","whom":"받는 쪽","what":"군량 등"},' +
      '{"type":"세력","at":0,"quote":"","faction":"세력","change":"멸망|분열|계승|존속","head":"새 우두머리"}]}';
    return { ch, T, segs, prompt, ms: rangeSig(chat, ch.from, ch.upto), chars: rows.reduce((a, r) => a + r.length, 0) };
  }
  const EV_TYPE = new Map(Object.entries({ 소속: 'lord', 귀순: 'lord', lord: 'lord', 생사: 'life', life: 'life', 지배: 'land', 점령: 'land', control: 'land', 주둔: 'gar', 철수: 'gar', garrison: 'gar',
    관리: 'off', officer: 'off', 협력: 'coop', coop: 'coop', 지지: 'sup', 지원: 'sup', support: 'sup', 세력: 'fac', faction: 'fac' }));
  const SCOPE_KO = { 성: 'city', 군: 'region', 국: 'region', 주: 'area' };
  const FAC_KO = { 멸망: 'end', 소멸: 'end', 분열: 'split', 계승: 'head', 교체: 'head', 승계: 'head', 존속: 'live', 생존: 'live' };
  /** 모델이 적은 메시지 번호: 숫자(또는 ‘#142’·‘142’)만 받는다 */
  const msgNo = v => (typeof v === 'number' ? (Number.isInteger(v) && v >= 0 ? v : null) : typeof v === 'string' && /^\s*#?\s*\d{1,6}\s*$/.test(v) ? Number(v.replace(/\D/g, '')) : null);
  /** 근거 검사를 통과한 사건 하나를 이력에 적는다. view: 그 메시지 시점의 형세(같은 상태를 다시 말한 것인지 견준다)
   *  → 'ok' 적음 · 'same' 이미 그 상태라 적지 않음 · 그 밖의 글: 지도에 걸 수 없어 버린 까닭 */
  function putEvent(box, it, view, T, meta) {
    const x = it.x, kind = EV_TYPE.get(String(x.type || x.kind || '').trim());
    const users = new Set(view.users.map(u => u.name)), heads = view.heads;
    const row = { mesId: it.at, anchor: it.seg.anchor, quote: it.quote, t: meta.t, q: meta.q, n: 1, u: uid(), ...(T && T.year && { y: T.year }) };
    const geo = atlas.geo;
    const locOf = s => { s = cleanNm(s); if (!s) return null; if (geo.areaById.has(s)) return { lv: 'area', areas: [s] }; return geo.locate(s) || (HAS_HAN.test(s) ? geo.locateHan(s) : null); };
    const packLoc = loc => ({ lv: loc.lv, areas: loc.areas.slice(), city: loc.city || '', region: loc.region || '' });
    const bad = s => !s || NONE_RE.test(s) || UNKNOWN_RE.test(s);
    const text = (v, n) => short(String(v == null ? '' : v).trim(), n);
    const fact = (k, f) => { box.facts.push({ k, id: f.id, v: f.v, ...row }); return 'ok'; };
    const ended = x.end === true || /^(?:true|끝|끝남|종료)$/i.test(String(x.end == null ? '' : x.end).trim());
    if (kind === 'lord') {
      const name = koName(x.who || x.name), raw = x.lord == null ? null : cleanNm(String(x.lord));
      if (!name || raw == null || UNKNOWN_RE.test(raw)) return '인물이나 세력을 알 수 없음';
      let lord = NONE_RE.test(raw) ? '' : sideIn(x.lord, users, heads);
      if (lord === name) lord = '';
      const s = view.sideOf(name);
      if (lord ? !s.unknown && !s.none && !!s.key && s.key === view.sideKey(lord) : !!s.none || (!s.log && !s.lord)) return 'same';
      return fact('p', factOf('p', { name, lord, rel: text(x.rel, 20), why: text(x.why || x.note, 90) }));
    }
    if (kind === 'life') {
      const name = koName(x.who || x.name), st = String(x.state || '').trim();
      const dead = /사망|전사|처형|자결|죽/.test(st), alive = /생존|살아|생환/.test(st);
      if (!name || dead === alive) return '인물이나 생사를 알 수 없음';
      if (dead === !!view.person(name).dead) return 'same';
      return fact('p', factOf('p', { name, state: dead ? '사망' : '생존', why: text(x.why || x.note, 90) }));
    }
    if (kind === 'land') {
      const ruler = sideIn(x.ruler || x.lord || x.force, users, heads);
      if (bad(ruler)) return '세력을 알 수 없음';
      const scope = Object.hasOwn(LAND_RANK, x.scope) ? x.scope : SCOPE_KO[String(x.scope || '').trim()] || '';
      let loc = landPlace(x.place || x.area, scope);
      if (loc && (loc.seat || (scope && LAND_RANK[scope] > LAND_RANK[loc.lv]))) loc = null;
      const tid = landIdOf(loc), info = LAND.get(tid);
      if (!info) return '거점을 지도에서 한 곳으로 짚지 못함';
      const choice = view.control.choiceFor(ruler);
      if (!choice) return '세력을 알 수 없음';
      // 이미 그 세력의 땅이면 새 변화가 아니다(넓은 범위의 사건이면 그 안에 따로 기록된 곳도 모두 그 세력일 때에만)
      const inside = id => { const o = LAND.get(id); return id !== tid && o.area === info.area && (info.lv === 'area' || (info.lv === 'region' && o.region === info.region && o.lv === 'city')); };
      if (view.control.ownerOf(tid).key === choice.key && ![...view.control.land.ids].some(id => inside(id) && view.control.ownerOf(id).key !== choice.key)) return 'same';
      (Array.isArray(box.events[tid]) ? box.events[tid] : (box.events[tid] = [])).push({ ...row, key: choice.key, name: choice.name, hue: choice.hue, ruler, st: 'now' });
      return 'ok';
    }
    if (kind === 'gar') {
      const force = sideIn(x.force || x.who || x.ruler, users, heads), loc = locOf(x.place);
      const say = String(x.action || '') + ' ' + String(x.type || '');
      const action = /철수|withdraw|물러|퇴각/.test(String(x.action || '')) ? 'withdraw' : /주둔|station|배치|진주/.test(String(x.action || '')) ? 'station' : /철수/.test(say) ? 'withdraw' : /주둔/.test(say) ? 'station' : '';
      if (bad(force) || !loc || !loc.city || !action) return '세력·거점 성·주둔 여부를 알 수 없음';
      const f = view.sideKey(force), there = (view.detail.cities[loc.city] || []).some(m => m.kind === 'station' && m.f === f);
      if ((action === 'station') === there) return 'same';
      return fact('g', factOf('g', { force, place: loc.city, loc: packLoc(loc), action }));
    }
    if (kind === 'off' || kind === 'coop' || kind === 'sup') {
      const place = cleanNm(x.place || x.area), loc = locOf(place);
      if (!loc) return '곳을 지도에서 찾지 못함';
      const pl = packLoc(loc), pk = placeKey({ loc: pl }), here = view.facts.places.filter(r => placeKey(r) === pk);
      if (kind === 'off') {
        const officer = koName(x.officer || x.who), title = text(x.title, 30);
        if (bad(officer)) return '맡은 사람을 알 수 없음';
        if (here.some(r => r.officer === officer && (!title || r.title === title))) return 'same';
        // 정사에서도 그 자리에 있고 작중 소속도 그대로면 새 변화가 아니다
        const bc = view.base ? atlas.areaCard(view.base, loc.areas[0]) : null;
        if (bc && !view.changed(officer) && bc.blocks.some(b => b.officers.some(o => cleanNm(o.name) === officer && (!title || !o.title || o.title.includes(title) || title.includes(o.title.split(' · ')[0]))))) return 'same';
        return fact('a', factOf('a', { place, loc: pl, officer, title }));
      }
      if (kind === 'coop') {
        const who = koName(x.who), withWhom = sideIn(x.with || x.withWhom || x.whom, users, heads), what = text(x.what, 40);
        if (bad(who)) return '협력하는 쪽을 알 수 없음';
        // 같은 두 사람이어도 무엇을 함께하는지가 달라졌으면 새 변화다(내용을 말하지 않았으면 같은 관계를 다시 말한 것이다)
        const cur = here.flatMap(r => r.coop).filter(c => c.who === who && (c.withWhom || '') === (withWhom || ''));
        if (ended ? !cur.length : cur.some(c => !what || (c.what || '') === what)) return 'same';
        return fact('a', factOf('a', { place, loc: pl, coop: [{ who, withWhom, what }], end: ended }));
      }
      const who = cleanNm(x.who), whom = sideIn(x.whom || x.with, users, heads), what = text(x.what, 40);
      if (bad(who) || bad(whom)) return '지지하는 쪽·받는 쪽을 알 수 없음';
      const cur = here.flatMap(r => r.support).filter(s => s.who === who && s.whom === whom);
      if (ended ? !cur.length : cur.some(s => !what || (s.what || '') === what)) return 'same';
      return fact('a', factOf('a', { place, loc: pl, support: [{ who, whom, what }], end: ended }));
    }
    if (kind === 'fac') {
      const name = sideIn(x.faction || x.force || x.name || x.who, users, heads), change = FAC_KO[String(x.change || x.state || '').trim()];
      if (bad(name) || !change) return '세력이나 변화의 종류를 알 수 없음';
      const head = change === 'head' ? koName(x.head || x.lord || '') : '';
      if (change === 'head' && bad(head)) return '새 우두머리를 알 수 없음';
      const key = view.sideKey(name);
      if (!key) return '세력을 알 수 없음';
      const cur = view.facts.facs.get(key);
      if (cur && cur.change === change && (change !== 'head' || (cur.head || '') === head)) return 'same';
      return fact('f', factOf('f', { key, name, change, head }));
    }
    return '알 수 없는 종류';
  }
  /** 한 구간의 답을 검사해 이력에 적는다 → { total, applied, same, dropped(근거 검사에서 버림), unread(지도에 걸 수 없어 버림) } */
  function applyEvents(md, job, d) {
    const box = md.tm_samguk ||= {};
    if (!Array.isArray(box.facts)) box.facts = [];
    if (!box.events || typeof box.events !== 'object') box.events = {};
    const res = { total: 0, applied: 0, same: 0, dropped: 0, unread: 0 };
    const note = (what, why, x) => { try { console.info(`[삼국지 형세도] 사건 ${what}: ${why}`, x); } catch {} };
    const items = [];
    arr(d.events).forEach((x, n) => {
      if (!x || typeof x !== 'object') return;
      res.total++;
      const at = msgNo(x.at ?? x.message ?? x.msg), seg = at == null ? null : job.segs.get(at);
      const said = x.quote == null ? x.evidence : x.quote;
      // 검사 셋: 이번에 보낸 메시지인가 · 근거가 비어 있지 않은가 · 근거가 바로 그 메시지의 보낸 글에 그대로 있는가
      // (근거로는 모델이 옮겨 적은 글이 아니라 원문의 그 자리를 그대로 남긴다)
      const quote = seg ? quoteIn(said, seg) : '';
      if (!quote) { res.dropped++; note('버림', !seg ? '이번에 보낸 메시지가 아님' : typeof said !== 'string' ? '근거가 글이 아님' : !qFlat(said) ? '근거가 비어 있음' : '근거가 그 메시지에 없음', x); return; }
      items.push({ x, at, seg, quote, n, pri: EV_TYPE.get(String(x.type || x.kind || '').trim()) === 'fac' ? 0 : 1 });
    });
    // 일어난 차례대로 적는다: 메시지 순, 같은 메시지 안에서는 세력 자체의 변화(우두머리 교체 등)를 먼저, 그다음 답에 적힌 순서
    // (새 우두머리를 따르게 된 사람을 그 세력으로 잇자면 우두머리가 바뀐 것을 먼저 알아야 한다)
    items.sort((a, b) => a.at - b.at || a.pri - b.pri || a.n - b.n);
    const times = new Map();
    const timeAt = i => { if (!times.has(i)) { let T = null; try { T = timeFor(i).T; } catch {} times.set(i, T && T.year ? T : job.T); } return times.get(i); };
    let views = new Map();
    const viewAt = i => { if (!views.has(i)) views.set(i, logView({ metadata: md, mesId: i }, timeAt(i))); return views.get(i); };
    const t = Date.now();
    let q = 0;
    for (const it of items) {
      let out = '';
      try { out = putEvent(box, it, viewAt(it.at), timeAt(it.at), { t, q: ++q }); }
      catch (e) { console.warn('[삼국지 형세도] 사건 적기 실패', e); out = '적는 중 오류'; }
      if (out === 'ok') { res.applied++; views = new Map(); }
      else if (out === 'same') res.same++;
      else { res.unread++; note('버림', out, it.x); }
    }
    if (box.facts.length > FACT_MAX) box.facts = box.facts.filter(r => r && !(r.off && !r.x));
    return res;
  }
  /** 전체 재분석: 지금의 자동 기록과 직접 고친 값을 따로 떼어 두고(되돌릴 수 있게) 비운다. 직접 만든 세력은 남긴다 */
  function fullReset(box, chat) {
    // 앞선 전체 재분석이 끝까지 읽지 못한 채로 다시 시작하면 처음의 보관분을 그대로 둔다(덜 읽은 상태로 덮어쓰지 않는다)
    const doneOf = b => scanOf({ tm_samguk: b }, chat).done;
    if (!(box.bak && !box.bak.redo && doneOf(box) < doneOf(box.bak))) box.bak = { t: Date.now(), events: box.events, territory: box.territory, facts: box.facts, scan: box.scan, log: box.log, last: box.last };
    delete box.events; delete box.territory; delete box.log; delete box.last;
    box.facts = [];
    scanPut(box, chat, -1);
  }
  /** 재분석 전으로 되돌린다 */
  async function restoreBackup() {
    const point = controlPoint() || { chatId: chatIdNow(), metadata: ctx().chatMetadata };
    if (factBusy || logFlights.has(chatIdNow()) || !point.metadata?.tm_samguk?.bak) return;
    factBusy = true;
    let ok = false, redo = false;
    try {
      ok = await landEdit(point, box => {
        const bak = box.bak, cur = {};
        for (const k of ['events', 'territory', 'facts', 'scan', 'log', 'last']) { cur[k] = box[k]; if (bak[k] === undefined) delete box[k]; else box[k] = bak[k]; }
        // 지금 상태는 버리지 않고 보관분으로 돌린다(redo: 재분석한 결과가 보관돼 있다 — 다시 누르면 그 결과로 돌아간다)
        box.bak = { t: Date.now(), ...cur, ...(!bak.redo && { redo: 1 }) };
        redo = !!bak.redo;
        return () => { for (const k of Object.keys(cur)) { if (cur[k] === undefined) delete box[k]; else box[k] = cur[k]; } box.bak = bak; };
      });
    } catch (e) { console.warn('[삼국지 형세도] 되돌리기 실패', e); }
    factBusy = false;
    if (ok) scanTrim();
    try { if (ok) toastr.success(redo ? '재분석 결과로 되돌렸어요.' : '재분석 전으로 되돌렸어요.'); else toastr.error('되돌리지 못했어요.'); } catch {}
    S.logErr = null;
    if (S.open) renderAtlas();
  }
  /** 채팅 기록을 저장한다 → 저장됐는가(저장 함수가 오류를 내거나 false를 돌려주면 false) */
  const saveNow = async () => { const c = ctx(), save = c.saveMetadata || c.saveChat; try { return typeof save !== 'function' || (await save.call(c)) !== false; } catch (e) { console.warn('[삼국지 형세도] 저장 실패', e); return false; } };
  const saveError = () => Object.assign(new Error('저장 실패'), { save: true });
  /** 실행이 멈춘 까닭을 한 마디로 */
  const stopWord = err => (!err ? '' : err.stopped ? '직접 멈췄어요' : err.away ? '채팅을 옮겨 중단했어요' : err.moved ? '읽는 사이 글이 바뀌어 중단했어요' : err.save ? '저장하지 못해 중단했어요'
    : /truncated|끊겼/.test(String(err.message || '')) ? '출력이 잘려 중단했어요' : /형식/.test(String(err.message || '')) ? '응답 형식이 맞지 않아 중단했어요' : '호출에 실패해 중단했어요');
  /** 마지막 실행의 한 줄 요약(멈췄을 때: ‘5회 중 3회 완료 · 60턴까지 반영 · 출력이 잘려 중단했어요’) */
  function lastLine(last, chat, done) {
    if (!last || typeof last !== 'object') return '';
    const bits = [];
    if (last.stop) bits.push(`${last.planned}회 중 ${last.ok}회 완료`, done >= 0 ? `${turnsIn(chat, 0, done)}턴까지 반영` : '반영한 것 없음', last.stop);
    else bits.push(`변화 ${last.applied || 0}건 반영`, ...(last.dropped ? [`근거가 맞지 않은 ${last.dropped}건은 버림`] : []));
    return bits.join(' · ');
  }
  /** 읽기. mode 'update': 마지막으로 읽은 곳 뒤부터 보는 시점까지 · 'full': 전체 재분석(기록을 비우고 처음부터) · 'auto': 자동 갱신(pre: { chunk, per, conn }) */
  async function runScan(mode = 'update', pre = null) {
    const auto = mode === 'auto', full = mode === 'full';
    const chatId = chatIdNow(), c0 = ctx(), md = c0.chatMetadata;
    if (!md || typeof md !== 'object' || logFlights.has(chatId)) return;
    const say = (kind, msg) => { try { toastr[kind](msg); } catch {} };
    if (!auto && document.body.dataset.generating) { say('info', '답변이 끝난 뒤에 읽을 수 있어요.'); return; }
    const elsewhere = () => { if (!tabOther(chatId)?.busy) return false; if (!auto) say('info', '다른 탭에서 이 채팅을 읽는 중이에요.'); return true; };
    if (elsewhere()) return;
    if (!auto) scanTrim();
    const chat0 = c0.chat || [], sc = scanOf(md, chat0);
    const upto = auto ? pre.chunk.upto : (S.latest ? lastOk() : S.mesId), per = auto ? pre.per : logTurns();
    const chunks = auto ? [pre.chunk] : planChunks(chat0, full ? 0 : sc.done + 1, upto, per);
    // 읽을 것이 남지 않은 직접 갱신은 자동 갱신의 멈춤을 푼다(부르지 않고 끝난 경우에도)
    const unhold = () => { const au = md.tm_samguk && md.tm_samguk.auto, was = autoHeld.delete(chatId) || !!(au && au.hold); if (au) delete au.hold; return was; };
    if (!chunks.length) {
      // 새 원문이 없으면 부르지 않는다(일반 RP가 아닌 글만 늘었으면 완료 지점만 옮긴다)
      const move = !full && upto > sc.done && sc.done >= 0, freed = !auto && !full && unhold();
      if (move) scanPut(md.tm_samguk ||= {}, chat0, upto);
      if (move || freed) await saveNow();
      if (full) say('info', '읽을 글이 없어요.');
      if (S.open) renderAtlas();
      return;
    }
    const flight = { phase: 'ask', n: 0, of: chunks.length, locked: false, stop: false, mode };
    logFlights.set(chatId, flight);
    S.logErr = null;
    let beat = 0, conn = null, stored = false, err = null;
    const phase = p => { flight.phase = p; if (S.open && chatIdNow() === chatId) renderAtlas(); };
    const pickT = i => { let T = null; try { T = timeFor(i).T; } catch {} return T && T.year ? T : (!auto && S.T && S.T.year ? S.T : emptyT()); };
    const here = () => chatIdNow() === chatId && ctx().chatMetadata === md;
    const sum = { t: Date.now(), mode, planned: chunks.length, ok: 0, applied: 0, dropped: 0, stop: '' };
    try {
      if (auto) conn = pre.conn;
      else {
        phase('ask');
        const turns = chunks.reduce((a, ch) => a + ch.turns, 0), n = chunks.reduce((a, ch) => a + ch.ids.length, 0);
        // (뒤 구간의 출발 형세는 앞 구간의 답에 달려 있어, 입력 토큰은 지금 형세로 어림한다)
        // 보낼 본문이 없는 구간(상태창·태그뿐인 글)은 부르지 않는다: 횟수에서 빼고, 읽을 때 그냥 넘긴다
        const jobs = chunks.map(ch => buildJob(md, chat0, ch, pickT(ch.upto), full)).filter(j => j.segs.size);
        if (!jobs.length) {
          if (full) say('info', '읽을 글이 없어요.');
          else { scanPut(md.tm_samguk ||= {}, chat0, upto); unhold(); await saveNow(); }
          return;
        }
        flight.of = sum.planned = jobs.length;
        const text = jobs.map(j => LOG_SYS + j.prompt + END_NOTE).join('\n');
        const note = !full ? [] : ['이 채팅의 자동 기록과 직접 고친 내용을 모두 지우고, 원문을 처음부터 다시 읽어요.',
          ...(upto < lastOk() ? [`메시지 #${upto} 뒤의 기록도 지워져요.`] : []), '읽은 뒤 ‘재분석 전으로’ 되돌릴 수 있어요.'];
        conn = await api.ensureConn({ title: full ? '전체 재분석' : sc.done >= 0 ? '작중 로그 갱신' : '작중 로그 처음 읽기', tier: 'hi', note,
          est: { calls: jobs.length, text, max: LOG_MAX, each: jobs.length > 1, rows: [['메시지 범위', `#${chunks[0].from}~#${upto} · ${n}개(${turns}턴)`]] } });
        if (!conn.ok) { say('info', '취소했어요.'); return; }
        if (!here()) return;
        // 확인창을 띄워 둔 동안에는 다른 탭을 막지 않는다. 승인한 지금, 그 사이 다른 탭이 읽기 시작했는지 다시 본다
        if (elsewhere()) return;
      }
      flight.locked = true;
      tabMark(chatId, 'on');
      beat = setInterval(() => tabMark(chatId, 'on'), TAB_BEAT);
      const box = md.tm_samguk ||= {};
      box.chat = chatId;
      // 저장하지 못하면 부르지 않는다(읽은 결과를 남길 수 없는 채로 유료 호출을 잇지 않는다)
      if (full) { fullReset(box, ctx().chat || []); stored = true; if (!(await saveNow())) throw saveError(); }
      for (let k = 0; k < chunks.length; k++) {
        const ch = chunks[k];
        if (flight.stop) { err = Object.assign(new Error('직접 멈춤'), { stopped: true }); break; }
        if (!here()) { err = Object.assign(new Error('채팅을 옮김'), { away: true }); break; }
        // 앞 구간까지의 결과가 저장된 지금 형세에서 출발한다
        const job = buildJob(md, ctx().chat || [], ch, pickT(ch.upto), false);
        const doneAt = k === chunks.length - 1 ? Math.max(ch.upto, upto) : ch.upto;
        // 보낼 본문이 없는 구간은 부르지 않고 읽은 것으로 넘긴다
        if (!job.segs.size) { scanPut(box, ctx().chat || [], doneAt); stored = true; if (!(await saveNow())) { err = saveError(); break; } continue; }
        flight.n = sum.ok;
        phase('call');
        let d = null;
        try {
          const r = await callModel(LOG_SYS, job.prompt, LOG_MAX, conn, 'medium');
          const j = readJson(r.text);
          // 답이 잘렸거나 전체를 읽을 수 없으면 건질 수 있는 부분이 있어도 쓰지 않는다
          if (!j.d || !j.whole || j.tail) throw (r.done ? new Error('응답 형식 오류') : cutError());
          if (!Array.isArray(j.d.events)) throw new Error('응답 형식 오류');
          if (!here()) throw Object.assign(new Error('채팅을 옮김'), { away: true });
          // 답을 기다리는 사이 읽은 범위의 글이 바뀌었으면(고침·지움·스와이프) 이 답은 쓰지 않는다
          if (rangeSig(ctx().chat || [], ch.from, ch.upto) !== job.ms) throw movedError();
          d = j.d;
        } catch (e) { err = e; break; }
        const res = applyEvents(md, job, d);
        // 정상 응답이면 반영한 사건이 없어도(빈 결과·전부 버림) 이 구간은 읽은 것이다
        scanPut(box, ctx().chat || [], doneAt);
        sum.ok++; sum.applied += res.applied; sum.dropped += res.dropped + res.unread;
        box.last = { ...sum };
        stored = true;
        // 저장하지 못했으면 다음 구간을 부르지 않는다(이 구간의 결과는 화면에 남아 있고, 다음에 저장이 되면 함께 저장된다)
        if (!(await saveNow())) { err = saveError(); break; }
      }
    } catch (e) { err = e; }
    finally {
      clearInterval(beat);
      if (flight.locked) {
        sum.stop = stopWord(err);
        if (md.tm_samguk && (sum.ok || err)) {
          md.tm_samguk.last = { ...sum };
          // 읽다가 멈췄으면(실패·잘림·형식 오류·저장 실패·직접 멈춤. 직접 누른 읽기든 자동 갱신이든) 자동 갱신은 그 구간을 스스로 다시 부르지 않는다:
          // 지도에서 직접 갱신해 끝까지 읽을 때까지 멈춘다. (자동 갱신 도중 채팅을 옮긴 것만은 실패로 치지 않는다)
          if (err && !(auto && err.away)) { autoHeld.add(chatId); if (md.tm_samguk.auto) md.tm_samguk.auto.hold = 1; }
          else if (!auto && !err) unhold();
          if (here() && !(await saveNow()) && !err) { err = saveError(); sum.stop = md.tm_samguk.last.stop = stopWord(err); }
        }
        if (err && here()) S.logErr = { err, conn, key: chatId, mode };
        if (err && err.save) say('error', '형세도를 저장하지 못했어요.');
        else if (err && auto && !err.away) say('warning', `형세도 자동 갱신: ${sum.stop}`);
        else if (!err && !auto && !S.open) say('success', `형세도: ${lastLine(sum, [], -1)}`);
      } else if (err) console.warn('[삼국지 형세도] 읽기 실패', err);
      if (logFlights.get(chatId) === flight) logFlights.delete(chatId);
      if (flight.locked) tabMark(chatId, stored ? 'done' : 'off');
      if (S.open && chatIdNow() === chatId) renderAtlas();
    }
  }
  /* ───────── 자동 갱신 ─────────
     채팅마다 따로 켠다(켤 때 연결·주기·보내는 범위를 알리고 동의를 받는다). 꺼 두면 스스로 부르는 일이 없다.
     마지막으로 읽은 곳 뒤로 봇 답변이 정한 턴 수만큼 쌓이면 그 턴들을 한 번 읽는다. 동의한 것은 ‘그 턴 수마다 한 번’뿐이다:
     밀려서 두 번 이상 불러야 하면 부르지 않고 알리고(지도에서 갱신을 눌러 횟수를 보고 승인한다), 실패하면 다시 시도하지 않고 멈춘다. */
  /** 이 채팅에서 동의한 자동 갱신 설정(갈래로 복사된 채팅에 딸려 온 동의는 쓰지 않는다) */
  const autoOf = box => { const au = box && box.auto; return au && typeof au === 'object' && au.chat === chatIdNow() ? au : null; };
  const autoNoted = new Set(), autoHeld = new Set(); // autoHeld: 이번에 켠 뒤로 자동 갱신이 실패한 채팅(저장하지 못한 경우에도 다시 부르지 않는다)
  let autoTimer = 0;
  function autoCheck() {
    try {
      const c = ctx(), md = c.chatMetadata, chat = c.chat || [], box = md && md.tm_samguk, au = autoOf(box), chatId = chatIdNow();
      if (!atlas || !au || !au.on || au.hold || !chatId || autoHeld.has(chatId) || logFlights.has(chatId) || ownCalls > 0 || document.body.dataset.generating) return;
      // 다른 탭이 이 채팅을 읽는 중이거나 방금 읽었으면(이 탭의 기록에는 그 결과가 없다) 부르지 않는다
      if (S.tabNote === chatId || tabOther(chatId)) return;
      scanTrim();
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
  const autoSoon = () => { clearTimeout(autoTimer); autoTimer = setTimeout(autoCheck, 1200); };
  /** 자동 갱신을 켜거나(동의를 받는다) 끈다. n: 턴 수 */
  async function autoSet(on, n) {
    const point = { chatId: chatIdNow(), metadata: ctx().chatMetadata };
    if (!point.metadata || !point.chatId) return;
    const per = clamp(Math.round(Number(n)) || logTurns(), 1, 200);
    const cur = autoOf(point.metadata.tm_samguk);
    if (!on) {
      if (cur && cur.on) await landEdit(point, box => { const was = box.auto; box.auto = { ...was, on: false }; return () => { box.auto = was; }; });
      if (S.open) renderAtlas();
      return;
    }
    // 켤 때 알린다: 실제 연결, 주기, 한 번에 보내는 범위와 어림 토큰. 승인해야 켜진다
    const chat = ctx().chat || [], last = lastOk();
    let from = last, turns = 0;
    for (; from > 0 && turns < per; from--) if (isBot(chat[from])) turns++;
    const sample = planChunks(chat, Math.max(0, from), last, per)[0];
    const T = (() => { try { return timeFor(last).T; } catch { return emptyT(); } })();
    const text = sample ? LOG_SYS + buildJob(point.metadata, chat, sample, T && T.year ? T : S.T || emptyT(), false).prompt + END_NOTE : '';
    const conn = await api.ensureConn({ title: '형세도 자동 갱신', tier: 'hi', ...(cur && cur.on ? { head: '자동 갱신 주기를 바꿀까요?', go: '바꾸기', ask: '바꾸시겠습니까?' } : { head: '자동 갱신을 켤까요?', go: '켜기', ask: '켜시겠습니까?' }),
      est: { calls: 1, per: `봇 답변 ${per}턴마다`, text, max: LOG_MAX, each: true, rows: [['보내는 글', `그 ${per}턴의 RP 원문`]] },
      note: ['이 채팅에서만 켜져요. 꺼 두면 스스로 요청하지 않아요.', '숨긴 RP 글도 원문으로 보내요.', '최근 분량으로 어림한 값이에요.'] });
    if (!conn.ok) { if (S.open) renderAtlas(); return; }
    if (!conn.profile || conn.profile !== api.hiProfile()) { try { toastr.warning('자동 갱신은 정밀 프로필을 저장해 두어야 켤 수 있어요.'); } catch {} if (S.open) renderAtlas(); return; }
    if (point.chatId !== chatIdNow() || point.metadata !== ctx().chatMetadata) return;
    if (CFG.LOG_TURNS !== per) { CFG.LOG_TURNS = per; api.saveCfg(); }
    autoHeld.delete(point.chatId);
    await landEdit(point, box => { const was = box.auto; box.auto = { on: true, n: per, conn: conn.profile, chat: point.chatId, t: Date.now() }; return () => { if (was === undefined) delete box.auto; else box.auto = was; }; });
    if (S.open) renderAtlas();
  }
  try {
    const { eventSource, eventTypes } = ctx();
    for (const k of ['GENERATION_ENDED', 'CHARACTER_MESSAGE_RENDERED']) if (eventTypes[k]) eventSource.on(eventTypes[k], autoSoon);
    if (eventTypes.MESSAGE_DELETED) eventSource.on(eventTypes.MESSAGE_DELETED, () => { scanTrim(); if (S.open) renderAtlas(); });
  } catch {}

  function currentView() {
    // 작중 로그: 보는 시점의 정사 형세 위에, 이 채팅에 저장된 작중 변화를 그 시점까지 덮는다(여기서는 모델을 부르지 않는다)
    if (S.mode === 'log') return logView(controlPoint(), S.T || emptyT());
    const v = atlas.fold(S.mode, S.T);
    v.card = a => atlas.areaCard(v, a);
    v.person = n => atlas.personInfo(v, n);
    return v;
  }
  const eun = s => { const c = String(s).charCodeAt(String(s).length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? '은' : '는'; };
  const euro = s => { const c = String(s).charCodeAt(String(s).length - 1), j = c >= 0xAC00 && c <= 0xD7A3 ? (c - 0xAC00) % 28 : 0; return j && j !== 8 ? '으로' : '로'; };
  const dot = (view, f) => (f && view.factions[f] ? `<i style="background:${hueColor(view.factions[f].hue)}"></i>` : '');
  const pu = (view, n, f) => `${dot(view, f)}<u data-p="${H(n)}">${H(n)}</u>`;
  /** 작중 기록 한 줄: 무엇이 → 어디에 적힌 어떤 구절 때문인지. fix이면 그 한 줄만 지우거나(data-fx) 그 항목만 지금부터 정사 기준으로 돌리는(data-fz) 단추를 붙인다 */
  const evHtml = (x, fix) => `<div class="ev"><span>${H(x.text)}${x.why ? `<small class="y">${H(short(x.why, 100))}</small>` : ''}${x.quote ? `<small class="q">${x.at ? H(x.at) + ' · ' : ''}“${H(short(x.quote, 90))}”</small>` : ''}</span>` +
    (fix === true && x.fid ? `<span class="acts"><button type="button" class="tm-btn tm-ghost" data-fx="${H(x.fid)}" title="틀린 기록이면 이 줄만 지웁니다">지우기</button>` +
      `<button type="button" class="tm-btn tm-ghost" data-fz="${H(x.fid + ':' + (x.zk || ''))}" title="이 항목만 지금 시점부터 정사를 따릅니다">정사로 복귀</button></span>` : '') + '</div>';
  // 작중 표시: 작중 기록에서 나온 줄(작중), 그 가운데 정사와 달라진 줄(작중 변화)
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
    // 작중 로그: 그 사람이 지금 어느 세력인지
    const ld = o => (view.log && o.side ? ` <small class="ld">${H(o.side)}</small>` : '');
    const lg = o => lgTag(view, o);
    const row = (k, v, c = '') => `<div class="rel"><span class="k">${k}</span><span class="v">${v}</span>${c}</div>`;
    let any = false;
    if (card) card.blocks.forEach(b => {
      const inner = [];
      b.officers.forEach(o => inner.push(row('관리', `${pu(view, o.name, o.f)}${ld(o)}${lg(o)}${o.title ? ` <small>${H(short(o.title, 34))}</small>` : ''}${yr(o)}`, co(o.coop))));
      b.deFacto.forEach(o => {
        // 이 채팅의 이력으로 정해진 줄: 직접 고친 것인지, 원문에서 확인한 변화인지 밝힌다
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
      if (logs.length) h += `<div class="maybe diff logs"><b>작중에서 확인한 것</b>${logs.map(x => evHtml(x, !!view.canFix)).join('')}</div>`;
      else if (!view.control?.won.has(a)) h += '<div class="note">이 지역은 정사 기준입니다.</div>';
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
    const mine = isLog && p && p.quote ? `<div class="note">근거 — ${H(p.at || '작중 기록')}: “${H(short(p.quote, 110))}”</div>` : '';
    if (p && p.dead) {
      if (p.deadLog) return h + `<div class="note dead">${H(name)}${eun(name)} 작중에서 이미 세상을 떠났어요. (정사에서는 이때 살아 있습니다)</div>${mine}`;
      return h + `<div class="note dead">${H(name)}${eun(name)} 이 시점에는 이미 세상을 떠났어요${view.track === 'history' && p.deadYear ? ` (${p.deadYear}년)` : ''}. 그래서 휘하·지지 세력을 지금 것으로 보이지 않습니다.</div>${mine}`;
    }
    const logHas = isLog && p && (p.log || p.unknown || p.none || (p.left && p.left.length));
    if (!p || (!p.subs.length && !p.backers.length && !p.coop.length && !p.lord && !logHas)) return h + `<div class="none">${isLog ? '같은 시점의 정사 자료와 작중 기록 어디에서도 이 사람의 소속·휘하·지지 세력을 확인하지 못했어요.' : '이 시점까지의 기록에서 확인되는 휘하·지지 세력이 자료집에 없어요.'}</div>`;
    if (isLog && p.aliveLog) h += '<div class="note alive">정사에서는 이때 이미 세상을 떠났지만, 작중에서는 살아 있어요.</div>';
    if (isLog) {
      // 소속은 세력으로 적는다(우두머리가 바뀌거나 나라가 이어져도 소속은 그대로다)
      const base = p.lordChanged && p.baseSide ? `<div>정사에서는 ${H(p.baseSide)}</div>` : '';
      const tag = p.sideLog ? (p.lordChanged ? ' <small class="lg chg">작중 변화</small>' : ' <small class="lg">작중</small>') : '';
      if (p.unknown) h += `<div class="lab">소속</div><ul><li><b>현재 소속 미상</b>${tag}<div>마지막 소속: ${H(p.last)}</div>${base}</li></ul>`;
      else if (p.head) h += `<div class="lab">소속</div><ul><li><b>${H(p.side)}</b> <small>우두머리</small>${tag}</li></ul>`;
      else if (p.lord) h += `<div class="lab">소속</div><ul><li><b>${H(p.side)}</b>${sideLabel(p.lord) !== p.side ? ` <small>${H(p.lord)} 휘하</small>` : ''}${p.rel && !/휘하/.test(p.rel) ? ` <small>${H(short(p.rel, 24))}</small>` : ''}${tag}${base}</li></ul>`;
      else if (p.none) h += `<div class="lab">소속</div><ul><li><b>소속 없음</b>${tag}${base}</li></ul>`;
      if (p.why && !/직접 적음/.test(p.why)) h += `<div class="note">${H(p.why)}</div>`;
    } else if (p.lord) h += `<div class="lab">지금 따르는 주군</div><ul><li><b>${H(p.lord)}</b></li></ul>`;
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
  /** 정사·연의 참고: 고른 지역의 관리와 실세를, 보는 시점의 정사와 연의로 나란히 보여 준다. 자료에 없으면 ‘미상’ */
  function refHtml() {
    const T = S.T || emptyT(), areas = map.overview.areas;
    const area = areas.some(a => a.id === S.ref.area) ? S.ref.area : areas[0].id;
    const col = (track, label) => {
      const rows = { 관리: [], 실세: [] };
      try {
        const v = track === 'history' ? foldAt(T) : atlas.fold('romance', T), card = atlas.areaCard(v, area);
        for (const b of card ? card.blocks : []) {
          const at = b.place && card.blocks.length > 1 ? `<small>${H(b.place)}</small> ` : '';
          b.officers.forEach(o => rows.관리.push(`${at}${H(o.name)}${o.title ? ` <small>${H(short(o.title, 22))}</small>` : ''}`));
          b.deFacto.forEach(o => rows.실세.push(`${at}${H(o.name)}${o.head ? ` <small>${H(o.head.name)}</small>` : ''}${o.where ? ` <small>${H(short(o.where, 18))}</small>` : ''}`));
        }
      } catch (e) { console.warn('[삼국지 형세도] 참고 자료 읽기 실패', e); }
      const list = k => `<div class="lab">${k}</div><ul>${rows[k].length ? rows[k].map(x => `<li>${x}</li>`).join('') : '<li class="na">미상</li>'}</ul>`;
      return `<div class="col"><b>${label}</b>${list('관리')}${list('실세')}</div>`;
    };
    return `<div class="tm-poph"><b>정사·연의 참고</b><small>${H(T.year ? atlas.timeLabel(T) : '시점 미상')}</small><button type="button" class="tm-popx" aria-label="닫기">✕</button></div>` +
      `<label class="refsel">지역 <select data-e="ref-area">${areas.map(a => `<option value="${H(a.id)}"${a.id === area ? ' selected' : ''}>${H(a.id)}</option>`).join('')}</select></label>` +
      `<div class="refcols">${col('history', '정사')}${col('romance', '연의')}</div>`;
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
    if (!row) return own.reset ? `정사 기준으로 복귀 · ${name} (메시지 #${own.reset.i}부터)` : `정사 기준 · ${name}`;
    const via = row.tid !== tid ? `${landLabel(row.info)}의 ` : '';
    if (row.src === 'manual') return `${via}직접 지정 · ${name}${row.i !== control.land.p ? ` (메시지 #${row.i}부터)` : ''}`;
    return `${via}작중 변화 · ${name} (${row.memo ? `줄거리 기억 · #${row.i}에 읽음` : `메시지 #${row.i}`})`;
  }
  /** 직접 고치는 칸에 붙는 것: 세력 이름을 고를 목록 */
  const facList = view => `<datalist id="tm-facs">${(view.control ? view.control.choices : []).map(f => `<option value="${H(f.name)}"></option>`).join('')}</datalist>`;
  const HUE_KO = { blue: '파랑', green: '초록', red: '빨강', orange: '주황', yellow: '노랑', aqua: '청록', purple: '보라', pink: '분홍', gray: '회색', gray2: '청회색', brown: '갈색', olive: '올리브' };
  /** 새 세력 만들기 칸(이름·우두머리·색) */
  function facNewHtml() {
    const fin = (k, ph, n = 12) => `<input type="text" data-e="${k}" maxlength="${n}" placeholder="${ph}" aria-label="${ph}" value="${H(factForm.vals[k] || '')}">`;
    return `<div class="fa">${fin('fn-n', '세력 이름')}${fin('fn-h', '우두머리(없으면 비움)', 16)}</div>` +
      `<div class="fa hues" role="group" aria-label="세력 색">${Object.keys(M.FACTION_HUES).map(hue => `<button type="button" data-hue="${hue}" aria-pressed="${factForm.vals['fn-c'] === hue}" aria-label="${HUE_KO[hue] || hue}" style="background:${hueColor(hue)}"></button>`).join('')}` +
      '<button type="button" class="tm-btn" data-a="fac-new">만들기</button></div>';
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
    const title = `${H(LAND.get(area).name)} 지배 세력`;
    let html = `<section class="tm-area-color" aria-label="${title}"><div class="color-head"><div><b>지배 세력 · ${H(landLabel(info))}</b><small>${H(landStatus(control, tid))}</small></div>` +
      `<button type="button" class="tm-btn tm-ghost" data-a="color-edit" aria-label="${title} ${open ? '고치기 닫기' : '고치기'}" aria-expanded="${open}" aria-controls="tm-area-palette">${open ? '닫기' : '고치기'}</button></div>`;
    html += `<div id="tm-area-palette"${open ? '' : ' hidden'}>`;
    if (open) {
      const off = busy ? ' disabled' : '';
      html += '<div class="land-targets" role="group" aria-label="고칠 곳">' + targets.map(x =>
        `<button type="button" data-land="${H(x.tid)}" aria-pressed="${x.tid === tid}"${off}>${dotOf(control.ownerOf(x.tid).key)}${H(x.lv === 'area' ? '주 전체' : landLabel(x))}</button>`).join('') + '</div>';
      const guide = info.lv === 'area' ? `${info.name} 전체를 다스리는 세력을 고르세요.` : `${landLabel(info)}만 바뀝니다. 다스리는 세력을 고르세요.`;
      html += `<p role="status">${H(busy ? '저장하고 있어요…' : colorPoint.error || colorPoint.note || guide)}</p><div class="facs color-choices">`;
      for (const f of control.choices) {
        html += `<button type="button" data-faction="${H(f.key)}" aria-pressed="${own.key === f.key}"${off}><i style="background:${hueColor(f.hue)}"></i>${H(f.name)}</button>`;
      }
      html += `</div><div class="land-more"><input type="text" data-e="land-name" maxlength="12" placeholder="목록에 없는 세력의 우두머리" aria-label="목록에 없는 세력의 우두머리 이름" value="${H(colorPoint.name || '')}"${off}><button type="button" class="tm-btn tm-ghost" data-a="land-add"${off}>이 세력으로</button></div>`;
      // 되돌리기: 이 시점에서 고친 것이 있으면 그것을 지우고, 작중 기준이면 여기부터 정사 기준으로 돌린다
      const mine = st.rowsOf(tid).find(r => r.src === 'manual' && r.i === st.p);
      const back = mine ? '이 시점에서 고친 것 지우기' : own.row ? '정사 기준으로 복귀' : '';
      html += '<div class="land-tools">' + (back ? `<button type="button" class="tm-btn tm-ghost" data-a="color-clear"${off}>${back}</button>` : '') +
        `<button type="button" class="tm-btn tm-ghost" data-a="ref"${off}>정사·연의 참고</button></div>`;
      html += `<details class="fixadd facnew" data-fo="nf"${factOpen.nf ? ' open' : ''}><summary>새 세력 만들기</summary>` +
        `<p role="status"${factForm.err ? ' class="err"' : ''}>${H(factForm.msg || '만든 세력은 이 시점부터 고를 수 있어요.')}</p>${facNewHtml()}</details>`;
      // 이력: 이 거점에서 누가 언제 직접 고쳤고, 어떤 대목에서 다시 바뀌었는지
      // 보고 있는 시점까지의 기록만 보여 준다. 그 뒤의 기록은 여기서 보이지도 지워지지도 않는다(그 시점이나 최신 시점에서 다룬다)
      const all = st.rowsOf(tid), later = all.filter(r => r.i > st.p).length;
      const rows = all.filter(r => !(r.i > st.p)).sort((x, y) => (x.i < 0) - (y.i < 0) || y.i - x.i || y.t - x.t);
      const act = (row, kind, label) => `<button type="button" class="tm-btn tm-ghost" data-row="${landRows.push({ row, kind }) - 1}"${off}>${label}</button>`;
      const line = row => {
        const cur = own.row === row || own.reset === row, lost = row.i < 0, held = row.st !== 'now';
        const kind = row.clear ? '정사 기준으로 복귀' : row.src === 'manual' ? '직접 지정' : row.memo ? '줄거리 기억에서 확인' : '원문에서 확인';
        const state = lost ? '원래 메시지를 찾을 수 없어 쓰지 않음' : held ? '예전 판이 보류한 기록 — 쓰지 않음' : cur ? '지금 적용 중' : '지난 기록';
        const name = row.clear ? '' : `${dotOf(row.key)}<b>${H(control.facName(row.key) || row.raw.name || row.key)}</b> `;
        const quote = row.src === 'model' && row.raw.quote ? `<small class="q">“${H(short(row.raw.quote, 80))}”</small>` : '';
        const acts = (!row.clear && !cur ? act(row, 'apply', lost ? '지금 시점에 지정' : '이대로 지정') : '') + act(row, 'drop', '지우기');
        return `<li class="${cur ? 'on' : lost || held ? 'dim' : ''}"><span class="w">${lost ? '—' : '#' + row.i}</span><span class="v">${name}<small class="lg${row.src === 'model' ? ' chg' : ''}">${kind}</small> <small>${state}</small>${quote}</span><span class="acts">${acts}</span></li>`;
      };
      const laterLine = later ? `<li class="dim"><span class="w">뒤</span><span class="v"><small>#${st.p} 뒤의 기록 ${later}건은 그 시점에서 볼 수 있어요.</small></span></li>` : '';
      // 더 넓은 범위(군·주)의 기록이 이 거점에 적용 중이면 그 줄을 함께 보여 준다
      const wide = own.row && own.row.tid !== tid ? `<li class="on"><span class="w">#${own.row.i}</span><span class="v">${dotOf(own.key)}<b>${H(control.facName(own.key))}</b> <small class="lg">${H(landLabel(own.row.info))}의 기록</small> <small>지금 적용 중</small></span></li>` : '';
      html += `<div class="land-hist"><b>${H(landLabel(info))}의 이력</b><ul>${laterLine}${wide}${rows.map(line).join('')}` +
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
  const TURN_OPTS = [5, 10, 15, 20, 30, 40, 50];
  /** 작중 로그의 읽기 상태: 어디까지 읽었고, 보는 시점까지 읽지 않은 글이 얼마나 있는가(모델은 부르지 않는다) */
  function scanInfo() {
    const c = ctx(), chat = c.chat || [], md = c.chatMetadata || {}, box = md.tm_samguk || {};
    const sc = scanOf(md, chat), upto = S.latest ? lastOk() : S.mesId;
    const pend = planChunks(chat, sc.done + 1, upto, logTurns());
    return { chat, box, sc, upto, pend, msgs: pend.reduce((a, ch) => a + ch.ids.length, 0), turns: pend.reduce((a, ch) => a + ch.turns, 0) };
  }
  function drawAtlas() {
    const W = Math.min(560, at.clientWidth || window.innerWidth || 360);
    const T = S.T || emptyT(), areas = map.overview.areas;
    let view = null, err = '';
    try { view = currentView(); } catch (e) { console.error('[삼국지 형세도]', e); err = String(e && e.message || e); }
    const areaMeta = S.area ? areas.find(a => a.id === S.area) : null;
    const isLog = S.mode === 'log';
    // 이 채팅에서 답을 기다리는 요청이 있으면(다른 채팅에 다녀왔어도) 읽는 중으로 보이고 다시 부를 수 없다
    const flight = logFlights.get(chatIdNow()), otherTab = flight ? null : tabOther(chatIdNow()), elsewhere = !!otherTab?.busy, busy = !!flight || elsewhere;
    if (elsewhere) tabWatch(otherTab.left);
    // 직접 고치는 칸은 보는 시점이 바뀌면 비운다
    const fk = chatIdNow() + ':' + (view && view.log ? view.fixAt : '');
    if (isLog && factOpen.key !== fk) factOpen = { key: fk, fix: false, same: false, nf: false };
    if (isLog && factForm.key !== fk) factForm = { key: fk, open: false, kind: 'lord', msg: '', err: false, vals: {} };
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
    if (!T.year) {
      h += `<div class="empty"><b>시점을 읽지 못했어요.</b><br>최근 메시지의 상태창에서 연호(예: 建安二年)를 찾지 못했습니다. ‘시점 바꾸기’에서 서기 연도를 직접 넣어 주세요.${isLog ? '<br>작중 형세도는 그 시점의 정사 형세를 바탕으로 그리므로 먼저 시점이 있어야 해요.' : ''}${S.readErr ? `<br><small>읽는 중 오류: ${H(short(S.readErr, 200))}</small>` : ''}</div>`;
    } else if (!view) {
      h += `<div class="empty">형세를 만들지 못했어요.<br><small>${H(err)}</small></div>`;
    } else if (!areaMeta) {
      const off = busy ? ' disabled' : '';
      let tools = '';
      if (isLog) {
        // 읽기 상태: 마지막으로 읽은 곳과, 보는 시점까지 아직 읽지 않은 글. 갱신은 그 읽지 않은 글만 읽는다
        const si = scanInfo(), first = si.sc.done < 0, last = si.box.last, au = autoOf(si.box);
        const phase = flight ? ({ ask: '확인 중…', call: `읽는 중… ${flight.of > 1 ? `${flight.n + 1}/${flight.of}` : ''}` }[flight.phase] || '읽는 중…') : elsewhere ? '다른 탭에서 읽는 중…' : '';
        const lastTxt = lastLine(last, si.chat, si.sc.done);
        const fail = S.logErr && S.logErr.key === chatIdNow() && S.logErr.err && !S.logErr.err.moved && !S.logErr.err.away && !S.logErr.err.stopped && !S.logErr.err.save ? failHtml(S.logErr.err, S.logErr.conn, true) : '';
        const run = `<button type="button" class="tm-btn ${si.msgs || first ? 'tm-accent' : 'tm-ghost'}" data-a="runlog"${busy || !si.msgs ? ' disabled' : ''}>${phase || (first ? '처음 읽기' : '갱신')}</button>`;
        const stop = flight && flight.locked && flight.of > 1 && !flight.stop ? '<button type="button" class="tm-btn tm-ghost" data-a="stoplog">멈추기</button>' : '';
        h += `<div class="stale${si.msgs && !first ? '' : ' base'}"><b>${first ? '아직 읽지 않았어요.' : `메시지 #${si.sc.done}까지 읽었어요.`}</b>` +
          (si.msgs ? `<small>읽지 않은 글 ${si.msgs}개 · ${si.turns}턴 · ${si.pend.length}회 호출</small>` : first ? '<small>지금은 정사 형세입니다.</small>' : '') +
          (lastTxt ? `<small${last.stop ? ' class="warn"' : ''}>마지막 읽기: ${H(lastTxt)}</small>` : '') +
          (au && au.on && (au.hold || autoHeld.has(chatIdNow())) ? '<small class="warn">자동 갱신이 멈췄어요. 갱신하면 다시 이어집니다.</small>' : '') +
          `${fail}<div class="tm-acts">${run}${stop}</div></div>`;
        if (S.tabNote && S.tabNote === chatIdNow()) h += '<div class="stale"><b>다른 탭에서 방금 읽었어요.</b> 새로고침하면 보입니다.</div>';
        // 자동 갱신·전체 재분석: 지도 아래에 둔다
        const per = au && au.on ? clamp(Math.round(Number(au.n)) || logTurns(), 1, 200) : logTurns();
        const opts = [...new Set([...TURN_OPTS, per])].sort((a, b) => a - b).map(n => `<option value="${n}"${n === per ? ' selected' : ''}>${n}턴</option>`).join('');
        tools = `<div class="tm-logtools"><div class="auto"><label><input type="checkbox" data-e="auto-on"${au && au.on ? ' checked' : ''}${off}> 자동 갱신</label>` +
          `<select data-e="auto-n" aria-label="한 번에 읽는 턴 수"${off}>${opts}</select><span>마다</span></div>` +
          `<div class="tm-acts"><button type="button" class="tm-btn tm-ghost" data-a="relog"${off}>전체 재분석</button>` +
          (si.box.bak ? `<button type="button" class="tm-btn tm-ghost" data-a="unbak"${off}>${S.arm === 'unbak' ? '한 번 더 누르면 되돌려요' : si.box.bak.redo ? '재분석 결과로 되돌리기' : '재분석 전으로 되돌리기'}</button>` : '') + '</div></div>';
      }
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
        // 이 채팅의 지배권 이력. 줄을 누르면 그 거점의 이력이 열린다
        const landLine = x => `<div class="ev"><span>${H(x.text)}<small class="y">${H(x.row.src === 'manual' ? `메시지 #${x.row.i}에서 직접 지정` : `작중 변화 · ${x.at}`)}</small>${x.quote ? `<small class="q">“${H(short(x.quote, 90))}”</small>` : ''}</span><button type="button" class="tm-btn tm-ghost" data-go="${H(x.tid)}">이력</button></div>`;
        const lands = view.control.lands;
        if (lands.length) h += `<div class="maybe diff"><b>지배 세력 — 직접 고쳤거나 작중에서 바뀐 곳</b>${lands.map(landLine).join('')}</div>`;
        if (view.changes.length) h += `<div class="maybe diff"><b>정사와 달라진 점</b>${view.changes.map(x => evHtml(x, view.canFix)).join('')}</div>`;
        if (view.added.length) h += `<div class="maybe"><b>작중에서 확인된 소속</b>${view.added.slice(0, 24).map(x => evHtml(x, view.canFix)).join('')}</div>`;
        if (view.same.length) h += `<details class="maybe gone" data-fo="same"${factOpen.same ? ' open' : ''}><summary>정사와 같지만 작중 기준인 것 ${view.same.length}건</summary>${view.same.map(x => evHtml(x, view.canFix)).join('')}</details>`;
        // 직접 고친 기록: 직접 적은 값은 지우고(data-fx), 지운 자동 기록은 되살린다(data-fr)
        if (view.fixes.length) h += `<details class="maybe gone" data-fo="fix"${factOpen.fix ? ' open' : ''}><summary>직접 고친 기록 ${view.fixes.length}건</summary>${view.fixes.map(x => `<div class="ev"><span>${H(x.text)}<small class="q">${x.man ? `메시지 #${x.i}에서 직접 적음` : `지움${x.quote ? ` · “${H(short(x.quote, 80))}”` : ''}`}</small></span>` +
          (view.canFix ? `<button type="button" class="tm-btn tm-ghost" data-${x.man ? 'fx' : 'fr'}="${H(x.fid)}">${x.man ? '지우기' : '되살리기'}</button>` : '') + '</div>').join('')}</details>`;
        // 직접 고치기: 모델이 바꿀 수 있는 것은 모두 여기에서도 바꿀 수 있다(지금 보는 메시지 시점부터 적용)
        if (view.canFix) {
          const fin = (k, ph, list) => `<input type="text" data-e="${k}" maxlength="16" placeholder="${ph}" aria-label="${ph}" value="${H(factForm.vals[k] || '')}"${list ? ' list="tm-facs"' : ''}>`;
          const fbt = (a, label, side) => `<button type="button" class="tm-btn${side ? ' tm-ghost' : ''}" data-a="${a}">${label}</button>`;
          const kinds = [['lord', '소속'], ['life', '생사'], ['gar', '주둔'], ['off', '관리'], ['coop', '협력'], ['sup', '지지'], ['fac', '세력'], ['new', '새 세력']];
          const fsel = (k, opts) => `<select data-e="${k}" aria-label="바뀐 것">${opts.map(o => `<option${(factForm.vals[k] || opts[0]) === o ? ' selected' : ''}>${o}</option>`).join('')}</select>`;
          const kind = kinds.some(k => k[0] === factForm.kind) ? factForm.kind : 'lord';
          const ar = '<span class="ar">→</span>';
          const form = {
            lord: `<div class="fa">${fin('fa-p', '인물')}${ar}${fin('fa-l', '세력(없으면 비움)', true)}${fbt('fa-lord', '적기')}</div>`,
            life: `<div class="fa">${fin('fa-p', '인물')}${fbt('fa-dead', '사망')}${fbt('fa-alive', '생존')}</div>`,
            gar: `<div class="fa">${fin('fa-f', '세력', true)}${fin('fa-c', '성')}${fbt('fa-st', '주둔')}${fbt('fa-wd', '철수')}</div>`,
            off: `<div class="fa">${fin('fa-a', '곳(주·성)')}${fin('fa-o', '맡은 사람')}${fin('fa-t', '관직')}${fbt('fa-off', '적기')}</div>`,
            coop: `<div class="fa">${fin('fa-a', '곳(주·성)')}${fin('fa-w', '누가')}${ar}${fin('fa-m', '누구와', true)}${fin('fa-x', '무엇을')}${fbt('fa-coop', '적기')}${fbt('fa-coopx', '끝남', true)}</div>`,
            sup: `<div class="fa">${fin('fa-a', '곳(주·성)')}${fin('fa-w', '누가')}${ar}${fin('fa-m', '누구를', true)}${fin('fa-x', '무엇을')}${fbt('fa-sup', '적기')}${fbt('fa-supx', '끝남', true)}</div>`,
            fac: `<div class="fa">${fin('fa-f', '세력', true)}${fsel('fa-g', ['계승', '멸망', '분열', '존속'])}${fin('fa-h', '새 우두머리')}${fbt('fa-fac', '적기')}</div>`,
            new: facNewHtml(),
          }[kind];
          h += `<details class="maybe fixadd"${factForm.open ? ' open' : ''}><summary>직접 고치기</summary>` +
            `<div class="fkinds" role="group" aria-label="고칠 것">${kinds.map(([k, n]) => `<button type="button" data-fk="${k}" aria-pressed="${k === kind}">${n}</button>`).join('')}` +
            '<button type="button" class="tm-btn tm-ghost" data-a="ref">정사·연의 참고</button></div>' +
            `<p role="status"${factForm.err ? ' class="err"' : ''}>${H(factForm.msg || `메시지 #${view.fixAt} 시점부터 적용됩니다.`)}</p>${form}${facList(view)}</details>`;
        }
        h += tools + `<div class="basis">바탕: 정사 형세${view.lastPast ? ` (${H(view.lastPast.name)} 뒤)` : ''}</div>`;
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
    if (S.ref && view) h += `<div class="tm-pop tm-ref">${refHtml()}</div>`;
    else if (S.pop && view) h += `<div class="tm-pop">${popHtml(view, S.pop)}</div>`;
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
      scanTrim();
      const last = lastOk();
      const id = mesEl && mesEl.getAttribute ? Number(mesEl.getAttribute('mesid')) : last;
      S.mesId = Number.isInteger(id) && id >= 0 ? id : last;
      S.latest = !mesEl || S.mesId >= last;
      S.area = null; S.pop = null; S.ref = null; S.arm = ''; S.edit = false;
      if (S.logErr && S.logErr.key !== chatIdNow()) S.logErr = null;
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
    S.ref = null; S.arm = '';
    factForm = { key: '', open: false, kind: 'lord', msg: '', err: false, vals: {} };
    factOpen = { key: '', fix: false, same: false, nf: false };
    at.classList.remove('show');
    at.remove();
    atBox.innerHTML = '';
    if (S.pushed) { S.pushed = false; if (fromPop !== true) { try { if (history.state && history.state.tmAtlas) history.back(); } catch {} } }
  }
  window.addEventListener('popstate', () => { if (S.open) { S.pushed = false; closeAtlas(true); } });
  function toggleColorEditor(keyboard, open = !colorPoint) {
    if (S.mode !== 'log' || !atBox.querySelector('[data-a="color-edit"]')) return;
    if (open && colorPoint) return;
    colorPoint = open ? { point: currentView().control.point, saving: false, error: '', note: '', name: '' } : null;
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
    if (saved) { editor.note = typeof saved === 'string' ? saved : '고쳤어요.'; editor.name = ''; }
    else editor.error = '저장하지 못했어요. 연결과 보고 있는 시점을 확인해 주세요.';
    renderAtlas();
    if (keyboard) (atBox.querySelector('[data-faction][aria-pressed="true"]') || atBox.querySelector('[data-a="color-edit"]'))?.focus({ preventScroll: true });
  }
  /** 고른 곳의 세력을 정한다. choice는 { key, name, hue }, 없으면 되돌리기(이 시점에서 고친 것을 지우거나, 여기부터 정사 기준으로) */
  function saveColor(choice, keyboard) {
    return landAct(async (point, view) => {
      const control = view.control, tid = landTargetOf(control, S.area), info = LAND.get(tid);
      if (choice) return await setLand(point, tid, choice) && `고쳤어요 — ${landLabel(info)}: ${choice.name}`;
      const mine = control.land.rowsOf(tid).find(r => r.src === 'manual' && r.i === control.land.p);
      if (mine) return await dropLand(point, mine) && `이 시점에서 고친 것을 지웠어요 — ${landLabel(info)}`;
      return await setLand(point, tid, null) && `여기부터 정사 기준입니다 — ${landLabel(info)}`;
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
  at.addEventListener('toggle', e => { if (e.target.matches?.('details.fixadd:not([data-fo])')) factForm.open = e.target.open; else if (e.target.matches?.('details[data-fo]')) factOpen[e.target.dataset.fo] = e.target.open; }, true);
  // 적던 글은 기억해 둔다: 참고 창을 열었다 닫거나 화면을 다시 그려도 입력값이 남는다
  at.addEventListener('input', e => {
    const k = e.target.dataset?.e;
    if (k && /^f[an]-/.test(k)) factForm.vals[k] = e.target.value;
    else if (k === 'land-name' && colorPoint) colorPoint.name = e.target.value;
  });
  at.addEventListener('change', e => {
    const k = e.target.dataset?.e;
    if (k && /^f[an]-/.test(k)) factForm.vals[k] = e.target.value;
    else if (k === 'ref-area' && S.ref) { S.ref.area = e.target.value; renderAtlas(); }
    else if (k === 'auto-on') void autoSet(e.target.checked, atBox.querySelector('[data-e="auto-n"]')?.value);
    else if (k === 'auto-n') {
      const n = clamp(Math.round(Number(e.target.value)) || 20, 1, 200), au = autoOf(ctx().chatMetadata?.tm_samguk);
      // 자동 갱신이 켜져 있으면 주기를 바꾸는 것도 다시 동의를 받는다
      if (au && au.on) void autoSet(true, n);
      else { CFG.LOG_TURNS = n; api.saveCfg(); renderAtlas(); }
    }
  });
  at.addEventListener('keydown', e => {
    // 적기 단추가 하나뿐인 줄에서만 Enter로 적는다(사망·생존, 주둔·철수처럼 둘이면 직접 고른다)
    if (e.key === 'Enter' && e.target.matches?.('.fa input')) { e.preventDefault(); const bs = e.target.closest('.fa').querySelectorAll('button.tm-btn:not(.tm-ghost)'); if (bs.length === 1) bs[0].click(); return; }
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
    if (previousTap && !S.pop && !S.ref && previousTap.area === S.area && previousTap.scroll === at.scrollTop &&
        e.detail > 0 && e.timeStamp - previousTap.time <= 500 &&
        Math.hypot(e.clientX - previousTap.x, e.clientY - previousTap.y) <= 18) {
      toggleColorEditor(false, true);
      return;
    }
    if ((S.pop || S.ref) && !t.closest('.tm-pop')) { S.pop = null; S.ref = null; renderAtlas(); return; }
    if (t.closest('.tm-popx')) { S.pop = null; S.ref = null; renderAtlas(); return; }
    if (S.ref) return;
    if (S.arm && !t.closest('[data-a="unbak"]')) S.arm = '';
    const tok = t.closest('[data-tok]');
    // 다시 시도: 직접 누른 것이므로 확인창을 거쳐, 읽다 만 곳부터 잇는다
    if (tok) { const inp = tok.closest('.tm-tok').querySelector('input'), v = parseInt(inp && inp.value, 10); api.setMaxTokens(Number.isFinite(v) && v > 0 ? v : 0); S.logErr = null; void runScan('update'); return; }
    if (t.closest('.tm-tok')) return;
    const fx = t.closest('button[data-fx], button[data-fr]');
    if (fx) { void factAct(fx.dataset.fx || fx.dataset.fr, fx.dataset.fr ? 'undel' : 'del'); return; }
    const fz = t.closest('button[data-fz]');
    if (fz) { void factReset(fz.dataset.fz); return; }
    const fkind = t.closest('button[data-fk]');
    if (fkind) { factForm.kind = fkind.dataset.fk; factForm.msg = ''; factForm.err = false; factForm.open = true; renderAtlas(); return; }
    const hue = t.closest('button[data-hue]');
    if (hue) { factForm.vals['fn-c'] = hue.dataset.hue; renderAtlas(); return; }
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
        return !!choice && await setLand(point, row.tid, choice) && `지정했어요 — ${landLabel(row.info)}: ${name}`;
      }, e.detail === 0);
      return;
    }
    if (t.closest('.land-more, .fa') && !t.closest('button')) return;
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
      else if (act === 'tolatest') { S.latest = true; S.mesId = lastOk(); readScene(); renderAtlas(); }
      else if (act === 'runlog') void runScan('update');
      else if (act === 'relog') void runScan('full');
      else if (act === 'stoplog') { const f = logFlights.get(chatIdNow()); if (f) f.stop = true; renderAtlas(); }
      else if (act === 'unbak') { if (S.arm === 'unbak') { S.arm = ''; void restoreBackup(); } else { S.arm = 'unbak'; renderAtlas(); } }
      // 참고 창: 누를 때만 연다. 상세 지도에서는 그 지역, 큰 지도에서는 적어 둔 곳이나 현재 위치의 지역부터 보여 준다
      else if (act === 'ref') {
        const typed = atlas.geo.locate(cleanNm(factForm.vals['fa-a'] || factForm.vals['fa-c'] || ''));
        S.ref = { area: S.area || (typed && typed.areas[0]) || (S.T && S.T.here) || map.overview.areas[0].id };
        renderAtlas();
      }
      else if (act === 'fac-new') void facNew();
      else if (/^fa-(?:lord|dead|alive|st|wd|off|coopx?|supx?|fac)$/.test(act)) void factAdd(act.slice(3));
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
      closePanel(); pBody.innerHTML = ''; cur = null; if (S.open) closeAtlas(); S.logErr = null; S.tabNote = '';
      scanTrim();
      // 다른 채팅에 있는 동안 받아 둔 풀이·해설이 있으면, 그 채팅으로 돌아온 지금 메시지에 적어 둔다
      setTimeout(() => { try { flushOwed(); } catch (e) { console.warn('[삼국지 독해] 풀이 저장 실패', e); } }, 0);
    });
  } catch {}

  return {
    atlas, decorate, strip, evidence, selectionInfo, frameSelection, selectionKind, openAtlas, closeAtlas, openPassage, openCommentary, addMesButton, closePanel, timeFor, connName, topicPolicies,
    paraCached: (id, ko, orig) => paraHit(bindOf(Number(id)), ko, orig),
    _S: S, _t: { logView, scanOf, planChunks, okMsg, isBot, buildJob, applyEvents, runScan, autoCheck, factState, landState, quoteIn, alignment, sceneCache, bindOf, cacheGet, memo },
  };
}
