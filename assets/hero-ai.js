/*!
 * hero-ai.js — 첫 화면 움직이는 배경(초지능·첨단산업 이미지)
 * 사용법: <canvas data-hero-ai data-anchor=".hero .hero-orb"></canvas> 를 두고 이 파일을 불러오면 저절로 시작
 * 외부 이미지·동영상 파일 없이 코드로만 그림(용량 약 10KB). 저작권 문제 없음.
 * - 화면이 안 보일 때(다른 탭)는 자동 정지
 * - 기기 설정에서 '동작 줄이기'를 켠 이용자에게는 정지 화면으로 표시
 * - 휴대폰에서는 점 개수를 줄여 가볍게 동작
 */
(function (global) {
  'use strict';

  function init(canvas, options) {
    var opt = options || {};
    var ACC = opt.accent || '120,170,255';   // 주 강조색(차가운 청색)
    var CORE = opt.core || '225,236,255';   // 밝은 점 색
    var ctx = canvas.getContext('2d');
    var W = 0, H = 0, DPR = 1, mobile = false;
    var reduce = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;

    var sphere = [], edges = [], net = [], traces = [], spulses = [];
    var rings = [
      { inc: 1.15, node: 0.4, r: 1.32, speed: 0.22, sat: 0 },
      { inc: 1.75, node: -0.9, r: 1.5, speed: -0.15, sat: 2 }
    ];
    var rotY = 0, tiltX = 0.36, last = 0, time = 0, raf = 0;
    var mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    var cx = 0, cy = 0, R = 100;

    function rand(a, b) { return a + Math.random() * (b - a); }

    /* ---------- 구성요소 만들기 ---------- */
    function buildSphere() {
      sphere = []; edges = [];
      var n = mobile ? 240 : 400, g = Math.PI * (3 - Math.sqrt(5)), i, j, k;
      for (i = 0; i < n; i++) {
        var y = 1 - (i / (n - 1)) * 2, r = Math.sqrt(1 - y * y), th = g * i;
        sphere.push({ x: Math.cos(th) * r, y: y, z: Math.sin(th) * r, px: 0, py: 0, pz: 0, ry: 0 });
      }
      var seen = {};
      for (i = 0; i < n; i++) {
        var a = sphere[i], best = [];
        for (j = 0; j < n; j++) {
          if (i === j) continue;
          var b = sphere[j], dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
          best.push([dx * dx + dy * dy + dz * dz, j]);
        }
        best.sort(function (p, q) { return p[0] - q[0]; });
        for (k = 0; k < 3; k++) {
          var m = best[k][1], key = i < m ? i + '_' + m : m + '_' + i;
          if (!seen[key]) { seen[key] = 1; edges.push([i, m]); }
        }
      }
    }

    function buildNet() {
      net = [];
      var n = Math.min(Math.round(W * H / (mobile ? 15000 : 13000)), 110);
      for (var i = 0; i < n; i++) {
        net.push({ x: rand(0, W), y: rand(0, H), vx: rand(-0.12, 0.12), vy: rand(-0.12, 0.12) });
      }
    }

    // 반도체 회로 배선 느낌의 선(아래에서 위로, 직각·45도 꺾임)
    function buildTraces() {
      traces = [];
      var k = mobile ? 9 : 18;
      for (var i = 0; i < k; i++) {
        var x = rand(W * 0.02, W * 0.98), y = H + 4, pts = [[x, y]];
        var limit = H * rand(0.5, 0.82), steps = Math.floor(rand(3, 7));
        for (var s = 0; s < steps; s++) {
          var seg = rand(28, 120);
          var dir = s % 2 === 0 ? [0, -1] : (Math.random() < 0.5 ? [0.7071, -0.7071] : [-0.7071, -0.7071]);
          var nx = x + dir[0] * seg, ny = y + dir[1] * seg;
          if (ny < limit) break;
          x = nx; y = ny; pts.push([x, y]);
        }
        if (pts.length < 2) continue;
        var lens = [0], tot = 0;
        for (var p = 1; p < pts.length; p++) {
          tot += Math.hypot(pts[p][0] - pts[p - 1][0], pts[p][1] - pts[p - 1][1]);
          lens.push(tot);
        }
        traces.push({ pts: pts, lens: lens, len: tot, pos: -rand(0, 900), speed: rand(70, 140) });
      }
    }

    function layout() {
      var rect = canvas.getBoundingClientRect();
      W = Math.max(1, rect.width); H = Math.max(1, rect.height);
      DPR = Math.min(global.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      var wasMobile = mobile;
      mobile = W < 760;
      var an = opt.anchor;
      if (an && an.getBoundingClientRect && an.offsetWidth && opt.place !== 'greet') {
        // 기준 자리(첫 화면 오른쪽 빈 칸, 휴대폰은 글 아래 칸) 한가운데에 구체를 둔다
        var ar = an.getBoundingClientRect();
        cx = ar.left - rect.left + ar.width / 2;
        cy = ar.top - rect.top + ar.height / 2;
        R = Math.min(ar.width, ar.height) * (mobile ? 0.34 : 0.42);
      } else if (opt.place === 'greet') {
        // 인사말: 오른쪽 여백에 큰 구체를 반쯤 걸치게(편지 카드는 반투명 유리)
        if (mobile) { R = W * 0.3; cx = W * 0.88; cy = R + 48; }
        else {
          var lr = an && an.getBoundingClientRect ? an.getBoundingClientRect() : null;
          var m = lr && lr.width ? rect.right - lr.right : 0;   // 편지 오른쪽 여백 너비
          if (m >= 300) { R = Math.min(m * 0.36, H * 0.3); cx = lr.right - rect.left + m / 2; cy = H * 0.52; }
          else { R = Math.min(H * 0.34, W * 0.2); cx = W - R * 0.35; cy = H * 0.56; }
        }
      } else if (mobile) { cx = W * 0.5; cy = H * 0.27; R = Math.min(W * 0.33, H * 0.2); }
      else { cx = W * (W < 1100 ? 0.8 : 0.71); cy = H * 0.5; R = Math.min(W * 0.2, H * 0.28); }
      if (!sphere.length || wasMobile !== mobile) buildSphere();
      buildNet(); buildTraces();
    }

    /* ---------- 3차원 투영 ---------- */
    function proj(x, y, z, out) {
      var c = Math.cos(rotY), s = Math.sin(rotY);
      var x1 = x * c - z * s, z1 = x * s + z * c;
      var ct = Math.cos(tiltX), st = Math.sin(tiltX);
      var y2 = y * ct - z1 * st, z2 = y * st + z1 * ct;
      var f = 3.4 / (3.4 + z2);
      out.px = cx + mouse.x * 14 + x1 * R * f;
      out.py = cy + mouse.y * 10 + y2 * R * f;
      out.pz = z2; out.ry = y2;
      return out;
    }
    function depthA(z) { return 0.12 + 0.88 * ((1 - z) / 2); } // 앞쪽일수록 진하게

    /* ---------- 그리기 ---------- */
    function drawGlow() {
      var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 2.1);
      g.addColorStop(0, 'rgba(' + ACC + ',0.20)');
      g.addColorStop(0.45, 'rgba(' + ACC + ',0.06)');
      g.addColorStop(1, 'rgba(' + ACC + ',0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }

    function pointOn(tr, d) {
      for (var i = 1; i < tr.lens.length; i++) {
        if (d <= tr.lens[i]) {
          var t = (d - tr.lens[i - 1]) / (tr.lens[i] - tr.lens[i - 1] || 1);
          var a = tr.pts[i - 1], b = tr.pts[i];
          return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        }
      }
      return tr.pts[tr.pts.length - 1];
    }

    function drawTraces(dt) {
      ctx.lineWidth = 1;
      for (var i = 0; i < traces.length; i++) {
        var tr = traces[i], p = tr.pts;
        ctx.strokeStyle = 'rgba(' + ACC + ',0.10)';
        ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]);
        for (var j = 1; j < p.length; j++) ctx.lineTo(p[j][0], p[j][1]);
        ctx.stroke();
        var e = p[p.length - 1];
        ctx.strokeStyle = 'rgba(' + ACC + ',0.22)';
        ctx.beginPath(); ctx.arc(e[0], e[1], 2.6, 0, Math.PI * 2); ctx.stroke();

        tr.pos += tr.speed * dt;
        if (tr.pos > tr.len + 60) tr.pos = -rand(200, 1400);
        if (tr.pos > 0 && tr.pos <= tr.len) {
          for (var q = 0; q < 6; q++) {           // 빛이 꼬리를 끌며 흐름
            var d = tr.pos - q * 7; if (d < 0) break;
            var pt = pointOn(tr, d);
            ctx.fillStyle = 'rgba(' + CORE + ',' + (0.75 - q * 0.12) + ')';
            ctx.beginPath(); ctx.arc(pt[0], pt[1], q === 0 ? 1.8 : 1.2, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
    }

    function drawNet(dt) {
      var max = mobile ? 110 : 140, max2 = max * max, i, j;
      for (i = 0; i < net.length; i++) {
        var a = net[i];
        a.x += a.vx * dt * 60; a.y += a.vy * dt * 60;
        if (a.x < -20) a.x = W + 20; if (a.x > W + 20) a.x = -20;
        if (a.y < -20) a.y = H + 20; if (a.y > H + 20) a.y = -20;
      }
      ctx.lineWidth = 0.6;
      for (i = 0; i < net.length; i++) {
        for (j = i + 1; j < net.length; j++) {
          var dx = net[i].x - net[j].x, dy = net[i].y - net[j].y, d2 = dx * dx + dy * dy;
          if (d2 < max2) {
            ctx.strokeStyle = 'rgba(' + ACC + ',' + (0.13 * (1 - d2 / max2)).toFixed(3) + ')';
            ctx.beginPath(); ctx.moveTo(net[i].x, net[i].y); ctx.lineTo(net[j].x, net[j].y); ctx.stroke();
          }
        }
      }
      ctx.fillStyle = 'rgba(' + CORE + ',0.35)';
      for (i = 0; i < net.length; i++) { ctx.fillRect(net[i].x - 0.8, net[i].y - 0.8, 1.6, 1.6); }
    }

    function drawRings(front) {
      var tmp = {}, seg = 120;
      for (var r = 0; r < rings.length; r++) {
        var rg = rings[r], ci = Math.cos(rg.inc), si = Math.sin(rg.inc), cn = Math.cos(rg.node), sn = Math.sin(rg.node);
        ctx.lineWidth = 0.9;
        var prev = null;
        for (var i = 0; i <= seg; i++) {
          var a = (i / seg) * Math.PI * 2;
          var x = Math.cos(a) * rg.r, z = Math.sin(a) * rg.r;
          var y = -z * si, z1 = z * ci;
          var x2 = x * cn - z1 * sn, z2 = x * sn + z1 * cn;
          var p = proj(x2, y, z2, {});
          if (prev && ((p.pz < 0) === front)) {
            ctx.strokeStyle = 'rgba(' + ACC + ',' + (0.30 * depthA(p.pz)).toFixed(3) + ')';
            ctx.beginPath(); ctx.moveTo(prev.px, prev.py); ctx.lineTo(p.px, p.py); ctx.stroke();
          }
          prev = p;
        }
        // 궤도 위를 도는 위성 점
        var sa = time * rg.speed + rg.sat;
        var sx = Math.cos(sa) * rg.r, sz = Math.sin(sa) * rg.r, sy = -sz * si, sz1 = sz * ci;
        proj(sx * cn - sz1 * sn, sy, sx * sn + sz1 * cn, tmp);
        if ((tmp.pz < 0) === front) {
          ctx.fillStyle = 'rgba(' + CORE + ',' + (0.95 * depthA(tmp.pz)).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(tmp.px, tmp.py, 2.4, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(' + ACC + ',' + (0.35 * depthA(tmp.pz)).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(tmp.px, tmp.py, 6, 0, Math.PI * 2); ctx.stroke();
        }
      }
    }

    function drawSphere(dt) {
      var i, p, sweep = Math.sin(time * 0.45) * 0.95; // 위아래로 훑는 스캔 띠
      for (i = 0; i < sphere.length; i++) { p = sphere[i]; proj(p.x, p.y, p.z, p); }
      ctx.lineWidth = 0.7;
      for (i = 0; i < edges.length; i++) {
        var a = sphere[edges[i][0]], b = sphere[edges[i][1]], z = (a.pz + b.pz) / 2;
        ctx.strokeStyle = 'rgba(' + ACC + ',' + (0.34 * depthA(z)).toFixed(3) + ')';
        ctx.beginPath(); ctx.moveTo(a.px, a.py); ctx.lineTo(b.px, b.py); ctx.stroke();
      }
      for (i = 0; i < sphere.length; i++) {
        p = sphere[i];
        var hot = Math.max(0, 1 - Math.abs(p.ry - sweep) / 0.07);
        var al = depthA(p.pz) * (0.55 + 0.45 * hot);
        ctx.fillStyle = 'rgba(' + CORE + ',' + al.toFixed(3) + ')';
        var s = (p.pz < 0 ? 1.7 : 1.1) + hot * 1.1;
        ctx.fillRect(p.px - s / 2, p.py - s / 2, s, s);
      }
      // 신경망 신호: 무작위 연결선을 따라 빛이 이동
      if (spulses.length < (mobile ? 10 : 18) && Math.random() < dt * 9) {
        spulses.push({ e: edges[(Math.random() * edges.length) | 0], t: 0, sp: rand(0.9, 1.6) });
      }
      for (i = spulses.length - 1; i >= 0; i--) {
        var sp = spulses[i]; sp.t += dt * sp.sp;
        if (sp.t >= 1) {
          // 다음 연결선으로 이어 달리기(신호가 퍼지는 느낌)
          var end = sp.e[1], nexts = [];
          for (var k = 0; k < edges.length && nexts.length < 4; k++) {
            if (edges[k][0] === end && edges[k] !== sp.e) nexts.push(edges[k]);
          }
          if (nexts.length && Math.random() < 0.7) { sp.e = nexts[(Math.random() * nexts.length) | 0]; sp.t = 0; }
          else { spulses.splice(i, 1); continue; }
        }
        var A = sphere[sp.e[0]], B = sphere[sp.e[1]];
        var x = A.px + (B.px - A.px) * sp.t, y = A.py + (B.py - A.py) * sp.t, zz = A.pz + (B.pz - A.pz) * sp.t;
        if (zz < 0.2) {
          ctx.fillStyle = 'rgba(' + CORE + ',' + (0.95 * depthA(zz)).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(' + ACC + ',' + (0.25 * depthA(zz)).toFixed(3) + ')';
          ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    // 관제 화면식 눈금 고리
    function drawReticle() {
      var rr = R * (mobile ? 1.62 : 1.66), n = 120, rot = time * 0.04;
      var ox = cx + mouse.x * 14, oy = cy + mouse.y * 10;
      ctx.lineWidth = 1;
      for (var i = 0; i < n; i++) {
        var a = rot + (i / n) * Math.PI * 2, long = i % 10 === 0;
        var r1 = rr, r2 = rr + (long ? 9 : 4);
        ctx.strokeStyle = 'rgba(' + ACC + ',' + (long ? 0.34 : 0.15) + ')';
        ctx.beginPath();
        ctx.moveTo(ox + Math.cos(a) * r1, oy + Math.sin(a) * r1);
        ctx.lineTo(ox + Math.cos(a) * r2, oy + Math.sin(a) * r2);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(' + ACC + ',0.10)';
      ctx.beginPath(); ctx.arc(ox, oy, Math.max(1, rr - 6), 0, Math.PI * 2); ctx.stroke();
      // 회전하는 짧은 호 두 개
      ctx.strokeStyle = 'rgba(' + CORE + ',0.45)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(ox, oy, Math.max(1, rr - 6), -time * 0.25, -time * 0.25 + 0.5); ctx.stroke();
      ctx.beginPath(); ctx.arc(ox, oy, Math.max(1, rr - 6), Math.PI - time * 0.25, Math.PI - time * 0.25 + 0.22); ctx.stroke();
    }

    function frame(now) {
      if (W < 40 || H < 40 || R < 8) { raf = 0; return; }
      var dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
      last = now; time += dt;
      rotY += dt * (0.12 + Math.abs(mouse.x) * 0.05);
      mouse.x += (mouse.tx - mouse.x) * 0.04; mouse.y += (mouse.ty - mouse.y) * 0.04;

      ctx.clearRect(0, 0, W, H);
      // 글자 크기를 키운 이용자(보기 설정 '크게·아주 크게')에게는 배경 움직임을 더 흐리게
      var big = document.documentElement.hasAttribute('data-fs');
      ctx.globalAlpha = (opt.place === 'greet' ? (mobile ? 0.55 : 0.85) : 1) * (big ? 0.6 : 1);
      drawGlow();
      drawTraces(dt);
      drawNet(dt);
      drawRings(false);
      drawSphere(dt);
      drawRings(true);
      drawReticle();
      if (!reduce) raf = global.requestAnimationFrame(frame);
    }

    var inView = true;
    function start() { if (!raf && !reduce && inView && !document.hidden) { last = 0; raf = global.requestAnimationFrame(frame); } }
    function stop() { if (raf) { global.cancelAnimationFrame(raf); raf = 0; } }

    layout();
    if (reduce) { time = 2; rotY = 0.6; frame(16); } else start();
    if (global.IntersectionObserver) {
      new global.IntersectionObserver(function (es) {
        inView = es[0].isIntersecting;
        if (inView) { layout(); if (reduce) frame(16); else start(); } else stop();
      }).observe(canvas);
    }

    var rt, lastW = W, lastH = H;
    function relayout() {
      clearTimeout(rt);
      rt = setTimeout(function () { layout(); lastW = W; lastH = H; if (reduce) frame(16); else start(); }, 120);
    }
    global.addEventListener('resize', relayout);
    if (global.ResizeObserver) {
      // 글꼴이 늦게 읽혀 첫 화면 높이가 바뀌는 경우에도 다시 맞춤
      new global.ResizeObserver(function () {
        var r = canvas.getBoundingClientRect();
        if (Math.abs(r.width - lastW) > 2 || Math.abs(r.height - lastH) > 2) relayout();
      }).observe(canvas);
    }
    document.addEventListener('visibilitychange', function () { document.hidden ? stop() : start(); });
    global.addEventListener('pointermove', function (e) {
      mouse.tx = (e.clientX / global.innerWidth - 0.5) * 2;
      mouse.ty = (e.clientY / global.innerHeight - 0.5) * 2;
    }, { passive: true });

    return { start: start, stop: stop };
  }

  global.HeroAI = { init: init };

  // 자동 시작: <canvas data-hero-ai data-anchor="CSS선택자"> 가 있으면 저절로 그린다
  // (사이트 보안 정책상 HTML 안에 스크립트를 직접 쓰지 않기 위함)
  function boot() {
    var list = document.querySelectorAll('canvas[data-hero-ai]');
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.__heroAI) continue;
      var sel = c.getAttribute('data-anchor');
      c.__heroAI = init(c, { anchor: sel ? document.querySelector(sel) : null, place: c.getAttribute('data-place') || '' });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
