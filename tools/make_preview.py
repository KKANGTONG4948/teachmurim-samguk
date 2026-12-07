# -*- coding: utf-8 -*-
"""지도 시안 그림을 만든다: map.json + src/mapdraw.js + 예시 형세 → HTML → PNG(헤드리스 브라우저).

    python tools/make_preview.py [출력 폴더]
"""
import json
import os
import re
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(os.path.dirname(ROOT), 'map-preview')
os.makedirs(OUT, exist_ok=True)

BROWSERS = [
    r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
    r'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
    r'C:\Program Files\Google\Chrome\Application\chrome.exe',
]

map_json = open(os.path.join(ROOT, 'data', 'map.json'), encoding='utf-8').read()
meta = json.loads(map_json)['meta']
W, H = meta['w'], meta['h']
draw_js = re.sub(r'^export\s+', '', open(os.path.join(ROOT, 'src', 'mapdraw.js'), encoding='utf-8').read(), flags=re.M)
states_js = open(os.path.join(HERE, 'preview_states.js'), encoding='utf-8').read()

HEAD_H = 118
LEG_H = 196

PAGE_CSS = """
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{font-family:'Pretendard','Noto Sans KR','Malgun Gothic',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
body.theme-light{--sheet:#fffdfc;--ink:#2b2a30;--ink2:#6a665e;--line:#e6e0d6;--chip:#f3efe8;--accent:#b5473a;--land:#fbf7ee;background:#fffdfc;color:#2b2a30}
body.theme-dark{--sheet:#1b1e25;--ink:#eceae6;--ink2:#a9abb1;--line:#343844;--chip:#262a33;--accent:#e0705f;--land:#2a2f39;background:#1b1e25;color:#eceae6}
.head{height:%(head)dpx;padding:22px 34px 0;display:flex;align-items:flex-start;justify-content:space-between;gap:24px}
.head h1{margin:0;font-size:34px;font-weight:800;letter-spacing:-.5px}
.head .sub{margin-top:8px;font-size:21px;color:var(--ink2)}
.seg{display:flex;border:1.5px solid var(--line);border-radius:999px;overflow:hidden;font-size:20px;font-weight:700}
.seg span{padding:11px 24px;color:var(--ink2)}
.seg span.on{background:var(--accent);color:#fff}
#map{line-height:0;border-top:1.5px solid var(--line);border-bottom:1.5px solid var(--line)}
.leg{height:%(leg)dpx;padding:20px 34px;font-size:19px;color:var(--ink)}
.leg .row{display:flex;flex-wrap:wrap;gap:12px 30px;align-items:center}
.leg .row+.row{margin-top:16px}
.leg .it{display:flex;align-items:center;gap:9px;white-space:nowrap}
.leg .it svg{flex:none}
.leg .fac{font-weight:700}
.leg .note{color:var(--ink2);font-size:17px;margin-top:14px}
pre{white-space:pre-wrap;font-size:16px;padding:20px;color:#c00}
""" % {'head': HEAD_H, 'leg': LEG_H}

