// Web Audio API synthesizer matching all 12 Godot SFX cues with zero external file latency.
window.AudioManager = (function () {
  const listeners = [];
  let ctx = null;
  let muted = false;
  let lastHoverMs = 0;

  try {
    const raw = localStorage.getItem("read_no_reply_save_v1");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.muted === "boolean") muted = parsed.muted;
    }
  } catch (e) {}

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, endFreq, dur, type, vol, delay = 0) {
    const c = ensureCtx();
    if (!c) return;
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type || "triangle";
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noiseBurst(dur, filterFreq, vol, delay = 0) {
    const c = ensureCtx();
    if (!c) return;
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = filterFreq;
    filter.Q.value = 1.2;
    const g = c.createGain();
    const t0 = c.currentTime + delay;
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(c.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  function play(name, volDb = 0, pitchScale = 1) {
    if (muted) return;
    if (name === "hover") {
      const now = performance.now();
      if (now - lastHoverMs < 70) return;
      lastHoverMs = now;
    }
    const v = Math.min(1, Math.max(0.15, Math.pow(10, volDb / 20)));
    const p = pitchScale || 1;
    switch (name) {
      case "click":
        tone(520 * p, 240 * p, 0.055, "triangle", 0.14 * v);
        break;
      case "hover":
        tone(680 * p, 520 * p, 0.03, "sine", 0.05 * v);
        break;
      case "type":
        tone(820 * p, 400 * p, 0.025, "square", 0.04 * v);
        break;
      case "stamp":
        tone(140 * p, 48 * p, 0.16, "triangle", 0.34 * v);
        noiseBurst(0.09, 620 * p, 0.22 * v);
        break;
      case "paper":
        noiseBurst(0.11, 1800 * p, 0.13 * v);
        break;
      case "ding":
        tone(880 * p, 880 * p, 0.18, "sine", 0.12 * v);
        tone(1320 * p, 1320 * p, 0.22, "sine", 0.09 * v, 0.05);
        break;
      case "read_fail":
        tone(340 * p, 180 * p, 0.18, "sawtooth", 0.1 * v);
        tone(220 * p, 150 * p, 0.2, "sawtooth", 0.08 * v, 0.08);
        break;
      case "coin":
        tone(988 * p, 988 * p, 0.09, "sine", 0.12 * v);
        tone(1319 * p, 1319 * p, 0.24, "sine", 0.14 * v, 0.07);
        break;
      case "alarm":
        tone(560 * p, 420 * p, 0.13, "sawtooth", 0.1 * v);
        tone(560 * p, 420 * p, 0.13, "sawtooth", 0.1 * v, 0.16);
        break;
      case "shatter":
        noiseBurst(0.22, 3200 * p, 0.24 * v);
        tone(1100 * p, 240 * p, 0.18, "sawtooth", 0.09 * v);
        break;
      case "victory":
        tone(523.25 * p, 523.25 * p, 0.14, "triangle", 0.14 * v, 0);
        tone(659.25 * p, 659.25 * p, 0.14, "triangle", 0.14 * v, 0.11);
        tone(783.99 * p, 783.99 * p, 0.14, "triangle", 0.14 * v, 0.22);
        tone(1046.5 * p, 1046.5 * p, 0.36, "triangle", 0.16 * v, 0.33);
        break;
      case "gameover":
        tone(392 * p, 370 * p, 0.22, "triangle", 0.13 * v, 0);
        tone(349.23 * p, 329.63 * p, 0.22, "triangle", 0.13 * v, 0.2);
        tone(261.63 * p, 196 * p, 0.42, "triangle", 0.15 * v, 0.4);
        break;
      default:
        tone(440 * p, 260 * p, 0.06, "triangle", 0.1 * v);
    }
  }

  function setMuted(val) {
    muted = !!val;
    if (window.SaveManager) {
      window.SaveManager.data.muted = muted;
      window.SaveManager.save();
    }
    listeners.forEach((fn) => fn(muted));
  }

  function toggleMute() {
    setMuted(!muted);
    if (!muted) play("click");
  }

  return {
    get muted() { return muted; },
    onMuteChange(fn) { listeners.push(fn); },
    setMuted,
    toggleMute,
    play,
  };
})();
