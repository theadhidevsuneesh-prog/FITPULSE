(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [a, b, c] = s.split('-').map(Number); return new Date(a, b - 1, c); };
const today = () => ymd(new Date());
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
const fmtDate = s => parse(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const monthName = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }); };
const addMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const round = (n, d = 0) => { const k = 10 ** d; return Math.round(n * k) / k; };
const FDx = window.FD, GROUPS = FDx.GROUPS;
const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];
const MEAL_ICON = { breakfast: '🍳', lunch: '🍱', dinner: '🍽️', snack: '🍎' };

const S = {
  token: localStorage.getItem('fp_token'), user: null, couple: null, date: today(), logs: {}, loadedFrom: null,
  view: 'today', exGroup: 'All', libGroup: 'All', foodQ: '', rm: null,
  wk: { group: null, level: 'beginner', equip: 'none' },
  tt: 'over', partner: null, msgs: [], lastMsg: 0, readMsg: 0, assigns: [], emoji: false, devMsgs: [], devOpen: false, tick: 0, authMode: 'login'
};
let dev = null;

// ---------- infra ----------
async function api(path, method = 'GET', body) {
  const r = await fetch('/api' + path, { method, headers: { 'Content-Type': 'application/json', ...(S.token ? { Authorization: 'Bearer ' + S.token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && S.token && !path.startsWith('/auth')) { logout(true); throw new Error('Session expired'); }
  if (!r.ok) throw new Error(j.error || 'Something went wrong');
  return j;
}
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2400); }
function openModal(html, { wide, onOpen } = {}) {
  closeModal();
  const root = $('#modal-root');
  root.innerHTML = `<div class="overlay"><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div></div>`;
  $('.overlay', root).addEventListener('mousedown', e => { if (e.target.classList.contains('overlay')) closeModal(); });
  if (onOpen) onOpen($('.modal', root));
}
function closeModal() { $('#modal-root').innerHTML = ''; }
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeModal(); closeDev(); } });

// ---------- data helpers ----------
const emptyLog = () => ({ exercise: null, workouts: [], meals: [], skipped: { breakfast: false, lunch: false, dinner: false, snack: false }, weight: null, note: '' });
const getLog = (d = S.date) => (S.logs[d] = S.logs[d] || emptyLog());
const didWorkout = l => !!l && (l.exercise === 'yes' || (l.workouts && l.workouts.length > 0));
const dayStatus = l => didWorkout(l) ? 'done' : l && l.exercise === 'rest' ? 'rest' : l && l.exercise === 'skipped' ? 'skipped' : 'none';
const totals = l => (l && l.meals || []).reduce((a, m) => { const q = m.qty || 1; a.cal += m.cal * q; a.p += m.p * q; a.c += m.c * q; a.f += m.f * q; return a; }, { cal: 0, p: 0, c: 0, f: 0 });
function targets() {
  const p = S.user.profile, g = S.user.goals; let cal = g.calories, auto = false;
  if (!cal) {
    auto = true;
    if (p.height && p.weight && p.age) {
      const bmr = 10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === 'male' ? 5 : -161);
      cal = Math.max(1200, Math.round(bmr * (+p.activity || 1.375) + (g.type === 'lose' ? -500 : g.type === 'gain' ? 300 : 0)));
    } else cal = 2200;
  }
  const prot = g.protein || (p.weight ? Math.round(p.weight * (g.type === 'gain' ? 2 : 1.8)) : 100);
  return { cal, prot, fat: Math.round(cal * .27 / 9), carb: Math.max(0, Math.round((cal - prot * 4 - cal * .27) / 4)), auto };
}
const bmi = p => p.height && p.weight ? p.weight / ((p.height / 100) ** 2) : 0;
const bmiLabel = b => b < 18.5 ? 'Underweight' : b < 25 ? 'Healthy' : b < 30 ? 'Overweight' : 'Obese';
async function loadLogs(from, to) {
  const j = await api(`/logs?from=${from}&to=${to}`);
  Object.assign(S.logs, j.logs);
  if (!S.loadedFrom || from < S.loadedFrom) S.loadedFrom = from;
}
async function ensureLogs(date) { if (S.loadedFrom && date < S.loadedFrom) await loadLogs(addDays(date, -45), S.loadedFrom); }
const timers = {};
function queueSave(d = S.date) { clearTimeout(timers[d]); timers[d] = setTimeout(() => flush(d), 500); }
async function flush(d) { try { await api('/logs/' + d, 'PUT', S.logs[d]); if (S.logs[d].weight && d === today()) S.user.profile.weight = S.logs[d].weight; } catch (e) { toast(e.message); } }
let pSaveT;
function savePrefs(quiet) { clearTimeout(pSaveT); pSaveT = setTimeout(async () => { try { await api('/me', 'PUT', { profile: S.user.profile, goals: S.user.goals }); if (!quiet) toast('Saved ✓'); } catch (e) { toast(e.message); } }, 600); }