PAGE_JS = r"""
(function () {
  try {
    var v = VARIANT;
    var state = SAMPLES[v.sample](MAP);
    var T = MAP_THEMES[v.theme];
    var hi = v.theme === 'dark' ? 1 : 0;
    document.body.className = 'theme-' + v.theme;
    document.getElementById('map').innerHTML = renderMap(MAP, state, { theme: v.theme, view: v.view, k: v.k, detail: v.detail, ts: v.ts || 1 });
    var seg = ['작중 로그', '정사', '연의'].map(function (m) { return '<span class="' + (m === state.mode ? 'on' : '') + '">' + m + '</span>'; }).join('');
    document.getElementById('head').innerHTML = '<div><h1>형세도 · ' + state.title + '</h1><div class="sub">' + state.sub + (v.caption ? ' — ' + v.caption : '') + '</div></div>' + (state.mode ? '<div class="seg">' + seg + '</div>' : '');
    function col(f) { return FACTION_HUES[state.factions[f].hue][hi]; }
    function sw(inner) { return '<svg width="46" height="28" viewBox="0 0 46 28">' + inner + '</svg>'; }
    var box = 'x="1" y="1" width="44" height="26" rx="5"';
    var ex = FACTION_HUES.blue[hi];
    var items = [
      [sw('<rect ' + box + ' fill="' + T.land + '" stroke="' + T.comm + '"/><rect ' + box + ' fill="' + ex + '" fill-opacity="' + T.fillSolid + '"/>'), '군 단위로 차지한 곳'],
      [sw('<rect ' + box + ' fill="' + T.land + '" stroke="' + T.comm + '"/><rect ' + box + ' fill="' + ex + '" fill-opacity="' + T.fillLight + '"/>'), '주·권역 단위로 기록된 세력권'],
      [sw('<defs><pattern id="lh" width="6.2" height="6.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6.2" stroke="' + ex + '" stroke-width="2.6"/></pattern></defs><rect ' + box + ' fill="' + T.land + '" stroke="' + T.comm + '"/><rect ' + box + ' fill="url(#lh)" fill-opacity="' + (T.hatch * 0.55) + '"/>'), '관직(명목)만 확인되는 곳'],
      [sw('<defs><radialGradient id="lg"><stop offset="0" stop-color="' + ex + '" stop-opacity=".85"/><stop offset=".55" stop-color="' + ex + '" stop-opacity=".42"/><stop offset="1" stop-color="' + ex + '" stop-opacity="0"/></radialGradient></defs><circle cx="23" cy="14" r="14" fill="url(#lg)"/><circle cx="23" cy="14" r="5" fill="' + ex + '" stroke="' + T.dotRing + '" stroke-width="1.8"/>'), '성·거점을 차지'],
      [sw('<circle cx="23" cy="14" r="8.5" fill="none" stroke="' + ex + '" stroke-width="2.4" stroke-dasharray="3.4 2.2"/><circle cx="23" cy="14" r="3.6" fill="' + T.dot + '"/>'), '주둔(남의 땅에 머묾)'],
      [sw('<rect x="15" y="6" width="16" height="16" rx="2.5" fill="' + T.accent + '"/><text x="23" y="18.6" font-size="11.5" font-weight="700" text-anchor="middle" fill="#fff">帝</text>'), '황제·조정'],
      [sw('<rect x="5" y="5" width="36" height="18" rx="4" fill="' + T.land + '" stroke="' + T.hereOut + '" stroke-width="7"/><rect x="5" y="5" width="36" height="18" rx="4" fill="none" stroke="' + T.hereIn + '" stroke-width="3"/>'), '현재 위치'],
      [sw('<rect ' + box + ' fill="' + T.land + '" stroke="' + T.comm + '"/>'), '이 시점 기록이 없는 곳'],
    ];
    var facs = Object.keys(state.factions).map(function (f) {
      return '<span class="it fac"><svg width="20" height="20"><circle cx="10" cy="10" r="8" fill="' + col(f) + '"/></svg>' + state.factions[f].name + '</span>';
    }).join('');
    document.getElementById('leg').innerHTML =
      (facs ? '<div class="row">' + facs + '</div>' : '') +
      '<div class="row">' + items.map(function (it) { return '<span class="it">' + it[0] + it[1] + '</span>'; }).join('') + '</div>' +
      '<div class="note">' + (v.note || '') + '</div>';
  } catch (e) {
    document.body.innerHTML = '<pre>' + (e && e.stack ? e.stack : e) + '</pre>';
  }
})();
"""


