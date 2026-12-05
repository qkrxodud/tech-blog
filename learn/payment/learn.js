// 결제 시스템 챌린지 학습 페이지.
// lessons/chNN.js가 window.LESSONS[N]에 장 하나를 넣고, 이 파일이 그 장을 단계별 흐름도로 그린다.
(function () {
  'use strict';

  var PARTS = [
    { name: '1부 단일 서버', color: 'oklch(0.7 0.12 150)', chapters: [1, 2, 3, 4, 5, 6] },
    { name: '2부 서버가 여러 대가 되면', color: 'oklch(0.7 0.12 250)', chapters: [7, 8] },
    { name: '3부 서비스를 분리하면', color: 'oklch(0.72 0.13 70)', chapters: [9, 10, 11] },
    { name: '4부 운영', color: 'oklch(0.68 0.14 25)', chapters: [12] }
  ];
  var KIND_NAMES = { req: '요청', res: '응답', fail: '실패·시간 초과', event: '이벤트·메시지', write: 'DB 기록', query: '조회·확인' };
  var NODE_W = 160, NODE_H = 96, SIDE = 10;
  var SVGNS = 'http://www.w3.org/2000/svg';
  var STORE = 'learn-payment-v1';
  var PREFS = 'learn-payment-prefs';

  var lessons = window.LESSONS || {};
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (id) { return document.getElementById(id); };

  var cur = { ch: null, step: 0, run: 0, playing: false, timer: null };
  var progress = loadProgress();

  // ---------- 저장한 진행 상태 ----------
  function loadProgress() {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; }
  }
  // 다른 탭이 그사이 저장한 기록을 덮어쓰지 않게, 쓰기 전에 다시 읽어 장마다 큰 값으로 합친다
  function mergeProgress(from) {
    Object.keys(from).forEach(function (k) {
      if (k === 'last' || !from[k] || typeof from[k].max !== 'number') return;
      if (!progress[k] || from[k].max > progress[k].max) progress[k] = { max: from[k].max };
    });
  }
  function saveProgress() {
    try {
      mergeProgress(loadProgress());
      localStorage.setItem(STORE, JSON.stringify(progress));
    } catch (e) { /* 저장을 막아 둔 브라우저 */ }
  }
  function seen(ch) { var p = progress[ch]; return p && typeof p.max === 'number' ? p.max : -1; }
  function markSeen(ch, step) {
    var p = progress[ch] || (progress[ch] = { max: -1 });
    if (step > p.max) { p.max = step; saveProgress(); }
  }
  window.addEventListener('storage', function (e) {
    if (e.key !== STORE || !lessons[cur.ch]) return;
    mergeProgress(loadProgress());
    renderCourse();
    renderLearn(lessons[cur.ch]);
  });
  function loadPrefs() { try { return JSON.parse(localStorage.getItem(PREFS)) || {}; } catch (e) { return {}; } }
  function savePrefs(p) { try { localStorage.setItem(PREFS, JSON.stringify(p)); } catch (e) { /* 저장을 막아 둔 브라우저 */ } }
  function finished(ch) { var l = lessons[ch]; return l && seen(ch) >= l.steps.length - 1; }

  // ---------- 작은 도우미 ----------
  function el(tag, attrs, parent) {
    var e = document.createElementNS(SVGNS, tag);
    for (var k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }
  // 설명 글에는 `코드`와 **굵게**만 쓴다.
  function inline(s) {
    return esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  }
  function postUrl(lesson, heading) {
    var base = '../../posts/' + lesson.slug + '/';
    return heading ? base + '#:~:text=' + encodeURIComponent(heading) : base;
  }
  function partOf(ch) {
    for (var i = 0; i < PARTS.length; i++) if (PARTS[i].chapters.indexOf(ch) >= 0) return PARTS[i];
    return PARTS[0];
  }

  // ---------- 장 목록 ----------
  function renderCourse() {
    var nav = $('course-nav');
    nav.innerHTML = '';
    PARTS.forEach(function (part) {
      var box = document.createElement('div');
      box.className = 'part';
      var done = part.chapters.filter(finished).length;
      box.innerHTML = '<div class="part-name"><span class="dot" style="background:' + part.color + '"></span>' +
        esc(part.name) + '<span class="cnt">' + done + '/' + part.chapters.length + '</span></div>';
      part.chapters.forEach(function (ch) {
        var l = lessons[ch];
        var a = document.createElement('a');
        a.className = 'ch-link' + (ch === cur.ch ? ' on' : '') + (l ? '' : ' soon');
        a.href = '#ch' + ch;
        a.innerHTML = '<span class="no">' + ch + '장</span><span>' + esc(l ? l.title : '준비 중') + '</span>' +
          (finished(ch) ? '<span class="done" aria-label="다 봄">✓</span>' : '');
        box.appendChild(a);
      });
      nav.appendChild(box);
    });
    var total = Object.keys(lessons).length;
    $('course-count').textContent = total + '장';
    var all = 0;
    for (var ch = 1; ch <= 12; ch++) if (finished(ch)) all++;
    $('progress-count').textContent = all + ' / 12';
  }

  // ---------- 장 열기 ----------
  function openChapter(ch, step) {
    var lesson = lessons[ch];
    stopPlay();
    if (!lesson) {
      cur.ch = ch;
      renderCourse();
      $('lesson-title').textContent = ch + '장은 준비 중입니다';
      $('stage').innerHTML = '';
      return;
    }
    cur.ch = ch;
    var part = partOf(ch);
    $('crumbs').textContent = part.name + ' / ' + ch + '장 · 12장 중';
    $('lesson-title').textContent = lesson.title;
    $('lesson-goal').textContent = lesson.goal;
    document.title = ch + '장 ' + lesson.title + ' — 결제 시스템 챌린지 학습';
    $('chips').innerHTML =
      '<span class="chip">단계 ' + lesson.steps.length + '개</span>' +
      '<a class="chip" href="' + postUrl(lesson) + '">글 읽기 →</a>' +
      (lesson.branch ? '<a class="chip" href="https://github.com/qkrxodud/payment-challenge/tree/' + esc(lesson.branch) + '">코드 ' + esc(lesson.branch) + '</a>' : '');
    renderLegend(lesson);
    renderStepbar(lesson);
    renderLearn(lesson);
    renderCourse();
    goStep(Math.max(0, Math.min(step || 0, lesson.steps.length - 1)), true);
  }

  function renderLegend(lesson) {
    var kinds = {};
    lesson.steps.forEach(function (s) { flatFlows(s.flows).forEach(function (f) { if (f.from) kinds[f.kind || 'req'] = 1; }); });
    // 장마다 흐름 종류의 뜻이 조금씩 달라 lesson.legend로 이름을 바꿔 쓸 수 있다
    var names = lesson.legend || {};
    $('legend').innerHTML = Object.keys(KIND_NAMES).filter(function (k) { return kinds[k]; }).map(function (k) {
      return '<span class="k-' + k + '"><i></i>' + esc(names[k] || KIND_NAMES[k]) + '</span>';
    }).join('');
  }

  function renderStepbar(lesson) {
    var bar = $('stepbar');
    bar.innerHTML = '';
    lesson.steps.forEach(function (s, i) {
      var li = document.createElement('li');
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', (i + 1) + '단계: ' + s.short);
      b.innerHTML = '<span class="num" aria-hidden="true">' + (i + 1) + '</span><span class="lbl" aria-hidden="true">' + esc(s.short) + '</span>';
      b.addEventListener('click', function () { stopPlay(); goStep(i); });
      li.appendChild(b);
      bar.appendChild(li);
    });
    bar.onscroll = stepbarMore;
  }
  // 단계 막대가 넘치면 오른쪽 끝을 흐리게 해 더 있다는 것을 보인다
  function stepbarMore() {
    var bar = $('stepbar');
    bar.parentNode.classList.toggle('more', bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 4);
    bar.parentNode.classList.toggle('less', bar.scrollLeft > 4);
  }
  window.addEventListener('resize', stepbarMore);

  function renderLearn(lesson) {
    var max = seen(cur.ch);
    $('learn-list').innerHTML = (lesson.learn || []).map(function (item) {
      var got = max >= item.step;
      return '<li class="' + (got ? 'got' : '') + '"><span class="box">' + (got ? '✓' : '') + '</span><span>' + inline(item.text) + '</span></li>';
    }).join('');
  }

  // ---------- 단계 ----------
  function goStep(i, first) {
    var lesson = lessons[cur.ch];
    i = Math.max(0, Math.min(i, lesson.steps.length - 1));
    cur.step = i;
    markSeen(cur.ch, i);
    var s = lesson.steps[i];
    var n = lesson.steps.length;
    var hash = '#ch' + cur.ch + (i ? '/' + (i + 1) : '');
    if (location.hash !== hash) history.replaceState(null, '', hash);

    $('step-pos').textContent = 'STEP ' + (i + 1) + ' / ' + n;
    $('steps-pos').textContent = (i + 1) + '단계 / ' + n;
    var tag = $('step-tag');
    tag.textContent = s.tag;
    tag.className = 'tag t-' + s.tag;
    $('step-title').textContent = s.title;
    $('m-pos').textContent = (i + 1) + ' / ' + n;
    $('m-title').textContent = s.title;
    $('m-prev').disabled = i === 0;
    $('x-prev').disabled = i === 0;
    $('live').textContent = 'STEP ' + (i + 1) + ' / ' + n + ' · ' + s.title;
    $('stage').setAttribute('aria-label', '단계 흐름도: ' + s.title + '. 지나간 흐름은 아래 기록에 순서대로 적힙니다.');
    $('step-body').innerHTML = s.body.map(function (p) { return '<p>' + inline(p) + '</p>'; }).join('');
    $('step-note').hidden = !s.note;
    $('step-note-text').innerHTML = s.note ? inline(s.note) : '';
    var ch = s.changed || [];
    $('step-changed').hidden = !ch.length;
    $('step-changed-list').innerHTML = ch.map(function (c) {
      var cls = c[0] === '+' ? 'add' : c[0] === '-' ? 'del' : 'mod';
      return '<li class="' + cls + '"><b>' + (c[0] === '~' ? '~' : c[0]) + '</b><span>' + inline(c[1]) + '</span></li>';
    }).join('');
    var src = $('step-src');
    if (s.src) { src.href = postUrl(lesson, s.src); src.textContent = '글에서 보기: ' + s.src + ' →'; src.hidden = false; }
    else src.hidden = true;
    $('prev').disabled = i === 0;
    $('next').textContent = i === n - 1 ? (cur.ch < 12 ? (cur.ch + 1) + '장으로 →' : '처음 장으로 →') : '다음: ' + lesson.steps[i + 1].short + ' →';
    $('m-next').textContent = i === n - 1 ? (cur.ch < 12 ? (cur.ch + 1) + '장 →' : '처음 장 →') : '다음 →';

    [].forEach.call($('stepbar').children, function (li, k) {
      li.className = k < i ? 'past' : k === i ? 'on' : '';
      var b = li.firstChild;
      if (k === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      b.tabIndex = k === i ? 0 : -1;
      // 단계 막대에서 키보드로 옮겼으면 포커스도 새 단계 버튼으로 따라간다
      if (k === i && document.activeElement && document.activeElement.closest && document.activeElement.closest('#stepbar') && document.activeElement !== b) b.focus({ preventScroll: true });
      // 페이지는 두고 단계 막대만 옆으로 밀어 지금 단계를 가운데에 둔다
      if (k === i) {
        var bar = $('stepbar');
        bar.scrollTo({ left: li.offsetLeft - bar.clientWidth / 2 + li.clientWidth / 2, behavior: first || reduced ? 'auto' : 'smooth' });
      }
    });
    setTimeout(stepbarMore, first || reduced ? 0 : 400);
    renderMetrics(lesson, i);
    renderLearn(lesson);
    if (i === n - 1) renderCourse();
    playStep();
    talkStep();
  }

  // 지표는 그 단계에 없으면 앞 단계 것을 이어 쓴다.
  function renderMetrics(lesson, i) {
    var m = null;
    for (var k = i; k >= 0 && !m; k--) m = lesson.steps[k].metrics;
    var box = $('metrics');
    var before = box.getAttribute('data-sig');
    var sig = JSON.stringify(m || []);
    box.innerHTML = (m || []).map(function (x) {
      return '<div class="metric ' + (x.tone || '') + '"><div class="m-label">' + esc(x.label) + '</div><div class="m-value">' + esc(x.value) + '</div></div>';
    }).join('');
    if (before && before !== sig && !reduced) [].forEach.call(box.children, function (c) { c.classList.add('flash'); });
    box.setAttribute('data-sig', sig);
  }

  // ---------- 흐름도 ----------
  function flatFlows(flows) {
    var out = [];
    (flows || []).forEach(function (f) { if (Array.isArray(f)) out.push.apply(out, f); else out.push(f); });
    return out;
  }

  var scene = null;

  function drawScene(lesson, step) {
    var svg = $('stage');
    svg.innerHTML = '';
    var defs = el('defs', {}, svg);
    var pat = el('pattern', { id: 'g', width: 40, height: 40, patternUnits: 'userSpaceOnUse' }, defs);
    el('path', { d: 'M0 20 L20 0 L40 20 L20 40 Z', class: 'grid-line', fill: 'none' }, pat);
    el('rect', { x: 0, y: 0, width: 1000, height: 560, fill: 'url(#g)' }, svg);

    var nodes = {};
    lesson.nodes.forEach(function (n) { nodes[n.id] = n; });
    var hidden = {};
    (step.hide || []).forEach(function (id) { hidden[id] = 1; });
    var hot = {};
    flatFlows(step.flows).forEach(function (f) { if (f.from) hot[pairKey(f.from, f.to)] = 1; });

    var edgeLayer = el('g', {}, svg);
    var edges = (lesson.edges || []).concat(step.edges || []);
    edges.forEach(function (e) {
      var a = nodes[e[0]], b = nodes[e[1]];
      if (!a || !b) return;
      var p = clip(a, b), q = clip(b, a);
      var dashed = (e[2] && e[2].dashed) || hidden[e[0]] || hidden[e[1]];
      el('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, class: 'edge' + (dashed ? ' dashed' : '') + (hot[pairKey(e[0], e[1])] ? ' hot' : '') }, edgeLayer);
    });

    var nodeLayer = el('g', {}, svg);
    var nodeEls = {};
    lesson.nodes.forEach(function (n) {
      nodeEls[n.id] = drawNode(nodeLayer, n, hidden[n.id], (step.focus || []).indexOf(n.id) >= 0);
    });
    var trailLayer = el('g', {}, svg);
    var tokenLayer = el('g', {}, svg);
    $('flowlog').innerHTML = '';
    scene = { svg: svg, nodes: nodes, nodeEls: nodeEls, trailLayer: trailLayer, tokenLayer: tokenLayer, trails: {}, trailArgs: {}, leaders: {}, occ: [] };
    // 배지·메모·선 이름표가 서로와 노드 상자를 덮지 않게, 그려 둔 것의 자리를 적어 두고 빈 자리를 고른다
    lesson.nodes.forEach(function (n) {
      occupy('node:' + n.id, n.id, n.x - NODE_W / 2, n.y - NODE_H / 2, n.x + NODE_W / 2, n.y + NODE_H / 2 + SIDE);
    });

    var states = step.states || {};
    Object.keys(states).forEach(function (id) { setState(id, states[id], false); });
  }

  function pairKey(a, b) { return a < b ? a + '|' + b : b + '|' + a; }

  // ---------- 자리 잡기 ----------
  function occupy(key, owner, x1, y1, x2, y2) {
    release(key);
    scene.occ.push({ key: key, owner: owner, x1: x1, y1: y1, x2: x2, y2: y2 });
  }
  function release(key) { scene.occ = scene.occ.filter(function (o) { return o.key !== key; }); }
  // 배지·메모가 나중에 생겨 이미 놓인 선 이름표와 부딪치면, 그 이름표를 다시 놓는다
  function refitTrails(key) {
    var me = scene.occ.filter(function (o) { return o.key === key; })[0];
    if (!me) return;
    Object.keys(scene.trailArgs).forEach(function (tk) {
      var o = scene.occ.filter(function (x) { return x.key === 'trail:' + tk; })[0];
      if (!o) return;
      var w = Math.min(me.x2, o.x2) - Math.max(me.x1, o.x1), h = Math.min(me.y2, o.y2) - Math.max(me.y1, o.y1);
      if (w > 0 && h > 0) trail.apply(null, scene.trailArgs[tk]);
    });
  }
  // 사각형이 다른 것과 겹치는 넓이(같은 노드의 것과 except에 든 것은 빼고), 화면 밖으로 나간 만큼도 더한다
  function clash(r, owner, except) {
    var a = 0;
    scene.occ.forEach(function (o) {
      if ((owner && o.owner === owner) || (except && except.indexOf(o.key) >= 0)) return;
      var w = Math.min(r.x2, o.x2) - Math.max(r.x1, o.x1), h = Math.min(r.y2, o.y2) - Math.max(r.y1, o.y1);
      if (w > 0 && h > 0) a += w * h;
    });
    var out = Math.max(0, -r.x1) + Math.max(0, r.x2 - 1000) + Math.max(0, -r.y1) + Math.max(0, r.y2 - 560);
    return a + out * 40;
  }
  // 후보 자리 중 겹침이 가장 적은 곳(같으면 앞의 것). 찾은 자리의 겹침 넓이를 area에 담는다
  function bestSpot(cands, w, h, owner, except) {
    var best = null, bestA = Infinity;
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      var a = clash({ x1: c.x - w / 2 - 3, y1: c.y - h / 2 - 3, x2: c.x + w / 2 + 3, y2: c.y + h / 2 + 3 }, owner, except);
      if (a < bestA - 1) { best = c; bestA = a; }
      if (a === 0) break;
    }
    best.area = bestA;
    return best;
  }
  // 어디에 두어도 겹치면 알약을 한 번 줄여(18px → 15px) 다시 찾는다. 더 줄이면 읽기 어려워 그 이상은 줄이지 않는다
  function placePill(g, w, find) {
    var scales = [1, 0.84], spot = null, k = 1;
    for (var i = 0; i < scales.length; i++) {
      var s = find(w * scales[i], 30 * scales[i]);
      if (!spot || s.area < spot.area) { spot = s; k = scales[i]; }
      if (s.area === 0) break;
    }
    // 줄임은 바깥 g의 transform에 붙인다. 안쪽 g에는 튀어나오는 움직임(.pop)이 있어 transform이 덮인다
    return { spot: spot, w: w * k, h: 30 * k, k: k };
  }

  // 노드 상자 테두리에서 상대 노드 쪽으로 나가는 점
  function clip(a, b) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var hw = NODE_W / 2 + 8, hh = NODE_H / 2 + SIDE / 2 + 8;
    var t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
    return { x: a.x + dx * t, y: a.y + SIDE / 2 + dy * t };
  }

  var ICONS = {
    client: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 9c0-3.9 3.1-7 7-7s7 3.1 7 7z',
    server: 'M4 4h16v6H4zM4 14h16v6H4zM7 6.5h2v1H7zM7 16.5h2v1H7z',
    pg: 'M3 6h18v12H3zM3 9h18v2.5H3zM6 14h5v1.5H6z',
    db: 'M12 3c4.4 0 8 1.3 8 3v12c0 1.7-3.6 3-8 3s-8-1.3-8-3V6c0-1.7 3.6-3 8-3zm0 2c-3.5 0-6 .9-6 1s2.5 1 6 1 6-.9 6-1-2.5-1-6-1z',
    kafka: 'M12 3a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM5 15a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM19 15a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM11 8h2v4l5 3-1 1.7-5-3-5 3-1-1.7 5-3z',
    scheduler: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zm-1 4v6l5 3 1-1.6-4-2.4V7z',
    service: 'M12 2l9 5v10l-9 5-9-5V7zm0 2.3L5.5 8 12 11.6 18.5 8z',
    ops: 'M3 20h18v-2H3zM5 16h3V9H5zM10.5 16h3V4h-3zM16 16h3v-5h-3z'
  };

  function drawNode(layer, n, dim, focus) {
    var g = el('g', { class: 'node' + (dim ? ' dim' : '') + (focus ? ' focus' : ''), transform: 'translate(' + n.x + ',' + n.y + ')' }, layer);
    var inner = el('g', {}, g);
    var kind = n.kind || 'server';
    var x = -NODE_W / 2, y = -NODE_H / 2;
    el('rect', { class: 'side', x: x, y: y + SIDE, width: NODE_W, height: NODE_H, rx: 16, fill: 'var(--k-' + kind + '-ink)' }, inner);
    el('rect', { class: 'face', x: x, y: y, width: NODE_W, height: NODE_H, rx: 16, fill: 'var(--k-' + kind + ')' }, inner);
    el('rect', { class: 'ring', x: x - 4, y: y - 4, width: NODE_W + 8, height: NODE_H + SIDE + 8, rx: 19, style: 'transform-box:fill-box;transform-origin:center' }, inner);
    var ic = el('g', { transform: 'translate(-12,' + (y + 10) + ')' }, inner);
    el('path', { d: ICONS[kind] || ICONS.server, fill: 'var(--k-' + kind + '-ink)', 'fill-rule': 'evenodd' }, ic);
    var label = el('text', { class: 'label', x: 0, y: 17 }, inner);
    label.textContent = n.label;
    var sub = null;
    if (n.sub) {
      sub = el('text', { class: 'sub' + (n.subMono ? ' mono' : ''), x: 0, y: 38 }, inner);
      sub.textContent = n.sub;
    }
    fit(label, NODE_W - 18);
    if (sub) fit(sub, NODE_W - 14);
    if (dim) {
      var t = el('text', { class: 'sub', x: 0, y: y + NODE_H + SIDE + 18 }, g);
      t.textContent = n.absent || '아직 없음';
    }
    return { g: g, inner: inner, badge: null, note: null };
  }

  // 노드 위 배지(상태)와 아래 메모
  function setState(id, st, animate) {
    var ne = scene && scene.nodeEls[id];
    if (!ne) return;
    if ('badge' in st) {
      if (ne.badge) ne.badge.remove();
      ne.badge = null;
      release('badge:' + id);
      if (st.badge) {
        // 배지는 노드 오른쪽 위 모서리에 붙여 어느 노드의 것인지 분명히 한다. 그 자리에 다른 것이 있으면 위 가운데, 왼쪽 위 순으로 옮긴다
        ne.badge = pill(ne.g, 0, 0, st.badge, 'badge ' + (st.tone || 'muted'), true);
        var bw = Number(ne.badge.querySelector('rect').getAttribute('width'));
        var n = scene.nodes[id];
        var got = placePill(ne.badge, bw, function (w, h) {
          return bestSpot([
            { x: NODE_W / 2 + 6 - w / 2, y: -NODE_H / 2 - 8 },
            { x: 0, y: -NODE_H / 2 - 8 - h / 2 },
            { x: -NODE_W / 2 - 6 + w / 2, y: -NODE_H / 2 - 8 },
            { x: NODE_W / 2 + 10 + w / 2, y: 0 },
            { x: -NODE_W / 2 - 10 - w / 2, y: 0 }
          ].map(function (c) { return { x: n.x + c.x, y: n.y + c.y, lx: c.x, ly: c.y }; }), w, h, id, ['badge:' + id]);
        });
        var spot = got.spot;
        ne.badge.setAttribute('transform', 'translate(' + spot.lx + ',' + spot.ly + ')' + (got.k === 1 ? '' : ' scale(' + got.k + ')'));
        occupy('badge:' + id, id, spot.x - got.w / 2, spot.y - got.h / 2, spot.x + got.w / 2, spot.y + got.h / 2);
        refitTrails('badge:' + id);
        if (animate && !reduced) ne.badge.firstChild.classList.add('pop');
      }
    }
    if ('note' in st) {
      if (ne.note) ne.note.remove();
      ne.note = null;
      release('note:' + id);
      if (st.note) {
        ne.note = el('text', { class: 'node-note ' + (st.noteTone || st.tone || 'muted'), x: 0, y: NODE_H / 2 + SIDE + 24 }, ne.g);
        ne.note.textContent = st.note;
        var nw = ne.note.getComputedTextLength ? ne.note.getComputedTextLength() : st.note.length * 16;
        var nn = scene.nodes[id];
        // 그림 가장자리 노드의 긴 메모는 viewBox 밖으로 나가지 않게 안쪽 끝에 맞춘다(CSS의 text-anchor가 속성을 덮어 style로 준다)
        var nx1 = nn.x - nw / 2;
        if (nn.x + nw / 2 > 994) { ne.note.style.textAnchor = 'end'; ne.note.setAttribute('x', 994 - nn.x); nx1 = 994 - nw; }
        else if (nn.x - nw / 2 < 6) { ne.note.style.textAnchor = 'start'; ne.note.setAttribute('x', 6 - nn.x); nx1 = 6; }
        occupy('note:' + id, id, nx1, nn.y + NODE_H / 2 + SIDE + 8, nx1 + nw, nn.y + NODE_H / 2 + SIDE + 30);
        refitTrails('note:' + id);
      }
    }
    if (animate && !reduced && st.shake) {
      ne.inner.classList.remove('shake'); void ne.inner.getBBox(); ne.inner.classList.add('shake');
    }
  }

  // 상자보다 긴 이름은 글자 폭을 좁혀 상자 안에 넣는다
  function fit(t, max) {
    var w = t.getComputedTextLength ? t.getComputedTextLength() : 0;
    if (w > max) { t.setAttribute('textLength', max); t.setAttribute('lengthAdjust', 'spacingAndGlyphs'); }
  }

  function pill(parent, x, y, text, cls, mono) {
    // 바깥 g는 자리를, 안쪽 g는 튀어나오는 움직임을 맡는다. 움직임의 transform이 자리를 덮지 않게 나눈다.
    var outer = el('g', { class: cls, transform: 'translate(' + x + ',' + y + ')' }, parent);
    var g = el('g', {}, outer);
    var r = el('rect', { rx: 15, ry: 15, height: 30, y: -15 }, g);
    var t = el('text', { y: 6, class: mono ? 'mono' : null }, g);
    t.textContent = text;
    var w = Math.max(40, (t.getComputedTextLength ? t.getComputedTextLength() : text.length * 10) + 20);
    r.setAttribute('width', w);
    r.setAttribute('x', -w / 2);
    return outer;
  }

  function pulse(id) {
    var ne = scene.nodeEls[id];
    if (!ne || reduced) return;
    ne.g.classList.remove('pulse'); void ne.g.getBBox(); ne.g.classList.add('pulse');
  }

  // ---------- 움직임 ----------
  function playStep() {
    var lesson = lessons[cur.ch];
    var step = lesson.steps[cur.step];
    var run = ++cur.run;
    clearTimeout(cur.timer);
    drawScene(lesson, step);
    var groups = (step.flows || []).map(function (f) { return Array.isArray(f) ? f : [f]; });
    var gi = 0;
    function nextGroup() {
      if (run !== cur.run) return;
      if (gi >= groups.length) { onStepDone(run); return; }
      var group = groups[gi++];
      var left = group.length;
      var opts = null;
      if (group.length > 1) {
        var xs = [];
        group.forEach(function (f) { if (f.from) xs.push(scene.nodes[f.from].x, scene.nodes[f.to].x); });
        if (xs.length) opts = { grouped: true, moved: focusStage(Math.min.apply(null, xs), Math.max.apply(null, xs)) };
      }
      group.forEach(function (f) {
        animateFlow(f, run, function () { if (--left === 0) setTimeout(nextGroup, reduced ? 450 : 260); }, opts);
      });
    }
    // 움직임을 줄인 환경에서도 흐름은 한꺼번에가 아니라 차례로 나타나게 간격을 둔다
    setTimeout(nextGroup, reduced ? 100 : 350);
  }

  function animateFlow(f, run, done, opts) {
    var kind = f.kind || 'req';
    logFlow(f, f.from ? kind : 'at');
    // 노드 자리에서 일어나는 일(기록 실패, 상태 변화)
    if (!f.from) {
      pulse(f.at);
      focusStage(scene.nodes[f.at].x);
      setState(f.at, f.then && f.then[f.at] ? f.then[f.at] : {}, true);
      applyThen(f, f.at);
      setTimeout(done, reduced ? 0 : 750);
      return;
    }
    var a = scene.nodes[f.from], b = scene.nodes[f.to];
    var p = clip(a, b), q = clip(b, a);
    var stop = f.cut ? 0.55 : 1;
    var dur = reduced ? 0 : (f.slow ? 1900 : 1150);
    var tok = el('g', { class: 'token k-' + kind, transform: 'translate(' + p.x + ',' + p.y + ')' }, scene.tokenLayer);
    el('circle', { r: 9 }, tok);
    var label = f.label ? pill(tok, 0, -24, f.label, 'pill k-' + kind, !!f.mono) : null;
    pulse(f.from);
    // 화면을 밀었으면 다 밀린 뒤에 출발해, 움직임이 화면 밖에서 시작하지 않게 한다(묶음 흐름은 묶음이 한 번에 민다)
    var moved = opts && opts.grouped ? opts.moved : focusStage(a.x, b.x, b.x);
    if (moved && !reduced) tok.style.visibility = 'hidden';
    var t0 = null;
    function frame(ts) {
      if (run !== cur.run) { tok.remove(); return; }
      if (t0 == null) t0 = ts;
      var k = dur ? Math.min(1, (ts - t0) / dur) : 1;
      var e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      var x = p.x + (q.x - p.x) * e * stop, y = p.y + (q.y - p.y) * e * stop;
      tok.setAttribute('transform', 'translate(' + x + ',' + y + ')');
      if (k < 1) { requestAnimationFrame(frame); return; }
      tok.remove();
      if (f.cut) xmark(x, y);
      else pulse(f.to);
      // 도착한 노드의 배지·메모를 먼저 놓고, 이름표는 남은 빈 자리에 둔다
      applyThen(f, f.to);
      if (f.label) trail(f, p, q, kind);
      setTimeout(done, reduced ? 0 : 120);
    }
    if (moved && !reduced) afterScroll(function () { tok.style.visibility = ''; requestAnimationFrame(frame); });
    else requestAnimationFrame(frame);
  }

  // 좁은 화면에서 흐름도가 옆으로 넘치면, 지금 움직이는 자리로 밀어 보여 준다
  // 부드러운 스크롤이 끝난 뒤 부른다(scrollend가 없으면 450ms 뒤)
  function afterScroll(fn) {
    var sc = document.querySelector('.stage-scroll'), called = false;
    var go = function () { if (called) return; called = true; sc.removeEventListener('scrollend', go); fn(); };
    if ('onscrollend' in window) sc.addEventListener('scrollend', go);
    setTimeout(go, 'onscrollend' in window ? 900 : 450);
  }
  // 두 노드 상자와 오른쪽 위 배지까지 들어가게 맞춘다. 다 못 넣으면 도착 노드(prefer) 쪽을 다 보이게 한다. 밀었으면 true
  function focusStage(x1, x2, prefer) {
    var sc = document.querySelector('.stage-scroll');
    if (!sc || sc.scrollWidth <= sc.clientWidth + 2) return false;
    if (x2 == null) x2 = x1;
    var k = sc.scrollWidth / 1000;
    var lo = (Math.min(x1, x2) - NODE_W / 2 - 12) * k, hi = (Math.max(x1, x2) + NODE_W / 2 + 40) * k;
    var left;
    if (hi - lo > sc.clientWidth) {
      if (prefer == null) left = (lo + hi) / 2 - sc.clientWidth / 2;
      else if (prefer >= Math.max(x1, x2)) left = hi - sc.clientWidth;
      else left = lo;
    }
    else left = sc.scrollLeft > lo ? lo : sc.scrollLeft + sc.clientWidth < hi ? hi - sc.clientWidth : sc.scrollLeft;
    left = Math.max(0, Math.min(left, sc.scrollWidth - sc.clientWidth));
    if (Math.abs(left - sc.scrollLeft) < 2) return false;
    sc.scrollTo({ left: left, behavior: reduced ? 'auto' : 'smooth' });
    return true;
  }

  function applyThen(f, fallback) {
    if (!f.then) return;
    Object.keys(f.then).forEach(function (id) { if (id !== fallback || f.from) setState(id, f.then[id], true); });
  }

  function xmark(x, y) {
    var g = el('g', { transform: 'translate(' + x + ',' + y + ')' }, scene.trailLayer);
    el('line', { x1: -8, y1: -8, x2: 8, y2: 8, class: 'xmark-line' }, g);
    el('line', { x1: -8, y1: 8, x2: 8, y2: -8, class: 'xmark-line' }, g);
  }

  // 지나간 흐름의 이름은 선 위에 남긴다. 한 선에는 가장 최근 것 하나만 두고, 전체 순서는 아래 기록 줄에 적는다.
  // 선 가운데가 노드·배지·메모와 겹치면 선을 따라 비키거나 선 옆으로 옮긴다.
  function trail(f, p, q, kind) {
    var key = pairKey(f.from, f.to);
    if (scene.trails[key]) scene.trails[key].remove();
    release('trail:' + key);
    scene.trailArgs[key] = [f, p, q, kind];
    var t = pill(scene.trailLayer, 0, 0, f.label, 'pill trail k-' + kind, !!f.mono);
    var w = Number(t.querySelector('rect').getAttribute('width'));
    var dx = q.x - p.x, dy = q.y - p.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
    var nx = -dy / len, ny = dx / len;
    var flat = Math.abs(dx) > Math.abs(dy);
    var fracs = f.cut ? [0.28, 0.2, 0.36, 0.44] : [0.5, 0.38, 0.62, 0.28, 0.72];
    var got = placePill(t, w, function (w, h) {
      // 선 위 → 선 바로 옆 → 노드 상자 높이를 넘어선 옆 순으로 본다
      var sides = flat ? [0, h / 2 + 10, -(h / 2 + 10), NODE_H / 2 + h / 2 + 14, -(NODE_H / 2 + h / 2 + 14)] : [0, w / 2 + 12, -(w / 2 + 12)];
      var cands = [];
      sides.forEach(function (sd) {
        fracs.forEach(function (fr) {
          var bx = p.x + dx * fr, by = p.y + dy * fr;
          cands.push({ x: bx + nx * sd, y: by + ny * sd, bx: bx, by: by, far: Math.abs(sd) > NODE_H / 2 });
        });
      });
      return bestSpot(cands, w, h, null, []);
    });
    var spot = got.spot;
    t.setAttribute('transform', 'translate(' + spot.x + ',' + spot.y + ')' + (got.k === 1 ? '' : ' scale(' + got.k + ')'));
    // 선에서 멀리 비켜 둔 이름표는 어느 선의 것인지 보이게 짧은 점선으로 잇는다
    if (scene.leaders[key]) { scene.leaders[key].remove(); delete scene.leaders[key]; }
    if (spot.far) {
      var ly = spot.y + (spot.by > spot.y ? got.h / 2 : -got.h / 2);
      scene.leaders[key] = el('line', { x1: spot.bx, y1: spot.by, x2: spot.x, y2: ly, class: 'leader k-' + kind }, scene.trailLayer);
      scene.trailLayer.insertBefore(scene.leaders[key], scene.trailLayer.firstChild);
    }
    occupy('trail:' + key, null, spot.x - got.w / 2, spot.y - got.h / 2, spot.x + got.w / 2, spot.y + got.h / 2);
    scene.trails[key] = t;
  }

  function logFlow(f, kind) {
    var li = document.createElement('li');
    li.className = 'k-' + kind;
    var who = f.from ? scene.nodes[f.from].label + ' → ' + scene.nodes[f.to].label : scene.nodes[f.at].label;
    var what = f.label || (f.then && f.then[f.at] && f.then[f.at].note) || '';
    li.innerHTML = '<i></i><span class="who">' + esc(who) + '</span>' + (what ? '<span class="what">' + esc(what) + '</span>' : '');
    $('flowlog').appendChild(li);
  }

  function onStepDone(run) {
    if (!cur.playing || run !== cur.run) return;
    cur.timer = setTimeout(function () {
      if (!cur.playing) return;
      var lesson = lessons[cur.ch];
      if (cur.step < lesson.steps.length - 1) goStep(cur.step + 1);
      else stopPlay();
    }, reduced ? 4000 : 2600);
  }


  // ---------- 이야기로 듣기 ----------
  // talks/talkNN.js가 window.TALKS[N]에 단계마다 [{ who: 'host'|'dev', text }] 대본을 넣는다.
  // 브라우저의 음성 읽기로 진행자와 개발자 목소리를 번갈아 읽고, 단계 대본이 끝나면 다음 단계로, 장이 끝나면 다음 장으로 넘어간다.
  var talks = window.TALKS || {};
  var synth = window.speechSynthesis;
  var SPEEDS = [0.9, 1.0, 1.15, 1.3];
  var WHO = { host: '진행자', dev: '개발자' };
  var prefs = loadPrefs();
  var talk = { on: false, line: 0, part: 0, heardOnce: false, token: 0, speed: SPEEDS.indexOf(prefs.speed) >= 0 ? prefs.speed : 1, voices: null, utter: null, silent: false, ready: false };

  function pickVoices() {
    if (!synth) return null;
    var ko = synth.getVoices().filter(function (v) { return /^ko/i.test(v.lang); });
    if (!ko.length) return null;
    // 네트워크 목소리는 긴 문장 중간에 끊기는 일이 있어 이 기기의 목소리를 먼저 쓴다
    ko.sort(function (a, b) { return (b.localService ? 1 : 0) - (a.localService ? 1 : 0); });
    // '유나'와 '유나(고품질)'처럼 같은 화자가 둘로 잡히면 한 목소리로 보고 높낮이로 구분한다
    var base = function (v) { return v.name.replace(/\s*[(（].*$/, '').trim(); };
    var other = ko.filter(function (v) { return base(v) !== base(ko[0]); })[0];
    return { host: ko[0], dev: other || ko[0], same: !other };
  }
  if (synth) {
    talk.voices = pickVoices();
    talk.ready = !!synth.getVoices().length;
    synth.addEventListener && synth.addEventListener('voiceschanged', function () { talk.voices = pickVoices(); talk.ready = true; talkNote(); });
    // 목소리 목록을 늦게 주는 브라우저가 있어, 목록이 비어 있으면 잠시 뒤에 판단한다
    setTimeout(function () { talk.ready = true; talkNote(); }, 1200);
  }
  function talkNote() {
    var note = '';
    if (!synth) note = '이 브라우저는 음성 읽기를 지원하지 않아 대본만 차례로 보여 드립니다.';
    else if (talk.ready && !talk.voices) note = '한국어 목소리가 없어 소리가 나지 않거나 어색할 수 있습니다. 자막으로 따라가 주세요.';
    $('talk-note').textContent = note;
  }

  function talkLines() {
    var t = talks[cur.ch];
    return (t && t[cur.step]) || [];
  }

  function talkStep() {
    var lines = talkLines();
    $('talk').hidden = !talks[cur.ch];
    var box = $('talk-lines');
    box.innerHTML = lines.map(function (l, k) {
      return '<li class="' + (l.who === 'host' ? 'host' : 'dev') + '" data-k="' + k + '"><span class="who">' + WHO[l.who === 'host' ? 'host' : 'dev'] + '</span><span class="say">' + inline(l.text) + '</span></li>';
    }).join('');
    box.scrollTop = 0;
    talk.line = 0;
    talk.part = 0;
    talkButton();
    if (talk.on) {
      talk.token++;
      if (synth) synth.cancel();
      var token = talk.token;
      // 흐름도가 먼저 움직이기 시작한 뒤 읽는다
      setTimeout(function () { if (token === talk.token) speak(0, token); }, reduced ? 0 : 700);
    }
  }

  // 귀로 듣기 좋게: 백틱·굵게 표시를 떼고, 코드의 밑줄·괄호·점·등호와 날짜를 말로 바꾼다
  function spoken(text) {
    return text.replace(/\*\*/g, '').replace(/`([^`]+)`/g, function (m, c) {
      return c.replace(/\(\)/g, '').replace(/\(([^)]*)\)/g, ' $1').replace(/\s*=\s*/g, ' ')
        .replace(/([A-Za-z])\.([A-Za-z])/g, '$1 점 $2').replace(/_/g, ' ');
    }).replace(/D\+(\d+)일/g, '디 플러스 $1일').replace(/(\d{4})-(\d{2})-(\d{2})/g, function (m, y, mo, d) { return y + '년 ' + Number(mo) + '월 ' + Number(d) + '일'; });
  }
  // 긴 줄은 문장 단위로 나눠 읽는다. 한 번에 길게 읽히면 중간에 끊기는 목소리가 있다.
  function sentences(text) {
    var out = [];
    // 옛 Safari는 뒤를 보는 정규식을 몰라 스크립트 전체가 멈추므로, 앞에서부터 잘라 낸다
    // 문장부호 뒤에 빈칸이 올 때만 끊는다. 8.4, 98.9% 같은 수 안의 점에서 끊으면 숫자를 잘못 읽는다
    (text.match(/(?:[^.?!]|[.?!]+(?=\S))+(?:[.?!]+(?=\s|$)|$)\s*/g) || [text]).map(function (x) { return x.trim(); }).forEach(function (s) {
      if (s.length <= 90) { if (s) out.push(s); return; }
      var buf = '';
      (s.match(/(?:[^,]|,(?=\S))+(?:,(?=\s)|$)\s*/g) || [s]).map(function (x) { return x.trim(); }).forEach(function (c) {
        if (buf && (buf + ' ' + c).length > 90) { out.push(buf); buf = c; } else buf = buf ? buf + ' ' + c : c;
      });
      if (buf) out.push(buf);
    });
    return out;
  }

  function mark(k) {
    var box = $('talk-lines');
    box.classList.toggle('playing', talk.on);
    [].forEach.call(box.children, function (li, n) {
      li.classList.toggle('now', n === k);
      if (n === k) box.scrollTop = li.offsetTop - box.offsetTop - 8;
    });
  }

  // 소리 없이 끝났다는 알림만 오는 환경: 한 번 알리고 자막을 켜 둔다
  function silentNotice() {
    if (talk.silent) return;
    talk.silent = true;
    $('talk-note').textContent = '소리가 나지 않아 자막만 넘깁니다. 시스템 음량과 음성 설정을 확인해 주세요.';
    $('talk-sub').checked = true;
    $('talk-lines').classList.remove('off');
  }

  function speak(k, token) {
    if (!talk.on || token !== talk.token) return;
    var lines = talkLines();
    if (k >= lines.length) {
      talk.line = lines.length;
      mark(-1);
      var lesson = lessons[cur.ch];
      setTimeout(function () {
        if (!talk.on || token !== talk.token) return;
        if (cur.step < lesson.steps.length - 1) goStep(cur.step + 1);
        else if (cur.ch < 12 && lessons[cur.ch + 1]) location.hash = '#ch' + (cur.ch + 1);
        else { stopTalk(); $('talk-note').textContent = '연재 끝까지 들었습니다.'; }
      }, 900);
      return;
    }
    if (k !== talk.line) talk.part = 0;
    talk.line = k;
    mark(k);
    var l = lines[k];
    // 자막을 읽을 만큼은 머문다(소리 없이 곧바로 끝났다고 알리는 환경도 있다)
    var least = Math.max(1500, l.text.length * 70 / talk.speed);
    var started = Date.now();
    var after = function () {
      setTimeout(function () { speak(k + 1, token); }, Math.max(250, least - (Date.now() - started)));
    };
    if (!synth) { setTimeout(function () { speak(k + 1, token); }, Math.max(2500, least)); return; }
    var parts = sentences(spoken(l.text));
    var from = talk.part;
    talk.part = 0;
    if (from >= parts.length) { speak(k + 1, token); return; }
    sayParts(parts, from, l.who, token, after);
  }

  function sayParts(parts, i, who, token, done) {
    if (!talk.on || token !== talk.token) return;
    // 다 읽은 줄은 part를 끝으로 둔다. 다음 줄을 기다리는 틈에 멈췄다가 이어 들어도 같은 줄을 다시 읽지 않는다
    if (i >= parts.length) { talk.part = parts.length; done(); return; }
    talk.part = i;
    var u = new SpeechSynthesisUtterance(parts[i]);
    talk.utter = u; // 참조가 없으면 끝 알림 전에 치워지는 브라우저가 있다
    u.lang = 'ko-KR';
    u.rate = talk.speed;
    var v = talk.voices;
    if (v) {
      u.voice = who === 'host' ? v.host : v.dev;
      if (v.same) u.pitch = who === 'host' ? 1.15 : 0.85;
    }
    var finished = false, heard = false, watch = null, retried = parts.retry === i;
    var go = function (again) {
      if (finished) return;
      finished = true;
      clearTimeout(watch); clearTimeout(startWatch);
      if (talk.on && token === talk.token) sayParts(parts, again ? i : i + 1, who, token, done);
    };
    // 읽기 시작 알림이 오지 않으면 소리가 나지 않는 것으로 본다. 다만 목소리를 불러오느라 늦는 경우가 있어,
    // 아직 읽는 중이거나 줄에 남아 있으면 더 기다리고(한 번이라도 소리가 난 환경이면 넉넉히), 그래도 없으면 자막 시간만큼 머문 뒤 넘어간다.
    var waited = 0;
    var check = function () {
      if (heard || finished) return;
      waited += 1;
      // 이미 소리 없음을 알린 환경이면 더 기다리지 않는다
      var limit = talk.silent ? 1 : talk.heardOnce ? 4 : 3;
      if ((synth.speaking || synth.pending) && waited < limit) { startWatch = setTimeout(check, 2000); return; }
      finished = true;
      synth.cancel();
      silentNotice();
      finished = false;
      go();
    };
    var startWatch = setTimeout(check, 2500);
    u.onstart = function () {
      heard = true;
      talk.heardOnce = true;
      clearTimeout(startWatch);
      // 끝 알림이 오지 않는 경우를 대비해, 읽기 시작한 뒤 글자 수로 잡은 시간이 넉넉히 지나면 넘어간다
      watch = setTimeout(go, (1500 + parts[i].length * 160 / talk.speed) * 1.3);
    };
    u.onend = function () { if (!heard) silentNotice(); go(); };
    u.onerror = function (e) {
      if (!talk.on || token !== talk.token) { finished = true; clearTimeout(watch); clearTimeout(startWatch); return; }
      if (e.error === 'not-allowed') {
        finished = true; clearTimeout(watch); clearTimeout(startWatch);
        stopTalk();
        $('talk-note').textContent = '브라우저가 음성 재생을 막았습니다. 듣기 버튼을 한 번 더 눌러 주세요.';
        return;
      }
      // 다른 탭이나 시스템이 끊은 문장은 한 번 다시 읽고, 또 끊기거나 읽기에 실패하면 건너뛴다
      if ((e.error === 'interrupted' || e.error === 'canceled') && !retried) { parts.retry = i; go(true); return; }
      go();
    };
    synth.speak(u);
  }

  function talkButton() {
    var b = $('talk-play');
    b.classList.toggle('on', talk.on);
    b.setAttribute('aria-pressed', talk.on ? 'true' : 'false');
    b.textContent = talk.on ? '❚❚ 멈춤' : talk.line > 0 && talk.line < talkLines().length ? '▶ 이어 듣기' : '▶ 듣기';
    $('live').setAttribute('aria-live', talk.on ? 'off' : 'polite');
  }

  function startTalk() {
    stopPlay();
    talkNote();
    talk.silent = false;
    var lines = talkLines();
    // 이 단계 대사를 다 들은 뒤라면 다음 단계부터 이어 간다
    if (talk.line >= lines.length) {
      talk.on = true;
      if (cur.step < lessons[cur.ch].steps.length - 1) { goStep(cur.step + 1); return; }
      if (cur.ch < 12 && lessons[cur.ch + 1]) { location.hash = '#ch' + (cur.ch + 1); return; }
      talk.line = 0;
    }
    talk.on = true;
    talk.token++;
    talkButton();
    if (synth) synth.cancel();
    speak(talk.line, talk.token);
  }
  function stopTalk() {
    talk.on = false;
    talk.token++;
    if (synth) synth.cancel();
    talkButton();
    mark(-1);
    $('talk-lines').classList.remove('playing');
  }

  function speedLabel() {
    var b = $('talk-speed');
    var t = (talk.speed === 1 ? '1.0' : String(talk.speed));
    b.textContent = t + 'x';
    b.setAttribute('aria-label', '읽는 빠르기 ' + t + '배');
  }
  speedLabel();
  if (prefs.sub === false) { $('talk-sub').checked = false; $('talk-lines').classList.add('off'); }

  $('talk-play').addEventListener('click', function () { if (talk.on) stopTalk(); else startTalk(); });
  $('talk-speed').addEventListener('click', function () {
    talk.speed = SPEEDS[(SPEEDS.indexOf(talk.speed) + 1) % SPEEDS.length];
    prefs.speed = talk.speed; savePrefs(prefs);
    speedLabel();
    talk.part = 0;
    if (talk.on) startTalk();
  });
  $('talk-sub').addEventListener('change', function () {
    $('talk-lines').classList.toggle('off', !this.checked);
    prefs.sub = this.checked; savePrefs(prefs);
  });
  // 페이지를 떠나거나 탭을 가리면 멈춘다. 숨긴 탭에서는 타이머와 그림이 늦어져 대사와 흐름도가 어긋난다.
  window.addEventListener('pagehide', function () { if (talk.on) stopTalk(); else if (synth) synth.cancel(); });
  window.addEventListener('pageshow', function (e) { if (e.persisted) { talk.on = false; talkButton(); } });
  // 잠깐 가려지는 것(창 전환, 다른 창이 덮음)으로는 멈추지 않고, 2초 넘게 숨겨져 있을 때만 멈춘다
  var hideTimer = null;
  document.addEventListener('visibilitychange', function () {
    clearTimeout(hideTimer);
    if (!document.hidden || !talk.on) return;
    hideTimer = setTimeout(function () {
      if (!document.hidden || !talk.on) return;
      stopTalk();
      $('talk-note').textContent = '탭을 벗어나 듣기를 멈췄습니다. 이어 듣기를 누르면 이어 갑니다.';
    }, 2000);
  });
  talkNote();

  // ---------- 조작 ----------
  function stopPlay() {
    cur.playing = false;
    clearTimeout(cur.timer);
    var b = $('play');
    b.classList.remove('on');
    b.textContent = '▶ 자동 재생';
  }
  function togglePlay() {
    if (cur.playing) { stopPlay(); return; }
    stopTalk();
    cur.playing = true;
    var b = $('play');
    b.classList.add('on');
    b.textContent = '❚❚ 멈춤';
    var lesson = lessons[cur.ch];
    if (cur.step === lesson.steps.length - 1) goStep(0); else playStep();
  }
  function next() {
    var lesson = lessons[cur.ch];
    if (!lesson) return;
    if (cur.step < lesson.steps.length - 1) goStep(cur.step + 1);
    else location.hash = '#ch' + (cur.ch < 12 ? cur.ch + 1 : 1);
  }
  function prev() { if (cur.step > 0) goStep(cur.step - 1); }
  // 설명이 흐름도 아래에 있는 좁은 화면에서는, 단계를 넘기면 흐름도로 올라가 움직임을 보게 한다
  function showStage() {
    if (window.innerWidth > 820) return;
    document.querySelector('.stage-card').scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  }

  $('next').addEventListener('click', function () { stopPlay(); next(); showStage(); });
  $('prev').addEventListener('click', function () { stopPlay(); prev(); showStage(); });
  $('m-next').addEventListener('click', function () { stopPlay(); next(); });
  $('m-prev').addEventListener('click', function () { stopPlay(); prev(); });
  $('replay').addEventListener('click', function () { if (lessons[cur.ch]) playStep(); });
  $('play').addEventListener('click', function () { if (lessons[cur.ch]) togglePlay(); });
  function closeCourse(focusBack) {
    var c = document.querySelector('.course');
    if (!c.classList.contains('open')) return false;
    c.classList.remove('open');
    var h = document.querySelector('.course-head');
    h.setAttribute('aria-expanded', 'false');
    if (focusBack) h.focus();
    return true;
  }
  document.querySelector('.course-head').addEventListener('click', function () {
    var open = document.querySelector('.course').classList.toggle('open');
    this.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  // 펼친 장 목록은 Esc나 바깥을 누르면 닫는다
  document.addEventListener('click', function (e) { if (!e.target.closest('.course')) closeCourse(false); });
  $('x-next').addEventListener('click', function () { stopPlay(); next(); });
  $('x-prev').addEventListener('click', function () { stopPlay(); prev(); });
  document.addEventListener('keydown', function (e) {
    if (e.target.closest && e.target.closest('input, textarea, select')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') { if (closeCourse(true)) e.preventDefault(); return; }
    if (e.key === 'ArrowRight') { stopPlay(); next(); }
    else if (e.key === 'ArrowLeft') { stopPlay(); prev(); }
    else if (e.key === 'r' || e.key === 'R') { if (lessons[cur.ch]) playStep(); }
    else if (e.key === ' ' && !(e.target.closest && e.target.closest('button, a'))) { e.preventDefault(); if (lessons[cur.ch]) togglePlay(); }
    else return;
  });

  function route() {
    var m = /^#ch(\d+)(?:\/(\d+))?$/.exec(location.hash);
    var ch = m ? Number(m[1]) : (progress.last || 1);
    var step = m && m[2] ? Number(m[2]) - 1 : 0;
    if (ch < 1 || ch > 12) ch = 1;
    if (lessons[ch]) step = Math.max(0, Math.min(step, lessons[ch].steps.length - 1));
    progress.last = ch;
    saveProgress();
    if (ch !== cur.ch) openChapter(ch, step);
    else if (lessons[ch] && step !== cur.step) goStep(step);
    else if (lessons[ch]) {
      var want = '#ch' + ch + (step ? '/' + (step + 1) : '');
      if (location.hash !== want) history.replaceState(null, '', want);
    }
    document.querySelector('.course').classList.remove('open');
    document.querySelector('.course-head').setAttribute('aria-expanded', 'false');
  }
  window.addEventListener('hashchange', route);
  route();
})();
