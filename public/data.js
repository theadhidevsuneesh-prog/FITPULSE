/* FitPulse shared data: exercises (with animation poses), foods, planners. Works in browser (window.FD) and Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FD = factory();
})(this, function () {
  const GROUPS = {
    Chest: ['chest'], Back: ['back'], Shoulders: ['shoulders'], Arms: ['biceps', 'triceps'],
    Legs: ['quads', 'hamstrings', 'calves'], Glutes: ['glutes'], Core: ['core'], Cardio: ['cardio'], 'Full body': []
  };
  const LEVELS = ['beginner', 'intermediate', 'advanced'];
  const EQUIP_RANK = { none: 0, dumbbell: 1, gym: 2 };

  // Pose fields (world coords, x forward, y up, ground y=0, figure ~237 tall):
  // h hip [x,y]; t torso lean deg (0 = upright, + = forward); H/H2 hand target (IK) or A/A2 arm angles (FK);
  // F/F2 ankle target; fa/fa2 foot angle; hd head tilt.
  const EX = [
    {
      id: 'pushup', name: 'Push-Up', alias: ['push up', 'pushups', 'press up'], targets: ['chest', 'triceps', 'shoulders', 'core'],
      equip: 'none', level: 'beginner', type: 'strength', c: 1, sets: 3, reps: '10–15', arm: 'ik', view: [-78, -10, 190], dur: 1.0,
      steps: ['Hands slightly wider than shoulders, body in one straight line from head to heels.', 'Lower your chest until it is a fist-width from the floor, elbows ~45° from your body.', 'Press the floor away and fully extend your arms.'],
      tips: ['Squeeze glutes and brace your core so hips never sag.', 'Too hard? Put your knees down or your hands on a bench.'],
      seq: [{ h: [-84.3, 56.5], t: 69.5, F: [-187, 18], fa: -80, H: [6, 2], hd: 15 }, { h: [-77.2, 24.6], t: 86.6, F: [-187, 18], fa: -80, H: [6, 2], hd: 15 }]
    },
    {
      id: 'bench-press', name: 'Barbell Bench Press', alias: ['bench', 'chest press', 'benchpress'], targets: ['chest', 'triceps', 'shoulders'],
      equip: 'gym', level: 'intermediate', type: 'strength', c: 1, sets: 4, reps: '6–10', arm: 'ik', weight: 'bb', view: [-20, -10, 200], dur: 1.3,
      props: [{ k: 'bench', x1: -125, x2: 70, h: 42 }],
      steps: ['Lie on the bench, eyes under the bar, feet planted, shoulder blades pinched together.', 'Lower the bar under control to your mid-chest.', 'Drive the bar up until your arms are locked out.'],
      tips: ['Keep wrists stacked over elbows.', 'Use a spotter or safety pins when going heavy.'],
      seq: [{ h: [15, 52], t: -90, F: [62, 8], H: [-72, 138] }, { h: [15, 52], t: -90, F: [62, 8], H: [-72, 74] }]
    },
    {
      id: 'pullup', name: 'Pull-Up', alias: ['pull up', 'pullups', 'chin up', 'chinup'], targets: ['back', 'biceps', 'core'],
      equip: 'gym', level: 'intermediate', type: 'strength', c: 1, sets: 3, reps: '5–10', arm: 'ik', view: [0, -14, 345], dur: 1.3,
      props: [{ k: 'bar', y: 298, x1: -60, x2: 60 }],
      steps: ['Hang from the bar with an overhand grip a little wider than shoulders.', 'Pull your elbows down toward your ribs until your chin clears the bar.', 'Lower slowly to a full hang.'],
      tips: ['Start the pull by depressing your shoulder blades.', 'No bar? Do inverted rows under a sturdy table.'],
      seq: [{ h: [0, 122], t: 0, H: [6, 298], F: [-8, 22] }, { h: [0, 196], t: 0, H: [6, 298], F: [-8, 96] }]
    },
    {
      id: 'bent-row', name: 'Dumbbell Bent-Over Row', alias: ['row', 'dumbbell row', 'bent over row'], targets: ['back', 'biceps'],
      equip: 'dumbbell', level: 'beginner', type: 'strength', c: 1, sets: 3, reps: '10–12', arm: 'ik', weight: 'db', dur: 1.1,
      steps: ['Hinge at the hips with a flat back, dumbbells hanging below your shoulders.', 'Row the weights toward your lower ribs, squeezing your shoulder blades.', 'Lower with control.'],
      tips: ['Keep your neck neutral, look at the floor.', 'Do not jerk the weight with your lower back.'],
      seq: [{ h: [-42, 96], t: 74, F: [0, 8], H: [44, 34] }, { h: [-42, 96], t: 74, F: [0, 8], H: [10, 105] }]
    },
    {
      id: 'superman', name: 'Superman', alias: ['back extension', 'superman hold'], targets: ['back', 'glutes', 'hamstrings'],
      equip: 'none', level: 'beginner', type: 'strength', sets: 3, reps: '12', arm: 'ik', view: [5, -10, 176], dur: 1.2,
      steps: ['Lie face down, arms stretched forward.', 'Lift arms, chest and legs off the floor at the same time.', 'Hold 2 seconds, then lower slowly.'],
      tips: ['Look at the floor to keep your neck long.'],
      seq: [{ h: [0, 10], t: 90, H: [176, 10], F: [-108, 10], fa: 190 }, { h: [0, 16], t: 82, H: [170, 48], F: [-106, 38], fa: 190 }]
    },
    {
      id: 'shoulder-press', name: 'Dumbbell Shoulder Press', alias: ['overhead press', 'military press', 'shoulder press', 'ohp'], targets: ['shoulders', 'triceps', 'core'],
      equip: 'dumbbell', level: 'beginner', type: 'strength', c: 1, sets: 3, reps: '8–12', arm: 'ik', weight: 'db', view: [0, -14, 320], dur: 1.2,
      steps: ['Stand tall, dumbbells at shoulder height, core tight.', 'Press straight overhead until arms are fully extended.', 'Lower back to your shoulders with control.'],
      tips: ['Do not arch your lower back, squeeze your glutes.'],
      seq: [{ h: [0, 117], t: 0, H: [20, 214], F: [0, 8] }, { h: [0, 117], t: 0, H: [8, 292], F: [0, 8] }]
    },
    {
      id: 'front-raise', name: 'Dumbbell Front Raise', alias: ['lateral raise', 'side raise', 'raises'], targets: ['shoulders'],
      equip: 'dumbbell', level: 'beginner', type: 'strength', sets: 3, reps: '12–15', arm: 'fk', weight: 'db', dur: 1.2,
      steps: ['Stand with dumbbells at your thighs.', 'Raise both arms to shoulder height, slight elbow bend.', 'Lower slowly, no swinging.'],
      tips: ['Go lighter than you think; the delts fatigue fast.'],
      seq: [{ A: [4, 4] }, { A: [88, 88] }]
    },
    {
      id: 'bicep-curl', name: 'Dumbbell Bicep Curl', alias: ['curl', 'curls', 'biceps curl', 'arm curl'], targets: ['biceps'],
      equip: 'dumbbell', level: 'beginner', type: 'strength', sets: 3, reps: '10–12', arm: 'fk', weight: 'db', dur: 1.1,
      steps: ['Stand tall, elbows pinned to your sides.', 'Curl the weights up, squeezing your biceps at the top.', 'Lower for a slow 3-count.'],
      tips: ['Do not swing your torso, keep the elbows still.'],
      seq: [{ A: [3, 3] }, { A: [10, 150] }]
    },
    {
      id: 'tricep-extension', name: 'Overhead Tricep Extension', alias: ['tricep extension', 'triceps extension', 'skull'], targets: ['triceps'],
      equip: 'dumbbell', level: 'beginner', type: 'strength', sets: 3, reps: '10–12', arm: 'fk', weight: 'db', view: [0, -14, 320], dur: 1.2,
      steps: ['Hold one dumbbell overhead with both hands.', 'Bend your elbows to lower it behind your head.', 'Extend back up without flaring the elbows.'],
      tips: ['Keep your upper arms close to your ears.'],
      seq: [{ A: [176, 178] }, { A: [176, 340] }]
    },
    {
      id: 'tricep-dips', name: 'Bench Tricep Dips', alias: ['dips', 'dip', 'tricep dip'], targets: ['triceps', 'chest', 'shoulders'],
      equip: 'none', level: 'beginner', type: 'strength', sets: 3, reps: '10–15', arm: 'ik', view: [-35, -10, 200], dur: 1.1,
      props: [{ k: 'bench', x1: -140, x2: -60, h: 45 }],
      steps: ['Sit on a bench edge, hands beside your hips, slide your butt off.', 'Bend your elbows to about 90°.', 'Press up until your arms are straight.'],
      tips: ['Keep your back close to the bench.', 'Bend your knees to make it easier.'],
      seq: [{ h: [-58, 43], t: -2, H: [-66, 45], F: [45, 10] }, { h: [-58, 10], t: -2, H: [-66, 45], F: [45, 10] }]
    },
    {
      id: 'squat', name: 'Bodyweight Squat', alias: ['squats', 'air squat', 'bodyweight squat', 'goblet squat'], targets: ['quads', 'glutes', 'hamstrings'],
      equip: 'none', level: 'beginner', type: 'strength', c: 1, sets: 3, reps: '12–20', arm: 'ik', dur: 1.2,
      steps: ['Feet shoulder-width, toes slightly out, chest proud.', 'Sit your hips back and down until thighs are parallel.', 'Drive through your whole foot to stand up.'],
      tips: ['Knees track over your toes.', 'Hold a dumbbell at your chest to progress.'],
      seq: [{ h: [0, 117], t: 2, H: [70, 198], F: [0, 8] }, { h: [-28, 62], t: 38, H: [72, 168], F: [0, 8] }]
    },
    {
      id: 'lunge', name: 'Alternating Lunge', alias: ['lunges', 'forward lunge', 'split squat'], targets: ['quads', 'glutes', 'hamstrings'],
      equip: 'none', level: 'beginner', type: 'strength', c: 1, sets: 3, reps: '10 / leg', arm: 'ik', dur: 1.2,
      steps: ['Step forward with a long stride.', 'Drop your back knee toward the floor, front shin vertical.', 'Push off the front foot to return.'],
      tips: ['Keep your torso tall, core braced.'],
      seq: [{ h: [0, 117], t: 0, H: [8, 128], F: [0, 8], F2: [0, 8] }, { h: [0, 66], t: 0, H: [8, 78], F: [42, 8], F2: [-46, 18], fa2: -70 }]
    },
    {
      id: 'glute-bridge', name: 'Glute Bridge', alias: ['hip thrust', 'bridge', 'bridges'], targets: ['glutes', 'hamstrings', 'core'],
      equip: 'none', level: 'beginner', type: 'strength', sets: 3, reps: '15', arm: 'ik', view: [-25, -10, 150], dur: 1.2,
      steps: ['Lie on your back, knees bent, feet flat.', 'Drive through your heels and lift your hips until shoulders-to-knees is a straight line.', 'Squeeze your glutes for a second, lower slowly.'],
      tips: ['Tuck your ribs down to avoid over-arching.'],
      seq: [{ h: [10, 12], t: -90, F: [60, 8], H: [-20, 6] }, { h: [10, 58], t: -118, F: [60, 8], H: [-18, 6] }]
    },
    {
      id: 'calf-raise', name: 'Standing Calf Raise', alias: ['calf raises', 'calves', 'calf'], targets: ['calves'],
      equip: 'none', level: 'beginner', type: 'strength', sets: 3, reps: '15–20', arm: 'fk', dur: 1.0,
      steps: ['Stand tall, feet hip-width.', 'Rise onto your toes as high as you can.', 'Pause, then lower slowly past the starting height if on a step.'],
      tips: ['Hold something for balance and go slow.'],
      seq: [{ h: [0, 117], t: 0, F: [0, 8], A: [3, 3] }, { h: [0, 128], t: 0, F: [0, 19], fa: -80, A: [3, 3] }]
    },
    {
      id: 'deadlift', name: 'Barbell Deadlift', alias: ['deadlifts', 'romanian deadlift', 'rdl', 'dead lift'], targets: ['hamstrings', 'glutes', 'back', 'core'],
      equip: 'gym', level: 'advanced', type: 'strength', c: 1, sets: 4, reps: '5–8', arm: 'ik', weight: 'bb', dur: 1.5,
      steps: ['Bar over mid-foot, hinge down and grip just outside your legs.', 'Brace, flatten your back, and push the floor away.', 'Lock out hips and knees together, then lower the bar along your legs.'],
      tips: ['Keep the bar dragging against your legs.', 'Never round your lower back; start light.'],
      seq: [{ h: [-50, 70], t: 62, H: [30, 26], F: [0, 8] }, { h: [2, 117], t: 0, H: [16, 126], F: [0, 8] }]
    },
    {
      id: 'jump-squat', name: 'Jump Squat', alias: ['squat jump', 'jump squats'], targets: ['quads', 'glutes', 'calves', 'cardio'],
      equip: 'none', level: 'intermediate', type: 'cardio', c: 1, sets: 3, reps: '12', arm: 'ik', view: [0, -14, 340], dur: 0.55,
      steps: ['Squat down with your chest up.', 'Explode upward, arms swinging overhead.', 'Land softly and flow straight into the next rep.'],
      tips: ['Land with bent knees, quiet feet.'],
      seq: [{ h: [-28, 62], t: 38, H: [85, 135], F: [0, 8] }, { h: [0, 150], t: 0, H: [14, 320], F: [0, 40], fa: -60 }]
    },
    {
      id: 'plank', name: 'Forearm Plank', alias: ['planks', 'plank hold'], targets: ['core', 'shoulders'],
      equip: 'none', level: 'beginner', type: 'core', sets: 3, reps: '30–60 s', arm: 'ik', view: [-78, -10, 190], dur: 1.6,
      steps: ['Elbows under shoulders, forearms on the floor.', 'Squeeze glutes and abs so you form a straight line.', 'Breathe steadily and hold.'],
      tips: ['If your hips sag or pike, stop the set.'],
      seq: [{ h: [-88.6, 36.7], t: 80.2, H: [40, 6], F: [-197, 18], fa: -80 }, { h: [-88.6, 34.5], t: 80.8, H: [40, 6], F: [-197, 18], fa: -80 }]
    },
    {
      id: 'crunch', name: 'Crunch', alias: ['crunches', 'abs', 'ab crunch', 'sit up', 'situp'], targets: ['core'],
      equip: 'none', level: 'beginner', type: 'core', sets: 3, reps: '15–20', arm: 'ik', view: [-40, -10, 150], dur: 1.0,
      steps: ['Lie on your back, knees bent, hands behind your head.', 'Curl your ribs toward your hips, lifting only your shoulder blades.', 'Lower slowly.'],
      tips: ['Do not pull on your neck.'],
      seq: [{ h: [10, 10], t: -90, H: [-94, 24], F: [58, 8] }, { h: [10, 10], t: -68, H: [-84, 62], F: [58, 8] }]
    },
    {
      id: 'leg-raise', name: 'Lying Leg Raise', alias: ['leg raises', 'leg raise'], targets: ['core'],
      equip: 'none', level: 'intermediate', type: 'core', sets: 3, reps: '10–15', arm: 'ik', view: [5, -10, 176], dur: 1.3,
      steps: ['Lie flat, hands under your hips, lower back pressed down.', 'Raise straight legs to vertical.', 'Lower slowly without letting your back arch.'],
      tips: ['Bend your knees to regress.'],
      seq: [{ h: [0, 10], t: -90, H: [-8, 6], F: [108, 24] }, { h: [0, 10], t: -90, H: [-8, 6], F: [6, 118] }]
    },
    {
      id: 'mountain-climber', name: 'Mountain Climber', alias: ['mountain climbers', 'climbers'], targets: ['core', 'cardio', 'shoulders'],
      equip: 'none', level: 'intermediate', type: 'cardio', sets: 3, reps: '30–45 s', arm: 'ik', view: [-78, -10, 190], dur: 0.4,
      steps: ['Start in a high plank.', 'Drive one knee toward your chest, then switch quickly.', 'Keep hips low and core tight.'],
      tips: ['Move at the speed you can keep your hips level.'],
      seq: [{ h: [-84.3, 56.5], t: 69.5, H: [6, 2], F: [-187, 18], F2: [-62, 18], fa: -80, fa2: -75 }, { h: [-84.3, 56.5], t: 69.5, H: [6, 2], F: [-62, 18], F2: [-187, 18], fa: -75, fa2: -80 }]
    },
    {
      id: 'burpee', name: 'Burpee', alias: ['burpees'], targets: ['cardio', 'chest', 'quads', 'core'],
      equip: 'none', level: 'intermediate', type: 'cardio', c: 1, sets: 3, reps: '8–12', arm: 'ik', view: [-70, -14, 340], dur: 0.6,
      steps: ['Squat and place hands on the floor.', 'Jump (or step) your feet back to a plank.', 'Jump your feet in, then explode up with arms overhead.'],
      tips: ['Add a push-up when you are ready.'],
      seq: [{ h: [0, 117], t: 0, H: [8, 125], F: [0, 8] }, { h: [-30, 48], t: 65, H: [48, 2], F: [0, 8] }, { h: [-84.3, 56.5], t: 69.5, H: [6, 2], F: [-187, 18], fa: -80 }, { h: [-30, 48], t: 65, H: [48, 2], F: [0, 8] }, { h: [0, 150], t: 0, H: [14, 320], F: [0, 40], fa: -60 }]
    },
    {
      id: 'high-knees', name: 'High Knees', alias: ['running in place', 'jog', 'run', 'running'], targets: ['cardio', 'quads', 'core'],
      equip: 'none', level: 'beginner', type: 'cardio', sets: 3, reps: '30–45 s', arm: 'ik', dur: 0.3,
      steps: ['Stand tall and drive one knee to hip height.', 'Switch legs quickly, pumping your opposite arm.', 'Stay on the balls of your feet.'],
      tips: ['Lower the pace for low-impact cardio.'],
      seq: [{ h: [0, 119], t: 3, F: [0, 8], F2: [28, 72], H: [38, 184], H2: [-34, 196] }, { h: [0, 119], t: 3, F: [28, 72], F2: [0, 8], H: [-34, 196], H2: [38, 184] }]
    }
  ];
  EX.forEach(e => { e.group = Object.keys(GROUPS).filter(g => GROUPS[g].some(t => e.targets.includes(t)))[0] || 'Full body'; });
  const byId = Object.fromEntries(EX.map(e => [e.id, e]));

  function findExercise(text) {
    text = (text || '').toLowerCase();
    let best = null, bl = 0;
    for (const e of EX) {
      for (const n of [e.name.toLowerCase(), ...(e.alias || []), e.id.replace(/-/g, ' ')]) {
        if (text.includes(n) && n.length > bl) { best = e; bl = n.length; }
      }
    }
    return best;
  }

  function allowed(e, level, equip) {
    return LEVELS.indexOf(e.level) <= LEVELS.indexOf(level) && EQUIP_RANK[e.equip] <= EQUIP_RANK[equip];
  }
  function volume(e, level) {
    const sets = level === 'beginner' ? 3 : 4;
    let reps = e.reps;
    if (!/s$/.test(reps) && level === 'advanced') reps = reps.replace(/(\d+)(?!.*\d)/, n => String(Math.round(+n * 1.2)));
    return { id: e.id, sets, reps };
  }
  function plan(group, level = 'beginner', equip = 'none', n = 5) {
    const pool = EX.filter(e => allowed(e, level, equip));
    let picks = [];
    if (group === 'Full body') {
      const want = [['quads', 'glutes'], ['chest'], ['back'], ['shoulders'], ['core'], ['cardio']];
      want.forEach(w => { const c = pool.filter(e => e.targets.some(t => w.includes(t)) && !picks.includes(e)); if (c.length) picks.push(c.sort((a, b) => (b.c || 0) - (a.c || 0))[0]); });
    } else {
      const ts = GROUPS[group] || [];
      const c = pool.filter(e => e.targets.some(t => ts.includes(t)));
      c.sort((a, b) => (ts.includes(b.targets[0]) - ts.includes(a.targets[0])) || ((b.c || 0) - (a.c || 0)));
      picks = c.slice(0, n);
      const extra = pool.filter(e => e.type === 'core' && !picks.includes(e));
      if (picks.length < 3 && extra.length) picks.push(extra[0]);
    }
    return picks.slice(0, n + 1).map(e => volume(e, level));
  }
  // choose the group trained least recently, given [{date, targets[]}] newest last
  function smartGroup(history) {
    if (!history.some(h => (h.targets || []).length)) return 'Full body';
    const names = Object.keys(GROUPS).filter(g => g !== 'Full body' && g !== 'Cardio');
    const last = {}; names.forEach(g => last[g] = -99);
    history.forEach((h, i) => (h.targets || []).forEach(t => names.forEach(g => { if (GROUPS[g].includes(t)) last[g] = i; })));
    names.sort((a, b) => last[a] - last[b] || (a === 'Legs' ? -1 : 1));
    return history.length === 0 ? 'Full body' : names[0];
  }

  // name, serving, kcal, protein, carbs, fat, junk
  const FOODS = [
    ['Oatmeal', '1 cup cooked', 154, 6, 27, 3], ['Scrambled eggs', '2 eggs', 182, 12, 2, 14], ['Boiled egg', '1 egg', 78, 6, 1, 5],
    ['Greek yogurt', '170 g', 100, 17, 6, 1], ['Curd / dahi', '1 cup', 98, 11, 8, 3], ['Whole wheat toast', '1 slice', 80, 4, 14, 1],
    ['Peanut butter', '1 tbsp', 94, 4, 3, 8], ['Banana', '1 medium', 105, 1, 27, 0], ['Apple', '1 medium', 95, 1, 25, 0],
    ['Orange', '1 medium', 62, 1, 15, 0], ['Berries', '1 cup', 70, 1, 17, 1], ['Milk', '1 cup', 122, 8, 12, 5],
    ['Protein shake (whey)', '1 scoop', 120, 24, 3, 2], ['Protein bar', '1 bar', 200, 20, 22, 7], ['Cereal with milk', '1 bowl', 230, 9, 40, 4],
    ['Idli', '2 pieces', 116, 4, 24, 0], ['Dosa (plain)', '1 piece', 133, 3, 23, 3], ['Sambar', '1 cup', 130, 7, 20, 3],
    ['Chapati / roti', '1 piece', 104, 3, 18, 3], ['Dal', '1 cup', 198, 12, 34, 2], ['Rajma', '1 cup', 245, 13, 40, 4],
    ['Chole', '1 cup', 270, 12, 40, 8], ['Poha', '1 cup', 250, 5, 45, 6], ['Upma', '1 cup', 250, 6, 38, 8],
    ['Paneer', '100 g', 265, 18, 1, 21], ['Chicken curry', '1 cup', 240, 25, 6, 13], ['Chicken biryani', '1 plate', 450, 20, 60, 15],
    ['White rice', '1 cup cooked', 205, 4, 45, 0], ['Brown rice', '1 cup cooked', 216, 5, 45, 2], ['Quinoa', '1 cup cooked', 222, 8, 39, 4],
    ['Pasta', '1 cup cooked', 220, 8, 43, 1], ['Potato (boiled)', '1 medium', 130, 3, 30, 0], ['Sweet potato', '1 medium', 112, 2, 26, 0],
    ['Chicken breast', '100 g', 165, 31, 0, 4], ['Salmon', '100 g', 208, 20, 0, 13], ['Tuna (canned)', '1 can', 120, 26, 0, 1],
    ['Steak', '100 g', 250, 26, 0, 15], ['Tofu', '100 g', 76, 8, 2, 5], ['Lentil soup', '1 cup', 230, 18, 40, 1],
    ['Mixed salad', '1 bowl', 80, 3, 10, 3], ['Broccoli', '1 cup', 55, 4, 11, 1], ['Mixed vegetables', '1 cup', 80, 3, 16, 1],
    ['Avocado', 'half', 160, 2, 9, 15], ['Almonds', 'handful (28 g)', 164, 6, 6, 14], ['Hummus', '2 tbsp', 70, 2, 4, 5],
    ['Coffee (black)', '1 cup', 2, 0, 0, 0], ['Latte', '1 cup', 190, 13, 19, 7], ['Green tea', '1 cup', 0, 0, 0, 0],
    ['Fruit juice', '1 glass', 112, 1, 26, 0], ['Coconut water', '1 cup', 46, 2, 9, 0],
    ['Pizza', '1 slice', 285, 12, 36, 10, 1], ['Burger', '1 burger', 540, 25, 40, 30, 1], ['French fries', 'medium', 365, 4, 48, 17, 1],
    ['Soda', '1 can', 140, 0, 39, 0, 1], ['Potato chips', '1 small bag', 160, 2, 15, 10, 1], ['Ice cream', '1 cup', 270, 5, 31, 14, 1],
    ['Chocolate bar', '1 bar', 235, 3, 26, 13, 1], ['Donut', '1 piece', 250, 3, 31, 14, 1], ['Cake', '1 slice', 350, 4, 50, 15, 1],
    ['Fried chicken', '2 pieces', 440, 35, 15, 28, 1], ['Energy drink', '1 can', 110, 0, 28, 0, 1], ['Milkshake', '1 large', 500, 12, 70, 18, 1],
    ['Instant noodles', '1 pack', 380, 8, 54, 14, 1], ['Samosa', '1 piece', 262, 4, 24, 17, 1], ['Cookies', '2 cookies', 150, 2, 20, 7, 1],
    ['Beer', '1 bottle', 150, 2, 13, 0, 1]
  ].map(f => ({ name: f[0], serving: f[1], cal: f[2], p: f[3], c: f[4], f: f[5], junk: !!f[6] }));

  return { GROUPS, LEVELS, EXERCISES: EX, byId, findExercise, plan, smartGroup, FOODS };
});