// ---------- icons ----------
const ic = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const IC = {
  today: ic('<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>'), workouts: ic('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'),
  goals: ic('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'), report: ic('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  together: ic('<path d="M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l8.8 8.6 8.8-8.6a5.5 5.5 0 0 0 0-7.8z"/>'),
  bell: ic('<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>'), sun: ic('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  out: ic('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>')
};
Object.assign(IC, FPX.icons(ic));
IC.dev = ic('<path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12z"/><path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01"/>');
const NAV = [['today', 'Today'], ['workouts', 'Workouts'], ['progress', 'Progress'], ['dev', 'Ask Dev'], ['together', 'Together'], ['goals', 'Goals'], ['report', 'Report'], ['tools', 'Toolkit'], ['profile', 'Profile']];
const ZIG = '<svg class="zig" viewBox="0 0 200 14" preserveAspectRatio="none"><polyline points="0,7 60,7 70,7 78,1 88,13 96,3 104,7 200,7" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>';
const footer = () => `<footer class="site-foot"><div><b>FitPulse</b><div class="muted sm" style="margin-top:4px">Train smarter. Together, if you like.</div></div>
  <div class="sm"><div>Made by <b style="font-size:inherit;font-family:inherit;font-weight:800">Adhi</b> for <b style="font-size:inherit;font-family:inherit;font-weight:800">Mithu</b> <span class="heart">♥</span></div><div style="margin-top:4px">Contact: <a href="mailto:theadhidevsuneesh@gmail.com">theadhidevsuneesh@gmail.com</a></div><div class="muted xs" style="margin-top:4px">Questions, bugs or ideas? Send an email. Not medical advice: see a professional for injuries or health conditions.</div></div></footer>`;
const wordmark = () => `<div class="logo">Fit<b>Pulse</b></div>`;
function setFab() { const f = $('.dev-fab'); if (f) f.innerHTML = `<span class="av">${FA.devSVG(facePhoto())}</span><b>Ask Dev</b>`; }

// ---------- boot / auth ----------
async function boot() {
  document.documentElement.dataset.theme = localStorage.getItem('fp_theme') || 'light';
  if (S.token) {
    try { const j = await api('/state'); setUser(j); await init(); return; } catch { S.token = null; localStorage.removeItem('fp_token'); }
  }
  renderAuth();
}
function setUser(j) {
  S.user = j.user; S.couple = j.couple;
  document.documentElement.dataset.mode = S.user.mode === 'couple' && S.couple ? 'couple' : 'solo';
}
async function init() {
  const to = today(); await loadLogs(addDays(to, -365), to);
  try { S.devMsgs = JSON.parse(localStorage.getItem('fp_dev_' + S.user.id) || '[]'); } catch { S.devMsgs = []; }
  S.readMsg = +localStorage.getItem('fp_read_' + S.user.id) || 0;
  S.wk.group = FDx.smartGroup(history7());
  const h = location.hash.replace('#/', ''); S.view = NAV.some(n => n[0] === h) ? h : 'today';
  renderApp();
  if (S.couple) { await refreshCouple(); }
  setInterval(tick, 4000);
}
function logout(silent) {
  if (!silent) api('/auth/logout', 'POST').catch(() => { });
  localStorage.removeItem('fp_token'); S.token = null; S.user = null; location.reload();
}
function renderAuth() {
  const login = S.authMode === 'login';
  $('#root').innerHTML = `<div class="auth"><div class="auth-box">
    <div class="auth-hero">${wordmark()}
      <div class="dev-stage" id="auth-dev"></div>
      <h1>Train smarter.<br>Together, if you like.</h1>
      <div class="feat"><span>Log workouts, meals &amp; body stats in seconds</span><span>Animated exercise demos for every muscle</span><span>Monthly reports on what you ate and skipped</span><span>Couple mode: connect with a 4-digit code</span><span>Dev, your AI gym buddy</span></div></div>
    <form class="auth-form" id="auth-form" novalidate>
      <div><h2>${login ? 'Welcome back' : 'Create your account'}</h2><p class="muted sm" style="margin-top:4px">${login ? 'Log in to pick up where you left off.' : 'Your data is saved to your account.'}</p></div>
      ${login ? '' : '<div class="field"><label for="a-name">Name</label><input id="a-name" autocomplete="name" placeholder="Your name"></div>'}
      <div class="field"><label for="a-email">Email</label><input id="a-email" type="email" autocomplete="email" placeholder="you@example.com"></div>
      <div class="field"><label for="a-pw">Password</label><input id="a-pw" type="password" autocomplete="${login ? 'current-password' : 'new-password'}" placeholder="At least 6 characters"></div>
      <div class="err" id="a-err" aria-live="polite"></div>
      <button class="btn pri" type="submit">${login ? 'Log in' : 'Sign up'}</button>
      <button class="btn ghost" type="button" id="a-switch">${login ? 'New here? Create an account' : 'Have an account? Log in'}</button>
    </form></div><div class="auth-foot muted">Made by Adhi for Mithu ♥ · <a href="mailto:theadhidevsuneesh@gmail.com">theadhidevsuneesh@gmail.com</a></div></div>`;
  FA.devMount($('#auth-dev')).flex();
  $('#a-switch').onclick = () => { S.authMode = login ? 'signup' : 'login'; renderAuth(); };
  $('#auth-form').onsubmit = async e => {
    e.preventDefault(); const err = $('#a-err'); err.textContent = '';
    try {
      const body = { email: $('#a-email').value, password: $('#a-pw').value }; if (!login) body.name = $('#a-name').value;
      const j = await api(login ? '/auth/login' : '/auth/signup', 'POST', body);
      S.token = j.token; localStorage.setItem('fp_token', j.token); setUser(j); await init();
    } catch (x) { err.textContent = x.message; }
  };
}

// ---------- shell ----------
function unread() { return S.msgs.filter(m => m.from !== S.user.id && m.from !== 'system' && m.id > S.readMsg).length; }
function renderApp() {
  const u = S.user, couple = u.mode === 'couple';
  const nav = NAV.filter(n => n[0] !== 'together' || couple);
  const badge = k => k === 'together' && unread() ? `<span class="badge">${unread()}</span>` : '';
  const navBtn = n => `<button class="nav ${S.view === n[0] ? 'on' : ''}" data-act="nav" data-v="${n[0]}">${IC[n[0]]}<span>${n[1]}</span>${badge(n[0])}</button>`;
  document.documentElement.dataset.mode = couple && S.couple ? 'couple' : 'solo';
  $('#root').innerHTML = `<div class="app">
    <aside class="side">${wordmark()}<div class="logo-sub">train · eat · repeat</div>${ZIG}<div style="height:14px"></div>
      ${nav.map(navBtn).join('')}<div class="spacer"></div>
      <button class="side-me" data-act="nav" data-v="profile" aria-label="Open profile">${FPX.avatar(u, 38)}<span class="grow"><b>${esc(u.name)}</b><small>Level ${FPX.stats(S.logs, u).lvl.n} · ${esc(FPX.stats(S.logs, u).lvl.title)}</small></span></button>
      <button class="nav" data-act="logout">${IC.out}<span>Log out</span></button></aside>
    <main class="main"><div class="top"><h1 id="title"></h1>
      <div class="seg" role="group" aria-label="Mode"><button data-act="mode" data-m="solo" class="${couple ? '' : 'on'}">Solo</button><button data-act="mode" data-m="couple" class="${couple ? 'on' : ''}">Couple 💕</button></div>
      <div style="position:relative"><button class="iconbtn" data-act="bell" aria-label="Notifications">${IC.bell}${notes().length ? '<i class="dot"></i>' : ''}</button><div id="pop"></div></div>
      <button class="iconbtn" data-act="theme" aria-label="Toggle theme">${IC.sun}</button></div>
      <div id="view"></div>${footer()}</main>
    <nav class="tabbar">${nav.filter(n => ['today', 'workouts', 'dev', couple ? 'together' : 'progress'].includes(n[0])).map(navBtn).join('')}<button class="nav" data-act="more">${IC.more}<span>More</span></button></nav>
    <button class="dev-fab" data-act="dev" aria-label="Chat with Dev"></button>
    <aside class="dev-panel" id="dev-panel" aria-label="Dev, your AI gym buddy"></aside></div>`;
  setFab();
  buildDevPanel();
  renderView();
}
function facePhoto() { return localStorage.getItem('fp_face') || ''; }
function renderView() {
  const dp = $('#dev-panel'); // give the Dev panel back to the page before the view is replaced
  if (dp && dp.parentElement && dp.parentElement.id === 'dev-host') { $('.app').appendChild(dp); dp.classList.remove('page'); dp.classList.toggle('open', S.devOpen); }
  const t = { today: 'Today', workouts: 'Workouts', dev: 'Ask Dev', goals: 'Goals', report: 'Monthly report', together: 'Together', progress: 'Progress', tools: 'Toolkit', profile: 'Profile' }[S.view];
  $('#title').textContent = t; document.title = `${t} · FitPulse`; document.body.dataset.view = S.view;
  const v = ({ today: viewToday, workouts: viewWorkouts, dev: () => '<div id="dev-host"></div>', goals: viewGoals, report: viewReport, together: viewTogether, ...FPX.views })[S.view]();
  $('#view').innerHTML = v;
  if (S.view === 'dev') { const p = $('#dev-panel'); $('#dev-host').appendChild(p); p.classList.add('page'); const l = $('#dev-log'); l.scrollTop = l.scrollHeight; }
  $$('.nav').forEach(n => n.classList.toggle('on', n.dataset.v === S.view));
  postRender();
}
function go(v) {
  S.view = v; location.hash = '#/' + v; if (v === 'together') { markRead(); refreshCouple(); }
  if (v === 'report' && !S.rm) S.rm = today().slice(0, 7);
  renderView(); window.scrollTo(0, 0);
}
function postRender() {
  $$('canvas[data-demo]', $('#view')).forEach(c => FA.mount(c, c.dataset.demo));
  if (S.view === 'report') loadMonth();
  if (FPX.afterRender) FPX.afterRender(S.view);
  if (S.view === 'together') { const l = $('#chat-list'); if (l) l.scrollTop = l.scrollHeight; }
}

// ---------- notifications ----------
function notes() {
  const n = [], u = S.user, t = today(), ym = t.slice(0, 7), prev = addMonth(ym, -1);
  const lastDay = new Date(+t.slice(0, 4), +t.slice(5, 7), 0).getDate();
  const seen = u.seenReports || [];
  if (+t.slice(8) >= lastDay && !seen.includes(ym)) n.push({ k: 'report', ym, text: `📊 Your ${monthName(ym)} report is ready` });
  const created = ymd(new Date(u.created)).slice(0, 7);
  if (!seen.includes(prev) && prev >= created && Object.keys(S.logs).some(d => d.startsWith(prev))) n.push({ k: 'report', ym: prev, text: `📊 Your ${monthName(prev)} report is ready` });
  S.assigns.filter(a => a.to === u.id && !a.done && a.date >= t).forEach(a => n.push({ k: 'assign', text: `💌 ${S.partner ? S.partner.name : 'Your partner'} assigned: ${a.title} (${fmtDate(a.date)})` }));
  if (unread()) n.push({ k: 'chat', text: `💬 ${unread()} new message${unread() > 1 ? 's' : ''} from ${S.partner ? esc(S.partner.name) : 'your partner'}` });
  return n;
}
function togglePop() {
  const p = $('#pop'); if (p.innerHTML) { p.innerHTML = ''; return; }
  const n = notes();
  p.innerHTML = `<div class="pop">${n.length ? n.map((x, i) => `<button data-act="note" data-i="${i}">${x.text}</button>`).join('') : '<div class="muted sm" style="padding:12px">You are all caught up. 🎉</div>'}</div>`;
}
function openNote(i) {
  const x = notes()[i]; $('#pop').innerHTML = ''; if (!x) return;
  if (x.k === 'report') { S.rm = x.ym; go('report'); } else if (x.k === 'chat') go('together'); else go('today');
}
async function markSeen(ym) {
  const u = S.user; if ((u.seenReports || []).includes(ym)) return;
  u.seenReports = [...(u.seenReports || []), ym];
  api('/me', 'PUT', { seenReports: u.seenReports }).catch(() => { });
  const b = $('[data-act=bell]'); if (b) b.innerHTML = IC.bell + (notes().length ? '<i class="dot"></i>' : '');
}

// ---------- TODAY ----------
function history7() {
  const out = []; for (let i = 6; i >= 0; i--) { const d = addDays(today(), -i), l = S.logs[d]; out.push({ date: d, targets: l ? [].concat(...l.workouts.map(w => w.targets || [])) : [] }); }
  return out.filter(h => h.targets.length || true);
}
function ring(val, max, label, sub) {
  const r = 62, C = 2 * Math.PI * r, f = Math.min(1, max ? val / max : 0), over = val > max;
  return `<div class="ring"><svg width="150" height="150" viewBox="0 0 150 150"><circle cx="75" cy="75" r="${r}" fill="none" stroke="var(--panel2)" stroke-width="12"/><circle cx="75" cy="75" r="${r}" fill="none" stroke="${over ? 'var(--warn)' : 'var(--accent)'}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - f)}"/></svg><div class="c"><div class="kpi">${label}</div><div class="muted xs">${sub}</div></div></div>`;
}
function macroBar(n, v, max, unit = 'g') { const w = max ? Math.min(100, v / max * 100) : 0; return `<div><div class="row between sm"><span>${n}</span><span class="muted">${round(v)} / ${round(max)} ${unit}</span></div><div class="bar" style="margin-top:4px"><i style="width:${w}%"></i></div></div>`; }
function viewToday() {
  const d = S.date, l = getLog(d), tot = totals(l), tg = targets(), isToday = d === today(), p = S.user.profile;
  const hr = new Date().getHours(), greet = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const assigned = S.assigns.filter(a => a.to === S.user.id && a.date === d && !a.done);
  const junkN = l.meals.filter(m => m.junk).length;
  const exSeg = [['yes', '💪 Yes, I trained'], ['rest', '😴 Rest day'], ['skipped', '🙈 Skipped']].map(([k, t]) => `<button class="chip ${l.exercise === k ? 'on' : ''}" data-act="ex" data-v="${k}">${t}</button>`).join('');
  const grp = ['All', ...Object.keys(GROUPS).filter(g => g !== 'Full body')];
  const exList = FDx.EXERCISES.filter(e => S.exGroup === 'All' || e.targets.some(t => GROUPS[S.exGroup].includes(t)));
  const week = Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6)).map(x => {
    const st = dayStatus(S.logs[x]), cls = st === 'done' ? 'done' : st === 'rest' ? 'rest' : (st === 'skipped' || (x < today() && S.logs[x])) ? 'miss' : '';
    return `<button class="wd ${cls} ${x === d ? 'today' : ''}" data-act="goday" data-d="${x}">${parse(x).toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2)}<b>${+x.slice(8)}</b></button>`;
  }).join('');
  return `<div class="grid2"><div class="stack">
    <div class="card"><div class="row between wrap"><div><h2>${isToday ? greet + ', ' + esc(S.user.name.split(' ')[0]) : fmtDate(d)}</h2><div class="muted sm">${isToday ? "Let's log your day." : 'Editing a past day.'}</div></div>
      <div class="datenav"><button class="iconbtn" data-act="date" data-n="-1" aria-label="Previous day">‹</button><button class="btn sm" data-act="date" data-n="0">${isToday ? fmtDate(d) : 'Jump to today'}</button><button class="iconbtn" data-act="date" data-n="1" ${isToday ? 'disabled' : ''} aria-label="Next day">›</button></div></div></div>
    ${assigned.map(a => `<div class="card assign"><div class="row between wrap"><div><span class="tag acc">From ${esc(S.partner ? S.partner.name : 'partner')}</span><h3 style="margin:8px 0 2px">${esc(a.title)}</h3>${a.note ? `<div class="muted sm">“${esc(a.note)}”</div>` : ''}</div><button class="btn pri sm" data-act="doassign" data-id="${a.id}">Add &amp; mark as accepted</button></div>
      <div class="chips" style="margin-top:10px">${a.exercises.map(x => `<button class="chip" data-act="demo" data-id="${x.id}">▶ ${esc(FDx.byId[x.id].name)} · ${x.sets}×${esc(x.reps)}</button>`).join('')}</div></div>`).join('')}
    <div class="card"><h2>Did you exercise?</h2><div class="chips">${exSeg}</div>
      ${l.exercise === 'yes' ? `<div class="hr"></div><h3>What did you do?</h3><div class="chips" style="margin-bottom:10px">${grp.map(g => `<button class="chip ${S.exGroup === g ? 'on' : ''}" data-act="grp" data-g="${g}">${g}</button>`).join('')}</div>
        <div class="exgrid">${exList.map(e => `<button class="exbtn" data-act="addex" data-id="${e.id}">${esc(e.name)}<small>${e.targets.slice(0, 3).join(' · ')}</small></button>`).join('')}</div>
        <form class="row wrap" id="custom-ex" style="margin-top:10px"><input name="n" placeholder="Something else? e.g. Cycling, Yoga" class="grow" maxlength="60"><select name="t" style="width:auto"><option value="">Target…</option>${['chest', 'back', 'shoulders', 'biceps', 'triceps', 'core', 'quads', 'hamstrings', 'glutes', 'calves', 'cardio'].map(t => `<option>${t}</option>`).join('')}</select><button class="btn sm">Add</button></form>
        <div class="col" style="margin-top:14px">${l.workouts.length ? l.workouts.map((w, i) => `<div class="entry"><div><div class="row wrap"><b>${esc(w.name)}</b>${(w.targets || []).map(t => `<span class="tag acc">${esc(t)}</span>`).join('')}</div>
          <div class="nums">${[['sets', 'Sets'], ['reps', 'Reps'], ['weight', 'Kg'], ['minutes', 'Min']].map(([f, n]) => `<div class="field"><label>${n}</label><input type="number" min="0" inputmode="decimal" value="${w[f] || ''}" data-bind="w" data-i="${i}" data-f="${f}"></div>`).join('')}</div></div>
          <div class="col" style="gap:6px">${FDx.byId[w.id] ? `<button class="btn sm" data-act="demo" data-id="${w.id}">▶ Demo</button>` : ''}<button class="btn sm danger" data-act="rmw" data-i="${i}">Remove</button></div></div>`).join('') : '<div class="muted sm">Tap exercises above to add them.</div>'}</div>` : ''}
      ${l.exercise === 'rest' ? '<p class="muted sm" style="margin-top:12px">Recovery matters. Rest days do not count as skipped. 🌿</p>' : ''}
      ${l.exercise === 'skipped' ? '<p class="muted sm" style="margin-top:12px">No stress, it happens. This day will show in your monthly report as skipped.</p>' : ''}</div>
    <div class="card"><div class="row between wrap"><h2>What did you eat?</h2>${junkN ? `<span class="tag bad">🍔 ${junkN} junk item${junkN > 1 ? 's' : ''}</span>` : ''}</div>
      <div class="col">${MEALS.map(mk => {
        const items = l.meals.map((m, i) => ({ m, i })).filter(x => x.m.meal === mk), sk = l.skipped[mk], mc = items.reduce((s, x) => s + x.m.cal * (x.m.qty || 1), 0);
        return `<div class="meal ${sk ? 'skipped' : ''}"><div class="row between wrap"><b>${MEAL_ICON[mk]} ${mk[0].toUpperCase() + mk.slice(1)} <span class="muted sm">${round(mc)} kcal</span></b>
          <div class="row"><label class="row sm muted" style="cursor:pointer"><input type="checkbox" data-act="skipmeal" data-m="${mk}" ${sk ? 'checked' : ''}> Skipped</label>${sk ? '' : `<button class="btn sm" data-act="food" data-m="${mk}">+ Add food</button>`}</div></div>
          ${items.map(({ m, i }) => `<div class="fooditem"><div><b class="sm">${esc(m.name)}</b> ${m.junk ? '<span class="tag bad">junk</span>' : ''}<div class="muted xs">${round(m.cal * m.qty)} kcal · P ${round(m.p * m.qty)} · C ${round(m.c * m.qty)} · F ${round(m.f * m.qty)} <span>(${esc(m.serving || 'serving')})</span></div></div>
            <div class="stepper"><button data-act="qty" data-i="${i}" data-n="-.5" aria-label="Less">−</button><span class="sm" style="min-width:26px;text-align:center">${m.qty}×</span><button data-act="qty" data-i="${i}" data-n=".5" aria-label="More">+</button><button data-act="rmm" data-i="${i}" class="muted" aria-label="Remove">✕</button></div></div>`).join('')}</div>`;
      }).join('')}</div></div></div>
    <div class="stack">
      <div class="card"><h3>Nutrition today</h3>${ring(round(tot.cal), tg.cal, round(tot.cal), `of ${tg.cal} kcal`)}
        <p class="sm muted" style="text-align:center;margin:8px 0 14px">${tot.cal > tg.cal ? `${round(tot.cal - tg.cal)} kcal over your target` : `${round(tg.cal - tot.cal)} kcal left`}${tg.auto ? ' · auto target' : ''}</p>
        <div class="col" style="gap:10px">${macroBar('Protein', tot.p, tg.prot)}${macroBar('Carbs', tot.c, tg.carb)}${macroBar('Fat', tot.f, tg.fat)}</div></div>
      <div class="card"><h3>Body</h3><div class="row"><div class="field grow"><label for="wt">Weight today (kg)</label><input id="wt" type="number" step="0.1" min="0" value="${l.weight || ''}" placeholder="${p.weight || '—'}" data-bind="weight"></div>
        <div class="field grow"><label>Height</label><div style="padding:10px 0">${p.height ? p.height + ' cm' : '—'}</div></div></div>
        ${bmi(p) ? `<div class="row between sm" style="margin-top:6px"><span class="muted">BMI</span><span><b>${round(bmi(p), 1)}</b> <span class="tag">${bmiLabel(bmi(p))}</span></span></div>` : '<p class="muted sm">Add your height &amp; weight in <a href="#/goals" data-act="nav" data-v="goals" style="color:var(--accent)">Goals</a> to see BMI.</p>'}</div>
      ${FPX.todayCards(d)}
      <div class="card"><h3>Last 7 days</h3><div class="week">${week}</div></div>
    </div></div>`;
}

