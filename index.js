// 무협 사전 — 채팅 속 무협 용어를 색칠하고, 탭하면 뜻/각주 팝업
// 용어 추가: D 안에 '용어':['분류','한자','뜻','각주(선택)'] 한 줄 추가
(() => { try {
  const D = {
    // ── 무공 ──
    '내공': ['무공','內功','몸 안의 기(氣)를 쌓고 다루는 힘. 무공의 동력원.','양이 곧 "배터리 용량", 질이 곧 "출력"이라 보면 쉬움.'],
    '외공': ['무공','外功','근육·뼈·기술 등 몸 밖으로 드러나는 무예. 내공과 짝.'],
    '심법': ['무공','心法','내공을 쌓는 호흡·수련법. 무공의 뿌리.'],
    '구결': ['무공','口訣','무공의 핵심 요령을 외우기 쉽게 압축한 문구.'],
    '초식': ['무공','招式','무공의 개별 기술 한 동작/한 수.'],
    '절초': ['무공','絶招','문파·고수의 필살 초식.'],
    '경공': ['무공','輕功','몸을 가볍게 해 빠르게 달리거나 뛰어오르는 기술.'],
    '신법': ['무공','身法','몸놀림·회피·이동 기술. 경공과 비슷하게 쓰임.'],
    '보법': ['무공','步法','발놀림 기술.'],
    '장법': ['무공','掌法','손바닥(장)을 쓰는 공격 무공.'],
    '권법': ['무공','拳法','주먹을 쓰는 무공.'],
    '검법': ['무공','劍法','검을 쓰는 무공.'],
    '도법': ['무공','刀法','도(칼)를 쓰는 무공.'],
    '점혈': ['무공','點穴','혈도를 찔러 움직임·내공을 봉쇄하는 기술.'],
    '혈도': ['무공','穴道','몸의 기가 흐르는 길목(경혈). 막히면 마비되거나 내공이 막힘.'],
    '단전': ['무공','丹田','배꼽 아래 내공이 쌓이는 곳. 이곳이 부서지면(폐공) 무공을 잃음.'],
    '운기조식': ['무공','運氣調息','내공을 돌려 몸을 회복·정리하는 운공. 보통 가부좌로 함.'],
    '운기': ['무공','運氣','내공을 몸 안에서 순환시킴.'],
    '주화입마': ['무공','走火入魔','내공 수련·운기가 어긋나 기가 역류해 몸과 정신이 망가지는 일.','가벼우면 내상, 심하면 폐인/사망.'],
    '내상': ['무공','內傷','겉이 아니라 몸 안(내장·기맥)의 부상. 치료가 까다로움.'],
    '임독양맥': ['무공','任督二脈','몸 앞뒤 중심의 두 기맥. 뚫으면 내공이 크게 늘어난다는 설정.'],
    '영약': ['무공','靈藥','먹으면 내공이 늘거나 상처가 낫는 귀한 약초·열매·단약.'],
    '환골탈태': ['무공','換骨奪胎','뼈와 체질이 새로 바뀌는 대도약. 보통 기연으로 얻음.'],
    '기연': ['강호','奇緣','우연히 얻는 큰 행운(비급·영약·고수의 인연 등).'],
    '호신강기': ['무공','護身罡氣','내공으로 몸 둘레에 두르는 방어막.'],
    '독공': ['무공','毒功','독을 다루거나 독에 강해지는 무공.'],
    '암기': ['병기','暗器','표창·침 등 몰래 던지는 작은 무기.'],
    '비도': ['병기','飛刀','던지는 칼.'],
    // ── 경지 ──
    '삼류': ['경지','三流','무공 등급 가장 아래. 기초 수준의 무사.'],
    '이류': ['경지','二流','삼류보다 위, 일류 아래.'],
    '일류고수': ['경지','一流高手','한 문파의 중견·간부급 실력.'],
    '절정고수': ['경지','絶頂高手','일류를 넘은 고수. 한 지역에서 이름난 수준.'],
    '초절정': ['경지','超絶頂','절정 위. 검기를 자유롭게 다루는 수준(작품마다 다름).'],
    '검기': ['경지','劍氣','내공을 검에 실어 칼날 모양의 기운으로 뿜는 것.'],
    '검강': ['경지','劍罡','검기보다 응축된 강기. 바위도 두부처럼 벰.'],
    '화경': ['경지','化境','초절정 위. 힘이 자연스러워지는 경지.','작품마다 이름·순서가 달라 헷갈리기 쉬움. 대체로 일류<절정<초절정<화경<현경<생사경.'],
    '현경': ['경지','玄境','화경 위. 천하에 손꼽는 극소수의 경지.'],
    '생사경': ['경지','生死境','삶과 죽음을 초월했다는 최상위 경지.'],
    '반로환동': ['경지','返老還童','늙은 몸이 젊어지는 현상. 화경 이상 고수의 상징.'],
    // ── 문파/세력 ──
    '구파일방': ['문파','九派一幇','정파를 대표하는 아홉 문파와 한 방(개방).','소림·무당·화산·아미·곤륜·점창·종남·공동·청성 + 개방'],
    '오대세가': ['문파','五大世家','무림의 명문 다섯 가문(남궁·하북팽·사천당·모용·황보 등. 작품마다 다름).'],
    '소림': ['문파','少林','하남 숭산의 불가 문파. 승려 무술의 총본산. 권법·봉술이 유명.'],
    '무당': ['문파','武當','도가 문파. 태극권·검술로 유명하고 "부드러움으로 강함을 이긴다".'],
    '화산': ['문파','華山','검법 위주의 정파 문파. 매화검법이 유명.'],
    '아미': ['문파','峨嵋','여승(여성) 중심의 불가 문파.'],
    '곤륜': ['문파','崑崙','서쪽 변방의 검파 명문.'],
    '남궁세가': ['문파','南宮世家','검으로 이름난 명문 가문(창작물에서 자주 등장).'],
    '사천당가': ['문파','四川唐家','암기와 독으로 유명한 사천의 가문.'],
    '당가': ['문파','唐家','사천당가의 줄임말. 암기·독.'],
    '마교': ['문파','魔敎','정파가 "사악하다"고 부르는 거대 세력. 천마신교 등.'],
    '천마신교': ['문파','天魔神敎','마교의 정식 명칭으로 자주 나옴.'],
    '정파': ['문파','正派','협의와 명분을 내세우는 쪽(명문 정파).'],
    '사파': ['문파','邪派','정파 규범 밖의 문파들. 반드시 악인은 아니고 이익/수단을 가리지 않는 편.'],
    '마도': ['문파','魔道','마교 계열·극단적 사술을 쓰는 길.'],
    '무림맹': ['문파','武林盟','정파가 연합한 무림 최대 조직(작품마다 이름·성격 다름).'],
    '표국': ['강호','鏢局','돈·물건을 대신 운송해 주고 지켜 주는 경호 겸 운송업체.'],
    '표사': ['무림인','鏢師','표국 소속 무사. 표물을 호위함.'],
    '녹림': ['문파','綠林','산적 세력. 산길을 지키며 통행세를 받음.'],
    '하오문': ['문파','下五門','밑바닥 인생(기녀·거지·잡배)의 정보망. 정보 장사.'],
    // ── 호칭 ──
    '소협': ['호칭','少俠','젊은 협객. 어린 남자 무인에 대한 존칭.'],
    '대협': ['호칭','大俠','이름난 큰 협객. 높여 부를 때.'],
    '협객': ['호칭','俠客','약자를 돕고 의리를 중시하는 무인.'],
    '공자': ['호칭','公子','귀한 집안 젊은 남자에 대한 존칭.'],
    '소저': ['호칭','小姐','양가집 젊은 여성에 대한 호칭.'],
    '낭자': ['호칭','娘子','젊은 여성에 대한 호칭.'],
    '사부': ['호칭','師父','스승.'],
    '사형': ['호칭','師兄','같은 스승 밑 먼저 입문한 남자 선배.'],
    '사제': ['호칭','師弟','같은 스승 밑 후배(남).'],
    '사저': ['호칭','師姐','먼저 입문한 여자 선배.'],
    '사매': ['호칭','師妹','후배 여자.'],
    '장문인': ['호칭','掌門人','문파의 최고 우두머리.'],
    '문주': ['호칭','門主','문(門) 단위 조직의 수장.'],
    '가주': ['호칭','家主','세가의 가장.'],
    '교주': ['호칭','敎主','교(마교 등)의 수장.'],
    '맹주': ['호칭','盟主','무림맹 같은 연합의 수장.'],
    '장로': ['호칭','長老','문파의 원로·간부.'],
    '호법': ['호칭','護法','수장을 보좌·보호하는 고위 간부.'],
    '도장': ['호칭','道長','도사에 대한 존칭(무당 등).'],
    '방장': ['호칭','方丈','소림 등 절의 최고 승려.'],
    '노야': ['호칭','老爺','나이 든 어른·주인어른에 대한 존칭.'],
    // ── 강호 ──
    '강호': ['강호','江湖','무림인들이 사는 세상. 규칙·의리·원한이 얽힌 바닥.'],
    '무림': ['강호','武林','무인들의 사회. 강호와 거의 같은 뜻.'],
    '비무': ['강호','比武','무공을 겨루는 대결(목숨보다는 실력 확인이 목적).'],
    '비급': ['강호','秘笈','비밀 무공서. 서로 뺏으려는 쟁탈전이 자주 일어남.'],
    '은거고수': ['강호','隱居高手','세상을 떠나 숨어 사는 고수.'],
    '낭인': ['무림인','浪人','소속 없이 떠도는 무사.'],
    '살수': ['무림인','殺手','돈을 받고 사람을 죽이는 암살자.'],
    '마두': ['무림인','魔頭','악명 높은 사악한 고수.'],
    '객잔': ['강호','客棧','여관 겸 술집. 강호 정보와 싸움이 오가는 곳.'],
    '전장': ['강호','錢莊','환전·대출 등 금융업을 하는 곳.'],
    '탈명': ['무공','奪命','목숨을 뺏는다는 뜻(기술 이름에 자주 붙음).'],
    '혈채': ['강호','血債','피로 갚아야 할 빚. 원한.']
  };

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('wx_cfg') || '{}'); } catch {}
  const CFG = Object.assign({ ON: true, AUTO_SCAN: true }, saved);
  const saveCfg = () => { try { localStorage.setItem('wx_cfg', JSON.stringify(CFG)); } catch {} };
  const ctx = () => SillyTavern.getContext();
  const CATS = ['무공','경지','문파','호칭','병기','강호','무림인'];
  const H = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let extra = {}, ALL, re;
  try { extra = JSON.parse(localStorage.getItem('wx_extra') || '{}'); } catch {}
  const rebuild = () => {
    ALL = { ...extra, ...D };
    const keys = Object.keys(ALL).sort((a, b) => b.length - a.length);
    re = new RegExp(keys.map(esc).join('|'), 'g');
  };
  rebuild();
  const addExtra = (k, o) => {
    if (!k || k.length < 2 || ALL[k]) return false;
    extra[k] = [CATS.includes(o.c) ? o.c : '강호', o.h || '', o.m || '', o.n || ''];
    try { localStorage.setItem('wx_extra', JSON.stringify(extra)); } catch {}
    return true;
  };

  function walk(root) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p || p.closest('.wx,script,style,code,pre,textarea')) return NodeFilter.FILTER_REJECT;
        re.lastIndex = 0;
        return re.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    const nodes = [];
    while (w.nextNode()) nodes.push(w.currentNode);
    nodes.forEach(n => {
      const t = n.nodeValue, f = document.createDocumentFragment();
      let last = 0, m;
      re.lastIndex = 0;
      while ((m = re.exec(t))) {
        if (m.index > last) f.append(t.slice(last, m.index));
        const s = document.createElement('span');
        s.className = 'wx';
        s.dataset.k = m[0];
        s.dataset.c = ALL[m[0]][0];
        s.textContent = m[0];
        f.append(s);
        last = m.index + m[0].length;
      }
      f.append(t.slice(last));
      n.replaceWith(f);
    });
  }

  const run = () => { if (CFG.ON) document.querySelectorAll('#chat .mes_text').forEach(walk); };

  const sheet = document.createElement('div');
  sheet.id = 'wx-sheet';
  document.body.append(sheet);

  document.addEventListener('click', e => {
    const el = e.target.closest('.wx');
    if (!el) { sheet.classList.remove('show'); return; }
    show(el.dataset.k);
  });
  const show = k => {
    const [c, h, m, note] = ALL[k];
    sheet.innerHTML =
      `<div class="wx-head"><span class="wx-term">${H(k)}</span><span class="wx-hanja">${H(h)}</span><span class="wx-cat">${H(c)}</span></div>` +
      `<div>${H(m)}</div>` + (note ? `<div class="wx-note">📝 ${H(note)}</div>` : '');
    sheet.classList.add('show');
  };

  let timer;
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(run, 250); })
    .observe(document.body, { childList: true, subtree: true, characterData: true });
  run();

  // ── 모델 연동: 실리태번에 연결된 API를 그대로 사용 ──
  async function ask(sys, prompt) {
    const g = ctx().generateRaw;
    try { return await g({ prompt, systemPrompt: sys }); }
    catch { return await g(prompt, null, false, false, sys); }
  }
  const parse = (t, a, b) => {
    try { return JSON.parse(t.slice(t.indexOf(a), t.lastIndexOf(b) + 1)); } catch { return null; }
  };
  const SYS = '너는 무협 소설 용어 해설가다. 한국어로 짧고 쉽게 설명하고, 요청한 JSON만 출력한다(설명·코드블록 금지). 분류(c)는 ' + CATS.join('/') + ' 중 하나.';

  // 1) 모르는 말을 드래그/길게 눌러 선택 → "무협 해석" 버튼
  const btn = document.createElement('button');
  btn.id = 'wx-ask';
  btn.textContent = '🔍 용어 해석';
  document.body.append(btn);
  let sel = '', around = '', hideT;
  document.addEventListener('selectionchange', () => {
    const s = getSelection(), t = s.toString().trim();
    const p = s.anchorNode && s.anchorNode.parentElement && s.anchorNode.parentElement.closest('.mes_text');
    if (p && t.length >= 2 && t.length <= 20) {
      clearTimeout(hideT);
      sel = t; around = p.textContent.slice(0, 600);
      btn.classList.add('show');
    } else {
      hideT = setTimeout(() => btn.classList.remove('show'), 500);
    }
  });
  btn.addEventListener('click', async e => {
    e.stopPropagation();
    btn.classList.remove('show');
    const k = sel.replace(/\s+/g, '');
    if (!ALL[k]) {
      sheet.textContent = '해석 중…';
      sheet.classList.add('show');
      try {
        const o = parse(await ask(SYS, `문맥: ${around}\n\n해설할 말: "${k}"\n\nJSON만: {"c":"분류","h":"한자(모르면 빈칸)","m":"뜻 1~2문장","n":"각주(선택)"}`), '{', '}');
        if (!o || !o.m) throw 0;
        addExtra(k, o); rebuild(); run();
      } catch { sheet.textContent = '해석 실패 — 연결된 모델/API를 확인해 주세요.'; return; }
    }
    show(k);
  });

  // 2) 새 답변이 오면 사전에 없는 무협 용어를 모델이 찾아 자동 등록
  let busy = false;
  async function scan(id) {
    if (!CFG.ON || !CFG.AUTO_SCAN || busy) return;
    const msg = ctx().chat[id];
    if (!msg || msg.is_user) return;
    busy = true;
    try {
      const text = msg.mes.replace(/<[^>]*>/g, ' ').slice(0, 3000);
      const arr = parse(await ask(SYS, `다음 글에서 무협 고유 용어(무공·경지·문파·호칭·병기·강호 용어 등) 중 독자가 어려워할 것만 최대 8개 골라라. 쉬운 일상어는 제외.\n\n${text}\n\nJSON 배열만: [{"k":"글에 나온 그대로","c":"분류","h":"한자","m":"뜻 1~2문장","n":"각주(선택)"}] 없으면 []`), '[', ']');
      let n = 0;
      (arr || []).forEach(o => { if (o && o.k && o.m && addExtra(String(o.k).replace(/\s+/g, ''), o)) n++; });
      if (n) { rebuild(); run(); }
    } catch {} finally { busy = false; }
  }
  const { eventSource, eventTypes } = ctx();
  eventSource.on(eventTypes.CHARACTER_MESSAGE_RENDERED, scan);

  const panel = `<div class="inline-drawer">
    <div class="inline-drawer-toggle inline-drawer-header"><b>무협 용어 사전</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
    <div class="inline-drawer-content">
      <label class="checkbox_label"><input type="checkbox" id="wx_on"><span>용어 색칠·해석 사용 (내 메시지 + 봇 메시지)</span></label>
      <label class="checkbox_label"><input type="checkbox" id="wx_auto"><span>새 답변에서 모르는 용어 자동 분석 (API 호출 +1)</span></label>
      <div class="menu_button" id="wx_reset">학습한 용어 초기화</div>
      <small id="wx_count"></small>
    </div></div>`;
  const host = document.querySelector('#extensions_settings2') || document.querySelector('#extensions_settings');
  if (host) {
    host.insertAdjacentHTML('beforeend', panel);
    const on = document.getElementById('wx_on'), au = document.getElementById('wx_auto'), cnt = document.getElementById('wx_count');
    const upd = () => { cnt.textContent = `내장 ${Object.keys(D).length}개 + 학습 ${Object.keys(extra).length}개`; };
    on.checked = CFG.ON; au.checked = CFG.AUTO_SCAN; upd();
    on.onchange = () => { CFG.ON = on.checked; saveCfg(); document.body.classList.toggle('wx-off', !CFG.ON); run(); };
    au.onchange = () => { CFG.AUTO_SCAN = au.checked; saveCfg(); };
    document.getElementById('wx_reset').onclick = () => {
      extra = {};
      try { localStorage.removeItem('wx_extra'); } catch {}
      rebuild();
      document.querySelectorAll('.wx').forEach(s => s.replaceWith(document.createTextNode(s.textContent)));
      run(); upd();
    };
  }
  document.body.classList.toggle('wx-off', !CFG.ON);
  try { toastr.success('무협 용어 사전이 켜졌어요'); } catch {}
} catch (e) {
  console.error('[무협 용어 사전]', e);
  try { toastr.error('무협 용어 사전 오류: ' + e.message); } catch {}
} })();
