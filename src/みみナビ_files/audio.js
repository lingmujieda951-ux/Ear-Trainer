/* みみナビ: Web Audio APIによる音の合成(外部音源なし) */
(function (root) {
  'use strict';
  const AC = root.AudioContext || root.webkitAudioContext;

  /* 1音: やわらかい倍音のオシレーター + クリックの出ないエンベロープ */
  function voice(ctx, out, wave, midi, t0, dur, peak) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const end = t0 + dur;
    osc.setPeriodicWave(wave);
    osc.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + 0.025);
    g.gain.linearRampToValueAtTime(peak * 0.6, end - 0.12);
    g.gain.linearRampToValueAtTime(0, end);
    osc.connect(g);
    g.connect(out);
    osc.start(t0);
    osc.stop(end + 0.03);
    return osc;
  }
  function makeWave(ctx) {
    return ctx.createPeriodicWave(new Float32Array(6), new Float32Array([0, 1, 0.32, 0.14, 0.05, 0.02]));
  }
  /* 和音は構成音数に応じて1音ずつを小さくし、合計音量を抑える */
  function schedule(ctx, out, events, t0) {
    const wave = makeWave(ctx);
    const oscs = [];
    events.forEach((e) => {
      const peak = 0.5 / Math.pow(e.notes.length, 0.7);
      e.notes.forEach((n) => oscs.push(voice(ctx, out, wave, n, t0 + e.t, e.dur, peak)));
    });
    return oscs;
  }
  const curve = (v) => Math.pow(Math.max(0, Math.min(100, v)) / 100, 1.5) * 0.9;

  let ctx = null, master = null, current = null, volume = 40, token = 0;

  async function ensure() {
    if (!AC) throw new Error('unsupported');
    if (!ctx || ctx.state === 'closed') {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = curve(volume);
      master.connect(ctx.destination);
    }
    if (ctx.state !== 'running') {
      await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 1500))]);
      if (ctx.state !== 'running') throw new Error('blocked');
    }
  }
  function stop() {
    token++;
    const c = current;
    current = null;
    if (!c) return;
    c.timers.forEach(clearTimeout);
    const now = ctx.currentTime;
    c.bus.gain.setValueAtTime(1, now);
    c.bus.gain.linearRampToValueAtTime(0, now + 0.04);
    c.oscs.forEach((o) => { try { o.stop(now + 0.06); } catch (e) { /* 終了済み */ } });
    setTimeout(() => c.bus.disconnect(), 200);
    if (c.onEnd) c.onEnd(true);
  }
  /* 再生が始まったら true、待機中に停止されたら false */
  async function play(events, opt) {
    stop();
    const mine = token;
    await ensure();
    if (mine !== token) return false;
    const bus = ctx.createGain();
    bus.connect(master);
    const lead = 0.06;
    const oscs = schedule(ctx, bus, events, ctx.currentTime + lead);
    const total = Math.max.apply(null, events.map((e) => e.t + e.dur));
    const me = { bus, oscs, timers: [], onEnd: opt.onEnd };
    current = me;
    events.forEach((e, i) => me.timers.push(setTimeout(() => opt.onEvent && opt.onEvent(e, i), (lead + e.t) * 1000)));
    me.timers.push(setTimeout(() => {
      if (current !== me) return;
      current = null;
      bus.disconnect();
      if (me.onEnd) me.onEnd(false);
    }, (lead + total) * 1000 + 60));
    return true;
  }
  function setVolume(v) {
    volume = v;
    if (master) master.gain.setTargetAtTime(curve(v), ctx.currentTime, 0.02);
  }
  root.MimiAudio = { play, stop, setVolume, schedule, curve, state: () => (ctx ? ctx.state : 'none') };
})(typeof window !== 'undefined' ? window : globalThis);