def build(name, variant):
    view = variant.get('view') or [0, 0, W, H]
    variant['view'] = view
    width = variant['width']
    variant['k'] = width / view[2]
    map_h = round(view[3] * variant['k'])
    height = HEAD_H + map_h + LEG_H + 3
    html = ('<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>%s</title><style>%s body{width:%dpx}</style></head>'
            '<body><div class="head" id="head"></div><div id="map"></div><div class="leg" id="leg"></div>'
            '<script>var MAP=%s;</script><script>%s</script><script>%s</script><script>var VARIANT=%s;</script><script>%s</script></body></html>'
            % (name, PAGE_CSS, width, map_json, draw_js, states_js, json.dumps(variant, ensure_ascii=False), PAGE_JS))
    path = os.path.join(OUT, name + '.html')
    with open(path, 'w', encoding='utf-8') as f:
        f.write(html)
    png = os.path.join(OUT, name + '.png')
    if os.path.exists(png):
        os.remove(png)
    exe = next((b for b in BROWSERS if os.path.exists(b)), None)
    if not exe:
        print('브라우저 없음: HTML만 만들었다', path)
        return
    url = 'file:///' + path.replace('\\', '/')
    profile = os.path.join(os.environ.get('LOCALAPPDATA') or os.environ.get('TEMP') or OUT, 'tm-map-preview-profile')
    cmd = [exe, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
           '--user-data-dir=' + profile, '--force-device-scale-factor=1',
           '--window-size=%d,%d' % (width, height), '--virtual-time-budget=4000',
           '--screenshot=' + png, url]
    res = subprocess.run(cmd, capture_output=True, timeout=180)
    for _ in range(40):  # 브라우저가 창을 닫은 뒤에 파일을 쓰는 경우가 있다
        if os.path.exists(png) and os.path.getsize(png) > 0:
            break
        time.sleep(0.5)
    if not os.path.exists(png):
        print(res.returncode, (res.stderr or b'')[-600:].decode('utf-8', 'replace'))
    print(name, width, height, 'ok' if os.path.exists(png) else 'PNG 실패')


PHONE_CSS = """
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{width:412px;font-family:'Pretendard','Noto Sans KR','Malgun Gothic',system-ui,sans-serif;-webkit-font-smoothing:antialiased;font-size:14px}
body.theme-light{--sheet:#fffdfc;--ink:#2b2a30;--ink2:#6a665e;--line:#e6e0d6;--chip:#f3efe8;--accent:#b5473a;background:#fffdfc;color:#2b2a30}
body.theme-dark{--sheet:#1b1e25;--ink:#eceae6;--ink2:#a9abb1;--line:#343844;--chip:#272b34;--accent:#e0705f;background:#1b1e25;color:#eceae6}
.bar{display:flex;justify-content:space-between;align-items:center;padding:14px 16px 8px;font-size:18px;font-weight:800}
.bar .x{font-weight:400;color:var(--ink2);font-size:20px}
.seg3{display:flex;margin:4px 16px 10px;border:1px solid var(--line);border-radius:10px;overflow:hidden;font-weight:700}
.seg3 span{flex:1;text-align:center;padding:9px 0;color:var(--ink2)}
.seg3 span.on{background:var(--accent);color:#fff}
.when{display:flex;align-items:center;gap:6px;padding:0 16px 10px;font-size:13px}
.chip{background:var(--chip);border-radius:999px;padding:5px 11px;font-weight:600}
.when .link{margin-left:auto;color:var(--ink2);text-decoration:underline}
#map{line-height:0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.facs{display:flex;gap:12px;padding:9px 16px;font-size:12.5px;font-weight:700;white-space:nowrap;overflow:hidden;border-bottom:1px solid var(--line)}
.facs span{display:flex;align-items:center;gap:5px}
.facs i{width:10px;height:10px;border-radius:50%;display:inline-block}
.card{padding:13px 16px 16px}
.card .ttl{display:flex;align-items:baseline;gap:8px;font-size:18px;font-weight:800;margin-bottom:9px}
.card .ttl em{font-style:normal;font-weight:500;font-size:13px;color:var(--ink2)}
.card .ttl .here{margin-left:auto;font-size:11.5px;font-weight:700;color:#fff;background:var(--accent);border-radius:5px;padding:3px 7px}
.rel{display:flex;align-items:center;gap:8px;padding:7px 0;border-top:1px solid var(--line)}
.rel .k{flex:none;width:38px;font-size:12px;font-weight:700;color:var(--ink2)}
.rel .v{flex:1}
.rel u{font-weight:700;text-underline-offset:3px}
.rel small{color:var(--ink2);font-size:12px}
.rel .ar{color:var(--ink2)}
.rel .co{flex:none;color:var(--ink2);font-size:12.5px}
.card .note{margin-top:9px;font-size:12.5px;line-height:1.55;color:var(--ink2)}
"""

