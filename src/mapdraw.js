/* 형세도 지도 그리기 — data/map.json과 형세 상태를 받아 SVG 문자열을 만든다.
 * 지도 자체는 이 확장을 위해 새로 만든 도식 지도다(tools/build_map.py). */

export const MAP_THEMES = {
  light: {
    sea: '#d3e2e3', shore: '#e8f0f0', outer: '#ebe7de', land: '#fbf7ee', coast: '#7b9499', frontier: '#b3a892',
    comm: '#a99d8a', prov: '#6f6456', river: '#7fb1c5', lake: '#b5d6de', riverInk: '#4f8aa0',
    ink: '#2b2a30', ink2: '#6a665e', faint: '#a09a8e', halo: '#fbf7ee', pill: '#fffdf8',
    accent: '#b5473a', hereOut: '#ffffff', hereIn: '#1b1a20', dotRing: '#ffffff', dot: '#4a4740',
    fillSolid: 0.58, fillLight: 0.29, hatch: 0.9, glow: 0.85,
  },
  dark: {
    sea: '#10161d', shore: '#18212b', outer: '#1c2027', land: '#2a2f39', coast: '#5d7186', frontier: '#4c5360',
    comm: '#555c69', prov: '#959dac', river: '#3f6a94', lake: '#2c4c6c', riverInk: '#6f9cc7',
    ink: '#eceae6', ink2: '#b1b3b8', faint: '#737985', halo: '#232832', pill: '#1b1e25',
    accent: '#e0705f', hereOut: '#ffffff', hereIn: '#0d0f13', dotRing: '#14171c', dot: '#d6d3cc',
    fillSolid: 0.6, fillLight: 0.3, hatch: 0.78, glow: 0.85,
  },
  // 먹빛 바탕에 옅은 금색 선 — 큰 지도(개략도)와 그 상세 지도의 기본 차림
  ink: {
    sea: '#131915', shore: '#1b241e', outer: '#19201b', land: '#2a312b', coast: '#b9a673', frontier: '#8d8160',
    comm: '#8f8667', prov: '#c9b77f', river: '#5c8d93', lake: '#2f555b', riverInk: '#8fbcc0',
    ink: '#f1ead7', ink2: '#bdb6a0', faint: '#6c7366', halo: '#10140f', pill: '#161c18',
    accent: '#c8553d', hereOut: '#0b0e0b', hereIn: '#f4ecd6', dotRing: '#10140f', dot: '#e4dcc6',
    fillSolid: 0.97, fillLight: 0.8, hatch: 0.95, glow: 0.5, hatchBase: 0.3, lineMix: 0.36,
    none: '#363d37', gold: '#b9a673', goldText: '#d6c389', dim: '#0c100d',
  },
};

// [밝은 화면, 어두운 화면, 먹빛(차분한 채움)]
// 서로 맞닿는 세력(조조–여포, 유비–손씨, 원술–손씨 …)의 색이 일반 시각(OKLab 색차 15 이상)과
// 적록 색각(8 이상) 모두에서 갈리도록 밝기를 어긋나게 고른 값이다.
// 군소 세력(gray·gray2·brown·olive)끼리는 색차가 10~13에 그치므로 지도에는 늘 이름을 함께 적는다.
export const FACTION_HUES = {
  blue: ['#257de0', '#338ced', '#2f5081'],    // 조조·위·서진
  green: ['#0e9021', '#298c01', '#125f35'],   // 유비·촉한
  red: ['#f14d4f', '#e85f61', '#bc7a63'],     // 손씨·오
  orange: ['#f47230', '#e76624', '#a7875c'],  // 원소
  yellow: ['#f1a035', '#da950b', '#756f09'],  // 유표
  aqua: ['#18bd91', '#3ca694', '#5699a2'],    // 원술
  purple: ['#6f39c2', '#b8a1f5', '#89638f'],  // 여포
  pink: ['#ee7fac', '#e24d8b', '#b47d9e'],    // 유장
  gray: ['#644939', '#c8bca9', '#94908a'],    // 군소 세력
  gray2: ['#8f8377', '#8e8a84', '#5e7282'],   // 군소 세력끼리 맞닿을 때
  brown: ['#7a5a3c', '#a88a6c', '#6e4e3e'],
  olive: ['#7d8048', '#a3a86f', '#909069'],
};
const HUE_INDEX = { light: 0, dark: 1, ink: 2 };

const FONT = "'Pretendard','Noto Sans KR','Noto Sans CJK KR','Malgun Gothic','Apple SD Gothic Neo',system-ui,sans-serif";

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}

function seg(p, rev, cont) {
  let s = '';
  const n = p.length / 2;
  for (let i = cont ? 1 : 0; i < n; i++) {
    const j = rev ? n - 1 - i : i;
    s += (i === 0 ? 'M' : 'L') + p[2 * j] + ' ' + p[2 * j + 1];
  }
  return s;
}

function ring(p) {
  return seg(p, false, false) + 'Z';
}

const PREP = new WeakMap();

export function prepareMap(map) {
  let c = PREP.get(map);
  if (c) return c;
  const E = map.edges;
  const R = map.regions;
  const regionPath = R.map((r) => r.rings.map((ids) => {
    let s = '';
    ids.forEach((id, n) => { s += seg(E[Math.abs(id) - 1].p, id < 0, n > 0); });
    return s + 'Z';
  }).join(''));
  let prov = '';
  let comm = '';
  const adj = R.map(() => new Set());
  for (const e of E) {
    if (e.b < 0) continue;
    adj[e.a].add(e.b);
    adj[e.b].add(e.a);
    const d = seg(e.p, false, false);
    if (R[e.a].prov !== R[e.b].prov) prov += d; else comm += d;
  }
  c = {
    regionPath, prov, comm, adj,
    land: map.land.map(ring).join(''),
    outer: map.outer.map(ring).join(''),
    sea: map.sea.map(ring).join(''),
    coast: seg(map.coast, false, false) + map.islands.map(ring).join(''),
    frontier: seg(map.frontier, false, false),
    byId: new Map(R.map((r, i) => [r.id, i])),
    cityByName: new Map(map.cities.map((ct, i) => [ct.name, i])),
  };
  PREP.set(map, c);
  return c;
}

/** 군 묶음의 바깥 윤곽(조각 선 모음). */
export function outlineOf(map, set) {
  let d = '';
  for (const e of map.edges) {
    const a = set.has(e.a);
    const b = e.b >= 0 && set.has(e.b);
    if (a !== b) d += seg(e.p, false, false);
  }
  return d;
}

function textWidth(text, size) {
  let w = 0;
  for (const ch of String(text)) w += /[ᄀ-ᇿ⺀-꓏가-힯豈-﫿]/.test(ch) ? 1 : 0.56;
  return w * size;
}

