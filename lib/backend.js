'use strict';
// FitPulse server: zero dependencies. Auth, per-user data, couple mode, chat, Dev (AI gym buddy).
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const FD = require('../public/data.js');

const PORT = +process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const API_KEY = process.env.ANTHROPIC_API_KEY || '';
const MODEL = process.env.DEV_MODEL || 'claude-haiku-5-5';
const NV_KEY = process.env.NVIDIA_API_KEY || '', NV_MODEL = process.env.NVIDIA_MODEL || 'nvidia/llama-3.1-nemotron-ultra-253b-v1';
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch { /* read-only host: Supabase mode is used */ }

// ---------- storage ----------
// Local mode: one JSON file. Hosted mode (SUPABASE_URL + SUPABASE_SERVICE_KEY): rows in Supabase,
// loaded per request into a request-scoped cache and written back (only what changed) before responding.
const { AsyncLocalStorage } = require('async_hooks');
const SB_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, ''), SB_KEY = process.env.SUPABASE_SERVICE_KEY || '';
const REMOTE = !!(SB_URL && SB_KEY);
const als = new AsyncLocalStorage();
let fileDb = { users: {}, sessions: {}, couples: {} };
if (!REMOTE) { try { fileDb = Object.assign(fileDb, JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))); } catch { /* first run */ } }
const db = new Proxy({}, { get: (_, k) => (als.getStore() || { db: fileDb }).db[k] });
let saveTimer = null;
function save() {
  if (REMOTE) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(fileDb));
    fs.renameSync(tmp, DB_FILE);
  }, 120);
}
process.on('SIGINT', () => { if (!REMOTE) { try { fs.writeFileSync(DB_FILE, JSON.stringify(fileDb)); } catch { } } process.exit(0); });

