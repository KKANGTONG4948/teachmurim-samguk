/* 시안용 예시 형세. 실제 확장에서는 자료집의 사건·지역 자료를 시점에 맞춰 접어서 만든다. */
var SAMPLES = {};

function sampleBase(MAP, factions) {
  var s = { factions: factions, fills: {}, hatch: {}, cities: {} };
  s.prov = function (pid) {
    var pi = MAP.provinces.findIndex(function (p) { return p.id === pid; });
    return MAP.regions.filter(function (r) { return r.prov === pi; }).map(function (r) { return r.id; });
  };
  s.fill = function (ids, f, lv) { ids.forEach(function (id) { s.fills[id] = { f: f, lv: lv }; }); };
  s.hat = function (ids, f) { ids.forEach(function (id) { s.hatch[id] = f; }); };
  s.city = function (name, f, kind) { (s.cities[name] = s.cities[name] || []).push({ f: f, kind: kind }); };
  return s;
}

// 정사 기준 · 건안 2년(197) 봄, 완성 전투 뒤 — 자료집의 사건 기록만 반영
SAMPLES.h197 = function (MAP) {
  var s = sampleBase(MAP, {
    여포: { name: '여포', hue: 'purple' },
    원소: { name: '원소', hue: 'orange' },
    유장: { name: '유장', hue: 'pink' },
    장로: { name: '장로', hue: 'gray2' },
    원술: { name: '원술', hue: 'aqua' },
    손책: { name: '손책', hue: 'red' },
    조조: { name: '조조', hue: 'blue' },
    유표: { name: '유표', hue: 'yellow' },
    유비: { name: '유비', hue: 'green' },
    장수: { name: '장수', hue: 'gray' },
  });
  s.title = '건안 2년(197) 봄';
  s.sub = '완성 전투 뒤';
  s.mode = '정사';
  s.fill(s.prov('徐州'), '여포', 'light');
  s.fill(s.prov('冀州'), '원소', 'light');
  s.fill(s.prov('益州').filter(function (x) { return x !== '漢中'; }), '유장', 'light');
  s.fill(['漢中'], '장로', 'solid');
  s.fill(['九江', '廬江'], '원술', 'light');
  s.fill(['會稽'], '손책', 'solid');
  s.hat(s.prov('兗州'), '조조');
  s.hat(s.prov('荊州'), '유표');
  s.hat(s.prov('豫州'), '유비');
  s.city('하비', '여포', 'hold');
  s.city('수춘', '원술', 'hold');
  s.city('성도', '유장', 'hold');
  s.city('곡아', '손책', 'hold');
  s.city('양양', '유표', 'hold');
  s.city('허', '조조', 'hold');
  s.city('정도', '조조', 'hold');
  s.city('견성', '조조', 'hold');
  s.city('도창', '원소', 'hold');
  s.city('양현(穰)', '장수', 'hold');
  s.city('소패', '유비', 'station');
  s.court = '허';
  s.here = { regions: s.prov('徐州'), label: '현재 위치 · 서주' };
  return s;
};