/**
 * state = {
 *   factions: { 키: { name, hue } },
 *   fills:  { 군 id: { f: 세력 키, lv: 'solid' | 'light' } },
 *   hatch:  { 군 id: 세력 키 },                 // 관직만 확인
 *   cities: { 성 이름: [{ f, kind: 'hold' | 'station' }] },
 *   court:  성 이름,
 *   here:   { regions: [군 id], city: 성 이름?, label }
 * }
 * opt = { theme, view: [x, y, w, h], k: 화면 px ÷ 지도 단위, detail: 0 | 1, idp: id 접두사 }
 */
export function renderMap(map, state = {}, opt = {}) {
  const themeName = MAP_THEMES[opt.theme] ? opt.theme : 'light';
  const T = MAP_THEMES[themeName];
  const hueIdx = HUE_INDEX[themeName];
  const C = prepareMap(map);
  const R = map.regions;
  const W = map.meta.w;
  const H = map.meta.h;
  const vb = opt.view || [0, 0, W, H];
  const k = opt.k || 1;
  const detail = opt.detail || 0;
  const idp = opt.idp || 'tmm';
  const px = (n) => +(n / k).toFixed(2);
  const ts = opt.ts || 1;
  const fs = (n) => +((n * ts) / k).toFixed(2);
  const factions = state.factions || {};
  const col = (f) => {
    const hue = (factions[f] && factions[f].hue) || 'gray';
    return (FACTION_HUES[hue] || FACTION_HUES.gray)[hueIdx];
  };
  // 어두운 바탕에서는 가는 선(빗금·주둔 고리·이름표 테두리)을 한 단계 밝게 그린다
  const colL = (f) => (T.lineMix ? mixHex(col(f), '#f4ecd6', T.lineMix) : col(f));
  const fname = (f) => (factions[f] && factions[f].name) || f;
  const inView = (x, y, m = 0) => x >= vb[0] - m && x <= vb[0] + vb[2] + m && y >= vb[1] - m && y <= vb[1] + vb[3] + m;

  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" class="tm-map" viewBox="${vb.join(' ')}" width="${Math.round(vb[2] * k)}" height="${Math.round(vb[3] * k)}" font-family="${FONT}" role="img" aria-label="형세도">`);

  // ---- 정의
  const usedF = new Set();
  Object.values(state.fills || {}).forEach((v) => usedF.add(v.f));
  Object.values(state.hatch || {}).forEach((f) => usedF.add(f));
  Object.values(state.cities || {}).forEach((arr) => arr.forEach((m) => usedF.add(m.f)));
  let defs = `<clipPath id="${idp}-land"><path d="${C.land}"/></clipPath><clipPath id="${idp}-outer"><path d="${C.outer}"/></clipPath>`;
  let fi = 0;
  const fid = new Map();
  for (const f of usedF) {
    fid.set(f, fi);
    const c = col(f);
    const hs = px(6.2);
    defs += `<pattern id="${idp}-h${fi}" width="${hs}" height="${hs}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="${hs}" stroke="${colL(f)}" stroke-width="${px(2.6)}"/></pattern>`;
    defs += `<radialGradient id="${idp}-g${fi}"><stop offset="0" stop-color="${c}" stop-opacity="${T.glow}"/><stop offset="0.55" stop-color="${c}" stop-opacity="${(T.glow * 0.5).toFixed(2)}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;
    fi++;
  }
  const hereSet = new Set();
  if (state.here && state.here.regions) {
    state.here.regions.forEach((id) => { if (C.byId.has(id)) hereSet.add(C.byId.get(id)); });
    if (hereSet.size) {
      defs += `<clipPath id="${idp}-here">${[...hereSet].map((i) => `<path d="${C.regionPath[i]}"/>`).join('')}</clipPath>`;
    }
  }
  const focusSet = new Set();
  (opt.focus || []).forEach((id) => { if (C.byId.has(id)) focusSet.add(C.byId.get(id)); });
  if (focusSet.size) {
    const fd = [...focusSet].map((i) => C.regionPath[i]).join('');
    defs += `<clipPath id="${idp}-focus"><path d="${fd}"/></clipPath>`
      + `<mask id="${idp}-dim" maskUnits="userSpaceOnUse" x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}"><rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="#fff"/><g clip-path="url(#${idp}-land)"><path d="${fd}" fill="#000"/></g></mask>`;
  }
  out.push(`<defs>${defs}</defs>`);

  // ---- 바탕
  out.push(`<rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="${T.sea}"/>`);
  out.push(`<path d="${C.coast}" fill="none" stroke="${T.shore}" stroke-width="${px(13)}" stroke-linejoin="round" stroke-opacity="0.55"/>`);
  out.push(`<path d="${C.outer}" fill="${T.outer}"/>`);
  if (C.sea) out.push(`<path d="${C.sea}" fill="${T.sea}"/>`);
  out.push(`<path d="${C.land}" fill="${T.land}"/>`);

  // ---- 영역(육지 윤곽으로 잘라 그림)
  out.push(`<g clip-path="url(#${idp}-land)">`);
  R.forEach((r, i) => {
    const fill = state.fills && state.fills[r.id];
    if (fill) {
      out.push(`<path class="tm-region" data-r="${i}" d="${C.regionPath[i]}" fill="${col(fill.f)}" fill-opacity="${fill.lv === 'solid' ? T.fillSolid : T.fillLight}"/>`);
    } else {
      out.push(`<path class="tm-region" data-r="${i}" d="${C.regionPath[i]}" fill="${T.land}" fill-opacity="0"/>`);
    }
  });
  R.forEach((r, i) => {
    const f = state.hatch && state.hatch[r.id];
    if (f == null) return;
    if (T.hatchBase) out.push(`<path d="${C.regionPath[i]}" fill="${col(f)}" fill-opacity="${T.hatchBase}" pointer-events="none"/>`);
    out.push(`<path d="${C.regionPath[i]}" fill="url(#${idp}-h${fid.get(f)})" fill-opacity="${T.hatch * 0.55}" pointer-events="none"/>`);
  });
  const glowR = Math.max(5.5, Math.min(15, px(34)));
  for (const [name, marks] of Object.entries(state.cities || {})) {
    const ci = C.cityByName.get(name);
    if (ci == null) continue;
    const ct = map.cities[ci];
    for (const m of marks) {
      if (m.kind !== 'hold') continue;
      out.push(`<circle cx="${ct.x}" cy="${ct.y}" r="${glowR}" fill="url(#${idp}-g${fid.get(m.f)})" pointer-events="none"/>`);
    }
  }
  out.push(`<path d="${C.comm}" fill="none" stroke="${T.comm}" stroke-width="${px(1.1)}" stroke-linejoin="round" stroke-linecap="round" stroke-opacity="0.75" pointer-events="none"/>`);
  out.push(`<path d="${C.prov}" fill="none" stroke="${T.prov}" stroke-width="${px(2.3)}" stroke-linejoin="round" stroke-linecap="round" pointer-events="none"/>`);
  out.push('</g>');

  // ---- 물길
  out.push(`<g clip-path="url(#${idp}-outer)" fill="none" stroke="${T.river}" stroke-linecap="round" stroke-linejoin="round" pointer-events="none">`);
  for (const rv of map.rivers) out.push(`<path d="${rv.d}" stroke-width="${px(rv.w * 2.1)}"/>`);
  for (const lk of map.lakes) out.push(`<path d="${lk.d}" fill="${T.lake}" stroke-width="${px(1.2)}"/>`);
  out.push('</g>');

  // ---- 해안선, 강역 가장자리
  out.push(`<path d="${C.frontier}" fill="none" stroke="${T.frontier}" stroke-width="${px(1.6)}" stroke-dasharray="${px(2)} ${px(5)}" stroke-linecap="round" pointer-events="none"/>`);
  out.push(`<path d="${C.coast}" fill="none" stroke="${T.coast}" stroke-width="${px(1.5)}" stroke-linejoin="round" pointer-events="none"/>`);

  // ---- 누른 권역 바깥은 어둡게, 권역 윤곽은 또렷하게
  if (focusSet.size) {
    out.push(`<rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="${T.dim || T.sea}" fill-opacity="${opt.dim != null ? opt.dim : 0.36}" mask="url(#${idp}-dim)" pointer-events="none"/>`);
    const same = hereSet.size === focusSet.size && [...focusSet].every((i) => hereSet.has(i));
    if (!same) {
      const fo = outlineOf(map, focusSet);
      out.push(`<g pointer-events="none" fill="none" stroke="${T.gold || T.prov}" stroke-width="${px(2.4)}" stroke-linejoin="round" stroke-linecap="round"><g clip-path="url(#${idp}-land)"><path d="${fo}"/></g><g clip-path="url(#${idp}-focus)"><path d="${C.coast + C.frontier}"/></g></g>`);
    }
  }

  // ---- 현재 위치 윤곽
  if (hereSet.size) {
    const od = outlineOf(map, hereSet);
    const coastish = C.coast + C.frontier;
    const draw = (stroke, w) => `<g clip-path="url(#${idp}-land)"><path d="${od}" fill="none" stroke="${stroke}" stroke-width="${px(w)}" stroke-linejoin="round" stroke-linecap="round"/></g>`
      + `<g clip-path="url(#${idp}-here)"><path d="${coastish}" fill="none" stroke="${stroke}" stroke-width="${px(w)}" stroke-linejoin="round" stroke-linecap="round"/></g>`;
    out.push(`<g class="tm-here" pointer-events="none">${draw(T.hereOut, 7.5)}${draw(T.hereIn, 3)}</g>`);
  }

  // ---- 이름표 배치
  const boxes = [];
  const free = (b) => boxes.every((o) => b[2] <= o[0] || b[0] >= o[2] || b[3] <= o[1] || b[1] >= o[3]);
  const texts = [];
  const under = [];
  const haloW = px(3.4);
  const drawText = (x, y, text, size, o = {}) => {
    (o.under ? under : texts).push(`<text x="${+x.toFixed(1)}" y="${+y.toFixed(1)}" font-size="${size}" text-anchor="${o.anchor || 'start'}" fill="${o.fill || T.ink}"`
      + (o.opacity != null ? ` fill-opacity="${o.opacity}"` : '')
      + (o.weight ? ` font-weight="${o.weight}"` : '')
      + (o.spacing ? ` letter-spacing="${o.spacing}"` : '')
      + (o.italic ? ' font-style="italic"' : '')
      + (o.halo === false ? '' : ` stroke="${o.haloColor || T.halo}" stroke-width="${haloW}" stroke-opacity="${o.haloOpacity != null ? o.haloOpacity : 0.85}" stroke-linejoin="round" paint-order="stroke"`)
      + ` pointer-events="none">${esc(text)}</text>`);
  };
  /** 점 옆 이름표. 자리가 없으면 false. */
  const pointLabel = (x, y, text, size, gap, o = {}) => {
    const w = textWidth(text, size) + (o.spacing ? o.spacing * String(text).length : 0);
    const hh = size * 0.6;
    const cands = [
      ['start', x + gap, y + size * 0.35, [x + gap, y - hh, x + gap + w, y + hh]],
      ['end', x - gap, y + size * 0.35, [x - gap - w, y - hh, x - gap, y + hh]],
      ['middle', x, y - gap - size * 0.2, [x - w / 2, y - gap - size * 1.1, x + w / 2, y - gap]],
      ['middle', x, y + gap + size * 0.9, [x - w / 2, y + gap, x + w / 2, y + gap + size * 1.2]],
    ];
    for (const [anchor, tx, ty, b] of cands) {
      if (free(b)) {
        boxes.push(b);
        drawText(tx, ty, text, size, { ...o, anchor });
        return true;
      }
    }
    if (o.force) {
      const [anchor, tx, ty, b] = cands[0];
      boxes.push(b);
      drawText(tx, ty, text, size, { ...o, anchor });
      return true;
    }
    return false;
  };
  /** 가운데 맞춘 넓은 이름표. */
  const areaLabel = (x, y, text, size, o = {}) => {
    const w = textWidth(text, size) + (o.spacing ? o.spacing * String(text).length : 0);
    const tries = o.tries || [[0, 0], [0, -size * 1.1], [0, size * 1.1], [size * 1.4, 0], [-size * 1.4, 0]];
    for (const [dx, dy] of tries) {
      const b = [x + dx - w / 2, y + dy - size * 0.62, x + dx + w / 2, y + dy + size * 0.62];
      if (free(b) || o.force) {
        boxes.push(b);
        drawText(x + dx, y + dy + size * 0.35, text, size, { ...o, anchor: 'middle' });
        return [x + dx, y + dy];
      }
    }
    return null;
  };
  /** 색 점이 붙은 세력 이름표. */
  const pills = [];
  const factionPill = (x, y, f, o = {}) => {
    const size = fs(o.size || 15);
    const text = o.text || fname(f);
    const w = textWidth(text, size) + size * 1.75;
    const h = size * 1.55;
    const tries = o.tries || [[0, 0], [0, -h * 1.1], [0, h * 1.1], [w * 0.6, 0], [-w * 0.6, 0], [0, -h * 2.2], [0, h * 2.2]];
    for (const [dx, dy] of tries) {
      const b = [x + dx - w / 2, y + dy - h / 2, x + dx + w / 2, y + dy + h / 2];
      const m = px(4);
      if (b[0] < vb[0] + m || b[2] > vb[0] + vb[2] - m || b[1] < vb[1] + m || b[3] > vb[1] + vb[3] - m) continue;   // 화면 밖으로 잘리는 자리는 쓰지 않는다
      if (free(b) || o.force) {
        boxes.push(b);
        pills.push(`<g pointer-events="none"><rect x="${b[0].toFixed(1)}" y="${b[1].toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${(h / 2).toFixed(1)}" fill="${T.pill}" fill-opacity="0.94" stroke="${colL(f)}" stroke-width="${px(1.6)}"/>`
          + `<circle cx="${(b[0] + size * 0.72).toFixed(1)}" cy="${(y + dy).toFixed(1)}" r="${(size * 0.34).toFixed(1)}" fill="${col(f)}"/>`
          + `<text x="${(b[0] + size * 1.25).toFixed(1)}" y="${(y + dy + size * 0.35).toFixed(1)}" font-size="${size}" font-weight="700" fill="${T.ink}">${esc(text)}</text></g>`);
        return true;
      }
    }
    return false;
  };

  // 주 이름
  const provText = [];
  map.provinces.forEach((p) => {
    if (!inView(p.lx, p.ly) || opt.provLabels === false) return;
    const size = fs(detail > 0 ? 24 : 21);
    const name = p.name.replace(/\(.*\)$/, '');
    const got = areaLabel(p.lx, p.ly, name, size, { weight: 800, spacing: px(5), fill: T.ink, opacity: 0.55, halo: false, under: true, force: true });
    if (got) {
      const hs = fs(11.5);
      drawText(got[0], got[1] + size * 0.35 + hs * 1.15, p.hanja, hs, { anchor: 'middle', fill: T.ink, opacity: 0.45, halo: false, under: true, spacing: px(2) });
      boxes.push([got[0] - hs * 1.6, got[1] + size * 0.5, got[0] + hs * 1.6, got[1] + size * 0.5 + hs * 1.4]);
    }
  });

  // 성 점
  const dots = [];
  const cityShown = [];
  const marksOf = (name) => (state.cities && state.cities[name]) || [];
  const hereCity = state.here && state.here.city;
  map.cities.forEach((ct) => {
    const marks = marksOf(ct.name);
    const outside = focusSet.size > 0 && !focusSet.has(ct.region);
    const show = ct.rank <= (outside ? 1 : detail > 0 ? 3 : detail < 0 ? 1 : 2) || marks.length || state.court === ct.name || hereCity === ct.name;
    if (!show || !inView(ct.x, ct.y, focusSet.size ? -px(7) : 4)) return;
    cityShown.push(ct);
  });
  cityShown.sort((a, b) => (marksOf(b.name).length ? 1 : 0) - (marksOf(a.name).length ? 1 : 0) || a.rank - b.rank);
  for (const ct of cityShown) {
    const marks = marksOf(ct.name);
    const hold = marks.find((m) => m.kind === 'hold');
    const station = marks.find((m) => m.kind === 'station');
    const r = fs(ct.rank === 1 ? 4.6 : ct.rank === 2 ? 3.6 : 3);
    let s = '';
    if (station) s += `<circle cx="${ct.x}" cy="${ct.y}" r="${(r + px(3.6)).toFixed(2)}" fill="none" stroke="${colL(station.f)}" stroke-width="${px(2.4)}" stroke-dasharray="${px(3.4)} ${px(2.2)}"/>`;
    if (hold) {
      s += `<circle cx="${ct.x}" cy="${ct.y}" r="${(r + px(1)).toFixed(2)}" fill="${col(hold.f)}" stroke="${T.dotRing}" stroke-width="${px(1.8)}"/>`;
    } else if (ct.rank === 1) {
      s += `<circle cx="${ct.x}" cy="${ct.y}" r="${r}" fill="${T.dotRing}" stroke="${T.dot}" stroke-width="${px(1.6)}"/><circle cx="${ct.x}" cy="${ct.y}" r="${(r * 0.42).toFixed(2)}" fill="${T.dot}"/>`;
    } else {
      s += `<circle cx="${ct.x}" cy="${ct.y}" r="${r}" fill="${T.dot}" stroke="${T.dotRing}" stroke-width="${px(1.2)}"/>`;
    }
    dots.push(`<g class="tm-city" data-c="${esc(ct.name)}">${s}</g>`);
    const rr = r + px(station ? 5 : 2);
    boxes.push([ct.x - rr, ct.y - rr, ct.x + rr, ct.y + rr]);
  }

  // 조정 표식
  const seals = [];
  if (state.court && C.cityByName.has(state.court)) {
    const ct = map.cities[C.cityByName.get(state.court)];
    const s = fs(15);
    const x0 = ct.x - s - px(7);
    const y0 = ct.y - s - px(5);
    seals.push(`<g pointer-events="none"><rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${s}" height="${s}" rx="${px(2.5)}" fill="${T.accent}"/><text x="${(x0 + s / 2).toFixed(1)}" y="${(y0 + s * 0.8).toFixed(1)}" font-size="${fs(11.5)}" font-weight="700" text-anchor="middle" fill="#fff">帝</text></g>`);
    boxes.push([x0, y0, x0 + s, y0 + s]);
  }

  // 현재 위치 표식
  const pins = [];
  if (state.here) {
    let hx = null;
    let hy = null;
    if (hereCity && C.cityByName.has(hereCity)) {
      const ct = map.cities[C.cityByName.get(hereCity)];
      hx = ct.x; hy = ct.y;
    } else if (hereSet.size) {
      const arr = [...hereSet].map((i) => R[i]);
      hx = arr.reduce((s, r) => s + r.lx, 0) / arr.length;
      hy = arr.reduce((s, r) => s + r.ly, 0) / arr.length;
    }
    if (hx != null && hereCity) {
      pins.push(`<circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="${px(11)}" fill="none" stroke="${T.accent}" stroke-width="${px(2.6)}" pointer-events="none"/>`);
    }
    if (hx != null && state.here.label) {
      const size = fs(14);
      const text = state.here.label;
      const w = textWidth(text, size) + size * 1.1;
      const h = size * 1.6;
      let top = hy;
      let bottom = hy;
      if (!hereCity && hereSet.size) {
        for (const i of hereSet) { top = Math.min(top, R[i].ly, R[i].sy); bottom = Math.max(bottom, R[i].ly, R[i].sy); }
      }
      const up = top - hy - h * 1.5;
      const down = bottom - hy + h * 1.5;
      const tries = [[0, up], [w * 0.5, up], [-w * 0.5, up], [0, down], [w * 0.5, down], [-w * 0.5, down], [0, up - h * 1.2]];
      for (const [dx, dy] of tries) {
        const m = px(6);
        const cx = Math.min(vb[0] + vb[2] - w / 2 - m, Math.max(vb[0] + w / 2 + m, hx + dx));
        const cy = Math.min(vb[1] + vb[3] - h / 2 - m, Math.max(vb[1] + h / 2 + m, hy + dy));
        const b = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
        if (!free(b) && dy !== tries[tries.length - 1][1]) continue;
        boxes.push(b);
        pins.push(`<g pointer-events="none"><rect x="${b[0].toFixed(1)}" y="${b[1].toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${px(4)}" fill="${T.accent}"/><text x="${cx.toFixed(1)}" y="${(cy + size * 0.36).toFixed(1)}" font-size="${size}" font-weight="700" text-anchor="middle" fill="#fff">${esc(text)}</text></g>`);
        break;
      }
    }
  }

  // 세력 이름표: 채운 덩어리마다 하나, 성만 가진 세력은 가장 큰 성 옆에 하나
  const labelled = new Set();
  const fillOf = (i) => (state.fills && state.fills[R[i].id] ? state.fills[R[i].id].f : null);
  const seen = new Set();
  const comps = [];
  R.forEach((r, i) => {
    const f = fillOf(i);
    if (f == null || seen.has(i)) return;
    const comp = [];
    const stack = [i];
    seen.add(i);
    while (stack.length) {
      const cur = stack.pop();
      comp.push(cur);
      for (const nb of C.adj[cur]) {
        if (!seen.has(nb) && fillOf(nb) === f) { seen.add(nb); stack.push(nb); }
      }
    }
    comps.push({ f, comp });
  });
  comps.sort((a, b) => b.comp.length - a.comp.length);
  for (const { f, comp } of comps) {
    if (labelled.has(f) && comp.length < 3) continue;
    const mx = comp.reduce((s, i) => s + R[i].lx, 0) / comp.length;
    const my = comp.reduce((s, i) => s + R[i].ly, 0) / comp.length;
    let best = comp[0];
    let bd = Infinity;
    for (const i of comp) {
      const d = (R[i].lx - mx) ** 2 + (R[i].ly - my) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    if (!inView(R[best].lx, R[best].ly)) continue;
    if (factionPill(R[best].lx, R[best].ly, f)) labelled.add(f);
  }
  const pillSize = fs(15);
  const pillH = pillSize * 1.55;
  const around = (f) => {
    const w = textWidth(fname(f), pillSize) + pillSize * 1.75;
    const dx = w * 0.5 + px(9);
    const dy = pillH * 0.5 + px(9);
    return [[0, -dy - px(4)], [0, dy + px(4)], [dx, -dy], [-dx, -dy], [dx, dy], [-dx, dy], [dx + px(8), 0], [-dx - px(8), 0], [0, -dy * 2.2], [0, dy * 2.2]];
  };
  // 누른 권역 바깥의 성이면 이름표를 권역 반대쪽에 먼저 놓아 본다
  let fcx = 0;
  let fcy = 0;
  focusSet.forEach((i) => { fcx += R[i].lx / focusSet.size; fcy += R[i].ly / focusSet.size; });
  const awayFirst = (ct, tries) => (focusSet.size && !focusSet.has(ct.region)
    ? tries.slice().sort((a, b) => ((ct.x + b[0] - fcx) ** 2 + (ct.y + b[1] - fcy) ** 2) - ((ct.x + a[0] - fcx) ** 2 + (ct.y + a[1] - fcy) ** 2))
    : tries);
  const pending = [];
  for (const ct of cityShown) {
    for (const m of marksOf(ct.name)) {
      if (labelled.has(m.f)) continue;
      if (factionPill(ct.x, ct.y, m.f, { tries: awayFirst(ct, around(m.f)) })) labelled.add(m.f);
      else if (!pending.some((q) => q.f === m.f)) pending.push({ f: m.f, ct });
    }
  }
  // 관직만 확인되는 세력: 빗금 영역 한가운데에 가장 가까운 군에
  const hatchBy = new Map();
  for (const [rid, f] of Object.entries(state.hatch || {})) {
    if (!C.byId.has(rid)) continue;
    if (!hatchBy.has(f)) hatchBy.set(f, []);
    hatchBy.get(f).push(R[C.byId.get(rid)]);
  }
  for (const [f, arr] of hatchBy) {
    if (labelled.has(f)) continue;
    const mx = arr.reduce((t, r) => t + r.lx, 0) / arr.length;
    const my = arr.reduce((t, r) => t + r.ly, 0) / arr.length;
    const sorted = arr.slice().sort((p, q) => ((p.lx - mx) ** 2 + (p.ly - my) ** 2) - ((q.lx - mx) ** 2 + (q.ly - my) ** 2));
    for (const r of sorted.slice(0, 3)) {
      if (inView(r.lx, r.ly) && factionPill(r.lx, r.ly, f, { tries: [[0, 0], [0, -pillH * 1.1], [0, pillH * 1.1]] })) { labelled.add(f); break; }
    }
  }
  for (const q of pending) {
    if (labelled.has(q.f)) continue;
    factionPill(q.ct.x, q.ct.y, q.f, { tries: [around(q.f)[0]], force: true });
    labelled.add(q.f);
  }

  // 성 이름
  for (const ct of cityShown) {
    const marks = marksOf(ct.name);
    const size = fs(ct.rank === 1 ? 15.5 : ct.rank === 2 ? 13.5 : 12.5);
    const gap = fs(ct.rank === 1 ? 7.5 : 6.5) + (marks.some((m) => m.kind === 'station') ? fs(4) : 0);
    pointLabel(ct.x, ct.y, ct.name, size, gap, { weight: ct.rank <= 2 || marks.length ? 700 : 500, force: ct.rank === 1 || marks.length > 0 });
  }

  // 군 이름
  if (detail > 0) {
    const shownNames = new Set(cityShown.map((c) => c.name));
    R.forEach((r, i) => {
      if (!inView(r.lx, r.ly)) return;
      if (focusSet.size && !focusSet.has(i)) return;
      const bare = r.name.replace(/\(.*\)$/, '').replace(/(국|군)$/, '');
      if (shownNames.has(r.name) || shownNames.has(bare) || shownNames.has(r.seat) && r.seat === bare) return;
      areaLabel(r.lx, r.ly, r.name, fs(12), { fill: T.ink2, weight: 500, haloOpacity: 0.7 });
    });
  }

  // 강, 이웃
  for (const rv of map.rivers) {
    if ((rv.w < 1 && detail <= 0) || (rv.w < 1.4 && detail < 0)) continue;
    if (inView(rv.lx, rv.ly)) areaLabel(rv.lx, rv.ly - px(9), rv.name, fs(11.5), { fill: T.riverInk, italic: true, haloOpacity: 0.7, tries: [[0, 0], [0, px(20)], [px(30), 0], [-px(30), 0]] });
  }
  for (const nb of map.neighbors) {
    if (inView(nb.x, nb.y)) areaLabel(nb.x, nb.y, nb.name, fs(14), { fill: T.faint, spacing: px(4), halo: false, under: true, weight: 600, tries: [[0, 0]] });
  }

  out.push(under.join(''));
  out.push(dots.join(''));
  out.push(seals.join(''));
  out.push(texts.join(''));
  out.push(pills.join(''));
  out.push(pins.join(''));
  out.push('</svg>');
  return out.join('');
}