// ---------- foods modal ----------
function openFood(meal) {
  const draw = () => {
    const q = S.foodQ.toLowerCase(), list = FDx.FOODS.map((f, i) => ({ f, i })).filter(x => !q || x.f.name.toLowerCase().includes(q)).slice(0, 60);
    $('#food-list').innerHTML = list.map(({ f, i }) => `<button class="fooditem" style="width:100%;text-align:left" data-act="pickfood" data-i="${i}" data-m="${meal}"><div><b class="sm">${esc(f.name)}</b> ${f.junk ? '<span class="tag bad">junk</span>' : ''}<div class="muted xs">${esc(f.serving)}</div></div><div class="xs muted" style="text-align:right">${f.cal} kcal<br>P${f.p} C${f.c} F${f.f}</div></button>`).join('') || '<p class="muted sm">No match. Add it as a custom food below.</p>';
  };
  openModal(`<div class="row between"><h2>Add to ${meal}</h2><button class="btn sm ghost" data-act="close">✕</button></div>
    <input id="food-q" placeholder="Search foods… (rice, dal, pizza)" style="margin:12px 0" autocomplete="off">
    <div id="food-list" style="max-height:300px;overflow:auto"></div><div class="hr"></div>
    <h3>Custom food</h3><form id="cf" class="col" style="gap:10px"><div class="field"><label>Name</label><input name="name" required maxlength="60" placeholder="e.g. Mom's paratha"></div>
    <div class="row wrap">${[['cal', 'kcal'], ['p', 'Protein g'], ['c', 'Carbs g'], ['f', 'Fat g']].map(([n, t]) => `<div class="field grow"><label>${t}</label><input name="${n}" type="number" min="0" step="any" value="0"></div>`).join('')}</div>
    <label class="row sm"><input type="checkbox" name="junk"> This is a junk / unhealthy item</label><button class="btn pri">Add custom food</button></form>`,
  { onOpen: m => {
    const q = $('#food-q', m); q.value = S.foodQ; draw(); q.focus(); q.oninput = () => { S.foodQ = q.value; draw(); };
    $('#cf', m).onsubmit = e => {
      e.preventDefault(); const f = new FormData(e.target), l = getLog();
      l.meals.push({ id: 'c' + Date.now(), meal, name: f.get('name'), serving: 'custom', qty: 1, cal: +f.get('cal') || 0, p: +f.get('p') || 0, c: +f.get('c') || 0, f: +f.get('f') || 0, junk: !!f.get('junk') });
      queueSave(); closeModal(); renderView();
    };
  } });
}

// ---------- exercise modal ----------
function openExercise(id, from) {
  const e = FDx.byId[id]; if (!e) return;
  const couple = S.user.mode === 'couple' && S.couple && S.couple.partner;
  openModal(`<div class="row between"><div><h2>${esc(e.name)}</h2><div class="chips" style="margin-top:6px">${e.targets.map(t => `<span class="tag acc">${t}</span>`).join('')}<span class="tag">${e.level}</span><span class="tag">${e.equip === 'none' ? 'no equipment' : e.equip}</span></div></div><button class="btn sm ghost" data-act="close">✕</button></div>
    <canvas class="demo" id="demo-c" style="margin:14px 0 8px"></canvas>
    <div class="row between wrap"><div class="row"><button class="btn sm" id="d-play">⏸ Pause</button><div class="seg"><button data-sp=".5">0.5×</button><button data-sp="1" class="on">1×</button><button data-sp="1.5">1.5×</button></div></div><span class="muted xs" id="d-phase"></span></div>
    <div class="grid2" style="margin-top:14px;grid-template-columns:1fr 1fr;gap:14px"><div><h3>How to</h3><ol class="steps sm">${e.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div><div><h3>Tips</h3><ul class="steps sm" style="list-style:none;padding:0">${e.tips.map(s => `<li>💡 ${esc(s)}</li>`).join('')}</ul><p class="muted sm" style="margin-top:10px">Suggested: <b>${e.sets} × ${esc(e.reps)}</b></p></div></div>
    <div class="row wrap" style="margin-top:16px"><button class="btn pri" data-act="addex" data-id="${id}" data-close="1">+ Add to today</button>${couple ? `<button class="btn" data-act="assign1" data-id="${id}">💌 Send to ${esc(S.couple.partner.name)}</button>` : ''}</div>`,
  { wide: true, onOpen: m => {
    const c = $('#demo-c', m), ctl = FA.mount(c, id, { onPhase: (i, n) => { const p = $('#d-phase', m); if (p) p.textContent = `Phase ${i + 1} / ${n}`; } });
    $('#d-play', m).onclick = ev => { ev.target.textContent = ctl.toggle() ? '⏸ Pause' : '▶ Play'; };
    $$('[data-sp]', m).forEach(b => b.onclick = () => { ctl.setSpeed(+b.dataset.sp); $$('[data-sp]', m).forEach(x => x.classList.toggle('on', x === b)); });
  } });
}

