/* みみナビ: 出題・採点・段階調整・推薦(画面にも音声APIにも依存しない純粋なロジック) */
(function (root) {
  'use strict';

  /* ---------- 音名 ---------- */
  const LETTERS = 'CDEFGAB';
  const BASE = [0, 2, 4, 5, 7, 9, 11];
  const parse = (s) => {
    const m = /^([A-G])([#b]?)(\d)$/.exec(s);
    return { l: LETTERS.indexOf(m[1]), a: m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0, o: +m[3] };
  };
  const midi = (n) => 12 * (n.o + 1) + BASE[n.l] + n.a;
  const pitchClass = (n) => LETTERS[n.l] + (n.a > 0 ? '♯'.repeat(n.a) : '♭'.repeat(-n.a));
  const name = (n) => pitchClass(n) + n.o;
  const freq = (m) => 440 * Math.pow(2, (m - 69) / 12);
  /* 音度と半音数の両方で移動し、つづりを正しく保つ */
  const move = (n, steps, semis) => {
    const idx = n.o * 7 + n.l + steps;
    const r = { l: ((idx % 7) + 7) % 7, o: Math.floor(idx / 7), a: 0 };
    r.a = midi(n) + semis - midi(r);
    return r;
  };

  /* ---------- 教材 ---------- */
  const DEGREES = {
    do: { label: 'ド', num: 1, steps: 0, semis: 0, feel: '調の中心。いちばん落ち着く音' },
    re: { label: 'レ', num: 2, steps: 1, semis: 2, feel: 'ドのすぐ上。ドかミへ動きたくなる音' },
    mi: { label: 'ミ', num: 3, steps: 2, semis: 4, feel: '明るい響きを決める、やわらかい音' },
    fa: { label: 'ファ', num: 4, steps: 3, semis: 5, feel: 'ミへ下りたくなる音' },
    so: { label: 'ソ', num: 5, steps: 4, semis: 7, feel: '力強く安定し、少し開いた感じの音' },
    la: { label: 'ラ', num: 6, steps: 5, semis: 9, feel: 'ソのすぐ上。少し浮いた感じの音' },
    ti: { label: 'シ', num: 7, steps: 6, semis: 11, feel: 'ドへ上がりたくなる音' },
  };
  const INTERVALS = {
    M2: { label: '長2度', steps: 1, semis: 2, feel: 'となりの音。ドからレの幅' },
    m3: { label: '短3度', steps: 2, semis: 3, feel: '少し陰りのある幅。ラからドの幅' },
    M3: { label: '長3度', steps: 2, semis: 4, feel: '明るい幅。ドからミの幅' },
    P4: { label: '完全4度', steps: 3, semis: 5, feel: 'すっきりした幅。ドからファの幅' },
    P5: { label: '完全5度', steps: 4, semis: 7, feel: '広く澄んだ幅。ドからソの幅' },
  };
  const CHORDS = {
    maj: { label: '長三和音', third: [2, 4], sub: 'メジャー', feel: '明るく開いた響き。根音から長3度＋完全5度' },
    min: { label: '短三和音', third: [2, 3], sub: 'マイナー', feel: '落ち着いた、陰りのある響き。根音から短3度＋完全5度' },
  };
  const INV = ['基本形', '第1転回形', '第2転回形'];
  const ITEMS = { functional: DEGREES, interval: INTERVALS, chord: CHORDS };

  const NARROW = ['C4', 'D4', 'E4', 'F4'];
  const WIDE = ['A3', 'Bb3', 'C4', 'D4', 'Eb4', 'E4', 'F4', 'G4'];
  const DOWN = ['F4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5'];
  const INV_ROOTS = ['A3', 'Bb3', 'C4', 'D4', 'Eb4', 'E4'];

  const CATS = {
    functional: {
      name: '機能聴音',
      about: '調の中で、その音がどの役割（移動ド）かを聴き取ります。',
      how: '4つの和音で調を感じてから、最後に鳴る1音を答えます。その調の主音が「ド」です。',
      ask: '最後の1音は、移動ドで何の音？',
      stages: [
        { choices: ['do', 'mi', 'so'], roots: NARROW },
        { choices: ['do', 're', 'mi', 'so'], roots: NARROW.concat('Eb4') },
        { choices: ['do', 're', 'mi', 'fa', 'so'], roots: WIDE },
        { choices: ['do', 're', 'mi', 'fa', 'so', 'la'], roots: WIDE },
        { choices: ['do', 're', 'mi', 'fa', 'so', 'la', 'ti'], roots: WIDE },
      ],
    },
    interval: {
      name: '音程',
      about: '2つの音がどれだけ離れているかを聴き取ります。',
      how: '続けて鳴る2音の幅を答えます。開始音は毎回変わります。',
      ask: '2つの音の幅は？',
      stages: [
        { choices: ['M3', 'P5'], roots: NARROW, dir: 1 },
        { choices: ['M3', 'P4', 'P5'], roots: WIDE, dir: 1 },
        { choices: ['M2', 'M3', 'P4', 'P5'], roots: WIDE, dir: 1 },
        { choices: ['M2', 'm3', 'M3', 'P4', 'P5'], roots: WIDE, dir: 1 },
        { choices: ['M3', 'P5'], roots: DOWN, dir: -1 },
        { choices: ['M2', 'm3', 'M3', 'P4', 'P5'], roots: DOWN, dir: -1 },
      ],
    },
    chord: {
      name: '和音',
      about: '同時に鳴る3つの音の響きを聴き分けます。',
      how: '同時に鳴る3音が、長三和音か短三和音かを答えます。',
      ask: 'この和音の響きは？',
      stages: [
        { choices: ['maj', 'min'], roots: NARROW, invs: [0], title: '長／短（基本形）' },
        { choices: ['maj', 'min'], roots: INV_ROOTS, invs: [0, 1], title: '長／短（第1転回形を追加）' },
        { choices: ['maj', 'min'], roots: INV_ROOTS, invs: [0, 1, 2], title: '長／短（すべての転回形）' },
      ],
    },
  };
  const CAT_IDS = ['functional', 'interval', 'chord'];
  const label = (cat, id) => (id ? ITEMS[cat][id].label : 'わからない');
  const stageDef = (cat, stage) => CATS[cat].stages[stage - 1];
  const stageTitle = (cat, stage) => {
    const s = stageDef(cat, stage);
    if (s.title) return s.title;
    const list = s.choices.map((c) => label(cat, c)).join('／');
    return s.dir ? (s.dir > 0 ? '上行 ' : '下行 ') + list : list;
  };

  /* ---------- 問題 ---------- */
  const build = (cat, stage, rootName, answer, inv) => {
    const s = stageDef(cat, stage);
    return {
      cat, stage, rootName, answer, inv: inv || 0, dir: s.dir || 0, choices: s.choices,
      key: [cat, rootName, answer, s.dir || 0, inv || 0].join(':'),
    };
  };
  /* 指定の回答だった場合の実際の音(配列)。採点・解説・比較再生はすべてここから導く */
  const notesFor = (q, answer) => {
    const r = parse(q.rootName);
    const it = ITEMS[q.cat][answer];
    if (q.cat === 'functional') return [move(r, it.steps, it.semis)];
    if (q.cat === 'interval') return [r, move(r, it.steps * q.dir, it.semis * q.dir)];
    const tones = [r, move(r, it.third[0], it.third[1]), move(r, 4, 7)];
    for (let i = 0; i < q.inv; i++) { const t = tones.shift(); tones.push({ l: t.l, a: t.a, o: t.o + 1 }); }
    return tones;
  };
  const grade = (q, choice) => choice === q.answer;

  const pick = (arr, rng) => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];
  /* prev: {rootName, answers:[直近2問の正解]}。開始音・キーは必ず前問と変え、同じ正解は3連続させない */
  const generate = (cat, stage, prev, focus, rng) => {
    rng = rng || Math.random;
    const s = stageDef(cat, stage);
    const p = prev || { answers: [] };
    const roots = s.roots.filter((r) => r !== p.rootName);
    const a = p.answers || [];
    const tired = a.length >= 2 && a[a.length - 1] === a[a.length - 2] ? a[a.length - 1] : null;
    const pool = [];
    s.choices.forEach((c) => {
      if (c === tired) return;
      const w = focus && focus.includes(c) ? 2 : 1;
      for (let i = 0; i < w; i++) pool.push(c);
    });
    return build(cat, stage, pick(roots, rng), pick(pool, rng), s.invs ? pick(s.invs, rng) : 0);
  };
  const nextPrev = (prev, q) => ({
    rootName: q.rootName,
    answers: ((prev && prev.answers) || []).concat(q.answer).slice(-2),
  });

  /* ---------- 再生する音の並び ---------- */
  const ev = (t, notes, dur, phase, target) => ({ t, notes, dur, phase, target: !!target });
  const cadence = (tonic) => {
    const c = [[-12, 0, 4, 7], [-7, 0, 5, 9], [-5, -1, 2, 7], [-12, 0, 4, 7]];
    return c.map((x) => x.map((s) => tonic + s));
  };
  const events = (q) => {
    const ns = notesFor(q, q.answer).map(midi);
    if (q.cat === 'functional') {
      const c = cadence(midi(parse(q.rootName)));
      const names = ['I', 'IV', 'V', 'I'];
      return c.map((ch, i) => ev(i * 0.68, ch, i === 3 ? 0.95 : 0.6, names[i]))
        .concat(ev(3.5, ns, 1.3, '問題の音', true));
    }
    if (q.cat === 'interval') return [ev(0, [ns[0]], 0.75, '1音目'), ev(0.85, [ns[1]], 1.2, '2音目', true)];
    return [ev(0, ns, 1.9, '和音', true)];
  };
  /* 回答後の比較や見本に使う短い再生 */
  const shortEvents = (q, answer) => {
    const ns = notesFor(q, answer).map(midi);
    if (q.cat === 'functional') return [ev(0, cadence(midi(parse(q.rootName)))[0], 0.8, 'I'), ev(1, ns, 1.2, label(q.cat, answer), true)];
    return events(Object.assign({}, q, { answer }));
  };
  const bothEvents = (q, choice) => {
    const a = shortEvents(q, q.answer);
    const end = Math.max.apply(null, a.map((e) => e.t + e.dur)) + 0.6;
    return a.concat(shortEvents(q, choice).map((e) => Object.assign({}, e, { t: e.t + end })));
  };
  const hintEvents = (q) => {
    const ns = notesFor(q, q.answer).map(midi);
    if (q.cat === 'functional') return [ev(0, [midi(parse(q.rootName))], 0.9, 'ド'), ev(1.05, ns, 1.3, '問題の音', true)];
    if (q.cat === 'interval') return [ev(0, [ns[0]], 1, '1音目'), ev(1.15, [ns[1]], 1, '2音目', true), ev(2.4, ns, 1.5, '同時')];
    return ns.map((n, i) => ev(i * 0.7, [n], 0.65, i + 1 + '音目')).concat(ev(2.3, ns, 1.6, '同時', true));
  };
  const sample = (cat, stage, answer, avoidRoot) => {
    const s = stageDef(cat, stage);
    return build(cat, stage, s.roots.find((r) => r !== avoidRoot), answer, 0);
  };

  /* ---------- 段階調整(製品の仮設定) ---------- */
  const RULE = { window: 10, up10: 8, up5: 4, down5: 2 };
  const count = (rs) => rs.filter((r) => r.correct).length;
  const decide = (rs) => {
    const last5 = rs.slice(-5), last10 = rs.slice(-10);
    if (rs.length >= 10 && count(last10) >= RULE.up10 && count(last5) >= RULE.up5) return 1;
    if (rs.length >= 5 && count(last5) <= RULE.down5) return -1;
    return 0;
  };

  const freshState = () => ({
    v: 1, seq: 0, volume: 40,
    diag: 'none',
    levels: { functional: { stage: 1, since: 0 }, interval: { stage: 1, since: 0 }, chord: { stage: 1, since: 0 } },
    records: [], sessions: [], prev: {},
  });
  /* いまの段階に入ってからの通常練習の記録。段階移動の直後に古い記録で往復しないよう区切る */
  const stageRecords = (st, cat) => {
    const lv = st.levels[cat];
    return st.records.filter((r) => r.mode === 'practice' && r.cat === cat && r.stage === lv.stage && r.id > lv.since);
  };
  const settle = (st, cat) => {
    const lv = st.levels[cat];
    const d = decide(stageRecords(st, cat));
    const to = Math.max(1, Math.min(CATS[cat].stages.length, lv.stage + d));
    const from = lv.stage;
    if (to !== from) { lv.stage = to; lv.since = st.seq; }
    return { verdict: d, from, to };
  };
  /* 診断: やさしい問題と次の段階の問題を1問ずつ。両方正解のときだけ段階2から */
  const DIAG_PLAN = [['functional', 1], ['interval', 1], ['chord', 1], ['functional', 2], ['interval', 2], ['chord', 2]];
  const placement = (rs) => (rs.length === 2 && rs.every((r) => r.correct) ? 2 : 1);

  /* 最後に答えたときに誤答だった項目 */
  const missed = (st, cat) => {
    const def = stageDef(cat, st.levels[cat].stage);
    const latest = {};
    st.records.filter((r) => r.cat === cat && (stageDef(cat, r.stage).dir || 0) === (def.dir || 0)).slice(-20)
      .forEach((r) => { latest[r.answer] = r.correct; });
    return def.choices.filter((c) => latest[c] === false);
  };

  const status = (st, cat) => {
    const all = st.records.filter((r) => r.cat === cat);
    const cur = stageRecords(st, cat);
    const practiced = all.some((r) => r.mode === 'practice');
    const kind = !all.length ? 'none' : cur.length < RULE.window ? 'provisional' : 'measured';
    return { kind, practiced, cur, last10: cur.slice(-10), diag: all.filter((r) => r.mode === 'diag') };
  };

  /* ---------- 推薦 ---------- */
  const recommend = (st) => {
    const practice = st.sessions.filter((s) => s.mode === 'practice');
    if (st.diag === 'none' && !practice.length) return { kind: 'diag' };
    const scored = CAT_IDS.map((cat) => {
      const f = [];
      const stat = status(st, cat);
      const miss = missed(st, cat);
      const quoted = miss.map((m) => '「' + label(cat, m) + '」').join('');
      if (!stat.practiced) {
        f.push({ id: 'new', pts: 40, short: 'まだ練習していない', text: st.levels[cat].stage > 1
          ? 'まだ練習していない分野です。ミニ診断の暫定結果から、段階2で始めます。'
          : 'まだ練習していない分野です。いちばんやさしい段階から始めます。' });
      }
      if (miss.length) {
        f.push({ id: 'review', pts: 15 * Math.min(2, miss.length), short: 'まちがえた音の復習', text: '前にまちがえた' + quoted + 'を、少し多めに出して復習します。' });
      }
      const last5 = stat.cur.slice(-5);
      if (last5.length === 5 && count(last5) <= RULE.down5) {
        f.push({ id: 'struggle', pts: 20, short: 'いまの段階を固めたい', text: '直近5問の正解が' + count(last5) + '問だったので、同じ段階でもう一度聴き直します。' });
      }
      if (last5.length === 5 && count(last5) >= RULE.up5 && st.levels[cat].stage < CATS[cat].stages.length) {
        f.push({ id: 'near', pts: 12, short: '次の段階が近い', text: '直近5問で' + count(last5) + '問正解。この調子なら次の段階が近づいています。' });
      }
      if (stat.practiced) {
        let gap = 0;
        for (let i = practice.length - 1; i >= 0 && practice[i].cat !== cat; i--) gap++;
        if (gap) f.push({ id: 'gap', pts: 10 * Math.min(3, gap), short: '間があいている', text: 'この分野は' + gap + '回ぶん間があいています。いまの段階で耳を慣らしましょう。' });
      }
      const tail = practice.slice(-2);
      if (tail.length === 2 && tail.every((s) => s.cat === cat)) {
        f.push({ id: 'streak', pts: -60, short: '同じ分野が続いている', text: '' });
      }
      return { cat, stage: st.levels[cat].stage, factors: f, focus: miss, total: f.reduce((a, x) => a + x.pts, 0) };
    });
    const best = scored.reduce((a, b) => (b.total > a.total ? b : a));
    let reason;
    if (!practice.length && st.diag === 'skipped') {
      reason = 'まだ記録がないので、基本の3択から始めます。調の中で音の役割を聴く練習です。';
    } else {
      const main = best.factors.filter((f) => f.pts > 0).sort((a, b) => b.pts - a.pts);
      reason = main.length ? main[0].text : 'いまの段階を続けて、判定に必要な記録を増やします。';
      if (main.length > 1 && main[0].id === 'new' && main[1].id === 'review') {
        reason += '診断で迷った' + best.focus.map((m) => '「' + label(best.cat, m) + '」').join('') + 'を少し多めに出します。';
      }
    }
    return { kind: 'practice', cat: best.cat, stage: best.stage, focus: best.focus, reason, scored };
  };

  root.MimiCore = {
    parse, midi, name, pitchClass, freq, move, DEGREES, INTERVALS, CHORDS, INV, ITEMS, CATS, CAT_IDS, RULE, DIAG_PLAN,
    label, stageDef, stageTitle, build, notesFor, grade, generate, nextPrev, cadence, events, shortEvents, bothEvents,
    hintEvents, sample, decide, count, freshState, stageRecords, settle, placement, missed, status, recommend,
  };
})(typeof window !== 'undefined' ? window : globalThis);
