/* みみナビ: 画面と学習の流れ */
(function () {
  'use strict';
  const C = window.MimiCore, A = window.MimiAudio;
  const KEY = 'miminavi.v1';
  const app = document.getElementById('app');
  const $ = (s) => document.querySelector(s);
  const PRACTICE_N = 5;

  /* ---------- 保存 ---------- */
  let saveFailed = false;
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      const ok = s && s.v === 1 && Array.isArray(s.records) && Array.isArray(s.sessions) && s.prev && Number.isFinite(s.seq) &&
        C.CAT_IDS.every((c) => s.levels && s.levels[c] && C.CATS[c].stages[s.levels[c].stage - 1]);
      if (ok) return Object.assign(C.freshState(), s);
    } catch (e) { /* 読めない場合は新規として始める */ }
    return C.freshState();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(st)); saveFailed = false; } catch (e) { saveFailed = true; }
  }
  let st = load();
  let ses = null;   // 進行中の練習
  let view = 'home';
  A.setVolume(st.volume);

  /* ---------- 再生 ---------- */
  let now = null;   // {kind, events, i}
  let audioError = '';
  function halt() { A.stop(); now = null; }
  async function play(kind, events, hooks) {
    hooks = hooks || {};
    halt();
    audioError = '';
    const me = { kind, events, i: -1 };
    now = me;
    paint();
    const clear = () => { if (now === me) { now = null; paint(); } };
    try {
      const started = await A.play(events, {
        onEvent: (e, i) => { if (now !== me) return; me.i = i; if (e.target && hooks.onTarget) hooks.onTarget(); paint(); },
        onEnd: clear,
      });
      if (!started) { clear(); return; }
      if (hooks.onStart) hooks.onStart();
      paint();
    } catch (e) {
      if (now !== me) return;
      now = null;
      audioError = e.message === 'unsupported'
        ? 'このブラウザは音の合成に対応していません。最新のSafari、Chrome、Edge、Firefoxでお試しください。'
        : '音を開始できませんでした。もう一度、再生ボタンを押してください。';
      paint();
    }
  }
  const toggle = (kind, events, hooks) => { if (now && now.kind === kind) { halt(); paint(); } else play(kind, events, hooks); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { halt(); paint(); } });

  /* 再生状態だけを画面へ反映(ボタンを作り直さないのでフォーカスが残る) */
  function paint() {
    const err = $('#err');
    if (err) { err.hidden = !audioError; err.textContent = audioError; }
    document.querySelectorAll('[data-kind]').forEach((b) => {
      const on = !!now && now.kind === b.dataset.kind;
      b.classList.toggle('on', on);
      const l = b.querySelector('[data-l]') || b;
      l.textContent = on ? '■ 停止' : b.dataset.label;
    });
    const cells = $('#cells');
    if (cells && ses && ses.q) {
      const evs = now ? now.events : C.events(ses.q);
      const both = now && now.kind === 'both';
      cells.innerHTML = evs.map((e, i) => {
        const l = both ? (i < evs.length / 2 ? '正解' : 'あなた') : e.phase;
        return '<span class="' + (e.target ? 'tg ' : '') + (now && now.i === i ? 'on' : '') + '">' + l + '</span>';
      }).join('');
    }
    if (view === 'question' && ses) {
      document.querySelectorAll('.ans, #unknown').forEach((b) => { b.disabled = !ses.heard; });
      const w = $('#wait');
      if (w) w.textContent = ses.heard ? '聴こえた音を選んでください。何度でも聴き直せます。' : '問題の音が鳴ると、回答できます。';
    }
  }

  function show(name, html, narrow) {
    view = name;
    app.className = narrow ? 'narrow' : '';
    app.innerHTML = (saveFailed ? '<p class="warn">このブラウザに保存できない設定になっています。ページを閉じると記録は消えます。</p>' : '') + html;
    window.scrollTo(0, 0);
    const h = app.querySelector('h1');
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
    paint();
  }
  const on = (sel, fn) => document.querySelectorAll(sel).forEach((el) => el.addEventListener('click', () => fn(el)));

  /* ---------- おすすめカード ---------- */
  function recCard(rec, tag, eye) {
    const diag = rec.kind === 'diag';
    return '<div class="card rec" data-screen-label="おすすめ">' +
      '<div><p class="rec-eye">' + eye + '</p>' +
      '<' + tag + '>' + (diag ? 'まずはミニ診断' : C.CATS[rec.cat].name + '・' + C.stageTitle(rec.cat, rec.stage)) + '</' + tag + '>' +
      '<p class="rec-meta">' + (diag ? '6問・3分野から2問ずつ' : PRACTICE_N + '問・約3分') + '</p></div>' +
      '<div class="rec-why"><b>おすすめの理由</b><p>' + (diag
        ? 'まだ記録がありません。短い診断で、始める段階の目安を決めます。結果は暫定です。' : rec.reason) + '</p></div>' +
      '<div class="rec-go"><button class="btn main" id="go">' + (diag ? 'ミニ診断を始める' : 'この練習を始める') + '</button>' +
      (diag ? '<button class="btn text" id="skip">診断をスキップする</button>' : '') + '</div></div>';
  }
  const startRec = (rec) => (rec.kind === 'diag' ? prepDiag() : prepPractice(rec.cat, rec.focus));

  function howBox(rec) {
    const R = C.RULE;
    return '<details class="how"><summary>おすすめと段階の決め方</summary><div class="how-body">' +
      (rec.kind === 'practice' ? '<div><p>まだ練習していない分野、まちがえた音の復習、いまの段階の調子、間があいた分野を見比べて、いちばん優先度の高い練習を1つ選びます。</p><ul style="margin-top:10px">' +
        rec.scored.map((s) => '<li><span>' + C.CATS[s.cat].name + (s.cat === rec.cat ? '（今回のおすすめ）' : '') + '</span><span>' +
          (s.factors.map((f) => f.short).join('、') || '優先する理由なし') + '</span></li>').join('') + '</ul></div>' : '') +
      '<p>同じ段階で' + R.window + '問以上答え、直近10問中' + R.up10 + '問以上かつ直近5問中' + R.up5 + '問以上正解すると1段階上がります。直近5問の正解が' + R.down5 +
      '問以下なら1段階下がり、それ以外は維持します。</p><p class="note">この基準は製品の仮設定で、科学的に効果や実力を保証するものではありません。</p></div></details>';
  }

  /* ---------- ホーム ---------- */
  const mark = (ok) => '<span class="mk ' + (ok ? 'o' : 'x') + '" role="img" aria-label="' + (ok ? '正解' : '不正解') + '">' + (ok ? '○' : '×') + '</span>';
  function catCard(cat) {
    const s = C.status(st, cat), lv = st.levels[cat].stage, n = C.CATS[cat].stages.length;
    let body;
    if (s.kind === 'none') {
      body = '<p class="sub">' + C.CATS[cat].about + '</p>';
    } else {
      let line;
      if (!s.practiced) line = '診断：' + s.diag.slice(-2).length + '問中' + C.count(s.diag.slice(-2)) + '問正解';
      else if (!s.cur.length) line = 'この段階はこれからです';
      else line = '直近' + s.last10.length + '問中' + C.count(s.last10) + '問正解';
      const left = C.RULE.window - s.cur.length;
      body = '<div><p><b>段階' + lv + '</b><span class="sub">／全' + n + '段階</span></p><p>' + C.stageTitle(cat, lv) + '</p></div>' +
        '<div class="steps" aria-hidden="true">' + Array.from({ length: n }, (_, i) => '<i class="' + (i + 1 < lv ? 'past' : i + 1 === lv ? 'now' : '') + '"></i>').join('') + '</div>' +
        '<div><p>' + line + '</p>' + (s.kind === 'provisional' ? '<p class="note">段階の判定がそろうまで、あと' + left + '問</p>' : '') + '</div>' +
        (s.last10.length ? '<div class="marks">' + s.last10.map((r) => mark(r.correct)).join('') + '</div>' : '');
    }
    const chip = { none: '未測定', provisional: '暫定', measured: '測定済み' }[s.kind];
    return '<div class="card cat"><div class="cat-h"><h3>' + C.CATS[cat].name + '</h3><span class="chip ' + (s.kind === 'measured' ? 'on' : '') + '">' + chip + '</span></div>' +
      body + '<button class="btn" data-cat="' + cat + '">' + C.CATS[cat].name + 'を練習する</button></div>';
  }
  const fmt = (ts) => new Date(ts).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  function home() {
    halt(); ses = null; audioError = '';
    const rec = C.recommend(st);
    const hist = st.sessions.slice(-10).reverse();
    show('home', recCard(rec, 'h1', '今のあなたにおすすめ') + howBox(rec) +
      '<section class="block" data-screen-label="習熟状況"><h2>分野ごとの習熟状況</h2><div class="cats">' + C.CAT_IDS.map(catCard).join('') + '</div>' +
      (st.diag !== 'done' && rec.kind !== 'diag' ? '<button class="btn text" id="rediag">ミニ診断を受ける（未練習の分野の開始段階を決めます）</button>' : '') + '</section>' +
      '<section class="block" data-screen-label="練習履歴"><h2>練習履歴</h2>' + (hist.length
        ? '<ul class="card hist">' + hist.map((s) => '<li><span class="sub dt">' + fmt(s.ts) + '</span><span>' +
          (s.mode === 'diag' ? 'ミニ診断' : C.CATS[s.cat].name + '・' + C.stageTitle(s.cat, s.stage)) + (s.partial ? '（途中まで）' : '') +
          '<br><span class="note">再生' + s.plays + '回・ヒント' + s.hints + '問</span></span><span class="sc">' + s.total + '問中' + s.correct + '問正解</span></li>').join('') + '</ul>'
        : '<p class="card sub">まだ練習履歴はありません。</p>') + '</section>' +
      '<div class="foot"><p class="note">履歴と設定は、このブラウザにのみ保存されます。外部には送信しません。</p>' +
      (st.records.length || st.diag !== 'none' ? '<button class="btn" id="reset">履歴をリセット</button>' : '') + '</div>');
    on('#go', () => startRec(rec));
    on('#skip', () => { st.diag = 'skipped'; save(); home(); });
    on('#rediag', prepDiag);
    on('[data-cat]', (b) => prepPractice(b.dataset.cat, C.missed(st, b.dataset.cat)));
    on('#reset', () => $('#dlg').showModal());
  }
  $('#dlg').addEventListener('close', () => {
    if ($('#dlg').returnValue === 'reset') { const v = st.volume; st = C.freshState(); st.volume = v; save(); home(); }
    $('#dlg').returnValue = '';
  });

  /* ---------- 練習の準備 ---------- */
  const newSession = (o) => Object.assign({ i: 0, results: [], q: null, focus: [] }, o);
  const errBox = '<p class="warn" id="err" role="alert" hidden></p>';
  function prepDiag() {
    halt(); audioError = '';
    ses = newSession({ mode: 'diag', plan: C.DIAG_PLAN.map((p) => ({ cat: p[0], stage: p[1] })) });
    show('prep', errBox + '<div class="card prep" data-screen-label="診断の説明"><div><p class="rec-eye">6問</p><h1>ミニ診断</h1></div>' +
      '<p>機能聴音・音程・和音から2問ずつ出ます。わからないときは「わからない」を選んで進めてください。</p>' +
      '<p class="lvl">2問だけで決めるため、結果は<strong>暫定</strong>です。練習しながら調整します。</p>' +
      '<div class="smp"><button class="btn" data-kind="test" data-label="▶ 聴く"><b>音の確認</b><span>音量は画面右上で変えられます</span><span data-l></span></button></div>' +
      '<p class="note">音が出ないときは、端末の消音モードと音量も確認してください。</p>' +
      '<button class="btn main" id="begin">1問目を聴く</button>' +
      '<div class="row"><button class="btn text" id="back">ホームへ戻る</button><button class="btn text" id="skip">診断をスキップする</button></div></div>', true);
    on('[data-kind=test]', () => toggle('test', [{ t: 0, notes: [60, 64, 67], dur: 1.4, phase: '' }]));
    on('#begin', question);
    on('#back', home);
    on('#skip', () => { st.diag = st.diag === 'done' ? 'done' : 'skipped'; save(); home(); });
  }
  function prepPractice(cat, focus) {
    halt(); audioError = '';
    const stage = st.levels[cat].stage, def = C.stageDef(cat, stage);
    /* 見本と同じ開始音・キーを1問目に出さない */
    const prev = st.prev[cat] || { answers: [] };
    const root = def.roots.includes(prev.rootName) ? prev.rootName : def.roots[0];
    st.prev[cat] = { rootName: root, answers: prev.answers };
    ses = newSession({ mode: 'practice', cat, stage, focus: focus || [], plan: Array.from({ length: PRACTICE_N }, () => ({ cat, stage })) });
    show('prep', errBox + '<div class="card prep" data-screen-label="練習の説明"><div><p class="rec-eye">段階' + stage + '・' + PRACTICE_N + '問</p><h1>' + C.CATS[cat].name + '・' + C.stageTitle(cat, stage) + '</h1></div>' +
      '<p>' + C.CATS[cat].how + '</p>' +
      '<button class="btn main" id="begin">1問目を聴く</button>' +
      '<div><h2 style="font-size:17px;margin-bottom:8px">先に見本を聴く</h2><div class="smp">' + def.choices.map((c) =>
        '<button class="btn" data-kind="s-' + c + '" data-c="' + c + '" data-label="▶ 聴く"><b>' + C.label(cat, c) + '</b><span>' + C.ITEMS[cat][c].feel + '</span><span data-l></span></button>').join('') + '</div></div>' +
      '<p class="note">音が出ないときは、端末の消音モードと音量も確認してください。</p>' +
      '<div class="row"><button class="btn text" id="back">ホームへ戻る</button></div></div>', true);
    on('[data-c]', (b) => toggle(b.dataset.kind, C.shortEvents(C.build(cat, stage, root, b.dataset.c, 0), b.dataset.c)));
    on('#begin', question);
    on('#back', home);
  }

  /* ---------- 出題 ---------- */
  const bar = () => '<div class="bar"><b>' + (ses.mode === 'diag' ? 'ミニ診断（暫定）' : '段階' + ses.stage) + '・' + C.CATS[ses.q.cat].name +
    '　' + (ses.i + 1) + '／' + ses.plan.length + '問</b><button class="btn text" id="quit">中断する</button></div>' +
    '<div class="prog" aria-hidden="true">' + ses.plan.map((_, i) => '<i class="' + (i < ses.i ? 'done' : i === ses.i ? 'now' : '') + '"></i>').join('') + '</div>';
  const keyName = (q) => C.pitchClass(C.parse(q.rootName));

  function question() {
    const p = ses.plan[ses.i];
    const q = C.generate(p.cat, p.stage, st.prev[p.cat], ses.focus);
    st.prev[p.cat] = C.nextPrev(st.prev[p.cat], q);
    Object.assign(ses, { q, heard: false, plays: 0, hint: false, answered: false, rec: null });
    const n = q.choices.length;
    const sub = { chord: (c) => '<small>' + C.CHORDS[c].sub + '</small>' }[q.cat] || (() => '');
    show('question', bar() + errBox + '<div data-screen-label="出題"><div class="card player"><h1 class="ask">' + C.CATS[q.cat].ask + '</h1>' +
      '<p class="sub">' + (q.cat === 'functional' ? 'この問題の調：' + keyName(q) + 'メジャー（ド＝' + keyName(q) + '）' : q.cat === 'interval' ? (q.dir > 0 ? '低い音から高い音へ（上行）' : '高い音から低い音へ（下行）') : '3つの音が同時に鳴ります') + '</p>' +
      '<div class="cells" id="cells" aria-hidden="true"></div>' +
      '<div class="row"><button class="btn play" data-kind="q" data-label="▶ もう一度聴く"></button><button class="btn" data-kind="hint" data-label="ヒントを聴く"></button></div>' +
      '<div class="hint" id="hint" hidden></div><p class="note" id="wait" aria-live="polite"></p></div>' +
      '<div class="answers" style="--c:' + (n === 2 || n === 4 ? 2 : 3) + '">' + q.choices.map((c) => '<button class="ans" data-a="' + c + '">' + C.label(q.cat, c) + sub(c) + '</button>').join('') + '</div>' +
      '<div class="under"><button class="btn text" id="unknown">わからない</button></div></div>', true);
    const heard = () => { ses.heard = true; };
    const playQ = () => play('q', C.events(q), { onStart: () => { if (!ses || ses.q !== q) return; ses.plays++; }, onTarget: heard });
    on('[data-kind=q]', () => { if (now && now.kind === 'q') { halt(); paint(); } else playQ(); });
    on('[data-kind=hint]', () => {
      if (now && now.kind === 'hint') { halt(); paint(); return; }
      ses.hint = true;
      const h = $('#hint');
      h.hidden = false;
      h.innerHTML = '<b>' + { functional: 'ドと問題の音を続けて鳴らします', interval: '2音を順に、最後に同時に鳴らします', chord: '1音ずつ鳴らしたあと、同時に鳴らします' }[q.cat] + '</b><br>' +
        q.choices.map((c) => C.label(q.cat, c) + '：' + C.ITEMS[q.cat][c].feel).join('<br>');
      play('hint', C.hintEvents(q), { onTarget: heard });
    });
    on('[data-a]', (b) => answer(b.dataset.a));
    on('#unknown', () => answer(null));
    on('#quit', quit);
    playQ();
  }

  function answer(choice) {
    if (ses.answered || !ses.heard) return;   // 最初の回答だけを評価に使う
    ses.answered = true;
    halt();
    const q = ses.q;
    const rec = {
      cat: q.cat, stage: q.stage, mode: ses.mode, key: q.key, answer: q.answer, choice, correct: C.grade(q, choice),
      plays: ses.plays, hint: ses.hint, reviewPlays: 0, ts: Date.now(),
    };
    ses.rec = rec;
    ses.results.push(rec);
    if (ses.mode === 'practice') { rec.id = ++st.seq; st.records.push(rec); }  // 診断は6問終えてからまとめて記録
    save();
    feedback();
  }

  /* 半音のものさし: 正解と自分の回答を同じ目盛りで並べる */
  function ruler(q, choice) {
    const tonic = C.midi(C.parse(q.rootName));
    const rows = [['正解', q.answer, '']].concat(choice && choice !== q.answer ? [['あなたの回答', choice, 'you']] : []);
    const sets = rows.map((r) => C.notesFor(q, r[1]));
    const all = sets.flat().map(C.midi).concat(q.cat === 'functional' ? [tonic, tonic + 11] : []);
    const lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
    return '<div class="ruler">' + rows.map((r, k) => {
      const ms = sets[k].map(C.midi);
      let cells = '';
      for (let m = lo; m <= hi; m++) {
        const f = ms.includes(m), ref = q.cat === 'functional' && m === tonic;
        cells += '<i class="' + (f ? 'f' : ref ? 'ref' : '') + '">' + (f ? (r[2] ? '×' : '●') : ref ? 'ド' : '') + '</i>';
      }
      return '<div class="' + r[2] + '"><p class="rl">' + r[0] + '：' + C.label(q.cat, r[1]) + '<span class="sub">　実音 ' + sets[k].map(C.name).join('・') + '</span></p><div class="rc" aria-hidden="true">' + cells + '</div></div>';
    }).join('') + '<p class="note">1マスが半音1つ分です。左が低い音、右が高い音。</p></div>';
  }
  function facts(q) {
    const it = C.ITEMS[q.cat][q.answer], ns = C.notesFor(q, q.answer).map(C.name);
    let rows;
    if (q.cat === 'functional') rows = [['移動ド', it.label + '（調の第' + it.num + '音）'], ['実音名', ns[0]], ['調', keyName(q) + 'メジャー（ド＝' + keyName(q) + '）']];
    else if (q.cat === 'interval') rows = [['音程', it.label + '（半音' + it.semis + 'つ分・' + (q.dir > 0 ? '上行' : '下行') + '）'], ['実音名', ns.join(' → ')]];
    else rows = [['和音', it.label + '（' + it.sub + '）・' + C.INV[q.inv]], ['根音', keyName(q)], ['構成音', ns.join('・') + '（低い順）']];
    return '<dl class="facts">' + rows.map((r) => '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>').join('') + '</dl><p>' + it.label + 'は、' + it.feel + '。</p>';
  }
  function feedback() {
    const q = ses.q, r = ses.rec, last = ses.i === ses.plan.length - 1;
    const cmp = !r.correct && r.choice;
    show('feedback', bar() + errBox + '<div class="card fb" data-screen-label="解説"><div class="verdict ' + (r.correct ? '' : 'x') + '"><span class="ic" aria-hidden="true">' + (r.correct ? '○' : '×') + '</span>' +
      '<div><h1>' + (r.correct ? '正解です' : r.choice ? '不正解です' : '正解を確認しましょう') + '</h1><p>正解は「' + C.label(q.cat, q.answer) + '」' + (r.correct ? '' : '、あなたの回答は「' + C.label(q.cat, r.choice) + '」') + '</p></div></div>' +
      '<div class="cmp"><div class="cells" id="cells" aria-hidden="true"></div><div class="row">' +
      '<button class="btn" data-kind="right" data-label="▶ 正解の音"></button>' +
      (cmp ? '<button class="btn" data-kind="mine" data-label="▶ あなたの回答の音"></button><button class="btn" data-kind="both" data-label="▶ 続けて比べる"></button>' : '') +
      '<button class="btn" data-kind="again" data-label="▶ 問題をもう一度"></button></div></div>' +
      ruler(q, r.choice) + '<div>' + facts(q) + '</div>' +
      '<button class="btn main next" id="next">' + (last ? '結果を見る' : '次の問題を聴く') + '</button></div>', true);
    const hook = { onStart: () => { r.reviewPlays++; save(); } };
    on('[data-kind=right]', () => toggle('right', C.shortEvents(q, q.answer), hook));
    on('[data-kind=mine]', () => toggle('mine', C.shortEvents(q, r.choice), hook));
    on('[data-kind=both]', () => toggle('both', C.bothEvents(q, r.choice), hook));
    on('[data-kind=again]', () => toggle('again', C.events(q), hook));
    on('#quit', quit);
    on('#next', () => { if (last) finish(); else { ses.i++; question(); } });
  }

  /* ---------- 終了 ---------- */
  function logSession(partial) {
    const rs = ses.results;
    st.sessions.push({
      mode: ses.mode, cat: ses.cat || null, stage: ses.stage || null, total: rs.length, correct: C.count(rs),
      plays: rs.reduce((a, r) => a + r.plays, 0), hints: rs.filter((r) => r.hint).length, partial: !!partial, ts: Date.now(),
    });
  }
  function quit() {
    halt();
    if (ses.mode === 'practice' && ses.results.length) { logSession(true); C.settle(st, ses.cat); save(); }
    home();
  }
  function levelText(cat, before, s) {
    const l10 = before.slice(-10), l5 = before.slice(-5);
    const n5 = '直近5問中' + C.count(l5) + '問正解', n10 = '直近10問中' + C.count(l10) + '問、' + n5;
    if (s.to > s.from) return ['段階' + s.to + 'へ上がりました', n10 + 'でした。次は「' + C.stageTitle(cat, s.to) + '」です。'];
    if (s.to < s.from) return ['段階' + s.to + 'へ戻します', n5 + 'でした。「' + C.stageTitle(cat, s.to) + '」で聴き分けを固めましょう。'];
    if (s.verdict > 0) return ['いちばん上の段階を続けます', n10 + 'でした。'];
    if (s.verdict < 0) return ['段階1を続けます', n5 + 'でした。見本を聴いてから、もう一度試してみましょう。'];
    if (before.length < C.RULE.window) return ['段階' + s.from + 'を続けます（暫定）', 'この段階の記録は' + before.length + '問です。上の段階へ進む判定まで、あと' + (C.RULE.window - before.length) + '問です。'];
    return ['段階' + s.from + 'を続けます', n10 + 'でした。'];
  }
  const resList = () => '<ul class="res">' + ses.results.map((r) => '<li>' + mark(r.correct) + '<span>' + (r.correct ? '正解：' + C.label(r.cat, r.answer)
    : '不正解：正解は' + C.label(r.cat, r.answer) + '／回答は' + C.label(r.cat, r.choice)) + '</span><span>再生' + r.plays + '回' + (r.hint ? '・ヒント' : '') + '</span></li>').join('') + '</ul>';

  function finish() {
    halt();
    const rs = ses.results;
    let mid;
    if (ses.mode === 'diag') {
      const open = C.CAT_IDS.filter((c) => !C.status(st, c).practiced);
      rs.forEach((r) => { r.id = ++st.seq; st.records.push(r); });
      open.forEach((c) => { st.levels[c] = { stage: C.placement(rs.filter((r) => r.cat === c)), since: st.seq }; });
      st.diag = 'done';
      mid = '<div class="lvl"><b>始める段階の目安（暫定）</b>' + C.CAT_IDS.map((c) => '<p>' + C.CATS[c].name + '：2問中' + C.count(rs.filter((r) => r.cat === c)) + '問正解 → 段階' + st.levels[c].stage + (open.includes(c) ? '' : '（練習中のため変更なし）') + '</p>').join('') +
        '<p class="note">各分野2問だけの結果です。練習しながら調整します。</p></div>';
    } else {
      const before = C.stageRecords(st, ses.cat);
      const t = levelText(ses.cat, before, C.settle(st, ses.cat));
      mid = '<div class="lvl"><b>' + t[0] + '</b><p>' + t[1] + '</p></div>';
    }
    logSession(false);
    save();
    const rec = C.recommend(st);
    show('result', '<div class="stack" data-screen-label="結果"><div class="card stack"><div><p class="rec-eye">' + (ses.mode === 'diag' ? 'ミニ診断の結果' : C.CATS[ses.cat].name + 'の結果') + '</p><h1 class="score">' + rs.length + '問中' + C.count(rs) + '問正解</h1></div>' +
      mid + resList() + '</div>' + recCard(rec, 'h2', '次のおすすめ') + '<div class="row"><button class="btn text" id="homeb">ホームへ戻る</button></div></div>', true);
    on('#go', () => startRec(rec));
    on('#skip', () => { st.diag = 'skipped'; save(); home(); });
    on('#homeb', home);
  }

  /* ---------- 音量 ---------- */
  const vol = $('#vol');
  const volOut = () => { $('#volo').textContent = st.volume; };
  vol.value = st.volume; volOut();
  vol.addEventListener('input', () => { st.volume = +vol.value; A.setVolume(st.volume); volOut(); });
  vol.addEventListener('change', save);

  home();
})();