PHONE_JS = r"""
(function () {
  try {
    var v = VARIANT;
    var state = SAMPLES[v.sample](MAP);
    var hi = v.theme === 'dark' ? 1 : 0;
    document.body.className = 'theme-' + v.theme;
    document.getElementById('map').innerHTML = renderMap(MAP, state, { theme: v.theme, view: v.view, k: v.k, detail: v.detail, ts: v.ts });
    document.getElementById('facs').innerHTML = Object.keys(state.factions).map(function (f) {
      return '<span><i style="background:' + FACTION_HUES[state.factions[f].hue][hi] + '"></i>' + state.factions[f].name + '</span>';
    }).join('');
  } catch (e) {
    document.body.innerHTML = '<pre>' + (e && e.stack ? e.stack : e) + '</pre>';
  }
})();
"""

PHONE_BODY = """
<div class="bar"><span>형세도</span><span class="x">✕</span></div>
<div class="seg3"><span>작중 로그</span><span class="on">정사</span><span>연의</span></div>
<div class="when"><span class="chip">건안 2년(197) 봄</span><span class="chip">완성 전투 뒤</span><span class="link">시점 바꾸기</span></div>
<div id="map"></div>
<div class="facs" id="facs"></div>
<div class="card">
  <div class="ttl"><span>서주</span><em>徐州</em><span class="here">현재 위치</span></div>
  <div class="rel"><span class="k">관리</span><span class="v"><u>여포</u> <small>서주자사(자칭)</small></span><span class="ar">→</span><span class="co">협력자 없음</span></div>
  <div class="rel"><span class="k">실세</span><span class="v"><u>여포</u></span><span class="ar">→</span><span class="co">협력자 없음</span></div>
  <div class="rel"><span class="k">주둔</span><span class="v"><u>여포</u> <small>하비</small></span></div>
  <div class="rel"><span class="k">이웃</span><span class="v"><u>유비</u> <small>소패에 주둔</small></span><span class="ar">→</span><span class="co">협력 <u>조조</u></span></div>
  <div class="note">하비를 거점으로 주의 주도권을 잡았다. · 근거 『삼국지』 여포전, 『자치통감』 권62</div>
</div>
"""


def build_phone(name, variant, size=(412, 892), dsf=2.5):
    view = variant['view']
    variant['k'] = size[0] / view[2]
    html = ('<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<title>%s</title><style>%s</style></head><body>%s'
            '<script>var MAP=%s;</script><script>%s</script><script>%s</script><script>var VARIANT=%s;</script><script>%s</script></body></html>'
            % (name, PHONE_CSS, PHONE_BODY, map_json, draw_js, states_js, json.dumps(variant, ensure_ascii=False), PHONE_JS))
    path = os.path.join(OUT, name + '.html')
    with open(path, 'w', encoding='utf-8') as f:
        f.write(html)
    png = os.path.join(OUT, name + '.png')
    if os.path.exists(png):
        os.remove(png)
    exe = next((b for b in BROWSERS if os.path.exists(b)), None)
    if not exe:
        return
    profile = os.path.join(os.environ.get('LOCALAPPDATA') or os.environ.get('TEMP') or OUT, 'tm-map-preview-profile')
    cmd = [exe, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--user-data-dir=' + profile,
           '--force-device-scale-factor=%s' % dsf, '--window-size=%d,%d' % size, '--virtual-time-budget=4000',
           '--screenshot=' + png, 'file:///' + path.replace('\\', '/')]
    subprocess.run(cmd, capture_output=True, timeout=180)
    for _ in range(40):
        if os.path.exists(png) and os.path.getsize(png) > 0:
            break
        time.sleep(0.5)
    print(name, 'ok' if os.path.exists(png) else 'PNG 실패')