// 정사 기준 · 황룡 원년(229) 가을, 건업 천도 뒤 — 판도가 가득 찼을 때의 모습
SAMPLES.h229 = function (MAP) {
  var s = sampleBase(MAP, {
    위: { name: '위', hue: 'blue' },
    촉한: { name: '촉한', hue: 'green' },
    오: { name: '오', hue: 'red' },
    공손연: { name: '공손연', hue: 'gray' },
  });
  s.title = '황룡 원년(229) 가을';
  s.sub = '손권의 건업 천도 뒤';
  s.mode = '정사';
  ['司隸', '豫州', '兗州', '徐州', '青州', '冀州'].forEach(function (p) { s.fill(s.prov(p), '위', 'light'); });
  s.fill(['涿郡', '廣陽', '代郡', '上谷', '漁陽', '右北平', '遼西'], '위', 'light');
  s.fill(['太原', '上黨', '西河', '雁門'], '위', 'light');
  s.fill(s.prov('涼州').filter(function (x) { return x !== '武都'; }), '위', 'light');
  s.fill(['南陽', '襄陽', '上庸', '九江', '廬江'], '위', 'light');
  s.fill(['遼東', '玄菟', '樂浪'], '공손연', 'light');
  s.fill(s.prov('益州').filter(function (x) { return x !== '上庸'; }), '촉한', 'light');
  s.fill(['武都', '漢中'], '촉한', 'solid');
  s.fill(['陰平'], '촉한', 'solid');
  s.fill(['丹陽', '吳郡', '豫章', '南郡', '江夏', '零陵', '武陵'], '오', 'light');
  s.fill(s.prov('交州'), '오', 'light');
  s.fill(['長沙', '桂陽', '會稽'], '오', 'solid');
  ['낙양', '업', '허', '장안', '진창', '양양', '합비', '수춘', '팽성'].forEach(function (c) { s.city(c, '위', 'hold'); });
  ['성도', '남정', '백제성'].forEach(function (c) { s.city(c, '촉한', 'hold'); });
  ['건업', '무창', '강릉', '이릉'].forEach(function (c) { s.city(c, '오', 'hold'); });
  s.city('양평', '공손연', 'hold');
  s.here = { regions: ['漢中'], label: '현재 위치 · 한중' };
  return s;
};

// 바탕 지도만
SAMPLES.base = function (MAP) {
  var s = sampleBase(MAP, {});
  s.title = '바탕 지도';
  s.sub = '세력 표시 없음';
  s.mode = '';
  return s;
};

/* ---- 큰 지도(개략도)용 예시: 권역마다 누가 쥐고 있는지만 적는다 ---- */
var OSAMPLES = {};

// 정사 기준 · 건안 2년(197) 봄 — 자료집에 기록이 있는 권역만 색을 칠한다
OSAMPLES.h197 = {
  title: '건안 2년(197) 봄', sub: '완성 전투 뒤', mode: '정사',
  factions: {
    조조: { name: '조조', hue: 'blue' },
    유비: { name: '유비', hue: 'green' },
    손책: { name: '손책', hue: 'red' },
    원소: { name: '원소', hue: 'orange' },
    유표: { name: '유표', hue: 'yellow' },
    원술: { name: '원술', hue: 'aqua' },
    여포: { name: '여포', hue: 'purple' },
    유장: { name: '유장', hue: 'pink' },
    이각: { name: '이각 · 곽사', hue: 'brown' },
    마등: { name: '마등 · 한수', hue: 'olive' },
    장로: { name: '장로', hue: 'gray2' },
    장수: { name: '장수', hue: 'gray' },
  },
  areas: {
    '기주': ['원소'], '청주': [{ f: '원소', name: '원담' }],
    '연주': ['조조'], '예주': ['조조', '유비'], '서주': ['여포'],
    '관중': ['이각'], '양주(涼州)': ['마등'], '한중': ['장로'],
    '익주': ['유장'], '남중': ['유장'],
    '남양': ['장수'], '형주': ['유표'], '형남': ['유표'],
    '회남': ['원술'], '강동': ['손책'],
  },
  courts: ['예주'],
  here: '서주',
};

// 정사 기준 · 황룡 원년(229) 가을 — 삼국이 솥발처럼 선 뒤
OSAMPLES.h229 = {
  title: '황룡 원년(229) 가을', sub: '손권의 건업 천도 뒤', mode: '정사',
  factions: {
    위: { name: '위', hue: 'blue' },
    촉한: { name: '촉한', hue: 'green' },
    오: { name: '오', hue: 'red' },
    공손연: { name: '공손연', hue: 'gray' },
  },
  areas: {
    '유주': ['위'], '기주': ['위'], '병주': ['위'], '청주': ['위'], '연주': ['위'], '서주': ['위'], '예주': ['위'],
    '사례': ['위'], '관중': ['위'], '양주(涼州)': ['위'], '남양': ['위'], '회남': ['위'],
    '요동': ['공손연'],
    '한중': ['촉한'], '익주': ['촉한'], '남중': ['촉한'],
    '형주': ['오', '위'], '형남': ['오'], '강동': ['오'], '예장': ['오'], '교주': ['오'],
  },
  courts: ['사례', '익주', '강동'],
  here: '한중',
};
