/* FitPulse feature pack: profiles, XP & badges, wellness, progress, guided workouts, toolkit, couple extras */
(() => {
'use strict';
let FP = null, S, $, $$, esc, api, toast, openModal, closeModal, today, addDays, parse, ymd, fmtDate, round, FDx, GROUPS, IC;
const X = window.FPX = { views: {}, acts: {} };
X.install = fp => { FP = fp; ({ S, $, $$, esc, api, toast, openModal, closeModal, today, addDays, parse, ymd, fmtDate, round, FDx, GROUPS, IC } = fp); };
X.icons = ic => ({
  progress: ic('<path d="M3 17 9 11l4 4 8-8"/><path d="M15 7h6v6"/>'), profile: ic('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>'),
  tools: ic('<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.4 2.4-2.6-.6-.6-2.6z"/>'), more: ic('<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>')
});

// ---------- avatars ----------
const AV = ['😎', '💪', '🦁', '🐯', '🦊', '🐼', '🐨', '🦄', '🔥', '⚡', '🌟', '🏆', '🧘', '🏃', '🚴', '🏊', '🥊', '🏋️', '🥑', '🍉', '🌈', '🚀', '🐉', '🦅'];
const COLORS = ['#ff4a17', '#e6205f', '#f59e0b', '#16a34a', '#0ea5e9', '#6366f1', '#a855f7', '#14b8a6'];
X.avatar = (u, size = 40) => {
  const p = (u && u.profile) || {}, nm = (u && u.name) || '?', c = p.color || COLORS[nm.charCodeAt(0) % COLORS.length];
  return `<span class="avatar" style="width:${size}px;height:${size}px;font-size:${Math.round(size * (p.avatar ? .52 : .5))}px;background:${c}">${esc(p.avatar || nm[0].toUpperCase())}</span>`;
};

// ---------- points, levels, stats ----------
const good = s => s === 'done' || s === 'rest';
const gl = u => { const g = (u && u.goals) || {}, p = (u && u.profile) || {}; return { water: g.water || 8, sleep: g.sleep || 8, steps: g.steps || 8000, protein: g.protein || (p.weight ? Math.round(p.weight * 1.6) : 80) }; };
const mins = l => (l.workouts || []).reduce((a, w) => a + (w.minutes || 0), 0);
const kcalOf = l => (l.meals || []).reduce((a, m) => a + m.cal * (m.qty || 1), 0);
const protOf = l => (l.meals || []).reduce((a, m) => a + m.p * (m.qty || 1), 0);
function dayPts(l, G) {
  if (!l) return 0; let p = 0;
  if (FP.didWorkout(l)) p += 20 + Math.min(10, Math.round(mins(l) / 6)); else if (l.exercise === 'rest') p += 5;
  if ((l.meals || []).length) { p += 5; if (!l.meals.some(m => m.junk)) p += 3; }
  if (l.water >= G.water) p += 4; if (l.sleep >= 7) p += 4; if (l.chal) p += 5; if (l.mood) p += 1;
  return p;
}
const TITLES = ['Rookie', 'Regular', 'Grinder', 'Athlete', 'Beast', 'Warrior', 'Titan', 'Legend'];
function levelOf(xp) {
  const n = Math.floor(Math.sqrt(xp / 60)) + 1, base = 60 * (n - 1) ** 2, next = 60 * n * n;
  return { n, xp, title: TITLES[Math.min(TITLES.length - 1, Math.floor((n - 1) / 2))], base, next, pct: Math.round((xp - base) / (next - base) * 100) };
}
const BADGES = [
  ['first', '🥇', 'First Sweat', 'Log your first workout', s => s.workouts >= 1],
  ['w10', '💪', 'Getting Serious', '10 workouts logged', s => s.workouts >= 10],
  ['w50', '🏅', 'Iron Regular', '50 workouts logged', s => s.workouts >= 50],
  ['w100', '🏆', 'Centurion', '100 workouts logged', s => s.workouts >= 100],
  ['s3', '🔥', 'Warming Up', '3-day streak', s => s.best >= 3],
  ['s7', '🔥', 'On Fire', '7-day streak', s => s.best >= 7],
  ['s30', '☄️', 'Unstoppable', '30-day streak', s => s.best >= 30],
  ['log14', '📒', 'Diarist', 'Log 14 different days', s => s.logged >= 14],
  ['hydro', '💧', 'Hydration Hero', 'Hit your water goal 7 days', s => s.waterDays >= 7],
  ['sleep', '😴', 'Sleep Scholar', 'Sleep 7h+ on 7 days', s => s.sleepDays >= 7],
  ['clean', '🥗', 'Clean Plate', '7 days without junk food', s => s.cleanDays >= 7],
  ['prot', '🍗', 'Protein Pro', 'Hit protein goal 5 days', s => s.proteinDays >= 5],
  ['heavy', '🏋️', 'Heavy Hitter', 'Lift 100 kg or more', s => s.maxLift >= 100],
  ['ton', '🚛', 'Ton Club', 'Move 10,000 kg total volume', s => s.volume >= 10000],
  ['chal', '🎯', 'Challenge Accepted', 'Finish 5 daily challenges', s => s.chal >= 5],
  ['round', '🧩', 'All-Rounder', 'Train 6 different muscle groups', s => s.groups >= 6],
  ['goal', '✅', 'Goal Getter', 'Complete a personal goal', s => s.goalsDone >= 1],
  ['steps', '👟', 'Step Master', 'Hit your step goal 5 days', s => s.stepDays >= 5]
];
function stats(logs, u) {
  const G = gl(u), days = Object.keys(logs).sort(), st = { xp: 0, workouts: 0, minutes: 0, volume: 0, waterDays: 0, sleepDays: 0, cleanDays: 0, proteinDays: 0, stepDays: 0, chal: 0, logged: 0, maxLift: 0, pr: {} };
  const grp = new Set();
  for (const d of days) {
    const l = logs[d]; if (!l) continue; st.xp += dayPts(l, G);
    if (FP.didWorkout(l)) {
      st.workouts++; st.minutes += mins(l);
      l.workouts.forEach(w => {
        (w.targets || []).forEach(t => grp.add(Object.keys(GROUPS).find(g => g !== 'Full body' && GROUPS[g].includes(t)) || t));
        st.volume += (w.sets || 0) * (w.reps || 0) * (w.weight || 0);
        if (w.weight > 0 && w.name) { st.maxLift = Math.max(st.maxLift, w.weight); const p = st.pr[w.name]; if (!p || w.weight > p.w) st.pr[w.name] = { w: w.weight, reps: w.reps, d }; }
      });
    }
    if ((l.meals || []).length || l.exercise || l.weight || l.water || l.sleep) st.logged++;
    if (l.water >= G.water) st.waterDays++; if (l.sleep >= 7) st.sleepDays++; if (l.steps >= G.steps) st.stepDays++;
    if ((l.meals || []).length >= 2 && !l.meals.some(m => m.junk)) st.cleanDays++;
    if (protOf(l) >= G.protein) st.proteinDays++; if (l.chal) st.chal++;
  }
  st.groups = grp.size;
  const t = today(), ok = d => good(FP.dayStatus(logs[d]));
  let cur = 0; for (let i = ok(t) ? 0 : 1; i < 365; i++) { if (ok(addDays(t, -i))) cur++; else break; }
  let best = 0, run = 0; for (let i = 364; i >= 0; i--) { if (ok(addDays(t, -i))) { run++; best = Math.max(best, run); } else run = 0; }
  st.cur = cur; st.best = best; st.goalsDone = ((u && u.goals && u.goals.custom) || []).filter(c => c.done).length;
  st.lvl = levelOf(st.xp);
  st.badges = BADGES.map(b => ({ id: b[0], icon: b[1], name: b[2], desc: b[3], got: b[4](st) }));
  return st;
}
X.stats = stats;
function period(logs, G, from, to) {
  const r = { workouts: 0, minutes: 0, kcalN: 0, kcalS: 0, wN: 0, wS: 0, sN: 0, sS: 0, stN: 0, stS: 0, volume: 0, w0: null, w1: null, pts: 0 };
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const l = logs[d]; if (!l) continue; r.pts += dayPts(l, G);
    if (FP.didWorkout(l)) { r.workouts++; r.minutes += mins(l); l.workouts.forEach(w => r.volume += (w.sets || 0) * (w.reps || 0) * (w.weight || 0)); }
    if ((l.meals || []).length) { r.kcalN++; r.kcalS += kcalOf(l); }
    if (l.water) { r.wN++; r.wS += l.water; } if (l.sleep) { r.sN++; r.sS += l.sleep; } if (l.steps) { r.stN++; r.stS += l.steps; }
    if (l.weight) { if (r.w0 == null) r.w0 = l.weight; r.w1 = l.weight; }
  }
  r.kcal = r.kcalN ? r.kcalS / r.kcalN : 0; r.water = r.wN ? r.wS / r.wN : 0; r.sleep = r.sN ? r.sS / r.sN : 0; r.steps = r.stN ? r.stS / r.stN : 0;
  r.dw = r.w0 != null && r.w1 != null ? r.w1 - r.w0 : 0; return r;
}
const monday = d => { const dow = (parse(d).getDay() + 6) % 7; return addDays(d, -dow); };
const partnerU = () => S.partner ? { name: S.partner.name, goals: S.partner.goals, profile: S.partner.profile, created: S.partner.created } : null;

// ---------- today: wellness, challenge, plan ----------
const CHALLENGES = ['Do 30 bodyweight squats', 'Hold a plank for 60 seconds', 'Walk 10 minutes after your next meal', '20 push-ups, any style', 'Drink a glass of water before every meal', 'Stretch for 5 minutes tonight', 'Take the stairs all day', '15 lunges each leg', 'No sugary drinks today', '40 jumping jacks right now', 'Eat one extra serving of vegetables', 'Do a 2-minute wall sit', 'Go to bed 30 minutes earlier', '10 burpees (slow is fine)', '50 mountain climbers', 'Call or message a friend and plan a workout', 'Add protein to every meal today', 'Walk 8,000 steps', 'Do 3 sets of glute bridges', 'Meditate or breathe deeply for 3 minutes', '25 sit-ups or crunches', 'Cook a meal at home from scratch', '1 minute of high knees', 'Stand up and move every hour', '20 tricep dips on a chair', 'Try an exercise you have never done', 'Foam roll or stretch your sore spots', 'Superman hold: 3 × 20 seconds', 'Log every single meal today', 'Finish your workout, no excuses'];
const QUOTES = ['Small reps, big results.', 'You do not have to be extreme, just consistent.', 'The only bad workout is the one that did not happen.', 'Your future self is watching. Make them proud.', 'Discipline beats motivation on the days you do not feel like it.', 'Sweat now, shine later.', 'Progress, not perfection.', 'One more rep. You have got this.', 'Fuel the machine. Rest the machine. Repeat.'];
const doy = d => { const x = parse(d), s = new Date(x.getFullYear(), 0, 0); return Math.floor((x - s) / 864e5); };
const MOODS = ['😫', '😕', '😐', '🙂', '🤩'];
function planFor(date) { const g = S.user.goals, k = (parse(date).getDay() + 6) % 7; return (g.plan && g.plan[k]) || ''; }
function planList(group) { return FDx.plan(group, S.user.profile.exp || 'beginner', S.wk.equip || 'none', 5); }
X.todayCards = d => {
  const l = FP.getLog(d), G = gl(S.user), plan = planFor(d), rest = plan === 'Rest';
  const glasses = Array.from({ length: Math.max(G.water, l.water || 0) }, (_, i) => `<span class="glass ${i < (l.water || 0) ? 'on' : ''}"></span>`).join('');
  const chal = CHALLENGES[doy(d) % CHALLENGES.length];
  const lastY = FP.getLog(addDays(d, -1));
  const canCopy = !l.meals.length && S.logs[addDays(d, -1)] && S.logs[addDays(d, -1)].meals.length;
  return `<div class="card"><div class="row between"><h3 style="margin:0">Wellness</h3><span class="tag acc">+XP</span></div>
    <div class="wl"><div class="row between"><span class="sm"><b>💧 Water</b> <span class="muted">${l.water || 0} / ${G.water} glasses</span></span><span class="stepper"><button data-act="water" data-n="-1" aria-label="Less water">−</button><button data-act="water" data-n="1" aria-label="More water">+</button></span></div><div class="glasses">${glasses}</div></div>
    <div class="wl"><div class="row between"><span class="sm"><b>😴 Sleep</b> <span class="muted">${l.sleep || 0} h (goal ${G.sleep})</span></span><span class="stepper"><button data-act="sleep" data-n="-.5" aria-label="Less sleep">−</button><button data-act="sleep" data-n=".5" aria-label="More sleep">+</button></span></div><div class="bar" style="margin-top:6px"><i style="width:${Math.min(100, (l.sleep || 0) / G.sleep * 100)}%"></i></div></div>
    <div class="wl"><div class="sm" style="margin-bottom:6px"><b>How do you feel?</b></div><div class="moods">${MOODS.map((m, i) => `<button class="${l.mood === i + 1 ? 'on' : ''}" data-act="mood" data-v="${i + 1}" aria-label="Mood ${i + 1}">${m}</button>`).join('')}</div></div>
    <div class="wl row between"><label class="sm" for="steps"><b>👟 Steps</b> <span class="muted">goal ${G.steps.toLocaleString()}</span></label><input id="steps" type="number" min="0" inputmode="numeric" style="width:110px" value="${l.steps || ''}" placeholder="0" data-xb="steps"></div></div>
  <div class="card ${l.chal ? 'flat' : ''}"><div class="row between wrap"><div><span class="tag warn">🎯 Daily challenge</span><h3 style="margin:8px 0 0;text-transform:none;letter-spacing:0;font-size:15px">${esc(chal)}</h3></div><button class="btn sm ${l.chal ? '' : 'pri'}" data-act="chal">${l.chal ? '✓ Done (+5 XP)' : 'Mark done'}</button></div></div>
  ${plan ? `<div class="card"><span class="tag acc">📅 Planned for ${parse(d).toLocaleDateString(undefined, { weekday: 'long' })}</span><h3 style="margin:8px 0 8px;text-transform:none;letter-spacing:0;font-size:17px">${rest ? 'Rest day 🌿' : esc(plan) + ' session'}</h3>
    ${rest ? '<p class="muted sm">Your plan says recover today. Walk, stretch, sleep well.</p>' : `<div class="row wrap"><button class="btn pri sm" data-act="playplan" data-g="${esc(plan)}">▶ Start guided workout</button><button class="btn sm" data-act="addplanday" data-g="${esc(plan)}">+ Add to log</button></div>`}</div>` : ''}
  <div class="card flat"><div class="row" style="align-items:flex-start;gap:12px"><span class="dev-mini">${FA.devSVG(FP.facePhoto())}</span><div><b class="sm">Dev says</b><p class="sm" style="margin-top:2px">“${QUOTES[doy(d) % QUOTES.length]}”</p>${canCopy ? '<button class="btn sm" style="margin-top:8px" data-act="copyy">📋 Copy yesterday\'s meals</button>' : ''}</div></div></div>`;
};
const upd = fn => { fn(FP.getLog()); FP.queueSave(); FP.renderView(); };
Object.assign(X.acts, {
  water: (t, d) => upd(l => { l.water = Math.max(0, Math.min(30, (l.water || 0) + +d.n)); }),
  sleep: (t, d) => upd(l => { l.sleep = Math.max(0, Math.min(24, (l.sleep || 0) + +d.n)); }),
  mood: (t, d) => upd(l => { l.mood = l.mood === +d.v ? 0 : +d.v; }),
  chal: () => upd(l => { l.chal = !l.chal; if (l.chal) { toast('Challenge done! +5 XP 🎯'); const dv = FP.getDev(); if (dv) dv.flex(); } }),
  copyy: () => upd(l => { const y = S.logs[addDays(S.date, -1)]; (y.meals || []).forEach((m, i) => l.meals.push({ ...m, id: 'y' + Date.now() + i })); toast('Copied ✓'); }),
  playplan: (t, d) => play(planList(d.g), `${d.g} session`),
  addplanday: (t, d) => { planList(d.g).forEach(x => FP.addExercise(x.id, x)); toast('Plan added to today ✓'); FP.renderView(); },
  playlist: () => play(FP.curPlan ? FP.curPlan() : [], `${S.wk.group} session`)
});
X.goalCards = () => {
  const g = S.user.goals, G = gl(S.user), opts = ['', 'Rest', ...Object.keys(GROUPS)];
  const day = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return `<div class="card"><h3>Weekly plan</h3><p class="muted sm" style="margin-bottom:10px">Choose a focus for each day. It appears on your Today page with a guided workout.</p>
    <div class="plan7">${day.map((n, i) => `<div class="field"><label>${n}</label><select data-xb="plan" data-i="${i}">${opts.map(o => `<option value="${o}" ${((g.plan && g.plan[i]) || '') === o ? 'selected' : ''}>${o || '—'}</option>`).join('')}</select></div>`).join('')}</div></div>
  <div class="card"><h3>Daily habits</h3><div class="row wrap"><div class="field grow"><label>Water (glasses)</label><input type="number" min="1" data-bind="g" data-f="water" value="${G.water}"></div><div class="field grow"><label>Sleep (hours)</label><input type="number" min="1" step="0.5" data-bind="g" data-f="sleep" value="${G.sleep}"></div><div class="field grow"><label>Steps</label><input type="number" min="1000" step="500" data-bind="g" data-f="steps" value="${G.steps}"></div></div></div>`;
};
document.addEventListener('input', e => {
  const t = e.target, k = t.dataset.xb; if (!k) return;
  if (k === 'steps') { FP.getLog().steps = Math.round(+t.value || 0); FP.queueSave(); }
  else if (k === 'plan') { S.user.goals.plan = S.user.goals.plan || {}; S.user.goals.plan[+t.dataset.i] = t.value; FP.savePrefs(); }
  else if (k === 'pf') { S.user.profile[t.dataset.f] = t.value; FP.savePrefs(true); }
  else if (k === 'stake') { clearTimeout(X._st); X._st = setTimeout(() => saveExtra({ stake: t.value }), 600); }
});

// ---------- guided workout player ----------
let beepCtx;
function beep(f = 880, ms = 140) { try { beepCtx = beepCtx || new (window.AudioContext || window.webkitAudioContext)(); const o = beepCtx.createOscillator(), g = beepCtx.createGain(); o.frequency.value = f; g.gain.value = .08; o.connect(g); g.connect(beepCtx.destination); o.start(); o.stop(beepCtx.currentTime + ms / 1000); } catch { } }
function play(list, title) {
  list = (list || []).filter(x => FDx.byId[x.id]); if (!list.length) return toast('Nothing to play yet');
  const st = { i: 0, set: 1, rest: 0, done: [], t0: Date.now(), timer: null };
  const totalSets = list.reduce((a, x) => a + (+x.sets || 3), 0);
  const draw = m => {
    const x = list[st.i], e = x && FDx.byId[x.id], doneSets = st.done.reduce((a, d) => a + d, 0) + (st.set - 1);
    if (!x) {
      const secs = Math.round((Date.now() - st.t0) / 1000);
      m.innerHTML = `<div style="text-align:center;padding:20px 0"><div style="font-size:60px">🎉</div><h2>Workout complete!</h2><p class="muted sm" style="margin:8px 0 18px">${list.length} exercises · ${totalSets} sets · ${Math.max(1, Math.round(secs / 60))} min</p><div class="row" style="justify-content:center"><button class="btn pri" id="pl-log">Log it to today (+XP)</button><button class="btn" id="pl-x">Close</button></div></div>`;
      $('#pl-log', m).onclick = () => { list.forEach(y => FP.addExercise(y.id, y)); const l = FP.getLog(today()); l.workouts.forEach(w => { if (!w.minutes) w.minutes = Math.max(1, Math.round(secs / 60 / list.length)); }); FP.queueSave(); closeModal(); S.date = today(); FP.renderView(); toast('Logged! Great session 💪'); };
      $('#pl-x', m).onclick = closeModal; const dv = FP.getDev(); if (dv) dv.flex(); return;
    }
    const timed = /s$/.test(String(x.reps));
    m.innerHTML = `<div class="row between"><div><span class="tag acc">${esc(title || 'Workout')}</span><h2 style="margin-top:6px">${esc(e.name)}</h2></div><button class="btn sm ghost" data-act="close">✕</button></div>
      <div class="bar" style="margin:10px 0"><i style="width:${doneSets / totalSets * 100}%"></i></div>
      <canvas class="demo" id="pl-c"></canvas>
      <div class="row between wrap" style="margin-top:12px"><div><div class="kpi">Set ${st.set}<span class="muted sm" style="font-weight:500"> / ${x.sets || 3}</span></div><div class="muted sm">${esc(String(x.reps))}${timed ? '' : ' reps'} · exercise ${st.i + 1} of ${list.length}</div></div>
        <div class="row">${st.i ? '<button class="btn sm" id="pl-prev">‹ Back</button>' : ''}<button class="btn sm" id="pl-skip">Skip ›</button><button class="btn pri" id="pl-done">✓ Set done</button></div></div>
      <ol class="steps sm" style="margin-top:12px">${e.steps.slice(0, 3).map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      ${st.rest ? `<div class="rest-ov" id="pl-rest"><div class="muted sm">Rest</div><div class="kpi" id="pl-sec" style="font-size:76px">${st.rest}</div><div class="row" style="justify-content:center"><button class="btn sm" id="pl-add">+15 s</button><button class="btn pri sm" id="pl-sk">Skip rest</button></div></div>` : ''}`;
    FA.mount($('#pl-c', m), x.id);
    $('#pl-done', m).onclick = () => { if (st.set < (x.sets || 3)) { st.set++; st.rest = 45; } else { st.done.push(+x.sets || 3); st.i++; st.set = 1; st.rest = x ? 45 : 0; if (st.i >= list.length) st.rest = 0; } draw(m); tickRest(m); };
    $('#pl-skip', m).onclick = () => { st.done.push(0); st.i++; st.set = 1; st.rest = 0; draw(m); };
    const pv = $('#pl-prev', m); if (pv) pv.onclick = () => { st.i--; st.set = 1; st.rest = 0; draw(m); };
    if (st.rest) { $('#pl-add', m).onclick = () => { st.rest += 15; $('#pl-sec', m).textContent = st.rest; }; $('#pl-sk', m).onclick = () => { st.rest = 0; clearInterval(st.timer); draw(m); }; }
  };
  const tickRest = m => {
    clearInterval(st.timer); if (!st.rest) return;
    st.timer = setInterval(() => {
      const el = $('#pl-sec', m); if (!el || !document.body.contains(m)) { clearInterval(st.timer); return; }
      st.rest--; el.textContent = st.rest; if (st.rest <= 3 && st.rest > 0) beep(660, 90);
      if (st.rest <= 0) { clearInterval(st.timer); beep(988, 260); draw(m); }
    }, 1000);
  };
  openModal('', { wide: true, onOpen: m => { m.id = 'player'; draw(m); } });
}
X.play = play;

// ---------- badges & profile ----------
const badgeHTML = b => `<div class="bdg ${b.got ? 'got' : ''}" title="${esc(b.desc)}"><span class="bi">${b.icon}</span><b>${esc(b.name)}</b><small>${esc(b.desc)}</small></div>`;
const statBox = (v, l) => `<div class="card flat" style="padding:14px"><div class="kpi" style="font-size:30px">${v}</div><div class="muted xs">${l}</div></div>`;
function profileBody(u, logs, mine) {
  const s = stats(logs, u), p = u.profile || {}, prs = Object.entries(s.pr).sort((a, b) => b[1].w - a[1].w).slice(0, 6), since = u.created ? new Date(u.created).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : '';
  return `<div class="card pro-hero"><div class="row" style="gap:18px;align-items:center;flex-wrap:wrap">${X.avatar(u, 92)}<div class="grow" style="min-width:200px"><h2 style="margin:0">${esc(u.name)}</h2>${p.motto ? `<div class="sm" style="font-style:italic;margin-top:2px">“${esc(p.motto)}”</div>` : ''}
      <div class="chips" style="margin:8px 0"><span class="tag acc">Level ${s.lvl.n} · ${s.lvl.title}</span>${p.exp ? `<span class="tag">${esc(p.exp)}</span>` : ''}${p.fav ? `<span class="tag">♥ ${esc(p.fav)}</span>` : ''}${p.city ? `<span class="tag">📍 ${esc(p.city)}</span>` : ''}${since ? `<span class="tag">since ${since}</span>` : ''}</div>
      ${p.bio ? `<p class="sm">${esc(p.bio)}</p>` : ''}</div></div>
    <div style="margin-top:14px"><div class="row between xs muted"><span>${s.lvl.xp} XP</span><span>${s.lvl.next - s.lvl.xp} XP to level ${s.lvl.n + 1}</span></div><div class="bar" style="margin-top:4px"><i style="width:${s.lvl.pct}%"></i></div></div></div>
  <div class="kpis">${statBox(s.workouts, 'workouts logged')}${statBox(s.cur + ' 🔥', 'current streak')}${statBox(s.best, 'best streak')}${statBox(Math.round(s.minutes / 60 * 10) / 10 + ' h', 'active time')}${statBox(Math.round(s.volume / 1000 * 10) / 10 + ' t', 'volume lifted')}</div>
  <div class="card"><div class="row between"><h2 style="margin:0">Badges</h2><span class="muted sm">${s.badges.filter(b => b.got).length} / ${s.badges.length}</span></div><div class="bdgs" style="margin-top:14px">${s.badges.map(badgeHTML).join('')}</div></div>
  <div class="card"><h3>Personal records</h3>${prs.length ? `<div class="col" style="gap:6px">${prs.map(([n, r]) => `<div class="row between sm meal" style="padding:8px 12px"><b>${esc(n)}</b><span><b>${r.w} kg</b> <span class="muted">× ${r.reps || '–'} · ${fmtDate(r.d)}</span></span></div>`).join('')}</div>` : '<p class="muted sm">No weighted lifts logged yet. Add kg to your sets on the Today page.</p>'}</div>`;
}
X.views.profile = () => {
  const u = S.user, p = u.profile;
  return `<div class="grid2"><div class="stack">${profileBody(u, S.logs, true)}</div><div class="stack">
    <div class="card"><h3>Edit profile</h3>
      <div class="field"><label>Avatar</label><div class="avgrid">${AV.map(a => `<button class="${p.avatar === a ? 'on' : ''}" data-act="setav" data-a="${a}" aria-label="Avatar ${a}">${a}</button>`).join('')}<button class="${!p.avatar ? 'on' : ''}" data-act="setav" data-a="" aria-label="Use initial">${esc(u.name[0].toUpperCase())}</button></div></div>
      <div class="field" style="margin-top:12px"><label>Colour</label><div class="colors">${COLORS.map(c => `<button style="background:${c}" class="${p.color === c ? 'on' : ''}" data-act="setcol" data-c="${c}" aria-label="Colour ${c}"></button>`).join('')}</div></div>
      <div class="field" style="margin-top:12px"><label for="pf-name">Name</label><input id="pf-name" data-bind="name" value="${esc(u.name)}" maxlength="40"></div>
      <div class="field" style="margin-top:12px"><label for="pf-bio">Bio</label><textarea id="pf-bio" rows="2" data-xb="pf" data-f="bio" maxlength="140" placeholder="Tell your partner (and Dev) about you">${esc(p.bio || '')}</textarea></div>
      <div class="row wrap" style="margin-top:12px"><div class="field grow"><label>Motto</label><input data-xb="pf" data-f="motto" maxlength="60" value="${esc(p.motto || '')}" placeholder="Never skip leg day"></div><div class="field grow"><label>Favourite workout</label><input data-xb="pf" data-f="fav" maxlength="40" value="${esc(p.fav || '')}" placeholder="Deadlifts"></div></div>
      <div class="row wrap" style="margin-top:12px"><div class="field grow"><label>City</label><input data-xb="pf" data-f="city" maxlength="40" value="${esc(p.city || '')}"></div><div class="field grow"><label>Experience</label><select data-xb="pf" data-f="exp">${['beginner', 'intermediate', 'advanced'].map(x => `<option ${p.exp === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
      ${u.mode === 'couple' && S.couple && S.couple.partner ? `<p class="muted xs" style="margin-top:12px">💕 ${esc(S.couple.partner.name)} can see your avatar, bio, level, badges and records.</p>` : ''}</div>
    <div class="card"><h3>Your data</h3><div class="row wrap"><button class="btn sm" data-act="exportjson">⬇ Export JSON</button><button class="btn sm" data-act="exportcsv">⬇ Export CSV</button></div><p class="muted xs" style="margin-top:8px">${esc(u.email)}</p></div>
    <div class="card"><h3>Appearance &amp; account</h3><div class="row wrap"><button class="btn sm" data-act="theme">◐ Toggle dark mode</button><button class="btn sm danger" data-act="logout">Log out</button></div></div></div></div>`;
};
Object.assign(X.acts, {
  setav: (t, d) => { S.user.profile.avatar = d.a; FP.savePrefs(true); FP.renderApp(); },
  setcol: (t, d) => { S.user.profile.color = d.c; FP.savePrefs(true); FP.renderApp(); },
  viewpartner: () => { const P = partnerU(); if (!P) return; openModal(`<div class="row between"><h2>${esc(P.name)}</h2><button class="btn sm ghost" data-act="close">✕</button></div><div class="stack" style="margin-top:14px">${profileBody(P, S.partner.logs, false)}</div>`, { wide: true }); },
  exportjson: () => dl('fitpulse-data.json', JSON.stringify({ user: { name: S.user.name, profile: S.user.profile, goals: S.user.goals }, logs: S.logs }, null, 1), 'application/json'),
  exportcsv: () => { const rows = [['date', 'exercise', 'workouts', 'minutes', 'calories', 'protein_g', 'water', 'sleep_h', 'steps', 'weight_kg', 'mood']]; Object.keys(S.logs).sort().forEach(d => { const l = S.logs[d]; rows.push([d, l.exercise || '', (l.workouts || []).map(w => w.name).join('; '), mins(l), Math.round(kcalOf(l)), Math.round(protOf(l)), l.water || 0, l.sleep || 0, l.steps || 0, l.weight || '', l.mood || '']); }); dl('fitpulse-data.csv', rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv'); }
});
function dl(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }

// ---------- progress ----------
function bars(vals, labels, { goal, fmt = v => v, h = 110 } = {}) {
  const W = 320, mx = Math.max(1, goal || 0, ...vals), bw = W / vals.length;
  return `<svg class="chart" viewBox="0 0 ${W} ${h + 18}" role="img">${vals.map((v, i) => `<rect x="${i * bw + 3}" y="${h - v / mx * h}" width="${bw - 6}" height="${Math.max(1, v / mx * h)}" rx="3" fill="var(--accent)" stroke="var(--line)" stroke-width="1.5"><title>${labels[i]}: ${fmt(v)}</title></rect>`).join('')}
    ${goal ? `<line x1="0" x2="${W}" y1="${h - goal / mx * h}" y2="${h - goal / mx * h}" stroke="var(--fg)" stroke-dasharray="4 4" opacity=".6"/>` : ''}${labels.map((l, i) => (vals.length <= 8 || i % 2 === 0) ? `<text x="${i * bw + bw / 2}" y="${h + 13}" text-anchor="middle" font-size="9" fill="var(--muted)">${l}</text>` : '').join('')}</svg>`;
}
X.views.progress = () => {
  const G = gl(S.user), t = today(), s = stats(S.logs, S.user), p30 = period(S.logs, G, addDays(t, -29), t), p7 = period(S.logs, G, addDays(t, -6), t);
  const wl = Object.keys(S.logs).filter(d => S.logs[d].weight).sort().slice(-60).map(d => S.logs[d].weight);
  const weeks = Array.from({ length: 8 }, (_, i) => { const m = addDays(monday(t), (i - 7) * 7); return { m, p: period(S.logs, G, m, addDays(m, 6)) }; });
  const m0 = addDays(monday(t), -16 * 7), cells = [];
  for (let w = 0; w < 17; w++) for (let dI = 0; dI < 7; dI++) { const d = addDays(m0, w * 7 + dI), pts = d > t ? -1 : dayPts(S.logs[d], G); cells.push(`<i class="h${pts < 0 ? 'x' : pts === 0 ? 0 : pts < 12 ? 1 : pts < 25 ? 2 : pts < 35 ? 3 : 4}" title="${fmtDate(d)} · ${Math.max(0, pts)} pts"></i>`); }
  const gc = {}; Object.keys(GROUPS).filter(g => g !== 'Full body').forEach(g => gc[g] = 0);
  for (let i = 0; i < 30; i++) { const l = S.logs[addDays(t, -i)]; if (l && FP.didWorkout(l)) { const seen = new Set(); l.workouts.forEach(w => (w.targets || []).forEach(tg => { const g = Object.keys(gc).find(k => GROUPS[k].includes(tg)); if (g) seen.add(g); })); seen.forEach(g => gc[g]++); } }
  const gmax = Math.max(1, ...Object.values(gc)), prs = Object.entries(s.pr).sort((a, b) => b[1].w - a[1].w).slice(0, 8);
  const last14 = Array.from({ length: 14 }, (_, i) => addDays(t, i - 13)), tgc = FP.targets().cal;
  return `<div class="stack"><div class="kpis">${statBox(p7.workouts + ' / 7', 'workouts this week')}${statBox(p30.workouts, 'workouts, 30 days')}${statBox(s.cur + ' 🔥', 'day streak')}${statBox(Math.round(p30.minutes / 60 * 10) / 10 + ' h', 'active, 30 days')}${statBox('Lv ' + s.lvl.n, s.lvl.xp + ' XP')}</div>
    <div class="grid2" style="grid-template-columns:1fr 1fr"><div class="stack">
      <div class="card"><h3>Consistency · last 17 weeks</h3><div class="heat">${cells.join('')}</div><div class="legend" style="margin-top:8px"><span><i style="background:var(--panel2)"></i>none</span><span><i style="background:color-mix(in srgb,var(--accent) 30%,var(--panel2))"></i>light</span><span><i style="background:var(--accent)"></i>strong</span></div></div>
      <div class="card"><h3>Workouts per week</h3>${bars(weeks.map(w => w.p.workouts), weeks.map(w => parse(w.m).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })), { goal: S.user.goals.workoutsPerWeek || 0 })}</div>
      <div class="card"><h3>Calories · 14 days</h3>${bars(last14.map(d => Math.round(kcalOf(S.logs[d] || { meals: [] }))), last14.map(d => +d.slice(8)), { goal: tgc })}<p class="muted xs">Dashed line is your daily target (${tgc} kcal).</p></div></div>
    <div class="stack">
      <div class="card"><h3>Weight trend</h3>${wl.length > 1 ? FP.lineChart(wl, S.user.goals.targetWeight) : '<p class="muted sm">Log your weight on the Today page to see the trend.</p>'}${p30.dw ? `<p class="sm" style="margin-top:6px">${p30.dw > 0 ? '+' : ''}${round(p30.dw, 1)} kg in the last 30 days</p>` : ''}</div>
      <div class="card"><h3>Muscle balance · 30 days</h3><div class="col" style="gap:8px">${Object.entries(gc).map(([g, n]) => `<div class="rbar"><span>${g}</span><div class="bar"><i style="width:${n / gmax * 100}%"></i></div><b>${n}</b></div>`).join('')}</div>${Object.entries(gc).filter(([g, n]) => n === 0 && !['Cardio'].includes(g)).length ? `<p class="sm" style="margin-top:10px">⚠️ Neglected: <b>${Object.entries(gc).filter(([g, n]) => n === 0).map(x => x[0]).join(', ')}</b>. Ask Dev for a session.</p>` : '<p class="sm" style="margin-top:10px">🎉 Every muscle group got some love.</p>'}</div>
      <div class="card"><h3>Habits · last 14 days</h3><div class="muted xs" style="margin-bottom:4px">Sleep (h)</div>${bars(last14.map(d => (S.logs[d] || {}).sleep || 0), last14.map(d => +d.slice(8)), { goal: G.sleep, h: 60 })}<div class="muted xs" style="margin:8px 0 4px">Water (glasses)</div>${bars(last14.map(d => (S.logs[d] || {}).water || 0), last14.map(d => +d.slice(8)), { goal: G.water, h: 60 })}<p class="muted xs" style="margin-top:8px">Averages: ${p30.sleep ? round(p30.sleep, 1) + ' h sleep' : 'no sleep logged'} · ${p30.water ? round(p30.water, 1) + ' glasses' : 'no water logged'} · ${p30.steps ? Math.round(p30.steps).toLocaleString() + ' steps' : 'no steps'}</p></div>
      <div class="card"><h3>Personal records</h3>${prs.length ? prs.map(([n, r]) => `<div class="row between sm" style="padding:6px 0;border-top:2px dashed rgba(127,127,127,.3)"><b>${esc(n)}</b><span><b>${r.w} kg</b> <span class="muted">× ${r.reps || '–'}</span></span></div>`).join('') : '<p class="muted sm">Add kg to your sets to start tracking PRs.</p>'}</div></div></div></div>`;
};

// ---------- toolkit ----------
X.views.tools = () => `<div class="grid2" style="grid-template-columns:1fr 1fr"><div class="stack">
  <div class="card"><h3>1-rep max calculator</h3><div class="row wrap"><div class="field grow"><label>Weight lifted (kg)</label><input id="rm-w" type="number" min="0" data-xb="rm" value="60"></div><div class="field grow"><label>Reps</label><input id="rm-r" type="number" min="1" max="30" data-xb="rm" value="8"></div></div><div id="rm-out" style="margin-top:12px"></div></div>
  <div class="card"><h3>Plate calculator</h3><div class="row wrap"><div class="field grow"><label>Target weight (kg)</label><input id="pl-t" type="number" min="0" data-xb="plate" value="100"></div><div class="field grow"><label>Bar (kg)</label><select id="pl-b" data-xb="plate"><option>20</option><option>15</option><option>10</option></select></div></div><div id="pl-out" style="margin-top:12px"></div></div>
  <div class="card"><h3>Pace calculator</h3><div class="row wrap"><div class="field grow"><label>Distance (km)</label><input id="pc-d" type="number" min="0" step="0.1" data-xb="pace" value="5"></div><div class="field grow"><label>Time (min)</label><input id="pc-t" type="number" min="0" step="0.5" data-xb="pace" value="30"></div></div><div id="pc-out" style="margin-top:12px"></div></div></div>
  <div class="stack"><div class="card"><h3>Interval timer</h3><div class="row wrap"><div class="field grow"><label>Work (s)</label><input id="it-w" type="number" min="5" value="30"></div><div class="field grow"><label>Rest (s)</label><input id="it-r" type="number" min="0" value="15"></div><div class="field grow"><label>Rounds</label><input id="it-n" type="number" min="1" value="8"></div></div>
    <div class="timer" id="it-view"><div class="muted sm" id="it-phase">Ready</div><div class="kpi" id="it-sec" style="font-size:86px">--</div><div class="muted sm" id="it-round"></div></div><div class="row" style="justify-content:center"><button class="btn pri" data-act="itstart">▶ Start</button><button class="btn" data-act="itstop">■ Stop</button></div></div>
  <div class="card"><h3>Quick reference</h3><ul class="steps sm" style="list-style:none;padding:0"><li>🍗 Protein: 1.6–2.2 g per kg bodyweight</li><li>💧 Water: about 35 ml per kg per day</li><li>😴 Sleep: 7–9 hours for recovery</li><li>⏱ Rest: 60–90 s for hypertrophy, 2–3 min for heavy lifts</li><li>📈 Progress: add reps first, then weight</li></ul></div></div></div>`;
const toolCalc = () => {
  const w = +($('#rm-w') || {}).value, r = +($('#rm-r') || {}).value;
  if ($('#rm-out')) { const e1 = r <= 1 ? w : w * (1 + r / 30); $('#rm-out').innerHTML = w && r ? `<div class="kpi">${round(e1, 1)} kg <span class="muted sm" style="font-weight:500">estimated 1RM</span></div><div class="chips" style="margin-top:8px">${[95, 90, 85, 80, 75, 70, 60].map(p => `<span class="tag">${p}% · ${round(e1 * p / 100, 1)} kg</span>`).join('')}</div>` : '<span class="muted sm">Enter a weight and reps.</span>'; }
  if ($('#pl-out')) {
    const bar = +$('#pl-b').value, side = (+$('#pl-t').value - bar) / 2; let rem = side; const out = [];
    if (side > 0) { for (const p of [25, 20, 15, 10, 5, 2.5, 1.25]) { const n = Math.floor(rem / p + 1e-9); if (n) { out.push([p, n]); rem -= n * p; } } }
    $('#pl-out').innerHTML = side > 0 ? `<div class="chips">${out.map(([p, n]) => `<span class="tag acc">${n} × ${p} kg</span>`).join('')}</div><p class="muted xs" style="margin-top:6px">Per side, on a ${bar} kg bar${rem > 0.01 ? ` · ${round(rem * 2, 2)} kg left over` : ''}</p>` : '<span class="muted sm">Target must be above the bar weight.</span>';
  }
  if ($('#pc-out')) { const d = +$('#pc-d').value, t = +$('#pc-t').value; if (d && t) { const pace = t / d, mm = Math.floor(pace), ss = Math.round((pace - mm) * 60); $('#pc-out').innerHTML = `<div class="kpi">${mm}:${String(ss).padStart(2, '0')} <span class="muted sm" style="font-weight:500">min / km</span></div><p class="muted xs">${round(d / (t / 60), 1)} km/h</p>`; } else $('#pc-out').innerHTML = ''; }
};
document.addEventListener('input', e => { if (['rm', 'plate', 'pace'].includes(e.target.dataset.xb)) toolCalc(); });
let it = null;
Object.assign(X.acts, {
  itstart: () => {
    X.acts.itstop(); const W = +$('#it-w').value || 30, R = +$('#it-r').value || 0, N = +$('#it-n').value || 1; it = { ph: 'Work', left: W, rd: 1 };
    const render = () => { const ph = $('#it-phase'); if (!ph) { clearInterval(it && it.t); return; } ph.textContent = it.ph === 'Work' ? '🔥 WORK' : '😮‍💨 REST'; $('#it-sec').textContent = it.left; $('#it-round').textContent = `Round ${it.rd} of ${N}`; $('#it-view').classList.toggle('rest', it.ph !== 'Work'); };
    render(); beep(988, 200);
    it.t = setInterval(() => {
      if (!$('#it-sec')) { clearInterval(it.t); return; }
      it.left--; if (it.left <= 3 && it.left > 0) beep(660, 80);
      if (it.left <= 0) {
        if (it.ph === 'Work') { if (it.rd >= N) { clearInterval(it.t); $('#it-phase').textContent = '🎉 Done!'; $('#it-sec').textContent = '✓'; beep(1200, 400); return; } if (R) { it.ph = 'Rest'; it.left = R; } else { it.rd++; it.left = W; } }
        else { it.ph = 'Work'; it.rd++; it.left = W; } beep(988, 200);
      } render();
    }, 1000);
  },
  itstop: () => { if (it) { clearInterval(it.t); it = null; } const p = $('#it-phase'); if (p) { p.textContent = 'Ready'; $('#it-sec').textContent = '--'; $('#it-round').textContent = ''; $('#it-view').classList.remove('rest'); } }
});
X.afterRender = v => { if (v === 'tools') toolCalc(); };

// ---------- more sheet (mobile) ----------
X.more = () => {
  const couple = S.user.mode === 'couple';
  const item = (v, n) => `<button class="more-i" data-act="nav" data-v="${v}">${IC[v]}<span>${n}</span></button>`;
  openModal(`<div class="row between"><h2>Menu</h2><button class="btn sm ghost" data-act="close">✕</button></div>
    <div class="more-grid" style="margin:14px 0">${[['today', 'Today'], ['workouts', 'Workouts'], ['progress', 'Progress'], ['dev', 'Ask Dev'], ...(couple ? [['together', 'Together']] : []), ['goals', 'Goals'], ['report', 'Report'], ['tools', 'Toolkit'], ['profile', 'Profile']].map(x => item(...x)).join('')}</div>
    <div class="hr"></div><div class="row wrap"><div class="seg"><button data-act="mode" data-m="solo" class="${couple ? '' : 'on'}">Solo</button><button data-act="mode" data-m="couple" class="${couple ? 'on' : ''}">Couple 💕</button></div><button class="btn sm" data-act="theme">◐ Theme</button><button class="btn sm danger" data-act="logout">Log out</button></div>`,
  { onOpen: m => m.addEventListener('click', e => { if (e.target.closest('[data-act]') && !e.target.closest('[data-act=theme]')) setTimeout(closeModal, 0); }) });
};

// ---------- couple: partner wellness, head-to-head, us ----------
X.partnerWellness = P => {
  const l = P.logs[today()], G = gl(partnerU()); if (!l) return '';
  const bits = [l.water ? `💧 ${l.water}/${G.water}` : '', l.sleep ? `😴 ${l.sleep} h` : '', l.mood ? MOODS[l.mood - 1] : '', l.steps ? `👟 ${l.steps.toLocaleString()}` : '', l.chal ? '🎯 challenge' : ''].filter(Boolean);
  return bits.length ? `<div class="chips" style="margin-bottom:12px">${bits.map(b => `<span class="tag">${b}</span>`).join('')}</div>` : '';
};
function saveExtra(patch) {
  const c = S.couple; c.extra = { anniv: '', stake: '', bucket: [], ...(c.extra || {}), ...patch };
  return api('/couple/extra', 'PUT', c.extra).then(j => { S.couple.extra = j.couple.extra; }).catch(e => toast(e.message));
}
const weekDays = m => Array.from({ length: 7 }, (_, i) => addDays(m, i));
X.h2h = () => {
  const P = S.partner, c = S.couple; if (!P) return '<div class="card"><p class="muted sm">Loading…</p></div>';
  const t = today(), me = S.user, pu = partnerU(), Gm = gl(me), Gp = gl(pu), mon = monday(t), name = esc(P.name);
  const sc = (logs, G, m) => weekDays(m).reduce((a, d) => a + (d <= t ? dayPts(logs[d], G) : 0), 0);
  const a = sc(S.logs, Gm, mon), b = sc(P.logs, Gp, mon), tot = Math.max(1, a + b), left = 7 - ((parse(t).getDay() + 6) % 7) - 1;
  let wins = 0, losses = 0; const hist = [];
  for (let i = 1; i <= 8; i++) { const m = addDays(mon, -7 * i), x = sc(S.logs, Gm, m), y = sc(P.logs, Gp, m); if (x + y === 0) continue; hist.push({ m, x, y }); if (x > y) wins++; else if (y > x) losses++; }
  const lead = a === b ? 'Dead heat! 🤝' : a > b ? `You lead by ${a - b} pts 🏆` : `${name} leads by ${b - a} pts`;
  const p1 = period(S.logs, Gm, addDays(t, -29), t), p2 = period(P.logs, Gp, addDays(t, -29), t), s1 = stats(S.logs, me), s2 = stats(P.logs, pu);
  const row = (label, x, y, fmt = v => Math.round(v), win = true) => { const mx = Math.max(x, y, 1e-9); return `<div class="cmp"><span class="v ${win && x > y ? 'w' : ''}">${fmt(x)}</span><div class="cb l"><i style="width:${x / mx * 100}%"></i></div><b>${label}</b><div class="cb"><i style="width:${y / mx * 100}%"></i></div><span class="v ${win && y > x ? 'w' : ''}">${fmt(y)}</span></div>`; };
  const stake = (c.extra && c.extra.stake) || '';
  return `<div class="grid2" style="grid-template-columns:1fr 1fr"><div class="stack">
    <div class="card duel"><span class="tag warn">⚔️ Weekly duel</span><div class="row between" style="margin:12px 0"><div style="text-align:center">${X.avatar(me, 54)}<div class="sm"><b>You</b></div><div class="kpi">${a}</div></div><div class="muted" style="font-family:var(--display);font-size:28px">VS</div><div style="text-align:center">${X.avatar(pu, 54)}<div class="sm"><b>${name}</b></div><div class="kpi">${b}</div></div></div>
      <div class="duelbar"><i style="width:${a / tot * 100}%"></i></div><p class="sm" style="text-align:center;margin:10px 0 2px"><b>${lead}</b></p><p class="muted xs" style="text-align:center">${left > 0 ? `${left} day${left > 1 ? 's' : ''} left this week` : 'Last day of the week!'} · points come from workouts, meals, water, sleep, mood &amp; challenges</p>
      <div class="hr"></div><div class="field"><label for="stake">The stakes (loser pays…)</label><input id="stake" data-xb="stake" maxlength="80" value="${esc(stake)}" placeholder="Loser makes dinner 🍝"></div>
      <p class="muted xs" style="margin-top:8px">Past weeks: you <b>${wins}</b> – <b>${losses}</b> ${name}</p>
      ${hist.length ? `<div class="chips" style="margin-top:8px">${hist.slice(0, 6).map(h => `<span class="tag ${h.x > h.y ? 'ok' : h.y > h.x ? 'bad' : ''}" title="${h.x} vs ${h.y}">${parse(h.m).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}: ${h.x > h.y ? 'Win' : h.y > h.x ? 'Loss' : 'Tie'}</span>`).join('')}</div>` : ''}</div></div>
    <div class="card"><div class="row between"><h3 style="margin:0">Last 30 days</h3><span class="legend"><span><i style="background:var(--accent)"></i>You</span><span><i style="background:var(--fg)"></i>${name}</span></span></div><div style="margin-top:12px" class="col">
      ${row('Workouts', p1.workouts, p2.workouts)}${row('Active min', p1.minutes, p2.minutes)}${row('Volume kg', p1.volume, p2.volume)}${row('Best streak', s1.best, s2.best)}${row('XP', s1.xp, s2.xp)}${row('Water avg', p1.water, p2.water, v => round(v, 1))}${row('Sleep avg h', p1.sleep, p2.sleep, v => round(v, 1))}${row('Steps avg', p1.steps, p2.steps, v => Math.round(v / 100) / 10 + 'k')}${row('Avg kcal', p1.kcal, p2.kcal, v => Math.round(v), false)}</div></div></div></div>`;
};
X.us = () => {
  const c = S.couple, P = S.partner, ex = c.extra || { anniv: '', bucket: [] }, name = esc(c.partner.name), t = today();
  const since = ex.anniv || (c.created ? ymd(new Date(c.created)) : t), days = Math.max(0, Math.round((parse(t) - parse(since)) / 864e5)), nextM = [100, 200, 365, 500, 730, 1000].find(x => x > days);
  const both = P ? Array.from({ length: 365 }, (_, i) => addDays(t, -i)).filter(d => FP.didWorkout(S.logs[d]) && FP.didWorkout(P.logs[d])).length : 0;
  const s1 = stats(S.logs, S.user), s2 = P ? stats(P.logs, partnerU()) : null, done = S.assigns.filter(a => a.done).length;
  const cb = [['🌱', 'First Date Workout', 'Complete a workout assigned by your partner', done >= 1], ['👯', 'Gym Buddies', '5 days you both trained', both >= 5], ['💞', 'Power Couple', '25 days you both trained', both >= 25], ['💍', 'Iron Pair', '50 days you both trained', both >= 50], ['🔥', 'Fire Duo', '7-day couple streak', (c.celebrated || 0) >= 7], ['☄️', 'Unbreakable', '30-day couple streak', (c.celebrated || 0) >= 30], ['🏆', 'Hall of Fame', '100-day couple streak', (c.celebrated || 0) >= 100]];
  const card = (u, s, mine) => `<div class="card pro-mini"><div class="row" style="gap:14px">${X.avatar(u, 64)}<div class="grow"><h3 style="margin:0;font-size:18px;text-transform:none;letter-spacing:0">${esc(u.name)}${mine ? ' (you)' : ''}</h3><div class="chips" style="margin:6px 0"><span class="tag acc">Lv ${s.lvl.n} · ${s.lvl.title}</span><span class="tag">🔥 ${s.cur}</span><span class="tag">${s.badges.filter(b => b.got).length} badges</span></div>${(u.profile && u.profile.motto) ? `<div class="sm" style="font-style:italic">“${esc(u.profile.motto)}”</div>` : ''}</div></div>${mine ? '<button class="btn sm" style="margin-top:12px" data-act="nav" data-v="profile">Edit my profile</button>' : '<button class="btn sm" style="margin-top:12px" data-act="viewpartner">See full profile</button>'}</div>`;
  return `<div class="grid2" style="grid-template-columns:1fr 1fr"><div class="stack">
    <div class="card together-hero"><div class="row" style="justify-content:center">${X.avatar(S.user, 64)}<span style="font-size:30px">💕</span>${X.avatar({ name: c.partner.name, profile: P && P.profile }, 64)}</div><div class="kpi" style="text-align:center;margin-top:10px;font-size:52px">${days}</div><div class="sm" style="text-align:center">days together${ex.anniv ? '' : ' on FitPulse'}</div>${nextM ? `<p class="muted xs" style="text-align:center">${nextM - days} days to ${nextM}!</p>` : ''}
      <div class="field" style="margin-top:12px"><label for="anniv">Our anniversary / start date</label><input id="anniv" type="date" max="${t}" value="${ex.anniv || ''}" data-xb="anniv"></div></div>
    ${card(S.user, s1, true)}${s2 ? card({ name: c.partner.name, profile: P.profile }, s2, false) : ''}
    <div class="card"><h3>Date workouts</h3><p class="muted sm" style="margin-bottom:10px">Plan something to do together. It lands on ${name}'s Today page.</p><div class="row wrap"><button class="btn sm pri" data-act="datewo">💞 Plan a date workout</button><button class="btn sm" data-act="playtogether">▶ Start one now</button></div></div></div>
  <div class="stack"><div class="card"><div class="row between"><h3 style="margin:0">Our bucket list</h3><span class="muted sm">${(ex.bucket || []).filter(b => b.done).length} / ${(ex.bucket || []).length}</span></div>
      <form class="row" id="bucket-form" style="margin:12px 0"><input name="t" class="grow" maxlength="100" placeholder="e.g. Run a 10K together"><button class="btn pri">Add</button></form>
      <div class="col" style="gap:6px">${(ex.bucket || []).map(b => `<label class="row meal" style="padding:10px 12px;cursor:pointer"><input type="checkbox" data-act="bucketdone" data-id="${b.id}" ${b.done ? 'checked' : ''}><span class="grow ${b.done ? 'muted' : ''}" style="${b.done ? 'text-decoration:line-through' : ''}">${esc(b.text)}</span><button class="muted" data-act="bucketrm" data-id="${b.id}" aria-label="Remove">✕</button></label>`).join('') || '<p class="muted sm">Dream big together: races, trips, a first pull-up, a weekly hike…</p>'}</div></div>
    <div class="card"><div class="row between"><h3 style="margin:0">Couple badges</h3><span class="muted sm">${cb.filter(x => x[3]).length} / ${cb.length}</span></div><p class="muted xs" style="margin:6px 0 12px">${both} days you both trained</p><div class="bdgs">${cb.map(([i, n, d, g]) => badgeHTML({ icon: i, name: n, desc: d, got: g })).join('')}</div></div></div></div>`;
};
Object.assign(X.acts, {
  annivset: t => { if (t.value) saveExtra({ anniv: t.value }).then(() => FP.renderView()); },
  datewo: () => FP.openAssign(FDx.plan('Full body', 'beginner', 'none', 5), 'Date workout 💞'),
  playtogether: () => play(FDx.plan('Full body', 'beginner', 'none', 5), 'Date workout'),
  bucketdone: (t, d) => { const b = (S.couple.extra.bucket || []).find(x => x.id === d.id); if (b) { b.done = t.checked; saveExtra({ bucket: S.couple.extra.bucket }).then(() => FP.renderView()); if (b.done) { toast('Ticked off! 🎉'); FP.sendMsg(`✅ We did it: ${b.text}`); } } },
  bucketrm: (t, d) => { saveExtra({ bucket: (S.couple.extra.bucket || []).filter(x => x.id !== d.id) }).then(() => FP.renderView()); }
});
document.addEventListener('change', e => { if (e.target.dataset.xb === 'anniv') X.acts.annivset(e.target); });
document.addEventListener('submit', e => {
  if (e.target.id === 'bucket-form') { e.preventDefault(); const v = e.target.t.value.trim(); if (!v) return; const ex = S.couple.extra || { bucket: [] }; saveExtra({ bucket: [...(ex.bucket || []), { id: 'b' + Date.now(), text: v, done: false }] }).then(() => FP.renderView()); }
});
})();