// ---------- WORKOUTS ----------
function curPlan() { return FDx.plan(S.wk.group, S.wk.level, S.wk.equip, 5); }
function lastTrained(g) {
  if (g === 'Full body' || g === 'Cardio') return null;
  for (let i = 0; i < 30; i++) { const l = S.logs[addDays(today(), -i)]; if (l && l.workouts.some(w => (w.targets || []).some(t => GROUPS[g].includes(t)))) return i; }
  return 99;
}
function viewWorkouts() {
  const smart = FDx.smartGroup(history7()), lt = lastTrained(smart), plan = curPlan(), couple = S.user.mode === 'couple' && S.couple && S.couple.partner;
  const grpChips = Object.keys(GROUPS).map(g => `<button class="chip ${S.wk.group === g ? 'on' : ''}" data-act="wgroup" data-g="${g}">${g}</button>`).join('');
  const lib = FDx.EXERCISES.filter(e => S.libGroup === 'All' || e.targets.some(t => GROUPS[S.libGroup] ? GROUPS[S.libGroup].includes(t) : true));
  return `<div class="stack">
    <div class="card" style="background:linear-gradient(135deg,color-mix(in srgb,var(--accent) 14%,var(--panel)),var(--panel))"><div class="row between wrap"><div><span class="tag acc">Today's best pick</span><h2 style="margin:8px 0 2px">${smart === 'Full body' ? 'Full-body kickoff' : smart + ' day'}</h2>
      <p class="muted sm">${lt === 99 ? `You have not trained ${smart.toLowerCase()} recently, so it is fully rested.` : lt === null ? 'A balanced session to get you moving.' : `${smart} was last trained ${lt} day${lt === 1 ? '' : 's'} ago.`}</p></div>
      <button class="btn pri" data-act="wgroup" data-g="${smart}" data-scroll="1">Build this workout</button></div></div>
    <div class="card"><h2>Find a workout</h2><p class="muted sm" style="margin-bottom:12px">Pick a target muscle and we will line up the best exercises.</p>
      <div class="chips" style="margin-bottom:12px">${grpChips}</div>
      <div class="row wrap" style="gap:18px"><div class="seg">${FDx.LEVELS.map(l => `<button data-act="wlevel" data-v="${l}" class="${S.wk.level === l ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="seg">${[['none', 'No equipment'], ['dumbbell', 'Dumbbells'], ['gym', 'Full gym']].map(([k, t]) => `<button data-act="wequip" data-v="${k}" class="${S.wk.equip === k ? 'on' : ''}">${t}</button>`).join('')}</div></div>
      <div class="hr"></div><div class="row between wrap" id="plan-top"><h3 style="margin:0">${S.wk.group} · ${plan.length} exercises</h3><div class="row wrap"><button class="btn sm pri" data-act="playlist">▶ Guided workout</button><button class="btn sm" data-act="addplan">+ Add all to today</button>${couple ? `<button class="btn sm pri" data-act="assignplan">💌 Send to ${esc(S.couple.partner.name)}</button>` : ''}</div></div>
      <div class="col" style="margin-top:12px">${plan.map(x => { const e = FDx.byId[x.id]; return `<div class="exrow"><canvas data-demo="${e.id}"></canvas><div><b>${esc(e.name)}</b><div class="chips" style="margin:6px 0">${e.targets.map(t => `<span class="tag acc">${t}</span>`).join('')}</div><div class="muted sm">${x.sets} sets × ${esc(x.reps)} · ${e.equip === 'none' ? 'no equipment' : e.equip}</div></div>
        <div class="col" style="gap:6px"><button class="btn sm" data-act="demo" data-id="${e.id}">▶ Watch</button><button class="btn sm" data-act="addex" data-id="${e.id}">+ Today</button></div></div>`; }).join('')}</div></div>
    <div class="card"><div class="row between wrap"><h2>Exercise library</h2><span class="muted sm">${lib.length} exercises with animated demos</span></div>
      <div class="chips" style="margin:6px 0 14px">${['All', ...Object.keys(GROUPS).filter(g => g !== 'Full body')].map(g => `<button class="chip ${S.libGroup === g ? 'on' : ''}" data-act="lgroup" data-g="${g}">${g}</button>`).join('')}</div>
      <div class="grid3">${lib.map(e => `<button class="libcard" data-act="demo" data-id="${e.id}"><canvas data-demo="${e.id}"></canvas><b class="sm">${esc(e.name)}</b><span class="muted xs">${e.targets.slice(0, 3).join(' · ')}</span></button>`).join('')}</div></div></div>`;
}
function addExercise(id, qty) {
  const e = FDx.byId[id]; if (!e) return; const l = getLog(); l.exercise = 'yes';
  const timed = /s$/.test(e.reps);
  l.workouts.push({ id: e.id, name: e.name, targets: e.targets.slice(), sets: (qty && qty.sets) || e.sets, reps: timed ? 0 : parseInt((qty && qty.reps) || e.reps) || 10, weight: 0, minutes: timed ? 1 : 0 });
  queueSave();
}

// ---------- GOALS ----------
function viewGoals() {
  const u = S.user, p = u.profile, g = u.goals, tg = targets(), b = bmi(p);
  const wl = Object.keys(S.logs).filter(d => S.logs[d].weight).sort().slice(-60).map(d => ({ d, w: S.logs[d].weight }));
  const wk = Array.from({ length: 7 }, (_, i) => addDays(today(), -i)).filter(d => didWorkout(S.logs[d])).length;
  const num = (b, f, v, ph = '', st = 'any') => `<input type="number" step="${st}" min="0" data-bind="${b}" data-f="${f}" value="${v || ''}" placeholder="${ph}">`;
  return `<div class="grid2"><div class="stack">
    <div class="card"><h2>About you</h2><div class="row wrap" style="align-items:flex-end">
      <div class="field grow"><label>Name</label><input data-bind="name" value="${esc(u.name)}" maxlength="40"></div>
      <div class="field" style="width:90px"><label>Age</label>${num('p', 'age', p.age, '25')}</div>
      <div class="field" style="width:130px"><label>Sex</label><select data-bind="p" data-f="sex"><option value="male" ${p.sex === 'male' ? 'selected' : ''}>Male</option><option value="female" ${p.sex === 'female' ? 'selected' : ''}>Female</option></select></div></div>
      <div class="row wrap" style="margin-top:12px"><div class="field grow"><label>Height (cm)</label>${num('p', 'height', p.height, '175')}</div><div class="field grow"><label>Weight (kg)</label>${num('p', 'weight', p.weight, '70')}</div>
      <div class="field grow"><label>Activity</label><select data-bind="p" data-f="activity">${[['1.2', 'Mostly sitting'], ['1.375', 'Light (1–3 days)'], ['1.55', 'Active (3–5 days)'], ['1.725', 'Very active']].map(([v, t]) => `<option value="${v}" ${p.activity === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div></div>
      ${b ? `<p class="sm muted" style="margin-top:12px">BMI <b style="color:var(--fg)">${round(b, 1)}</b> · ${bmiLabel(b)}</p>` : ''}</div>
    <div class="card"><h2>Your goals</h2><div class="seg" style="margin-bottom:14px">${[['lose', 'Lose fat'], ['maintain', 'Maintain'], ['gain', 'Build muscle']].map(([k, t]) => `<button data-act="gtype" data-v="${k}" class="${g.type === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      <div class="row wrap"><div class="field grow"><label>Target weight (kg)</label>${num('g', 'targetWeight', g.targetWeight, 'optional')}</div>
      <div class="field grow"><label>Workouts per week</label><select data-bind="g" data-f="workoutsPerWeek">${[0, 1, 2, 3, 4, 5, 6, 7].map(n => `<option ${g.workoutsPerWeek === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
      <div class="row wrap" style="margin-top:12px"><div class="field grow"><label>Daily calories</label>${num('g', 'calories', g.calories, 'auto: ' + tg.cal)}</div><div class="field grow"><label>Daily protein (g)</label>${num('g', 'protein', g.protein, 'auto: ' + tg.prot)}</div></div>
      <p class="muted xs" style="margin-top:8px">Leave calories and protein empty and we will calculate them from your stats (Mifflin-St Jeor).</p></div>
    <div class="card"><h2>Personal goals</h2><form class="row" id="goal-form"><input name="t" placeholder="e.g. Run 5 km without stopping" maxlength="120" class="grow"><button class="btn pri">Add</button></form>
      <div class="col" style="margin-top:12px;gap:6px">${g.custom.map(c => `<label class="row meal" style="padding:10px 12px;cursor:pointer"><input type="checkbox" data-act="cgoal" data-id="${c.id}" ${c.done ? 'checked' : ''}><span class="grow ${c.done ? 'muted' : ''}" style="${c.done ? 'text-decoration:line-through' : ''}">${esc(c.text)}</span><button class="muted" data-act="rmgoal" data-id="${c.id}" aria-label="Delete goal">✕</button></label>`).join('') || '<p class="muted sm">Add anything you want to achieve: a lift, a pace, a habit.</p>'}</div></div></div>
    <div class="stack">${FPX.goalCards()}<div class="card"><h3>This week</h3><div class="kpi">${wk}<span class="muted sm" style="font-weight:500"> / ${g.workoutsPerWeek || '–'} workouts</span></div><div class="bar" style="margin-top:12px"><i style="width:${g.workoutsPerWeek ? Math.min(100, wk / g.workoutsPerWeek * 100) : 0}%"></i></div></div>
      <div class="card"><h3>Weight progress</h3>${wl.length > 1 ? lineChart(wl.map(x => x.w), g.targetWeight) : '<p class="muted sm">Log your weight on the Today page and your trend appears here.</p>'}
        ${g.targetWeight && p.weight ? `<p class="sm" style="margin-top:8px">${Math.abs(round(p.weight - g.targetWeight, 1))} kg ${p.weight > g.targetWeight ? 'to lose' : p.weight < g.targetWeight ? 'to gain' : '— you are there!'}</p>` : ''}</div>
      <div class="card"><h3>Daily targets</h3><div class="col" style="gap:6px" class="sm"><div class="row between"><span class="muted">Calories</span><b>${tg.cal}</b></div><div class="row between"><span class="muted">Protein</span><b>${tg.prot} g</b></div><div class="row between"><span class="muted">Carbs</span><b>${tg.carb} g</b></div><div class="row between"><span class="muted">Fat</span><b>${tg.fat} g</b></div></div></div>
      <div class="card"><h3>Account</h3><p class="muted sm" style="margin-bottom:10px">${esc(u.email)}</p><button class="btn" data-act="logout">Log out</button></div></div></div>`;
}
function lineChart(vals, goal) {
  const W = 320, H = 130, all = goal ? [...vals, goal] : vals, mn = Math.min(...all) - 1, mx = Math.max(...all) + 1, X = i => 8 + i * (W - 16) / Math.max(1, vals.length - 1), Y = v => H - 10 - (v - mn) / (mx - mn) * (H - 24);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weight trend">${goal ? `<line x1="0" x2="${W}" y1="${Y(goal)}" y2="${Y(goal)}" stroke="var(--accent)" stroke-dasharray="4 4" opacity=".7"/><text x="${W - 4}" y="${Y(goal) - 4}" text-anchor="end" font-size="10" fill="var(--accent)">goal ${goal}</text>` : ''}
    <polyline fill="none" stroke="var(--fg)" stroke-width="2.4" stroke-linejoin="round" points="${vals.map((v, i) => `${X(i)},${Y(v)}`).join(' ')}"/>${vals.map((v, i) => `<circle cx="${X(i)}" cy="${Y(v)}" r="3" fill="var(--accent)"/>`).join('')}
    <text x="4" y="${H - 1}" font-size="10" fill="var(--muted)">${vals[0]} kg</text><text x="${W - 4}" y="${H - 1}" text-anchor="end" font-size="10" fill="var(--muted)">${vals[vals.length - 1]} kg</text></svg>`;
}

// ---------- REPORT ----------
function monthReport(ym) {
  const [Y, M] = ym.split('-').map(Number), dim = new Date(Y, M, 0).getDate(), tdy = today(), tg = targets(), goal = S.user.goals.workoutsPerWeek;
  const R = { ym, dim, days: 0, workout: 0, rest: 0, skipped: 0, unlogged: 0, minutes: 0, sets: 0, calDays: [], p: 0, c: 0, f: 0, junk: 0, junkList: {}, mealSkips: { breakfast: 0, lunch: 0, dinner: 0, snack: 0 }, foods: {}, muscles: {}, weeks: [0, 0, 0, 0, 0], best: 0, weights: [], over: 0, under: 0, status: [], cal: [] };
  let run = 0;
  for (let d = 1; d <= dim; d++) {
    const ds = `${Y}-${pad(M)}-${pad(d)}`;
    if (ds > tdy || ds < ymd(new Date(S.user.created))) { R.status.push('future'); R.cal.push(0); continue; }
    R.days++; const l = S.logs[ds], did = didWorkout(l); let st;
    if (did) { st = 'done'; R.workout++; R.weeks[Math.floor((d - 1) / 7)]++; run++; R.best = Math.max(R.best, run); } else { run = 0; }
    if (!did) {
      if (l && l.exercise === 'rest') { st = 'rest'; R.rest++; } else if (l && l.exercise === 'skipped') { st = 'skipped'; R.skipped++; } else if (ds === tdy) { st = 'pending'; R.days--; } else { st = 'unlogged'; R.unlogged++; }
    }
    R.status.push(st);
    if (!l) { R.cal.push(0); continue; }
    (l.workouts || []).forEach(w => { R.minutes += +w.minutes || 0; R.sets += +w.sets || 0; (w.targets || []).forEach(t => R.muscles[t] = (R.muscles[t] || 0) + 1); });
    const t = totals(l); R.cal.push(t.cal);
    if (l.meals.length) { R.calDays.push(t.cal); R.p += t.p; R.c += t.c; R.f += t.f; if (t.cal > tg.cal * 1.1) R.over++; else if (t.cal < tg.cal * .8) R.under++; }
    l.meals.forEach(m => { R.foods[m.name] = (R.foods[m.name] || 0) + 1; if (m.junk) { R.junk++; R.junkList[m.name] = (R.junkList[m.name] || 0) + 1; } });
    MEALS.forEach(m => { if (l.skipped && l.skipped[m]) R.mealSkips[m]++; });
    if (l.weight) R.weights.push(l.weight);
  }
  R.skippedTotal = R.skipped + R.unlogged;
  const n = R.calDays.length || 1; R.avgCal = round(R.calDays.reduce((a, b) => a + b, 0) / n); R.avgP = round(R.p / n); R.avgC = round(R.c / n); R.avgF = round(R.f / n);
  R.goalWeek = goal; R.tg = tg; return R;
}
async function loadMonth() {
  const ym = S.rm, [Y, M] = ym.split('-').map(Number), from = `${ym}-01`, to = `${ym}-${pad(new Date(Y, M, 0).getDate())}`;
  if (!S.loadedFrom || from < S.loadedFrom || S.rmLoaded !== ym) { try { await loadLogs(from, to); S.rmLoaded = ym; } catch { } if (S.view === 'report' && S.rm === ym) { $('#view').innerHTML = viewReport(); postRender2(); } }
  markSeen(ym);
}
function postRender2() { /* report is static SVG/HTML */ }
function viewReport() {
  const ym = S.rm || today().slice(0, 7), R = monthReport(ym), isCur = ym === today().slice(0, 7);
  const pct = R.days ? Math.round(R.workout / R.days * 100) : 0;
  const maxM = Math.max(1, ...Object.values(R.muscles)), mus = Object.entries(R.muscles).sort((a, b) => b[1] - a[1]);
  const topF = Object.entries(R.foods).sort((a, b) => b[1] - a[1]).slice(0, 6), topJ = Object.entries(R.junkList).sort((a, b) => b[1] - a[1]);
  const cols = { done: 'var(--accent)', rest: '#6aa7ff', skipped: 'var(--danger)', unlogged: 'color-mix(in srgb,var(--danger) 35%,var(--panel2))', pending: 'var(--panel2)', future: 'transparent' };
  const first = new Date(+ym.slice(0, 4), +ym.slice(5) - 1, 1).getDay(), lead = (first + 6) % 7;
  const cal = `<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<div class="xs muted" style="text-align:center">${x}</div>`).join('')}${Array(lead).fill('<div></div>').join('')}${R.status.map((s, i) => `<div title="${i + 1}: ${s}" style="aspect-ratio:1;border-radius:9px;background:${cols[s]};border:1px solid var(--line);display:grid;place-items:center;font-size:12px;color:${s === 'done' ? 'var(--accent-ink)' : 'var(--muted)'};font-weight:700">${i + 1}</div>`).join('')}</div>`;
  const mx = Math.max(R.tg.cal * 1.3, ...R.cal, 1), bw = 600 / R.dim;
  const bars = `<svg class="chart" viewBox="0 0 600 150" role="img" aria-label="Daily calories">${R.cal.map((v, i) => `<rect x="${i * bw + 2}" y="${140 - v / mx * 130}" width="${bw - 4}" height="${v / mx * 130}" rx="3" fill="${v > R.tg.cal * 1.1 ? 'var(--warn)' : 'var(--accent)'}" opacity="${v ? 1 : .15}"/>`).join('')}<line x1="0" x2="600" y1="${140 - R.tg.cal / mx * 130}" y2="${140 - R.tg.cal / mx * 130}" stroke="var(--fg)" stroke-dasharray="5 5" opacity=".5"/><text x="596" y="${136 - R.tg.cal / mx * 130}" text-anchor="end" font-size="11" fill="var(--muted)">target ${R.tg.cal}</text></svg>`;
  const mt = R.p * 4 + R.c * 4 + R.f * 9 || 1, seg = [[R.p * 4 / mt, 'var(--accent)', 'Protein'], [R.c * 4 / mt, '#6aa7ff', 'Carbs'], [R.f * 9 / mt, 'var(--warn)', 'Fat']];
  let off = 0; const C = 2 * Math.PI * 40;
  const donut = `<svg viewBox="0 0 100 100" width="130" height="130" style="transform:rotate(-90deg)">${seg.map(([f, c]) => { const el = `<circle cx="50" cy="50" r="40" fill="none" stroke="${c}" stroke-width="16" stroke-dasharray="${f * C} ${C}" stroke-dashoffset="${-off * C}"/>`; off += f; return el; }).join('')}</svg>`;
  const take = reportTake(R, pct);
  const ready = ym < today().slice(0, 7) || +today().slice(8) >= R.dim;
  return `<div class="stack"><div class="row between wrap"><div class="row"><button class="iconbtn" data-act="rmonth" data-n="-1" aria-label="Previous month">‹</button><h2 style="min-width:170px;text-align:center">${monthName(ym)}</h2><button class="iconbtn" data-act="rmonth" data-n="1" ${isCur ? 'disabled' : ''} aria-label="Next month">›</button></div><div class="row noprint"><span class="tag ${ready ? 'ok' : 'warn'}">${ready ? 'Final report' : 'In progress'}</span><button class="btn sm" onclick="window.print()">🖨 Print / save PDF</button></div></div>
    <div class="banner"><div style="font-size:30px">${pct >= 70 ? '🏆' : pct >= 40 ? '💪' : '🌱'}</div><div class="grow"><b>${esc(take.title)}</b><div class="sm muted">${esc(take.text)}</div></div></div>
    <div class="kpis"><div class="card"><div class="kpi">${R.workout}</div><div class="muted sm">workout days</div></div><div class="card"><div class="kpi" style="color:var(--danger)">${R.skippedTotal}</div><div class="muted sm">skipped workout days${R.unlogged ? ` <span class="xs">(${R.unlogged} not logged)</span>` : ''}</div></div><div class="card"><div class="kpi" style="color:#6aa7ff">${R.rest}</div><div class="muted sm">planned rest days</div></div><div class="card"><div class="kpi">${R.best}</div><div class="muted sm">best streak (days)</div></div><div class="card"><div class="kpi">${pct}%</div><div class="muted sm">consistency</div></div></div>
    <div class="grid2" style="grid-template-columns:1fr 1fr"><div class="card"><h3>Workout calendar</h3>${cal}<div class="legend" style="margin-top:12px"><span><i style="background:var(--accent)"></i>Trained</span><span><i style="background:#6aa7ff"></i>Rest</span><span><i style="background:var(--danger)"></i>Skipped</span><span><i style="background:color-mix(in srgb,var(--danger) 35%,var(--panel2))"></i>Not logged</span></div></div>
      <div class="card"><h3>Muscles trained</h3>${mus.length ? mus.map(([m, n]) => `<div class="rbar"><span style="text-transform:capitalize">${m}</span><div class="bar"><i style="width:${n / maxM * 100}%"></i></div><b>${n}</b></div>`).join('') : '<p class="muted sm">No workouts logged this month.</p>'}
      <div class="hr"></div><h3>Per week vs goal${R.goalWeek ? ` (${R.goalWeek})` : ''}</h3>${R.weeks.map((n, i) => `<div class="rbar"><span>Week ${i + 1}</span><div class="bar ${R.goalWeek && n < R.goalWeek ? '' : ''}"><i style="width:${R.goalWeek ? Math.min(100, n / R.goalWeek * 100) : n / 7 * 100}%"></i></div><b>${n}</b></div>`).join('')}</div></div>
    <div class="card"><div class="row between wrap"><h3>What you ate</h3><span class="muted sm">avg ${R.avgCal} kcal / logged day · target ${R.tg.cal}</span></div>${R.calDays.length ? bars : '<p class="muted sm">No meals logged this month.</p>'}
      <div class="row wrap" style="gap:28px;margin-top:14px;align-items:center"><div class="row">${donut}<div class="col" style="gap:6px"><div class="legend" style="flex-direction:column;gap:6px"><span><i style="background:var(--accent)"></i>Protein ${R.avgP} g/day</span><span><i style="background:#6aa7ff"></i>Carbs ${R.avgC} g/day</span><span><i style="background:var(--warn)"></i>Fat ${R.avgF} g/day</span></div></div></div>
      <div class="grow" style="min-width:220px"><div class="row wrap"><span class="tag ${R.junk ? 'bad' : 'ok'}">🍔 ${R.junk} junk item${R.junk === 1 ? '' : 's'}</span><span class="tag warn">${R.over} days over target</span><span class="tag">${R.under} days well under</span></div>
        <p class="sm muted" style="margin-top:10px"><b style="color:var(--fg)">Skipped meals:</b> ${MEALS.map(m => `${m} ${R.mealSkips[m]}`).join(' · ')}</p>
        ${topJ.length ? `<p class="sm muted" style="margin-top:6px"><b style="color:var(--fg)">Junk list:</b> ${topJ.map(([n, c]) => `${esc(n)} ×${c}`).join(', ')}</p>` : ''}
        ${topF.length ? `<p class="sm muted" style="margin-top:6px"><b style="color:var(--fg)">Most eaten:</b> ${topF.map(([n, c]) => `${esc(n)} ×${c}`).join(', ')}</p>` : ''}</div></div></div>
    <div class="card"><h3>Body</h3>${R.weights.length > 1 ? `${lineChart(R.weights, 0)}<p class="sm" style="margin-top:6px">Change this month: <b>${round(R.weights[R.weights.length - 1] - R.weights[0], 1) > 0 ? '+' : ''}${round(R.weights[R.weights.length - 1] - R.weights[0], 1)} kg</b></p>` : '<p class="muted sm">Log your weight on at least two days to see your trend.</p>'}</div></div>`;
}
function reportTake(R, pct) {
  if (!R.days) return { title: 'Nothing here yet', text: 'Log a few days and Dev will summarise your month.' };
  const parts = [];
  parts.push(`You trained ${R.workout} of ${R.days} days${R.skippedTotal ? ` and skipped ${R.skippedTotal}` : ''}.`);
  if (R.junk) parts.push(`${R.junk} junk item${R.junk > 1 ? 's' : ''} sneaked in.`); else if (R.calDays.length) parts.push('Zero junk logged, nice.');
  if (R.avgCal && R.avgCal > R.tg.cal * 1.1) parts.push('You average above your calorie target.'); else if (R.avgCal && R.avgCal < R.tg.cal * .8) parts.push('You average well below your calorie target, fuel your training.');
  const mm = Object.entries(R.muscles).sort((a, b) => b[1] - a[1]);
  if (mm.length > 1) parts.push(`Most trained: ${mm[0][0]}; least: ${mm[mm.length - 1][0]}.`);
  return { title: pct >= 70 ? 'Beast mode month! 🔥' : pct >= 40 ? 'Solid progress, keep it rolling' : 'Room to grow, you got this', text: parts.join(' ') };
}

// ---------- TOGETHER ----------
const EMOJIS = ['😀', '😂', '😍', '🥰', '😘', '😎', '🤗', '😅', '😴', '🥵', '🤩', '😤', '💪', '🔥', '🏋️', '🏃', '🥗', '🍎', '🍗', '🍕', '🍔', '💧', '🏆', '👏', '🙌', '❤️', '💕', '😋', '🤝', '👍', '🎉', '✨', '💯', '🫶', '😈', '🥲', '🍌', '🥚', '🍫', '🫂'];
function viewTogether() {
  const c = S.couple;
  if (!c) return `<div class="grid2" style="grid-template-columns:1fr 1fr"><div class="card"><h2>Start a couple</h2><p class="muted sm" style="margin-bottom:14px">Create a private 4-digit code and share it with your partner.</p><button class="btn pri" data-act="cmake">Create my code</button></div>
    <div class="card"><h2>Join your partner</h2><p class="muted sm" style="margin-bottom:14px">Got a code from your partner? Enter it here.</p><form id="join-form" class="row"><input name="code" inputmode="numeric" pattern="\\d{4}" maxlength="4" placeholder="0000" style="font-size:24px;letter-spacing:.3em;text-align:center" aria-label="4-digit code"><button class="btn pri">Join</button></form><div class="err" id="join-err"></div></div></div>`;
  if (!c.partner) return `<div class="card" style="max-width:520px;margin:auto;text-align:center"><h2>Waiting for your partner…</h2><p class="muted sm">Ask them to open FitPulse, switch to Couple mode, and enter this code.</p><div class="code">${c.code}</div><div class="row" style="justify-content:center"><button class="btn" data-act="copycode">Copy code</button><button class="btn danger" data-act="cleave">Cancel</button></div></div>`;
  const tabs = [['over', 'Overview'], ['h2h', 'Head-to-head'], ['us', 'Us']];
  return `<div class="stack"><div class="row between wrap"><div class="row"><span class="av-sm">${FPX.avatar(S.user, 44)}</span><span class="av-sm" style="margin-left:-14px">${FPX.avatar(S.partner ? { name: c.partner.name, profile: S.partner.profile } : { name: c.partner.name }, 44)}</span><div><h2>You &amp; ${esc(c.partner.name)} 💕</h2><div class="muted sm">Code ${c.code} · you can see each other's days</div></div></div>
    <div class="row wrap"><div class="seg">${tabs.map(([k, n]) => `<button data-act="tt" data-k="${k}" class="${S.tt === k ? 'on' : ''}">${n}</button>`).join('')}</div><button class="btn sm danger" data-act="cleave">Disconnect</button></div></div>
    ${S.tt === 'h2h' ? FPX.h2h() : S.tt === 'us' ? FPX.us() : togetherOverview()}</div>`;
}
function togetherOverview() {
  const c = S.couple;
  return `<div class="grid2" style="grid-template-columns:1fr 1fr"><div class="stack"><div id="streak-card">${streakCard()}</div><div id="partner-card">${partnerCard()}</div>
      <div class="card"><h3>Assign ${esc(c.partner.name)} a workout</h3><p class="muted sm" style="margin-bottom:10px">Pick a muscle and we build a session they can play and log.</p><div class="chips">${Object.keys(GROUPS).map(g => `<button class="chip" data-act="assigngroup" data-g="${g}">${g}</button>`).join('')}</div>
        <div class="hr"></div><h3>Sent</h3><div id="assign-list" class="col" style="gap:6px">${assignList()}</div></div></div>
      <div class="card chat"><h3>Chat</h3><div class="msgs" id="chat-list">${chatHTML()}</div>
        <div class="row wrap" style="gap:6px;margin:8px 0">${['💪 Proud of you!', 'Gym time? 🏋️', 'Drink water 💧', 'Eat something! 🍱'].map(t => `<button class="chip" data-act="quick" data-t="${esc(t)}">${t}</button>`).join('')}</div>
        ${S.emoji ? `<div class="emojis">${EMOJIS.map(e => `<button data-act="emoji" data-e="${e}" aria-label="${e}">${e}</button>`).join('')}</div>` : ''}
        <form id="chat-form" class="row"><button type="button" class="iconbtn" data-act="emojitoggle" aria-label="Emoji" style="font-size:20px">😊</button><input id="chat-in" maxlength="300" placeholder="Say something sweet…" autocomplete="off" class="grow"><button class="btn pri">Send</button></form></div></div>`;
}
function coupleStreak() {
  const P = S.partner; if (!P) return null;
  const good = s => s === 'done' || s === 'rest';
  const ok = d => good(dayStatus(S.logs[d])) && good(dayStatus(P.logs[d]));
  const t = today(); let cur = 0, best = 0, run = 0;
  for (let i = ok(t) ? 0 : 1; i < 120; i++) { if (ok(addDays(t, -i))) cur++; else break; }
  for (let i = 119; i >= 0; i--) { if (ok(addDays(t, -i))) { run++; best = Math.max(best, run); } else if (i > 0) run = 0; }
  const dow = (parse(t).getDay() + 6) % 7, mon = addDays(t, -dow);
  let week = 0; for (let i = 0; i <= dow; i++) { const d = addDays(mon, i); week += didWorkout(S.logs[d]) + didWorkout(P.logs[d]); }
  const days = Array.from({ length: 14 }, (_, i) => addDays(t, i - 13)).map(d => ({ d, a: dayStatus(S.logs[d]), b: dayStatus(P.logs[d]) }));
  return { cur, best, week, days, todayOk: ok(t), meDone: good(dayStatus(S.logs[t])), partnerDone: good(dayStatus(P.logs[t])) };
}
function streakCard() {
  const s = coupleStreak(), c = S.couple; if (!s) return '';
  const goal = (c.goal && c.goal.weekly) || 8, pct = Math.min(100, s.week / goal * 100), name = esc(c.partner.name);
  const dot = x => { const g = v => v === 'done' || v === 'rest', both = x.a === 'done' && x.b === 'done', okd = g(x.a) && g(x.b);
    return `<span title="${fmtDate(x.d)}" style="width:100%;aspect-ratio:1;border-radius:8px;background:${both ? 'var(--accent)' : okd ? 'color-mix(in srgb,var(--accent) 35%,var(--panel2))' : x.d === today() ? 'var(--panel2)' : 'color-mix(in srgb,var(--danger) 30%,var(--panel2))'}"></span>`; };
  let msg = s.todayOk ? 'You both showed up today. Streak safe! 🎉' : s.meDone ? `${name} still needs to train today to keep the streak alive.` : s.partnerDone ? `${name} is done. Your turn to keep the streak alive!` : 'Neither of you has trained yet today. Keep the streak going!';
  return `<div class="card"><div class="row between wrap"><div class="row"><div style="font-size:40px;line-height:1">🔥</div><div><div class="kpi">${s.cur} <span class="muted sm" style="font-weight:500">day${s.cur === 1 ? '' : 's'} together</span></div><div class="muted xs">Best streak: ${s.best} · a day counts when you both train or rest</div></div></div>
    ${s.meDone && !s.partnerDone ? `<button class="btn sm pri" data-act="nudge">👋 Nudge ${name}</button>` : ''}</div>
    <p class="sm" style="margin:12px 0">${msg}</p>
    <div style="display:grid;grid-template-columns:repeat(14,1fr);gap:4px">${s.days.map(dot).join('')}</div>
    <div class="hr"></div><div class="row between"><h3 style="margin:0">Shared weekly goal</h3><div class="stepper"><button data-act="cgw" data-n="-1" aria-label="Lower goal">−</button><b class="sm">${goal}</b><button data-act="cgw" data-n="1" aria-label="Raise goal">+</button></div></div>
    <div class="bar ${s.week >= goal ? '' : ''}" style="margin:10px 0 6px"><i style="width:${pct}%"></i></div><div class="muted xs">${s.week} of ${goal} workouts together this week${s.week >= goal ? ' · goal smashed 🏆' : ''}</div></div>`;
}
function partnerSummary() {
  const P = S.partner; if (!P) return null;
  const t = today(), y = addDays(t, -1), lt = P.logs[t], ly = P.logs[y], hr = new Date().getHours(), al = [];
  const st = dayStatus(lt);
  if (st === 'done') al.push(['ok', '✅', `${P.name} worked out today: ${lt.workouts.map(w => w.name).join(', ') || 'trained'}`]);
  else if (st === 'rest') al.push(['ok', '😴', `${P.name} is on a rest day today`]);
  else if (st === 'skipped') al.push(['bad', '❌', `${P.name} skipped today's workout`]);
  else al.push(['warn', '⏳', `${P.name} has not logged a workout today${hr >= 18 ? ' (it is getting late!)' : ''}`]);
  const sy = dayStatus(ly);
  if (sy === 'skipped' || sy === 'none') al.push(['bad', '🙈', `${P.name} missed yesterday's workout${sy === 'none' ? ' (nothing logged)' : ''}`]);
  [[t, lt, 'today'], [y, ly, 'yesterday']].forEach(([d, l, w]) => {
    if (!l) return; const j = l.meals.filter(m => m.junk);
    if (j.length) al.push(['warn', '🍔', `Unhealthy ${w}: ${j.map(m => m.name).join(', ')}`]);
    MEALS.forEach(m => { if (l.skipped && l.skipped[m]) al.push(['warn', '🍽️', `Skipped ${m} ${w}`]); });
  });
  if (lt && !lt.meals.length && !MEALS.some(m => lt.skipped[m]) && hr >= 14) al.push(['warn', '🍽️', `No food logged by ${P.name} yet today`]);
  const week = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6)).map(d => ({ d, s: dayStatus(P.logs[d]) }));
  const mine = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6)).map(d => ({ d, s: dayStatus(S.logs[d]) }));
  return { al, week, mine, tot: totals(lt), tg: P.goals.calories };
}
function partnerCard() {
  const P = S.partner, c = S.couple; if (!P) return `<div class="card"><p class="muted sm">Loading ${esc(c.partner.name)}'s day…</p></div>`;
  const s = partnerSummary(), strip = arr => `<div class="week">${arr.map(x => `<div class="wd ${x.s === 'done' ? 'done' : x.s === 'rest' ? 'rest' : x.s === 'skipped' || (x.s === 'none' && x.d < today()) ? 'miss' : ''} ${x.d === today() ? 'today' : ''}">${parse(x.d).toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2)}<b>${x.s === 'done' ? '✓' : x.s === 'rest' ? '·' : x.s === 'skipped' || (x.s === 'none' && x.d < today()) ? '✗' : '–'}</b></div>`).join('')}</div>`;
  return `<div class="card"><div class="row between"><h3 style="margin:0">${esc(P.name)}'s day</h3><span class="tag">${round(s.tot.cal)} kcal today</span></div><div class="col" style="gap:8px;margin:12px 0">${s.al.map(([k, i, t]) => `<div class="alert ${k}"><span>${i}</span><span>${esc(t)}</span></div>`).join('')}</div>
    ${FPX.partnerWellness(P)}<div class="row wrap" style="margin:4px 0 12px"><span class="muted xs">Cheer ${esc(P.name)}:</span>${[['👏', 'High five'], ['🔥', 'On fire'], ['💪', 'Strong'], ['❤️', 'Love']].map(([e, n]) => `<button class="chip" data-act="react" data-e="${e}" data-n="${n}">${e} ${n}</button>`).join('')}</div>
    <h3 class="sm muted" style="margin-bottom:6px">${esc(P.name)} · last 7 days</h3>${strip(s.week)}<h3 class="sm muted" style="margin:12px 0 6px">You · last 7 days</h3>${strip(s.mine)}</div>`;
}
function assignList() {
  const mine = S.assigns.filter(a => a.from === S.user.id).slice(-5).reverse();
  return mine.map(a => `<div class="row between sm"><span>${esc(a.title)} <span class="muted">· ${fmtDate(a.date)}</span></span><span class="tag ${a.done ? 'ok' : ''}">${a.done ? 'accepted' : 'sent'}</span></div>`).join('') || '<p class="muted sm">Nothing sent yet.</p>';
}
function chatHTML() {
  return S.msgs.map(m => m.from === 'system' ? `<div class="sys">${esc(m.text)}</div>` : `<div class="bub ${m.from === S.user.id ? 'me' : ''}">${esc(m.text)}<small>${new Date(m.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small></div>`).join('') || '<div class="muted sm" style="margin:auto">No messages yet. Say hi! 👋</div>';
}
function markRead() { const mx = Math.max(0, ...S.msgs.map(m => m.id)); S.readMsg = Math.max(S.readMsg, mx); localStorage.setItem('fp_read_' + S.user.id, S.readMsg); }
async function refreshCouple() {
  try {
    const j = await api('/couple'); S.couple = j.couple;
    if (S.couple && S.couple.partner) { await Promise.all([pullPartner(), pullMsgs(), pullAssigns()]); }
    if (S.view === 'together') liveTogether(true);
  } catch { }
}
async function pullPartner() { try { S.partner = (await api('/partner')).partner; await checkMilestone(); } catch { } }
async function pullExtra() { try { const j = await api('/couple'); if (j.couple && S.couple) { const mine = JSON.stringify(S.couple.extra), theirs = JSON.stringify(j.couple.extra); S.couple.extra = j.couple.extra; S.couple.goal = j.couple.goal; if (mine !== theirs && S.view === 'together' && S.tt !== 'over' && !document.activeElement.matches('input,select')) renderView(); } } catch { } }
async function pullAssigns() { try { S.assigns = (await api('/assignments')).assignments; } catch { } }
async function pullMsgs() {
  const j = await api('/messages?after=' + S.lastMsg); if (!j.messages.length) return false;
  S.msgs.push(...j.messages); S.lastMsg = S.msgs[S.msgs.length - 1].id;
  j.messages.filter(m => m.from === 'system' && m.ms).forEach(m => celebrate(m.ms));
  return true;
}
const MILESTONES = [3, 7, 14, 30, 60, 100, 200, 365];
function celebrate(n) {
  const key = `fp_ms_${S.couple.code}_${n}`; if (localStorage.getItem(key)) return; localStorage.setItem(key, 1);
  const el = document.createElement('div'); el.className = 'confetti';
  el.innerHTML = Array.from({ length: 36 }, (_, i) => `<i style="left:${Math.random() * 100}%;animation-delay:${Math.random() * 1.2}s;font-size:${18 + Math.random() * 18}px">${['🎉', '🔥', '💪', '🏆', '✨', '💕'][i % 6]}</i>`).join('') + `<div class="ms-card"><div style="font-size:54px">🏆</div><h2>${n}-day streak!</h2><p class="muted sm">You and ${esc(S.couple.partner.name)} showed up ${n} days in a row.</p><button class="btn pri" data-act="msclose">Keep it going</button></div>`;
  document.body.appendChild(el); if (dev) { dev.flex(); dev.talk(2500); }
  setTimeout(() => el.classList.add('fade'), 6500); setTimeout(() => el.remove(), 7200);
}
async function checkMilestone() {
  const s = coupleStreak(); if (!s || !S.couple || !S.couple.partner) return;
  const m = MILESTONES.filter(x => x <= s.cur).pop() || 0, done = S.couple.celebrated || 0;
  try {
    if (s.cur < done) { await api('/couple/milestone', 'POST', { value: 0 }); S.couple.celebrated = 0; }
    else if (m > done) { S.couple.celebrated = m; const j = await api('/couple/milestone', 'POST', { value: m }); if (j.fresh) { await pullMsgs(); if (S.view === 'together') liveTogether(true); } }
  } catch { }
}
async function tick() {
  if (!S.user || !S.couple || document.hidden) return; S.tick++;
  try {
    if (!S.couple.partner) { const j = await api('/couple'); if (j.couple && j.couple.partner) { S.couple = j.couple; await refreshCouple(); renderApp(); } if (!j.couple) { S.couple = null; renderApp(); } return; }
    const had = unread(), got = await pullMsgs();
    const na = S.assigns.length;
    if (S.tick % 4 === 0) { await Promise.all([pullPartner(), pullAssigns(), pullExtra()]); }
    if (S.view === 'together') { if (got) markRead(); liveTogether(got); } else if (unread() !== had || S.tick % 4 === 0) { updateBadges(); }
    if (S.view === 'today' && S.assigns.length !== na && !document.activeElement.matches('input,select')) renderView();
  } catch { }
}
function updateBadges() {
  $$('.nav[data-v=together]').forEach(n => { const b = $('.badge', n); if (unread()) { if (b) b.textContent = unread(); else n.insertAdjacentHTML('beforeend', `<span class="badge">${unread()}</span>`); } else if (b) b.remove(); });
  const bl = $('[data-act=bell]'); if (bl) bl.innerHTML = IC.bell + (notes().length ? '<i class="dot"></i>' : '');
}
function liveTogether(msgs) {
  if (!S.couple || !S.couple.partner) { renderView(); return; }
  const pc = $('#partner-card'); if (!pc) { if (S.tt === 'over') renderView(); else updateBadges(); return; }
  pc.innerHTML = partnerCard(); const sc = $('#streak-card'); if (sc) sc.innerHTML = streakCard(); const al = $('#assign-list'); if (al) al.innerHTML = assignList();
  if (msgs) { const l = $('#chat-list'); l.innerHTML = chatHTML(); l.scrollTop = l.scrollHeight; }
  updateBadges();
}
async function sendMsg(text) {
  text = text.trim(); if (!text) return;
  try { const j = await api('/messages', 'POST', { text }); S.msgs.push(j.message); S.lastMsg = j.message.id; markRead(); const l = $('#chat-list'); if (l) { l.innerHTML = chatHTML(); l.scrollTop = l.scrollHeight; } } catch (e) { toast(e.message); }
}
function openAssign(list, title) {
  const P = S.couple.partner;
  const draw = () => { $('#as-list').innerHTML = list.map((x, i) => `<div class="row between meal" style="padding:8px 12px"><span class="sm"><b>${esc(FDx.byId[x.id].name)}</b> <span class="muted">${x.sets} × ${esc(x.reps)}</span></span><button class="muted" data-act="asrm" data-i="${i}" aria-label="Remove">✕</button></div>`).join('') || '<p class="muted sm">Add at least one exercise.</p>'; };
  openModal(`<div class="row between"><h2>Send a workout to ${esc(P.name)}</h2><button class="btn sm ghost" data-act="close">✕</button></div>
    <div class="row wrap" style="margin:14px 0"><div class="field grow"><label>Title</label><input id="as-title" value="${esc(title)}" maxlength="60"></div><div class="field"><label>For day</label><input id="as-date" type="date" value="${today()}" min="${today()}"></div></div>
    <div id="as-list" class="col" style="gap:6px"></div>
    <div class="row" style="margin:10px 0"><select id="as-add" class="grow"><option value="">+ Add exercise…</option>${FDx.EXERCISES.map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join('')}</select></div>
    <div class="field"><label>Note (optional)</label><input id="as-note" maxlength="200" placeholder="You got this! 💪"></div>
    <button class="btn pri" id="as-send" style="margin-top:14px;width:100%">Send to ${esc(P.name)} 💌</button>`,
  { onOpen: m => {
    draw();
    $('#as-add', m).onchange = e => { const x = FDx.byId[e.target.value]; if (x) { list.push({ id: x.id, sets: x.sets, reps: x.reps }); draw(); } e.target.value = ''; };
    m.addEventListener('click', e => { const b = e.target.closest('[data-act=asrm]'); if (b) { list.splice(+b.dataset.i, 1); draw(); } });
    $('#as-send', m).onclick = async () => {
      try { const j = await api('/assignments', 'POST', { title: $('#as-title', m).value, date: $('#as-date', m).value, note: $('#as-note', m).value, exercises: list }); S.assigns.push(j.assignment); closeModal(); toast('Sent! 💌'); if (S.view === 'together') liveTogether(); } catch (e) { toast(e.message); }
    };
  } });
}