function mixHex(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

// 'stripes' stores partial claims. All cities in the same disputed area share
// one paint server. An explicit capture or manual edit clears stripes there.
export function occupationGroups(region,cells) {
  const groups = [], disputed = new Map();
  for (const z of region.zones) {
    const {owner,stripes} = cells.get(z.id);
    if (!stripes.length) {
      groups.push({zones:[z],owners:[owner],partial:false,hatch:false});
      continue;
    }
    const key = JSON.stringify([...stripes].sort());
    if (!disputed.has(key)) {
      const g = {zones:[],owners:[...stripes],partial:true,hatch:false};
      disputed.set(key,g);
      groups.push(g);
    }
    disputed.get(key).zones.push(z);
  }
  for (const g of disputed.values()) {
    if (g.owners.length>1) continue;
    // A historical record for one city cannot identify the other party
    // across an entire province. Only keep a common, known prior holder.
    const other = cells.get(g.zones[0].id).owner;
    if (other && other!==g.owners[0] && g.zones.every(z=>cells.get(z.id).owner===other))
      g.owners.unshift(other);
    else g.hatch = true;
  }
  return groups;
}

// Area to the left of x = integral of min(x, longitude) dy along the outline.
// Shared edges cancel, even for a concave region or a city excluded in the middle.
export function occupationCuts(zones,count) {
  if (count<2) return [];
  if (zones.length===1 && zones[0].cuts?.[count]) return zones[0].cuts[count];
  const edges=[];
  for (const z of zones) {
    const pts=(z.contour || z.points).split(' ').map(p=>p.split(',').map(Number));
    for (let i=0;i<pts.length;i++) {
      const [x,y]=pts[i], [u,v]=pts[(i+1)%pts.length];
      if (y!==v) edges.push({lo:Math.min(x,u),hi:Math.max(x,u),dy:v-y});
    }
  }
  function area(cut) {
    let sum=0;
    for (const {lo,hi,dy} of edges) {
      const avg = cut>=hi ? (lo+hi)/2 : cut<=lo ? cut : cut-(cut-lo)**2/(2*(hi-lo));
      sum+=dy*avg;
    }
    return sum;
  }
  const total=area(360);
  return Array.from({length:count-1},(_,i)=>{
    let lo=0,hi=360;
    const target=total*(i+1)/count;
    for(let n=0;n<20;n++) {
      const x=(lo+hi)/2;
      if (area(x)<target) lo=x;
      else hi=x;
    }
    return +((lo+hi)/2).toFixed(3);
  });
}

export const hatchInk = color => color.startsWith('#') ? mixHex(color,'#edf5e8',.115) : color;

export function occupationPaint(key, {colors,cuts,hatch}, width, scale=1) {
  if (hatch) {
    const gap = 6.5*scale;
    const defs = `<pattern id="${key}" patternUnits="userSpaceOnUse" width="${gap}" height="${gap}" patternTransform="rotate(45)">
      <rect width="${gap}" height="${gap}" fill="#0c1a14"/><rect x="${gap/2}" width="${.9*scale}" height="${gap}" fill="${hatchInk(colors[0])}"/></pattern>`;
    return {defs,fill:`url(#${key})`};
  }
  if (colors.length === 1) return {defs:'',fill:colors[0]};
  const edges = cuts && [0,...cuts,width];
  const coords = edges ? `gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${width}" y2="0"` : '';
  const stops = colors.map((color,j) => [j,j+1].map(i=>
    `<stop offset="${edges ? edges[i]/width : i/colors.length}" stop-color="${color}"/>`).join('')).join('');
  const defs = `<linearGradient id="${key}" ${coords}>${stops}</linearGradient>`;
  return {defs,fill:`url(#${key})`};
}

/** 권역의 상세 지도 범위(가로세로 비율 aspect = 너비 ÷ 높이에 맞춰 넓힌다). */
export function areaView(map, areaId, aspect = 1.25, pad = 0.14) {
  const a = map.overview.areas.find((x) => x.id === areaId);
  if (!a) return [0, 0, map.meta.w, map.meta.h];
  let [x0, y0, x1, y1] = a.view;
  const m = Math.max(x1 - x0, y1 - y0) * pad;
  x0 -= m; y0 -= m; x1 += m; y1 += m;
  let w = x1 - x0;
  let h = y1 - y0;
  if (w / h < aspect) { const nw = h * aspect; x0 -= (nw - w) / 2; w = nw; } else { const nh = w / aspect; y0 -= (nh - h) / 2; h = nh; }
  x0 = Math.max(-20, Math.min(map.meta.w + 20 - w, x0));
  y0 = Math.max(-20, Math.min(map.meta.h + 20 - h, y0));
  return [+x0.toFixed(1), +y0.toFixed(1), +w.toFixed(1), +h.toFixed(1)];
}

/**
 * 큰 지도(개략도). 권역마다 통째로 한 색을 칠하고 이름과 세력만 적는다. 권역을 누르면 상세 지도를 연다.
 * st = {
 *   factions: { 키: { name, hue } },
 *   areas:  { 권역 id: [세력 키 | { f, name }] },   // 첫 번째가 채움 색. 없으면 '기록 없음' 색
 *   courts: [권역 id],                               // 황제·조정이 있는 권역
 *   here:   권역 id
 * }
 * opt = { k: 화면 px ÷ 지도 단위, ts: 글자 배율, idp }
 */
export function renderOverview(map, st = {}, opt = {}) {
  const O = map.overview;
  const T = MAP_THEMES.ink;
  const k = opt.k || 1;
  const ts = opt.ts || 1;
  const idp = opt.idp || 'tmo';
  const px = (n) => +(n / k).toFixed(2);
  const fs = (n) => +((n * ts) / k).toFixed(2);
  const factions = st.factions || {};
  const col = (f) => (st.occupation && factions[f]?.color) || (FACTION_HUES[(factions[f] && factions[f].hue) || 'gray'] || FACTION_HUES.gray)[2];
  const chain = (id, cont) => seg(O.chains[Math.abs(id) - 1], id < 0, cont);
  const areaD = O.areas.map((a) => a.rings.map((r) => r.map((id, n) => chain(id, n > 0)).join('') + 'Z').join(''));
  const landD = O.land.map(ring).join('') + O.islands.filter((i) => i.area >= 0).map((i) => ring(i.p)).join('');
  const outerD = O.outer.map(ring).join('') + O.islands.filter((i) => i.area < 0).map((i) => ring(i.p)).join('');
  const holders = (id) => ((st.areas && st.areas[id]) || []).map((h) => (typeof h === 'string' ? { f: h, name: (factions[h] && factions[h].name) || h } : { f: h.f, name: h.name || (factions[h.f] && factions[h.f].name) || h.f, st: !!h.st }));
  // 머물기만 한 세력(st)은 권역을 칠하지 않고 점과 이름으로만 보인다
  const ownerOf = (hs) => hs.find((h) => !h.st) || null;
  const hereIdx = O.areas.findIndex((a) => a.id === st.here);
  const courts = new Set(st.courts || []);

  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" class="tm-map tm-overview" viewBox="0 0 ${O.w} ${O.h}" width="${Math.round(O.w * k)}" height="${Math.round(O.h * k)}" font-family="${FONT}" role="img" aria-label="형세도 큰 지도">`);
  out.push(`<defs><clipPath id="${idp}-land"><path d="${landD}"/></clipPath>${hereIdx >= 0 ? `<clipPath id="${idp}-here"><path d="${areaD[hereIdx]}"/></clipPath>` : ''}</defs>`);
  out.push(`<rect width="${O.w}" height="${O.h}" fill="${T.sea}"/>`);
  out.push(`<path d="${outerD}" fill="${T.outer}"/>`);

  // 권역 채움
  const occupationFills = [];
  out.push(`<g clip-path="url(#${idp}-land)">`);
  O.areas.forEach((a, i) => {
    const hs = holders(a.id);
    const own = ownerOf(hs);
    let fill = own ? col(own.f) : T.none;
    const paint = st.occupation?.[a.id];
    if (paint) {
      const layer = occupationPaint(idp+'-area-'+i,paint,O.w,.9/k);
      occupationFills[i] = fill = layer.fill;
      if (layer.defs) out.push(`<defs>${layer.defs}</defs>`);
    } else if (i === hereIdx) fill = mixHex(fill, '#f4ecd6', 0.2);
    out.push(`<path class="tm-area" data-a="${esc(a.id)}" d="${areaD[i]}" fill="${fill}"/>`);
  });
  O.islands.forEach((isl) => {
    if (isl.area < 0) return;
    const hs = holders(O.areas[isl.area].id);
    const fill = occupationFills[isl.area] || (ownerOf(hs) ? col(ownerOf(hs).f) : T.none);
    out.push(`<path d="${ring(isl.p)}" fill="${fill}" pointer-events="none"/>`);
  });
  out.push(`<g fill="none" stroke="${T.river}" stroke-opacity="0.55" stroke-linecap="round" pointer-events="none">${O.rivers.filter((r) => r.w >= 1.4).map((r) => `<path d="${r.d}" stroke-width="${px(1.7)}"/>`).join('')}</g>`);
  out.push(`<path d="${O.inner.map((i) => seg(O.chains[i], false, false)).join('')}" fill="none" stroke="${T.gold}" stroke-opacity="0.8" stroke-width="${px(1.15)}" stroke-linejoin="round" stroke-linecap="round" pointer-events="none"/>`);
  out.push('</g>');
  out.push(`<path d="${landD}" fill="none" stroke="${T.gold}" stroke-width="${px(1.3)}" stroke-linejoin="round" pointer-events="none"/>`);

  // 현재 위치: 굵은 미색 윤곽
  if (hereIdx >= 0) {
    const draw = (stroke, w, op) => `<g clip-path="url(#${idp}-land)"><path d="${areaD[hereIdx]}" fill="none" stroke="${stroke}" stroke-opacity="${op}" stroke-width="${px(w)}" stroke-linejoin="round"/></g>`
      + `<g clip-path="url(#${idp}-here)"><path d="${landD}" fill="none" stroke="${stroke}" stroke-opacity="${op}" stroke-width="${px(w)}" stroke-linejoin="round"/></g>`;
    out.push(`<g class="tm-here" pointer-events="none">${draw(T.hereOut, 6.4, 0.55)}${draw(T.hereIn, 2.8, 1)}</g>`);
  }

  // 같은 세력이 잇달아 쥔 권역들은 색으로 이미 구별되므로 세력 이름을 한 군데에만 적는다.
  // 조정이 있는 권역이 있으면 거기에, 없으면 덩어리 한가운데에 가장 가까운 권역에 적는다.
  const chainAreas = new Map();
  O.areas.forEach((a, i) => a.rings.forEach((r) => r.forEach((id) => {
    const c = Math.abs(id);
    if (!chainAreas.has(c)) chainAreas.set(c, []);
    chainAreas.get(c).push(i);
  })));
  const adj = O.areas.map(() => new Set());
  chainAreas.forEach((arr) => { if (arr.length === 2 && arr[0] !== arr[1]) { adj[arr[0]].add(arr[1]); adj[arr[1]].add(arr[0]); } });
  const soleKey = O.areas.map((a) => { const hs = holders(a.id); return hs.length === 1 && !hs[0].st ? hs[0].f + '|' + hs[0].name : null; });
  const showHold = O.areas.map(() => true);
  const seenArea = new Set();
  O.areas.forEach((a, i) => {
    if (soleKey[i] == null || seenArea.has(i)) return;
    const comp = [];
    const stack = [i];
    seenArea.add(i);
    while (stack.length) {
      const c = stack.pop();
      comp.push(c);
      adj[c].forEach((n) => { if (!seenArea.has(n) && soleKey[n] === soleKey[i]) { seenArea.add(n); stack.push(n); } });
    }
    if (comp.length < 2) return;
    let best = comp.find((c) => courts.has(O.areas[c].id));
    if (best == null) {
      const mx = comp.reduce((t, c) => t + O.areas[c].lx, 0) / comp.length;
      const my = comp.reduce((t, c) => t + O.areas[c].ly, 0) / comp.length;
      best = comp.reduce((p, c) => (((O.areas[c].lx - mx) ** 2 + (O.areas[c].ly - my) ** 2) < ((O.areas[p].lx - mx) ** 2 + (O.areas[p].ly - my) ** 2) ? c : p), comp[0]);
    }
    comp.forEach((c) => { showHold[c] = c === best; });
  });

  // 이름표: 권역 이름 + 세력
  const halo = (w, op) => ` stroke="${T.halo}" stroke-opacity="${(op * 0.84).toFixed(2)}" stroke-width="${px(w * 0.88)}" stroke-linejoin="round" paint-order="stroke"`;
  O.areas.forEach((a, i) => {
    const hs = holders(a.id);
    const cap = a.lr;                       // 이름표 상자의 반너비 여유(세로는 그 LAB_AY배)
    let nameSize = fs(15.5);
    let subSize = fs(11);
    const widthOf = () => {
      let w = textWidth(a.name, nameSize);
      if (a.id !== a.name) w += subSize * 2.3;
      if (courts.has(a.id)) w += nameSize * 1.05;
      return w;
    };
    const holdW = () => hs.reduce((w, h, n) => w + textWidth(h.name, subSize) + (hs.length > 1 || h.st ? subSize * 0.95 : 0) + (n ? subSize * 0.75 : 0), 0);
    const need = () => Math.max(widthOf(), holdW()) / 2;
    if (need() > cap * 1.25) { nameSize = fs(13.5); subSize = fs(10); }
    // 좁은 화면에서 세력 줄이 이웃 권역으로 넘치면 괄호 속 설명(‘유비(예주목)’의 관직)은 뺀다. 상세 지도와 지역 카드에는 그대로 보인다
    if (holdW() / 2 > cap * 1.25) hs.forEach((h) => { h.name = h.name.replace(/\s*[(（][^)）]*[)）]/g, '') || h.name; });
    const owned = !!ownerOf(hs);
    if (st.occupation && holdW() > 2.5 * cap && hs.length > 1) {
      hs.splice(0,hs.length,{f:hs[0].f,name:hs.length+'세력'});
    }
    if (!showHold[i]) hs.length = 0;
    const lines = hs.length ? 2 : 1;
    const total = nameSize + (lines > 1 ? subSize * 1.45 : 0);
    let y = a.ly - total / 2 + nameSize * 0.86;
    const x = a.lx;
    const g = [];
    // 첫 줄: 권역 이름 (+ 작은 한자, 조정 표식)
    const w1 = widthOf();
    let cx = x - w1 / 2;
    const nw = textWidth(a.name, nameSize);
    g.push(`<text x="${(cx + nw / 2).toFixed(1)}" y="${y.toFixed(1)}" font-size="${nameSize}" font-weight="800" text-anchor="middle" fill="${owned ? T.ink : T.ink2}"${halo(3, 0.5)}>${esc(a.name)}</text>`);
    cx += nw;
    if (a.id !== a.name) {
      g.push(`<text x="${(cx + subSize * 0.25).toFixed(1)}" y="${y.toFixed(1)}" font-size="${(subSize * 0.95).toFixed(2)}" font-weight="600" fill="${T.ink}" fill-opacity="0.8"${halo(2.4, 0.45)}>${esc(a.hanja)}</text>`);
      cx += subSize * 2.3;
    }
    if (courts.has(a.id)) {
      const sz = nameSize * 0.86;
      const sx = cx + nameSize * 0.19;
      const sy = y - nameSize * 0.8;
      g.push(`<rect x="${sx.toFixed(1)}" y="${sy.toFixed(1)}" width="${sz.toFixed(1)}" height="${sz.toFixed(1)}" rx="${px(2)}" fill="${T.accent}"/><text x="${(sx + sz / 2).toFixed(1)}" y="${(sy + sz * 0.8).toFixed(1)}" font-size="${(sz * 0.74).toFixed(2)}" font-weight="700" text-anchor="middle" fill="#fff">帝</text>`);
    }
    // 둘째 줄: 세력
    if (hs.length) {
      y += subSize * 1.45;
      let hx = x - holdW() / 2;
      hs.forEach((h, n) => {
        if (n) hx += subSize * 0.75;
        if (hs.length > 1 || h.st) {
          g.push(`<circle cx="${(hx + subSize * 0.36).toFixed(1)}" cy="${(y - subSize * 0.36).toFixed(1)}" r="${(subSize * 0.34).toFixed(2)}" fill="${col(h.f)}" stroke="${T.ink}" stroke-width="${px(1)}"/>`);
          hx += subSize * 0.95;
        }
        const w = textWidth(h.name, subSize);
        g.push(`<text x="${hx.toFixed(1)}" y="${y.toFixed(1)}" font-size="${subSize}" font-weight="600" fill="${T.ink}" fill-opacity="0.93"${halo(2.6, 0.5)}>${esc(h.name)}</text>`);
        hx += w;
      });
    }
    // 이름표가 이웃 권역 위로 넘쳐도(예주의 ‘유비’가 회남 위에 걸림) 이름표를 누르면 이 권역이 열리게, 이름표 크기의 보이지 않는 누름 자리를 깐다
    const bw = Math.max(w1, hs.length ? holdW() : 0) + px(10), bh = total + px(8);
    const bx = x - bw / 2, by = a.ly - total / 2 - px(4);
    out.push(`<path class="tm-area tm-labhit" aria-hidden="true" data-a="${esc(a.id)}" d="M${bx.toFixed(1)} ${by.toFixed(1)}h${bw.toFixed(1)}v${bh.toFixed(1)}h${(-bw).toFixed(1)}z" fill="#000" fill-opacity="0"/>`);
    out.push(`<g pointer-events="none">${g.join('')}</g>`);
  });

  out.push('</svg>');
  return out.join('');
}

