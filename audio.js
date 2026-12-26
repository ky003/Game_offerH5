// AudioManager: plays the original 12 Godot .wav SFX files with an 8-player pool,
// matching audio_manager.gd 1:1 (plus graceful Web Audio fallback if a file cannot play).
window.AudioManager = (function () {
  const SFX_PATHS = {
    click: "assets/audio/click.wav",
    hover: "assets/audio/hover.wav",
    type: "assets/audio/type.wav",
    stamp: "assets/audio/stamp.wav",
    paper: "assets/audio/paper.wav",
    ding: "assets/audio/ding.wav",
    read_fail: "assets/audio/read_fail.wav",
    coin: "assets/audio/coin.wav",
    alarm: "assets/audio/alarm.wav",
    shatter: "assets/audio/shatter.wav",
    victory: "assets/audio/victory.wav",
    gameover: "assets/audio/gameover.wav",
  };

  const listeners = [];
  const pool = [];
  let nextIdx = 0;
  let muted = false;
  let lastHoverMs = 0;
  let unlocked = false;
  let fallbackCtx = null;

  try {
    const raw = localStorage.getItem("read_no_reply_save_v1");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.muted === "boolean") muted = parsed.muted;
    }
  } catch (e) {}

  // Pre-create pooled Audio elements matching Godot's 8 AudioStreamPlayers
  for (let i = 0; i < 8; i++) {
    const a = new Audio();
    a.preload = "auto";
    pool.push(a);
  }

  // Preload SFX into browser cache
  const preloaded = {};
  Object.keys(SFX_PATHS).forEach((key) => {
    const a = new Audio(SFX_PATHS[key]);
    a.preload = "auto";
    preloaded[key] = a;
  });

  function unlockAudio() {
    if (unlocked) return;
    unlocked = true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC && !fallbackCtx) fallbackCtx = new AC();
      if (fallbackCtx && fallbackCtx.state === "suspended") fallbackCtx.resume().catch(() => {});
    } catch (e) {}
  }

  window.addEventListener("pointerdown", unlockAudio, { once: true, passive: true });
  window.addEventListener("touchstart", unlockAudio, { once: true, passive: true });

  function fallbackBeep(name, vol, pitch) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!fallbackCtx) fallbackCtx = new AC();
      if (fallbackCtx.state === "suspended") fallbackCtx.resume().catch(() => {});
      const t0 = fallbackCtx.currentTime;
      const osc = fallbackCtx.createOscillator();
      const g = fallbackCtx.createGain();
      osc.type = name === "stamp" ? "triangle" : "sine";
      osc.frequency.setValueAtTime((name === "stamp" ? 130 : 520) * pitch, t0);
      osc.frequency.exponentialRampToValueAtTime((name === "stamp" ? 48 : 260) * pitch, t0 + 0.08);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.18 * vol, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
      osc.connect(g);
      g.connect(fallbackCtx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.13);
    } catch (e) {}
  }

  function play(name, volDb = 0, pitchScale = 1) {
    if (muted) return;
    const path = SFX_PATHS[name];
    if (!path) return;
    if (name === "hover") {
      const now = performance.now();
      if (now - lastHoverMs < 70) return;
      lastHoverMs = now;
    }
    const vol = Math.min(1, Math.max(0.05, Math.pow(10, volDb / 20)));
    const p = pitchScale || 1;
    try {
      const player = pool[nextIdx];
      nextIdx = (nextIdx + 1) % pool.length;
      player.pause();
      player.src = path;
      player.currentTime = 0;
      player.volume = vol;
      player.playbackRate = p;
      const pr = player.play();
      if (pr && typeof pr.catch === "function") {
        pr.catch(() => fallbackBeep(name, vol, p));
      }
    } catch (e) {
      fallbackBeep(name, vol, p);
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