# ---------------------------------------------------------------- 먹빛 시안(큰 지도 → 권역을 누르면 상세 지도)
INK_CSS = """
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{width:412px;background:#131915;color:#f1ead7;font-family:'Pretendard','Noto Sans KR','Malgun Gothic',system-ui,sans-serif;-webkit-font-smoothing:antialiased;font-size:14px}
.bar{display:flex;align-items:center;justify-content:space-between;padding:14px 16px 6px}
.bar .t{font-family:'Noto Serif KR','Noto Serif CJK KR','Batang',serif;font-weight:700;font-size:19px;color:#d6c389;letter-spacing:.5px}
.bar .t small{font-family:inherit;font-weight:500;font-size:13px;color:#a9a38f;margin-left:7px;letter-spacing:1px}
.bar .back{font-size:13px;font-weight:700;color:#d6c389;border:1px solid #4a4d3c;border-radius:999px;padding:5px 11px 5px 8px}
.bar .x{color:#8f8a78;font-size:20px}
.seg3{display:flex;margin:6px 16px 10px;border:1px solid #3d4338;border-radius:10px;overflow:hidden;font-weight:700;font-size:13.5px}
.seg3 span{flex:1;text-align:center;padding:8px 0;color:#a9a38f}
.seg3 span.on{background:#b9a673;color:#131915}
.when{display:flex;gap:6px;align-items:center;padding:0 16px 10px;font-size:12.5px}
.chip{border:1px solid #3d4338;border-radius:999px;padding:4px 10px;color:#e3dbc6}
.when .link{margin-left:auto;color:#a9a38f;text-decoration:underline;text-underline-offset:3px}
#map{line-height:0;border-top:1px solid #3d4338;border-bottom:1px solid #3d4338}
.hint{padding:10px 16px 2px;font-size:12px;color:#a9a38f;text-align:center}
.facs{display:flex;flex-wrap:wrap;gap:7px 13px;padding:10px 16px 16px;font-size:12px;font-weight:600;justify-content:center}
.facs span{display:flex;align-items:center;gap:5px;white-space:nowrap}
.facs i{width:12px;height:12px;border-radius:3px;display:inline-block;border:1px solid rgba(241,234,215,.4)}
.keys{display:flex;flex-wrap:wrap;gap:6px 14px;padding:9px 16px;font-size:11.5px;color:#bdb6a0;border-bottom:1px solid #3d4338}
.keys span{display:flex;align-items:center;gap:5px;white-space:nowrap}
.card{padding:12px 16px 18px}
.card .ttl{display:flex;align-items:baseline;gap:8px;font-size:18px;font-weight:800;margin-bottom:8px}
.card .ttl em{font-style:normal;font-weight:500;font-size:13px;color:#a9a38f}
.card .ttl .here{margin-left:auto;font-size:11.5px;font-weight:700;color:#fff;background:#c8553d;border-radius:5px;padding:3px 7px}
.rel{display:flex;align-items:center;gap:8px;padding:8px 0;border-top:1px solid #30362f}
.rel .k{flex:none;width:38px;font-size:12px;font-weight:700;color:#d6c389}
.rel .v{flex:1}
.rel u{font-weight:700;text-underline-offset:3px;text-decoration-color:#8f8667}
.rel small{color:#a9a38f;font-size:12px}
.rel .ar{color:#8f8a78}
.rel .co{flex:none;color:#bdb6a0;font-size:12.5px}
.rel i{width:9px;height:9px;border-radius:50%;display:inline-block;margin-right:5px;border:1px solid rgba(241,234,215,.5)}
.card .note{margin-top:9px;font-size:12.5px;line-height:1.55;color:#a9a38f}
pre{white-space:pre-wrap;font-size:12px;padding:12px;color:#f88}
"""