// ---------- DEV ----------
function buildDevPanel() {
  const p = $('#dev-panel');
  p.innerHTML = `<div class="dev-top"><div class="dev-stage" id="dev-stage"></div><div class="grow" style="padding-bottom:14px"><h2>Dev</h2><div class="muted sm">Your AI gym buddy</div><div class="row" style="margin-top:8px"><label class="btn sm" style="cursor:pointer">📷 Use my face<input type="file" accept="image/*" id="face-in" hidden></label>${facePhoto() ? '<button class="btn sm ghost" data-act="noface">Reset</button>' : ''}</div></div><button class="iconbtn" data-act="devclose" aria-label="Close" style="align-self:flex-start;margin-top:12px">✕</button></div>
    <div class="dev-log" id="dev-log" aria-live="polite"></div>
    <div class="chips" style="padding:0 12px 8px" id="dev-chips">${['Workout for today', 'Chest day', 'How to squat', 'Legs at home', 'How much protein?', "I'm sore, help"].map(t => `<button class="chip" data-act="devq" data-t="${t}">${t}</button>`).join('')}</div>
    <form class="dev-input" id="dev-form"><input id="dev-in" placeholder="Ask Dev anything…" autocomplete="off" maxlength="500"><button class="btn pri">Send</button></form>`;
  dev = FA.devMount($('#dev-stage'), facePhoto());
  $('#face-in').onchange = e => {
    const f = e.target.files[0]; if (!f) return; const img = new Image(), r = new FileReader();
    r.onload = () => { img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 200; const x = c.getContext('2d'), s = Math.min(img.width, img.height); x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 200, 200); localStorage.setItem('fp_face', c.toDataURL('image/jpeg', .8)); setFab(); buildDevPanel(); $('#dev-panel').classList.add('open'); toast('Dev has your face now 😎'); }; img.src = r.result; };
    r.readAsDataURL(f);
  };
  const log = $('#dev-log');
  if (!S.devMsgs.length) S.devMsgs.push({ role: 'dev', text: `Hey ${S.user.name.split(' ')[0]}! 👋 I'm Dev, your gym buddy. I can plan today's workout, show you animated demos of any exercise, and answer your fitness and nutrition questions. Or just chat. What's up?`, shows: [] });
  S.devMsgs.forEach(m => addDevBubble(m, log));
  $('#dev-form').onsubmit = e => { e.preventDefault(); const i = $('#dev-in'); const t = i.value.trim(); i.value = ''; if (t) devSend(t); };
  $('#dev-panel').classList.toggle('open', S.devOpen);
}
function addDevBubble(m, log = $('#dev-log')) {
  const el = document.createElement('div'); el.className = 'dm ' + (m.role === 'me' ? 'me' : '');
  el.innerHTML = esc(m.text) + (m.shows || []).filter(id => FDx.byId[id]).map(id => { const e = FDx.byId[id]; return `<div class="demo-card"><canvas data-demo="${id}"></canvas><div class="row between" style="margin-top:6px"><b class="sm">${esc(e.name)}</b><span class="row" style="gap:4px"><button class="btn sm" data-act="demo" data-id="${id}">Details</button><button class="btn sm" data-act="addex" data-id="${id}">+ Today</button></span></div></div>`; }).join('');
  log.appendChild(el); $$('canvas[data-demo]', el).forEach(c => FA.mount(c, c.dataset.demo)); log.scrollTop = log.scrollHeight;
}
function openDev() { S.devOpen = true; $('#dev-panel').classList.add('open'); setTimeout(() => { const i = $('#dev-in'); if (i) i.focus(); }, 300); dev.flex(); }
function closeDev() { S.devOpen = false; const p = $('#dev-panel'); if (p) p.classList.remove('open'); }
async function devSend(text) {
  const me = { role: 'me', text }; S.devMsgs.push(me); addDevBubble(me); dev.set('thinking');
  try {
    const j = await api('/dev', 'POST', { message: text, history: S.devMsgs.slice(0, -1).slice(-10).map(m => ({ role: m.role, text: m.text })) });
    const m = { role: 'dev', text: j.text, shows: j.shows || [] }; S.devMsgs.push(m); dev.set(''); addDevBubble(m); dev.talk(Math.min(6000, 700 + j.text.length * 35));
    if (/great|crush|beast|proud|🔥|💪/.test(j.text)) setTimeout(() => dev.flex(), 400);
  } catch (e) { dev.set(''); const m = { role: 'dev', text: 'Oops, I lost my connection for a sec. Try again? 😅', shows: [] }; S.devMsgs.push(m); addDevBubble(m); }
  try { localStorage.setItem('fp_dev_' + S.user.id, JSON.stringify(S.devMsgs.slice(-30))); } catch { }
}

