// 무협 사전 — 채팅 속 무협 용어를 색칠하고, 팝업 또는 각주로 해설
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
    '혈채': ['강호','血債','피로 갚아야 할 빚. 원한.'],
    // ── 삼국지 ──
    '도원결의': ['삼국지','桃園結義','유비·관우·장비가 복숭아밭에서 의형제를 맺은 일.'],
    '삼고초려': ['삼국지','三顧草廬','유비가 제갈량을 군사로 모시려 초가를 세 번 찾아간 일. 인재를 얻으려는 정성.'],
    '적벽대전': ['삼국지','赤壁大戰','208년 손권·유비 연합군이 조조의 대군을 화공으로 물리친 싸움.'],
    '관도대전': ['삼국지','官渡大戰','200년 조조가 원소를 꺾고 북방 패권을 잡은 싸움.'],
    '이릉대전': ['삼국지','夷陵大戰','222년 유비가 관우의 복수로 오를 쳤다가 육손에게 대패한 싸움.'],
    '천하삼분지계': ['삼국지','天下三分之計','제갈량이 유비에게 제시한 전략. 천하를 셋으로 나눠 촉의 기반을 세우자는 구상.'],
    '연환계': ['삼국지','連環計','여러 계책을 고리처럼 이어 쓰는 계략. 연의에서 왕윤이 초선으로 동탁과 여포를 갈라놓은 일이 대표적.'],
    '고육지계': ['삼국지','苦肉之計','제 몸을 해쳐 적을 속이는 계책. 적벽에서 황개가 거짓 항복을 위해 매를 맞은 일.'],
    '공성계': ['삼국지','空城計','성문을 열고 태연한 척해 적이 매복을 의심하게 하는 계책.','제갈량이 사마의에게 쓴 것으로 유명하지만 소설(연의)의 장면.'],
    '칠종칠금': ['삼국지','七縱七擒','제갈량이 남만의 맹획을 일곱 번 잡았다 풀어 주며 복종시킨 일.'],
    '출사표': ['삼국지','出師表','제갈량이 북벌에 나서며 후주 유선에게 올린 글.'],
    '북벌': ['삼국지','北伐','촉이 위를 치려고 북쪽으로 출병한 군사 행동. 제갈량의 여러 차례 출병.'],
    '오장원': ['삼국지','五丈原','제갈량이 북벌 중 진중에서 병사한 곳.'],
    '황건적': ['삼국지','黃巾賊','184년 장각이 일으킨 농민 반란군. 노란 두건이 표식.'],
    '협천자': ['삼국지','挾天子','황제를 곁에 두고 그 권위로 제후를 호령하는 것. 조조의 방식.'],
    '승상': ['삼국지','丞相','황제 아래 최고 행정 대신. 재상.'],
    '대장군': ['삼국지','大將軍','군 최고 직위.'],
    '도독': ['삼국지','都督','지역 군사를 총괄하는 사령관.'],
    '태수': ['삼국지','太守','군(郡)을 다스리는 지방 장관.'],
    '책사': ['삼국지','策士','계책을 내는 참모.'],
    '주공': ['삼국지','主公','신하가 주군을 높여 부르는 말.'],
    '황숙': ['삼국지','皇叔','황제의 숙부. 한 황실의 먼 친척인 유비를 높여 부른 호칭.'],
    '후주': ['삼국지','後主','촉한의 두 번째 황제 유선.'],
    '한실': ['삼국지','漢室','한나라 황실. 유비가 부흥을 내세운 명분.'],
    '오호대장군': ['삼국지','五虎大將軍','촉의 다섯 명장 관우·장비·마초·황충·조운.'],
    '와룡': ['삼국지','臥龍','누운 용. 제갈량의 별칭.'],
    '봉추': ['삼국지','鳳雛','봉황의 새끼. 방통의 별칭.'],
    '형주': ['삼국지','荊州','장강 중류의 요충지. 유비·손권·조조가 다툰 땅.'],
    '익주': ['삼국지','益州','촉 지역(지금의 사천). 유비의 근거지.'],
    '낙양': ['삼국지','洛陽','후한과 위의 수도.'],
    '허도': ['삼국지','許都','조조가 헌제를 모셔 둔 도읍.'],
    '건업': ['삼국지','建業','오나라의 수도.'],
    '합비': ['삼국지','合肥','오와 위가 번번이 맞붙은 접경 요충지.'],
    '호로관': ['삼국지','虎牢關','반동탁 연합군과 동탁군이 맞붙은 관문. 여포와 삼형제의 대결로 유명.'],
    '팔진도': ['삼국지','八陣圖','제갈량이 만들었다는 진법.'],
    '목우유마': ['삼국지','木牛流馬','제갈량이 군량 운반용으로 만들었다는 수레.'],
    '청룡언월도': ['삼국지','靑龍偃月刀','관우의 무기. 초승달 모양 큰 칼날의 긴 도.'],
    '장팔사모': ['삼국지','丈八蛇矛','장비의 무기. 뱀처럼 휜 날의 창.'],
    '방천화극': ['삼국지','方天畫戟','여포의 무기. 창날 옆에 초승달 날이 달린 극.'],
    '적토마': ['삼국지','赤兔馬','하루 천 리를 달린다는 명마. 여포를 거쳐 관우의 말이 됨.'],
    '유비': ['삼국지','劉備','촉한을 세운 황제. 한 황실 후손을 자처했고 인덕으로 유명.'],
    '관우': ['삼국지','關羽','유비의 의형제. 무용과 의리의 상징이며 훗날 관제로 신격화.'],
    '조조': ['삼국지','曹操','위나라의 기틀을 닦은 군웅. 뛰어난 용병과 정치로 간웅이라 불림.'],
    '손권': ['삼국지','孫權','오나라 황제. 아버지 손견과 형 손책의 강동 기반을 이음.'],
    '제갈량': ['삼국지','諸葛亮','촉의 승상. 자는 공명, 별호는 와룡.'],
    '여포': ['삼국지','呂布','천하제일의 용장. 주군을 거듭 배신해 신뢰받지 못함.'],
    '사마의': ['삼국지','司馬懿','위의 장수·정치가. 제갈량의 숙적이며 훗날 진(晉) 건국의 토대를 닦음.'],
    '주유': ['삼국지','周瑜','오의 도독. 적벽대전 승리의 주역.']
  };

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('wx_cfg') || '{}'); } catch {}
  const CFG = Object.assign({ ON: true, AUTO_SCAN: true, MODE: 'popup', WUXIA: true, SAM: true, PROFILE: '' }, saved);
  if (CFG.MODE !== 'popup' && CFG.MODE !== 'note') CFG.MODE = 'popup';
  delete CFG.API;
  const saveCfg = () => { try { localStorage.setItem('wx_cfg', JSON.stringify(CFG)); } catch {} };
  const ctx = () => SillyTavern.getContext();
  const CATS = ['무공','경지','문파','호칭','병기','강호','무림인','삼국지'];
  const H = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let extra = {}, ALL, re;
  try { extra = JSON.parse(localStorage.getItem('wx_extra') || '{}'); } catch {}
  let mine = {};
  try { mine = JSON.parse(localStorage.getItem('wx_mine') || '{}'); } catch {}
  const rebuild = () => {
    const src = { ...extra, ...D, ...mine };
    ALL = {};
    Object.keys(src).forEach(k => {
      if (src[k][0] === '삼국지' ? CFG.SAM : CFG.WUXIA) ALL[k] = src[k];
    });
    const keys = Object.keys(ALL).sort((a, b) => b.length - a.length);
    re = keys.length ? new RegExp(keys.map(esc).join('|'), 'g') : /(?!)/g;
  };
  rebuild();
  let onExtraChange = () => {};
  const saveExtra = () => { try { localStorage.setItem('wx_extra', JSON.stringify(extra)); } catch {} };
  const dictionaryText = value => {
    if (typeof value !== 'string') return '';
    const endings = {
      입니다: '임', 아닙니다: '아님', 합니다: '함', 됩니다: '됨',
      줍니다: '줌', 납니다: '남', 봅니다: '봄', 씁니다: '씀',
      냅니다: '냄', 습니다: '음', 했어요: '했음',
      해요: '함', 돼요: '됨', 이에요: '임', 예요: '임',
      있어요: '있음', 없어요: '없음'
    };
    return value.trim().replace(
      /(입니다|아닙니다|합니다|됩니다|줍니다|납니다|봅니다|씁니다|냅니다|습니다|했어요|해요|돼요|이에요|예요|있어요|없어요)(?=[.!?…。！？]|\s*($|\n))/g,
      ending => endings[ending]
    );
  };
  const addExtra = (k, o) => {
    if (!k || k.length < 2 || ALL[k]) return false;
    const meaning = dictionaryText(o.m);
    if (!meaning) return false;
    extra[k] = [CATS.includes(o.c) ? o.c : '강호', '', meaning, dictionaryText(o.n)];
    saveExtra();
    onExtraChange();
    return true;
  };

  function walk(root) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        const p = n.parentElement;
        if (!p || p.closest('.wx,.wx-n,.wx-fn,script,style,code,pre,textarea')) return NodeFilter.FILTER_REJECT;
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

  const notes = el => {
    const spans = el.querySelectorAll('.wx[data-k]');
    const sig = CFG.MODE + '|' + [...spans].map(s => s.dataset.k).join(',');
    if (el.dataset.wxSig === sig && (CFG.MODE !== 'note' || !spans.length || el.querySelector('.wx-fn'))) return;
    el.dataset.wxSig = sig;
    el.querySelectorAll('.wx-n,.wx-fn').forEach(x => x.remove());
    if (CFG.MODE !== 'note' || !spans.length) return;
    const order = [];
    spans.forEach(s => {
      const k = s.dataset.k;
      let i = order.indexOf(k);
      if (i < 0) { order.push(k); i = order.length - 1; }
      const n = document.createElement('sup');
      n.className = 'wx-n'; n.dataset.k = k; n.dataset.c = s.dataset.c; n.textContent = `[${i + 1}]`;
      s.after(n);
    });
    const fn = document.createElement('div');
    fn.className = 'wx-fn';
    order.forEach((k, i) => {
      const [, h, m] = ALL[k];
      const r = document.createElement('div');
      r.textContent = `[${i + 1}] ${k}${h ? `(${h})` : ''}: ${m}`;
      fn.append(r);
    });
    el.append(fn);
  };
  const run = () => { if (CFG.ON) document.querySelectorAll('#chat .mes_text').forEach(el => { walk(el); notes(el); }); };

  const sheet = document.createElement('div');
  sheet.id = 'wx-sheet';
  document.body.append(sheet);

  // 탭 팝업은 'popup' 모드일 때만 동작 (위첨자+각주 모드에서는 팝업 차단)
  document.addEventListener('click', e => {
    if (CFG.MODE !== 'popup') {
      sheet.classList.remove('show');
      return;
    }
    const el = e.target.closest('.wx');
    if (!el) { sheet.classList.remove('show'); return; }
    if (el.dataset.k && ALL[el.dataset.k]) show(el.dataset.k);
  });
  const show = k => {
    const [c, h, m, note] = ALL[k];
    sheet.innerHTML =
      `<div class="wx-head"><span class="wx-term">${H(k)}</span>${h ? `<span class="wx-hanja">${H(h)}</span>` : ''}<span class="wx-cat">${H(c)}</span></div>` +
      `<div>${H(m)}</div>` + (note ? `<div class="wx-note">📝 ${H(note)}</div>` : '');
    sheet.classList.toggle('yellow', c === '삼국지');
    sheet.classList.add('show');
  };

  let timer;
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(run, 250); })
    .observe(document.body, { childList: true, subtree: true, characterData: true });
  run();

  // ── 모델 연동: 선택한 연결 프로필이 있으면 그 모델, 없으면 실리태번에 연결된 기본 모델 ──
  const profiles = () => {
    try {
      const svc = ctx().ConnectionManagerRequestService;
      if (svc && typeof svc.getSupportedProfiles === 'function') return svc.getSupportedProfiles() || [];
      const st = ctx().extensionSettings;
      return (st && st.connectionManager && st.connectionManager.profiles) || [];
    } catch { return []; }
  };
  async function ask(sys, prompt, options = {}) {
    const { profile = CFG.PROFILE, maxTokens = 2000, strict = false } = options;
    const c = ctx();
    const svc = c.ConnectionManagerRequestService;
    if (profile) {
      if (typeof svc?.sendRequest === 'function' && profiles().some(p => p.id === profile)) {
        const r = await svc.sendRequest(profile, [
          { role: 'system', content: sys },
          { role: 'user', content: prompt }
        ], maxTokens);
        return (r && r.content) || '';
      }
      if (strict) throw new Error('연결 프로필을 사용할 수 없습니다.');
    }
    const g = c.generateRaw;
    if (strict && g.length <= 1) return await g({ prompt, systemPrompt: sys, responseLength: maxTokens });
    try { return await g(strict ? { prompt, systemPrompt: sys, responseLength: maxTokens } : { prompt, systemPrompt: sys }); }
    catch { return await g(prompt, null, false, false, sys); }
  }
  const parse = (t, a, b) => {
    try {
      const i = t.indexOf(a), j = t.lastIndexOf(b);
      if (i < 0 || j < i) return null;
      return JSON.parse(t.slice(i, j + 1));
    } catch { return null; }
  };
  const SYS = '너는 무협·삼국지 소설 용어 해설가다. 한국어로 짧고 쉽게 설명하되, 뜻과 각주 모두 존댓말(~입니다, ~합니다, ~해요, ~이에요, ~세요 등)을 절대 쓰지 말고 간결한 사전체(명사형 종결 또는 ~함/~임 체)로만 통일한다. 뜻(m)은 기존 사전처럼 「화살을 쏘는 병기.」「촉 지역(지금의 사천). 유비의 근거지.」처럼 핵심을 명사구로 쓴다. 각주(n)도 「적은 병력으로 큰 군세를 막는 데 쓰임.」처럼 짧게 쓴다. 용어의 뜻이나 사실은 그대로 유지한다. 요청한 JSON만 출력한다(설명·코드블록 금지). 분류(c)는 ' + CATS.join('/') + ' 중 하나.';

  // 1) 모르는 말을 드래그/길게 눌러 선택 → "용어 해석" 버튼
  const btn = document.createElement('button');
  btn.id = 'wx-ask';
  btn.textContent = '🔍 용어 해석';
  document.body.append(btn);
  let sel = '', around = '', hideT;
  const placeBtn = s => {
    if (!s || !s.rangeCount) return;
    const r = s.getRangeAt(0).getBoundingClientRect();
    if (!r || (!r.width && !r.height)) return;
    btn.classList.add('show');
    const bw = btn.offsetWidth || 104, bh = btn.offsetHeight || 36;
    const pad = 8;
    let left = r.right - bw + 8;
    if (left < pad) left = pad;
    if (left + bw > innerWidth - pad) left = innerWidth - bw - pad;
    let top = r.top - bh - 8;
    if (top < pad) top = r.bottom + 8;
    btn.style.left = Math.round(left) + 'px';
    btn.style.top = Math.round(top) + 'px';
  };
  document.addEventListener('selectionchange', () => {
    const s = getSelection(), t = s.toString().trim();
    const p = s.anchorNode && s.anchorNode.parentElement && s.anchorNode.parentElement.closest('.mes_text');
    if (p && t.length >= 2 && t.length <= 20) {
      clearTimeout(hideT);
      sel = t; around = p.textContent.slice(0, 600);
      placeBtn(s);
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
        const o = parse(await ask(SYS, `문맥: ${around}\n\n해설할 말: "${k}"\n\nJSON만: {"c":"분류","m":"뜻 1~2문장","n":"각주(선택)"}`), '{', '}');
        if (!o || !o.m) throw 0;
        addExtra(k, o); rebuild(); run();
      } catch { sheet.textContent = '해석 실패 — 사용 모델(연결 프로필)을 확인해 주세요.'; return; }
    }
    show(k);
  });

  // 2) 새 답변이 오면 사전에 없는 용어를 모델이 찾아 자동 등록 (켜진 사전만 분석)
  let busy = false;
  async function scan(id) {
    if (!CFG.ON || !CFG.AUTO_SCAN || (!CFG.WUXIA && !CFG.SAM) || busy) return;
    const msg = ctx().chat[id];
    if (!msg || msg.is_user) return;
    busy = true;
    try {
      const text = msg.mes.replace(/<[^>]*>/g, ' ').slice(0, 3000);
      const target = (CFG.WUXIA && CFG.SAM)
        ? '무협·삼국지 고유 용어(무공·경지·문파·호칭·병기·강호, 삼국지 관직·계책·지명 등)'
        : CFG.WUXIA
          ? '무협 고유 용어(무공·경지·문파·호칭·병기·강호 등, 삼국지 용어는 제외)'
          : '삼국지 고유 용어(관직·계책·지명·인물·무기 등, 일반 무협 용어는 제외)';
      const arr = parse(await ask(SYS, `다음 글에서 ${target} 중 독자가 어려워할 것만 최대 8개 골라라. 쉬운 일상어는 제외.\n\n${text}\n\nJSON 배열만: [{"k":"글에 나온 그대로","c":"분류","m":"뜻 1~2문장","n":"각주(선택)"}] 없으면 []`), '[', ']');
      let n = 0;
      (arr || []).forEach(o => { if (o && o.k && o.m && addExtra(String(o.k).replace(/\s+/g, ''), o)) n++; });
      if (n) { rebuild(); run(); }
    } catch {} finally { busy = false; }
  }
  const { eventSource, eventTypes } = ctx();
  eventSource.on(eventTypes.CHARACTER_MESSAGE_RENDERED, scan);

  const panel = `<div class="inline-drawer">
    <div class="inline-drawer-toggle inline-drawer-header"><b>무협 용어 사전</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
    <div class="inline-drawer-content"><div class="wx-set">
      <div class="wx-card">
        <div class="wx-row"><div><b>색칠·해석</b><small>내 메시지와 봇 메시지 모두</small></div><label class="wx-sw"><input type="checkbox" id="wx_on"><i></i></label></div>
        <div class="wx-row"><div><b>새 용어 자동 분석</b><small>답변마다 모델 호출 +1회</small></div><label class="wx-sw"><input type="checkbox" id="wx_auto"><i></i></label></div>
      </div>
      <div class="wx-lab">사용 모델</div>
      <div class="wx-card" style="padding:10px 12px">
        <select class="text_pole" id="wx_prof" style="width:100%;margin:0"></select>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
          <button type="button" class="wx-btn wx-primary" id="wx_connect">연결</button>
          <button type="button" class="wx-btn" id="wx_test">테스트</button>
        </div>
        <small id="wx_profmsg" role="status" style="display:block;margin-top:6px"></small>
      </div>
      <div class="wx-lab">표시 방식</div>
      <div class="wx-seg" id="wx_mode"><button type="button" data-v="popup">탭하면 팝업</button><button type="button" data-v="note">위첨자 + 각주</button></div>
      <div class="wx-lab">사전 켜기 / 끄기</div>
      <div class="wx-card">
        <div class="wx-row"><div><b>무협 용어</b><small id="wx_d1"></small></div><label class="wx-sw"><input type="checkbox" id="wx_wuxia"><i></i></label></div>
        <div class="wx-row"><div><b>삼국지 용어</b><small id="wx_d2"></small></div><label class="wx-sw"><input type="checkbox" id="wx_sam"><i></i></label></div>
      </div>
      <details class="wx-card wx-det">
        <summary>＋ 내 용어 추가<span id="wx_mcount"></span></summary>
        <div class="wx-add">
          <div class="wx-search-row">
            <input class="text_pole" id="wx_k" placeholder="용어 입력 (예: 흡성대법)">
            <button type="button" class="wx-search-btn" id="wx_search">🔍 모델 검색</button>
          </div>
          <textarea class="text_pole" id="wx_m" rows="2" placeholder="모델 검색 결과가 여기에 채워집니다 (직접 수정 가능)"></textarea>
          <input class="text_pole" id="wx_n" placeholder="보충 각주 (선택)">
          <div class="wx-chips"><button type="button" class="wx-chip on" id="wx_a1">무협</button><button type="button" class="wx-chip" id="wx_a2">삼국지</button></div>
          <button type="button" class="wx-btn wx-primary" id="wx_add">사전에 추가</button>
          <small id="wx_msg"></small>
          <div class="wx-mine" id="wx_mine"></div>
        </div>
      </details>
      <details class="wx-card wx-det">
        <summary>📚 모델이 학습한 용어<span id="wx_ecount"></span></summary>
        <div class="wx-add">
          <div class="wx-mine" id="wx_extra"></div>
          <button type="button" class="wx-link" id="wx_reset">학습한 용어 전체 초기화</button>
        </div>
      </details>
    </div></div></div>`;
  const host = document.querySelector('#extensions_settings2') || document.querySelector('#extensions_settings');
  if (host) {
    host.insertAdjacentHTML('beforeend', panel);
    const q = id => document.getElementById(id);
    let addSam = false;
    let searchedCat = '';
    const counts = () => {
      const all = { ...extra, ...D, ...mine };
      let x = 0, y = 0;
      Object.keys(all).forEach(k => { if (all[k][0] === '삼국지') y++; else x++; });
      return [x, y];
    };
    const upd = () => {
      const [x, y] = counts();
      q('wx_d1').textContent = `수록 용어 ${x}개`;
      q('wx_d2').textContent = `수록 용어 ${y}개`;
      const en = Object.keys(extra).length;
      q('wx_ecount').textContent = en ? `${en}개` : '';
      const n = Object.keys(mine).length;
      q('wx_mcount').textContent = n ? `${n}개` : '';
    };
    const redo = () => {
      sheet.classList.remove('show');
      document.querySelectorAll('#chat .wx-n,#chat .wx-fn').forEach(e => e.remove());
      document.querySelectorAll('#chat .wx[data-k]').forEach(e => e.replaceWith(document.createTextNode(e.textContent)));
      document.querySelectorAll('#chat .mes_text').forEach(m => { m.normalize(); delete m.dataset.wxSig; });
      rebuild(); run();
    };
    const sync = () => {
      q('wx_on').checked = CFG.ON;
      q('wx_auto').checked = CFG.AUTO_SCAN;
      q('wx_wuxia').checked = CFG.WUXIA;
      q('wx_sam').checked = CFG.SAM;
      q('wx_mode').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === CFG.MODE));
      q('wx_a1').classList.toggle('on', !addSam);
      q('wx_a2').classList.toggle('on', addSam);
      document.body.classList.toggle('wx-off', !CFG.ON);
      document.body.classList.toggle('wx-mode-note', CFG.MODE === 'note');
    };
    const fillProf = (refresh = false) => {
      const sel = q('wx_prof'), ps = profiles();
      const previous = refresh ? sel.value : CFG.PROFILE;
      sel.textContent = '';
      const d = document.createElement('option');
      d.value = '';
      d.textContent = '기본 모델 (현재 연결된 모델)';
      sel.append(d);
      ps.forEach(p => {
        const o = document.createElement('option');
        o.value = p.id;
        o.textContent = p.name || p.id;
        sel.append(o);
      });
      const ok = !previous || ps.some(p => p.id === previous);
      sel.value = ok ? previous : '';
      if (refresh && ok) return;
      q('wx_profmsg').textContent = ok
        ? '사전에서 사용할 모델을 고른 뒤 연결을 눌러 주세요.'
        : '저장된 프로필을 찾을 수 없어 사전은 기본 모델을 사용 중입니다.';
    };
    const profileSelect = q('wx_prof');
    const connectBtn = q('wx_connect');
    const testBtn = q('wx_test');
    const profileMsg = q('wx_profmsg');
    profileSelect.onfocus = () => fillProf(true);
    profileSelect.onchange = () => {
      profileMsg.textContent = '연결을 누르면 응답 확인 후 이 선택을 저장합니다.';
    };
    const checkModel = async saveSelection => {
      const profile = profileSelect.value;
      const label = profileSelect.selectedOptions[0].textContent;
      profileSelect.disabled = connectBtn.disabled = testBtn.disabled = true;
      profileMsg.textContent = `${label} 응답 확인 중…`;
      try {
        const reply = await ask('You are responding to a connection check.', 'Reply with OK.', {
          profile, maxTokens: 128, strict: true
        });
        if (typeof reply !== 'string' || !reply.trim()) {
          profileMsg.textContent = `${label} 확인 실패 · 모델의 응답이 비어 있습니다.`;
          return;
        }
        if (saveSelection) {
          CFG.PROFILE = profile;
          saveCfg();
        }
        profileMsg.textContent = saveSelection
          ? `${label} 연결 성공 · 사전 사용 모델로 저장했습니다.`
          : `${label} 테스트 성공 · 모델 응답을 받았습니다.`;
      } catch {
        profileMsg.textContent = `${label} 응답 실패 · SillyTavern의 API 연결과 프로필 설정을 확인해 주세요.`;
      } finally {
        profileSelect.disabled = connectBtn.disabled = testBtn.disabled = false;
      }
    };
    connectBtn.onclick = () => checkModel(true);
    testBtn.onclick = () => checkModel(false);
    const saveMine = () => { try { localStorage.setItem('wx_mine', JSON.stringify(mine)); } catch {} };
    const renderMine = () => {
      const box = q('wx_mine');
      box.textContent = '';
      Object.keys(mine).forEach(k => {
        const row = document.createElement('div');
        row.className = 'wx-mrow';
        const t = document.createElement('span');
        t.textContent = k;
        const x = document.createElement('button');
        x.type = 'button';
        x.textContent = '삭제';
        x.onclick = () => { delete mine[k]; saveMine(); redo(); renderMine(); upd(); };
        row.append(t, x);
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
          redo(); renderMine(); renderExtra(); upd();
        };
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.textContent = '삭제';
        delBtn.onclick = () => {
          delete extra[k];
          saveExtra();
          redo(); renderExtra(); upd();
        };
        acts.append(addBtn, delBtn);
        row.append(info, acts);
        box.append(row);
      });
    };
    onExtraChange = () => { renderExtra(); upd(); };
    q('wx_on').onchange = e => { CFG.ON = e.target.checked; saveCfg(); sync(); if (CFG.ON) redo(); };
    q('wx_auto').onchange = e => { CFG.AUTO_SCAN = e.target.checked; saveCfg(); };
    q('wx_wuxia').onchange = e => { CFG.WUXIA = e.target.checked; saveCfg(); sync(); redo(); };
    q('wx_sam').onchange = e => { CFG.SAM = e.target.checked; saveCfg(); sync(); redo(); };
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
    q('wx_a1').onclick = () => { addSam = false; if (searchedCat === '삼국지') searchedCat = ''; sync(); };
    q('wx_a2').onclick = () => { addSam = true; searchedCat = '삼국지'; sync(); };

    // 모델 검색으로 용어 뜻 자동 채우기
    q('wx_search').onclick = async () => {
      const k = q('wx_k').value.replace(/\s+/g, '');
      const msg = q('wx_msg');
      const sbtn = q('wx_search');
      if (k.length < 2) { msg.textContent = '검색할 용어를 2글자 이상 입력해 주세요.'; return; }
      sbtn.disabled = true;
      msg.textContent = `"${k}" 모델에서 검색 중…`;
      try {
        const o = parse(await ask(SYS, `해설할 용어: "${k}"\n\n무협·삼국지(또는 관련 창작물) 문맥에서의 뜻을 짧고 쉽게 설명해라.\nJSON만 출력: {"c":"분류","m":"뜻 1~2문장","n":"짧은 보충 각주(없으면 빈칸)"}`), '{', '}');
        if (!o || !o.m) throw new Error('응답 형식 오류');
        const meaning = dictionaryText(o.m);
        if (!meaning) throw new Error('응답 형식 오류');
        q('wx_m').value = meaning;
        q('wx_n').value = dictionaryText(o.n);
        searchedCat = CATS.includes(o.c) ? o.c : '';
        addSam = (searchedCat === '삼국지');
        sync();
        msg.textContent = `"${k}" 검색 완료 — 확인 후 [사전에 추가]를 눌러주세요.`;
      } catch {
        msg.textContent = '검색 실패 — 사용 모델(연결 프로필)을 확인해 주세요.';
      } finally {
        sbtn.disabled = false;
      }
    };

    q('wx_add').onclick = () => {
      const k = q('wx_k').value.replace(/\s+/g, ''), m = q('wx_m').value.trim(), msg = q('wx_msg');
      if (k.length < 2 || !m) { msg.textContent = '용어(2글자 이상)를 입력하고 모델 검색 또는 뜻을 채워 주세요.'; return; }
      const cat = addSam ? '삼국지' : (searchedCat && searchedCat !== '삼국지' ? searchedCat : '강호');
      mine[k] = [cat, '', m, q('wx_n').value.trim()];
      saveMine();
      ['wx_k', 'wx_m', 'wx_n'].forEach(id => { q(id).value = ''; });
      searchedCat = '';
      msg.textContent = `"${k}" 사전에 추가됨`;
      redo(); renderMine(); upd();
    };
    q('wx_reset').onclick = () => { extra = {}; try { localStorage.removeItem('wx_extra'); } catch {} redo(); renderExtra(); upd(); };
    sync(); upd(); renderMine(); renderExtra(); fillProf();
  }
  document.body.classList.toggle('wx-off', !CFG.ON);
  document.body.classList.toggle('wx-mode-note', CFG.MODE === 'note');
  try { toastr.success('무협 용어 사전이 켜졌어요'); } catch {}
} catch (e) {
  console.error('[무협 용어 사전]', e);
  try { toastr.error('무협 용어 사전 오류: ' + e.message); } catch {}
} })();