// Frame the selectable cells with the same coast, adjacent regions and rivers as
// the overview. Neighbouring land is only for orientation and has no hit targets.
export function detailContext(map, region) {
  if (!region.transform) return { land:'', rivers:'' };
  const o = map.overview;
  const matrix = 'matrix(' + region.transform.join(' ') + ')';
  const land = o.land.map(ring).join('') + o.islands.map(i => ring(i.p)).join('');
  const rim = new Set(o.areas.find(a=>a.id===region.id).rings.flat().map(n=>Math.abs(n)-1));
  const borders = o.inner.filter(i=>!rim.has(i)).map(i => seg(o.chains[i],false,false)).join('');
  const attrs = `transform="${matrix}" pointer-events="none" aria-hidden="true"`;
  // 형주에서는 벌려 놓은 두 강변의 거점 사이로 장강을 지나게 한다.
  const water = region.id === '형주'
    ? `<path stroke-width="3.1" d="M-3 167 C17 173 30 187 34 197 S53 211 67 210 Q99 205 106 219 C111 232 129 226 139 224 S159 222 173 224 Q181 227 188 215 C199 199 221 199 240 207 S255 241 280 249 S299 279 326 267 S341 244 364 241"/>
       <path stroke-width="1.28" d="M63 -4 C96 18 64 38 86 65 S110 80 99 109 Q88 135 125 142 T171 150 Q189 155 191 179 T202 205"/>`
    : `<g transform="${matrix}" clip-path="url(#oc-continent)">${o.rivers.map(r => `<path d="${r.d}" stroke-width="${1.52*r.w}" vector-effect="non-scaling-stroke"/>`).join('')}</g>`;
  return {
    land: `<g ${attrs}><defs><clipPath id="oc-continent"><path d="${land}"/></clipPath></defs>
      <path d="${land}" fill="#1c2620" stroke="#41493e" vector-effect="non-scaling-stroke"/>
      <path d="${borders}" clip-path="url(#oc-continent)" stroke="#414b3f" fill="none" vector-effect="non-scaling-stroke"/></g>`,
    rivers: `<g aria-hidden="true" pointer-events="none" fill="none" stroke="#2585ae" stroke-opacity=".92" stroke-linecap="round">${water}</g>`
  };
}