// ---------- events ----------
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-act]'); if (!t || t.tagName === 'INPUT' && t.type === 'checkbox' && e.type !== 'click') return;
  const a = t.dataset.act, d = t.dataset;
  if (!['bell', 'note'].includes(a) && $('#pop') && $('#pop').innerHTML) $('#pop').innerHTML = '';
  switch (a) {
    case 'nav': e.preventDefault(); go(d.v); break;
    case 'logout': logout(); break;
    case 'theme': { const n = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = n; localStorage.setItem('fp_theme', n); break; }
    case 'bell': togglePop(); break;
    case 'note': openNote(+d.i); break;
    case 'close': closeModal(); break;
    case 'mode': {
      if (S.user.mode === d.m) break;
      try { const j = await api('/me', 'PUT', { mode: d.m }); setUser(j); S.view = d.m === 'couple' ? 'together' : (S.view === 'together' ? 'today' : S.view); location.hash = '#/' + S.view; renderApp(); if (d.m === 'couple') refreshCouple(); toast(d.m === 'couple' ? 'Couple mode on 💕' : 'Solo mode'); } catch (x) { toast(x.message); }
      break;
    }
    case 'date': { const n = +d.n; S.date = n === 0 ? today() : addDays(S.date, n); if (S.date > today()) S.date = today(); await ensureLogs(S.date); renderView(); break; }
    case 'goday': S.date = d.d; renderView(); break;
    case 'ex': { const l = getLog(); l.exercise = l.exercise === d.v ? null : d.v; queueSave(); renderView(); break; }
    case 'grp': S.exGroup = d.g; renderView(); break;
    case 'addex': addExercise(d.id); if (d.close) closeModal(); toast('Added to ' + (S.date === today() ? 'today' : fmtDate(S.date)) + ' ✓'); if (S.view === 'today') renderView(); break;
    case 'rmw': getLog().workouts.splice(+d.i, 1); queueSave(); renderView(); break;
    case 'food': S.foodQ = ''; openFood(d.m); break;
    case 'pickfood': { const f = FDx.FOODS[+d.i], l = getLog(); l.meals.push({ id: 'f' + Date.now(), meal: d.m, name: f.name, serving: f.serving, qty: 1, cal: f.cal, p: f.p, c: f.c, f: f.f, junk: !!f.junk }); queueSave(); closeModal(); toast(`${f.name} added${f.junk ? ' (junk, we noted it)' : ''}`); renderView(); break; }
    case 'qty': { const m = getLog().meals[+d.i]; m.qty = Math.max(.5, round((m.qty || 1) + +d.n, 1)); queueSave(); renderView(); break; }
    case 'rmm': getLog().meals.splice(+d.i, 1); queueSave(); renderView(); break;
    case 'skipmeal': { const l = getLog(); l.skipped[d.m] = t.checked; queueSave(); renderView(); break; }
    case 'demo': openExercise(d.id); break;
    case 'doassign': { const a2 = S.assigns.find(x => x.id === d.id); if (!a2) break; a2.exercises.forEach(x => addExercise(x.id, x)); try { await api(`/assignments/${a2.id}/done`, 'POST'); a2.done = true; } catch { } toast('Workout added. Let\'s go! 💪'); renderView(); break; }
    case 'wgroup': S.wk.group = d.g; renderView(); if (d.scroll) $('#plan-top').scrollIntoView({ behavior: 'smooth' }); break;
    case 'wlevel': S.wk.level = d.v; renderView(); break;
    case 'wequip': S.wk.equip = d.v; renderView(); break;
    case 'lgroup': S.libGroup = d.g; renderView(); break;
    case 'addplan': curPlan().forEach(x => addExercise(x.id, x)); toast('Added the whole plan to today ✓'); break;
    case 'assignplan': openAssign(curPlan(), `${S.wk.group} session`); break;
    case 'assign1': { const x = FDx.byId[d.id]; closeModal(); openAssign([{ id: x.id, sets: x.sets, reps: x.reps }], x.name); break; }
    case 'assigngroup': openAssign(FDx.plan(d.g, 'beginner', 'dumbbell', 5), `${d.g} session`); break;
    case 'gtype': S.user.goals.type = d.v; savePrefs(); renderView(); break;
    case 'cgoal': { const c = S.user.goals.custom.find(x => x.id === d.id); c.done = t.checked; savePrefs(); renderView(); break; }
    case 'rmgoal': e.preventDefault(); S.user.goals.custom = S.user.goals.custom.filter(x => x.id !== d.id); savePrefs(); renderView(); break;
    case 'rmonth': { S.rm = addMonth(S.rm, +d.n); S.rmLoaded = null; renderView(); break; }
    case 'cmake': try { const j = await api('/couple/create', 'POST'); S.couple = j.couple; S.user.mode = 'couple'; renderApp(); } catch (x) { toast(x.message); } break;
    case 'cleave': if (confirm('Disconnect from your partner? Chat and assigned workouts will be removed for both of you.')) { try { await api('/couple/leave', 'POST'); S.couple = null; S.partner = null; S.msgs = []; S.lastMsg = 0; S.assigns = []; S.user.mode = 'solo'; S.view = 'today'; renderApp(); } catch (x) { toast(x.message); } } break;
    case 'copycode': navigator.clipboard && navigator.clipboard.writeText(S.couple.code); toast('Code copied'); break;
    case 'emojitoggle': S.emoji = !S.emoji; { const v = $('#chat-in') ? $('#chat-in').value : ''; renderView(); if ($('#chat-in')) $('#chat-in').value = v; } break;
    case 'emoji': { const i = $('#chat-in'); i.value += d.e; i.focus(); break; }
    case 'quick': sendMsg(d.t); break;
    case 'msclose': t.closest('.confetti').remove(); break;
    case 'nudge': sendMsg('🔥 Streak check! Your turn to train today 💪'); toast('Nudge sent'); break;
    case 'cgw': { const w = Math.min(14, Math.max(1, ((S.couple.goal && S.couple.goal.weekly) || 8) + +d.n)); S.couple.goal = { weekly: w }; liveTogether(); try { await api('/couple/goal', 'PUT', { weekly: w }); } catch (x) { toast(x.message); } break; }
    case 'tt': S.tt = d.k; renderView(); break;
    case 'react': sendMsg(`${d.e} ${d.n}! ${d.e}`); toast('Sent ' + d.e); break;
    case 'more': FPX.more(); break;
    case 'dev': S.devOpen ? closeDev() : openDev(); break;
    case 'devclose': closeDev(); break;
    case 'devq': devSend(d.t); break;
    case 'noface': localStorage.removeItem('fp_face'); setFab(); buildDevPanel(); $('#dev-panel').classList.add('open'); break;
    default: if (FPX.acts[a]) FPX.acts[a](t, d, e);
  }
});
document.addEventListener('input', e => {
  const t = e.target, b = t.dataset.bind; if (!b) return;
  if (b === 'w') { const w = getLog().workouts[+t.dataset.i]; w[t.dataset.f] = +t.value || 0; queueSave(); }
  else if (b === 'weight') { getLog().weight = +t.value || null; queueSave(); }
  else if (b === 'p') { S.user.profile[t.dataset.f] = t.tagName === 'SELECT' ? t.value : (+t.value || 0); savePrefs(); }
  else if (b === 'g') { S.user.goals[t.dataset.f] = t.tagName === 'SELECT' ? +t.value : (+t.value || 0); savePrefs(); }
  else if (b === 'name') { S.user.name = t.value; clearTimeout(S._nt); S._nt = setTimeout(() => api('/me', 'PUT', { name: S.user.name }).then(() => toast('Saved ✓')).catch(() => { }), 700); }
});
document.addEventListener('submit', async e => {
  const f = e.target;
  if (f.id === 'custom-ex') { e.preventDefault(); const n = f.n.value.trim(); if (!n) return; const l = getLog(); l.exercise = 'yes'; l.workouts.push({ id: '', name: n, targets: f.t.value ? [f.t.value] : [], sets: 0, reps: 0, weight: 0, minutes: 30 }); queueSave(); renderView(); }
  if (f.id === 'goal-form') { e.preventDefault(); const t = f.t.value.trim(); if (!t) return; S.user.goals.custom.push({ id: 'g' + Date.now(), text: t, done: false }); savePrefs(true); renderView(); }
  if (f.id === 'join-form') { e.preventDefault(); try { const j = await api('/couple/join', 'POST', { code: f.code.value }); S.couple = j.couple; S.user.mode = 'couple'; await refreshCouple(); renderApp(); toast('Connected! 💕'); } catch (x) { $('#join-err').textContent = x.message; } }
  if (f.id === 'chat-form') { e.preventDefault(); const i = $('#chat-in'), v = i.value; i.value = ''; await sendMsg(v); }
});
window.addEventListener('hashchange', () => { const h = location.hash.replace('#/', ''); if (S.user && NAV.some(n => n[0] === h) && h !== S.view && !(h === 'together' && S.user.mode !== 'couple')) go(h); });

FPX.install({ S, $, $$, esc, api, toast, openModal, closeModal, today, addDays, parse, ymd, fmtDate, round, renderView, go, getLog, queueSave, flush, FDx, GROUPS, IC, ic, totals, targets, didWorkout, dayStatus, addExercise, sendMsg, savePrefs, MEALS, lineChart, renderApp, setFab, facePhoto, getDev: () => dev, openExercise, openAssign, curPlan });
boot();
})();