const enc = encodeURIComponent;
async function sb(pathq, { method = 'GET', body, prefer } = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${pathq}`, {
    method, headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!r.ok) throw new Error('Database error ' + r.status);
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
const KINDS = { users: ['fp_users', 'id'], couples: ['fp_couples', 'code'], sessions: ['fp_sessions', 'token'] };
function remember(kind, key, obj) { als.getStore().snap.set(kind + '|' + key, JSON.stringify(obj)); }
async function loadRow(kind, key) {
  if (!REMOTE || !key || db[kind][key]) return db[kind][key];
  const [table, pk] = KINDS[kind];
  const rows = await sb(`${table}?${pk}=eq.${enc(key)}&select=*`);
  if (rows[0]) { const o = kind === 'sessions' ? { uid: rows[0].uid, t: +rows[0].t } : rows[0].data; db[kind][key] = o; remember(kind, key, o); }
  return db[kind][key];
}
const loadUser = id => loadRow('users', id), loadCouple = code => loadRow('couples', code), loadSession = t => loadRow('sessions', t);
async function loadUserByEmail(email) {
  if (REMOTE) {
    const rows = await sb(`fp_users?email=eq.${enc(email)}&select=data`);
    if (rows[0] && !db.users[rows[0].data.id]) { db.users[rows[0].data.id] = rows[0].data; remember('users', rows[0].data.id, rows[0].data); }
  }
  return Object.values(db.users).find(u => u.email === email);
}
async function flush(ctx) {
  const jobs = [];
  for (const kind of Object.keys(KINDS)) {
    const [table, pk] = KINDS[kind];
    for (const [key, obj] of Object.entries(ctx.db[kind])) {
      const s = JSON.stringify(obj);
      if (ctx.snap.get(kind + '|' + key) === s) continue;
      const row = kind === 'users' ? { id: key, email: obj.email, data: obj } : kind === 'couples' ? { code: key, data: obj } : { token: key, uid: obj.uid, t: obj.t };
      jobs.push(sb(table, { method: 'POST', body: row, prefer: 'resolution=merge-duplicates,return=minimal' }));
    }
    for (const sk of ctx.snap.keys()) {
      const [k, key] = sk.split('|');
      if (k === kind && !ctx.db[kind][key]) jobs.push(sb(`${table}?${pk}=eq.${enc(key)}`, { method: 'DELETE', prefer: 'return=minimal' }));
    }
  }
  await Promise.all(jobs);
}

// ---------- helpers ----------
const rid = (n = 8) => crypto.randomBytes(n).toString('hex');
const str = (v, n) => String(v == null ? '' : v).slice(0, n);
const num = (v, max = 100000) => { v = Number(v); return Number.isFinite(v) ? Math.min(Math.max(v, 0), max) : 0; };
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d);
function hash(pw, salt) { return crypto.scryptSync(pw, salt, 64).toString('hex'); }
function send(res, code, obj) {
  const ctx = als.getStore();
  if (ctx) { ctx.pending = [code, obj]; return; } // hosted mode: reply only after data is saved
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > 200000) { reject(new Error('Too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); } catch { reject(new Error('Bad JSON')); } });
  });
}
async function authUser(req) {
  const t = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (REMOTE && t) {
    const s = await loadSession(t);
    const u = s && await loadUser(s.uid);
    const c = u && u.couple && await loadCouple(u.couple);
    if (c) await Promise.all(c.members.filter(Boolean).map(loadUser));
  }
  const s = db.sessions[t];
  return s && db.users[s.uid] ? db.users[s.uid] : null;
}
const attempts = new Map();
function limited(ip) {
  const now = Date.now(), a = (attempts.get(ip) || []).filter(t => now - t < 60000);
  a.push(now); attempts.set(ip, a); return a.length > 12;
}

function cleanLog(l) {
  l = l || {};
  const meals = ['breakfast', 'lunch', 'dinner', 'snack'];
  const sk = l.skipped || {};
  return {
    exercise: ['yes', 'rest', 'skipped'].includes(l.exercise) ? l.exercise : null,
    workouts: (Array.isArray(l.workouts) ? l.workouts : []).slice(0, 40).map(w => ({
      id: str(w.id, 40), name: str(w.name, 60), targets: (Array.isArray(w.targets) ? w.targets : []).slice(0, 8).map(t => str(t, 20)),
      sets: num(w.sets, 100), reps: num(w.reps, 1000), weight: num(w.weight, 1000), minutes: num(w.minutes, 600)
    })),
    meals: (Array.isArray(l.meals) ? l.meals : []).slice(0, 60).map(m => ({
      id: str(m.id, 40), meal: meals.includes(m.meal) ? m.meal : 'snack', name: str(m.name, 60), serving: str(m.serving, 40),
      qty: num(m.qty, 50), cal: num(m.cal, 5000), p: num(m.p, 500), c: num(m.c, 1000), f: num(m.f, 500), junk: !!m.junk
    })),
    skipped: Object.fromEntries(meals.map(m => [m, !!sk[m]])),
    weight: l.weight == null || l.weight === '' ? null : num(l.weight, 500) || null,
    note: str(l.note, 300),
    water: Math.round(num(l.water, 40)), sleep: Math.round(num(l.sleep, 24) * 2) / 2, mood: Math.round(num(l.mood, 5)), energy: Math.round(num(l.energy, 5)),
    steps: Math.round(num(l.steps, 200000)), chal: !!l.chal
  };
}
function cleanProfile(p) {
  p = p || {};
  return {
    height: num(p.height, 260), weight: num(p.weight, 500), age: num(p.age, 120), sex: p.sex === 'female' ? 'female' : 'male',
    activity: ['1.2', '1.375', '1.55', '1.725'].includes(String(p.activity)) ? String(p.activity) : '1.375',
    avatar: str(p.avatar, 8), color: /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '', bio: str(p.bio, 140), motto: str(p.motto, 60),
    fav: str(p.fav, 40), exp: ['beginner', 'intermediate', 'advanced'].includes(p.exp) ? p.exp : 'beginner', city: str(p.city, 40)
  };
}
function cleanGoals(g) {
  g = g || {};
  return {
    type: ['lose', 'maintain', 'gain'].includes(g.type) ? g.type : 'maintain', targetWeight: num(g.targetWeight, 500),
    workoutsPerWeek: Math.min(7, Math.max(0, Math.round(num(g.workoutsPerWeek, 7)))), calories: num(g.calories, 10000), protein: num(g.protein, 500),
    custom: (Array.isArray(g.custom) ? g.custom : []).slice(0, 20).map(c => ({ id: str(c.id, 20), text: str(c.text, 120), done: !!c.done })),
    water: Math.round(num(g.water, 30)) || 8, sleep: num(g.sleep, 14) || 8, steps: Math.round(num(g.steps, 100000)) || 8000,
    plan: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(i => [i, str(g.plan && g.plan[i], 12)]))
  };
}
function me(u) {
  return { id: u.id, name: u.name, email: u.email, created: u.created, mode: u.mode, profile: u.profile, goals: u.goals, seenReports: u.seenReports || [] };
}
function coupleOf(u) { return u.couple && db.couples[u.couple] ? db.couples[u.couple] : null; }
function partnerOf(u) {
  const c = coupleOf(u); if (!c) return null;
  const pid = c.members.find(m => m && m !== u.id);
  return pid ? db.users[pid] : null;
}
function coupleInfo(u) {
  const c = coupleOf(u); if (!c) return null;
  const p = partnerOf(u);
  return { code: c.code, partner: p ? { id: p.id, name: p.name } : null, goal: c.goal || { weekly: 8 }, extra: c.extra || { anniv: '', stake: '', bucket: [] }, created: c.created || 0, celebrated: c.celebrated || 0 };
}
function cleanExtra(x) {
  x = x || {};
  return { anniv: isDate(x.anniv) ? x.anniv : '', stake: str(x.stake, 80), bucket: (Array.isArray(x.bucket) ? x.bucket : []).slice(0, 30).map(b => ({ id: str(b.id, 20), text: str(b.text, 100), done: !!b.done })) };
}

// ---------- Dev (gym buddy brain) ----------
const FAQ = [
  [['protein', 'how much protein'], 'Aim for about 1.6–2.2 g of protein per kg of bodyweight a day if you lift. Spread it over 3–4 meals: eggs, paneer, chicken, dal, curd, tofu, whey. 🍗'],
  [['lose weight', 'fat loss', 'cut', 'lose fat', 'weight loss', 'slim'], 'Fat loss = a modest calorie deficit (300–500 kcal) + strength training + protein + sleep. Aim to lose 0.25–0.75 kg a week; crash diets cost muscle. Keep lifting, walk daily, and log your food so you can see the real numbers. 💪'],
  [['gain muscle', 'bulk', 'build muscle', 'muscle gain', 'get big', 'mass'], 'To build muscle: eat ~250–300 kcal above maintenance, 1.6–2.2 g/kg protein, train each muscle 2×/week with progressive overload (add reps or weight over time), and sleep 7–9 h. Slow and steady beats a dirty bulk. 🏋️'],
  [['sore', 'doms', 'soreness'], 'Soreness (DOMS) is normal after new training. Light movement, protein, water and sleep help. Sharp or joint pain is different: stop and get it checked.'],
  [['rest day', 'rest days', 'how many days', 'how often', 'overtrain'], 'Most people do great with 3–5 sessions a week. Muscles grow while you rest, so schedule at least 1–2 full rest days, and train the same muscle with ~48 h between hard sessions.'],
  [['warm up', 'warmup', 'stretch'], 'Warm up for 5–8 minutes: light cardio, then dynamic moves (arm circles, bodyweight squats, hip hinges) and 1–2 light sets of your first exercise. Save long static stretching for after.'],
  [['sleep', 'recovery', 'recover'], 'Sleep is your best supplement: 7–9 h. Poor sleep wrecks recovery, appetite control and strength. Keep a regular schedule and avoid screens right before bed. 😴'],
  [['water', 'hydrat'], 'A good baseline is ~35 ml per kg of bodyweight a day, more when you sweat. Pale-yellow urine = well hydrated. 💧'],
  [['creatine'], 'Creatine monohydrate (3–5 g a day) is one of the most researched, safe supplements for strength and muscle for healthy adults. Not required though. Check with a doctor if you have kidney issues.'],
  [['supplement', 'pre workout', 'preworkout'], 'Food first. If you want supplements, the evidence-backed short list: protein powder (convenience), creatine, caffeine, vitamin D if deficient. Skip the miracle fat burners.'],
  [['cardio', 'hiit', 'running'], 'Mix 2–3 cardio sessions a week: one or two easy steady ones (zone 2, can hold a conversation) and optionally one HIIT. If muscle is your goal, keep cardio from eating into your recovery.'],
  [['beginner', 'start', 'new to gym', 'first time'], 'Welcome! Start with 3 full-body days a week: a squat or lunge, a push, a pull, a core move. 3 sets of 8–12, leave 2 reps in the tank, and add a little each week. Consistency beats intensity. 🙌'],
  [['reps', 'sets', 'how many reps'], 'For muscle: 6–12 reps per set (up to 15–20 is fine too) taken close to failure, 10–20 hard sets per muscle per week. For strength: 3–6 reps with heavier weight and longer rests.'],
  [['plateau', 'stuck', 'not progressing'], 'Plateau checklist: are you eating enough protein and calories, sleeping, and actually progressing the load/reps? Try a deload week (60% volume), change rep ranges, and track your sessions.'],
  [['motivat', 'lazy', 'cant be bothered', "can't be bothered", 'tired', 'skip'], 'Do the 10-minute rule: start your warm-up and if you still want to quit after 10 minutes, you can. Almost nobody does. Showing up on a bad day is the whole game. 🔥'],
  [['injur', 'pain', 'hurt'], 'I am not a doctor. Sharp pain, swelling, or pain that lingers means stop and see a professional. Meanwhile train around it: injured shoulder, train legs; sore knee, try upper body.'],
  [['calorie', 'calories', 'tdee', 'maintenance'], 'Your maintenance calories are roughly bodyweight (kg) × 30–33 for moderately active people. Set your height, weight, age and goal in Goals and I will calculate a daily target for you.'],
  [['breakfast', 'pre workout meal', 'post workout', 'what to eat'], 'Before training: carbs + a bit of protein 1–2 h earlier (banana + curd, oats, poha with eggs). After: protein + carbs (rice + dal + paneer/chicken, or a shake and a banana). 🍌'],
  [['abs', 'six pack', 'belly'], 'Abs show when body fat is low enough, you cannot spot-reduce. Eat in a slight deficit, lift, walk, and train core 2–3×/week (planks, leg raises, crunches). 🔥'],
  [['couple', 'partner', 'together'], 'Training with a partner boosts consistency. In Couple mode you can see each other\'s days, assign workouts, and send emojis. 💕']
];
const GREET = ['hello', 'hi', 'hey', 'yo', 'sup', 'good morning', 'good evening', 'good afternoon', 'namaste'];

function userContext(u) {
  const logs = u.logs || {}, dates = Object.keys(logs).sort().slice(-7);
  const lines = dates.map(d => {
    const l = logs[d], cal = Math.round((l.meals || []).reduce((s, m) => s + m.cal * (m.qty || 1), 0));
    return `${d}: workout=${l.exercise || 'unlogged'} [${(l.workouts || []).map(w => w.name).join(', ')}], kcal=${cal}`;
  });
  const p = u.profile || {}, g = u.goals || {};
  return `Name: ${u.name}. Height ${p.height || '?'} cm, weight ${p.weight || '?'} kg, age ${p.age || '?'}, goal ${g.type || 'maintain'}, target weight ${g.targetWeight || '?'}, ${g.workoutsPerWeek || '?'} workouts/week, calorie goal ${g.calories || '?'}.\nLast days:\n${lines.join('\n') || 'no logs yet'}`;
}
function history(u) {
  return Object.keys(u.logs || {}).sort().slice(-7).map(d => ({ date: d, targets: [].concat(...((u.logs[d].workouts) || []).map(w => w.targets || [])) }));
}
function planText(group, level, equip) {
  const p = FD.plan(group, level, equip, 5);
  return { text: p.map(x => `• ${FD.byId[x.id].name} — ${x.sets} × ${x.reps}`).join('\n'), shows: p.slice(0, 2).map(x => x.id) };
}
function localBrain(msg, u) {
  const m = msg.toLowerCase().trim();
  const name = u.name.split(' ')[0];
  const level = /advanced|expert/.test(m) ? 'advanced' : /intermediate/.test(m) ? 'intermediate' : 'beginner';
  const equip = /gym|barbell|machine/.test(m) ? 'gym' : /dumbbell/.test(m) ? 'dumbbell' : /no equipment|bodyweight|at home|home/.test(m) ? 'none' : 'gym';
  if (GREET.some(g => m === g || m.startsWith(g + ' ') || m.startsWith(g + ','))) {
    return { text: `Hey ${name}! 👋 Dev here, your gym buddy. Ask me for today's workout, how to do any exercise, or anything about food and recovery.`, shows: [] };
  }
  if (/(what('| i)?s|how|show|teach|demo|explain|form|do a|how to)/.test(m) || FD.findExercise(m)) {
    const e = FD.findExercise(m);
    if (e && !/workout for|plan for/.test(m)) {
      return { text: `${e.name} — hits your ${e.targets.join(', ')}.\n\n${e.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n\nTip: ${e.tips[0]}\nStart with ${e.sets} sets of ${e.reps}.`, shows: [e.id] };
    }
  }
  if (/today|what should i|recommend|suggest|plan me|what workout|best workout|surprise/.test(m) && !Object.keys(FD.GROUPS).some(g => m.includes(g.toLowerCase()))) {
    const g = FD.smartGroup(history(u));
    const p = planText(g, level, equip);
    return { text: `Based on your last week, today is a great day for ${g.toUpperCase()}. 🔥\n\n${p.text}\n\nWatch the first moves below. Ready? Add them from the Workouts tab.`, shows: p.shows };
  }
  const aliases = { arm: 'Arms', bicep: 'Arms', tricep: 'Arms', leg: 'Legs', quad: 'Legs', hamstring: 'Legs', calf: 'Legs', calves: 'Legs', glute: 'Glutes', butt: 'Glutes', ab: 'Core', core: 'Core', chest: 'Chest', pec: 'Chest', back: 'Back', lat: 'Back', shoulder: 'Shoulders', delt: 'Shoulders', cardio: 'Cardio', 'full body': 'Full body', 'whole body': 'Full body' };
  const key = Object.keys(aliases).find(k => new RegExp('\\b' + k).test(m));
  if (key && /(workout|exercise|train|day|routine|plan|target|hit|work)/.test(m)) {
    const g = aliases[key], p = planText(g, level, equip);
    return { text: `Here is a solid ${g.toLowerCase()} session (${level}, ${equip === 'none' ? 'no equipment' : equip}):\n\n${p.text}\n\nRest 60–90 s between sets. Watch the demos below. 👇`, shows: p.shows };
  }
  let best = null, bs = 0;
  for (const [keys, ans] of FAQ) { const s = keys.filter(k => m.includes(k)).length; if (s > bs) { bs = s; best = ans; } }
  if (best) return { text: best, shows: [] };
  if (/thank/.test(m)) return { text: 'Anytime, champ! 💪 Now go lift something.', shows: [] };
  if (/who are you|your name|what are you/.test(m)) return { text: 'I am Dev, your AI gym buddy inside FitPulse. I recommend workouts, show animated demos, answer fitness doubts, and keep you honest. 😎', shows: [] };
  if (/joke/.test(m)) return { text: 'Why did the gym close down? It just didn\'t work out. 😅', shows: [] };
  return { text: `Good question, ${name}. I can build a workout for any muscle (try "chest workout" or "legs at home"), demo any exercise ("how to squat"), or answer food, recovery and training questions. What are you after?`, shows: [] };
}

async function askClaude(u, message, hist) {
  const list = FD.EXERCISES.map(e => `${e.id} (${e.name}: ${e.targets.join('/')})`).join('; ');
  const system = `You are Dev, a friendly, upbeat gym buddy living inside the FitPulse fitness app. Chat casually, motivate, and answer workout, nutrition, recovery and form questions accurately and concisely (usually under 120 words, short paragraphs or bullet points, light emoji). You are not a doctor: for pain, injuries or medical conditions suggest seeing a professional.
When you recommend or explain an exercise from this library, append a tag [[show:EXERCISE_ID]] (max 3 per reply) and the app will play an animated demo. Only use these ids: ${list}.
Never invent ids. If asked for today's workout, use the user's data to choose muscle groups that are rested.
User data:\n${userContext(u)}`;
  const msgs = [];
  for (const h of hist.slice(-10)) {
    const role = h.role === 'dev' ? 'assistant' : 'user', text = str(h.text, 1500);
    if (!text) continue;
    if (msgs.length && msgs[msgs.length - 1].role === role) msgs[msgs.length - 1].content += '\n' + text; else msgs.push({ role, content: text });
  }
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  if (msgs.length && msgs[msgs.length - 1].role === 'user') msgs[msgs.length - 1].content += '\n' + message; else msgs.push({ role: 'user', content: message });
  if (NV_KEY) { // NVIDIA NIM (OpenAI-compatible)
    const r = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + NV_KEY }, signal: AbortSignal.timeout(40000),
      body: JSON.stringify({ model: NV_MODEL, messages: [{ role: 'system', content: system }, ...msgs], max_tokens: 700, temperature: 0.6, stream: false })
    });
    const j = await r.json();
    if (!r.ok) throw new Error((j.detail || (j.error && j.error.message) || 'NVIDIA API error ' + r.status));
    return String(j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  }
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODEL, max_tokens: 700, system, messages: msgs })
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error && j.error.message || 'API error');
  return (j.content || []).map(c => c.text || '').join('');
}