OV_JS = r"""
(function () {
  try {
    var v = VARIANT;
    var st = OSAMPLES[v.sample];
    var O = MAP.overview;
    document.getElementById('chips').innerHTML = '<span class="chip">' + st.title + '</span><span class="chip">' + st.sub + '</span><span class="link">시점 바꾸기</span>';
    document.getElementById('map').innerHTML = renderOverview(MAP, st, { k: 412 / O.w, ts: v.ts || 1 });
    var used = {};
    Object.keys(st.areas).forEach(function (a) { st.areas[a].forEach(function (h) { used[typeof h === 'string' ? h : h.f] = 1; }); });
    var html = Object.keys(st.factions).filter(function (f) { return used[f]; }).map(function (f) {
      return '<span><i style="background:' + FACTION_HUES[st.factions[f].hue][2] + '"></i>' + st.factions[f].name + '</span>';
    }).join('');
    if (O.areas.some(function (a) { return !st.areas[a.id]; })) html += '<span><i style="background:' + MAP_THEMES.ink.none + '"></i>이 시점 기록 없음</span>';
    if (st.here) html += '<span><i style="background:transparent;border:2px solid #f4ecd6"></i>현재 위치</span>';
    document.getElementById('facs').innerHTML = html;
  } catch (e) {
    document.body.innerHTML = '<pre>' + (e && e.stack ? e.stack : e) + '</pre>';
  }
})();
"""

OV_BODY = """
<div class="bar"><span class="t">형세도</span><span class="x">✕</span></div>
<div class="seg3"><span>작중 로그</span><span class="on">정사</span><span>연의</span></div>
<div class="when" id="chips"></div>
<div id="map"></div>
<div class="hint">지역을 누르면 그 지역의 상세 지도가 열립니다</div>
<div class="facs" id="facs"></div>
"""

DT_JS = r"""
(function () {
  try {
    var v = VARIANT;
    var state = SAMPLES[v.sample](MAP);
    if (v.noHereLabel && state.here) state.here.label = '';
    var area = MAP.overview.areas.filter(function (a) { return a.id === v.area; })[0];
    var view = areaView(MAP, v.area, 412 / v.mapH, v.pad);
    var focus = area.regions.map(function (i) { return MAP.regions[i].id; });
    document.getElementById('map').innerHTML = renderMap(MAP, state, { theme: 'ink', view: view, k: 412 / view[2], detail: 1, ts: v.ts || 1, focus: focus, provLabels: false });
    var T = MAP_THEMES.ink;
    var ex = FACTION_HUES.purple[2];
    function sw(inner) { return '<svg width="22" height="14" viewBox="0 0 22 14">' + inner + '</svg>'; }
    document.getElementById('keys').innerHTML = [
      [sw('<rect x=".5" y=".5" width="21" height="13" rx="3" fill="' + ex + '" fill-opacity="' + T.fillLight + '" stroke="' + T.comm + '"/>'), '세력권'],
      [sw('<defs><pattern id="kh" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="' + FACTION_HUES.blue[2] + '" stroke-width="2.2"/></pattern></defs><rect x=".5" y=".5" width="21" height="13" rx="3" fill="' + T.land + '" stroke="' + T.comm + '"/><rect x=".5" y=".5" width="21" height="13" rx="3" fill="url(#kh)"/>'), '관직만 확인'],
      [sw('<circle cx="11" cy="7" r="4.6" fill="' + ex + '" stroke="' + T.dotRing + '" stroke-width="1.4"/>'), '거점'],
      [sw('<circle cx="11" cy="7" r="5.4" fill="none" stroke="' + FACTION_HUES.green[2] + '" stroke-width="1.8" stroke-dasharray="2.6 1.8"/><circle cx="11" cy="7" r="2.2" fill="' + T.dot + '"/>'), '주둔'],
      [sw('<rect x="5" y="1" width="12" height="12" rx="2" fill="' + T.accent + '"/><text x="11" y="10.6" font-size="9" font-weight="700" text-anchor="middle" fill="#fff">帝</text>'), '조정'],
    ].map(function (it) { return '<span>' + it[0] + it[1] + '</span>'; }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('[data-f]'), function (el) {
      var f = state.factions[el.getAttribute('data-f')];
      if (f) el.style.background = FACTION_HUES[f.hue][2];
    });
  } catch (e) {
    document.body.innerHTML = '<pre>' + (e && e.stack ? e.stack : e) + '</pre>';
  }
})();
"""

