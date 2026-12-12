// 무협 사전 — 채팅 속 무협 용어를 색칠하고, 팝업 또는 각주로 해설
// 원작: teachmurim v1.8.1 by Myo (https://github.com/lolopresent/teachmurim) — 변경 내역은 CHANGELOG.md
// 이 판(삼국지 독해·형세도)은 원작의 기능을 그대로 두고 삼국지 자료집 사전·대사 각주·추가 해설·형세도를 더한 것이다.
// 기본 용어 추가: dictionary.json 에 "용어": ["분류","한자","뜻","각주(선택)"] 한 줄 추가 (줄 끝 쉼표 주의)
(async () => { try {
  const VERSION = '1.8.1-sam.13-rc.3';
  const ctx = () => SillyTavern.getContext();
  const CATS = ['무공','경지','문파','호칭','병기','강호','무림인','삼국지','선협'];
  const CAT_COLOR = { 무공: '#e5675c', 경지: '#e6a23c', 문파: '#5aa9e6', 호칭: '#b48ae6', 병기: '#9aa5b1', 강호: '#4cc38a', 무림인: '#e68ab8', 삼국지: '#d4a017', 선협: '#a875d4' };
  const catColor = c => CAT_COLOR[c] || '#9aa5b1';
  const notify = (type, text) => { try { toastr[type](text); } catch {} };
  // 정규식 뒤보기(?<!)를 쓸 수 있는 브라우저인가(iOS 16.3 이하 Safari는 못 써서, 쓰면 사전을 만들다 멈춘다)
  const LOOKBEHIND = (() => { try { return !!new RegExp('(?<!a)b'); } catch { return false; } })();
  // Object.hasOwn은 iOS 15.3 이하 Safari에 없어 확장이 시작하지 못한다. 예전부터 있는 방식으로 쓴다
  const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // ── 기본 사전: dictionary.json (파일이 깨져도 플러그인은 내 용어·학습 용어로 계속 동작) ──
  const D = Object.create(null);
  try {
    const res = await fetch(new URL('./dictionary.json?v=' + VERSION, import.meta.url));
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    let bad = 0;
    for (const [k, row] of Object.entries(json || {})) {
      if (k.length >= 2 && Array.isArray(row) && CATS.includes(row[0]) && typeof row[2] === 'string' && row[2].trim()) {
        D[k] = [row[0], String(row[1] ?? ''), row[2], String(row[3] ?? '')];
      } else bad++;
    }
    if (bad) console.warn(`[무협 용어 사전] dictionary.json 에서 형식이 잘못된 항목 ${bad}개를 건너뜀`);
  } catch (err) {
    console.error('[무협 용어 사전] dictionary.json 읽기 실패', err);
    notify('warning', '무협 용어 사전: 기본 사전 파일을 읽지 못해 내 용어·학습 용어만 사용합니다.');
  }

  // ── 삼국지 자료집: 사전 덧붙임(dictionary.overlay.json) + 독해·형세도 모듈 (읽지 못해도 원래 기능은 그대로 동작) ──
  let SAM = null, SAMUI = null;
  try {
    const res = await fetch(new URL('./data/dictionary.overlay.json?v=' + VERSION, import.meta.url));
    if (!res.ok) throw new Error('HTTP ' + res.status);
    for (const [k, row] of Object.entries(await res.json() || {})) {
      if (k.length >= 2 && Array.isArray(row) && CATS.includes(row[0]) && typeof row[2] === 'string' && row[2].trim()) D[k] = [row[0], String(row[1] ?? ''), row[2], String(row[3] ?? '')];
    }
  } catch (err) { console.warn('[무협 용어 사전] 삼국지 사전 덧붙임을 읽지 못함', err); }
  try {
    const mod = name => import(new URL(`./src/${name}.js?v=${VERSION}`, import.meta.url).href);
    const [data, draw, ui, occupation] = await Promise.all([mod('samguk-data'), mod('mapdraw'), mod('samguk-ui'), mod('occupation').catch(e => { console.warn('[작중 로그] 지도 모듈을 읽지 못했어요.', e); return null; })]);
    const pack = await data.loadPack(VERSION);
    SAM = { data, draw, ui, occupation, pack, lex: data.buildLexicon(pack) };
  } catch (err) {
    console.error('[무협 용어 사전] 삼국지 독해·형세도 모듈을 읽지 못함', err);
    notify('warning', '삼국지 독해·형세도 기능을 불러오지 못했습니다. 용어 사전은 그대로 쓸 수 있어요.');
  }

  // ── 저장소: 실리태번 설정(settings.json)에 저장 → 기기 간 공유·백업 ──
  // 이전 버전(localStorage)의 데이터는 기기마다 한 번씩 합쳐 옮긴다. localStorage 원본은 백업으로 남겨 둔다.
  const STORE_KEY = 'teachmurim';
  const extSettings = ctx().extensionSettings;
  const store = extSettings[STORE_KEY] && typeof extSettings[STORE_KEY] === 'object' ? extSettings[STORE_KEY] : {};
  extSettings[STORE_KEY] = store;
  const persist = () => { try { ctx().saveSettingsDebounced(); } catch (err) { console.error('[무협 용어 사전] 설정 저장 실패', err); } };
  const readLocal = key => { try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; } };
  {
    const lsCfg = readLocal('wx_cfg');
    // 이전 버전이 평문으로 남긴 API 키 제거
    if (lsCfg && hasOwn(lsCfg, 'API')) { delete lsCfg.API; try { localStorage.setItem('wx_cfg', JSON.stringify(lsCfg)); } catch {} }
    let migrated = false;
    try { migrated = localStorage.getItem('wx_migrated') === '1'; } catch {}
    if (!migrated) {
      const lsExtra = readLocal('wx_extra'), lsMine = readLocal('wx_mine');
      if (lsCfg) store.cfg = { ...lsCfg, ...(store.cfg || {}) };
      if (lsExtra) store.extra = { ...lsExtra, ...(store.extra || {}) };
      if (lsMine) store.mine = { ...lsMine, ...(store.mine || {}) };
      try { localStorage.setItem('wx_migrated', '1'); } catch {}
      if (lsCfg || lsExtra || lsMine) persist();
    }
  }
  const savedCfg = store.cfg && typeof store.cfg === 'object' ? store.cfg : {};
  // 자동 분석은 답변마다 모델을 한 번 더 호출하므로 새로 설치하면 꺼 둔다 (기존 사용자는 저장된 값 유지)
  const CFG = Object.assign({ ON: true, AUTO_SCAN: false, MODE: 'popup', WUXIA: true, SAM: true, XIAN: true, COMMON: false, THEME: 'auto', STYLE: 'line', ONCE: false, ONCE_WIN: 0, TIMELINE: true, SELECT: true, SELECT_ALL: false, PROFILE: '',
    // 삼국지 독해·형세도: 대사 각주, 추가 해설이 더 읽을 앞·뒤 메시지 수, 작중 형세도가 한 번에 읽는 턴 수(자동 갱신의 주기이기도 하다), 프로필 없이 본 모델 사용 허용
    UTTER: true, CTX_PREV: 0, CTX_NEXT: 0, LOG_TURNS: 20, MAIN_OK: false, MAX_TOKENS: 0, THINK: 'light',
    // 정밀 프로필 칸(HI_SET: 직접 고른 적이 있는가)
    PROFILE_HI: '', HI_SET: false }, savedCfg);
  if (CFG.THINK !== 'profile') CFG.THINK = 'light';
  if (!['auto', 'light', 'dark'].includes(CFG.THEME)) CFG.THEME = 'auto';
  if (CFG.MODE !== 'popup' && CFG.MODE !== 'note') CFG.MODE = 'popup';
  if (CFG.STYLE !== 'line' && CFG.STYLE !== 'color') CFG.STYLE = 'line';
  delete CFG.API;
  delete CFG.KEEP_ALL; // v1.6.2에서 줄바꿈 기능 제거
  const saveCfg = () => { store.cfg = { ...CFG }; persist(); };
  if (hasOwn(savedCfg, 'API') || hasOwn(savedCfg, 'KEEP_ALL')) saveCfg();
  const H = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const JOSA = /^(?:들|님|군|씨)?(?:이었습니다|이었지만|이었으나|이었는데|이었다|이었고|이었던|이었을|였습니다|였지만|였으나|였는데|이지만|이므로|이니까|이라도|였다|였고|였던|였을|인데|이니|에게서|으로서|으로써|으로부터|에서부터|께서는|께서도|에게는|에게도|에게만|한테는|한테도|한테서|으로는|으로도|으로만|으로의|에서는|에서도|에서만|이라는|이라고|이라면|이라며|이라서|이나마|조차도|까지도|부터도|께서|에게|한테|에서|으로|로서|로써|부터|까지|마저|조차|밖에|처럼|같이|보다|대로|만큼|마다|이랑|이나|라도|이라도|이란|이며|이고|이다|이라|이야|이여|이든|이든지|인지|인가|만의|만은|만도|만이|만을|로의|로는|로도|로만|과의|와는|과는|와도|과도|에는|에도|에만|은|는|이|가|을|를|의|에|로|와|과|도|만|랑|께|뿐|쯤|씩|나|며|고|다|라|란|야|아|여|든|인|일|임)?(?=$|[^가-힣])/;
  const dictionaryText = value => {
    if (typeof value !== 'string') return '';
    const endings = {
      입니다: '임', 아닙니다: '아님', 합니다: '함', 됩니다: '됨',
      줍니다: '줌', 납니다: '남', 봅니다: '봄', 씁니다: '씀',
      냅니다: '냄', 습니다: '음', 했어요: '했음',
      해요: '함', 돼요: '됨', 이에요: '임', 예요: '임',
      있어요: '있음', 없어요: '없음', 이다: '임', 아니다: '아님', 한다: '함', 된다: '됨', 쓴다: '씀', 준다: '줌', 있다: '있음', 없다: '없음', 모읍니다: '모음', 지킵니다: '지킴', 나아간다: '나아감', 높인다: '높임', 가리킨다: '가리킴', 뜻한다: '뜻함', 이른다: '이름'
    };
    return value.trim().replace(
      /(입니다|아닙니다|합니다|됩니다|줍니다|납니다|봅니다|씁니다|냅니다|습니다|했어요|해요|돼요|이에요|예요|있어요|없어요|아니다|이다|한다|된다|쓴다|준다|있다|없다|모읍니다|지킵니다|나아간다|높인다|가리킨다|이른다)(?=[.!?…。！？]|\s*($|\n))/g,
      ending => endings[ending]
    );
  };
  // 저장된 용어 정리: 배열이 아니거나 뜻이 빈 항목(구버전·손상 데이터)은 버려서 전체가 멈추지 않게 한다
  const loadTerms = (storeKey, normalize) => {
    let raw = store[storeKey];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {};
    const out = {};
    let changed = false;
    for (const [k, row] of Object.entries(raw)) {
      const key = String(k).trim();
      if (key.length < 2 || !Array.isArray(row)) { changed = true; continue; }
      const text = v => typeof v === 'string' ? v.trim() : '';
      const m = normalize ? dictionaryText(row[2]) : text(row[2]);
      if (!m) { changed = true; continue; }
      const next = [CATS.includes(row[0]) ? row[0] : '강호', text(row[1]), m, normalize ? dictionaryText(row[3]) : text(row[3])];
      if (key !== k || row.length !== 4 || next.some((v, i) => v !== row[i])) changed = true;
      out[key] = next;
    }
    store[storeKey] = out;
    if (changed) persist();
    return out;
  };
  // ── 삼국지 연표 (정사 기준 참고용). [연도, 사건, 관련 용어, 팝업에 연도를 붙일 용어] ──
  const TL_ERAS = [[184, '황건과 동탁'], [194, '군웅할거'], [207, '적벽으로'], [214, '삼국 정립'], [234, '삼국의 끝']];
  // 사건 문장 속 사전 용어는 자동으로 색칠되고 누르면 풀이가 펼쳐진다. 세 번째 칸: 팝업에 이 연도를 붙일 용어, 네 번째: 달(정사 기록, 음력)
  const TL = [
    [184, '장각이 일으킨 황건적의 난', ['황건적'], 2],
    [189, '동탁이 헌제를 세움', null, 9],
    [190, '반동탁 연합군, 맹주는 원소', null, 1],
    [192, '왕윤·여포가 동탁을 죽임', null, 4],
    [194, '유비가 도겸의 서주를 이음'],
    [196, '조조가 헌제를 허도로 모심', ['허도']],
    [198, '하비 전투, 여포 처형', ['하비'], 12],
    [200, '관도 대전, 조조가 원소를 꺾음', ['관도'], 10],
    [200, '손책이 죽고 손권이 뒤를 이음', null, 4],
    [207, '유비의 삼고초려, 제갈량을 얻음', ['삼고초려']],
    [208, '장판 전투, 조운·장비의 활약', ['장판'], 9],
    [208, '적벽대전, 주유·황개의 화공', ['적벽'], 12],
    [211, '동관 전투, 조조가 마초를 깨뜨림', ['동관'], 9],
    [214, '유비가 유장에게서 익주를 얻음'],
    [219, '정군산 전투, 황충이 하후연을 벰', ['정군산'], 1],
    [219, '여몽에게 형주를 잃고 관우 전사', null, 12],
    [220, '조조 사망', null, 1],
    [220, '조비가 위를 세움', null, 10],
    [221, '유비, 촉한 황제 즉위', null, 4],
    [222, '이릉 대전, 육손이 유비를 꺾음', ['이릉'], 6],
    [223, '유비가 백제성에서 죽음', ['백제성'], 4],
    [225, '남만 정벌, 맹획 칠종칠금', ['남만', '칠종칠금']],
    [228, '첫 북벌, 마속이 가정을 잃음'],
    [229, '손권, 오 황제 즉위', null, 4],
    [234, '오장원에서 제갈량 사망', ['오장원'], 8],
    [249, '사마의의 고평릉 사변', null, 1],
    [263, '등애·종회가 촉한을 멸함', null, 11],
    [265, '사마염이 진을 세움', null, 12],
    [280, '손호의 오 멸망, 진의 통일', null, 3]
  ];
  const TL_YEAR = new Map();
  TL.forEach(([y, t, marks, m], i) => (marks || []).forEach(k => { if (!TL_YEAR.has(k)) TL_YEAR.set(k, [y, t, i, m]); }));
  const timelineOn = () => CFG.TIMELINE !== false && CFG.SAM !== false;
  let ALL, re, spacedKeys, commonRe = null;
  // 사용자가 '그만 표시'한 용어: 본문에서 색칠하지 않음 (사전 찾아보기·검색에서는 그대로 보임)
  const HIDDEN = new Set(Array.isArray(store.hidden) ? store.hidden.filter(k => typeof k === 'string' && k) : []);
  const saveHidden = () => { store.hidden = [...HIDDEN]; persist(); };
  let extra = loadTerms('extra', true);
  let mine = loadTerms('mine', false);
  const categoryEnabled = category => category === '삼국지' ? CFG.SAM : category === '선협' ? CFG.XIAN : CFG.WUXIA;
  // 일상어와 표기가 같은 기본 사전 용어(소주·장비·완성·강남 등). 기본은 색칠하지 않고 찾아보기·검색에서만 보여 준다.
  // 설정에서 켜면 밑줄만 긋고, 탭하면 '문맥에 따라 다를 수 있음' 안내와 함께 뜻을 보여 준다(각주는 달지 않음).
  const COMMON = new Set(('서서 장수 정보 장소 조상 가정 현장 ' +
    '사형 사제 도장 방장 장로 무당 화산 공자 진공 원소 주유 유비 전장 살수 마두 호법 교주 검진 거사 소주 협의 ' +
    '출사 파문 산문 장부 상단 동전 대도 표창 고수 천마 장비 마초 황충 법정 유선 주창 마대 장제 유기 저수 원상 ' +
    '조예 조모 전위 노숙 능통 대교 연주 청주 양주 강동 강남 강북 강하 강릉 남양 양양 완성 상용 단양 시상 화공 ' +
    '수공 대영 성문 조서 상표 선양 주목 자사 사도 사공 시중 수선 선인 연체 결단 금단 진원 신통 부문 신식 연단 ' +
    '이화 도심 영계 천도 서진 독기 원한 동문 원신 도련님 은자 외기 수검 양봉 장막 이전 서성 동아 모사 정사 이유 반장 주연 안정 천수 남안 무위 유수 선제 도원 진무 오의 하북 도위 연기 상인 합체 대승 성인 육신 마수 귀족 경지 기운 천재 폐물 깨달음 오도 해독 복수 하산 일류 절정 전수 제자 문하 연공 강기 검사 일장 일초 칠보 고독 공동 공덕 성지 내문 외문 진전 친전 회수 법인 업력 천기 오행 선녀 인족 청성 출도').split(' '));
  const lookupOnly = new Set('내력 원기 사기 한기 열기 편법 제독 입문 의관 비전 계단 시진 일각 수전 검수 장수 조상 조식 정보 장소 번성 장판 회계 관중 가정 성도 백마 현장 주부 장사 군사 군기 정통 수사 산수 병목 돌파 수인 부록 신념 봉인 혼백 분신 화신 진화 영수 동부 인계 상계 하계 인과 개방 무고 장도 중검 은거 공법'.split(' '));
  const rebuild = () => {
    const src = { ...extra, ...D, ...mine };
    ALL = Object.create(null);
    Object.keys(src).forEach(k => {
      if (categoryEnabled(src[k][0])) ALL[k] = src[k];
    });
    // 기본 사전에서 온 일상어만 따로 다룬다 (내 용어·학습 용어로 같은 말을 넣었다면 평소처럼 색칠)
    const isCommon = k => src[k] === D[k] && COMMON.has(k);
    const keys = Object.keys(ALL).filter(k => (src[k] !== D[k] || !lookupOnly.has(k)) && !isCommon(k) && !HIDDEN.has(k)).sort((a, b) => b.length - a.length);
    const commonKeys = CFG.COMMON ? Object.keys(ALL).filter(k => isCommon(k) && !HIDDEN.has(k)).sort((a, b) => b.length - a.length) : [];
    commonRe = commonKeys.length ? new RegExp(commonKeys.map(esc).join('|'), 'g') : null;
    const contextual = {
      '역경': '(?=의\\s*공손찬|에서\\s*원소|\\s*전투)',
      '사수': '(?=\\s*(?:진흙탕|강변|유역|물길|강))'
    };
    spacedKeys = new Map(keys.filter(k => k.includes(' ')).map(k => [k.replace(/\s+/g, ''), k]));
    // 삼국지 자료집의 별칭·동음이의 표기: 표기 하나에 후보가 여럿이거나, 일상어와 겹쳐도 원문 한자로 뜻을 고를 수 있는 말
    samSurf = new Map();
    if (SAM && CFG.SAM) {
      for (const [form, cands] of SAM.lex.koForms) {
        const live = cands.filter(k => ALL[k] && !HIDDEN.has(k));
        if (!live.length || HIDDEN.has(form)) continue;
        // 꺼 둔 사전·숨긴 용어에만 있는 같은 표기(삼국지만 켰을 때의 官道): 원문 한자가 그쪽이면 켜 둔 후보로 칠하지 않는다
        const rivals = cands.filter(k => !live.includes(k));
        const commonish = COMMON.has(form) || lookupOnly.has(form);
        if (live.length === 1 && live[0] === form && !commonish && !rivals.length) continue;
        if (src[form] && src[form] !== D[form]) continue; // 내 용어·학습 용어로 직접 넣은 말은 그 뜻을 따른다
        samSurf.set(form, { cands: live, common: commonish, rivals });
      }
    }
    const keySet = new Set(keys);
    const surfKeys = [...samSurf.keys()].filter(k => !keySet.has(k));
    const alternatives = [...keys, ...surfKeys].sort((a, b) => b.length - a.length).map(k => {
      if (k === '신의') return (LOOKBEHIND ? '(?<![가-힣A-Za-z0-9])' : '') + '신의(?=\\s+화타|라(?:고\\s*)?\\s*불|로\\s*불)';
      return k.split(' ').map(esc).join('\\s*') + (src[k] === D[k] && keySet.has(k) ? contextual[k] || '' : '');
    });
    re = alternatives.length ? new RegExp(alternatives.join('|'), 'g') : /(?!)/g;
  };
  let samSurf = new Map();
  rebuild();
  let onExtraChange = () => {};
  let onMineChange = () => {};
  const persistMine = () => { store.mine = mine; persist(); };
  const saveExtra = () => { store.extra = extra; persist(); };
  const addExtra = (k, o) => {
    if (!k || k.length < 2 || hasOwn(D, k) || hasOwn(extra, k) || hasOwn(mine, k)) return false;
    const meaning = dictionaryText(o.m);
    if (!meaning) return false;
    extra[k] = [CATS.includes(o.c) ? o.c : '강호', '', meaning, dictionaryText(o.n)];
    saveExtra();
    onExtraChange();
    return true;
  };

  const candidates = new WeakMap();
  const messageFor = root => {
    const id = root.closest('.mes[mesid]')?.getAttribute('mesid');
    return id == null ? null : ctx().chat[id];
  };

  function walk(root, pattern = re, pending = null, uncertain = false) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p || p.closest('.wx,.wx-candidate,.wx-ambiguous,.wx-n,.wx-fn,.wx-lookup,script,style,code,pre,textarea')) return NodeFilter.FILTER_REJECT;
        pattern.lastIndex = 0;
        return pattern.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    const nodes = [];
    while (w.nextNode()) nodes.push(w.currentNode);
    nodes.forEach(n => {
      const t = n.nodeValue, f = document.createDocumentFragment();
      let last = 0, m;
      pattern.lastIndex = 0;
      while ((m = pattern.exec(t))) {
        const start = m.index, end = start + m[0].length;
        const prev = start > 0 ? t[start - 1] : '';
        const tail = t.slice(end);
        if ((prev && /[가-힣]/.test(prev)) || (tail && /[가-힣]/.test(tail[0]) && !JOSA.test(tail))) continue;
        let key = hasOwn(ALL, m[0]) ? m[0] : spacedKeys.get(m[0].replace(/\s+/g, ''));
        // 삼국지 자료집: 같은 한글 표기라도 중국어 원문(또는 병기된 한자)을 보고 뜻을 고른다
        let alt = null;
        const surf = !pending && !uncertain && pattern === re ? samSurf.get(m[0]) : null;
        if (surf) {
          const picked = SAM.data.resolveForm(SAM.lex, m[0], surf.cands, SAMUI ? SAMUI.evidence(root, n, start) : null, tail, { common: surf.common, rivals: surf.rivals });
          if (!picked || picked.rival) continue; // 원문 한자가 꺼 둔 사전의 말이면 칠하지 않는다
          key = picked.key;
          if (picked.others.length || picked.why === 'order' || picked.rivals) alt = { others: picked.others, why: picked.why || '', rv: picked.rivals || [] };
        }
        if (!pending && !ALL[key]) continue; // 사전에서 못 찾는 매치는 건너뜀 (예외로 전체가 멈추지 않게)
        if (start > last) f.append(t.slice(last, start));
        const s = document.createElement('span');
        s.className = uncertain ? 'wx-ambiguous' : pending ? 'wx-candidate' : 'wx';
        s.dataset.k = key;
        if (alt) { if (alt.others.length) s.classList.add('wx-multi'); s.dataset.alt = alt.others.join('|'); s.dataset.why = alt.why; if (alt.rv.length) s.dataset.rv = alt.rv.join('|'); }
        if (pending) {
          s.dataset.k = m[0];
          s.tabIndex = 0;
          s.setAttribute('role', 'button');
          s.setAttribute('aria-label', m[0] + ' 문맥 풀이');
        } else if (!uncertain) s.dataset.c = ALL[key][0];
        s.textContent = m[0];
        f.append(s);
        last = end;
      }
      if (!last) return;
      f.append(t.slice(last));
      n.replaceWith(f);
    });
  }

  // seen: 이 메시지 앞에서 이미 나온 용어 (채팅 전체에서 한 번만 옵션일 때 이전 메시지들 것). 이 메시지 용어를 더해서 돌려준다
  // seen: 용어 → 마지막으로 나온 메시지 순번. idx: 이 메시지 순번, win: 몇 개 메시지 안의 반복만 흐리게 볼지(0 = 끝까지)
  const noteMark = i => (SAMUI && CFG.UTTER !== false ? `(${i + 1})` : `[${i + 1}]`);
  const notes = (el, seen = new Map(), idx = 0, win = 0) => {
    const spans = el.querySelectorAll('.wx[data-k]');
    // 이미 나온 용어는 옅게 (팝업 모드에서는 눌러도 뜸). 범위를 벗어나 오랜만에 나오면 다시 진하게
    spans.forEach(s => {
      const k = s.dataset.k, last = seen.get(k);
      s.classList.toggle('wx-rep', last != null && (!win || idx - last <= win));
      seen.set(k, idx);
    });
    const sig = CFG.MODE + '|' + [...spans].map(s => s.dataset.k + (s.classList.contains('wx-rep') ? '*' : '')).join(',');
    if (el.dataset.wxSig === sig && (CFG.MODE !== 'note' || !spans.length || el.querySelector('.wx-fn'))) return;
    el.dataset.wxSig = sig;
    el.querySelectorAll('.wx-n,.wx-fn').forEach(x => x.remove());
    if (CFG.MODE !== 'note' || !spans.length) return;
    const order = [];
    spans.forEach(s => {
      const k = s.dataset.k;
      // 처음 나온 곳에만 번호를 단다
      if (s.classList.contains('wx-rep') || order.includes(k)) return;
      order.push(k);
      const i = order.length - 1;
      const n = document.createElement('sup');
      // 대사 각주([1][2])를 함께 쓰면 용어 각주는 (1)(2)로 달아 서로 헷갈리지 않게 한다
      n.className = 'wx-n'; n.dataset.k = k; n.dataset.c = s.dataset.c; n.textContent = noteMark(i);
      s.after(n);
    });
    if (!order.length) return;
    const fn = document.createElement('div');
    fn.className = 'wx-fn';
    order.forEach((k, i) => {
      const [, h, m, note] = ALL[k];
      const r = document.createElement('div');
      r.className = 'wx-fnrow';
      const num = document.createElement('span');
      num.className = 'wx-fnum';
      num.style.color = catColor(ALL[k][0]);
      num.textContent = noteMark(i);
      const term = document.createElement('b');
      term.textContent = k;
      r.append(num, ' ', term);
      if (h) { const hj = document.createElement('span'); hj.className = 'wx-fnhj'; hj.textContent = `(${h})`; r.append(hj); }
      r.append(`: ${m}`);
      if (note) { const nt = document.createElement('span'); nt.className = 'wx-fnnote'; nt.textContent = ' 📝 ' + note; r.append(nt); }
      fn.append(r);
    });
    el.insertBefore(fn, el.querySelector(':scope > .wx-lookup'));
  };
  const paintMessage = el => {
    const record = candidates.get(messageFor(el));
    const pending = record?.text === messageFor(el)?.mes ? record?.terms : null;
    for (const span of el.querySelectorAll('.wx-candidate')) {
      const key = span.dataset.k;
      if (!pending?.has(key) || ALL[key] || !categoryEnabled(pending.get(key).c)) {
        span.replaceWith(document.createTextNode(span.textContent));
      }
    }
    walk(el);
    const keys = pending ? [...pending.keys()].filter(k => !ALL[k] && categoryEnabled(pending.get(k).c)) : [];
    if (keys.length) walk(el, new RegExp(keys.sort((a, b) => b.length - a.length).map(esc).join('|'), 'g'), pending);
    if (commonRe) walk(el, commonRe, null, true);
    el.querySelectorAll(':scope > .wx-lookup').forEach(x => x.remove()); // 이전 버전의 본문 속 검색창 제거
    hookFrames(el);
    if (SAMUI) { try { SAMUI.decorate(el); } catch (err) { console.error('[무협 용어 사전] 대사 각주 실패', err); } }
    if (!CFG.ONCE) notes(el);
  };

  // 한 번에 긴 채팅 전체를 대조하면 입력과 스크롤도 멈춘다. 글 사이에 브라우저로 제어를 돌려준다.
  const pendingPaint = new Set();
  let paintTimer = null, notePass = null;
  const stillHere = el => el.isConnected && el.closest('#chat');
  function schedulePaint() {
    if (paintTimer === null) paintTimer = setTimeout(paintSlice, 0);
  }
  function enqueue(el) {
    pendingPaint.add(el);
    notePass = null;
    schedulePaint();
  }
  function paintSlice() {
    paintTimer = null;
    if (!CFG.ON) { pendingPaint.clear(); notePass = null; return; }
    const until = performance.now() + 8;
    try {
      for (const el of pendingPaint) {
        pendingPaint.delete(el);
        if (!stillHere(el)) continue;
        paintMessage(el);
        if (performance.now() >= until) break;
      }
      // '채팅 전체에서 한 번만'은 화면 밖의 앞글까지 원래 순서대로 세어야 한다.
      if (CFG.ONCE && !pendingPaint.size) {
        if (!notePass) notePass = { all: document.querySelectorAll('#chat .mes_text'), i: 0, seen: new Map() };
        const pass = notePass, win = Number(CFG.ONCE_WIN) || 0;
        while (pass.i < pass.all.length && performance.now() < until) {
          const i = pass.i++, el = pass.all[i];
          if (stillHere(el)) notes(el, pass.seen, i, win);
        }
        if (pass.i >= pass.all.length) notePass = null;
      }
    } finally {
      // 이 동기 작업이 직접 붙인 색칠·각주를 새 번역으로 보고 같은 글을 다시 읽지 않는다.
      observer.takeRecords();
      if (pendingPaint.size || notePass) schedulePaint();
    }
  }
  const nearby = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      nearby.unobserve(entry.target);
      if (CFG.ON && stillHere(entry.target)) enqueue(entry.target);
    }
  }, { rootMargin: '240px 0px', scrollMargin: '240px 0px' }) : null;
  const run = (messages = document.querySelectorAll('#chat .mes_text')) => {
    if (!CFG.ON) return;
    const lazy = nearby && !CFG.ONCE && document.querySelectorAll('#chat .mes_text').length > 6;
    messages.forEach(el => {
      if (!stillHere(el)) return;
      ensureMesButton(el);
      if (SAMUI) { try { SAMUI.addMesButton(el); } catch (err) { console.error('[무협 용어 사전] 형세도 단추 실패', err); } }
      if (lazy) nearby.observe(el);
      else enqueue(el);
    });
  };
  // 본문 표시를 모두 걷어 내고 다시 칠한다 (설정 변경 시)
  const recolor = () => {
    nearby?.disconnect();
    pendingPaint.clear();
    notePass = null;
    hideSheet();
    document.querySelectorAll('#chat .wx-n,#chat .wx-fn,#chat .tm-un').forEach(e => e.remove());
    document.querySelectorAll('#chat .wx[data-k],#chat .wx-ambiguous').forEach(e => e.replaceWith(document.createTextNode(e.textContent)));
    document.querySelectorAll('#chat .mes_text').forEach(m => { m.normalize(); delete m.dataset.wxSig; delete m.dataset.tmUsig; });
    rebuild(); run();
  };
  let onHiddenChange = () => {};
  const setHidden = (k, on) => {
    if (on) HIDDEN.add(k); else HIDDEN.delete(k);
    saveHidden();
    recolor();
    onHiddenChange();
  };

  const sheet = document.createElement('div');
  sheet.id = 'wx-sheet';
  document.body.append(sheet);
  sheet.addEventListener('click', e => {
    const altb = e.target.closest('.wx-altbtn');
    if (altb) { const k = altb.dataset.k; if (ALL[k]) show(k, ALL[k], '', false); return; }
    const more = e.target.closest('.wx-more');
    if (more) { hideSheet(); if (SAMUI) SAMUI.openCommentary(more.dataset.mes, more.dataset.text || ''); return; }
    if (e.target.closest('.wx-assent')) { const p = wordPick; if (p) openSentence(p.text, p.context, p.sel ? p.sel.id : null, p.sel); return; }
    if (e.target.closest('.wx-askword')) { askWord(); return; }
    const ctxb = e.target.closest('.wx-ctxbtn');
    if (ctxb) { reexplain(ctxb.dataset.k); return; }
    const edit = e.target.closest('.wx-editbtn');
    if (edit) { editTerm(edit.dataset.k, edit.dataset.ctx && lastCtxRow?.k === edit.dataset.k ? lastCtxRow.row : null); return; }
    const link = e.target.closest('.wx-tllink');
    if (link) { openLookup(termMessage?.isConnected ? termMessage : null, Number(link.dataset.i)); return; }
    if (!e.target.closest('.wx-hidebtn')) return;
    const k = sheet.dataset.term;
    if (!k) return;
    setHidden(k, true);
    try { toastr.info(`‘${k}’ 표시를 껐어요. 설정 › 사전 › 숨김에서 되돌릴 수 있어요.`); } catch {}
  });

  function openTerm(el) {
    const key = el.dataset.k;
    termMessage = el.closest('.mes_text');
    if (sheet.classList.contains('show') && sheet.dataset.mode === 'term' && sheet.dataset.term === key) {
      hideSheet();
      return;
    }
    if (el.classList.contains('wx-candidate')) {
      const root = el.closest('.mes_text');
      const msg = messageFor(root);
      const record = candidates.get(msg);
      const data = record?.terms.get(key);
      if (record?.text !== msg?.mes || !data || !categoryEnabled(data.c)) return;
      addExtra(key, data);
      rebuild();
      run();
      if (ALL[key]) show(key, ALL[key]);
      return;
    }
    if (el.classList.contains('wx-ambiguous')) {
      if (ALL[key]) show(key, ALL[key], '일반 단어와 같은 표기라 문맥에 따라 이 뜻이 아닐 수 있음.', true);
      return;
    }
    // 같은 표기에 다른 뜻 후보가 있으면(오장 = 伍長·五將·吳將 등) 고른 뜻 아래에 나머지 후보를 함께 보여 준다
    const alts = (el.dataset.alt || '').split('|').filter(k => k && ALL[k]);
    const why = el.dataset.why || '', rv = (el.dataset.rv || '').split('|').filter(Boolean);
    if ((alts.length || why === 'order' || rv.length) && ALL[key]) {
      // 드래그해서 ‘뜻 보기’로 열 때와 같은 안내를 붙인다(순서로 골랐으면 그렇다고 밝힌다)
      show(key, ALL[key], [WHY_TEXT[why] || '', rivalNote(rv)].filter(Boolean).join(' '), true);
      if (alts.length) sheet.insertAdjacentHTML('beforeend', '<div class="wx-alts"><b>같은 표기의 다른 말</b>' + alts.map(k => `<button type="button" class="wx-altbtn" data-k="${H(k)}">${H(k)}${ALL[k][1] ? ' ' + H(ALL[k][1]) : ''}<small>${H(ALL[k][2])}</small></button>`).join('') + '</div>');
      return;
    }
    // 각주 모드여도 옅게 표시된 용어(각주가 없음)는 눌러서 풀이를 본다
    if ((CFG.MODE === 'popup' || el.classList.contains('wx-rep')) && ALL[key]) show(key, ALL[key], '', true);
  }
  // ── 팝업 닫기: 바깥을 누르면 바로, 스크롤·화면 크기 변경 때는 몇 초 뒤에 닫는다 ──
  const POPUP_LINGER_MS = 3000;
  let hideTimer = null, fadeTimer = null;
  const hideSheet = () => {
    clearTimeout(hideTimer); clearTimeout(fadeTimer); hideTimer = fadeTimer = null;
    sheet.classList.remove('show', 'wx-fading');
    sheet.dataset.mode = '';
  };
  const hideSoon = () => {
    // 용어 찾기 창은 입력 중(모바일 키보드 등)에 사라지면 안 되므로 자동으로 닫지 않는다
    if (!sheet.classList.contains('show') || sheet.dataset.mode === 'lookup' || hideTimer) return;
    fadeTimer = setTimeout(() => sheet.classList.add('wx-fading'), POPUP_LINGER_MS - 500);
    hideTimer = setTimeout(hideSheet, POPUP_LINGER_MS);
  };
  // ── 라이트/다크: 자동이면 실리태번 글자색으로 테마 밝기를 판단 ──
  const isLightTheme = () => {
    if (CFG.THEME !== 'auto') return CFG.THEME === 'light';
    const m = getComputedStyle(document.body).color.match(/\d+(\.\d+)?/g);
    if (!m) return false;
    const [r, g, b] = m.map(Number);
    return (0.299 * r + 0.587 * g + 0.114 * b) < 128; // 글자가 어두우면 밝은 테마
  };
  const applyTheme = () => {
    document.body.classList.toggle('wx-theme-light', isLightTheme());
  };
  applyTheme();
  // 팝업 글자 크기를 채팅 본문 글자 크기에 맞춘다 (실리태번 글꼴 크기·테마 사용자 CSS 반영)
  const syncSheetFont = () => {
    const ref = document.querySelector('#chat .mes_text');
    const px = ref ? parseFloat(getComputedStyle(ref).fontSize) : NaN;
    if (Number.isFinite(px) && px > 6) sheet.style.fontSize = px + 'px';
    else sheet.style.removeProperty('font-size');
  };
  const showSheet = (html, mode) => {
    applyTheme();
    syncSheetFont();
    clearTimeout(hideTimer); clearTimeout(fadeTimer); hideTimer = fadeTimer = null;
    sheet.classList.remove('wx-fading');
    sheet.innerHTML = '<button type="button" class="wx-close" aria-label="닫기"><i class="fa-solid fa-xmark"></i></button>' + html;
    sheet.dataset.mode = mode;
    sheet.classList.add('show');
  };
  sheet.addEventListener('click', e => {
    if (e.target.closest('.wx-close')) { hideSheet(); return; }
    // 용어 풀이 팝업은 아무 데나 한 번 누르면 닫힌다 (버튼·링크는 제외)
    if (sheet.dataset.mode === 'term' && !e.target.closest('button,a,input,textarea,select')) { hideSheet(); return; }
    // 연표 안의 작은 풀이 팝업은 그 팝업을 누르거나 연표 목록 밖(탭·검색칸 등)이나 팝업 자체를 누르면 닫는다
    if (!e.target.closest('.wx-tl')) sheet.querySelectorAll('.wx-tlpop').forEach(c => c.remove());
  });
  document.addEventListener('click', e => {
    if (e.composedPath().includes(sheet)) return; // 클릭으로 창 내용이 바뀌어도(대상이 DOM에서 빠져도) 창 안 클릭으로 본다
    const btn = e.target.closest('#chat .wx-mes-btn');
    if (btn) {
      const text = btn.closest('.mes')?.querySelector('.mes_text');
      if (text) openLookup(text);
      return;
    }
    const el = CFG.ON && e.target.closest('#chat .wx, #chat .wx-candidate, #chat .wx-ambiguous');
    if (el) openTerm(el);
    else hideSheet();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') hideSheet();
    if (CFG.ON && (e.key === 'Enter' || e.key === ' ') && e.target.matches('#chat .wx-candidate')) {
      e.preventDefault();
      openTerm(e.target);
    }
  });
  window.addEventListener('resize', hideSoon);
  document.addEventListener('scroll', e => { if (!sheet.contains(e.target)) hideSoon(); }, true);
  const yearHtml = (k, link) => {
    // 연표는 삼국지 사건이므로 삼국지 분류의 말에만 붙인다 (큰길을 뜻하는 ‘관도 官道’에 관도 대전이 붙지 않게)
    // 꺼 둔 분류의 말(ALL에는 없고 사전에는 있음)을 보여 줄 때도 그 말의 분류로 가린다
    const row = ALL[k] || src0(k);
    const y = timelineOn() && (!row || row[0] === '삼국지') && TL_YEAR.get(k);
    return y ? `<div class="wx-year"><span>📅 <b>${y[0]}년${y[3] ? ' ' + y[3] + '월' : ''}</b> ${H(y[1])}</span>${link ? `<button type="button" class="wx-tllink" data-i="${y[2]}">연표에서 보기 ›</button>` : ''}</div>` : '';
  };
  const editIcon = k => `<button type="button" class="wx-hidebtn wx-ctxbtn" data-k="${H(k)}" title="이 문맥으로 다시 풀이" aria-label="이 문맥으로 다시 풀이"><i class="fa-solid fa-rotate"></i></button>` +
    `<button type="button" class="wx-hidebtn wx-editbtn" data-k="${H(k)}" title="내 용어로 저장·고치기" aria-label="내 용어로 저장·고치기"><i class="fa-solid fa-pen-to-square"></i></button>`;
  const termHtml = (k, [c, h, m, note], caution = '', hideBtn = false, yearLink = false, editBtn = true) =>
    `<div class="wx-head"><span class="wx-term">${H(k)}</span>${h ? `<span class="wx-hanja">${H(h)}</span>` : ''}` +
    (editBtn ? editIcon(k) : '') +
    (hideBtn ? '<button type="button" class="wx-hidebtn" title="이 용어 그만 표시" aria-label="이 용어 그만 표시"><i class="fa-solid fa-eye-slash"></i></button>' : '') +
    `<span class="wx-cat" style="--wx-cat:${catColor(c)}">${H(c)}</span></div>` +
    `<div class="wx-mean">${H(m)}</div>` + (note ? `<div class="wx-note">${H(note)}</div>` : '') +
    (caution ? `<div class="wx-caution">${H(caution)}</div>` : '') + yearHtml(k, yearLink);
  let termMessage = null;
  let termContext = ''; // 골라서 뜻 보기·검색에서 쓴 앞뒤 문장 (문맥으로 다시 풀이할 때 씀)
  const contextFor = k => {
    let text = '';
    if (termMessage?.isConnected) {
      const copy = termMessage.cloneNode(true);
      copy.querySelectorAll('.wx-n,.wx-fn,.wx-lookup').forEach(x => x.remove());
      text = copy.textContent;
    }
    if (!text.includes(k) && termContext.includes(k)) text = termContext;
    if (!text) text = termContext;
    const at = text.indexOf(k);
    return at < 0 ? text.slice(-1200) : text.slice(Math.max(0, at - 600), at + k.length + 600);
  };
  // 같은 표기라도 장면에 따라 뜻이 다르다(고우: 옛 친구 / 지명). 지금 문맥으로 모델에게 다시 묻는다
  const reexplain = async k => {
    const around = contextFor(k);
    if (!around) { try { toastr.info('문맥을 찾지 못했어요. 본문에서 그 말을 골라 다시 눌러 주세요.'); } catch {} return; }
    const conn = await ensureConn({ title: '이 문맥으로 다시 풀이', what: '낱말과 앞뒤 글을 보냅니다.' });
    if (!conn.ok) { cancelNote(); return; }
    const old = ALL[k];
    showSheet(`<div class="wx-head"><span class="wx-term">${H(k)}</span><span class="wx-sub">이 문맥으로 다시 풀이</span></div><div class="wx-lookup-result" role="status">모델이 앞뒤 문장을 읽는 중…</div>`, 'lookup');
    sheet.style.setProperty('--wx-cat', catColor(old?.[0]));
    sheet.dataset.term = '';
    const result = sheet.querySelector('.wx-lookup-result');
    try {
      const prompt = '문맥: ' + around + '\n\n해설할 말: ' + k +
        (old ? '\n지금 저장된 풀이: ' + old[2] + '\n이 문맥에서는 뜻이 다를 수 있다. 저장된 풀이에 끌려가지 말고 문맥(지명·인물·일반어 여부)을 보고 판단해라.' : '') +
        '\n\nJSON만: {"c":"분류","m":"이 문맥에서의 뜻 1~2문장","n":"각주(선택)"}';
      const data = await askJson(prompt, '{', '}', { maxTokens: 4000, profile: conn.profile });
      const m = dictionaryText(data.m);
      if (!m) throw new Error('응답 형식 오류');
      if (!sheet.contains(result)) return;
      const row = [CATS.includes(data.c) ? data.c : (old?.[0] || '강호'), old?.[1] || '', m, dictionaryText(data.n)];
      let note;
      if (hasOwn(extra, k) && !mine[k]) {
        extra[k] = row; saveExtra(); rebuild(); onExtraChange();
        note = '학습 용어의 풀이를 이 뜻으로 바꿨어요';
      } else {
        note = '연필 ✎을 누르면 이 뜻을 내 용어로 저장해요';
      }
      showSheet(termHtml(k, row, '', false, false, false) +
        `<button type="button" class="wx-sbtn wx-editbtn wx-editwide" data-k="${H(k)}" data-ctx="1"><i class="fa-solid fa-pen-to-square"></i> 이 뜻으로 내 용어 저장</button>` +
        `<div class="wx-saved"><i class="fa-solid fa-check"></i> ${note}</div>`, 'lookup');
      sheet.style.setProperty('--wx-cat', catColor(row[0]));
      lastCtxRow = { k, row };
    } catch (err) {
      if (sheet.contains(result)) { result.textContent = '해석 실패 · ' + failReason(err); result.classList.add('wx-err'); tokRow(result, err, () => reexplain(k)); }
    }
  };
  let lastCtxRow = null;
  // 본문·검색에서 바로 내 용어로 저장하거나 뜻을 고친다
  const editTerm = (k, row = null) => {
    row = row || ALL[k] || null;
    showSheet(`<div class="wx-head"><span class="wx-term">${H(k)}</span><span class="wx-sub">${mine[k] ? '내 용어 고치기' : '내 용어로 저장'}</span></div>` +
      '<form class="wx-edit">' +
      `<select class="wx-sinput wx-ec" aria-label="분류">${CATS.map(c => `<option${(row ? row[0] : '강호') === c ? ' selected' : ''}>${c}</option>`).join('')}</select>` +
      `<textarea class="wx-sinput wx-em" rows="2" maxlength="300" aria-label="뜻" placeholder="뜻 (예: 화살을 쏘는 병기.)">${H(row ? row[2] : '')}</textarea>` +
      `<input class="wx-sinput wx-en" maxlength="300" aria-label="보충 각주" placeholder="보충 각주 (선택)" value="${H(row ? row[3] || '' : '')}">` +
      '<div class="wx-edit-b"><button type="button" class="wx-sbtn wx-ecancel">취소</button><button type="submit" class="wx-sbtn wx-esave">저장</button></div></form>', 'lookup');
    sheet.style.setProperty('--wx-cat', catColor(row ? row[0] : '강호'));
    sheet.dataset.term = '';
    const form = sheet.querySelector('.wx-edit');
    const m = form.querySelector('.wx-em');
    if (!m.value) m.focus();
    form.querySelector('.wx-ecancel').onclick = () => { if (ALL[k]) show(k, ALL[k], '', !!termMessage); else hideSheet(); };
    form.onsubmit = e => {
      e.preventDefault();
      const meaning = dictionaryText(m.value);
      if (!meaning) { m.focus(); return; }
      mine[k] = [form.querySelector('.wx-ec').value, row ? row[1] || '' : '', meaning, dictionaryText(form.querySelector('.wx-en').value)];
      persistMine();
      if (hasOwn(extra, k)) { delete extra[k]; saveExtra(); }
      HIDDEN.delete(k); saveHidden();
      rebuild(); run();
      onMineChange(); onExtraChange();
      show(k, ALL[k]);
      sheet.insertAdjacentHTML('beforeend', '<div class="wx-saved"><i class="fa-solid fa-check"></i> 내 용어에 저장했어요</div>');
    };
  };
  const show = (k, row, caution = '', hideBtn = false) => {
    showSheet(termHtml(k, row, caution, hideBtn, hideBtn), 'term');
    sheet.style.setProperty('--wx-cat', catColor(row[0]));
    sheet.dataset.term = k;
  };

  let timer;
  const changedMessages = new Set();
  const forgetMessage = el => {
    nearby?.unobserve(el);
    pendingPaint.delete(el);
    changedMessages.delete(el);
  };
  const observer = new MutationObserver(records => {
    if (!CFG.ON) return;
    let dirty = false;
    const mark = el => { changedMessages.add(el); dirty = true; };
    for (const { target, addedNodes, removedNodes } of records) {
      const el = target.nodeType === 1 ? target : target.parentElement;
      if (el?.closest('.wx-lookup,.wx-fn,.wx-n')) continue;
      const message = el?.closest('#chat .mes_text');
      if (message) {
        mark(message);
        continue;
      }
      // 지난 채팅의 화면 밖 글을 관찰자가 계속 붙잡아 두지 않도록 한다.
      for (const node of removedNodes) {
        if (node.nodeType !== 1 || node.isConnected) continue;
        if (node.matches('.mes_text')) forgetMessage(node);
        node.querySelectorAll('.mes_text').forEach(forgetMessage);
      }
      for (const node of addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches('#chat .mes_text')) mark(node);
        node.querySelectorAll('#chat .mes_text').forEach(mark);
      }
    }
    // 다른 메뉴·알림이 바뀌어도 본문에 걸어 둔 타이머를 계속 뒤로 미루지 않는다.
    if (!dirty || !changedMessages.size) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const batch = [...changedMessages];
      changedMessages.clear();
      run(batch);
    }, 250);
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });

  // ── 모델 연동: 선택한 연결 프로필이 있으면 그 모델, 없으면 실리태번에 연결된 기본 모델 ──
  const profiles = () => {
    try {
      const svc = ctx().ConnectionManagerRequestService;
      if (svc && typeof svc.getSupportedProfiles === 'function') return svc.getSupportedProfiles() || [];
      const st = ctx().extensionSettings;
      return (st && st.connectionManager && st.connectionManager.profiles) || [];
    } catch { return []; }
  };
  // 응답 최대 토큰: 설정에 값을 적으면 모든 요청에 그 값을 그대로 쓰고, 비워 두면(0) 기능마다 정한 기본값을 쓴다
  const TOK_MIN = 64, TOK_MAX = 200000;
  const tokenCap = dflt => {
    const v = Math.round(Number(CFG.MAX_TOKENS) || 0);
    return v > 0 ? Math.max(TOK_MIN, Math.min(TOK_MAX, v)) : (dflt || 2000);
  };
  let onMaxTokens = () => {};
  let onProfileSaved = () => {};
  const setMaxTokens = v => {
    const n = Math.round(Number(v) || 0);
    CFG.MAX_TOKENS = n > 0 ? Math.max(TOK_MIN, Math.min(TOK_MAX, n)) : 0;
    saveCfg();
    onMaxTokens();
  };
  const profileName = id => { const p = profiles().find(x => x.id === id); return p ? (p.name || p.id) : ''; };
  const mainModelName = () => {
    try {
      const c = ctx();
      const m = c.mainApi === 'openai' && typeof c.getChatCompletionModel === 'function' ? c.getChatCompletionModel() : '';
      const s = String(m || c.onlineStatus || '').trim();
      return /^(no_connection|valid|connected)$/i.test(s) ? '' : s;
    } catch { return ''; }
  };
  // 실제로 요청이 나갈 연결의 이름 (확인창·실패 안내·결과 아래에 그대로 보여 준다)
  // 프로필에 저장된 실제 모델 ID (프로필 이름과 다를 수 있어 함께 보여 준다)
  const profileModel = id => { const p = profiles().find(x => x.id === id); return p ? String(p.model || '').trim() : ''; };
  // 정밀 프로필(책략 분석·작중 형세도용). 따로 정한 적이 없으면 기본 프로필을 그대로 쓴다
  const hiProfile = () => (CFG.HI_SET ? CFG.PROFILE_HI || '' : CFG.PROFILE_HI || CFG.PROFILE || '');
  const connLabel = (id = CFG.PROFILE) => (id
    ? `연결 프로필 ‘${profileName(id) || '찾을 수 없음'}’${profileModel(id) ? ` (모델 ${profileModel(id)})` : ''}`
    : `본 RP 모델${mainModelName() ? ` (${mainModelName()})` : ''}`);
  let lastAsk = null; // 마지막 요청이 쓴 연결과 최대 토큰 (실패 안내에 씀)
  async function ask(sys, prompt, options = {}) {
    const { profile = CFG.PROFILE, strict = false } = options;
    const maxTokens = tokenCap(options.maxTokens);
    // 추론 강도: ‘가볍게’면 이 요청에만 낮은 강도를 얹어 보낸다(프로필·프리셋 자체는 바꾸지 않는다). ‘프로필 설정대로’면 아무것도 얹지 않는다
    const effort = CFG.THINK === 'profile' ? '' : (options.effort || 'low');
    lastAsk = { profile, maxTokens, effort };
    const c = ctx();
    const svc = c.ConnectionManagerRequestService;
    if (profile) {
      if (typeof svc?.sendRequest === 'function' && profiles().some(p => p.id === profile)) {
        const r = await svc.sendRequest(profile, [
          { role: 'system', content: sys },
          { role: 'user', content: prompt }
        ], maxTokens, options.occupation ? {extractData:false} : {}, effort ? { reasoning_effort: effort } : {});
        if (options.occupation && typeof r !== 'string') {
          const choice = r?.choices?.[0], candidate = r?.candidates?.[0];
          const stop = choice?.finish_reason || candidate?.finishReason || r?.stop_reason || r?.finish_reason || r?.incomplete_details?.reason;
          if (stop && !/^(stop|end_turn|stop_sequence|eos|eos_token|completed)$/i.test(stop))
            throw new Error('응답이 끝나지 않았어요 ('+stop+').');
          if (r?.error || r?.status === 'incomplete') throw new Error('모델 응답 오류');
          return choice?.message?.content || choice?.text || candidate?.content?.parts?.filter(p=>!p.thought).map(p=>p.text).join('') ||
            (Array.isArray(r?.content) ? r.content.filter(p=>p.type==='text').map(p=>p.text).join('') : r?.content) || r?.output_text || c.extractMessageFromData?.(r);
        }
        return typeof r === 'string' ? r : ((r && r.content) || '');
      }
      // 프로필을 골랐으면 그 프로필로만 보낸다. 프로필이 없어졌거나 실패해도 본 모델(다른 유료 모델)로 넘기지 않는다.
      throw new Error('선택한 연결 프로필을 사용할 수 없습니다 (설정 › 모델에서 프로필을 다시 골라 주세요).');
    }
    // generateRaw는 결과에 사용자의 정규식 스크립트(AI 출력)를 적용해 JSON이 깨질 수 있으므로
    // 가능하면 정규식을 거치지 않는 generateRawData + extractMessageFromData를 쓴다.
    if (typeof c.generateRawData === 'function' && typeof c.extractMessageFromData === 'function') {
      const data = await c.generateRawData({ prompt, systemPrompt: sys, responseLength: maxTokens });
      const text = c.extractMessageFromData(data);
      return typeof text === 'string' ? text : '';
    }
    const g = c.generateRaw;
    if (strict && g.length <= 1) return await g({ prompt, systemPrompt: sys, responseLength: maxTokens });
    try { return await g({ prompt, systemPrompt: sys, responseLength: maxTokens }); }
    catch { return await g(prompt, null, false, false, sys); }
  }
  const tryJson = raw => {
    const fixes = [
      x => x,
      x => x.replace(/[“”„‟]/g, '"'),                       // 둥근 따옴표
      x => x.replace(/[“”„‟]/g, '"').replace(/,\s*([}\]])/g, '$1') // 끝에 남은 쉼표
    ];
    for (const f of fixes) { try { return JSON.parse(f(raw)); } catch {} }
    return undefined;
  };
  // 규칙이 조금 깨진 JSON도 읽는다: 글 안의 따옴표·줄바꿈, 빠진 쉼표, 중간에 잘린 응답
  // 따옴표는 바로 뒤에 다음 칸이나 닫는 괄호가 올 때만 글의 끝으로 본다
  const looseJson = s => {
    const END = {
      key: /^\s*[:：]/,
      obj: /^\s*(?:$|\}|,\s*(?:$|\}|["“']?[A-Za-z]\w*["”']?\s*[:：])|["“'][A-Za-z]\w*["”']\s*[:：])/,
      arr: /^\s*(?:$|[\]}]|,\s*(?:$|["“'{\[\]]))/
    };
    const ESC = { n: '\n', t: '\t', r: '', b: '', f: '' };
    let i = 0, cut = false;
    const ws = () => { while (i < s.length && /[\s,]/.test(s[i])) i++; };
    const str = where => {
      const close = s[i] === "'" ? "'" : s[i] === '"' ? '"' : '"”';
      let out = '';
      for (i++; i < s.length; i++) {
        const ch = s[i];
        if (ch === '\\' && i + 1 < s.length) {
          const e = s[++i], hex = s.slice(i + 1, i + 5);
          if (e === 'u' && /^[\da-f]{4}$/i.test(hex)) { out += String.fromCharCode(parseInt(hex, 16)); i += 4; }
          else out += ESC[e] ?? e;
        } else if (close.includes(ch) && END[where].test(s.slice(i + 1, i + 60))) { i++; return out; }
        else out += ch;
      }
      cut = true;
      return out;
    };
    const val = where => {
      ws();
      const ch = s[i];
      if (ch === '{') {
        const o = {};
        for (i++; ;) {
          ws();
          if (i >= s.length) { cut = true; return o; }
          if (s[i] === '}') { i++; return o; }
          let key;
          if (/["“']/.test(s[i])) key = str('key');
          else { key = (s.slice(i, i + 40).match(/^\w+/) || [''])[0]; i += key.length; }
          ws();
          if (cut) return o;
          if (!key || !/[:：]/.test(s[i] || '')) { if (i >= s.length) cut = true; else i = s.length; return o; }
          i++;
          const v = val('obj');
          if (v !== undefined) o[key] = v;
          if (cut) return o;
        }
      }
      if (ch === '[') {
        const list = [];
        for (i++; ;) {
          ws();
          if (i >= s.length) { cut = true; return list; }
          if (s[i] === ']') { i++; return list; }
          const from = i, v = val('arr');
          if (cut) return list; // 잘린 마지막 항목은 뜻이 끊겨 있으니 버린다
          if (v !== undefined) list.push(v);
          if (i === from) i++;
        }
      }
      if (ch && /["“']/.test(ch)) return str(where);
      if (ch === undefined) { cut = true; return undefined; }
      const word = (s.slice(i).match(/^[^,\]}\n]*/) || [''])[0];
      i += word.length;
      try { return JSON.parse(word.trim()); } catch { return undefined; }
    };
    return val('obj');
  };
  const hasContent = v => Array.isArray(v) ? v.length > 0 : !!v && typeof v === 'object' && Object.values(v).some(x => typeof x === 'string' && x.trim());
  // text: true면 문장 풀이용 — {x, t}를 찾고, JSON이 아예 아니면 글 전체를 풀이로 쓴다
  const parse = (t, a, b, { text = false } = {}) => {
    if (typeof t !== 'string') return null;
    const body = t.replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '').replace(/^[\s\S]*<\/think(?:ing)?>/i, '').replace(/```(?:json)?/gi, '');
    if (text) return parseText(body);
    const i = body.indexOf(a), j = body.lastIndexOf(b);
    if (i >= 0 && j > i) {
      const v = tryJson(body.slice(i, j + 1));
      if (v !== undefined) return v;
    }
    // 응답이 중간에 잘렸으면 닫는 괄호를 붙여 본다
    if (i >= 0) {
      const tail = body.slice(i).trim();
      for (const end of a === '[' ? [']', '}]', '"}]'] : ['}', '"}']) {
        const v = tryJson(tail + end);
        if (v !== undefined) return v;
      }
    }
    if (i >= 0) {
      const v = looseJson(body.slice(i));
      if (hasContent(v) && (a === '[' || typeof v.m === 'string')) return v;
    }
    // 마지막으로 객체 하나는 "m": "..." 같은 필드만 뽑아서라도 살린다
    if (a === '{') {
      const pick = key => (body.match(new RegExp('(?:^|[\\s,{"\'-])["\']?' + key + '["\']?\\s*[:：]?\\s*["“「]([^"”」\\n]+)')) || [])[1];
      const m = pick('m');
      if (m) return { c: pick('c') || '', m, n: pick('n') || '' };
    }
    return null;
  };
  const parseText = body => {
    const ok = v => {
      const x = [v?.x, v?.m].find(o => typeof o === 'string' && o.trim());
      return x ? { x: x.trim(), t: Array.isArray(v.t) ? v.t : [] } : null;
    };
    const first = body.indexOf('{');
    if (first >= 0) {
      const strict = ok(tryJson(body.slice(first, body.lastIndexOf('}') + 1)));
      if (strict) return strict;
      for (let i = first, n = 0; i >= 0 && n < 5; i = body.indexOf('{', i + 1), n++) {
        // 안쪽 단어 항목({"k":…})의 뜻을 문장 풀이로 착각하지 않게 한다
        if (n && /^\{\s*["“']?k["”']?\s*[:：]/.test(body.slice(i))) continue;
        const v = ok(looseJson(body.slice(i)));
        if (v) return v;
      }
    }
    const plain = body.trim();
    return /[가-힣]/.test(plain) && !/<think|[{}]/i.test(plain) ? { x: plain.replace(/\*\*/g, ''), t: [] } : null;
  };
  // 실패 원인을 사용자에게 짧게 알려 준다
  // 연결 프로필 요청이 실패하면 실리태번은 진짜 원인을 err.cause 안에 넣어 준다 → 끝까지 따라가서 서버가 한 말을 꺼낸다
  const errChain = err => {
    const out = [], seen = new Set();
    const push = s => { s = String(s ?? '').trim(); if (s && s !== '[object Object]' && !out.includes(s)) out.push(s); };
    let e = err;
    for (let i = 0; i < 6 && e != null && !seen.has(e); i++) {
      seen.add(e);
      if (typeof e !== 'object') { push(e); break; }
      push(e.message);
      if (e.error) push(typeof e.error === 'object' ? (e.error.message || e.error.code || '') : e.error);
      if (typeof e.statusText === 'string' && e.status) push(e.status + ' ' + e.statusText);
      e = e.cause;
    }
    return out;
  };
  /** 실패를 사람이 읽을 말로: { text 한 줄 원인, raw 서버가 돌려준 말, limit 최대 토큰 칸에 미리 적어 줄 값, hint 어떻게 고칠지 } */
  const failInfo = err => {
    const chain = errChain(err);
    const all = chain.join(' · ');
    const raw = chain.filter(s => !/^(API request failed|빈 응답|응답 형식 오류|응답이 중간에 끊겼습니다.*)$/i.test(s)).join(' · ');
    const cur = Math.round(Number(CFG.MAX_TOKENS) || 0) || (lastAsk && lastAsk.maxTokens) || 0;
    const up = Math.min(TOK_MAX, Math.max(8192, cur * 2));
    const out = (text, limit = 0, hint = '') => ({ text, raw, limit, hint });
    if (/abort|cancel/i.test(all)) return out('생성이 중단되었습니다');
    if (/선택한 연결 프로필/.test(all)) return { text: chain.find(s => /선택한 연결 프로필/.test(s)), raw: '', limit: 0, hint: '' };
    if (/context (?:length|window)|prompt is too long|input (?:is )?too long|too many (?:input )?tokens|exceeds? the (?:maximum )?context/i.test(all))
      return out('보낸 글과 응답 한도의 합이 이 모델이 받을 수 있는 길이를 넘었습니다', cur ? Math.max(1024, Math.round(cur / 2)) : 0, '최대 토큰을 낮추거나, 설정에서 읽을 분량(앞뒤 메시지 수)을 줄여 다시 시도하세요.');
    if (/max[_ ]?(?:output[_ ]?|completion[_ ]?)?tokens|maxOutputTokens/i.test(all) && /too (?:large|high|big)|maximum|at most|exceed|valid range|must be|supports?|less than|<=|>|invalid/i.test(all)) {
      const nums = (all.match(/\d[\d,]{2,}/g) || []).map(s => Number(s.replace(/,/g, ''))).filter(n => n >= 256 && (!cur || n < cur));
      const lim = nums.length ? Math.max(...nums) : 0;
      return out('요청한 최대 토큰이 이 모델의 한도를 넘었습니다', lim || (cur ? Math.round(cur / 2) : 0), lim ? `이 모델이 받는 한도는 ${lim.toLocaleString()}으로 보여요. 그 값 이하로 낮춰 다시 시도하세요.` : '값을 낮춰 다시 시도하세요.');
    }
    if (/candidate text empty|empty (?:response|content|message)|no candidates?|no message generated|빈 응답|finish_?reason\W+(?:length|max_tokens)|MAX_TOKENS|truncat/i.test(all))
      return out('모델 응답이 비었거나 중간에 끊겼습니다', up, '생각(추론)하는 모델은 생각에 쓴 토큰도 이 한도에 들어가요. 한도가 작으면 생각만 하다 끝나 답이 비거나 끊깁니다. 값을 올려 다시 시도하세요.' + (CFG.THINK === 'profile' ? ' 설정 › 모델의 ‘추론 강도’를 ‘가볍게’로 바꾸면 값을 올리지 않아도 되는 경우가 많아요.' : ''));
    if (/형식/.test(all)) return out('모델 응답이 JSON 형식이 아닙니다 (응답이 중간에 끊겼을 수 있음)', up, '응답이 길어서 잘렸다면 최대 토큰을 올려 다시 시도하세요.');
    if (/\b401\b|\b403\b|unauthori[sz]ed|api[ _-]?key|permission denied|forbidden/i.test(all)) return out('API 키·권한 오류입니다 (연결 프로필의 키 확인)');
    if (/\b429\b|rate limit|quota|resource[_ ]exhausted|too many requests/i.test(all)) return out('요청 한도를 넘었습니다 (잠시 뒤 다시 시도하거나 다른 프로필 사용)');
    if (/\b5\d\d\b|overloaded|unavailable|bad gateway|timeout|timed out/i.test(all)) return out('모델 서버가 응답하지 못했습니다 (잠시 뒤 다시 시도)');
    return out('모델 연결 오류 (API 연결·프로필 확인)', 0, raw ? '서버가 돌려준 내용은 위와 같아요. 최대 토큰 때문이라면 값을 바꿔 다시 시도할 수 있어요.' : '');
  };
  const failReason = err => {
    const f = failInfo(err);
    const raw = f.raw && f.raw !== f.text ? ' — ' + (f.raw.length > 160 ? f.raw.slice(0, 160) + '…' : f.raw) : '';
    return f.text + raw + (lastAsk && lastAsk.profile ? ' · 선택한 프로필로만 요청했고 다른 모델로 넘기지 않았습니다' : '');
  };
  // 실패 문구 아래에 최대 토큰을 바로 바꿔 다시 시도하는 칸을 붙인다 (자동으로 다시 보내지는 않는다)
  const tokRow = (after, err, retry) => {
    const f = failInfo(err);
    const row = document.createElement('div');
    row.className = 'wx-tok';
    row.innerHTML = `<label>응답 최대 토큰 <input type="number" class="text_pole" inputmode="numeric" min="${TOK_MIN}" max="${TOK_MAX}" placeholder="자동" value="${f.limit || CFG.MAX_TOKENS || ''}"></label>` +
      '<button type="button" class="wx-sbtn">저장하고 다시 시도</button>' + (f.hint ? `<small>${H(f.hint)}</small>` : '');
    row.querySelector('button').onclick = () => { setMaxTokens(parseInt(row.querySelector('input').value, 10)); retry(); };
    after.after(row);
  };

  // ── 모델을 부르기 전 ──
  // 기본 프로필 작업(쉬운 풀이·추가 해설·사전 풀이·용어 찾기·기본 테스트)은 보낼 연결이 정해져 있으면 묻지 않고 바로 보낸다.
  // 정밀 프로필 작업(tier 'hi': 책략 분석·작중 로그·정밀 테스트)은 보내기 직전에 한 번 확인을 받는다. 취소하면 아무것도 보내지 않는다.
  // 같은 연결·같은 모델이어도 어느 프로필의 작업인지(tier)로 가른다.
  // 어느 쪽이든 연결이 정해지지 않았거나 저장한 프로필이 없어졌으면 그 자리에서 고르게 한다(본 RP 모델로 몰래 넘기지 않는다).
  // opts: { tier, fixed(보낼 연결이 이미 정해진 요청: 설정의 테스트), title(작업 이름), what(기본 작업에서 연결을 고를 때의 한 줄),
  //         est: { calls, per(되풀이 요청의 주기), rows([[이름, 값]] 덧붙일 줄), text(보낼 글 전체), max(한 번의 최대 출력 토큰) },
  //         head·ask·go(정밀 요청 창의 제목·물음·승인 단추 글), note([알릴 말]), detail() → { rows: [{ id, label, note, on, toggle }], text }, onToggle(id, on) → detail }
  // → { ok, profile } (profile ''는 본 RP 모델)
  /** 입력 토큰 어림값(모델마다 세는 법이 달라 어림만 한다. 글을 어디에도 보내지 않고 글자 수로 센다) */
  const estTokens = text => {
    const t = String(text || '');
    const han = (t.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length, kor = (t.match(/[\uac00-\ud7a3]/g) || []).length;
    const n = Math.ceil(han * 1.2 + kor * 1.3 + (t.length - han - kor) / 3.5);
    return n < 1000 ? Math.max(10, Math.round(n / 10) * 10) : Math.round(n / 100) * 100;
  };
  let askOpen = null;
  function ensureConn(opts = {}) {
    const list = profiles();
    const hi = opts.tier === 'hi', want = hi ? hiProfile() : CFG.PROFILE;
    const saved = want && list.some(p => p.id === want) ? want : '';
    const missing = !!want && !saved;
    const fixed = opts.fixed !== undefined;
    if (opts.profileOnly && !list.length) {
      notify('warning','먼저 설정에서 정밀 연결 프로필을 지정해 주세요.');
      return Promise.resolve({ok:false});
    }
    const needPick = !fixed && (missing || (!saved && (opts.profileOnly || !CFG.MAIN_OK)));
    if (!hi && !needPick) return Promise.resolve({ ok: true, profile: fixed ? opts.fixed : saved });
    if (askOpen) askOpen({ ok: false });
    return new Promise(resolve => {
      const box = document.createElement('div');
      box.id = 'tm-ask';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      const options = [...(opts.profileOnly ? [] : [{ id:'', name:connLabel('') }]), ...list.map(p => ({ id:p.id, name:connLabel(p.id) }))];
      let pick = fixed ? opts.fixed : needPick ? (options.length === 1 ? options[0].id : null) : saved;
      let detail = typeof opts.detail === 'function' ? opts.detail() : null;
      box.innerHTML = '<div class="tm-askbox">' +
        (hi && opts.title ? `<small class="tm-askj">${H(opts.title)}</small>` : '') +
        `<b class="tm-askt">${H(hi ? opts.head || '정밀 프로필로 요청할까요?' : opts.title || '모델 요청')}</b>` +
        (missing && !fixed ? '<p class="tm-askw">저장한 프로필을 찾을 수 없어요. 다시 골라 주세요.</p>' : '') +
        (hi ? '<dl class="tm-askn"></dl>' : opts.what ? `<p class="tm-askd">${H(opts.what)}</p>` : '') +
        (hi && Array.isArray(opts.note) && opts.note.length ? `<ul class="tm-asknote">${opts.note.map(n => `<li>${H(n)}</li>`).join('')}</ul>` : '') +
        '<small class="tm-askc"></small>' +
        '<details class="tm-asks" hidden><summary>보낼 글</summary><div></div></details>' +
        `<div class="tm-askl"${needPick ? '' : ' hidden'}>` + options.map((o, i) =>
          `<label class="tm-asko"><input type="radio" name="tm_ask_conn" value="${i}"${pick === o.id ? ' checked' : ''}><span>${H(o.name)}${o.id ? '' : '<small>지금 채팅에 쓰는 모델 — 비용이 클 수 있어요</small>'}</span></label>`).join('') +
        '<label class="tm-askk"><input type="checkbox" class="tm-askkeep"><span></span></label></div>' +
        (hi ? `<p class="tm-askq">${H(opts.ask || '진행하시겠습니까?')}</p>` : '') +
        `<div class="tm-askb"><button type="button" class="tm-askno">취소</button><button type="button" class="tm-askgo">${H((hi && opts.go) || '요청')}</button></div></div>`;
      const go = box.querySelector('.tm-askgo'), keep = box.querySelector('.tm-askkeep');
      const listEl = box.querySelector('.tm-askl'), numEl = box.querySelector('.tm-askn'), connEl = box.querySelector('.tm-askc'), srcEl = box.querySelector('.tm-asks');
      const paint = () => {
        const o = options.find(x => x.id === pick);
        go.disabled = !o;
        connEl.textContent = o ? o.name : '어느 연결로 보낼지 골라 주세요.';
        keep.nextElementSibling.textContent = pick ? `${hi ? '정밀' : '기본'} 프로필로 저장` : '앞으로 본 RP 모델 사용';
        if (numEl) {
          const e = opts.est || {}, text = detail && detail.text != null ? detail.text : e.text;
          const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
          const calls = e.calls || 1;
          // 여러 번 부르는 요청: 입력은 모두 더한 어림값, 출력 한도는 한 번마다의 값이다
          numEl.innerHTML = (e.per ? row('호출 주기', `${H(e.per)} 1회`) : row('호출 횟수', `${calls}회`)) +
            (Array.isArray(e.rows) ? e.rows.map(([k, v]) => row(H(k), H(v))).join('') : '') +
            (text != null ? row(`예상 입력 토큰${calls > 1 ? ' (합계)' : e.per ? ' (1회)' : ''}`, `${estTokens(text).toLocaleString()}개`) : '') +
            (e.max ? row(`최대 출력 토큰${calls > 1 || e.per ? ' (1회)' : ''}`, `${tokenCap(e.max).toLocaleString()}개`) : '');
        }
        if (detail && Array.isArray(detail.rows) && detail.rows.length) {
          srcEl.hidden = false;
          srcEl.lastElementChild.innerHTML = detail.rows.map(r => (r.toggle
            ? `<label class="tm-asksr"><input type="checkbox" data-src="${H(r.id)}"${r.on ? ' checked' : ''}><span>${H(r.label)}</span><small>${H(r.note || '')}</small></label>`
            : `<div class="tm-asksr"><span>${H(r.label)}</span><small>${H(r.note || '')}</small></div>`)).join('');
        }
      };
      const done = res => {
        if (askOpen !== done) return;
        askOpen = null;
        document.removeEventListener('keydown', onKey, true);
        box.remove();
        resolve(res);
      };
      const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done({ ok: false }); } };
      // 실리태번은 열린 서랍(확장 설정) 밖을 누르면 서랍을 접는다. 이 창을 눌러도 설정 화면이 접히지 않게 누름 이벤트를 여기서 멈춘다
      let pressIn = false;
      for (const type of ['mousedown', 'touchstart', 'pointerdown']) box.addEventListener(type, e => { e.stopPropagation(); pressIn = e.target !== box; }, { passive: true });
      box.addEventListener('change', e => {
        if (e.target.name === 'tm_ask_conn') { pick = options[Number(e.target.value)].id; paint(); }
        else if (e.target.dataset.src && typeof opts.onToggle === 'function') { detail = opts.onToggle(e.target.dataset.src, e.target.checked) || detail; paint(); }
      });
      box.addEventListener('click', e => {
        e.stopPropagation();
        // (창 안에서 글자를 끌다가 바깥에서 놓은 것은 취소로 보지 않는다)
        if (e.target === box && pressIn) { pressIn = false; return; }
        if (e.target === box || e.target.closest('.tm-askno')) { done({ ok: false }); return; }
        if (e.target.closest('.tm-askgo') && pick != null) {
          if (!listEl.hidden && keep.checked) {
            // 고른 칸만 저장한다(기본을 골라도 정밀 칸은 건드리지 않는다)
            if (hi) { CFG.PROFILE_HI = pick || ''; CFG.HI_SET = true; } else CFG.PROFILE = pick || '';
            if (!pick) CFG.MAIN_OK = true;
            saveCfg(); onMaxTokens(); onProfileSaved();
          }
          done({ ok: true, profile: pick });
        }
      });
      askOpen = done;
      document.addEventListener('keydown', onKey, true);
      document.body.append(box);
      paint();
      // 화면을 확대해 쓰는 폰에서는 CSS 길이가 배율만큼 커져 창 아래쪽(취소·요청 단추)이 화면 밖으로 밀린다. 실제 보이는 크기에 맞춘다
      const fitBox = () => {
        try {
          const k = box.offsetWidth ? box.getBoundingClientRect().width / box.offsetWidth : 1;
          const vv = window.visualViewport;
          const w = Math.min(window.innerWidth, document.documentElement.clientWidth || Infinity, vv ? vv.width : Infinity);
          const h = Math.min(window.innerHeight, document.documentElement.clientHeight || Infinity, vv ? vv.height : Infinity);
          if (!(k > 0) || Math.abs(k - 1) < 0.01) return;
          box.style.width = w / k + 'px';
          box.style.height = h / k + 'px';
          box.querySelector('.tm-askbox').style.maxHeight = Math.max(160, h / k - 24) + 'px';
        } catch {}
      };
      fitBox();
      (go.disabled ? box.querySelector('input[type=radio]') : go)?.focus();
    });
  }
  const cancelNote = () => { try { toastr.info('취소했어요.'); } catch {} };
  const askJson = async (prompt, open, close, options) => {
    const reply = await ask(SYS, prompt, options);
    if (typeof reply !== 'string' || !reply.trim()) throw new Error('빈 응답');
    if (/^\s*<think(?:ing)?>/i.test(reply) && !/<\/think|\{|\[/i.test(reply)) throw new Error('빈 응답'); // 생각만 하다 끝남
    const data = parse(reply, open, close, options);
    if (data == null) { console.warn('[무협 용어 사전] JSON 파싱 실패:', reply.slice(0, 500)); throw new Error('응답 형식 오류'); }
    return data;
  };
  // 새 용어 풀이가 기본 사전과 같은 말투가 되도록 실제 항목 몇 개를 예시로 보여 준다
  const STYLE_SAMPLES = ['내공', '표사', '적벽', '고육지계', '영근', '집령진']
    .filter(k => D[k]).map(k => JSON.stringify({ k, c: D[k][0], m: D[k][2], n: D[k][3] || '' })).join('\n');
  const SYS = '너는 무협·삼국지·선협 소설 용어 해설가다. 선협 고유 표현은 선협으로 분류한다. 삼국지의 정사와 연의 묘사가 다르면 구분한다. 경지 순서나 설정이 작품마다 다르면 각주에 밝힌다. 한국어로 짧고 쉽게 설명하되, 뜻과 각주 모두 존댓말(~입니다, ~합니다, ~해요, ~이에요, ~세요 등)을 절대 쓰지 말고 간결한 사전체(명사형 종결 또는 ~함/~임 체)로만 통일한다. 뜻(m)은 기존 사전처럼 「화살을 쏘는 병기.」「촉 지역(지금의 사천). 유비의 근거지.」처럼 핵심을 명사구로 쓴다. 각주(n)도 「적은 병력으로 큰 군세를 막는 데 쓰임.」처럼 짧게 쓴다. 용어의 뜻이나 사실은 그대로 유지한다. 뜻은 40자 안팎, 각주는 50자 안팎으로, 아래 기존 사전 항목(JSON)과 같은 말투·길이로 쓴다.\n' + STYLE_SAMPLES + '\n요청한 JSON만 출력한다(설명·코드블록·생각 과정 금지). 분류(c)는 ' + CATS.join('/') + ' 중 하나.';

  // ── 메시지 메뉴(…)의 📖 버튼 → 이 메시지의 용어 목록 · 직접 검색 · 새 용어 분석 ──
  document.querySelectorAll('#wx-ask').forEach(button => button.remove());

  function ensureMesButton(textEl) {
    const box = textEl.closest('.mes')?.querySelector('.extraMesButtons');
    if (!box || box.querySelector('.wx-mes-btn')) return;
    // 책 아이콘은 다른 확장과 겹치기 쉬워 '俠' 글자로 표시
    const b = document.createElement('div');
    b.className = 'mes_button wx-mes-btn interactable';
    b.textContent = '俠';
    b.title = '무협 용어 찾기';
    b.setAttribute('role', 'button');
    b.setAttribute('aria-label', '무협 용어 찾기');
    b.tabIndex = 0;
    box.prepend(b);
  }

  // 연표: 사건 문장 속 용어를 색칠하고, 누르면 그 아래에 풀이를 펼친다
  const renderTimeline = (box, at) => { // at: 강조할 사건 번호
    box.replaceChildren();
    // 연표 문장에서는 일상어(유비·원소·주유 등)도 인물·지명이 확실하므로 모두 색칠한다
    const tlText = TL.map(e => e[1]).join('\n');
    const tlKeys = Object.keys(ALL).filter(k => !k.includes(' ') && tlText.includes(k)).sort((a, b) => b.length - a.length);
    const tlRe = tlKeys.length ? new RegExp(tlKeys.map(esc).join('|'), 'g') : /(?!)/g;
    let era = 0, cur = null;
    TL.forEach(([y, text, , mo], i) => {
      while (era < TL_ERAS.length && TL_ERAS[era][0] <= y) {
        const end = era + 1 < TL_ERAS.length ? TL_ERAS[era + 1][0] - 1 : 280;
        const h = document.createElement('div');
        h.className = 'wx-era';
        h.textContent = `${TL_ERAS[era][1]} · ${TL_ERAS[era][0]}–${end}`;
        box.append(h);
        era++;
      }
      const row = document.createElement('div');
      row.className = 'wx-ev';
      const ys = document.createElement('span');
      ys.className = 'wx-evy';
      ys.textContent = y;
      if (mo) { const ms = document.createElement('small'); ms.textContent = mo + '월'; ys.append(ms); }
      const t = document.createElement('span');
      t.className = 'wx-evt';
      t.textContent = text;
      row.append(ys, t);
      if (i === at) { row.classList.add('wx-cur'); cur = row; }
      box.append(row);
      walk(t, tlRe);
      t.querySelectorAll('.wx[data-k]').forEach(w => w.style.setProperty('--wx-cat', catColor(ALL[w.dataset.k]?.[0])));
    });
    // 용어를 누르면 연표 위쪽에 작은 팝업으로 풀이
    const closePop = () => sheet.querySelectorAll('.wx-tlpop').forEach(c => c.remove());
    box.onclick = e => {
      const w = e.target.closest('.wx[data-k]');
      const old = sheet.querySelector('.wx-tlpop');
      if (!w || !ALL[w.dataset.k]) { closePop(); return; }
      closePop();
      if (old?.dataset.k === w.dataset.k) return;
      const card = document.createElement('div');
      card.className = 'wx-rcard wx-tlpop';
      card.dataset.k = w.dataset.k;
      card.style.setProperty('--wx-cat', catColor(ALL[w.dataset.k][0]));
      card.innerHTML = termHtml(w.dataset.k, ALL[w.dataset.k], '', false, false, false);
      sheet.append(card);
      // 연표 목록 위쪽(탭·안내·검색칸 자리)에 고정해서 띄운다. 목록은 가리지 않음
      const anchor = sheet.querySelector('.wx-ltabs') || box.closest('.wx-lpane')?.querySelector('.wx-tlnote') || box;
      const sr = sheet.getBoundingClientRect(), ar = anchor.getBoundingClientRect();
      card.style.top = (ar.top - sr.top + sheet.scrollTop) + 'px';
    };
    box.onscroll = closePop;
    if (cur) requestAnimationFrame(() => { box.scrollTop = cur.offsetTop - box.offsetTop - box.clientHeight / 3; });
    const pane = box.closest('.wx-lpane');
    const qi = pane?.querySelector('.wx-tlq');
    if (qi) qi.oninput = () => searchTimeline(pane, qi.value);
  };
  // 연도(208, 208년)는 그 해 사건을 강조하고, 없으면 가장 가까운 해로. 글자는 그 말이 든 사건만 남긴다
  const searchTimeline = (pane, raw) => {
    const box = pane.querySelector('.wx-tl'), msg = pane.querySelector('.wx-tlmsg');
    const rows = [...box.querySelectorAll('.wx-ev')];
    const q = String(raw || '').trim().replace(/\s+/g, '');
    sheet.querySelectorAll('.wx-tlpop').forEach(c => c.remove());
    rows.forEach(r => { r.hidden = false; r.classList.remove('wx-cur'); });
    box.querySelectorAll('.wx-era').forEach(e => { e.hidden = false; });
    msg.textContent = '';
    if (!q) return;
    const ym = q.match(/^(\d{2,3})(?:년)?(?:[.\/-]?(\d{1,2})월?)?$/);
    if (ym) {
      const y = Number(ym[1]), mo = ym[2] ? Number(ym[2]) : 0;
      let hits = rows.filter((r, i) => TL[i][0] === y && (!mo || TL[i][3] === mo));
      if (!hits.length && mo) {
        hits = rows.filter((r, i) => TL[i][0] === y);
        if (hits.length) msg.textContent = `${y}년 ${mo}월에는 적힌 사건이 없어서 ${y}년 사건을 보여 줄게요.`;
      }
      if (!hits.length) {
        const near = TL.reduce((best, e) => Math.abs(e[0] - y) < Math.abs(best - y) ? e[0] : best, TL[0][0]);
        hits = rows.filter((r, i) => TL[i][0] === near);
        msg.textContent = y < 184 || y > 280 ? `연표는 184~280년이에요. 가장 가까운 ${near}년을 보여 줄게요.` : `${y}년에는 적힌 사건이 없어서 가까운 ${near}년을 보여 줄게요.`;
      }
      hits.forEach(r => r.classList.add('wx-cur'));
      if (hits[0]) box.scrollTop = hits[0].offsetTop - box.offsetTop - 40;
      return;
    }
    let n = 0;
    rows.forEach((r, i) => { const ok = TL[i][1].replace(/\s+/g, '').includes(q); r.hidden = !ok; if (ok) n++; });
    // 남은 사건이 없는 시대 제목은 숨긴다
    box.querySelectorAll('.wx-era').forEach(e => {
      let x = e.nextElementSibling, any = false;
      while (x && !x.classList.contains('wx-era')) { if (x.classList.contains('wx-ev') && !x.hidden) any = true; x = x.nextElementSibling; }
      e.hidden = !any;
    });
    msg.textContent = n ? `‘${raw.trim()}’ 사건 ${n}개` : `‘${raw.trim()}’이(가) 나오는 사건이 없어요.`;
    box.scrollTop = 0;
  };
  // message 없이 부르면 연표만, at(사건 번호)을 주면 연표 탭에서 그 사건으로 이동
  function openLookup(message, at = null) {
    if (!CFG.ON) return;
    if (message) { termMessage = message; termContext = ''; }
    const tl = timelineOn();
    if (!message && !tl) return;
    const tabs = message && tl;
    const tlPane = '<div class="wx-lpane" data-p="tl"><div class="wx-tlnote">📜 정사 기준 참고용이에요. 달은 음력이에요.</div>' +
      '<label class="wx-tlsearch"><i class="fa-solid fa-magnifying-glass"></i><input class="wx-sinput wx-tlq" type="search" inputmode="search" aria-label="연도나 이름으로 찾기" placeholder="연도나 이름 (208, 관우)" maxlength="12" autocomplete="off"></label>' +
      '<div class="wx-tlmsg" role="status"></div><div class="wx-tl"></div></div>';
    if (!message) {
      showSheet('<div class="wx-head"><span class="wx-term">삼국지 연표</span></div>' + tlPane, 'lookup');
      sheet.style.setProperty('--wx-cat', '#d4a017');
      sheet.dataset.term = '';
      renderTimeline(sheet.querySelector('.wx-tl'), at);
      return;
    }
    showSheet(
      '<div class="wx-head"><span class="wx-term">용어 찾기</span>' + (tabs ? '' : '<span class="wx-sub">이 메시지</span>') + '</div>' +
      (tabs ? '<div class="wx-ltabs" role="tablist"><button type="button" data-p="msg">이 메시지</button><button type="button" data-p="tl">📜 삼국지 연표</button></div>' : '') +
      '<div class="wx-lpane" data-p="msg">' +
      '<div class="wx-lookup-list"></div>' +
      '<form class="wx-lookup-form"><input class="wx-sinput" type="text" aria-label="찾을 용어" placeholder="예: 원본초" maxlength="20" autocomplete="off" required>' +
      '<button type="submit" class="wx-sbtn">검색</button></form>' +
      '<div class="wx-lookup-result" role="status"></div>' +
      '<button type="button" class="wx-sbtn wx-analyze">✨ 이 메시지에서 새 용어 찾기 (모델 사용)</button></div>' +
      (tabs ? tlPane : ''), 'lookup');
    sheet.style.setProperty('--wx-cat', '#b5473a');
    sheet.dataset.term = '';
    if (tabs) {
      let drawn = false;
      const pick = p => {
        sheet.querySelectorAll('.wx-ltabs [data-p]').forEach(b => b.classList.toggle('on', b.dataset.p === p));
        sheet.querySelectorAll('.wx-lpane').forEach(x => { x.hidden = x.dataset.p !== p; });
        if (p === 'tl' && !drawn) { drawn = true; renderTimeline(sheet.querySelector('.wx-tl'), at); }
      };
      sheet.querySelector('.wx-ltabs').onclick = e => { const b = e.target.closest('[data-p]'); if (b) pick(b.dataset.p); };
      pick(at != null ? 'tl' : 'msg');
    }
    const list = sheet.querySelector('.wx-lookup-list');
    const form = sheet.querySelector('.wx-lookup-form');
    const input = form.querySelector('input');
    const submit = form.querySelector('button');
    const result = sheet.querySelector('.wx-lookup-result');
    const analyze = sheet.querySelector('.wx-analyze');
    const display = k => {
      result.innerHTML = `<div class="wx-rcard" style="--wx-cat:${catColor(ALL[k][0])}">${termHtml(k, ALL[k], COMMON.has(k) && !mine[k] && !extra[k] ? '일반 단어와 같은 표기라 문맥에 따라 이 뜻이 아닐 수 있음.' : '')}</div>`;
    };
    const refreshList = () => {
      const keys = new Set([...message.querySelectorAll('.wx[data-k], .wx-ambiguous[data-k]')].map(span => span.dataset.k));
      list.replaceChildren();
      if (!keys.size) {
        const empty = document.createElement('small');
        empty.textContent = '이 메시지에 표시된 용어가 없습니다.';
        list.append(empty);
      }
      for (const k of keys) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'wx-sbtn wx-chipbtn';
        button.style.setProperty('--wx-cat', catColor(ALL[k]?.[0]));
        button.textContent = k;
        button.onclick = () => { if (ALL[k]) display(k); };
        list.append(button);
      }
    };
    refreshList();
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!CFG.ON || submit.disabled) return;
      const typed = input.value.trim().replace(/\s+/g, ' ');
      if (tabs && /^\d{2,3}(?:년)?(?:[.\/-]?\d{1,2}월?)?$/.test(typed.replace(/\s+/g, ''))) { // 연도는 연표 탭에서 찾는다
        sheet.querySelector('.wx-ltabs [data-p="tl"]').click();
        const qi = sheet.querySelector('.wx-tlq');
        qi.value = typed;
        searchTimeline(qi.closest('.wx-lpane'), typed);
        return;
      }
      const core = coreTerm(typed);
      let k = core.k;
      if (core.known) { display(k); return; } // 등록된 말은 한 글자(糴)여도 바로 보여 준다
      if (k.length < 2) { result.textContent = '용어를 2글자 이상 입력해 주세요.'; return; }
      result.classList.remove('wx-err');
      const copy = message.cloneNode(true);
      copy.querySelectorAll('.wx-lookup,.wx-n,.wx-fn').forEach(el => el.remove());
      const text = copy.textContent;
      const at = text.indexOf(k);
      const around = at < 0 ? text.slice(-1200) : text.slice(Math.max(0, at - 550), at + k.length + 550);
      const conn = await ensureConn({ title: '직접 검색', what: '낱말과 앞뒤 글을 보냅니다.' });
      if (!conn.ok) { result.textContent = '취소했어요.'; return; }
      submit.disabled = true;
      result.textContent = k + ' 해석 중… (' + connLabel(conn.profile) + ')';
      try {
        const prompt = '문맥: ' + around + '\n\n사용자가 고른 말: ' + core.clean +
          '\n\n고른 말에 조사나 다른 말이 붙어 있으면 핵심 용어만 떼어 풀이해라.\nJSON만: ' + CORE_ASK;
        const data = await askJson(prompt, '{', '}', { maxTokens: 4000, profile: conn.profile });
        if (!dictionaryText(data.m)) throw new Error('응답 형식 오류');
        k = pickCore(data, k, core.clean);
        addExtra(k, data);
        rebuild();
        run();
        refreshList();
        if (ALL[k]) display(k);
        else result.textContent = '💡 ' + dictionaryText(data.m) + (dictionaryText(data.n) ? ' · ' + dictionaryText(data.n) : '');
      } catch (err) {
        result.textContent = '해석 실패 · ' + failReason(err);
        result.classList.add('wx-err');
        result.insertAdjacentHTML('beforeend', `<button type="button" class="wx-sbtn wx-editbtn wx-editwide" data-k="${H(k)}"><i class="fa-solid fa-pen-to-square"></i> 뜻을 직접 적어서 저장</button>`);
      } finally {
        submit.disabled = false;
      }
    });
    analyze.addEventListener('click', async () => {
      const id = message.closest('.mes[mesid]')?.getAttribute('mesid');
      if (id == null) return;
      analyze.disabled = true;
      result.textContent = '모델로 새 용어를 찾는 중…';
      const status = await scan(Number(id), true);
      analyze.disabled = false;
      result.textContent = status;
    });
  }
  // ── 글자를 골라 뜻 보기·문장 풀이 ──
  // 글자를 드래그(폰은 길게 눌러 선택)하면 선택 옆에 '俠 뜻 보기' 버튼을 띄운다.
  // 기본은 채팅 로그와 이 확장의 창(풀이 창·형세도)에서만. 설정에서 ‘채팅 밖에서도’를 켜면 원작처럼
  // 요약 창·다른 확장 창·입력칸(textarea)에서도 뜬다.
  const SEL_SCOPE = '#chat, #tm-panel, #tm-atlas, .tm-pop';
  const selBtn = document.createElement('button');
  selBtn.type = 'button';
  selBtn.className = 'wx-selbtn';
  selBtn.innerHTML = '<b>俠</b> 뜻 보기';
  selBtn.hidden = true;
  document.body.append(selBtn);
  let selInfo = null;
  const WORD_MAX = 20, SENT_MAX = 1500; // 20자까지는 단어 뜻, 그보다 길면 문장·문단 풀이
  const readSelection = () => {
    const a = document.activeElement;
    const anywhere = CFG.SELECT_ALL === true;
    if (anywhere && a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && /^(text|search)$/i.test(a.type))) && !sheet.contains(a) && !a.closest('.wx-set')) {
      const s0 = a.selectionStart, s1 = a.selectionEnd, v = a.value || '';
      // 입력칸에 선택된 글자가 있을 때만 입력칸 기준 (채팅 입력칸은 늘 커서만 있으므로 아래 화면 선택으로 넘어감)
      if (s0 != null && s1 > s0) return { text: v.slice(s0, s1), context: v.slice(Math.max(0, s0 - 550), s1 + 550), rect: a.getBoundingClientRect(), field: true };
    }
    const sel = window.getSelection();
    // 이 화면에 고른 글이 없으면, 본문에 끼워진 화면(선택지·상태 화면의 iframe) 안에서 고른 글을 본다
    if (!sel || sel.isCollapsed || !sel.rangeCount) return readFrameSelection(anywhere);
    const range = sel.getRangeAt(0);
    const node = range.commonAncestorContainer;
    const el = node.nodeType === 1 ? node : node.parentElement;
    if (!el || sheet.contains(el) || el.closest('.wx-set, .wx-selbtn')) return null;
    if (!anywhere && !el.closest(SEL_SCOPE)) return null;
    const block = el.closest('p, li, td, blockquote, .mes_text') || el.closest('div') || el;
    const full = block.textContent || '';
    let text = sel.toString();
    // 각주 방식에서는 고른 범위에 각주 번호 ‘(4)’나 대사 번호가 끼어든다. 본문 글자만 남긴다
    try {
      const frag = range.cloneContents();
      if (frag.querySelector('.wx-n, .tm-un, .wx-fn')) {
        frag.querySelectorAll('.wx-n, .tm-un, .wx-fn').forEach(x => x.remove());
        frag.querySelectorAll('p, li, blockquote, br, div').forEach(x => x.after('\n'));
        text = frag.textContent || text;
      }
    } catch {}
    const at = full.indexOf(text);
    const context = at < 0 ? full.slice(0, 1200) : full.slice(Math.max(0, at - 550), at + text.length + 550);
    const rects = range.getClientRects();
    // 채팅 메시지 안에서 고른 글이면 그 메시지 번호를 함께 기억한다 (추가 해설이 그 메시지의 원문 전체를 읽음)
    const mes = el.closest('#chat .mes[mesid]')?.getAttribute('mesid') ?? null;
    return { text, context, mes, el, range: range.cloneRange(), rect: rects.length ? rects[rects.length - 1] : range.getBoundingClientRect() };
  };
  /* 선택지·상태 화면처럼 다른 확장이 메시지 안에 따로 끼워 넣은 화면(iframe)은 문서가 달라서, 그 안에서 고른 글은
     이 화면의 선택으로 잡히지 않는다. 같은 출처의 iframe이면 그 문서에도 귀를 달아 고른 글을 읽는다. */
  let frameSel = null; // 마지막으로 글을 고른 iframe
  const dropFrameSelection = f => { try { const s = f && f.contentWindow && f.contentWindow.getSelection(); if (s && s.rangeCount) s.removeAllRanges(); } catch {} };
  function hookFrame(f) {
    try {
      const d = f.contentDocument;
      if (!d || d._wxSel) return;
      d._wxSel = true;
      const on = () => {
        frameSel = f;
        // 끼워진 화면에서 새로 글을 골랐으면 바깥 화면에 남아 있던 선택은 푼다(둘 가운데 방금 고른 쪽을 읽는다)
        try { const s = f.contentWindow.getSelection(); if (s && !s.isCollapsed) dropSelection(); } catch {}
        queueSel();
      };
      d.addEventListener('selectionchange', on);
      d.addEventListener('mouseup', on, true);
      d.addEventListener('touchend', on, true);
    } catch {} // 다른 출처의 iframe은 읽을 수 없다
  }
  function hookFrames(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('iframe').forEach(f => {
      if (!f._wxLoad) { f._wxLoad = true; f.addEventListener('load', () => hookFrame(f)); }
      hookFrame(f);
    });
  }
  const readFrameSelection = anywhere => {
    const f = frameSel;
    if (!f || !f.isConnected) return null;
    if (!anywhere && !f.closest(SEL_SCOPE)) return null;
    try {
      const s = f.contentWindow.getSelection();
      if (!s || s.isCollapsed || !s.rangeCount) return null;
      const range = s.getRangeAt(0), node = range.commonAncestorContainer;
      const el = node.nodeType === 1 ? node : node.parentElement;
      if (!el) return null;
      const block = el.closest('p, li, td, blockquote, div, section, article') || f.contentDocument.body;
      const full = (block.textContent || '').replace(/\s+/g, ' ').trim(), text = s.toString();
      const at = full.indexOf(text);
      const context = at < 0 ? full.slice(0, 1200) : full.slice(Math.max(0, at - 550), at + text.length + 550);
      // iframe 안의 좌표를 바깥 화면의 좌표로 옮긴다
      const rects = range.getClientRects(), r = rects.length ? rects[rects.length - 1] : range.getBoundingClientRect();
      const fr = f.getBoundingClientRect(), dx = fr.left + f.clientLeft, dy = fr.top + f.clientTop;
      const inY = v => Math.max(fr.top, Math.min(fr.bottom, v)), inX = v => Math.max(fr.left, Math.min(fr.right, v));
      const rect = { left: inX(r.left + dx), right: inX(r.right + dx), top: inY(r.top + dy), bottom: inY(r.bottom + dy) };
      const mes = f.closest('#chat .mes[mesid]')?.getAttribute('mesid') ?? null;
      // 선택지 한 칸은 ‘번호·꼬리표·글’이 형제로 나뉘어 있곤 하다. 원문 줄을 찾을 때는 그 칸 전체의 글을 쓴다
      const up = block.parentElement, rowText = up && up !== f.contentDocument.body ? (up.textContent || '').replace(/\s+/g, ' ').trim() : '';
      // ftext: 그 칸 전체의 글. 선택지 칸인지 상태창 칸인지를 원문과 견주어 가리는 데 쓴다
      const ftext = (f.contentDocument.body.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 4000);
      // block: 고른 글이 든 가장 안쪽 칸의 글. row: 그 칸을 감싼 줄의 글(번호·꼬리표가 형제로 나뉜 선택지 칸에 쓴다. 상태창에서는 여러 칸이 한데 묶여 있을 수 있다)
      return { text, context, mes, el: f, range: null, frame: f, block: full, row: rowText && rowText.length <= 600 ? rowText : '', ftext, rect };
    } catch { return null; }
  };
  /** 고른 글이 열려 있는 창(풀이 창·형세도·뜻 카드·확인창)에 가려져 있는가. 가려진 선택에는 단추를 띄우지 않는다 */
  const coveredByOverlay = info => {
    if (info.field || !info.el) return false;
    const x = info.rect.right, y = info.rect.bottom;
    return [...document.querySelectorAll('#tm-atlas.show, #tm-panel.show, #wx-sheet.show, #tm-ask')].some(o => {
      if (o.contains(info.el)) return false;
      const r = o.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    });
  };
  /** 화면에 남은 선택(폰의 파란 손잡이)을 푼다. 풀이 창이 열린 뒤에도 남아 창을 가리는 일을 막는다 */
  const dropSelection = () => { try { const s = window.getSelection(); if (s && s.rangeCount) s.removeAllRanges(); } catch {} };
  const placeSelBtn = () => {
    const info = CFG.ON && CFG.SELECT !== false ? readSelection() : null;
    const t = info ? info.text.trim().replace(/\s+/g, ' ') : '';
    if (!t || t.length < 2 || t.length > SENT_MAX || !/[가-힣㐀-鿿]/.test(t) || coveredByOverlay(info)) { selBtn.hidden = true; selInfo = null; return; }
    // 채팅 메시지 안에서 골랐으면 그 자리에 대응하는 원문(대사·문단)을 함께 찾아 둔다. 낱말인지 문장인지는 글자 수가 아니라 생김새로 가른다
    let sel = null;
    if (SAMUI && info.range && info.mes != null) { try { sel = SAMUI.selectionInfo(info.range); } catch (err) { console.warn('[무협 용어 사전] 선택 범위의 원문 찾기 실패', err); } }
    else if (SAMUI && info.frame && info.mes != null) sel = SAMUI.frameSelection(Number(info.mes), t, info.block, info.ftext, info.row);
    const kind = SAMUI ? SAMUI.selectionKind(t, sel) : (t.length > WORD_MAX ? 'sentence' : 'word');
    selInfo = { ...info, text: t, sel, kind };
    const sentence = kind === 'sentence';
    if (selBtn.dataset.kind !== (sentence ? 's' : 'w')) {
      selBtn.dataset.kind = sentence ? 's' : 'w';
      selBtn.innerHTML = '<b>俠</b> ' + (sentence ? (t.length > 120 ? '문단 풀이' : '문장 풀이') : '뜻 보기');
    } else if (sentence) selBtn.lastChild.textContent = ' ' + (t.length > 120 ? '문단 풀이' : '문장 풀이');
    selBtn.hidden = false;
    // 화면 배율(CSS zoom·글자 배율)이 걸려 있으면 단추에 적는 px와 화면에 실제로 놓이는 자리가 그 배율만큼 어긋난다.
    // 고른 글의 자리(info.rect)와 보이는 영역은 화면 좌표이므로, 단추도 화면 좌표로 자리를 잡은 뒤 배율로 나눠 적는다
    const br = selBtn.getBoundingClientRect(), ow = selBtn.offsetWidth || 96;
    const k = br.width > 0 && ow > 0 ? br.width / ow : 1;
    const r = info.rect, bw = br.width || ow, bh = br.height || selBtn.offsetHeight || 34;
    let x = info.field ? r.right - bw - 10 : r.right - bw / 2;
    let y = info.field ? r.top + 10 : r.bottom + 10;
    // 화면을 확대해 쓰는 경우에는 창 크기보다 실제로 보이는 영역이 작다. 그 안에 들어오게 놓는다
    const de = document.documentElement, vv = window.visualViewport;
    const vw = Math.min(window.innerWidth, de.clientWidth || Infinity, (vv && vv.width) || Infinity);
    const vh = Math.min(window.innerHeight, de.clientHeight || Infinity, (vv && vv.height) || Infinity);
    x = Math.max(8, Math.min(vw - bw - 8, x));
    if (y + bh > vh - 8) y = r.top - bh - 10;
    y = Math.max(8, Math.min(vh - bh - 8, y));
    selBtn.style.left = (x / k) + 'px';
    selBtn.style.top = (y / k) + 'px';
  };
  let selTimer = null;
  const queueSel = () => { clearTimeout(selTimer); selTimer = setTimeout(placeSelBtn, 220); };
  document.addEventListener('selectionchange', queueSel);
  document.addEventListener('select', queueSel, true);
  document.addEventListener('mouseup', queueSel, true);
  document.addEventListener('touchend', queueSel, true);
  window.addEventListener('scroll', () => { if (!selBtn.hidden) placeSelBtn(); }, true);
  // 끼워진 화면에서 글을 고른 뒤 바깥을 누르면 그 선택은 끝난 것으로 본다(단추가 계속 따라다니지 않게)
  document.addEventListener('pointerdown', e => { if (frameSel && !selBtn.contains(e.target)) { dropFrameSelection(frameSel); frameSel = null; } }, true);
  // 끼워진 화면을 누르면 바깥 창은 초점을 잃는다. 그때 아직 귀를 달지 못한 화면(늦게 그려진 것)이 있으면 단다
  window.addEventListener('blur', () => { try { hookFrames(document.getElementById('chat')); } catch {} });
  // 버튼을 눌러도 선택·입력칸 포커스가 풀리지 않게
  selBtn.addEventListener('mousedown', e => e.preventDefault());
  selBtn.addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    const info = selInfo;
    selBtn.hidden = true; selInfo = null;
    if (!info) return;
    // 고른 글은 이미 읽어 두었으니 화면의 선택은 푼다(남겨 두면 폰에서 손잡이와 이 단추가 풀이 창 위에 다시 뜬다)
    if (!info.field) dropSelection();
    if (info.frame) { dropFrameSelection(info.frame); frameSel = null; }
    if (info.kind === 'sentence') openSentence(info.text, info.context, info.mes, info.sel);
    else lookupWord(info.text, info.sel, info.context);
  });
  // 문장(짧은 대사 포함): 채팅 메시지 안이면 대목 창(쉬운 풀이 → 추가 해설 → 책략 분석)으로, 그 밖의 글이면 고른 글만 푼다
  const openSentence = (text, context, mes, sel) => {
    hideSheet();
    if (SAMUI && sel && sel.id != null && SAMUI.openPassage(sel.id, text, 'para', sel)) return;
    explainSentence(text, context, mes);
  };
  // 문장·문단 풀이: 쉬운 말로 풀어 주고, 글 속 어려운 말은 골라서 단어장에 넣을 수 있게
  // 기본 풀이는 고른 대목만 모델에 보낸다. 장면 전체를 읽는 풀이는 결과 아래의 ‘추가 해설’ 버튼으로 따로 부른다.
  async function explainSentence(raw, context, mes = null) {
    const text = String(raw || '').trim();
    const para = text.length > 120;
    const conn = await ensureConn({ title: para ? '문단 풀이' : '문장 풀이', what: '고른 글만 보냅니다.' });
    if (!conn.ok) { cancelNote(); return; }
    termContext = String(context || ''); termMessage = null;
    showSheet(`<div class="wx-head"><span class="wx-term">${para ? '문단 풀이' : '문장 풀이'}</span></div>` +
      `<div class="wx-sq" title="눌러서 펼치기">${H(text)}</div><div class="wx-lookup-result" role="status">모델이 쉬운 말로 풀어 쓰는 중…</div>`, 'lookup');
    sheet.style.setProperty('--wx-cat', '#b5473a');
    sheet.dataset.term = '';
    const quote = sheet.querySelector('.wx-sq');
    quote.onclick = () => quote.classList.toggle('open');
    const result = sheet.querySelector('.wx-lookup-result');
    try {
      // 사전에 있는 말은 뜻을 함께 넘겨(로컬 자료) 모델이 엉뚱하게 풀지 않게 한다. 앞뒤 문맥은 보내지 않는다.
      const flat0 = text.replace(/\s+/g, '');
      const known = Object.keys(ALL).filter(k => k.length >= 2 && !COMMON.has(k) && !lookupOnly.has(k) && flat0.includes(k.replace(/\s+/g, ''))).sort((a, b) => b.length - a.length).slice(0, 8)
        .map(k => `- ${k}${ALL[k][1] ? `(${ALL[k][1]})` : ''}: ${ALL[k][2]}`).join('\n');
      const prompt = (known ? '참고 사전:\n' + known + '\n\n' : '') + '사용자가 고른 글: ' + text +
        '\n\n고른 글만을 어린 독자도 이해할 수 있는 쉬운 한국어로 다시 써라. 고른 글에 없는 앞뒤 사정은 지어내지 않는다. ' +
        '대사라면 누가 누구에게 무엇을 요구하거나 불평하는지 그대로 살리고, 말하는 사람의 처지를 다른 것으로 바꾸지 않는다(예: 군사들을 먹일 군량 걱정을 자기 가족의 생계 걱정으로 바꾸면 안 됨). ' +
        '비유·관용 표현·옛말·고사·관직 이름은 풀어서 쓴다. 인물의 자·별호는 본명을 함께 쓴다. ' +
        (para ? '문단이면 흐름을 빠뜨리지 않고 3~6문장으로.' : '한 문장이면 1~2문장으로.') + ' 풀이(x)는 읽기 쉬운 평서문(~다)으로 쓴다.' +
        '\n그리고 글 속 무협·삼국지·선협 용어나 어려운 말을 최대 6개 뽑아라(글에 나온 표기 그대로, 쉬운 일상어 제외).' +
        '\nJSON만: {"x":"쉬운 풀이","t":[{"k":"글에 나온 그대로","c":"분류","m":"짧은 뜻"}]}';
      const data = await askJson(prompt, '{', '}', { maxTokens: 6000, text: true, profile: conn.profile });
      const x = typeof data?.x === 'string' ? data.x.trim() : '';
      if (!x) throw new Error('응답 형식 오류');
      if (!sheet.contains(result)) return;
      const flat = text.replace(/\s+/g, '');
      const seen = new Set();
      const terms = (Array.isArray(data.t) ? data.t : []).map(o => {
        const k = typeof o?.k === 'string' ? cleanPick(o.k).replace(/\s+/g, '') : '';
        if (k.length < 2 || k.length > 20 || seen.has(k) || !flat.includes(k)) return null;
        seen.add(k);
        return { k, c: CATS.includes(o.c) ? o.c : '강호', m: dictionaryText(o.m) };
      }).filter(o => o && (ALL[o.k] || o.m)).slice(0, 6);
      result.classList.add('wx-sx');
      result.textContent = x;
      // 추가 해설: 이 대목이 들어 있는 메시지의 원문 전체를 읽고 인물별 해설·질문과 답을 보여 준다 (누를 때만 모델 호출)
      if (SAMUI && mes != null) {
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'wx-sbtn wx-more';
        more.dataset.mes = String(mes);
        more.dataset.text = text;
        more.innerHTML = '<i class="fa-solid fa-book-open-reader"></i> 추가 해설';
        sheet.append(more);
      }
      if (terms.length) {
        const box = document.createElement('div');
        box.innerHTML = '<div class="wx-slab">어려운 말</div>' + terms.map(o => {
          const row = ALL[o.k];
          const c = row ? row[0] : o.c, m = row ? row[2] : o.m;
          return `<div class="wx-sterm" style="--c:${catColor(c)}"><b>${H(o.k)}</b><span>${H(m)}</span>` +
            (row ? '<em>사전에 있음</em>' : `<button type="button" class="wx-sadd" data-k="${H(o.k)}" data-c="${H(o.c)}" data-m="${H(o.m)}">＋ 단어장</button>`) + '</div>';
        }).join('');
        result.after(box);
        box.onclick = e => {
          const b = e.target.closest('.wx-sadd');
          if (!b || b.disabled) return;
          if (addExtra(b.dataset.k, { c: b.dataset.c, m: b.dataset.m, n: '' })) { rebuild(); run(); }
          b.disabled = true; b.textContent = '✓ 넣음';
        };
      }
    } catch (err) {
      if (sheet.contains(result)) {
        result.textContent = '풀이 실패 · ' + failReason(err); result.classList.add('wx-err');
        tokRow(result, err, () => explainSentence(raw, context, mes));
      }
    }
  }

  // '회음이라는 → 회음: 따옴표·문장부호를 걷고, 끝에 붙은 조사를 떼어 사전에 있는 말을 찾는다
  const JOSA_TAIL = /(이라는|이라고|이라면|이라서|이란|이라|라는|라고|란|에서는|에서도|에서|에게서|에게|한테|으로는|으로|로는|로|까지|부터|처럼|보다|이며|이고|이나|이든|에는|에도|에|의|을|를|이|가|은|는|와|과|도|만|랑|이랑|하고)$/;
  const cleanPick = raw => String(raw || '').replace(/['"“”‘’「」『』《》〈〉()（）\[\]<>.,!?…·:;~]/g, ' ').trim().replace(/\s+/g, ' ');
  const coreTerm = raw => {
    // 사전에 적힌 표제어 그대로(괄호가 든 ‘적(곡물 매입)’, 가운뎃점이 든 ‘제·노’)나 등록된 한 글자 표기(糴)는
    // 다듬기 전에 먼저 찾는다. 다듬으면 괄호가 빠져 다른 말이 되거나 사전에 없는 말로 보여 모델을 부르게 된다
    const whole = String(raw || '').trim().replace(/\s+/g, ' ');
    // (한 글자는 한자일 때만: 한글 한 글자 ‘적’은 뜻이 너무 많아 등록된 말로 단정하지 않는다)
    if (whole.length >= 2 || /^[㐀-鿿]$/.test(whole)) {
      if (ALL[whole]) return { k: whole, known: true, clean: whole };
      if (SAM && CFG.SAM) {
        const ks = SAM.lex.koForms.get(whole) || SAM.lex.hanIndex.get(whole) || SAM.lex.hanIndex.get(SAM.data.simp(whole));
        const k = ks && ks.find(x => ALL[x]);
        if (k) return { k, known: true, clean: whole, via: whole };
        // 한자 한 글자(糴·籴·州)는 본문 표시용 색인에는 없으므로(한 글자는 오인이 많아 뺌) 표제어의 한자 표기에서 직접 찾는다
        if (whole.length === 1) {
          const s1 = SAM.data.simp(whole);
          for (const [key, hs] of SAM.lex.hanOf) if (ALL[key] && (hs.has(whole) || hs.has(s1))) return { k: key, known: true, clean: whole, via: whole };
        }
      }
    }
    const clean = cleanPick(raw);
    const tries = [clean, clean.replace(/\s+/g, '')];
    clean.split(' ').forEach(w => { tries.push(w); let x = w; for (let i = 0; i < 2 && JOSA_TAIL.test(x); i++) { x = x.replace(JOSA_TAIL, ''); tries.push(x); } });
    const hit = tries.find(t => t.length >= 2 && ALL[t]);
    if (hit) return { k: hit, known: true, clean };
    // 삼국지 자료집에 등록된 다른 표기(별칭·한자·간체자)로 적었으면 그 표제어를 찾는다. 모델을 부르지 않는다
    if (SAM && CFG.SAM) {
      for (const t of tries) {
        if (t.length < 2) continue;
        const ks = SAM.lex.koForms.get(t) || SAM.lex.hanIndex.get(t) || SAM.lex.hanIndex.get(SAM.data.simp(t));
        const k = ks && ks.find(x => ALL[x]);
        if (k) return { k, known: true, clean, via: t };
      }
    }
    // 사전에 없으면 조사만 뗀 말을 우선 후보로 (모델이 더 정확한 핵심어를 돌려주면 그걸 쓴다)
    // 따로 떨어진 조사('란커인' 은)는 버리고, 마지막 낱말 끝 조사를 뗀다
    const words = clean.split(' ').filter(w => !new RegExp('^(?:' + JOSA_TAIL.source.slice(1, -2) + ')$').test(w));
    if (words.length) words[words.length - 1] = words[words.length - 1].replace(JOSA_TAIL, '') || words[words.length - 1];
    const guess = words.join('');
    return { k: guess.length >= 2 ? guess : clean.replace(/\s+/g, ''), known: false, clean };
  };
  // 모델이 돌려준 핵심어가 고른 글자 안에 실제로 있을 때만 쓴다
  const pickCore = (data, guess, clean) => {
    const c = typeof data?.k === 'string' ? cleanPick(data.k).replace(/\s+/g, '') : '';
    return c.length >= 2 && c.length <= 20 && clean.replace(/\s+/g, '').includes(c) ? c : guess;
  };
  const CORE_ASK = '{"k":"고른 말에서 조사·따옴표를 뺀 핵심 용어(원문 표기 그대로)","c":"분류","m":"뜻 1~2문장","n":"각주(선택)"}';
  const commonCaution = key => (COMMON.has(key) && !mine[key] && !extra[key]) ? '일반 단어와 같은 표기라 문맥에 따라 이 뜻이 아닐 수 있음.' : '';
  const WHY_TEXT = {
    both: '원문에 이 표기의 후보가 여럿 나와, 이 자리의 뜻은 문맥으로 확인해야 함.',
    order: '같은 표기가 이 대목에 여러 번 나와, 원문에 나온 순서대로 뜻을 골랐어요. 다른 뜻은 아래에서 볼 수 있어요.',
    none: '원문에서 이 말의 한자를 찾지 못해 후보를 모두 보여 줌.',
    nohan: '원문에 한자가 없어 표기만으로는 뜻을 가릴 수 없음.',
  };
  // 같은 범위의 원문에 꺼 둔 사전의 같은 표기(官道)도 함께 나올 때 덧붙이는 말
  const rivalNote = keys => {
    const hs = (keys || []).map(k => [...((SAM && SAM.lex.hanOf.get(k)) || [])][0]).filter(Boolean);
    return hs.length ? `이 대목의 원문에는 같은 표기의 다른 말 ‘${hs.join('·')}’(지금 꺼 둔 사전의 말)도 나와요.` : '';
  };
  const VIA_TEXT = { paren: '옆에 함께 적힌 한자로 뜻을 골랐어요.', quote: '이 대사의 원문에서 한자를 확인했어요.', narr: '이 문단 원문의 지문에서 한자를 확인했어요.', para: '이 문단의 원문에서 한자를 확인했어요.', full: '이 메시지의 원문에서 한자를 확인했어요.' };
  const altsHtml = alts => (alts.length ? '<div class="wx-alts"><b>같은 표기의 다른 말</b>' + alts.map(k => `<button type="button" class="wx-altbtn" data-k="${H(k)}">${H(k)}${ALL[k][1] ? ' ' + H(ALL[k][1]) : ''}<small>${H(ALL[k][2])}</small></button>`).join('') + '</div>' : '');
  let wordPick = null; // 지금 뜻 보기 창이 다루는 드래그 선택 (문장으로 바꿔 보기·모델로 뜻 찾기에 씀)
  const sentenceBtn = () => (wordPick && wordPick.sel && wordPick.sel.id != null && cleanPick(wordPick.text).split(' ').length >= 2
    ? '<button type="button" class="wx-sbtn wx-assent"><i class="fa-solid fa-align-left"></i> 이 대목을 문장으로 풀기</button>' : '');
  /** 드래그로 고른 낱말의 뜻. 본문을 눌렀을 때와 같은 방법으로 가린다: 옆에 적힌 한자 → 그 대사의 원문 → 그 문단의 원문 → 메시지 원문 */
  function lookupWord(raw, sel = null, context = '') {
    const text = String(raw || '').trim();
    termContext = String(context || text);
    termMessage = sel && sel.id != null ? document.querySelector(`#chat .mes[mesid="${Number(sel.id)}"] .mes_text`) : null;
    wordPick = { text, sel, context: termContext };
    const core = coreTerm(text);
    if (SAM && CFG.SAM) {
      const tries = [core.clean, core.clean.replace(/\s+/g, '')];
      core.clean.split(' ').forEach(w => { tries.push(w); let x = w; for (let i = 0; i < 2 && JOSA_TAIL.test(x); i++) { x = x.replace(JOSA_TAIL, ''); tries.push(x); } });
      for (const form of tries) {
        if (form.length < 2 || (src0(form) && src0(form) !== D[form])) continue; // 내 용어·학습 용어로 직접 넣은 말은 그 뜻을 따른다
        const forms = SAM.lex.koForms.get(form) || [];
        const cands = forms.filter(k => ALL[k]);
        if (!cands.length) continue;
        // 표기는 같지만 꺼 둔 사전에만 있는 말(삼국지만 켰을 때의 官道). 원문 한자가 그쪽이면 그 뜻을 보여 준다
        const rivals = forms.filter(k => !ALL[k]);
        // 후보가 하나뿐이고 일상어와 겹치지도 않는 표기는 가릴 것이 없다
        if (cands.length === 1 && cands[0] === form && !COMMON.has(form) && !lookupOnly.has(form) && !rivals.length) {
          show(form, ALL[form], '', true);
          sheet.insertAdjacentHTML('beforeend', sentenceBtn());
          return;
        }
        const at = text.indexOf(form);
        const tail = (at >= 0 ? text.slice(at + form.length) : '') + ((sel && sel.after) || '');
        // 대사 안에서 골랐으면 그 대사의 원문, 지문에서 골랐으면 그 문단 원문의 지문 부분을 먼저 본다
        // koQuote·koPara: 그 대사·문단의 번역문에서 이 낱말이 놓인 자리(같은 표기가 여러 번 나오면 원문의 순서와 맞춘다)
        const shift = k => (k ? { text: k.text, at: k.at + Math.max(0, at) } : null);
        const ev = sel ? { han: sel.han, quote: sel.quote || sel.narr || '', para: sel.para, full: sel.full, koQuote: sel.quote ? shift(sel.koQ) : null, koPara: shift(sel.koL) } : null;
        const picked = SAM.data.resolveForm(SAM.lex, form, cands, ev, tail, { rivals });
        if (picked && picked.rival) {
          // 이 자리의 원문 한자는 꺼 둔 사전의 말이다: 켜 둔 후보의 뜻으로 단정하지 않고 그 말을 보여 준다
          const rk = picked.rival, row = src0(rk), han = [...(SAM.lex.hanOf.get(rk) || [])][0] || '';
          const where = picked.via === 'quote' && sel && sel.quote ? '이 대사' : picked.via === 'paren' ? '옆에 적힌 한자' : picked.via === 'full' ? '이 메시지' : '이 대목';
          const head = picked.via === 'paren' ? `옆에 적힌 한자가 ‘${han}’예요.` : `${where}의 원문은 ‘${han}’예요.`;
          const order = picked.why === 'order' ? ' 같은 표기가 여러 번 나와 원문에 나온 순서로 가렸어요.' : '';
          if (row) show(rk, row, `${head}${order} 지금 꺼 둔 ‘${row[0]}’ 분류의 말이라 본문에는 표시하지 않아요.`, false);
          else {
            showSheet(`<div class="wx-head"><span class="wx-term">${H(form)}</span><span class="wx-hanja">${H(han)}</span></div><div class="wx-caution">${H(head + order)} 켜 둔 사전에는 이 한자의 풀이가 없어요. 아래 후보와는 다른 말일 수 있어요.</div>`, 'term');
            sheet.dataset.term = '';
          }
          sheet.insertAdjacentHTML('beforeend', altsHtml(cands) + sentenceBtn());
          return;
        }
        const key = picked ? picked.key : cands[0];
        const others = (picked ? picked.others : cands.slice(1)).filter(k => ALL[k]);
        const why = picked ? (picked.why || '') : 'none';
        let via = picked && picked.sure ? (picked.via || (/^\s*[(（\[]\s*[㐀-鿿]{1,8}\s*[)）\]]/.test(tail) ? 'paren' : '')) : (picked && picked.via) || '';
        if (via === 'quote' && sel && !sel.quote) via = 'narr';
        show(key, ALL[key], [WHY_TEXT[why] || commonCaution(key), rivalNote(picked && picked.rivals)].filter(Boolean).join(' '), true);
        sheet.insertAdjacentHTML('beforeend', (via && VIA_TEXT[via] && !WHY_TEXT[why] ? `<div class="wx-via"><i class="fa-solid fa-language"></i> ${VIA_TEXT[via]}</div>` : '') + altsHtml(others) + sentenceBtn());
        return;
      }
    }
    if (core.known) {
      show(core.k, ALL[core.k], commonCaution(core.k));
      sheet.insertAdjacentHTML('beforeend', sentenceBtn());
      return;
    }
    // 사전에 없는 말: 바로 모델을 부르지 않는다. 원할 때 눌러서 찾는다
    const k = core.k;
    showSheet(`<div class="wx-head"><span class="wx-term">${H(k)}</span><span class="wx-sub">사전에 없는 말</span></div>` +
      `<div class="wx-lookup-result" role="status">내장 사전과 단어장에 없는 말이에요. 뜻이 궁금하면 아래 버튼으로 찾을 수 있어요.</div>` +
      `<button type="button" class="wx-sbtn wx-askword"><i class="fa-solid fa-wand-magic-sparkles"></i> 모델로 뜻 찾기</button>` +
      `<div class="wx-via">누르면 ${H(connLabel(CFG.PROFILE && profiles().some(p => p.id === CFG.PROFILE) ? CFG.PROFILE : ''))}에 이 말과 앞뒤 글(최대 1,300자)을 보내요.${!CFG.PROFILE && !CFG.MAIN_OK ? ' 보내기 전에 어느 연결을 쓸지 한 번 물어봅니다.' : ''}</div>` +
      `<button type="button" class="wx-sbtn wx-editbtn wx-editwide" data-k="${H(k)}"><i class="fa-solid fa-pen-to-square"></i> 뜻을 직접 적어서 저장</button>` + sentenceBtn(), 'lookup');
    sheet.style.setProperty('--wx-cat', '#b5473a');
    sheet.dataset.term = '';
  }
  const src0 = k => (hasOwn(mine, k) ? mine[k] : hasOwn(extra, k) ? extra[k] : D[k]);
  // 사전에 없는 낱말을 모델로 찾는다 (‘모델로 뜻 찾기’를 눌렀을 때만)
  async function askWord() {
    const pick = wordPick;
    if (!pick) return;
    const core = coreTerm(pick.text);
    let k = core.k;
    const conn = await ensureConn({ title: '낱말 뜻 찾기', what: '낱말과 앞뒤 글을 보냅니다.' });
    if (!conn.ok) { cancelNote(); return; }
    showSheet(`<div class="wx-head"><span class="wx-term">${H(k)}</span><span class="wx-sub">사전에 없는 말</span></div><div class="wx-lookup-result" role="status">모델이 앞뒤 문맥을 읽고 풀이하는 중… (${H(connLabel(conn.profile))})</div>`, 'lookup');
    sheet.style.setProperty('--wx-cat', '#b5473a');
    sheet.dataset.term = '';
    const result = sheet.querySelector('.wx-lookup-result');
    try {
      const prompt = '문맥: ' + String(pick.context || '').slice(0, 1300) + '\n\n사용자가 고른 말: ' + core.clean +
        '\n\n고른 말에 조사나 다른 말이 붙어 있으면 핵심 용어만 떼어 풀이해라.\nJSON만: ' + CORE_ASK;
      const data = await askJson(prompt, '{', '}', { maxTokens: 4000, profile: conn.profile });
      if (!dictionaryText(data.m)) throw new Error('응답 형식 오류');
      if (!sheet.contains(result)) return; // 기다리는 사이 다른 창을 열었음
      k = pickCore(data, k, core.clean);
      if (ALL[k]) { show(k, ALL[k], commonCaution(k), true); return; }
      if (k.length >= 2 && k.length <= 20) { addExtra(k, data); rebuild(); run(); }
      show(k, ALL[k] || [CATS.includes(data.c) ? data.c : '강호', '', dictionaryText(data.m), dictionaryText(data.n)], '', !!ALL[k]);
      if (ALL[k]) sheet.insertAdjacentHTML('beforeend', '<div class="wx-saved"><i class="fa-solid fa-check"></i> 단어장(학습 용어)에 넣고 본문에 표시했어요</div>');
    } catch (err) {
      if (sheet.contains(result)) {
        result.textContent = '해석 실패 · ' + failReason(err);
        result.classList.add('wx-err');
        result.insertAdjacentHTML('afterend', `<button type="button" class="wx-sbtn wx-editbtn wx-editwide" data-k="${H(k)}"><i class="fa-solid fa-pen-to-square"></i> 뜻을 직접 적어서 저장</button>`);
        tokRow(result, err, () => { wordPick = pick; askWord(); });
      }
    }
  }

  // ── 삼국지 독해·형세도: 대사 각주 · 추가 해설 · 형세도 (모델 호출은 모두 위의 ask를 거친다) ──
  if (SAM) {
    try {
      SAMUI = SAM.ui.initSamguk({
        VERSION, ctx, CFG, saveCfg, H, notify, ask, parse, loose: looseJson, failReason, profiles, catColor,
        connLabel, failInfo, setMaxTokens, ensureConn, hiProfile,
        lookupWord: (text, sel) => lookupWord(text, sel, ''),
        term: k => ALL[k],
      }, SAM.data, SAM.draw, SAM.pack, SAM.lex, SAM.occupation);
    } catch (err) { console.error('[무협 용어 사전] 삼국지 독해·형세도 시작 실패', err); SAMUI = null; }
  }

  run();

  // 2) 새 답변이 오면 사전에 없는 용어를 모델이 찾아 자동 등록 (켜진 사전만 분석)
  let busy = false;
  let queuedId = null;
  let scanWarned = false;
  // manual=true: 메시지 메뉴의 [새 용어 찾기]에서 직접 실행 (자동 분석 설정과 무관). 결과 문구를 돌려준다.
  async function scan(id, manual = false) {
    if (!CFG.ON) return '사전이 꺼져 있습니다.';
    if (!manual && !CFG.AUTO_SCAN) return '';
    if (!CFG.WUXIA && !CFG.SAM && !CFG.XIAN) return '켜진 사전이 없습니다.';
    // 분석 중에 새 답변·스와이프가 오면 버리지 않고 마지막 것 하나를 이어서 분석한다
    if (busy) { if (!manual) queuedId = id; return '다른 메시지를 분석 중입니다. 잠시 후 다시 눌러 주세요.'; }
    const msg = ctx().chat[id];
    if (!msg || typeof msg.mes !== 'string' || (msg.is_user && !manual)) return '메시지를 찾을 수 없습니다.';
    // 어느 연결로 보낼지 정해져 있지 않으면: 직접 누른 분석은 먼저 묻고, 자동 분석은 부르지 않고 건너뛴다
    let conn = { ok: true, profile: CFG.PROFILE };
    if (manual) {
      conn = await ensureConn({ title: '새 용어 찾기', what: '이 메시지의 글을 보냅니다.' });
      if (!conn.ok) return '취소했어요.';
      if (busy) return '다른 메시지를 분석 중입니다. 잠시 후 다시 눌러 주세요.';
      if (ctx().chat[id] !== msg) return '메시지가 바뀌어 분석하지 않았습니다.';
    } else if (!(CFG.PROFILE ? profiles().some(p => p.id === CFG.PROFILE) : CFG.MAIN_OK)) {
      if (!scanWarned) { scanWarned = true; notify('info', '새 용어 자동 분석을 건너뛰었어요. 설정 › 모델에서 기본 프로필을 골라 주세요.'); }
      return '';
    }
    busy = true;
    let status = '';
    try {
      const original = msg.mes;
      const text = original.replace(/<[^>]*>/g, ' ').slice(0, 3000);
      const target = [
        CFG.WUXIA && '무협의 무공·경지·문파·호칭·병기',
        CFG.SAM && '삼국지의 본명·자·별칭·관직·계책·지명',
        CFG.XIAN && '선협의 경지·영기·술법·법보·단약·종문'
      ].filter(Boolean).join(', ');
      const arr = await askJson(`다음 글에서 ${target} 중 어려운 표현을 최대 12개 골라라. 삼국지가 분석 대상이면 인물의 자와 별칭, 옛 지명을 우선한다. 쉬운 일상어는 제외.\n\n${text}\n\nJSON 배열만: [{"k":"글에 나온 그대로","c":"분류","m":"뜻 1~2문장","n":"각주(선택)"}] 없으면 []`, '[', ']', { maxTokens: 6000, profile: conn.profile });
      if (!Array.isArray(arr)) throw new Error('응답 형식 오류');
      if (ctx().chat[id] !== msg || msg.mes !== original) return '메시지가 바뀌어 분석 결과를 버렸습니다.';
      const terms = new Map();
      arr.forEach(o => {
        if (!o || typeof o.k !== 'string' || !o.m || !CATS.includes(o.c) || !categoryEnabled(o.c)) return;
        const key = o.k.trim().replace(/\s+/g, ' ');
        if (key.length >= 2 && key.length <= 20 && text.includes(key) && dictionaryText(o.m) && !ALL[key] && !hasOwn(D, key) && !COMMON.has(key)) terms.set(key, o);
      });
      candidates.set(msg, { text: original, terms });
      run(document.querySelectorAll('#chat .mes[mesid="' + Number(id) + '"] .mes_text'));
      status = terms.size ? `새 용어 후보 ${terms.size}개를 보라색 점선으로 표시했습니다. 눌러서 사전에 추가하세요.` : '새로 찾은 용어가 없습니다.';
    } catch (err) {
      console.warn('[무협 용어 사전] 자동 분석 실패', err);
      status = '분석 실패 · ' + failReason(err);
    } finally {
      busy = false;
      if (queuedId !== null) { const next = queuedId; queuedId = null; scan(next); }
    }
    return status;
  }
  const { eventSource, eventTypes } = ctx();
  eventSource.on(eventTypes.CHARACTER_MESSAGE_RENDERED, id => scan(id)); // 두 번째 인자(메시지 종류)가 manual로 들어가지 않게

  const panel = `<div class="inline-drawer wx-drawer">
    <div class="inline-drawer-toggle inline-drawer-header">
      <span class="wx-brand"><span class="wx-seal">俠</span><b>무협·삼국지 사전</b><span class="wx-vpill">v${VERSION}</span><span class="wx-state" id="wx_state"></span></span>
      <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
    </div>
    <div class="inline-drawer-content"><div class="wx-set">
      <div class="wx-hero">
        <div><b>무협 용어 사전 켜기</b><small>용어 색칠 · 뜻 팝업 · 俠 용어 찾기</small></div>
        <label class="wx-sw wx-sw-lg"><input type="checkbox" id="wx_on" aria-label="무협 용어 사전 켜기"><i></i></label>
      </div>
      <div class="wx-tabs" role="tablist">
        <button type="button" role="tab" data-tab="view" class="on"><i class="fa-solid fa-eye"></i><span>표시</span></button>
        <button type="button" role="tab" data-tab="dict"><i class="fa-solid fa-book"></i><span>사전</span></button>
        <button type="button" role="tab" data-tab="words"><i class="fa-solid fa-pen-nib"></i><span>내 용어</span></button>
        <button type="button" role="tab" data-tab="sam"><i class="fa-solid fa-map"></i><span>삼국지</span></button>
        <button type="button" role="tab" data-tab="model"><i class="fa-solid fa-wand-magic-sparkles"></i><span>모델</span></button>
        <button type="button" role="tab" data-tab="backup"><i class="fa-solid fa-box-archive"></i><span>백업</span></button>
      </div>

      <section class="wx-pane on" id="wx_tab_view" data-pane="view">
        <div class="wx-lab">표시 방식</div>
        <div class="wx-modes" id="wx_mode">
          <button type="button" data-v="popup"><span class="wx-mprev"><u>내공</u>을 끌어올렸다<span class="wx-mcard">내공 · 몸 안에 쌓은 기운</span></span><b>탭하면 팝업</b></button>
          <button type="button" data-v="note"><span class="wx-mprev"><u>내공</u><sup>[1]</sup>을 끌어올렸다<span class="wx-mline">[1] 내공(內功): 몸 안에…</span></span><b>위첨자 + 각주</b></button>
        </div>
        <div class="wx-lab">용어 표시 스타일</div>
        <div class="wx-pills wx-theme" id="wx_style">
          <button type="button" data-s="line"><i class="fa-solid fa-underline"></i> 밑줄만</button>
          <button type="button" data-s="color"><i class="fa-solid fa-palette"></i> 글자색까지</button>
        </div>
        <div class="wx-lab">팝업 테마</div>
        <div class="wx-pills wx-theme" id="wx_theme">
          <button type="button" data-t="auto"><i class="fa-solid fa-circle-half-stroke"></i> 자동</button>
          <button type="button" data-t="light"><i class="fa-solid fa-sun"></i> 라이트</button>
          <button type="button" data-t="dark"><i class="fa-solid fa-moon"></i> 다크</button>
        </div>
        <div class="wx-card">
          <div class="wx-row"><div><b>글자를 골라서 뜻 보기·문장 풀이</b><small>글자를 고르면 버튼이 떠요</small></div><label class="wx-sw"><input type="checkbox" id="wx_select"><i></i></label></div>
          <div class="wx-row"><div><b>채팅 밖에서도 버튼 띄우기</b><small>요약 창·입력칸에서도</small></div><label class="wx-sw"><input type="checkbox" id="wx_selectall"><i></i></label></div>
          <div class="wx-row"><div><b>앞에 나온 용어는 옅게</b><small>이미 나온 용어는 점선만</small></div><label class="wx-sw"><input type="checkbox" id="wx_once"><i></i></label></div>
          <div class="wx-row wx-sub-row" id="wx_oncewin_row"><div><b>살펴볼 범위</b><small>더 오래전이면 다시 진하게</small></div><select class="text_pole wx-mini" id="wx_oncewin"><option value="0">채팅 전체</option><option value="20">최근 20개</option><option value="10">최근 10개</option><option value="5">최근 5개</option></select></div>
          <div class="wx-row"><div><b>일상어와 겹치는 말도 표시</b><small>소주·장비처럼 겹치는 말</small></div><label class="wx-sw"><input type="checkbox" id="wx_common"><i></i></label></div>
        </div>
        <p class="wx-tip"><i class="fa-solid fa-lightbulb"></i> 메시지 <b>⋯</b> 메뉴의 <b class="wx-hanzi">俠</b> 버튼으로 그 메시지의 용어를 모아 보고 직접 검색할 수 있어요.</p>
      </section>

      <section class="wx-pane" id="wx_tab_dict" data-pane="dict">
        <div class="wx-lab">사용할 사전</div>
        <div class="wx-card">
          <div class="wx-row"><div class="wx-dict"><span class="wx-ddot" style="--wx-cat:#e5675c"></span><div><b>무협</b><small id="wx_d1"></small></div></div><label class="wx-sw"><input type="checkbox" id="wx_wuxia"><i></i></label></div>
          <div class="wx-row"><div class="wx-dict"><span class="wx-ddot" style="--wx-cat:#d4a017"></span><div><b>삼국지</b><small id="wx_d2"></small></div></div><label class="wx-sw"><input type="checkbox" id="wx_sam"><i></i></label></div>
          <div class="wx-row wx-sub-row"><div><b>📜 삼국지 연표</b><small>연표 탭 · 팝업에 사건 연도</small></div><label class="wx-sw"><input type="checkbox" id="wx_tl"><i></i></label></div>
          <div class="wx-row"><div class="wx-dict"><span class="wx-ddot" style="--wx-cat:#a875d4"></span><div><b>선협</b><small id="wx_d3"></small></div></div><label class="wx-sw"><input type="checkbox" id="wx_xian"><i></i></label></div>
        </div>
        <div class="wx-lab">사전 찾아보기 <span class="wx-count" id="wx_dtotal"></span></div>
        <div class="wx-card wx-pad">
          <div class="wx-search"><i class="fa-solid fa-magnifying-glass"></i><input class="text_pole" id="wx_q" placeholder="용어 · 한자 · 뜻 · 분류 (예: 내공, 赤壁)"></div>
          <div class="wx-pills" id="wx_df">
            <button type="button" data-f="all" class="on">전체</button>
            <button type="button" data-f="wuxia">무협</button>
            <button type="button" data-f="sam">삼국지</button>
            <button type="button" data-f="xian">선협</button>
            <button type="button" data-f="hidden"><i class="fa-solid fa-eye-slash"></i> 숨김 <span id="wx_hcount"></span></button>
          </div>
          <small class="wx-info" id="wx_dinfo"></small>
          <div class="wx-dlist" id="wx_dlist"></div>
        </div>
      </section>

      <section class="wx-pane" id="wx_tab_words" data-pane="words">
        <div class="wx-lab">내 용어 추가 · 수정 <span class="wx-count" id="wx_mcount"></span></div>
        <div class="wx-card wx-pad wx-form">
          <div class="wx-search-row">
            <input class="text_pole" id="wx_k" maxlength="20" placeholder="용어 (예: 흡성대법)">
            <button type="button" class="wx-btn wx-ghost" id="wx_search"><i class="fa-solid fa-wand-magic-sparkles"></i> 모델로 채우기</button>
          </div>
          <textarea class="text_pole" id="wx_m" rows="2" maxlength="500" placeholder="뜻 (모델로 채우거나 직접 입력)"></textarea>
          <input class="text_pole" id="wx_n" maxlength="300" placeholder="보충 각주 (선택)">
          <div class="wx-chips"><button type="button" class="wx-chip on" id="wx_a1">무협</button><button type="button" class="wx-chip" id="wx_a2">삼국지</button><button type="button" class="wx-chip" id="wx_a3">선협</button></div>
          <button type="button" class="wx-btn wx-primary" id="wx_add"><i class="fa-solid fa-plus"></i> 사전에 추가</button>
          <small class="wx-msg" id="wx_msg" role="status"></small>
        </div>
        <div class="wx-mine" id="wx_mine"></div>
        <div class="wx-lab">모델이 학습한 용어 <span class="wx-count" id="wx_ecount"></span></div>
        <div class="wx-mine" id="wx_extra"></div>
        <button type="button" class="wx-link" id="wx_reset">학습한 용어 전체 초기화</button>
      </section>

      <section class="wx-pane" id="wx_tab_sam" data-pane="sam">
        <div class="wx-lab">삼국지 독해</div>
        <div class="wx-card">
          <div class="wx-row"><div><b>대사마다 작은 각주 [1] [2]</b><small>누르면 풀이 창 (모델 호출 없음)</small></div><label class="wx-sw"><input type="checkbox" id="wx_utter"><i></i></label></div>
          <div class="wx-row"><div><b>추가 해설이 더 읽을 앞 메시지</b><small>0 = 그 메시지 하나</small></div><input type="number" class="text_pole wx-num" id="wx_prev" min="0" max="10" inputmode="numeric"></div>
          <div class="wx-row"><div><b>추가 해설이 더 읽을 뒤 메시지</b><small>많을수록 비용 증가</small></div><input type="number" class="text_pole wx-num" id="wx_next" min="0" max="10" inputmode="numeric"></div>
          <div class="wx-row"><div><b>프로필 없이 본 모델 사용 허용</b><small>끄면 프로필이 없을 때 먼저 물어요</small></div><label class="wx-sw"><input type="checkbox" id="wx_mainok"><i></i></label></div>
        </div>
        <div class="wx-lab">형세도</div>
        <div class="wx-card">
          <div class="wx-row"><div><b>작중 로그가 한 번에 읽는 분량</b><small>봇 답변 턴 수 · 자동 갱신 주기</small></div><select class="text_pole" id="wx_logturns" style="width:auto"><option value="5">5턴</option><option value="10">10턴</option><option value="15">15턴</option><option value="20">20턴</option><option value="30">30턴</option><option value="40">40턴</option><option value="50">50턴</option></select></div>
        </div>
        <button type="button" class="wx-btn wx-primary" id="wx_atlas"><i class="fa-solid fa-map"></i> 형세도 열기</button>
        <p class="wx-tip"><i class="fa-solid fa-lightbulb"></i> 형세도: 메시지 ✎ 옆 <b class="wx-hanzi">圖</b> · ☰ 메뉴 · <b>/samguk</b></p>
        <p class="wx-credit">원작 확장: <b>teachmurim</b> v1.8.1 by <b>Myo</b> (github.com/lolopresent/teachmurim)<br>삼국지 사전·사건·지역 자료: 삼국지 확장 자료집 v2.0.0<br>지도: 이 확장을 위해 새로 그린 개략도 (기존 지도 그림을 옮겨 쓰지 않음)</p>
      </section>

      <section class="wx-pane" id="wx_tab_model" data-pane="model">
        <div class="wx-lab">연결 프로필</div>
        <div class="wx-card wx-pad">
          <label class="wx-plab" for="wx_prof"><b>기본</b><small>풀이 · 해설 · 용어 찾기</small></label>
          <select class="text_pole" id="wx_prof"></select>
          <div class="wx-prow"><button type="button" class="wx-btn wx-test" id="wx_test"><i class="fa-solid fa-vial"></i> 테스트</button><small class="wx-msg" id="wx_profmsg" role="status"></small></div>
          <label class="wx-plab" for="wx_prof_hi"><b>정밀</b><small>책략 분석 · 작중 로그 — 보내기 전에 확인</small></label>
          <select class="text_pole" id="wx_prof_hi"></select>
          <div class="wx-prow"><button type="button" class="wx-btn wx-test" id="wx_test_hi"><i class="fa-solid fa-vial"></i> 테스트</button><small class="wx-msg" id="wx_profmsg_hi" role="status"></small></div>
        </div>
        <p class="wx-tip"><i class="fa-solid fa-shield-halved"></i> 고른 프로필로만 요청합니다. 실패해도 다른 모델로 넘기지 않아요.</p>
        <div class="wx-lab">응답 길이</div>
        <div class="wx-card">
          <div class="wx-row"><div><b title="숫자를 적으면 모든 요청에 그 값을 보냅니다. 생각하는 모델은 생각에 쓴 토큰도 포함되므로 넉넉히 잡으세요.">응답 최대 토큰</b><small>비우면 기능별 기본값</small></div><input type="number" class="text_pole wx-num wx-numwide" id="wx_maxtok" min="64" max="200000" step="1" inputmode="numeric" placeholder="자동"></div>
          <div class="wx-row"><div><b title="가볍게: 이 확장의 요청에만 낮은 추론 강도를 얹습니다(프로필·프리셋은 바꾸지 않음). 프로필 설정대로: 아무것도 얹지 않습니다.">추론(생각) 강도</b><small>가볍게 = 이 확장의 요청만 낮은 추론</small></div><select class="text_pole" id="wx_think" style="width:auto"><option value="light">가볍게</option><option value="profile">프로필 설정대로</option></select></div>
        </div>
        <div class="wx-lab">자동 분석</div>
        <div class="wx-card">
          <div class="wx-row"><div><b>새 용어 자동 분석</b><small>답변마다 기본 프로필로 1회 요청</small></div><label class="wx-sw"><input type="checkbox" id="wx_auto"><i></i></label></div>
        </div>
        <p class="wx-tip"><i class="fa-solid fa-lightbulb"></i> 꺼 둬도 <b class="wx-hanzi">俠</b> 버튼의 <b>새 용어 찾기</b>로 원하는 메시지만 분석할 수 있어요.</p>
      </section>

      <section class="wx-pane" id="wx_tab_backup" data-pane="backup">
        <div class="wx-card wx-pad">
          <p class="wx-desc"><i class="fa-solid fa-cloud"></i> 설정과 용어는 실리태번 설정에 저장됩니다.</p>
          <div class="wx-btns">
            <button type="button" class="wx-btn" id="wx_export"><i class="fa-solid fa-file-export"></i> 내보내기</button>
            <button type="button" class="wx-btn" id="wx_import"><i class="fa-solid fa-file-import"></i> 가져오기</button>
          </div>
          <input type="file" id="wx_import_file" accept=".json,application/json" hidden>
          <small class="wx-msg" id="wx_bmsg" role="status"></small>
        </div>
      </section>
    </div></div></div>`;
  const host = document.querySelector('#extensions_settings2') || document.querySelector('#extensions_settings');
  if (host) {
    host.insertAdjacentHTML('beforeend', panel);
    const q = id => document.getElementById(id);
    // 추가할 용어의 사전: 'wuxia' | 'sam' | 'xian'. 무협일 때는 모델이 고른 세부 분류(무공·문파 등)를 유지
    let addGroup = 'wuxia';
    let searchedCat = '';
    const groupOf = c => c === '삼국지' ? 'sam' : c === '선협' ? 'xian' : 'wuxia';
    const counts = () => {
      const all = { ...extra, ...D, ...mine };
      let x = 0, y = 0, z = 0;
      Object.values(all).forEach(([category]) => { if (category === '삼국지') y++; else if (category === '선협') z++; else x++; });
      return [x, y, z];
    };
    const upd = () => {
      const [x, y, z] = counts();
      q('wx_d1').textContent = `수록 용어 ${x}개`;
      q('wx_d2').textContent = `수록 용어 ${y}개`;
      q('wx_d3').textContent = `수록 용어 ${z}개`;
      q('wx_dtotal').textContent = `${x + y + z}개`;
      const en = Object.keys(extra).length;
      q('wx_ecount').textContent = en ? `${en}개` : '';
      q('wx_hcount').textContent = HIDDEN.size ? HIDDEN.size : '';
      const n = Object.keys(mine).length;
      q('wx_mcount').textContent = n ? `${n}개` : '';
    };
    const redo = recolor;
    const sync = () => {
      q('wx_on').checked = CFG.ON;
      q('wx_auto').checked = CFG.AUTO_SCAN;
      q('wx_wuxia').checked = CFG.WUXIA;
      q('wx_sam').checked = CFG.SAM;
      q('wx_xian').checked = CFG.XIAN;
      q('wx_common').checked = CFG.COMMON;
      q('wx_select').checked = CFG.SELECT !== false;
      q('wx_selectall').checked = CFG.SELECT_ALL === true;
      q('wx_selectall').disabled = CFG.SELECT === false;
      q('wx_utter').checked = CFG.UTTER !== false;
      q('wx_prev').value = String(Math.max(0, Math.min(10, Number(CFG.CTX_PREV) || 0)));
      q('wx_next').value = String(Math.max(0, Math.min(10, Number(CFG.CTX_NEXT) || 0)));
      { const el = q('wx_logturns'), v = String(Math.round(Number(CFG.LOG_TURNS)) || 20); if (![...el.options].some(o => o.value === v)) el.add(new Option(v + '턴', v)); el.value = v; }
      q('wx_think').value = CFG.THINK === 'profile' ? 'profile' : 'light';
      q('wx_mainok').checked = !!CFG.MAIN_OK;
      q('wx_maxtok').value = Number(CFG.MAX_TOKENS) > 0 ? String(CFG.MAX_TOKENS) : '';
      q('wx_once').checked = !!CFG.ONCE;
      q('wx_oncewin').value = String(CFG.ONCE_WIN ?? 0);
      q('wx_oncewin_row').hidden = !CFG.ONCE;
      q('wx_tl').checked = CFG.TIMELINE !== false;
      q('wx_tl').disabled = !CFG.SAM;
      q('wx_theme').querySelectorAll('[data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === CFG.THEME));
      applyTheme();
      q('wx_mode').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === CFG.MODE));
      q('wx_a1').classList.toggle('on', addGroup === 'wuxia');
      q('wx_a2').classList.toggle('on', addGroup === 'sam');
      q('wx_a3').classList.toggle('on', addGroup === 'xian');
      document.body.classList.toggle('wx-off', !CFG.ON);
      document.body.classList.toggle('wx-mode-note', CFG.MODE === 'note');
      document.body.classList.toggle('wx-style-line', CFG.STYLE !== 'color');
      q('wx_style').querySelectorAll('[data-s]').forEach(b => b.classList.toggle('on', b.dataset.s === CFG.STYLE));
      const st = q('wx_state');
      st.textContent = CFG.ON ? '켜짐' : '꺼짐';
      st.classList.toggle('off', !CFG.ON);
      document.querySelector('.wx-set')?.classList.toggle('wx-disabled', !CFG.ON);
    };
    // 연결 프로필: 고르면 그 칸만 바로 저장한다(모델은 부르지 않는다). 테스트는 눌렀을 때만 한 번 보낸다(기본은 바로, 정밀은 확인을 받고)
    const loSel = q('wx_prof'), hiSel = q('wx_prof_hi'), loMsg = q('wx_profmsg'), hiMsg = q('wx_profmsg_hi');
    const NONE = '프로필 없음 — 본 RP 모델';
    const fillSel = (sel, cur) => {
      const ps = profiles();
      sel.textContent = '';
      [{ id: '', name: NONE }, ...ps.map(p => ({ id: p.id, name: (p.name || p.id) + (p.model ? ` (${p.model})` : '') }))].forEach(o => { const e = document.createElement('option'); e.value = o.id; e.textContent = o.name; sel.append(e); });
      const ok = !cur || ps.some(p => p.id === cur);
      sel.value = ok ? cur : '';
      return ok;
    };
    const LOST = '저장한 프로필을 찾을 수 없어요. 다시 골라 주세요.';
    const say = (el, text, state = '') => { el.textContent = text; el.dataset.state = state; };
    const fillProf = () => {
      if (!fillSel(loSel, CFG.PROFILE || '')) say(loMsg, LOST, 'err'); else if (loMsg.dataset.state === 'err' && loMsg.textContent === LOST) say(loMsg, '');
      if (!fillSel(hiSel, hiProfile())) say(hiMsg, LOST, 'err'); else if (hiMsg.dataset.state === 'err' && hiMsg.textContent === LOST) say(hiMsg, '');
    };
    loSel.onfocus = hiSel.onfocus = e => { const v = e.target.value; fillProf(); if ([...e.target.options].some(o => o.value === v)) e.target.value = v; };
    loSel.onchange = () => { CFG.PROFILE = loSel.value; saveCfg(); say(loMsg, '저장했어요.', 'ok'); if (!CFG.HI_SET && !CFG.PROFILE_HI) fillSel(hiSel, hiProfile()); };
    hiSel.onchange = () => { CFG.PROFILE_HI = hiSel.value; CFG.HI_SET = true; saveCfg(); say(hiMsg, '저장했어요.', 'ok'); };
    const TEST_SYS = 'You are responding to a connection check.', TEST_ASK = 'Reply with OK.';
    const runTest = async hi => {
      const sel = hi ? hiSel : loSel, msg = hi ? hiMsg : loMsg, btn = q(hi ? 'wx_test_hi' : 'wx_test'), profile = sel.value;
      // 프로필을 고르지 않았으면(저장한 프로필이 사라졌을 때 포함) 본 RP 모델로 나간다: 허용해 둔 경우에만 보낸다
      if (!profile && !CFG.MAIN_OK) { say(msg, '프로필을 골라 주세요.', 'err'); return; }
      const okGo = await ensureConn({ fixed: profile, tier: hi ? 'hi' : '', title: '연결 테스트', est: { calls: 1, text: TEST_SYS + TEST_ASK, max: 2000 } });
      if (!okGo.ok) { say(msg, '취소했어요.'); return; }
      sel.disabled = btn.disabled = true;
      say(msg, '응답을 기다리는 중…', 'busy');
      const t0 = Date.now();
      try {
        // 실제 요청과 같은 최대 토큰으로 확인한다 (생각하는 모델은 한도가 작으면 답 없이 끝남)
        const reply = await ask(TEST_SYS, TEST_ASK, { profile, maxTokens: 2000, strict: true });
        if (typeof reply !== 'string' || !reply.trim()) throw new Error('빈 응답');
        const sec = ((Date.now() - t0) / 1000).toFixed(1), text = reply.trim().replace(/\s+/g, ' ');
        say(msg, `정상 · ${sec}초`, 'ok');
        try { toastr.success(`응답이 왔어요 (${sec}초) “${text.length > 40 ? text.slice(0, 40) + '…' : text}”`, '연결 프로필 정상', { escapeHtml: true }); } catch {}
      } catch (err) {
        const f = failInfo(err);
        say(msg, `실패 · ${f.text}${f.raw ? ' — ' + f.raw.slice(0, 160) : ''}`, 'err');
      } finally { sel.disabled = btn.disabled = false; }
    };
    q('wx_test').onclick = () => runTest(false);
    q('wx_test_hi').onclick = () => runTest(true);
    const saveMine = () => { store.mine = mine; persist(); };
    let dictFilter = 'all';
    let dictLimit = 80;
    const renderDict = (resetLimit = true) => {
      if (!q('wx_tab_dict')?.classList.contains('on')) return;
      if (resetLimit) dictLimit = 80;
      const box = q('wx_dlist');
      const info = q('wx_dinfo');
      const kw = (q('wx_q').value || '').trim().toLowerCase();
      const all = { ...extra, ...D, ...mine };
      // 삼국지 자료집에 등록된 다른 표기(별칭·한자·간체자)로 검색해도 그 표제어가 나오게 한다
      const aliasHit = new Set();
      if (kw && SAM) {
        try {
          const kz = SAM.data.simp(kw);
          for (const [form, ks] of SAM.lex.koForms) if (form.toLowerCase().includes(kw)) ks.forEach(k => aliasHit.add(k));
          for (const [key, hs] of SAM.lex.hanOf) for (const h of hs) if (h.includes(kw) || h.includes(kz)) { aliasHit.add(key); break; }
        } catch {}
      }
      let keys = Object.keys(all).filter(k => {
        const [c, h, m, note] = all[k];
        if (dictFilter === 'wuxia' && (c === '삼국지' || c === '선협')) return false;
        if (dictFilter === 'sam' && c !== '삼국지') return false;
        if (dictFilter === 'xian' && c !== '선협') return false;
        if (dictFilter === 'hidden' && !HIDDEN.has(k)) return false;
        if (!kw) return true;
        return k.toLowerCase().includes(kw) || aliasHit.has(k) || (h || '').toLowerCase().includes(kw) || c.toLowerCase().includes(kw) || (m || '').toLowerCase().includes(kw) || (note || '').toLowerCase().includes(kw);
      });
      keys.sort((a, b) => a.localeCompare(b, 'ko'));
      info.textContent = kw ? `검색 결과 ${keys.length}개` : dictFilter === 'all' ? '' : `${keys.length}개`;
      box.textContent = '';
      if (!keys.length) {
        const empty = document.createElement('small');
        empty.textContent = '일치하는 용어가 없습니다.';
        box.append(empty);
        return;
      }
      const frag = document.createDocumentFragment();
      keys.slice(0, dictLimit).forEach(k => {
        const [c, h, m, note] = all[k];
        const row = document.createElement('div');
        row.className = 'wx-erow';
        const head = document.createElement('div');
        head.className = 'wx-ehead';
        const term = document.createElement('b');
        term.textContent = k;
        head.append(term);
        if (h) {
          const hj = document.createElement('span');
          hj.className = 'wx-hanja';
          hj.textContent = h;
          head.append(hj);
        }
        const cat = document.createElement('span');
        cat.className = 'wx-ecat';
        cat.style.setProperty('--wx-cat', catColor(c));
        cat.textContent = c;
        head.append(cat);
        if (mine[k] || extra[k]) {
          const src = document.createElement('span');
          src.className = 'wx-ecat';
          src.textContent = mine[k] ? '내 용어' : '학습';
          head.append(src);
        }
        const hid = HIDDEN.has(k);
        row.classList.toggle('wx-ishidden', hid);
        const hb = document.createElement('button');
        hb.type = 'button';
        hb.className = 'wx-ehide';
        hb.title = hid ? '본문에 다시 표시' : '본문에서 표시하지 않기';
        hb.innerHTML = hid ? '<i class="fa-solid fa-eye"></i> 다시 표시' : '<i class="fa-solid fa-eye-slash"></i> 숨기기';
        hb.onclick = () => setHidden(k, !hid);
        head.append(hb);
        const desc = document.createElement('small');
        desc.textContent = m + (note ? ` (${note})` : '');
        row.append(head, desc);
        frag.append(row);
      });
      if (keys.length > dictLimit) {
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'wx-btn';
        more.textContent = `더 보기 (${keys.length - dictLimit}개 남음)`;
        more.onclick = () => { dictLimit += 100; renderDict(false); };
        frag.append(more);
      }
      box.append(frag);
    };
    // 탭 전환 (마지막으로 본 탭 기억)
    const openTab = name => {
      document.querySelectorAll('.wx-tabs [data-tab]').forEach(b => { const on = b.dataset.tab === name; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
      document.querySelectorAll('.wx-pane').forEach(p => p.classList.toggle('on', p.dataset.pane === name));
      try { sessionStorage.setItem('wx_tab', name); } catch {}
      if (name === 'dict') renderDict(true);
      if (name === 'model') fillProf();
    };
    document.querySelector('.wx-tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) openTab(b.dataset.tab); });
    q('wx_q').oninput = () => renderDict(true);
    q('wx_df').onclick = e => {
      const b = e.target.closest('button[data-f]');
      if (!b) return;
      dictFilter = b.dataset.f;
      q('wx_df').querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.f === dictFilter));
      renderDict(true);
    };
    const renderMine = () => {
      const box = q('wx_mine');
      box.textContent = '';
      const keys = Object.keys(mine);
      if (!keys.length) {
        const empty = document.createElement('small');
        empty.textContent = '아직 추가한 용어가 없습니다.';
        box.append(empty);
        return;
      }
      keys.forEach(k => {
        const row = document.createElement('div');
        row.className = 'wx-mrow';
        const t = document.createElement('span');
        t.textContent = `${k} · ${mine[k][0]}`;
        const acts = document.createElement('div');
        acts.className = 'wx-eacts';
        const e = document.createElement('button');
        e.type = 'button';
        e.textContent = '수정';
        e.onclick = () => {
          const [c, , m, note] = mine[k];
          q('wx_k').value = k;
          q('wx_m').value = m;
          q('wx_n').value = note || '';
          searchedCat = c;
          addGroup = groupOf(c);
          sync();
          q('wx_msg').textContent = `"${k}" 수정 중 — 고친 뒤 [사전에 추가]를 눌러 주세요.`;
          q('wx_m').focus();
        };
        const x = document.createElement('button');
        x.type = 'button';
        x.textContent = '삭제';
        x.onclick = () => {
          if (!confirm(`"${k}" 용어를 삭제할까요?`)) return;
          delete mine[k]; saveMine(); redo(); renderMine(); renderDict(false); upd();
        };
        acts.append(e, x);
        row.append(t, acts);
        box.append(row);
      });
    };
    const renderExtra = () => {
      const box = q('wx_extra');
      box.textContent = '';
      const keys = Object.keys(extra);
      if (!keys.length) {
        const empty = document.createElement('small');
        empty.textContent = '아직 모델이 학습한 용어가 없습니다.';
        box.append(empty);
        return;
      }
      keys.forEach(k => {
        const [c, , m, note] = extra[k];
        const row = document.createElement('div');
        row.className = 'wx-erow';
        const info = document.createElement('div');
        info.className = 'wx-einfo';
        const head = document.createElement('div');
        head.className = 'wx-ehead';
        const term = document.createElement('b');
        term.textContent = k;
        const cat = document.createElement('span');
        cat.className = 'wx-ecat';
        cat.style.setProperty('--wx-cat', catColor(c));
        cat.textContent = c;
        head.append(term, cat);
        const desc = document.createElement('small');
        desc.textContent = m + (note ? ` (${note})` : '');
        info.append(head, desc);

        const acts = document.createElement('div');
        acts.className = 'wx-eacts';
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'wx-eadd';
        addBtn.textContent = '내 용어 추가';
        addBtn.onclick = () => {
          mine[k] = [c, '', m, note || ''];
          saveMine();
          delete extra[k];
          saveExtra();
          redo(); renderMine(); renderExtra(); renderDict(false); upd();
        };
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.textContent = '삭제';
        delBtn.onclick = () => {
          delete extra[k];
          saveExtra();
          redo(); renderExtra(); renderDict(false); upd();
        };
        acts.append(addBtn, delBtn);
        row.append(info, acts);
        box.append(row);
      });
    };
    onExtraChange = () => { renderExtra(); renderDict(false); upd(); };
    onMineChange = () => { renderMine(); renderDict(false); upd(); };
    onHiddenChange = () => { renderDict(false); upd(); };
    q('wx_on').onchange = e => { CFG.ON = e.target.checked; saveCfg(); sync(); redo(); };
    q('wx_auto').onchange = e => { CFG.AUTO_SCAN = e.target.checked; saveCfg(); run(); };
    q('wx_wuxia').onchange = e => { CFG.WUXIA = e.target.checked; saveCfg(); sync(); redo(); };
    q('wx_sam').onchange = e => { CFG.SAM = e.target.checked; saveCfg(); sync(); redo(); };
    q('wx_xian').onchange = e => { CFG.XIAN = e.target.checked; saveCfg(); sync(); redo(); };
    q('wx_common').onchange = e => { CFG.COMMON = e.target.checked; saveCfg(); sync(); redo(); };
    q('wx_tl').onchange = e => { CFG.TIMELINE = e.target.checked; saveCfg(); sync(); hideSheet(); };
    q('wx_oncewin').onchange = e => { CFG.ONCE_WIN = Number(e.target.value) || 0; saveCfg(); redo(); };
    q('wx_once').onchange = e => { CFG.ONCE = e.target.checked; saveCfg(); sync(); redo(); };
    q('wx_select').onchange = e => { CFG.SELECT = e.target.checked; saveCfg(); sync(); if (!CFG.SELECT) selBtn.hidden = true; };
    q('wx_selectall').onchange = e => { CFG.SELECT_ALL = e.target.checked; saveCfg(); sync(); selBtn.hidden = true; };
    q('wx_utter').onchange = e => { CFG.UTTER = e.target.checked; saveCfg(); sync(); redo(); };
    const numSetting = (id, key) => { q(id).onchange = e => { CFG[key] = Math.max(0, Math.min(10, parseInt(e.target.value, 10) || 0)); saveCfg(); sync(); }; };
    numSetting('wx_prev', 'CTX_PREV');
    numSetting('wx_next', 'CTX_NEXT');
    q('wx_logturns').onchange = e => { CFG.LOG_TURNS = Number(e.target.value) || 20; saveCfg(); };
    q('wx_think').onchange = e => { CFG.THINK = e.target.value === 'profile' ? 'profile' : 'light'; saveCfg(); };
    q('wx_mainok').onchange = e => { CFG.MAIN_OK = e.target.checked; saveCfg(); };
    q('wx_maxtok').onchange = e => { setMaxTokens(parseInt(e.target.value, 10)); };
    // 풀이 창·확인창에서 바꾼 값(최대 토큰·분석용 프로필)을 설정 화면에도 반영. 최대 토큰만 바꿨을 때는 고르던 프로필을 건드리지 않는다
    onMaxTokens = () => sync();
    onProfileSaved = () => fillProf();
    q('wx_atlas').onclick = () => { if (SAMUI) SAMUI.openAtlas(null); else notify('warning', '형세도 기능을 불러오지 못했습니다.'); };
    q('wx_style').onclick = e => {
      const b = e.target.closest('[data-s]');
      if (!b) return;
      CFG.STYLE = b.dataset.s; saveCfg(); sync();
    };
    q('wx_theme').onclick = e => {
      const b = e.target.closest('[data-t]');
      if (!b) return;
      CFG.THEME = b.dataset.t; saveCfg(); sync();
      // 미리보기 (문서 클릭 핸들러가 바로 닫지 않도록 한 박자 뒤에 연다)
      setTimeout(() => show('내공', ALL['내공'] || ['무공', '內功', '몸 안에 기를 쌓아 무공에 쓰는 힘.', '']), 0);
    };

    // 백업 내보내기 / 가져오기 (가져올 때는 기존 용어에 합치고, 같은 용어는 파일 쪽으로 덮어씀)
    q('wx_export').onclick = () => {
      const data = { app: 'teachmurim', version: VERSION, exportedAt: new Date().toISOString(), cfg: { ...CFG }, mine, extra, hidden: [...HIDDEN] };
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `무협용어사전-백업-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      q('wx_bmsg').textContent = `내 용어 ${Object.keys(mine).length}개, 학습 용어 ${Object.keys(extra).length}개를 내보냈습니다.`;
    };
    q('wx_import').onclick = () => q('wx_import_file').click();
    q('wx_import_file').onchange = async e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (!data || data.app !== 'teachmurim') throw new Error('백업 파일이 아님');
        const before = { mine: Object.keys(mine).length, extra: Object.keys(extra).length };
        store.mine = { ...mine, ...(data.mine || {}) };
        store.extra = { ...extra, ...(data.extra || {}) };
        mine = loadTerms('mine', false);
        extra = loadTerms('extra', true);
        if (Array.isArray(data.hidden)) { data.hidden.forEach(k => typeof k === 'string' && k && HIDDEN.add(k)); saveHidden(); }
        if (data.cfg && typeof data.cfg === 'object' && confirm('백업 파일의 설정(표시 방식·사전 켜기 등)도 불러올까요?')) {
          const { PROFILE, API, KEEP_ALL, ...rest } = data.cfg;
          Object.assign(CFG, rest);
          if (CFG.STYLE !== 'line' && CFG.STYLE !== 'color') CFG.STYLE = 'line';
          if (CFG.MODE !== 'popup' && CFG.MODE !== 'note') CFG.MODE = 'popup';
          if (!['auto', 'light', 'dark'].includes(CFG.THEME)) CFG.THEME = 'auto';
          saveCfg();
        }
        persist();
        sync(); redo(); renderMine(); renderExtra(); renderDict(false); upd();
        q('wx_bmsg').textContent = `가져오기 완료 · 내 용어 ${before.mine}→${Object.keys(mine).length}개, 학습 용어 ${before.extra}→${Object.keys(extra).length}개`;
      } catch (err) {
        q('wx_bmsg').textContent = '가져오기 실패 · ' + (err?.message || '파일을 읽을 수 없습니다');
      }
    };
    q('wx_mode').onclick = e => {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      const v = b.dataset.v;
      if (v && CFG.MODE !== v) {
        CFG.MODE = v;
        saveCfg();
        sync();
        redo();
      }
    };
    q('wx_a1').onclick = () => { addGroup = 'wuxia'; sync(); };
    q('wx_a2').onclick = () => { addGroup = 'sam'; sync(); };
    q('wx_a3').onclick = () => { addGroup = 'xian'; sync(); };

    // 모델 검색으로 용어 뜻 자동 채우기
    q('wx_search').onclick = async () => {
      const k = q('wx_k').value.replace(/\s+/g, '');
      const msg = q('wx_msg');
      const sbtn = q('wx_search');
      if (k.length < 2) { msg.textContent = '검색할 용어를 2글자 이상 입력해 주세요.'; return; }
      const conn = await ensureConn({ title: '모델로 채우기', what: '이 낱말만 보냅니다.' });
      if (!conn.ok) { msg.textContent = '취소했어요.'; return; }
      sbtn.disabled = true;
      msg.textContent = `"${k}" 모델에서 검색 중… (${connLabel(conn.profile)})`;
      try {
        const o = await askJson(`해설할 용어: "${k}"\n\n무협·삼국지·선협(또는 관련 창작물) 문맥에서의 뜻을 짧고 쉽게 설명해라.\nJSON만 출력: {"c":"분류","m":"뜻 1~2문장","n":"짧은 보충 각주(없으면 빈칸)"}`, '{', '}', { maxTokens: 4000, profile: conn.profile });
        if (!o || !o.m) throw new Error('응답 형식 오류');
        const meaning = dictionaryText(o.m);
        if (!meaning) throw new Error('응답 형식 오류');
        q('wx_m').value = meaning;
        q('wx_n').value = dictionaryText(o.n);
        searchedCat = CATS.includes(o.c) ? o.c : '';
        addGroup = groupOf(searchedCat);
        sync();
        msg.textContent = `"${k}" 검색 완료 — 확인 후 [사전에 추가]를 눌러주세요.`;
      } catch (err) {
        msg.textContent = '검색 실패 — ' + failReason(err);
      } finally {
        sbtn.disabled = false;
      }
    };

    q('wx_add').onclick = () => {
      const k = q('wx_k').value.replace(/\s+/g, ''), m = q('wx_m').value.trim(), msg = q('wx_msg');
      if (k.length < 2 || !m) { msg.textContent = '용어(2글자 이상)를 입력하고 모델 검색 또는 뜻을 채워 주세요.'; return; }
      const cat = addGroup === 'sam' ? '삼국지' : addGroup === 'xian' ? '선협'
        : (searchedCat && groupOf(searchedCat) === 'wuxia' ? searchedCat : '강호');
      const existed = hasOwn(mine, k);
      const hanja = existed ? mine[k][1] : '';
      mine[k] = [cat, hanja, m, q('wx_n').value.trim()];
      saveMine();
      ['wx_k', 'wx_m', 'wx_n'].forEach(id => { q(id).value = ''; });
      searchedCat = '';
      addGroup = 'wuxia';
      sync();
      msg.textContent = existed ? `"${k}" 수정됨` : `"${k}" 사전에 추가됨`;
      redo(); renderMine(); renderDict(false); upd();
    };
    q('wx_reset').onclick = () => {
      const n = Object.keys(extra).length;
      if (!n || !confirm(`모델이 학습한 용어 ${n}개를 모두 지울까요? 되돌릴 수 없습니다.`)) return;
      extra = {}; saveExtra(); redo(); renderExtra(); renderDict(false); upd(); };
    sync(); upd(); renderMine(); renderExtra(); fillProf();
    let lastTab = 'view';
    try { lastTab = sessionStorage.getItem('wx_tab') || 'view'; } catch {}
    openTab(document.querySelector(`.wx-tabs [data-tab="${lastTab}"]`) ? lastTab : 'view');
  }
  document.body.classList.toggle('wx-off', !CFG.ON);
  document.body.classList.toggle('wx-mode-note', CFG.MODE === 'note');
  document.body.classList.toggle('wx-style-line', CFG.STYLE !== 'color');
} catch (e) {
  console.error('[무협 용어 사전]', e);
  try { toastr.error('무협 용어 사전 오류: ' + e.message); } catch {}
} })();