// ---------- API ----------
async function api(req, res, url) {
  const p = url.pathname, method = req.method;
  const ip = req.socket.remoteAddress || '';

  if (p === '/api/auth/signup' && method === 'POST') {
    if (limited(ip)) return send(res, 429, { error: 'Too many attempts, wait a minute.' });
    const b = await readBody(req);
    const email = str(b.email, 120).trim().toLowerCase(), name = str(b.name, 40).trim(), pw = str(b.password, 200);
    if (!/^\S+@\S+\.\S+$/.test(email)) return send(res, 400, { error: 'Enter a valid email.' });
    if (!name) return send(res, 400, { error: 'Enter your name.' });
    if (pw.length < 6) return send(res, 400, { error: 'Password must be at least 6 characters.' });
    if (await loadUserByEmail(email)) return send(res, 409, { error: 'That email is already registered.' });
    const salt = rid(16), id = rid();
    db.users[id] = {
      id, name, email, salt, pw: hash(pw, salt), created: Date.now(), mode: 'solo', couple: null, logs: {}, seenReports: [],
      profile: cleanProfile({}), goals: cleanGoals({})
    };
    const token = rid(24); db.sessions[token] = { uid: id, t: Date.now() }; save();
    return send(res, 200, { token, user: me(db.users[id]), couple: null });
  }
  if (p === '/api/auth/login' && method === 'POST') {
    if (limited(ip)) return send(res, 429, { error: 'Too many attempts, wait a minute.' });
    const b = await readBody(req);
    const email = str(b.email, 120).trim().toLowerCase();
    const u = await loadUserByEmail(email);
    if (!u || !crypto.timingSafeEqual(Buffer.from(hash(str(b.password, 200), u.salt), 'hex'), Buffer.from(u.pw, 'hex'))) return send(res, 401, { error: 'Wrong email or password.' });
    const token = rid(24); db.sessions[token] = { uid: u.id, t: Date.now() }; save();
    return send(res, 200, { token, user: me(u), couple: coupleInfo(u) });
  }

  const u = await authUser(req);
  if (!u) return send(res, 401, { error: 'Please log in.' });

  if (p === '/api/auth/logout' && method === 'POST') { delete db.sessions[(req.headers.authorization || '').replace(/^Bearer /, '')]; save(); return send(res, 200, { ok: true }); }
  if (p === '/api/state' && method === 'GET') return send(res, 200, { user: me(u), couple: coupleInfo(u) });
  if (p === '/api/me' && method === 'PUT') {
    const b = await readBody(req);
    if (b.name !== undefined) u.name = str(b.name, 40).trim() || u.name;
    if (b.profile) u.profile = cleanProfile(b.profile);
    if (b.goals) u.goals = cleanGoals(b.goals);
    if (b.mode) u.mode = b.mode === 'couple' ? 'couple' : 'solo';
    if (Array.isArray(b.seenReports)) u.seenReports = b.seenReports.slice(-60).map(x => str(x, 7));
    save(); return send(res, 200, { user: me(u), couple: coupleInfo(u) });
  }

  if (p === '/api/logs' && method === 'GET') {
    const from = url.searchParams.get('from'), to = url.searchParams.get('to');
    if (!isDate(from) || !isDate(to)) return send(res, 400, { error: 'Bad range' });
    return send(res, 200, { logs: Object.fromEntries(Object.entries(u.logs).filter(([d]) => d >= from && d <= to)) });
  }
  let m = p.match(/^\/api\/logs\/(\d{4}-\d{2}-\d{2})$/);
  if (m && method === 'PUT') {
    const b = await readBody(req);
    u.logs[m[1]] = cleanLog(b);
    if (u.logs[m[1]].weight) u.profile.weight = u.logs[m[1]].weight;
    save(); return send(res, 200, { ok: true });
  }

  // couple
  if (p === '/api/couple' && method === 'GET') return send(res, 200, { couple: coupleInfo(u) });
  if (p === '/api/couple/create' && method === 'POST') {
    if (u.couple && db.couples[u.couple]) return send(res, 200, { couple: coupleInfo(u) });
    let code; do { code = String(1000 + Math.floor(Math.random() * 9000)); await loadCouple(code); } while (db.couples[code]);
    db.couples[code] = { code, members: [u.id, null], messages: [], assignments: [], seq: 0, created: Date.now() };
    u.couple = code; u.mode = 'couple'; save(); return send(res, 200, { couple: coupleInfo(u) });
  }
  if (p === '/api/couple/join' && method === 'POST') {
    const b = await readBody(req), code = str(b.code, 4).trim();
    if (limited(ip + 'j')) return send(res, 429, { error: 'Too many tries, wait a minute.' });
    if (u.couple && db.couples[u.couple]) return send(res, 400, { error: 'Leave your current couple first.' });
    const c = /^\d{4}$/.test(code) ? await loadCouple(code) : null;
    if (c) await Promise.all(c.members.filter(Boolean).map(loadUser));
    if (!/^\d{4}$/.test(code) || !c) return send(res, 404, { error: 'No couple with that code.' });
    if (c.members[0] === u.id) return send(res, 400, { error: 'That is your own code.' });
    if (c.members[1]) return send(res, 400, { error: 'That code is already connected.' });
    c.members[1] = u.id; u.couple = code; u.mode = 'couple'; save();
    return send(res, 200, { couple: coupleInfo(u) });
  }
  if (p === '/api/couple/leave' && method === 'POST') {
    const c = coupleOf(u);
    if (c) { c.members.forEach(id => { if (id && db.users[id]) { db.users[id].couple = null; db.users[id].mode = 'solo'; } }); delete db.couples[c.code]; }
    u.couple = null; u.mode = 'solo'; save(); return send(res, 200, { couple: null });
  }
  const c = coupleOf(u), partner = partnerOf(u);
  if (p === '/api/couple/goal' && method === 'PUT') {
    if (!c || !partner) return send(res, 400, { error: 'Connect with your partner first.' });
    const b = await readBody(req);
    c.goal = { weekly: Math.min(14, Math.max(1, Math.round(num(b.weekly, 14)))) }; save();
    return send(res, 200, { couple: coupleInfo(u) });
  }
  if (p === '/api/couple/extra' && method === 'PUT') {
    if (!c || !partner) return send(res, 400, { error: 'Connect with your partner first.' });
    c.extra = cleanExtra(await readBody(req)); save();
    return send(res, 200, { couple: coupleInfo(u) });
  }
  if (p === '/api/couple/milestone' && method === 'POST') {
    if (!c || !partner) return send(res, 400, { error: 'Connect with your partner first.' });
    const b = await readBody(req), v = Math.round(num(b.value, 1000));
    if (v === 0) { c.celebrated = 0; save(); return send(res, 200, { fresh: false }); }
    if (![3, 7, 14, 30, 60, 100, 200, 365].includes(v) || v <= (c.celebrated || 0)) return send(res, 200, { fresh: false });
    c.celebrated = v;
    c.messages.push({ id: ++c.seq, from: 'system', ms: v, text: `🏆 ${v}-day couple streak! ${u.name} and ${partner.name} are on fire 🔥`, t: Date.now() });
    save(); return send(res, 200, { fresh: true });
  }
  if (p === '/api/partner' && method === 'GET') {
    if (!partner) return send(res, 200, { partner: null });
    const keys = Object.keys(partner.logs).sort().slice(-370);
    const pp = partner.profile;
    return send(res, 200, {
      partner: { id: partner.id, name: partner.name, created: partner.created, profile: { avatar: pp.avatar, color: pp.color, bio: pp.bio, motto: pp.motto, fav: pp.fav, exp: pp.exp, city: pp.city, height: pp.height, weight: pp.weight, age: pp.age },
        goals: { type: partner.goals.type, workoutsPerWeek: partner.goals.workoutsPerWeek, calories: partner.goals.calories, protein: partner.goals.protein, targetWeight: partner.goals.targetWeight, water: partner.goals.water, sleep: partner.goals.sleep, steps: partner.goals.steps }, logs: Object.fromEntries(keys.map(k => [k, partner.logs[k]])) }
    });
  }
  if (p === '/api/messages' && method === 'GET') {
    if (!c) return send(res, 200, { messages: [] });
    const after = +url.searchParams.get('after') || 0;
    return send(res, 200, { messages: c.messages.filter(x => x.id > after) });
  }
  if (p === '/api/messages' && method === 'POST') {
    if (!c || !partner) return send(res, 400, { error: 'Connect with your partner first.' });
    const b = await readBody(req), text = str(b.text, 300).trim();
    if (!text) return send(res, 400, { error: 'Empty message' });
    const msg = { id: ++c.seq, from: u.id, text, t: Date.now() };
    c.messages.push(msg); if (c.messages.length > 500) c.messages.shift(); save();
    return send(res, 200, { message: msg });
  }
  if (p === '/api/assignments' && method === 'GET') return send(res, 200, { assignments: c ? c.assignments.slice(-60) : [] });
  if (p === '/api/assignments' && method === 'POST') {
    if (!c || !partner) return send(res, 400, { error: 'Connect with your partner first.' });
    const b = await readBody(req);
    if (!isDate(b.date)) return send(res, 400, { error: 'Pick a date.' });
    const exercises = (Array.isArray(b.exercises) ? b.exercises : []).filter(x => FD.byId[x.id]).slice(0, 10).map(x => ({ id: x.id, sets: num(x.sets, 20), reps: str(x.reps, 20) }));
    if (!exercises.length) return send(res, 400, { error: 'Add at least one exercise.' });
    const a = { id: rid(4), from: u.id, to: partner.id, date: b.date, title: str(b.title, 60) || 'Workout for you', exercises, note: str(b.note, 200), done: false, t: Date.now() };
    c.assignments.push(a); if (c.assignments.length > 200) c.assignments.shift(); save();
    return send(res, 200, { assignment: a });
  }
  m = p.match(/^\/api\/assignments\/(\w+)\/done$/);
  if (m && method === 'POST') {
    const a = c && c.assignments.find(x => x.id === m[1] && x.to === u.id);
    if (!a) return send(res, 404, { error: 'Not found' });
    a.done = true; save(); return send(res, 200, { assignment: a });
  }

  // Dev
  if (p === '/api/dev' && method === 'POST') {
    const b = await readBody(req), message = str(b.message, 1000).trim();
    if (!message) return send(res, 400, { error: 'Say something!' });
    let out = null, ai = false;
    if (NV_KEY || API_KEY) {
      try {
        const raw = await askClaude(u, message, Array.isArray(b.history) ? b.history : []);
        const shows = [...raw.matchAll(/\[\[show:([\w-]+)\]\]/g)].map(x => x[1]).filter(id => FD.byId[id]).slice(0, 3);
        out = { text: raw.replace(/\[\[show:[\w-]+\]\]/g, '').trim(), shows: [...new Set(shows)] }; ai = true;
      } catch (e) { console.error('Dev AI error:', e.message); }
    }
    if (!out) out = localBrain(message, u);
    return send(res, 200, Object.assign(out, { ai }));
  }
  return send(res, 404, { error: 'Not found' });
}