DT_BODY = """
<div class="bar"><span class="back">‹ 전체 지도</span><span class="t">서주<small>徐州</small></span><span class="x">✕</span></div>
<div class="seg3"><span>작중 로그</span><span class="on">정사</span><span>연의</span></div>
<div class="when"><span class="chip">건안 2년(197) 봄</span><span class="chip">완성 전투 뒤</span><span class="link">시점 바꾸기</span></div>
<div id="map"></div>
<div class="keys" id="keys"></div>
<div class="card">
  <div class="ttl"><span>서주</span><em>徐州 · 5군국</em><span class="here">현재 위치</span></div>
  <div class="rel"><span class="k">관리</span><span class="v"><i data-f="여포"></i><u>여포</u> <small>서주자사(자칭)</small></span><span class="ar">→</span><span class="co">협력자 없음</span></div>
  <div class="rel"><span class="k">실세</span><span class="v"><i data-f="여포"></i><u>여포</u></span><span class="ar">→</span><span class="co">협력자 없음</span></div>
  <div class="rel"><span class="k">주둔</span><span class="v"><i data-f="여포"></i><u>여포</u> <small>하비</small></span></div>
  <div class="rel"><span class="k">이웃</span><span class="v"><i data-f="유비"></i><u>유비</u> <small>소패에 주둔</small></span><span class="ar">→</span><span class="co">협력 <u>조조</u></span></div>
  <div class="note">하비를 거점으로 주의 주도권을 잡았다. · 근거 『삼국지』 여포전, 『자치통감』 권62</div>
</div>
"""


def shoot(name, html, size, dsf=2.5):
    path = os.path.join(OUT, name + '.html')
    with open(path, 'w', encoding='utf-8') as f:
        f.write(html)
    png = os.path.join(OUT, name + '.png')
    if os.path.exists(png):
        os.remove(png)
    exe = next((b for b in BROWSERS if os.path.exists(b)), None)
    if not exe:
        print('브라우저 없음: HTML만 만들었다', path)
        return
    profile = os.path.join(os.environ.get('LOCALAPPDATA') or os.environ.get('TEMP') or OUT, 'tm-map-preview-profile')
    cmd = [exe, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--user-data-dir=' + profile,
           '--force-device-scale-factor=%s' % dsf, '--window-size=%d,%d' % size, '--virtual-time-budget=4000',
           '--screenshot=' + png, 'file:///' + path.replace('\\', '/')]
    subprocess.run(cmd, capture_output=True, timeout=180)
    for _ in range(40):
        if os.path.exists(png) and os.path.getsize(png) > 0:
            break
        time.sleep(0.5)
    print(name, 'ok' if os.path.exists(png) else 'PNG 실패')


def ink_page(name, body, js, variant, height):
    html = ('<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<title>%s</title><style>%s</style></head><body>%s'
            '<script>var MAP=%s;</script><script>%s</script><script>%s</script><script>var VARIANT=%s;</script><script>%s</script></body></html>'
            % (name, INK_CSS, body, map_json, draw_js, states_js, json.dumps(variant, ensure_ascii=False), js))
    shoot(name, html, (412, height))


INK = {
    'ink-1-overview-197': lambda n: ink_page(n, OV_BODY, OV_JS, {'sample': 'h197'}, 716),
    'ink-2-detail-seoju': lambda n: ink_page(n, DT_BODY, DT_JS, {'sample': 'h197', 'area': '서주', 'mapH': 330, 'pad': 0.21, 'ts': 0.92, 'noHereLabel': True}, 786),
    'ink-3-overview-229': lambda n: ink_page(n, OV_BODY, OV_JS, {'sample': 'h229'}, 664),
}

