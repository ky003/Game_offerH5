// AudioManager: plays the original 12 Godot .wav SFX files using Web Audio API
// (decoded AudioBuffers for zero-cutoff polyphony and instant playback), with a
// per-sound HTMLAudioElement clone pool fallback for file:// local opens.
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
  const buffers = {};      // key -> AudioBuffer (Web Audio primary path)
  const audioPools = {};   // key -> HTMLAudioElement[] (per-sound fallback pool)
  const MAX_POOL_PER_SFX = 4;

  let muted = false;
  let lastHoverMs = 0;
  let ctx = null;
  let decodingStarted = false;
  let isFileProtocol = false;

  try {
    isFileProtocol = window.location && window.location.protocol === "file:";
  } catch (e) {}

  try {
    const raw = localStorage.getItem("read_no_reply_save_v1");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.muted === "boolean") muted = parsed.muted;
    }
  } catch (e) {}

  // Pre-build per-sound HTMLAudioElement pools (never swap src during playback)
  Object.keys(SFX_PATHS).forEach((key) => {
    const path = SFX_PATHS[key];
    const list = [];
    const first = new Audio(path);
    first.preload = "auto";
    list.push(first);
    audioPools[key] = list;
  });

  function ensureContext() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    } catch (e) {
      ctx = null;
    }
    return ctx;
  }

  function decodeAllBuffers() {
    if (decodingStarted || isFileProtocol) return;
    const ac = ensureContext();
    if (!ac) return;
    decodingStarted = true;

    Object.keys(SFX_PATHS).forEach((key) => {
      fetch(SFX_PATHS[key])
        .then((res) => {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.arrayBuffer();
        })
        .then((arr) => ac.decodeAudioData(arr))
        .then((buf) => {
          buffers[key] = buf;
        })
        .catch(() => {
          // Silently fall back to per-sound HTMLAudioElement pool for this SFX
        });
    });
  }

  function unlockAudio() {
    const ac = ensureContext();
    if (ac && ac.state === "suspended") {
      ac.resume().catch(() => {});
    }
    decodeAllBuffers();
  }

  // Keep unlock resilient across touch/mouse/keyboard & tab switches
  ["pointerdown", "touchstart", "mousedown", "keydown"].forEach((ev) => {
    window.addEventListener(ev, unlockAudio, { passive: true });
  });

  // Start decoding eagerly on http/https (GitHub Pages, local server)
  if (!isFileProtocol) {
    decodeAllBuffers();
  }

  function playViaHtmlAudio(key, vol, pitch) {
    const pool = audioPools[key];
    if (!pool || pool.length === 0) return;

    // Pick an idle (paused or ended) player for this SFX so we never cut off an active sound
    let player = null;
    for (let i = 0; i < pool.length; i++) {
      if (pool[i].paused || pool[i].ended) {
        player = pool[i];
        break;
      }
    }
    if (!player && pool.length < MAX_POOL_PER_SFX) {
      player = pool[0].cloneNode();
      player.preload = "auto";
      pool.push(player);
    }
    if (!player) {
      player = pool[0];
    }

    try {
      player.volume = vol;
      player.playbackRate = pitch;
      try {
        player.currentTime = 0;
      } catch (e) {}
      const pr = player.play();
      if (pr && typeof pr.catch === "function") {
        pr.catch(() => {});
      }
    } catch (e) {}
  }

  function play(name, volDb = 0, pitchScale = 1) {
    if (muted) return;
    if (!SFX_PATHS[name]) return;

    if (name === "hover") {
      const now = performance.now();
      if (now - lastHoverMs < 70) return;
      lastHoverMs = now;
    }

    const vol = Math.min(1, Math.max(0.05, Math.pow(10, volDb / 20)));
    const pitch = pitchScale || 1;

    // Primary path: Web Audio API decoded AudioBuffer (zero cutoff, true polyphony)
    const buf = buffers[name];
    if (buf) {
      const ac = ensureContext();
      if (ac) {
        if (ac.state === "suspended") {
          ac.resume().catch(() => {});
        }
        try {
          const src = ac.createBufferSource();
          const gain = ac.createGain();
          src.buffer = buf;
          src.playbackRate.value = pitch;
          gain.gain.value = vol;
          src.connect(gain);
          gain.connect(ac.destination);
          src.onended = () => {
            try { src.disconnect(); } catch (e) {}
            try { gain.disconnect(); } catch (e) {}
          };
          src.start(0);
          return;
        } catch (e) {
          // Fall through to HTMLAudio fallback
        }
      }
    }

    // Fallback path: per-sound HTMLAudio clone pool (no src reassignment, no cross-sound cutoff)
    playViaHtmlAudio(name, vol, pitch);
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