// ---------- static ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
const PUB = path.join(__dirname, '..', 'public');
function serve(req, res, url) {
  let f = decodeURIComponent(url.pathname); if (f === '/') f = '/index.html';
  const full = path.normalize(path.join(PUB, f));
  if (!full.startsWith(PUB)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(full, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api' && url.searchParams.has('__p')) { // Vercel rewrite passes the original path as __p
    url.pathname = '/api/' + url.searchParams.get('__p'); url.searchParams.delete('__p');
  }
  try {
    if (!url.pathname.startsWith('/api/')) return serve(req, res, url);
    if (!REMOTE) return await api(req, res, url);
    const ctx = { db: { users: {}, sessions: {}, couples: {} }, snap: new Map(), pending: null };
    await als.run(ctx, async () => { await api(req, res, url); await flush(ctx); });
    const [code, obj] = ctx.pending || [500, { error: 'No response' }];
    send(res, code, obj);
  } catch (e) {
    console.error(e.message);
    if (!res.headersSent) send(res, 400, { error: e.message || 'Bad request' });
  }
}
module.exports = handle;
if (require.main === module) {
  http.createServer(handle).listen(PORT, () => console.log(`FitPulse running at http://localhost:${PORT}  (storage: ${REMOTE ? 'Supabase' : 'local file'}, Dev AI: ${API_KEY ? 'Claude (' + MODEL + ')' : 'built-in brain'})`));
}