def debug_page(name, crop, scale):
    """큰 지도의 일부를 크게 뽑아 모양을 점검한다. crop = [x, y, w, h] (큰 지도 단위)."""
    js = ("document.body.style.cssText='margin:0;width:%dpx;background:#000';var st=OSAMPLES.h197;"
          "var svg=renderOverview(MAP,st,{k:%s,ts:0.6});document.body.innerHTML=svg;"
          "var el=document.querySelector('svg');el.setAttribute('viewBox','%s');el.setAttribute('width',%d);el.setAttribute('height',%d);"
          % (round(crop[2] * scale), scale, ' '.join(str(c) for c in crop), round(crop[2] * scale), round(crop[3] * scale)))
    html = ('<!doctype html><html><head><meta charset="utf-8"></head><body><script>var MAP=%s;</script><script>%s</script><script>%s</script><script>%s</script></body></html>'
            % (map_json, draw_js, states_js, js))
    path = os.path.join(OUT, name + '.html')
    with open(path, 'w', encoding='utf-8') as f:
        f.write(html)
    png = os.path.join(OUT, name + '.png')
    if os.path.exists(png):
        os.remove(png)
    exe = next((b for b in BROWSERS if os.path.exists(b)), None)
    profile = os.path.join(os.environ.get('LOCALAPPDATA') or os.environ.get('TEMP') or OUT, 'tm-map-preview-profile')
    subprocess.run([exe, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--user-data-dir=' + profile,
                    '--force-device-scale-factor=1', '--window-size=%d,%d' % (round(crop[2] * scale), round(crop[3] * scale)),
                    '--virtual-time-budget=4000', '--screenshot=' + png, 'file:///' + path.replace(chr(92), '/')], capture_output=True, timeout=180)
    for _ in range(40):
        if os.path.exists(png) and os.path.getsize(png) > 0:
            break
        time.sleep(0.5)
    print(name, 'ok' if os.path.exists(png) else 'PNG 실패')


if len(sys.argv) > 3 and sys.argv[2] == 'debug':
    c = [float(v) for v in sys.argv[3].split(',')]
    debug_page('debug-overview', c, float(sys.argv[4]) if len(sys.argv) > 4 else 1.0)
    sys.exit(0)

if any(a.startswith('ink') for a in sys.argv[2:]):
    for nm, fn in INK.items():
        if 'ink' in sys.argv[2:] or nm in sys.argv[2:]:
            fn(nm)
    sys.exit(0)

FULL = 1756
ZOOM = [452, 138, 268, 232]  # 중원·서주 일대

VARIANTS = {
    'map-1-h197': {'sample': 'h197', 'theme': 'light', 'width': FULL, 'detail': 0,
                   'note': '색을 칠하지 않은 곳은 자료집에 그 시점의 점유 기록이 없는 곳입니다. 예시 형세는 자료집의 사건 기록으로 구성했습니다.'},
    'map-2-h229': {'sample': 'h229', 'theme': 'light', 'width': FULL, 'detail': 0,
                   'note': '판도가 가득 찼을 때의 모습을 보기 위한 예시입니다. 옅은 채움은 삼국의 대략적인 세력권, 짙은 채움과 성 표시는 자료집에 기록된 군·거점입니다.'},
    'map-3-h197-zoom': {'sample': 'h197', 'theme': 'light', 'width': FULL, 'detail': 1, 'view': ZOOM,
                        'caption': '중원·서주 일대를 확대한 모습', 'note': '확대하면 군·국 이름과 작은 성·싸움터가 나타납니다.'},
    'map-4-h197-dark': {'sample': 'h197', 'theme': 'dark', 'width': FULL, 'detail': 0,
                        'note': '어두운 화면용 배색입니다.'},
}

only = [a for a in sys.argv[2:]]
for nm, var in VARIANTS.items():
    if only and nm not in only:
        continue
    build(nm, var)
if not only or 'map-5-phone' in only:
    build_phone('map-5-phone', {'sample': 'h197', 'theme': 'dark', 'detail': 0, 'ts': 0.86, 'view': [398, 150, 330, 312]})
