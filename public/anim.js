/* FitPulse animation engine: procedural exercise demos (canvas, IK/FK skeleton) + Dev avatar */
(function () {
  const L = { torso: 90, thigh: 56, shin: 54, uarm: 46, farm: 42, foot: 18, head: 14 };
  const DEF = { h: [0, 117], t: 0, F: [0, 8], fa: -26, H: [4, 125], A: [3, 3], hd: 0 };
  const rad = d => d * Math.PI / 180;
  const ease = u => 0.5 - 0.5 * Math.cos(Math.PI * u);
  const lerp = (a, b, u) => Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * u) : a + (b - a) * u;

  function ik(p0, p1, l1, l2, sign) {
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], d = Math.hypot(dx, dy) || 1e-6;
    const dm = Math.min(d, l1 + l2 - 0.01), a = (dm * dm + l1 * l1 - l2 * l2) / (2 * dm);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a)), ux = dx / d, uy = dy / d;
    return { j: [p0[0] + ux * a + sign * -uy * h, p0[1] + uy * a + sign * ux * h], e: [p0[0] + ux * dm, p0[1] + uy * dm] };
  }
  const vec = th => [Math.sin(rad(th)), -Math.cos(rad(th))];

  function normalize(ex) {
    return ex.seq.map(s => {
      const p = Object.assign({}, DEF, ex.base || {}, s);
      if (!s.A && ex.arm === 'fk') p.A = DEF.A;
      p.F2 = s.F2 || p.F; p.fa2 = s.fa2 != null ? s.fa2 : p.fa;
      p.H2 = s.H2 || p.H; p.A2 = s.A2 || p.A;
      return p;
    });
  }
  function blend(a, b, u) {
    const o = {};
    for (const k of Object.keys(a)) o[k] = lerp(a[k], b[k], u);
    return o;
  }
  function skeleton(p, mode) {
    const tr = rad(p.t), hip = p.h;
    const sh = [hip[0] + L.torso * Math.sin(tr), hip[1] + L.torso * Math.cos(tr)];
    const hr = tr + rad(p.hd);
    const head = [sh[0] + (L.head + 6) * Math.sin(hr), sh[1] + (L.head + 6) * Math.cos(hr)];
    const leg = (F, fa) => { const r = ik(hip, F, L.thigh, L.shin, 1); return { k: r.j, a: r.e, toe: [r.e[0] + L.foot * Math.cos(rad(fa)), r.e[1] + L.foot * Math.sin(rad(fa))] }; };
    const arm = (H, A) => {
      if (mode === 'fk') { const v1 = vec(A[0]), v2 = vec(A[1]); const el = [sh[0] + L.uarm * v1[0], sh[1] + L.uarm * v1[1]]; return { e: el, h: [el[0] + L.farm * v2[0], el[1] + L.farm * v2[1]] }; }
      const r = ik(sh, H, L.uarm, L.farm, -1); return { e: r.j, h: r.e };
    };
    return { hip, sh, head, headR: L.head, l1: leg(p.F, p.fa), l2: leg(p.F2, p.fa2), a1: arm(p.H, p.A), a2: arm(p.H2, p.A2) };
  }

  const HL = { // which body regions glow for each muscle
    chest: ['tU'], back: ['tU'], shoulders: ['sh', 'ua'], biceps: ['ua'], triceps: ['ua'], core: ['tL'], glutes: ['hipc', 'th'], quads: ['th'], hamstrings: ['th'], calves: ['sn'], cardio: ['heart']
  };

  const IO = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { e.target.__vis = e.isIntersecting; })) : null;
  function mount(canvas, exId, opts) {
    opts = opts || {};
    canvas.__vis = true; if (IO) IO.observe(canvas);
    const ex = FD.byId[exId]; if (!ex) return null;
    const ctx = canvas.getContext('2d'), poses = normalize(ex);
    const view = ex.view || [0, -14, 270];
    let speed = opts.speed || 1, playing = true, t0 = performance.now(), phase = 0, raf = 0, lastLabel = -1;
    const css = getComputedStyle(document.documentElement);
    function col(n, f) { return (css.getPropertyValue(n) || f).trim() || f; }
    function resize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1), w = canvas.clientWidth || 320, h = canvas.clientHeight || 240;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
      return { w: canvas.width, h: canvas.height };
    }
    function pose(time) {
      const n = poses.length, hold = 0.18;
      const per = ex.dur + hold, total = per * n, tt = ((time % total) + total) % total;
      const i = Math.floor(tt / per), within = tt - i * per;
      const u = within < hold ? 0 : ease(Math.min(1, (within - hold) / ex.dur));
      return { p: blend(poses[i], poses[(i + 1) % n], u), i, u };
    }
    function frame(now) {
      if (!canvas.isConnected) return;
      raf = requestAnimationFrame(frame);
      if (canvas.__vis === false) { t0 = now; return; }
      if (playing) phase += (now - t0) / 1000 * speed; t0 = now;
      const { w, h } = resize();
      const vh = view[2], sc = h / vh, vw = w / sc, x0 = view[0] - vw / 2;
      const X = x => (x - x0) * sc, Y = y => h - (y - view[1]) * sc;
      const accent = col('--accent', '#c6ff3d'), fg = col('--fg', '#eee'), dim = col('--muted', '#888');
      ctx.clearRect(0, 0, w, h);
      // floor
      const gy = Y(0);
      const g = ctx.createLinearGradient(0, gy, 0, h); g.addColorStop(0, 'rgba(128,128,128,.18)'); g.addColorStop(1, 'rgba(128,128,128,0)');
      ctx.fillStyle = g; ctx.fillRect(0, gy, w, h - gy);
      ctx.strokeStyle = dim; ctx.globalAlpha = .6; ctx.lineWidth = 1.5 * sc; ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke(); ctx.globalAlpha = 1;
      const cur = pose(phase), sk = skeleton(cur.p, ex.arm);
      const line = (a, b, wd, c) => { ctx.strokeStyle = c; ctx.lineWidth = wd * sc; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(X(a[0]), Y(a[1])); ctx.lineTo(X(b[0]), Y(b[1])); ctx.stroke(); };
      const far = dim, near = fg;
      // props behind
      (ex.props || []).forEach(pr => {
        ctx.fillStyle = dim; ctx.globalAlpha = .45;
        if (pr.k === 'bench') ctx.fillRect(X(pr.x1), Y(pr.h), (pr.x2 - pr.x1) * sc, pr.h * sc);
        if (pr.k === 'bar') { ctx.globalAlpha = .9; ctx.fillRect(X(pr.x1), Y(pr.y) - 2 * sc, (pr.x2 - pr.x1) * sc, 4 * sc); ctx.fillRect(X(pr.x1), Y(pr.y), 4 * sc, (pr.y) * sc * 0); }
        ctx.globalAlpha = 1;
      });
      const limb = (A, B, C, wd, c) => { line(A, B, wd, c); line(B, C, wd, c); };
      // far limbs
      limb(sk.sh, sk.a2.e, sk.a2.h, 9, far);
      limb(sk.hip, sk.l2.k, sk.l2.a, 11, far); line(sk.l2.a, sk.l2.toe, 8, far);
      // torso + near leg
      line(sk.hip, sk.sh, 17, near);
      limb(sk.hip, sk.l1.k, sk.l1.a, 12, near); line(sk.l1.a, sk.l1.toe, 9, near);
      // highlights
      const pulse = .55 + .35 * Math.sin(performance.now() / 260);
      const act = new Set(); (ex.targets || []).forEach(t => (HL[t] || []).forEach(r => act.add(r)));
      ctx.save(); ctx.globalAlpha = pulse; ctx.shadowColor = accent; ctx.shadowBlur = 14 * sc;
      const mix = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      if (act.has('tU')) line(mix(sk.hip, sk.sh, .45), mix(sk.hip, sk.sh, .98), 17, accent);
      if (act.has('tL')) line(sk.hip, mix(sk.hip, sk.sh, .5), 17, accent);
      if (act.has('ua')) { line(sk.sh, sk.a1.e, 11, accent); }
      if (act.has('th')) line(sk.hip, mix(sk.hip, sk.l1.k, .95), 13, accent);
      if (act.has('sn')) line(sk.l1.k, sk.l1.a, 13, accent);
      if (act.has('sh') || act.has('hipc')) { const c = act.has('sh') ? sk.sh : sk.hip; ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(X(c[0]), Y(c[1]), 9 * sc, 0, 7); ctx.fill(); }
      ctx.restore();
      // near arm + head
      limb(sk.sh, sk.a1.e, sk.a1.h, 10, near);
      ctx.fillStyle = near; ctx.beginPath(); ctx.arc(X(sk.head[0]), Y(sk.head[1]), sk.headR * sc, 0, 7); ctx.fill();
      // joints
      ctx.fillStyle = accent; [sk.sh, sk.hip, sk.a1.e, sk.l1.k].forEach(j => { ctx.beginPath(); ctx.arc(X(j[0]), Y(j[1]), 3.4 * sc, 0, 7); ctx.fill(); });
      // weights
      if (ex.weight) {
        [sk.a1.h, sk.a2.h].forEach((hd, i) => {
          if (i === 1 && ex.weight === 'bb') return;
          ctx.fillStyle = ex.weight === 'bb' ? '#2b2f36' : '#3a3f48'; ctx.strokeStyle = accent; ctx.lineWidth = 2 * sc;
          ctx.beginPath(); ctx.arc(X(hd[0]), Y(hd[1]), (ex.weight === 'bb' ? 18 : 9) * sc, 0, 7); ctx.fill(); ctx.stroke();
          ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(X(hd[0]), Y(hd[1]), 3 * sc, 0, 7); ctx.fill();
        });
      }
      if (act.has('heart')) { ctx.fillStyle = accent; ctx.globalAlpha = pulse; ctx.font = `${16 * sc}px system-ui`; ctx.fillText('♥', X(sk.sh[0]) - 6 * sc, Y(sk.sh[1]) - 4 * sc); ctx.globalAlpha = 1; }
      if (opts.onPhase && cur.i !== lastLabel) { lastLabel = cur.i; opts.onPhase(cur.i, poses.length); }
    }
    raf = requestAnimationFrame(frame);
    return {
      toggle() { playing = !playing; return playing; },
      setSpeed(s) { speed = s; },
      get playing() { return playing; },
      stop() { cancelAnimationFrame(raf); }
    };
  }

  // ---------- Dev avatar ----------
  const SKIN = '#a4643b', FACE = '#b0703f', SKIN_D = '#8c5030', HAIR = '#15100e';
  function devSVG(photo) {
    const id = 'dv' + Math.random().toString(36).slice(2, 7);
    const curls = [[72, 70, 11], [80, 56, 12], [93, 47, 13], [108, 42, 13], [123, 43, 13], [137, 49, 13], [146, 60, 12], [149, 73, 10], [88, 62, 10], [101, 56, 10], [115, 54, 10], [129, 57, 10], [140, 66, 8], [79, 69, 8]]
      .map(c => `<circle cx="${c[0]}" cy="${c[1]}" r="${c[2]}" fill="${HAIR}"/>`).join('');
    return `<svg class="dev-svg" viewBox="7 0 220 300" xmlns="http://www.w3.org/2000/svg" aria-label="Dev, your AI gym buddy">
  <defs><clipPath id="${id}"><circle cx="110" cy="84" r="40"/></clipPath></defs>
  <ellipse cx="110" cy="290" rx="62" ry="7" fill="rgba(0,0,0,.25)"/>
  <g class="dev-body">
    <g class="legs"><rect x="73" y="196" width="35" height="72" rx="13" fill="#1f2430"/><rect x="112" y="196" width="35" height="72" rx="13" fill="#1f2430"/><rect x="104" y="204" width="3" height="58" fill="var(--accent)"/><rect x="113" y="204" width="3" height="58" fill="var(--accent)"/>
      <path d="M70 188h80l6 44h-40l-6-24-6 24H64z" fill="#1f2430"/>
      <rect x="70" y="262" width="40" height="16" rx="8" fill="#f2e9d6"/><rect x="112" y="262" width="40" height="16" rx="8" fill="#f2e9d6"/></g>
    <g class="arm-l"><rect x="38" y="116" width="26" height="62" rx="13" fill="${SKIN}" transform="rotate(10 51 122)"/><circle cx="50" cy="150" r="14" fill="${SKIN}"/><ellipse cx="46" cy="136" rx="8" ry="10" fill="${SKIN_D}" opacity=".35"/></g>
    <path d="M66 112q44-14 88 0l-6 84q-38 8-76 0z" fill="var(--accent)"/>
    <path d="M92 112q18 22 36 0" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="3"/>
    <text x="110" y="170" text-anchor="middle" font-size="22" font-weight="900" fill="#fff" font-family="Impact,Arial Black,sans-serif" letter-spacing="1">DEV</text>
    <g class="arm-r"><rect x="156" y="116" width="26" height="62" rx="13" fill="${SKIN}" transform="rotate(-10 169 122)"/><circle cx="170" cy="150" r="14" fill="${SKIN}"/><ellipse cx="174" cy="136" rx="8" ry="10" fill="${SKIN_D}" opacity=".35"/>
      <g class="db"><rect x="150" y="146" width="40" height="8" rx="3" fill="#555"/><rect x="144" y="136" width="10" height="28" rx="4" fill="#222"/><rect x="186" y="136" width="10" height="28" rx="4" fill="#222"/></g></g>
    <rect x="98" y="104" width="24" height="22" rx="8" fill="${SKIN_D}"/>
    <g class="dev-head">
      <circle cx="70" cy="88" r="7" fill="${SKIN}"/><circle cx="150" cy="88" r="7" fill="${SKIN}"/>
      <circle cx="110" cy="84" r="40" fill="${FACE}"/>
      ${photo ? `<image href="${photo}" x="70" y="44" width="80" height="80" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id})"/>` : `
      ${curls}
      <g class="brows"><rect x="84" y="70" width="20" height="5.5" rx="2.5" fill="${HAIR}" transform="rotate(-4 94 72)"/><rect x="116" y="70" width="20" height="5.5" rx="2.5" fill="${HAIR}" transform="rotate(4 126 72)"/></g>
      <g class="eyes"><ellipse class="eye" cx="95" cy="84" rx="7" ry="7.5" fill="#fff"/><ellipse class="eye" cx="125" cy="84" rx="7" ry="7.5" fill="#fff"/>
        <circle class="pupil" cx="96" cy="85" r="4.2" fill="#2a1710"/><circle class="pupil" cx="126" cy="85" r="4.2" fill="#2a1710"/></g>
      <path d="M110 86q-5 11 1 13" fill="none" stroke="${SKIN_D}" stroke-width="2.5" stroke-linecap="round"/>`}
      <path class="smile" d="M97 104q13 11 26 0" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
      <g class="mouth"><ellipse cx="110" cy="105" rx="10" ry="8" fill="#4a1414"/><rect x="103" y="98" width="14" height="4" rx="1.5" fill="#fff"/><ellipse cx="110" cy="109" rx="6" ry="3.5" fill="#d9626a"/></g>
      ${photo ? '' : `<path class="stache" d="M92 98.5Q101 94.5 110 97.5Q119 94.5 128 98.5Q126 101.5 119 101Q114 100.5 110 99.2Q106 100.5 101 101Q94 101.5 92 98.5Z" fill="${HAIR}"/>`}
    </g>
    <g class="thinkdots"><circle cx="164" cy="38" r="3"/><circle cx="176" cy="28" r="4"/><circle cx="192" cy="16" r="6"/></g>
  </g></svg>`;
  }
  function devMount(el, photo) {
    el.innerHTML = devSVG(photo);
    const svg = el.firstElementChild;
    return {
      set(state) { svg.classList.remove('talking', 'thinking', 'flex'); if (state) svg.classList.add(state); },
      talk(ms) { svg.classList.remove('thinking'); svg.classList.add('talking'); clearTimeout(this._t); this._t = setTimeout(() => svg.classList.remove('talking'), ms); },
      flex() { svg.classList.add('flex'); setTimeout(() => svg.classList.remove('flex'), 2200); }
    };
  }
  window.FA = { mount, devMount, devSVG };
})();
