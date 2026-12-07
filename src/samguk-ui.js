/* 삼국지 독해·형세도 — 화면
   · 대사 각주 [1][2] → 대사 풀이 창 (쉬운 풀이 · 추가 해설)
   · 추가 해설: 메시지 원문 전체를 읽고 인물별 해설 → 질문과 답 → 정책·책략
   · 형세도: 작중 로그 / 정사 / 연의, 큰 지도 → 지역 상세
   모델 호출은 사용자가 버튼을 눌렀을 때만 한다. */

export function initSamguk(api, D, M, pack, lex) {
  const { H, CFG } = api;
  const ctx = api.ctx;
  const map = pack.map || null;
  const atlas = map ? D.makeAtlas(pack, map) : null;
  const HAN_RE = /[㐀-鿿]/g;
  const short = (s, n) => { s = String(s || '').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, Number.isFinite(+v) ? +v : a));
  const SYS_READ = '너는 삼국지 배경 이야기를 처음 읽는 독자를 돕는 독해 도우미다. 초등 고학년도 이해할 쉬운 한국어로, 반말 서술체(~다)로 쓴다. 주어진 글에 없는 사실을 지어내지 않는다. 요청한 형식만 출력한다.';

  /* ───────── 원문 찾기 ───────── */
  const evCache = new WeakMap();
  const msgOf = el => { const id = el && el.closest('.mes[mesid]') ? el.closest('.mes[mesid]').getAttribute('mesid') : null; return id == null ? null : { id: +id, msg: ctx().chat[id] }; };
  const BLOCKS = 'p,li,blockquote,h1,h2,h3,h4';
  function sceneCache(root) {
    const m = msgOf(root);
    if (!m || !m.msg) return null;
    let c = evCache.get(root);
    if (!c || c.mes !== m.msg.mes) {
      const sp = D.splitMessage(m.msg.mes);
      const han = (sp.body.match(HAN_RE) || []).length;
      c = { mes: m.msg.mes, full: sp.body, han: han >= 8 && han > sp.body.replace(/\s/g, '').length * 0.3, paras: sp.body.split(/\n+/).map(s => s.trim()).filter(Boolean), quotes: D.quotesOf(sp.body), blocks: null, at: 0 };
      evCache.set(root, c);
    }
    return c;
  }
  /** 본문 글자 하나가 놓인 문단의 원문(가능하면)과 메시지 원문 전체 */
  function evidence(root, node) {
    const c = sceneCache(root);
    if (!c) return null;
    let para = '';
    if (c.han && node) {
      const now = performance.now();
      if (!c.blocks || now - c.at > 400) { c.blocks = [...root.querySelectorAll(BLOCKS)].filter(b => b.textContent.trim() && !b.closest('.wx-fn')); c.at = now; }
      if (c.blocks.length === c.paras.length) {
        const b = (node.nodeType === 1 ? node : node.parentElement).closest(BLOCKS);
        const i = c.blocks.indexOf(b);
        if (i >= 0) para = c.paras[i];
      }
    }
    return { full: c.full, han: c.han, para };
  }

  /* ───────── 대사 각주 ───────── */
  const SKIP = '.wx-fn,.wx-n,code,pre,.tm-un,script,style,textarea';
  const mkSup = () => { const s = document.createElement('sup'); s.className = 'tm-un'; s.setAttribute('role', 'button'); s.tabIndex = 0; return s; };
  const setSup = (s, i, text) => {
    if (s.dataset.u !== String(i)) { s.dataset.u = String(i); s.dataset.n = `[${i + 1}]`; s.setAttribute('aria-label', `대사 ${i + 1} 풀이`); }
    s._tmText = text;
  };
  const strip = (root = document) => root.querySelectorAll('.tm-un').forEach(x => x.remove());
  function decorate(el) {
    if (!CFG.ON || CFG.UTTER === false) { if (el.querySelector('.tm-un')) strip(el); return; }
    const qs = [...el.querySelectorAll('q')].filter(q => !q.closest(SKIP) && q.textContent.trim().length >= 2);
    if (qs.length) {
      const keep = new Set();
      qs.forEach((q, i) => {
        let s = q.nextSibling;
        if (!(s && s.nodeType === 1 && s.classList.contains('tm-un'))) { s = mkSup(); q.after(s); }
        setSup(s, i, q.textContent.replace(/^[“"「『]|[”"」』]$/g, '').trim());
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
  };
  const closePanel = () => panel.classList.remove('show');
  panel.querySelector('.tm-px').onclick = closePanel;

  const connName = () => {
    if (!CFG.PROFILE) return '현재 채팅 연결(본 모델)';
    const p = api.profiles().find(x => x.id === CFG.PROFILE);
    return p ? `연결 프로필 ‘${p.name || p.id}’` : '선택한 프로필(찾을 수 없음)';
  };
  /** 분석용 프로필을 고르지 않았으면, 본 모델로 보내기 전에 한 번 묻는다 */
  function gate(box) {
    if (CFG.PROFILE || CFG.MAIN_OK) return Promise.resolve(true);
    return new Promise(resolve => {
      box.innerHTML = '<div class="tm-gate"><b>분석용 연결 프로필이 지정되지 않았어요.</b><br>지금 실행하면 <b>현재 채팅 연결(본 모델)</b>로 요청합니다. 설정 › 모델에서 저렴한 프로필을 고르면 그 프로필로만 요청해요.' +
        '<div class="tm-acts"><button type="button" class="tm-btn" data-g="once">이번만 실행</button><button type="button" class="tm-btn tm-ghost" data-g="always">앞으로 묻지 않기</button><button type="button" class="tm-btn tm-ghost" data-g="no">취소</button></div></div>';
      box.onclick = e => {
        const b = e.target.closest('[data-g]');
        if (!b) return;
        box.onclick = null;
        if (b.dataset.g === 'always') { CFG.MAIN_OK = true; api.saveCfg(); }
        if (b.dataset.g === 'no') box.innerHTML = '';
        resolve(b.dataset.g !== 'no');
      };
    });
  }
  async function callModel(sys, prompt, maxTokens) {
    const reply = await api.ask(sys, prompt, { maxTokens });
    const s = String(reply || '').replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '').trim();
    if (!s) throw new Error('빈 응답');
    return s;
  }
  function readJson(reply) {
    const s = String(reply || '').replace(/^```(?:json)?/i, '').replace(/```\s*$/, '').trim();
    const a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch {} }
    try { const d = api.parse(s, '{', '}', {}); if (d && typeof d === 'object') return d; } catch {}
    return null;
  }
  const failBox = (box, err) => { box.innerHTML = `<div class="tm-err">실패 · ${H(api.failReason(err))}<br><small>사용한 연결: ${H(connName())}. 다른 모델로 대신 보내지 않았어요.</small></div>`; };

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
    const T = { year: null, month: null, season: null, eraKo: '', anchor: null, here: null, seat: '', src: '' };
    if (s) {
      Object.assign(T, { year: s.t.year, month: s.t.month, season: s.t.season, eraKo: s.t.eraKo || '', seat: s.t.seat || '', src: s.t.src, alts: s.t.alts });
      if (atlas && T.seat) { const l = atlas.geo.locateHan(T.seat) || atlas.geo.locate(T.seat); if (l) { T.here = l.areas[0]; T.hereCity = l.city || null; } }
    }
    // 로그에 ‘○○ 전투 뒤’ 같은 단서가 있으면 그 사건 뒤의 형세를 고른다 (단서가 없으면 같은 계절의 사건은 반영하지 않음)
    let clue = null;
    if (atlas && T.year) {
      try {
        const chat = ctx().chat || [], m = chat[id];
        const txt = [s ? s.status : '', m ? D.splitMessage(originalOf(m)).body : '', (m && m.extra && m.extra.display_text) || ''].join('\n');
        clue = atlas.clueFor(atlas.fold('history', T), txt);
        if (clue && clue.after) T.anchor = clue.ev.id;
      } catch (e) { console.warn('[삼국지 형세도]', e); }
    }
    return { T, status: s ? s.status : '', from: s ? s.from : -1, clue };
  }
  /** 장면에 실제로 닿는 정책·책략 자료만 고른다 (인물·지명처럼 흔한 말만 겹친 자료는 뺀다) */
  function topicPolicies(text) {
    if (!atlas) return [];
    const t = String(text || '');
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
  const arr = x => (Array.isArray(x) ? x : x ? [x] : []);
  function policyDigest(ps) {
    return ps.slice(0, 3).map(p => `[정책자료 id=${p.id}] ${p.title}\n 쉬운 뜻: ${short(p.reader_meaning, 220)}\n` + arr(p.versions).map(v =>
      ` · ${TRACK_KO[v.track] || v.track}(${short(v.status, 40)}): 상황 ${short(v.setting, 140)} / 목표 ${short(v.goal, 120)} / 입안 ${arr(v.proposers).join(', ') || '기록 없음'} / 결정 ${arr(v.decision_makers).join(', ') || '기록 없음'} / 실행 ${arr(v.implementers).join(', ') || '기록 없음'} / 결과 ${short(v.outcome || '기록 없음', 120)} / 영향 ${short(v.effect, 140)}`).join('\n')).join('\n');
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

  /* ───────── 쉬운 풀이 (고른 대목만 보냄) ───────── */
  const memo = new Map();
  const cacheGet = (id, key) => { const k = id + '|' + key; if (memo.has(k)) return memo.get(k); const m = ctx().chat[id]; const v = m && m.extra && m.extra.tm_samguk && m.extra.tm_samguk[key]; return v || null; };
  const cacheSet = (id, key, val) => {
    memo.set(id + '|' + key, val);
    try {
      const m = ctx().chat[id];
      if (!m) return;
      m.extra = m.extra || {};
      const box = m.extra.tm_samguk = m.extra.tm_samguk || {};
      const keys = Object.keys(box);
      if (keys.length > 12) delete box[keys[0]];
      box[key] = val;
      const c = ctx();
      (c.saveChatDebounced || c.saveChat || (() => {})).call(c);
    } catch (e) { console.warn('[삼국지 형세도] 풀이 저장 실패', e); }
  };
  const hash = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  async function paraphrase(text, orig, box, id) {
    const key = 'p:' + hash(text);
    const hit = id != null && cacheGet(id, key);
    if (hit) { box.innerHTML = `<div class="tm-para">${H(hit)}</div>`; return; }
    if (!(await gate(box))) return;
    box.innerHTML = `<div class="tm-wait">쉬운 말로 풀어 쓰는 중… <small>${H(connName())}</small></div>`;
    try {
      const terms = termDigest([orig || '', text], 6, 70);
      const prompt = '아래 [고른 글]을 어린 독자도 이해할 수 있는 한국어로 다시 써라.\n' +
        '- 고른 글만 다룬다. 앞뒤 사정을 지어내지 않는다.\n' +
        '- 대사라면 누가 누구에게 무엇을 요구하거나 불평하는지 그대로 살린다. 말하는 사람의 처지를 다른 것으로 바꾸지 않는다(예: 군사들을 먹일 군량 걱정을 자기 가족의 생계 걱정으로 바꾸면 안 된다).\n' +
        '- 옛말·비유·고사·관직 이름은 쉬운 말로 푼다. 자·별호는 본명을 함께 적는다.\n' +
        '- 대사는 큰따옴표 안에 말하듯이, 지문은 지문처럼 쓴다. 해설이나 머리말을 덧붙이지 않는다.\n' +
        (terms.length ? '\n[참고 사전]\n' + terms.join('\n') + '\n' : '') +
        (orig ? '\n[고른 글의 원문]\n' + orig + '\n' : '') + '\n[고른 글]\n' + text;
      const out = await callModel(SYS_READ, prompt, 3000);
      if (id != null) cacheSet(id, key, out);
      box.innerHTML = `<div class="tm-para">${H(out)}</div>`;
    } catch (err) { failBox(box, err); }
  }

  /* ───────── 추가 해설 ───────── */
  const srcHtml = list => arr(list).filter(Boolean).map(s => `<span class="tm-src">${s.url ? `<a href="${H(s.url)}" target="_blank" rel="noopener noreferrer">${H(s.title || '출전')}</a>` : H(s.title || '')}${s.locator ? ` <small>${H(short(s.locator, 80))}</small>` : ''}</span>`).join('');
  function policyHtml(p) {
    const row = (k, v) => (v ? `<div class="tm-kv"><span>${k}</span><div>${v}</div></div>` : '');
    const names = x => arr(x).map(H).join('<br>');
    return `<div class="tm-pol"><div class="tm-polt">${H(p.title)}</div><div class="tm-polm">${H(p.reader_meaning || '')}</div>` + arr(p.versions).map(v =>
      `<details class="tm-ver"${v.track === 'history' ? ' open' : ''}><summary><b>${H(TRACK_KO[v.track] || v.track)}</b> <small>${H(v.status || '')}</small></summary>` +
      row('상황', H(v.setting || '')) + row('목표', H(v.goal || '')) + row('입안', names(v.proposers) || '<i>기록 없음</i>') + row('채택', names(v.decision_makers) || '<i>기록 없음</i>') +
      row('실행', names(v.implementers) || '<i>기록 없음</i>') + row('비용·부담', arr(v.costs).map(c => H((c.type ? c.type + ': ' : '') + (c.text || ''))).join('<br>')) +
      row('이익', names(v.beneficiaries)) + row('결과', H(v.outcome || '') || '<i>시행·성패 기록 없음</i>') + row('달라진 형세', H(v.effect || '')) + row('근거', srcHtml(v.sources)) + '</details>').join('') + '</div>';
  }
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
    const plans = arr(d.plans).filter(x => x && (x.name || x.what));
    const shown = new Set();
    if (plans.length || meta.policies.length) h += '<div class="tm-lab">정책·책략</div>';
    plans.forEach(pl => {
      const kv = (k, v) => (v ? `<div class="tm-kv"><span>${k}</span><div>${H(v)}</div></div>` : '');
      h += `<div class="tm-plan"><div class="tm-polt">${H(pl.name || '방안')}</div>` + kv('내용', pl.what) + kv('목적', pl.why) + kv('필요한 것', pl.needs) + kv('이익', pl.gain) + kv('부담', pl.burden) +
        (arr(pl.steps).length ? '<div class="tm-kv"><span>단계</span><div>' + arr(pl.steps).map(s => `<div class="tm-step"><em>${H(s.did || '')}</em> <b>${H(s.who || '')}</b> — ${H(s.text || '')}</div>`).join('') + '</div></div>' : '') +
        kv('이 장면에서', pl.done) + '</div>';
      const p = atlas && atlas.policies.find(x => x.id === pl.id);
      if (p && !shown.has(p.id)) { shown.add(p.id); h += policyHtml(p); }
    });
    meta.policies.forEach(p => { if (!shown.has(p.id)) { shown.add(p.id); h += policyHtml(p); } });
    if (!h) h = `<p class="tm-p">${H(d.x || d.text || '')}</p>`;
    h += `<div class="tm-foot">읽은 범위: 이 메시지 원문 전체${meta.prev || meta.next ? ` + 앞 ${meta.prev}개 · 뒤 ${meta.next}개` : ''} (상태창·선택지·이미지 호출 제외) · ${H(meta.conn)}</div>`;
    return h;
  }
  async function commentary(id, focus, focusOrig, box, force) {
    const parts = sceneParts(id);
    const body = parts.map(p => p.body).join('\n');
    const key = 'c:' + hash(focus + '|' + parts.map(p => p.id + ':' + p.body.length).join(','));
    const pol = topicPolicies(body + '\n' + focus);
    const meta = { prev: parts.findIndex(p => p.focus), next: parts.length - 1 - parts.findIndex(p => p.focus), policies: pol, conn: connName() };
    const hit = !force && cacheGet(id, key);
    const redo = '<div class="tm-acts"><button type="button" class="tm-btn tm-ghost" data-act="recomm">다시 해설</button></div>';
    if (hit) { box.innerHTML = commentaryHtml(hit, meta) + redo; return; }
    if (!body.trim()) { box.innerHTML = '<div class="tm-err">이 메시지의 원문을 찾지 못했어요.</div>'; return; }
    if (!(await gate(box))) return;
    box.innerHTML = `<div class="tm-wait">메시지 원문 전체를 읽고 해설하는 중… <small>${H(connName())}</small></div>`;
    try {
      const tf = timeFor(id);
      const terms = termDigest([body, focus], 12, 90);
      const sit = situation(tf.T);
      const prompt = '[장면 원문]\n' + parts.map((p, i) => `〈메시지 ${i + 1}/${parts.length}${p.focus ? ' · 독자가 읽는 메시지' : ''} · ${p.name}〉\n${p.body}`).join('\n\n') +
        `\n\n[독자가 고른 대목 — 한국어 번역문]\n${focus}` + (focusOrig ? `\n[고른 대목의 원문]\n${focusOrig}` : '') +
        (tf.status ? `\n\n[참고: 상태창]\n${short(tf.status, 400)}` : '') +
        (terms.length ? '\n\n[참고: 사전]\n' + terms.join('\n') : '') +
        (pol.length ? '\n\n[참고: 정책·책략 자료]\n' + policyDigest(pol) : '') +
        (sit ? '\n\n[참고: 정사 형세 — 작중 전개와 다를 수 있음. 본문과 어긋나면 본문을 따른다]\n' + sit : '') +
        '\n\n위 장면을 처음 읽는 독자에게 해설한다. 아래 JSON만 출력한다.\n' +
        '{"focus":"고른 대목이 이 장면에서 무슨 말인지 2~3문장","people":[{"name":"인물 이름","silent":false,"text":"해설문"}],"qa":[{"q":"질문","a":"답"}],' +
        '"plans":[{"name":"방안 이름","id":"정책자료 id 또는 빈 문자열","what":"내용","why":"목적","needs":"필요한 사람·물자·비용","gain":"이익을 얻는 쪽","burden":"부담을 지는 쪽","steps":[{"who":"누가","did":"인용한 고사|속으로 떠올림|요구|제안|결정|실행","text":"무엇을"}],"done":"이 장면에서 실제로 정해지거나 시행된 것"}]}\n' +
        '규칙:\n' +
        '1. people — 장면에서 말하거나 속마음이 드러난 인물마다 하나(최대 5명, 고른 대목을 말한 인물 먼저). 그 인물이 처한 사정, 누구와 어떤 관계인지, 무엇이 아쉬워 협력하는지, 무엇을 얻고 어떤 부담을 지는지, 왜 하필 지금 그 말을 꺼냈는지를 본문에서 읽히는 만큼만 4~6문장으로. 말없이 생각만 드러난 인물은 silent를 true로. 본문에서 확인되지 않는 조건·속셈은 "이 대화에서는 확인되지 않는다"고 쓴다.\n' +
        '2. qa — 이 장면을 읽는 독자가 실제로 궁금해할 질문 3~5개와 답. 이 장면에만 맞는 질문이어야 하고, 고른 대목과 닿은 질문을 먼저 둔다.\n' +
        '3. 누가 요구했고, 누가 옛 고사를 인용했고, 누가 속으로 방안을 떠올렸고, 누가 결정·실행했는지 단계를 섞지 않는다. 떠올리기만 한 일을 실행했다고 쓰지 않는다. 아직 성사되지 않은 거래는 성사되지 않았다고 쓴다.\n' +
        '4. 별명·통칭이 한 사람이 아니라 무리를 가리킬 수 있으면 특정 인물로 단정하지 않는다. 이익을 보는 쪽과 부담을 지는 쪽을 본문대로 구별한다.\n' +
        '5. 선택지·상태창은 뺀 본문이다. 아직 일어나지 않은 일을 일어난 일로 쓰지 않는다.\n' +
        '6. 지명·인명은 원문 한자를 보고 구별한다(예: 荊襄과 南陽은 다른 곳). 참고 자료는 뜻을 풀 때만 쓰고, 작중에 없는 역사 사실을 장면에 덧씌우지 않는다.\n' +
        '7. plans — 정책·책략·거래 방안이 나올 때만 쓴다. 참고 자료에 대응하는 정책자료가 있으면 id를 적는다. 없으면 빈 배열.\n' +
        '8. 한국어, 쉬운 말, 반말 서술체(~다).';
      const reply = await callModel(SYS_READ, prompt, 8000);
      const d = readJson(reply) || { x: reply };
      cacheSet(id, key, d);
      meta.conn = connName();
      box.innerHTML = commentaryHtml(d, meta) + redo;
    } catch (err) { failBox(box, err); }
  }

  /* ───────── 대사 풀이 창 ───────── */
  let cur = null; // { id, ko, orig }
  function guessSpeaker(c, q) {
    if (!atlas || !c || !q) return '';
    const before = c.full.slice(Math.max(0, q.at - 48), q.at).split('\n').pop();
    let best = '', at = -1;
    for (const p of atlas.people) for (const n of [p.hanja, ...(p.aliases || [])]) {
      if (!n || !/[㐀-鿿]/.test(n)) continue;
      const i = before.lastIndexOf(n);
      if (i > at) { at = i; best = p.name; }
    }
    return best;
  }
  function termChips(keys, fromOrig) {
    return keys.map(k => { const r = api.term(k); return r ? `<button type="button" class="tm-term${fromOrig.has(k) ? ' tm-fromorig' : ''}" data-k="${H(k)}" style="--c:${api.catColor(r[0])}">${H(k)}${r[1] ? ` <small>${H(r[1])}</small>` : ''}</button>` : ''; }).join('');
  }
  function openUtterance(sup) {
    const el = sup.closest('.mes_text'), m = msgOf(sup);
    if (!el || !m) return;
    const i = +sup.dataset.u, ko = sup._tmText || '';
    const c = sceneCache(el);
    const total = el.querySelectorAll('.tm-un').length;
    const q = c && c.quotes.length === total ? c.quotes[i] : null;
    const orig = q && c.han ? q.text : '';
    const who = q && c.han ? guessSpeaker(c, q) : '';
    const keys = [], fromOrig = new Set();
    const qEl = sup.previousElementSibling && sup.previousElementSibling.tagName === 'Q' ? sup.previousElementSibling : null;
    (qEl ? qEl.querySelectorAll('.wx[data-k]') : []).forEach(s => { if (!keys.includes(s.dataset.k)) keys.push(s.dataset.k); });
    if (orig) for (const h of D.scanHan(lex, orig, 12)) { const k = h.keys.find(x => api.term(x)); if (k && !keys.includes(k)) { keys.push(k); fromOrig.add(k); } }
    cur = { id: m.id, ko, orig };
    openPanel(`대사 [${i + 1}]`,
      `<div class="tm-uq">“${H(ko)}”</div>` +
      (who || orig ? `<div class="tm-usub">${who ? `말한 이(원문 앞글로 추정) <b>${H(who)}</b>` : ''}${orig ? `<details><summary>원문 보기</summary><div lang="zh">${H(orig)}</div></details>` : ''}</div>` : '') +
      (c && c.han && !q ? '<div class="tm-usub">번역문과 원문의 대사 수가 달라 이 대사의 원문 자리를 짚지 못했어요. 추가 해설은 메시지 원문 전체를 읽습니다.</div>' : '') +
      (keys.length ? `<div class="tm-lab">이 대사에 나온 말${fromOrig.size ? ' <small>· 점선은 원문에서 찾은 말</small>' : ''}</div><div class="tm-terms">${termChips(keys, fromOrig)}</div><div class="tm-termbox"></div>` : '') +
      '<div class="tm-acts"><button type="button" class="tm-btn" data-act="para">쉬운 풀이</button><button type="button" class="tm-btn tm-accent" data-act="comm">추가 해설</button></div>' +
      '<div class="tm-out" data-out="para"></div><div class="tm-out" data-out="comm"></div>');
    const hit = cacheGet(m.id, 'p:' + hash(ko));
    if (hit) pBody.querySelector('[data-out="para"]').innerHTML = `<div class="tm-para">${H(hit)}</div>`;
  }
  /** 드래그 풀이 결과의 ‘추가 해설’ 버튼에서 부른다 */
  function openCommentary(id, focus) {
    id = Number(id);
    if (!Number.isInteger(id) || !ctx().chat[id]) { api.notify('info', '채팅 메시지 안에서 고른 글만 추가 해설을 볼 수 있어요.'); return; }
    cur = { id, ko: focus, orig: '' };
    openPanel('추가 해설', `<div class="tm-uq tm-clip">${H(focus)}</div><div class="tm-out" data-out="comm"></div>`);
    commentary(id, focus, '', pBody.querySelector('[data-out="comm"]'), false);
  }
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
    if (act === 'para') paraphrase(cur.ko, cur.orig, pBody.querySelector('[data-out="para"]'), cur.id);
    else if (act === 'comm' || act === 'recomm') commentary(cur.id, cur.ko, cur.orig, pBody.querySelector('[data-out="comm"]'), act === 'recomm');
  });

  /* ───────── 형세도 ───────── */
  const INK = M.MAP_THEMES.ink;
  const hueColor = hue => (M.FACTION_HUES[hue] || M.FACTION_HUES.gray)[2];
  const at = document.createElement('div');
  at.id = 'tm-atlas';
  at.innerHTML = '<div class="tm-at"></div>';
  document.body.append(at);
  const atBox = at.firstChild;
  const S = { open: false, mode: 'history', T: null, area: null, mesId: 0, manual: false, edit: false, clue: null, log: null, logBusy: false, logErr: '', pop: null, status: '' };
  const logCache = new Map(); // chatId → { data, mesId, at }
  let lastPrompt = null;
  try {
    const { eventSource, eventTypes } = ctx();
    const chatId = () => { try { return ctx().getCurrentChatId ? ctx().getCurrentChatId() : ''; } catch { return ''; } };
    if (eventTypes.CHAT_COMPLETION_PROMPT_READY) eventSource.on(eventTypes.CHAT_COMPLETION_PROMPT_READY, d => { if (!d || d.dryRun || !Array.isArray(d.chat)) return; lastPrompt = { chatId: chatId(), parts: d.chat.map(m => ({ role: m.role, text: typeof m.content === 'string' ? m.content : arr(m.content).map(x => x && x.text || '').join('\n') })) }; });
    if (eventTypes.GENERATE_AFTER_COMBINE_PROMPTS) eventSource.on(eventTypes.GENERATE_AFTER_COMBINE_PROMPTS, d => { if (!d || d.dryRun || typeof d.prompt !== 'string') return; lastPrompt = { chatId: chatId(), parts: [{ role: 'prompt', text: d.prompt }] }; });
  } catch {}
  const curChatId = () => { try { return (ctx().getCurrentChatId ? ctx().getCurrentChatId() : '') || 'chat'; } catch { return 'chat'; } };

  function logContext() {
    const budget = clamp(CFG.LOG_CHARS || 14000, 4000, 60000);
    const tidy = s => String(s || '').replace(/<(choices?|options?|think(?:ing)?)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '').replace(/!\[[^\]]*\]\([^)]*\)|<img\b[^>]*>/gi, '').trim();
    let text = '', basis = '';
    if (lastPrompt && lastPrompt.chatId === (ctx().getCurrentChatId ? ctx().getCurrentChatId() : '') && lastPrompt.parts.length) {
      text = lastPrompt.parts.map(p => `〈${p.role}〉\n${tidy(p.text)}`).join('\n\n');
      basis = '마지막으로 모델에 보낸 실제 컨텍스트';
    } else {
      const c = ctx(), inj = [];
      try { for (const [k, v] of Object.entries(c.extensionPrompts || {})) if (v && typeof v.value === 'string' && v.value.trim()) inj.push(`〈주입: ${k}〉\n${tidy(v.value)}`); } catch {}
      const chat = c.chat || [], rows = [];
      let used = inj.join('\n\n').length;
      for (let i = chat.length - 1; i >= 0 && used < budget; i--) {
        const m = chat[i];
        if (!m || m.is_system || typeof m.mes !== 'string') continue;
        const row = `〈${m.name || (m.is_user ? '사용자' : '상대')}〉\n${tidy(m.mes)}`;
        rows.unshift(row); used += row.length;
      }
      text = [...inj, ...rows].join('\n\n');
      basis = '요약·주입 내용 + 최근 대화 (아직 생성 기록이 없어 대화 기록에서 직접 모음)';
    }
    if (text.length > budget) { const head = Math.floor(budget * 0.25); text = text.slice(0, head) + '\n…(중략)…\n' + text.slice(text.length - (budget - head)); }
    return { text, basis };
  }
  function logView(data, T) {
    const geo = atlas.geo, names = [];
    const rows = arr(data.areas).filter(a => a && geo.areaById.has(a.area));
    rows.forEach(a => { arr(a.holders).forEach(h => h && h.name && names.push(h.name)); arr(a.stationed).forEach(s => s && s.name && names.push(s.name)); });
    const { factions, keyOf } = D.colorize(names);
    const ov = { factions, areas: {}, courts: [], here: geo.areaById.has(data.here) ? data.here : T.here || null };
    const fills = {}, hatch = {}, cities = {}, cards = {};
    const person = n => ({ name: n, f: factions[keyOf(n)] ? keyOf(n) : '' });
    rows.forEach(a => {
      const hs = arr(a.holders).filter(h => h && h.name);
      if (hs.length) ov.areas[a.area] = hs.map(h => ({ f: keyOf(h.name), name: h.name + (h.sure === false ? '?' : '') }));
      if (hs[0]) geo.regionsOf(a.area).forEach(r => { if (hs[0].sure === false || /명목|관직/.test(hs[0].how || '')) hatch[r] = keyOf(hs[0].name); else fills[r] = { f: keyOf(hs[0].name), lv: 'light' }; });
      hs.forEach(h => { const l = h.at && geo.locate(h.at); if (l && l.city) (cities[l.city] = cities[l.city] || []).push({ f: keyOf(h.name), kind: 'hold' }); });
      arr(a.stationed).forEach(s => { const l = s && s.where && geo.locate(s.where); if (l && l.city) (cities[l.city] = cities[l.city] || []).push({ f: keyOf(s.name), kind: 'station' }); });
      const coop = x => arr(x).filter(Boolean).map(n => (typeof n === 'string' ? { name: n, role: '' } : { name: n.name || '', role: n.role || '' })).filter(n => n.name);
      cards[a.area] = {
        id: a.area, basis: '', lost: [], sources: [], notes: [a.note, a.evidence ? '로그 근거: ' + a.evidence : ''].filter(Boolean),
        blocks: [{
          place: '', coop: [],
          officers: arr(a.officers).filter(o => o && o.name).map(o => ({ ...person(o.name), title: o.title || '', coop: coop(o.coop) })),
          deFacto: arr(a.deFacto).filter(o => o && o.name).map(o => ({ ...person(o.name), coop: coop(o.coop) })),
          stationed: arr(a.stationed).filter(o => o && o.name).map(o => ({ ...person(o.name), where: o.where || '', why: o.why || '' })),
          support: arr(a.support).filter(o => o && o.who).map(o => ({ who: o.who, whom: o.whom || '', note: o.what || '' })),
        }],
      };
    });
    const people = new Map();
    arr(data.people).forEach(p => { if (p && p.name) people.set(p.name, { name: p.name, when: '이 채팅의 로그 기준', subs: arr(p.subs).map(n => ({ name: String(n), role: '' })), backers: arr(p.backers).map(n => ({ name: String(n), role: '' })), coop: [], sources: [], note: p.evidence || '' }); });
    return { label: data.time || (T.year ? atlas.timeLabel(T) : '시점 미상'), factions, ov, detail: { factions, fills, hatch, cities, courtCities: [] }, card: a => cards[a] || null, person: n => people.get(n) || null, maybe: [], unclear: arr(data.unclear).map(String), log: true };
  }
  async function runLog(box) {
    if (S.logBusy) return;
    if (!(await gate(box))) return;
    S.logBusy = true; S.logErr = '';
    renderAtlas();
    try {
      const { text, basis } = logContext();
      const geo = atlas.geo;
      const areaList = map.overview.areas.map(a => `${a.id}(${a.hanja}${geo.citiesOf(a.id).slice(0, 4).map(c => ' ' + c.name).join('')})`).join(', ');
      const prompt = '[지금 RP에 들어가는 컨텍스트]\n' + text +
        '\n\n위 글에서 확인되는 "작중 지금 시점"의 형세를 정리한다. 실제 역사나 소설 삼국지연의의 지식으로 빈칸을 채우지 말고, 위 글에 근거가 있는 것만 쓴다. 확실하지 않으면 sure를 false로 두거나 unclear에 적는다.\n' +
        '지역(area)은 반드시 다음 이름 중에서 고른다: ' + areaList +
        '\nJSON만 출력:\n{"time":"작중 시점(예: 건안 2년 봄)","here":"주인공이 지금 있는 지역 이름","areas":[{"area":"지역 이름","holders":[{"name":"세력 우두머리 이름","how":"실제 장악|명목(관직)|불분명","at":"거점 성 이름(있으면)","sure":true}],' +
        '"officers":[{"name":"관직·임명 근거가 있는 사람","title":"관직","coop":["그 사람의 협력자"]}],"deFacto":[{"name":"실제로 장악한 사람","coop":["그 사람의 협력자"]}],' +
        '"stationed":[{"name":"주둔한 장수","where":"성 이름","why":"주둔 사정"}],"support":[{"who":"후원·지지하는 쪽","whom":"받는 쪽","what":"무엇을(군량 등)"}],"note":"한 줄 요약","evidence":"근거가 된 글귀를 짧게"}],' +
        '"people":[{"name":"인물","subs":["휘하 장수"],"backers":["지지 세력"],"evidence":"근거"}],"unclear":["글에서 확인되지 않거나 엇갈리는 점"]}\n' +
        '후원·협력·주둔·휘하는 서로 다른 관계이니 섞지 않는다. 근거가 없는 지역은 areas에 넣지 않는다.';
      const reply = await callModel('너는 롤플레이 기록을 읽고 작중 세력 형세를 정리하는 분석가다. 기록에 근거가 있는 것만 쓰고 요청한 JSON만 출력한다.', prompt, 8000);
      const d = readJson(reply);
      if (!d || !Array.isArray(d.areas)) throw new Error('응답 형식 오류');
      logCache.set(curChatId(), { data: d, mesId: S.mesId, basis, conn: connName(), n: (ctx().chat || []).length });
    } catch (err) { S.logErr = api.failReason(err) + ` · 사용한 연결: ${connName()}. 다른 모델로 대신 보내지 않았어요.`; }
    S.logBusy = false;
    renderAtlas();
  }

  function currentView() {
    if (S.mode === 'log') { const c = logCache.get(curChatId()); return c ? logView(c.data, S.T) : null; }
    const v = atlas.fold(S.mode, S.T);
    v.card = a => atlas.areaCard(v, a);
    v.person = n => atlas.personInfo(v, n);
    return v;
  }
  const dot = (view, f) => (f && view.factions[f] ? `<i style="background:${hueColor(view.factions[f].hue)}"></i>` : '');
  const pu = (view, n, f) => `${dot(view, f)}<u data-p="${H(n)}">${H(n)}</u>`;
  function cardHtml(view, a, areaMeta) {
    const card = view.card(a);
    const hereTag = view.ov.here === a ? '<span class="here">현재 위치</span>' : '';
    let h = `<div class="ttl"><span>${H(areaMeta.id.replace(/\(.*\)/, ''))}</span><em>${H(areaMeta.hanja)} · ${areaMeta.regions.length}군국</em>${hereTag}</div>`;
    const co = (list, wrap = true) => (list && list.length ? `<span class="ar">→</span><span class="co">${wrap ? '협력 ' : ''}${list.map(c => `<u data-p="${H(c.name)}">${H(c.name)}</u>${c.role ? ` <small>${H(short(c.role, 30))}</small>` : ''}`).join(', ')}</span>` : '');
    const yr = o => (o.when && !view.log ? ` <small>${o.when}년 기록</small>` : '');
    const row = (k, v, c = '') => `<div class="rel"><span class="k">${k}</span><span class="v">${v}</span>${c}</div>`;
    let any = false;
    if (card) card.blocks.forEach(b => {
      const inner = [];
      b.officers.forEach(o => inner.push(row('관리', `${pu(view, o.name, o.f)}${o.title ? ` <small>${H(short(o.title, 34))}</small>` : ''}${yr(o)}`, co(o.coop))));
      b.deFacto.forEach(o => inner.push(row('실세', `${pu(view, o.name, o.f)}${o.where ? ` <small>${H(o.where)}</small>` : ''}${yr(o)}`, co(o.coop))));
      b.stationed.forEach(o => inner.push(row('주둔', `${pu(view, o.name, o.f)}${o.where ? ` <small>${H(short(o.where, 24))}</small>` : ''}${o.why ? `<div class="why">${H(short(o.why, 90))}</div>` : ''}`)));
      b.coop.forEach(c => inner.push(row('협력', `<u data-p="${H(c.a)}">${H(c.a)}</u> <span class="ar">→</span> <u data-p="${H(c.b)}">${H(c.b)}</u>${c.role ? ` <small>${H(short(c.role, 40))}</small>` : ''}`)));
      b.support.forEach(s => inner.push(row('지지', `${H(short(s.who, 30))} <span class="ar">→</span> <u data-p="${H(s.whom)}">${H(s.whom)}</u>${s.note ? `<div class="why">${H(short(s.note, 90))}</div>` : ''}`)));
      if (!inner.length) return;
      any = true;
      h += (b.place && card.blocks.length > 1 ? `<div class="plc">${H(b.place)}</div>` : '') + inner.join('');
    });
    if (!any) h += `<div class="none">${view.log ? '이 채팅의 로그에서 이 지역의 형세를 확인하지 못했어요.' : '이 시점의 이 지역 기록이 자료집에 없어요. 지도에서는 회색으로 둡니다.'}</div>`;
    if (card) {
      card.lost.forEach(l => { h += `<div class="note">지난 기록: ${H(l.name)} (${l.when ? l.when + '년' : l.chapter ? '제' + l.chapter + '회' : ''} ${H(l.what || '')}) — 그 뒤 세력이 사라져 지금 주인으로 보지 않음.</div>`; });
      if (card.notes.length) h += `<div class="note">${card.notes.map(H).join(' · ')}</div>`;
      if (card.basis) h += `<div class="note">기준: ${H(card.basis)}</div>`;
      if (card.sources.length) h += `<div class="srcs">근거 ${srcHtml(card.sources)}</div>`;
    }
    return h;
  }
  function popHtml(view, name) {
    const p = view.person(name);
    const li = (x, k) => `<li><b>${H(x.name)}</b>${x.role ? ` <small>${H(short(x.role, 40))}</small>` : ''}${x.when && !view.log ? ` <small>(${x.when}년 ${H(short(x.ev || '', 16))})</small>` : ''}${x.note ? `<div>${H(short(x.note, 110))}</div>` : ''}</li>`;
    let h = `<div class="tm-poph"><b>${H(name)}</b><small>${view.log ? '작중 로그 기준' : view.track === 'romance' ? '연의 기준' : '정사 기준'} · ${H(view.label)}</small><button type="button" class="tm-popx" aria-label="닫기">✕</button></div>`;
    if (!p || (!p.subs.length && !p.backers.length && !p.coop.length)) return h + `<div class="none">${view.log ? '이 채팅의 로그에서 확인되는 휘하·지지 세력이 없어요.' : '이 시점의 휘하·지지 세력 기록이 자료집에 없어요.'}</div>`;
    if (p.dead) h += '<div class="note">이 시점에는 이미 세상을 떠난 인물로 기록돼 있어요.</div>';
    if (p.subs.length) h += `<div class="lab">휘하</div><ul>${p.subs.map(li).join('')}</ul>`;
    if (p.backers.length) h += `<div class="lab">지지한 세력</div><ul>${p.backers.map(li).join('')}</ul>`;
    if (p.coop.length) h += `<div class="lab">협력</div><ul>${p.coop.map(li).join('')}</ul>`;
    if (p.when) h += `<div class="note">기준 시점: ${H(p.when)}${p.old ? ' — 몇 해 전 기록이라 그 뒤의 변동은 사건 기록(연도 표시)을 함께 보세요.' : ''}</div>`;
    if (p.note) h += `<div class="note">로그 근거: ${H(p.note)}</div>`;
    if (p.sources && p.sources.length) h += `<div class="srcs">근거 ${srcHtml(p.sources)}</div>`;
    return h;
  }
  function renderAtlas() {
    if (!S.open) return;
    const W = Math.min(560, at.clientWidth || window.innerWidth);
    const T = S.T, areas = map.overview.areas;
    let view = null, err = '';
    try { view = currentView(); } catch (e) { console.error('[삼국지 형세도]', e); err = String(e && e.message || e); }
    const areaMeta = S.area ? areas.find(a => a.id === S.area) : null;
    let h = `<div class="bar">${areaMeta ? '<button type="button" class="back" data-a="back">‹ 전체 지도</button>' : ''}<span class="t">${areaMeta ? `${H(areaMeta.id.replace(/\(.*\)/, ''))}<small>${H(areaMeta.hanja)}</small>` : '형세도'}</span><button type="button" class="x" data-a="close" aria-label="닫기">✕</button></div>`;
    h += '<div class="seg3">' + [['log', '작중 로그'], ['history', '정사'], ['romance', '연의']].map(([k, n]) => `<button type="button" data-m="${k}"${S.mode === k ? ' class="on"' : ''}>${n}</button>`).join('') + '</div>';
    // 시점
    const chips = [];
    if (S.mode === 'log') chips.push(`<span class="chip">${H(view ? view.label : T.year ? atlas.timeLabel(T) : '작중 시점')}</span>`);
    else {
      chips.push(`<span class="chip">${H(T.year ? atlas.timeLabel(T) : '시점 미상')}</span>`);
      if (view && view.anchor) chips.push(`<span class="chip on" title="${H(view.anchor.name)}">${H(short(view.anchor.name, 18))} 뒤 <button type="button" data-a="unanchor" aria-label="되돌리기">✕</button></span>`);
      else if (T.year && !T.month && T.season) chips.push(`<span class="chip dim">${T.season} 이전까지 반영</span>`);
      else if (T.year && !T.season) chips.push('<span class="chip dim">전년도까지 반영</span>');
    }
    h += `<div class="when">${chips.join('')}${S.mode === 'log' ? '' : '<button type="button" class="link" data-a="edit">시점 바꾸기</button>'}</div>`;
    if (S.edit && S.mode !== 'log') {
      const opts = (list, cur) => list.map(([v, n]) => `<option value="${H(v)}"${String(cur ?? '') === String(v) ? ' selected' : ''}>${H(n)}</option>`).join('');
      const maybe = view ? view.maybe : [];
      h += `<div class="editor"><label>서기 <input type="number" min="184" max="280" data-e="year" value="${T.year || ''}" inputmode="numeric"></label>` +
        `<label>계절 <select data-e="season">${opts([['', '모름'], ['봄', '봄'], ['여름', '여름'], ['가을', '가을'], ['겨울', '겨울']], T.month ? '' : T.season)}</select></label>` +
        `<label>현재 위치 <select data-e="here">${opts([['', '모름'], ...areas.map(a => [a.id, a.id])], T.here)}</select></label>` +
        `<label class="wide">어느 사건 뒤인가 <select data-e="anchor">${opts([['', '정하지 않음 (확실한 사건까지만)'], ...maybe.map(e => [e.id, e.name + ' 뒤'])], T.anchor)}</select></label>` +
        '<button type="button" class="tm-btn" data-a="apply">적용</button><button type="button" class="tm-btn tm-ghost" data-a="reread">상태창 다시 읽기</button></div>';
    }
    if (S.mode !== 'log' && !T.year) {
      h += '<div class="empty"><b>시점을 읽지 못했어요.</b><br>최근 메시지의 상태창에서 연호(예: 建安二年)를 찾지 못했습니다. ‘시점 바꾸기’에서 서기 연도를 직접 넣어 주세요.</div>';
    } else if (S.mode === 'log' && !view) {
      const c = logContext();
      h += `<div class="empty"><b>작중 형세도</b><br>지금 RP에 들어가는 컨텍스트(요약 확장이 주입한 내용 포함)를 분석 모델이 읽고, 이 채팅에서 확인되는 형세만 그립니다.<br><small>읽을 분량: 약 ${c.text.length.toLocaleString()}자 · ${H(c.basis)} · ${H(connName())}</small>` +
        (S.logErr ? `<div class="tm-err">실패 · ${H(S.logErr)}</div>` : '') +
        `<div class="tm-gatebox"></div><div class="tm-acts"><button type="button" class="tm-btn tm-accent" data-a="runlog"${S.logBusy ? ' disabled' : ''}>${S.logBusy ? '로그를 읽는 중…' : '로그 읽고 그리기 (모델 1회 호출)'}</button></div></div>`;
    } else if (!view) {
      h += `<div class="empty">형세를 만들지 못했어요.<br><small>${H(err)}</small></div>`;
    } else if (!areaMeta) {
      h += `<div class="map">${M.renderOverview(map, view.ov, { k: W / map.overview.w, ts: 1, idp: 'tmov' })}</div><div class="hint">지역을 누르면 그 지역의 상세 지도가 열립니다</div>`;
      const used = new Set();
      Object.values(view.ov.areas).forEach(hs => hs.forEach(x => used.add(x.f)));
      let leg = Object.keys(view.factions).filter(f => used.has(f)).map(f => `<span><i style="background:${hueColor(view.factions[f].hue)}"></i>${H(view.factions[f].name)}</span>`).join('');
      if (areas.some(a => !view.ov.areas[a.id])) leg += `<span><i style="background:${INK.none}"></i>${view.log ? '로그에서 확인 안 됨' : '이 시점 기록 없음'}</span>`;
      if (view.ov.here) leg += '<span><i style="background:transparent;border:2px solid #f4ecd6"></i>현재 위치</span>';
      h += `<div class="facs">${leg}</div>`;
      if (S.mode !== 'log') {
        if (S.clue && !view.anchor && view.maybe.some(e => e.id === S.clue.ev.id)) h += `<div class="maybe clue">로그에 ‘${H(S.clue.word)}’${S.clue.after ? '' : ' 언급'}이 있어요. <button type="button" class="tm-btn" data-anchor="${H(S.clue.ev.id)}">‘${H(S.clue.ev.name)}’ 뒤로 보기</button></div>`;
        if (view.maybe.length) h += `<div class="maybe"><b>${T.season && !T.month ? `같은 ${T.season}의 사건` : '같은 시기의 사건'} — 일어났는지 알 수 없어 아직 반영하지 않았어요</b>` + view.maybe.map(e => `<div class="ev"><span>${H(e.name)} <small>${H(short(e.when || '', 26))}</small></span><button type="button" class="tm-btn tm-ghost" data-anchor="${H(e.id)}">이 뒤로 보기</button></div>`).join('') + '</div>';
        h += `<div class="basis">${view.lastPast ? `마지막으로 반영한 사건: ${H(view.lastPast.name)}${view.lastPast.year ? ` (${view.lastPast.year}년)` : view.lastPast.chapter ? ` (제${view.lastPast.chapter}회)` : ''}` : '반영한 사건 없음'}${view.next ? ` · 다음 사건: ${H(view.next.name)}` : ''}${S.mode === 'romance' && T.anchor && !view.anchor ? ' · 고른 사건에 대응하는 연의 장면이 자료집에 없어 계절 기준으로 보여 줍니다' : ''}</div>`;
      } else {
        const c = logCache.get(curChatId());
        if (view.unclear.length) h += `<div class="maybe"><b>로그에서 확인되지 않거나 엇갈리는 점</b>${view.unclear.map(u => `<div class="ev"><span>${H(u)}</span></div>`).join('')}</div>`;
        h += `<div class="basis">${c ? `${H(c.basis)} · ${H(c.conn)} · 메시지 ${c.n}개 시점에 읽음` : ''}${S.logErr ? `<div class="tm-err">실패 · ${H(S.logErr)}</div>` : ''}<div class="tm-gatebox"></div><div class="tm-acts"><button type="button" class="tm-btn tm-ghost" data-a="runlog"${S.logBusy ? ' disabled' : ''}>${S.logBusy ? '로그를 읽는 중…' : '다시 읽기 (모델 1회 호출)'}</button></div></div>`;
      }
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
        [sw(`<defs><pattern id="tmkh" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="${hueColor('blue')}" stroke-width="2.2"/></pattern></defs><rect x=".5" y=".5" width="21" height="13" rx="3" fill="${INK.land}" stroke="${INK.comm}"/><rect x=".5" y=".5" width="21" height="13" rx="3" fill="url(#tmkh)"/>`), view.log ? '불분명·명목' : '관직만 확인'],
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
    at.scrollTop = top;
  }
  function readScene() {
    const tf = timeFor(S.mesId);
    S.T = tf.T; S.status = tf.status; S.manual = false; S.clue = tf.clue;
  }
  function openAtlas(mesEl) {
    if (!atlas) { api.notify('warning', '형세도 자료(data 폴더)를 읽지 못했어요. 확장을 다시 설치해 주세요.'); return; }
    const chat = ctx().chat || [];
    const id = mesEl && mesEl.getAttribute ? Number(mesEl.getAttribute('mesid')) : chat.length - 1;
    S.mesId = Number.isInteger(id) && id >= 0 ? id : Math.max(0, chat.length - 1);
    S.area = null; S.pop = null; S.edit = false; S.logErr = '';
    readScene();
    S.open = true;
    at.classList.add('show');
    at.scrollTop = 0;
    renderAtlas();
  }
  const closeAtlas = () => { S.open = false; at.classList.remove('show'); atBox.innerHTML = ''; };
  at.addEventListener('click', e => {
    const t = e.target;
    if (S.pop && !t.closest('.tm-pop')) { S.pop = null; renderAtlas(); return; }
    if (t.closest('.tm-popx')) { S.pop = null; renderAtlas(); return; }
    const p = t.closest('u[data-p]');
    if (p) { S.pop = p.dataset.p; renderAtlas(); return; }
    const m = t.closest('[data-m]');
    if (m) { S.mode = m.dataset.m; S.edit = false; renderAtlas(); return; }
    const an = t.closest('[data-anchor]');
    if (an) { S.T = { ...S.T, anchor: an.dataset.anchor }; S.manual = true; renderAtlas(); return; }
    const a = t.closest('[data-a]');
    if (a && a.tagName !== 'path') {
      const act = a.dataset.a;
      if (act === 'close') closeAtlas();
      else if (act === 'back') { S.area = null; at.scrollTop = 0; renderAtlas(); }
      else if (act === 'edit') { S.edit = !S.edit; renderAtlas(); }
      else if (act === 'unanchor') { S.T = { ...S.T, anchor: null }; renderAtlas(); }
      else if (act === 'reread') { readScene(); S.edit = false; renderAtlas(); }
      else if (act === 'runlog') runLog(atBox.querySelector('.tm-gatebox') || atBox);
      else if (act === 'apply') {
        const g = k => { const el = atBox.querySelector(`[data-e="${k}"]`); return el ? el.value : ''; };
        const y = parseInt(g('year'), 10);
        S.T = { ...S.T, year: y >= 150 && y <= 300 ? y : S.T.year, season: g('season') || null, month: null, here: g('here') || null, anchor: g('anchor') || null, eraKo: y === S.T.year ? S.T.eraKo : '' };
        S.manual = true; S.edit = false; renderAtlas();
      }
      return;
    }
    const area = t.closest('path[data-a]');
    if (area) { S.area = area.getAttribute('data-a'); at.scrollTop = 0; renderAtlas(); return; }
    const reg = t.closest('[data-r]');
    if (reg && S.area) {
      const r = map.regions.find(x => x.id === reg.getAttribute('data-r'));
      const to = r ? map.overview.areas[r.macro].id : null;
      if (to && to !== S.area) { S.area = to; at.scrollTop = 0; renderAtlas(); }
    }
  });
  window.addEventListener('resize', () => { if (S.open) renderAtlas(); });

  /* ───────── 버튼·공통 동작 ───────── */
  function addMesButton(textEl) {
    const box = textEl.closest('.mes') && textEl.closest('.mes').querySelector('.extraMesButtons');
    if (!box || box.querySelector('.tm-mes-btn') || !atlas) return;
    const b = document.createElement('div');
    b.className = 'mes_button tm-mes-btn interactable';
    b.textContent = '圖';
    b.title = '형세도 (이 메시지 시점)';
    b.setAttribute('role', 'button');
    b.setAttribute('aria-label', '형세도');
    b.tabIndex = 0;
    const first = box.querySelector('.wx-mes-btn');
    if (first) first.after(b); else box.prepend(b);
  }
  function addMenuEntry() {
    const menu = document.getElementById('extensionsMenu');
    if (!menu || document.getElementById('tm_atlas_menu') || !atlas) return;
    const d = document.createElement('div');
    d.id = 'tm_atlas_menu';
    d.className = 'list-group-item flex-container flexGap5 interactable';
    d.tabIndex = 0;
    d.innerHTML = '<div class="fa-solid fa-map extensionsMenuExtensionButton"></div><span>삼국지 형세도</span>';
    d.addEventListener('click', () => openAtlas(null));
    menu.append(d);
  }
  addMenuEntry();
  setTimeout(addMenuEntry, 3000);
  document.addEventListener('click', e => {
    const t = e.target;
    if (!t || !t.closest) return;
    const sup = t.closest('#chat .tm-un');
    if (sup) { e.preventDefault(); openUtterance(sup); return; }
    const mb = t.closest('#chat .tm-mes-btn');
    if (mb) { openAtlas(mb.closest('.mes')); return; }
    if (panel.classList.contains('show') && !panel.contains(t) && !e.composedPath().includes(panel) && !t.closest('#wx-sheet,.wx-selbtn,#tm-atlas')) closePanel();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (S.pop) { S.pop = null; renderAtlas(); } else if (S.open) closeAtlas(); else closePanel(); }
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('#chat .tm-un')) { e.preventDefault(); openUtterance(e.target); }
  });
  try { const { eventSource, eventTypes } = ctx(); if (eventTypes.CHAT_CHANGED) eventSource.on(eventTypes.CHAT_CHANGED, () => { closePanel(); if (S.open) closeAtlas(); lastPrompt = null; }); } catch {}

  return { atlas, decorate, strip, evidence, openAtlas, openCommentary, addMesButton, closePanel, timeFor, connName, _S: S };
}
