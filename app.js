/* 《已读不回：求职大冒险》 H5 1:1 主程序 (移植自 Godot 4.8 全套界面与逻辑) */
(function () {
  "use strict";

  const GD = window.GameData;
  const SM = window.SaveManager;
  const AM = window.AudioManager;

  // ========================= HELPERS =========================
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const pickRand = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const fmtMoney = (n) => "¥" + Math.round(n).toLocaleString("zh-CN");

  function countAllQuotes() {
    let total = 0;
    Object.values(GD.ACT3_TASKS).forEach((arr) => { total += arr.length; });
    total += GD.INTERVIEW_QUESTIONS.act4_shared.length;
    total += GD.INTERVIEW_QUESTIONS.act4_programmer.length;
    total += GD.INTERVIEW_QUESTIONS.act4_design.length;
    total += GD.INTERVIEW_QUESTIONS.act4_admin.length;
    total += GD.INTERVIEW_QUESTIONS.act5_boss.length;
    total += GD.BOSS_ATTACKS.length;
    return total;
  }

  function collectAllQuotes() {
    const list = [];
    ["programmer", "design", "admin"].forEach((k) => {
      (GD.ACT3_TASKS[k] || []).forEach((t) => {
        if (t.quote_id) list.push({ id: t.quote_id, title: t.title, body: t.desc, hint: t.quote_hint || "第 3 幕笔试" });
      });
    });
    const iq = GD.INTERVIEW_QUESTIONS;
    ["act4_shared", "act4_programmer", "act4_design", "act4_admin", "act5_boss"].forEach((k) => {
      (iq[k] || []).forEach((q) => {
        if (q.quote_id) list.push({ id: q.quote_id, title: q.speaker_title, body: q.question, hint: q.quote_hint || "面试环节" });
      });
    });
    GD.BOSS_ATTACKS.forEach((a) => {
      if (a.quote_id) list.push({ id: a.quote_id, title: `HR 谈薪 · ${a.title}`, body: a.line, hint: a.quote_hint || "第 6 幕 HR 谈薪战" });
    });
    return list;
  }

  // ========================= DOM REFS =========================
  const shakeRoot = $("#shake-root");
  const hudBar = $("#hud-bar");
  const contentHost = $("#content-host");
  const sideFabBar = $("#side-fab-bar");
  const danmakuLayer = $("#danmaku-layer");
  const danmakuTag = $("#danmaku-tag");
  const danmakuLane = $("#danmaku-lane");
  const danmakuEmpty = $("#danmaku-empty");
  const stampRingSvg = $("#stamp-ring-svg");
  const stampHolder = $("#stamp-holder");
  const stampInner = $("#stamp-inner");
  const stampLabel = $("#stamp-label");
  const modalRoot = $("#modal-root");

  // Preserve scrollTop of root & any inner scrollable containers across innerHTML re-renders
  function preserveScroll(root, fn, scrollSelectors = []) {
    const rootTop = root ? root.scrollTop : 0;
    const saved = {};
    scrollSelectors.forEach((sel) => {
      const n = root ? root.querySelector(sel) : null;
      if (n) saved[sel] = n.scrollTop;
    });
    fn();
    if (root) root.scrollTop = rootTop;
    scrollSelectors.forEach((sel) => {
      const n = root ? root.querySelector(sel) : null;
      if (n && sel in saved) n.scrollTop = saved[sel];
    });
  }

  // ========================= GLOBAL STATE =========================
  const gc = window.createGameController();
  let currentScreen = "title";
  let pendingFortune = null;
  let fortuneRolls = 0;
  let act6ItemCallback = null;
  let modalStack = [];

  // ========================= DANMAKU LAYER =========================
  const Danmaku = (function () {
    let activePills = [];
    let rafId = null;
    let lastTs = 0;
    let nextLane = 0;
    const LANE_Y = [4, 28];

    function step(ts) {
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      for (let i = activePills.length - 1; i >= 0; i--) {
        const p = activePills[i];
        p.x -= p.speed * dt;
        p.el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`;
        if (p.x + p.width < -24) {
          p.el.remove();
          activePills.splice(i, 1);
        }
      }
      if (activePills.length === 0) {
        danmakuEmpty.classList.remove("hidden");
        rafId = null;
        lastTs = 0;
        return;
      }
      rafId = requestAnimationFrame(step);
    }

    function push(text, color = "#D63638") {
      if (!text) return;
      danmakuEmpty.classList.add("hidden");
      const laneW = danmakuLane.clientWidth || 320;
      const laneIdx = nextLane % 2;
      nextLane += 1;
      let startX = laneW + 10;
      for (const p of activePills) {
        if (p.lane === laneIdx) {
          startX = Math.max(startX, p.x + p.width + 26);
        }
      }

      const el = document.createElement("div");
      el.className = "danmaku-pill";
      el.style.borderColor = color;
      el.textContent = text;
      el.style.transform = `translate3d(${startX}px, ${LANE_Y[laneIdx]}px, 0)`;
      danmakuLane.appendChild(el);
      const width = el.offsetWidth || text.length * 13 + 22;

      activePills.push({
        el,
        lane: laneIdx,
        x: startX,
        y: LANE_Y[laneIdx],
        width,
        speed: 86 + Math.random() * 24,
      });

      danmakuTag.classList.add("pulse");
      danmakuTag.style.borderColor = color;
      setTimeout(() => {
        danmakuTag.classList.remove("pulse");
        danmakuTag.style.borderColor = "";
      }, 240);

      if (!rafId) {
        lastTs = 0;
        rafId = requestAnimationFrame(step);
      }
    }

    function pushMany(arr, color = "#D63638") {
      if (!Array.isArray(arr)) return;
      arr.forEach((t, idx) => {
        setTimeout(() => push(t, color), idx * 520);
      });
    }

    function clear() {
      activePills.forEach((p) => p.el.remove());
      activePills = [];
      danmakuEmpty.classList.remove("hidden");
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTs = 0;
    }

    return { push, pushMany, clear };
  })();

  // ========================= STAMP OVERLAY & SHAKE =========================
  const Stamp = (function () {
    let timer = null;
    let shakeTimer = null;

    function triggerShake(intensity = 6, duration = 260) {
      if (shakeTimer) clearInterval(shakeTimer);
      const start = performance.now();
      shakeTimer = setInterval(() => {
        const elapsed = performance.now() - start;
        if (elapsed >= duration) {
          clearInterval(shakeTimer);
          shakeTimer = null;
          shakeRoot.style.transform = "";
          return;
        }
        const decay = 1 - elapsed / duration;
        const dx = (Math.random() * 2 - 1) * intensity * decay;
        const dy = (Math.random() * 2 - 1) * intensity * decay;
        shakeRoot.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
      }, 16);
    }

    function spawnRings(color) {
      const cx = 50;
      const cy = 44;
      stampRingSvg.innerHTML = "";
      [0, 80].forEach((delay, idx) => {
        setTimeout(() => {
          const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
          circle.setAttribute("cx", String(cx));
          circle.setAttribute("cy", String(cy));
          circle.setAttribute("r", "4");
          circle.setAttribute("fill", "none");
          circle.setAttribute("stroke", color);
          circle.setAttribute("stroke-width", idx === 0 ? "1.6" : "0.9");
          circle.setAttribute("opacity", "0.75");
          circle.style.transition = "all 0.42s ease-out";
          stampRingSvg.appendChild(circle);
          requestAnimationFrame(() => {
            circle.setAttribute("r", idx === 0 ? "28" : "38");
            circle.setAttribute("opacity", "0");
          });
          setTimeout(() => circle.remove(), 460);
        }, delay);
      });
    }

    function show(text, color = "#D63638", shakeIntensity = 6) {
      if (timer) clearTimeout(timer);
      AM.play("stamp");
      stampLabel.textContent = text;
      stampLabel.style.color = color;
      stampHolder.style.borderColor = color;
      stampInner.style.borderColor = color;

      const rot = (Math.random() * 20 - 10).toFixed(1);
      stampHolder.style.left = "50%";
      stampHolder.style.top = "44%";
      stampHolder.style.transition = "none";
      stampHolder.style.opacity = "0";
      stampHolder.style.transform = `translate(-50%, -50%) rotate(${rot}deg) scale(1.85)`;
      stampHolder.classList.remove("hidden");

      requestAnimationFrame(() => {
        stampHolder.style.transition = "transform 0.16s cubic-bezier(0.2, 1.4, 0.4, 1), opacity 0.12s ease-out";
        stampHolder.style.opacity = "1";
        stampHolder.style.transform = `translate(-50%, -50%) rotate(${rot}deg) scale(1)`;
      });

      spawnRings(color);
      if (shakeIntensity > 0) triggerShake(shakeIntensity, 240);

      timer = setTimeout(() => {
        stampHolder.style.transition = "opacity 0.28s ease, transform 0.28s ease";
        stampHolder.style.opacity = "0";
        stampHolder.style.transform = `translate(-50%, -50%) rotate(${rot}deg) scale(1.12)`;
        setTimeout(() => stampHolder.classList.add("hidden"), 290);
      }, 650);
    }

    return { show, triggerShake };
  })();

  // ========================= HUD BAR =========================
  function renderHud(snap, deltas) {
    const s = snap || gc.getSnapshot();
    const track = gc.getTrack();
    const soundIcon = AM.muted ? "assets/images/icon_mute.svg" : "assets/images/icon_sound.svg";
    const moneyDanger = s.money <= 800 ? "danger" : "";
    const mindDanger = s.mind <= 22 ? "danger" : "";
    const digDanger = s.dignity <= 22 ? "danger" : "";

    const comboHtml = s.combo_count >= 2 ? `<span class="hud-combo-pill">连击 x${s.combo_count}</span>` : "";
    const shieldHtml = s.shield_active ? `<span class="hud-shield-pill">🛡 护盾</span>` : "";

    hudBar.innerHTML = `
      <div class="hud-row1">
        <div class="hud-left">
          <span class="hud-act-pill">${esc(gc.stage_title)}</span>
          <span class="hud-track-lbl">${esc(track.name)}</span>
        </div>
        ${comboHtml}
        ${shieldHtml}
        <span class="hud-ev-chip" title="剩余 JD 截图证据">
          <img src="assets/images/icon_flag.svg" alt="" style="width:13px;height:13px;" />
          ${s.evidence_count}
        </span>
        <button class="hud-util-btn" id="hud-btn-codex" title="图鉴">
          <img src="assets/images/icon_book.svg" alt="" class="btn-icon" style="width:15px;height:15px;" />
        </button>
        <button class="hud-util-btn" id="hud-btn-sound" title="音效开关">
          <img src="${soundIcon}" alt="" class="btn-icon" style="width:15px;height:15px;" />
        </button>
        <button class="hud-util-btn" id="hud-btn-home" title="返回首页">🏠</button>
      </div>
      <div class="hud-row2">
        <div class="stat-gauge ${moneyDanger}" id="gauge-money">
          <div class="stat-top">
            <span class="stat-label-grp"><img src="assets/images/icon_wallet.svg" alt="" /><span class="stat-name">存款</span></span>
          </div>
          <div class="stat-val" style="color:${s.money <= 800 ? "#D63638" : "#9A5B0D"}">${fmtMoney(s.money)}</div>
          <div class="stat-bar-bg"><div class="stat-bar-fill" style="width:${clamp((s.money / s.max_money) * 100, 0, 100)}%;background:${s.money <= 800 ? "#D63638" : "#D98218"}"></div></div>
        </div>
        <div class="stat-gauge ${mindDanger}" id="gauge-mind">
          <div class="stat-top">
            <span class="stat-label-grp"><img src="assets/images/icon_mind.svg" alt="" /><span class="stat-name">心态</span></span>
          </div>
          <div class="stat-val" style="color:${s.mind <= 22 ? "#D63638" : "#1F8A70"}">${s.mind}</div>
          <div class="stat-bar-bg"><div class="stat-bar-fill" style="width:${clamp(s.mind, 0, 100)}%;background:${s.mind <= 22 ? "#D63638" : "#1F8A70"}"></div></div>
        </div>
        <div class="stat-gauge ${digDanger}" id="gauge-dignity">
          <div class="stat-top">
            <span class="stat-label-grp"><img src="assets/images/icon_dignity.svg" alt="" /><span class="stat-name">尊严</span></span>
          </div>
          <div class="stat-val" style="color:${s.dignity <= 22 ? "#D63638" : "#2563EB"}">${s.dignity}</div>
          <div class="stat-bar-bg"><div class="stat-bar-fill" style="width:${clamp(s.dignity, 0, 100)}%;background:${s.dignity <= 22 ? "#D63638" : "#2563EB"}"></div></div>
        </div>
        <div class="stat-gauge" id="gauge-offer">
          <div class="stat-top">
            <span class="stat-label-grp"><img src="assets/images/icon_offer.svg" alt="" /><span class="stat-name">Offer</span></span>
          </div>
          <div class="stat-val" style="color:#C98A09">${s.offer}%</div>
          <div class="stat-bar-bg"><div class="stat-bar-fill" style="width:${clamp(s.offer, 0, 100)}%;background:#C98A09"></div></div>
        </div>
      </div>
    `;

    // Render floating right-side Props & Effects buttons
    sideFabBar.innerHTML = `
      <button class="side-fab-btn" id="fab-btn-props" title="道具背包">
        <img src="assets/images/icon_bag.svg" alt="" />
        <span>道具</span>
        ${s.items_count > 0 ? `<span class="side-fab-badge">${s.items_count}</span>` : ""}
      </button>
      <button class="side-fab-btn effects" id="fab-btn-effects" title="当前加成与负面效果">
        <img src="assets/images/icon_hint.svg" alt="" />
        <span>状态</span>
        ${s.perks_count > 0 ? `<span class="side-fab-badge">${s.perks_count}</span>` : ""}
      </button>
    `;

    $("#fab-btn-props", sideFabBar).onclick = () => {
      AM.play("click");
      openPropsModal(currentScreen === "act6" ? act6ItemCallback : null);
    };
    $("#fab-btn-effects", sideFabBar).onclick = () => {
      AM.play("click");
      openRunEffectsModal();
    };
    $("#hud-btn-codex", hudBar).onclick = () => {
      AM.play("click");
      openCodexModal();
    };
    $("#hud-btn-sound", hudBar).onclick = () => {
      AM.toggleMute();
      AM.play("click");
      renderHud();
    };
    $("#hud-btn-home", hudBar).onclick = () => {
      AM.play("click");
      openHomeConfirmModal();
    };

    if (deltas && typeof deltas === "object") {
      showFloatDelta("gauge-money", deltas.money ? `${deltas.money > 0 ? "+" : "-"}¥${Math.abs(deltas.money)}` : "", deltas.money >= 0);
      showFloatDelta("gauge-mind", deltas.mind_blocked ? "护盾免疫!" : deltas.mind ? `${deltas.mind > 0 ? "+" : ""}${deltas.mind}` : "", deltas.mind_blocked || deltas.mind >= 0);
      showFloatDelta("gauge-dignity", deltas.dignity ? `${deltas.dignity > 0 ? "+" : ""}${deltas.dignity}` : "", deltas.dignity >= 0);
      showFloatDelta("gauge-offer", deltas.offer ? `${deltas.offer > 0 ? "+" : ""}${deltas.offer}%` : "", deltas.offer >= 0);
    }
  }

  function showFloatDelta(gaugeId, text, positive) {
    if (!text) return;
    const g = document.getElementById(gaugeId);
    if (!g) return;
    const f = document.createElement("div");
    f.className = "float-delta";
    f.style.color = positive ? "#1F8A70" : "#D63638";
    f.textContent = text;
    g.appendChild(f);
    setTimeout(() => f.remove(), 950);
  }

  function setChromeVisible(show) {
    hudBar.classList.toggle("hidden", !show);
    sideFabBar.classList.toggle("hidden", !show);
    danmakuLayer.classList.toggle("hidden", !show);
  }

  // Subscribe to controller events
  gc.on("stats", (snap, deltas) => {
    if (!hudBar.classList.contains("hidden")) renderHud(snap, deltas);
  });
  gc.on("stage", () => {
    if (!hudBar.classList.contains("hidden")) renderHud();
  });
  gc.on("danger", (statName) => {
    AM.play("alarm", -6);
    Danmaku.push(`⚠️ 警告：你的【${statName}】快见底了！`, "#D63638");
  });
  gc.on("instantEnd", (endingId) => {
    AM.play("gameover");
    setTimeout(() => showEndingScreen(endingId), 420);
  });

  // ========================= MODALS =========================
  function pushModal(overlayEl) {
    modalRoot.appendChild(overlayEl);
    modalStack.push(overlayEl);
    overlayEl.addEventListener("click", (e) => {
      if (e.target === overlayEl) closeTopModal();
    });
  }

  function closeTopModal() {
    const el = modalStack.pop();
    if (el) el.remove();
  }

  function closeAllModals() {
    while (modalStack.length) modalStack.pop().remove();
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modalStack.length > 0) {
      closeTopModal();
    } else if (e.key.toLowerCase() === "m" && e.target.tagName !== "INPUT" && e.target.tagName !== "TEXTAREA") {
      AM.toggleMute();
      if (!hudBar.classList.contains("hidden")) renderHud();
      if (currentScreen === "title") {
        const icon = $(".title-sound-icon");
        if (icon) icon.src = AM.muted ? "assets/images/icon_mute.svg" : "assets/images/icon_sound.svg";
      }
    }
  });

  function openCodexModal() {
    let tab = "ending";
    const showHints = { ending: false, redflag: false, quote: false };
    const allQuotes = collectAllQuotes();
    const allEndings = Object.values(GD.ENDINGS);
    const allFlags = Object.entries(GD.ALL_RED_FLAGS);

    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    const card = document.createElement("div");
    card.className = "modal-card";
    overlay.appendChild(card);

    function draw() {
      const eCount = SM.data.endings_unlocked.length;
      const fCount = SM.data.red_flags_unlocked.length;
      const qCount = SM.data.quotes_unlocked.length;
      let itemsHtml = "";

      if (tab === "ending") {
        const headerLine = `<div style="font-size:13px;font-weight:700;color:var(--ink-soft);margin-bottom:2px;">已解锁结局：${eCount} / ${allEndings.length}（点击右上角「提示」查看未解锁条件）</div>`;
        itemsHtml = headerLine + allEndings
          .map((end) => {
            const unlocked = SM.data.endings_unlocked.includes(end.id);
            if (unlocked) {
              return `<div class="modal-item" style="background:var(--card-warm);border-color:${end.color};border-width:2px;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <span class="badge" style="background:${end.color};color:#FFFDF8;">${esc(end.rank)}</span>
                  <strong>${esc(end.title)}</strong>
                  <span style="font-size:12px;color:var(--ink-soft);margin-left:auto;">${esc(end.tag)}</span>
                </div>
                <div style="font-size:12px;color:var(--ink-soft);line-height:1.45;">达成条件：${esc(end.hint || "")}</div>
              </div>`;
            }
            return `<div class="modal-item">
              <div style="display:flex;align-items:center;gap:6px;">
                <span class="badge" style="background:var(--border-dark);color:#FFFDF8;">?</span>
                <strong style="color:var(--ink-muted);">？？？尚未触发</strong>
              </div>
              ${showHints.ending
                ? `<div class="hint-strip">提示：${esc(end.hint || "尝试不同赛道和选择路线")}</div>`
                : `<div style="font-size:12px;color:var(--ink-muted);">多尝试不同抉择与岗位线即可解锁</div>`}
            </div>`;
          })
          .join("");
      } else if (tab === "redflag") {
        const headerLine = `<div style="font-size:13px;font-weight:700;color:var(--ink-soft);margin-bottom:2px;">已识破黑话红旗：${fCount} / ${allFlags.length}（点击右上角「提示」查看出现位置）</div>`;
        itemsHtml = headerLine + allFlags
          .map(([id, f]) => {
            const unlocked = SM.data.red_flags_unlocked.includes(id);
            if (unlocked) {
              return `<div class="modal-item" style="background:var(--red-soft);border-color:var(--red);">
                <div style="font-size:14px;font-weight:800;color:var(--red-dark);">【已收录】 ${esc(f.title)}</div>
                <div style="font-size:13px;color:var(--ink);line-height:1.4;">大白话：${esc(f.plain)}</div>
                <div style="font-size:12px;color:var(--ink-soft);line-height:1.4;">出现位置：${esc(f.hint || "")}</div>
              </div>`;
            }
            return `<div class="modal-item">
              <div style="font-size:14px;font-weight:700;color:var(--ink-muted);">【未发现】 某句常见招聘黑话</div>
              ${showHints.redflag
                ? `<div class="hint-strip">提示：${esc(f.hint || "在第一幕 JD 排雷中仔细看看！")}</div>`
                : `<div style="font-size:12px;color:var(--ink-muted);">在第一幕 JD 排雷中找出它吧！</div>`}
            </div>`;
          })
          .join("");
      } else {
        const headerLine = `<div style="font-size:13px;font-weight:700;color:var(--ink-soft);margin-bottom:2px;">已遭遇奇葩名言：${qCount} / ${allQuotes.length}（点击右上角「提示」查看解锁幕数）</div>`;
        itemsHtml = headerLine + allQuotes
          .map((q) => {
            const unlocked = SM.data.quotes_unlocked.includes(q.id);
            if (unlocked) {
              return `<div class="modal-item" style="background:var(--card-warm);border-color:var(--border-dark);">
                <div style="font-size:14px;font-weight:700;color:var(--blue);">${esc(q.title)}</div>
                <div style="font-size:13px;color:var(--ink);line-height:1.4;">${esc(q.body)}</div>
                <div style="font-size:12px;color:var(--ink-soft);">解锁来源：${esc(q.hint)}</div>
              </div>`;
            }
            return `<div class="modal-item">
              <div style="font-size:14px;font-weight:700;color:var(--ink-muted);">？？？未知面试名场面</div>
              ${showHints.quote
                ? `<div class="hint-strip">提示：${esc(q.hint)}</div>`
                : `<div style="font-size:12px;color:var(--ink-muted);">多体验不同岗位线解锁全部名言</div>`}
            </div>`;
          })
          .join("");
      }

      card.innerHTML = `
        <div class="modal-head">
          <img src="assets/images/icon_book.svg" alt="" />
          <span class="modal-title">《牛马防坑图鉴》</span>
          <button id="codex-hint-btn" style="font-size:12px;padding:5px 10px;${showHints[tab] ? "background:var(--gold);color:#FFFDF8;border-color:var(--gold);" : "background:var(--gold-soft);color:#9A6C07;border-color:var(--gold);"}">
            <img src="assets/images/icon_hint.svg" alt="" class="btn-icon" style="width:15px;height:15px;" />
            <span>${showHints[tab] ? "隐藏提示" : "提示"}</span>
          </button>
          <button id="codex-close-btn" style="padding:5px 10px;">关闭</button>
        </div>
        <div class="modal-tabs">
          <button data-tab="ending" class="${tab === "ending" ? "active" : ""}">结局收集</button>
          <button data-tab="redflag" class="${tab === "redflag" ? "active" : ""}">JD 黑话红旗</button>
          <button data-tab="quote" class="${tab === "quote" ? "active" : ""}">奇葩面试档案</button>
        </div>
        <div class="modal-scroll">${itemsHtml}</div>
      `;

      card.querySelectorAll(".modal-tabs button").forEach((btn) => {
        btn.onclick = () => {
          AM.play("paper");
          tab = btn.dataset.tab;
          draw();
        };
      });
      $("#codex-hint-btn", card).onclick = () => {
        showHints[tab] = !showHints[tab];
        AM.play(showHints[tab] ? "coin" : "click");
        preserveScroll(card, draw, [".modal-scroll"]);
      };
      $("#codex-close-btn", card).onclick = () => {
        AM.play("click");
        closeTopModal();
      };
    }

    draw();
    pushModal(overlay);
  }

  function openPropsModal(onUseCallback) {
    const canUseNow = currentScreen === "act4" || currentScreen === "act5" || currentScreen === "act6";
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    const card = document.createElement("div");
    card.className = "modal-card";
    overlay.appendChild(card);

    function draw() {
      const hintText = canUseNow
        ? "点击「使用」立即在当前回合触发效果（道具消耗后不返还）："
        : "目前处于非交锋界面，你持有的道具会在面试和谈薪战中大显身手：";
      const itemsHtml =
        gc.items.length === 0
          ? `<div class="modal-item" style="text-align:center;color:var(--ink-muted);padding:24px;white-space:pre-line;">背包空空如也～\n在对话里勇敢怼人、完成水印防御或遇上猎头插曲可获得新道具。</div>`
          : gc.items
              .map((id, idx) => {
                const it = GD.ITEMS[id];
                if (!it) return "";
                return `<div class="modal-item" style="background:${it.soft};border-color:${it.color};border-width:2px;">
                  <div style="display:flex;align-items:center;gap:8px;">
                    <strong style="color:${it.color};flex:1;">${esc(it.name)}</strong>
                    <button data-idx="${idx}" data-id="${esc(id)}" class="btn-primary" style="background:${it.color};border-color:${it.color};padding:5px 12px;font-size:12px;" ${canUseNow ? "" : "disabled"}>使用</button>
                  </div>
                  <div style="font-size:12px;color:var(--ink-soft);line-height:1.4;">${esc(it.desc)}</div>
                </div>`;
              })
              .join("");

      card.innerHTML = `
        <div class="modal-head">
          <img src="assets/images/icon_bag.svg" alt="" />
          <span class="modal-title">防身道具箱</span>
          <button id="props-close-btn" style="padding:5px 10px;">关闭</button>
        </div>
        <div style="font-size:13px;color:var(--ink-soft);line-height:1.4;">${hintText}</div>
        <div class="modal-scroll">${itemsHtml}</div>
      `;

      card.querySelectorAll("button[data-id]").forEach((btn) => {
        btn.onclick = () => {
          if (!canUseNow) return;
          const id = btn.dataset.id;
          const res = gc.useItem(id);
          if (!res) return;
          AM.play("ding");
          Stamp.show(res.stamp, GD.ITEMS[id].color, 5);
          Danmaku.push(res.text, GD.ITEMS[id].color);
          closeTopModal();
          if (typeof onUseCallback === "function") onUseCallback(res, id);
        };
      });
      $("#props-close-btn", card).onclick = () => {
        AM.play("click");
        closeTopModal();
      };
    }

    draw();
    pushModal(overlay);
  }

  function openRunEffectsModal(titleText = "本局抽签 / 抽卡总效果") {
    const counts = {};
    gc.active_perks.forEach((p) => { counts[p] = (counts[p] || 0) + 1; });

    const mindMul = (gc.hasPerk("perk_mind_guard") ? 0.8 : 1) * (gc.hasPerk("debuff_mind_fragile") ? 1.3 : 1);
    const digMul = (gc.hasPerk("perk_dignity_guard") ? 0.8 : 1) * (gc.hasPerk("debuff_dignity_fragile") ? 1.3 : 1);
    const costMul = (gc.hasPerk("perk_living_discount") ? 0.75 : 1) * (gc.hasPerk("debuff_living_tax") ? 1.8 : 1);
    const pieDmgBonus = gc.countPerk("perk_pie_dmg") * 3;
    const salNet = gc.countPerk("perk_salary_boost") * 200 - gc.countPerk("debuff_salary_cut") * 250;
    const comboBonus = gc.countPerk("perk_combo_double") * 3;
    const shieldAdd = gc.countPerk("debuff_pie_shield") * 40;
    const rerollLoss = gc.countPerk("debuff_reroll_loss");

    const fmtMul = (m) => {
      const pct = Math.round((m - 1) * 100);
      return `×${m.toFixed(2)}（${Math.abs(m - 1) < 0.01 ? "正常" : (pct >= 0 ? `+${pct}%` : `${pct}%`)}）`;
    };
    const sumRows = [
      ["心态受伤倍率", fmtMul(mindMul), mindMul > 1.01 ? "#D63638" : mindMul < 0.99 ? "#1F8A70" : "#7A818C"],
      ["尊严受伤倍率", fmtMul(digMul), digMul > 1.01 ? "#D63638" : digMul < 0.99 ? "#1F8A70" : "#7A818C"],
      ["转场开销倍率", fmtMul(costMul), costMul > 1.01 ? "#D63638" : costMul < 0.99 ? "#1F8A70" : "#7A818C"],
      ["谈薪每次加薪修正", `${salNet >= 0 ? "+" : "-"}¥${Math.abs(salNet)}`, salNet < 0 ? "#D63638" : salNet > 0 ? "#1F8A70" : "#7A818C"],
      ["谈薪破盾伤害加成", `+${pieDmgBonus}`, pieDmgBonus > 0 ? "#1F8A70" : "#7A818C"],
      ["连击 x2+ 额外破盾", `+${comboBonus}`, comboBonus > 0 ? "#1F8A70" : "#7A818C"],
      ["HR 初始护盾修正", `${shieldAdd >= 0 ? "+" : ""}${shieldAdd}`, shieldAdd > 0 ? "#D63638" : "#7A818C"],
      ["第 2 幕刷新次数", `${-rerollLoss >= 0 ? "+" : ""}${-rerollLoss}`, rerollLoss > 0 ? "#D63638" : "#7A818C"],
    ]
      .map(
        ([k, v, c]) => `<div class="effect-sum-row"><span>${esc(k)}</span><strong style="color:${c}">${esc(v)}</strong></div>`
      )
      .join("");

    const entries = Object.entries(counts);
    const listHtml =
      entries.length === 0
        ? `<div class="modal-item" style="text-align:center;color:var(--ink-muted);">本局还没有抽签 / 抽卡效果。</div>`
        : entries
            .map(([pid, cnt]) => {
              const info = GD.PERK_DETAILS[pid];
              if (!info) return "";
              const isBad = !!info.is_debuff;
              const bg = isBad ? "var(--red-soft)" : "var(--blue-soft)";
              const bd = isBad ? "var(--red)" : "var(--blue)";
              const stackTxt = cnt > 1 ? ` ×${cnt}` : "";
              return `<div class="modal-item" style="background:${bg};border-color:${bd};">
                <div style="font-size:13px;font-weight:700;color:${isBad ? "var(--red-dark)" : "var(--blue)"};">${isBad ? "⚠" : "★"} ${esc(info.name)}${stackTxt}（${esc(info.where)}）</div>
                <div style="font-size:12px;color:var(--ink);line-height:1.4;">${esc(info.desc)}</div>
              </div>`;
            })
            .join("");

    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.innerHTML = `<div class="modal-card">
      <div class="modal-head">
        <span class="modal-title">${esc(titleText)}</span>
        <button id="fx-close-btn" style="padding:5px 10px;">关闭</button>
      </div>
      <div class="modal-scroll">
        <div class="card-warm">
          <div style="font-size:13px;font-weight:700;color:var(--ink-soft);margin-bottom:4px;">汇总生效数值（已叠加全部签位与词条）：</div>
          ${sumRows}
        </div>
        <div style="font-size:13px;font-weight:700;color:var(--ink-soft);margin-top:4px;">已获得词条明细（共 ${gc.active_perks.length} 条）：</div>
        ${listHtml}
      </div>
    </div>`;
    $("#fx-close-btn", overlay).onclick = () => {
      AM.play("click");
      closeTopModal();
    };
    pushModal(overlay);
  }

  function openFortuneDetailModal(f) {
    if (!f) return;
    const isBad = String(f.sign || "").includes("凶");
    const p = GD.PERK_DETAILS[f.perk];
    const it = f.grant_item ? GD.ITEMS[f.grant_item] : null;
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.innerHTML = `<div class="modal-card" style="max-width:480px;">
      <div class="modal-head">
        <span class="badge" style="background:${isBad ? "var(--red-soft)" : "var(--blue-soft)"};color:${isBad ? "var(--red-dark)" : "var(--blue)"};border:1px solid ${isBad ? "var(--red)" : "var(--blue)"};">${isBad ? "凶签减益" : "吉签增益"}</span>
        <span class="modal-title" style="flex:1;">【${esc(f.sign)}】</span>
      </div>
      <div class="modal-scroll">
        ${p ? `<div class="modal-item" style="background:${isBad ? "var(--red-soft)" : "var(--blue-soft)"};border-color:${isBad ? "var(--red)" : "var(--blue)"};border-width:2px;">
          <div style="font-size:14px;font-weight:700;color:${isBad ? "var(--red-dark)" : "var(--blue)"};">${isBad ? "⚠" : "★"} ${esc(p.name)} · 生效阶段：${esc(p.where)}</div>
          <div style="font-size:13px;color:var(--ink);line-height:1.45;">${esc(p.desc)}</div>
        </div>` : ""}
        ${it ? `<div class="modal-item" style="background:var(--gold-soft);border-color:var(--gold);">
          <div style="font-size:14px;font-weight:700;color:#9A6C07;">开局附赠道具：${esc(it.name)}</div>
          <div style="font-size:13px;color:var(--ink);">${esc(it.desc)}</div>
        </div>` : ""}
      </div>
      <button id="ft-close-btn" class="btn-primary full-cta" style="margin-top:8px;">知道了</button>
    </div>`;
    $("#ft-close-btn", overlay).onclick = () => {
      AM.play("click");
      closeTopModal();
    };
    pushModal(overlay);
  }

  function openHomeConfirmModal() {
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.innerHTML = `<div class="modal-card" style="max-width:440px;text-align:center;">
      <div style="display:flex;align-items:center;justify-content:center;gap:8px;">
        <img src="assets/images/icon_flag.svg" alt="" style="width:22px;height:22px;" />
        <span class="badge" style="background:var(--red-soft);color:var(--red-dark);border:1px solid var(--red);">中断求职提醒</span>
      </div>
      <div style="font-size:20px;font-weight:800;color:var(--ink);">确定要离开这场面试吗？</div>
      <div style="font-size:13px;color:var(--ink-soft);line-height:1.5;">现在返回主页，本局的面试进度和已拿到的防身证据不会保存。</div>
      <div class="card-warm" style="display:flex;align-items:center;justify-content:center;gap:12px;flex-wrap:wrap;font-size:13px;font-weight:700;">
        <span style="color:var(--slate);">第 ${gc.act_index} 幕</span>
        <span style="color:#B06A00;">存款 ¥${gc.money}</span>
        <span style="color:var(--blue);">心态 ${gc.mind}</span>
        <span style="color:var(--red-dark);">尊严 ${gc.dignity}</span>
      </div>
      <div style="display:flex;gap:10px;margin-top:4px;">
        <button id="hc-ok" style="flex:1;background:var(--red-soft);color:var(--red-dark);border-color:var(--red);padding:10px;">放弃并返回主页</button>
        <button id="hc-cancel" class="btn-primary" style="flex:1;background:var(--teal);border-color:#166B56;padding:10px;">继续面试</button>
      </div>
    </div>`;
    $("#hc-cancel", overlay).onclick = () => {
      AM.play("click");
      closeTopModal();
    };
    $("#hc-ok", overlay).onclick = () => {
      AM.play("paper");
      closeAllModals();
      showTitleScreen();
    };
    pushModal(overlay);
  }

  // ========================= SCREEN 1: TITLE =========================
  function showTitleScreen() {
    currentScreen = "title";
    act6ItemCallback = null;
    setChromeVisible(false);
    Danmaku.clear();

    let selectedTrack = gc.track_id || "programmer";
    const totalQuotes = countAllQuotes();
    const totalEndings = Object.keys(GD.ENDINGS).length;
    const totalFlags = Object.keys(GD.ALL_RED_FLAGS).length;

    const screen = document.createElement("div");
    screen.className = "screen title-screen";
    contentHost.innerHTML = "";
    contentHost.appendChild(screen);

    function draw() {
      const soundIcon = AM.muted ? "assets/images/icon_mute.svg" : "assets/images/icon_sound.svg";
      const trackCards = ["programmer", "design", "admin"]
        .map((id) => {
          const t = GD.TRACKS[id];
          const sel = id === selectedTrack;
          return `<div class="track-card ${sel ? "selected" : ""}" data-track="${id}" style="${sel ? `border-color:${t.accent};` : ""}">
            <div class="track-head">
              <img src="${t.icon}" alt="" />
              <div class="track-meta">
                <div class="track-name">${esc(t.name)}</div>
                <div class="track-sub" style="color:${t.accent}">${esc(t.subtitle)}</div>
              </div>
              <span class="track-sel-tag" style="color:${sel ? t.accent : "var(--ink-muted)"}">${sel ? "✓ 已选中" : "选择"}</span>
            </div>
            <div class="track-desc">${esc(t.desc)}</div>
            <div class="track-badges">
              <span class="badge" style="background:var(--amber-soft);color:#9A5B0D;">初始存款 ¥${t.start_money}</span>
              <span class="badge" style="background:${t.accent_soft};color:${t.accent};">画饼标称 ¥${t.promised_salary}</span>
            </div>
          </div>`;
        })
        .join("");

      const rollsLeft = Math.max(0, 2 - fortuneRolls);
      const isBadFortune = pendingFortune && String(pendingFortune.sign || "").includes("凶");
      const fMain = pendingFortune
        ? `【${pendingFortune.sign}】· 宜：${pendingFortune.good}`
        : "点击右侧「求签」抽取本局运势加成";
      const fSub = pendingFortune
        ? `开局生效：${pendingFortune.buff}（忌：${pendingFortune.bad}）`
        : "本局未求签（无属性加成，最多可抽 2 次）";
      const fSubColor = pendingFortune ? (isBadFortune ? "var(--red-dark)" : "var(--teal)") : "var(--ink-soft)";
      const rollBtnTxt = rollsLeft === 2 ? "求签 (2/2)" : rollsLeft === 1 ? "再抽 (1/2)" : "已定签";

      screen.innerHTML = `
        <img src="assets/images/coffee_ring.svg" class="coffee-ring-deco" alt="" />
        <div class="title-top-row">
          <button id="title-codex-btn">
            <img src="assets/images/icon_book.svg" class="btn-icon" alt="" />
            <span>防坑图鉴</span>
          </button>
          <button id="title-sound-btn" title="音效开关">
            <img src="${soundIcon}" class="btn-icon title-sound-icon" alt="" />
          </button>
        </div>
        <div class="card title-hero">
          <div class="title-hero-top">
            <div class="title-hero-left">
              <span class="badge" style="background:var(--red-soft);color:var(--red-dark);border-color:var(--red);">荒诞求职吐槽模拟器</span>
              <h1 class="title-h1">已读不回：<br/>求职大冒险</h1>
            </div>
            <div class="title-seal">
              <div class="title-seal-main">已读不回</div>
              <div class="title-seal-sub">READ · 22:47</div>
            </div>
          </div>
          <p class="title-desc">JD 排雷 · 随机简历词条 · 表情态面试 · 谈薪终局 Boss 战，你能全身而退还是把 HR 骂离职？</p>
          <div class="title-stats">已玩 ${SM.data.total_runs} 局  ·  结局 ${SM.data.endings_unlocked.length}/${totalEndings}  ·  红旗 ${SM.data.red_flags_unlocked.length}/${totalFlags}  ·  最高 ¥${SM.data.best_salary}</div>
        </div>
        <div class="fortune-card">
          <div class="fortune-text">
            <div class="fortune-main">${esc(fMain)}</div>
            <div class="fortune-sub" style="color:${fSubColor};">${esc(fSub)}</div>
          </div>
          <div class="fortune-btns">
            <button id="ft-detail-btn" ${pendingFortune ? "" : "disabled"} style="font-size:12px;padding:6px 10px;">效果</button>
            <button id="ft-roll-btn" ${rollsLeft <= 0 ? "disabled" : ""} style="font-size:12px;padding:6px 10px;background:var(--gold);border-color:#A16207;color:#FFFDF8;font-weight:700;">
              ${rollBtnTxt}
            </button>
          </div>
        </div>
        <div class="section-label">选择求职赛道（专属黑话、笔试与面试题）：</div>
        <div class="tracks-col">${trackCards}</div>
        <button id="title-start-btn" class="btn-primary red title-cta">投递简历 · 开始冒险  →</button>
        <div class="title-foot">单局约 6~10 分钟 · 图鉴内可免费看解锁提示</div>
      `;

      $("#title-codex-btn", screen).onclick = () => {
        AM.play("click");
        openCodexModal();
      };
      $("#title-sound-btn", screen).onclick = () => {
        AM.toggleMute();
        AM.play("click");
        preserveScroll(screen, draw);
      };
      if (pendingFortune) {
        $("#ft-detail-btn", screen).onclick = () => {
          AM.play("click");
          openFortuneDetailModal(pendingFortune);
        };
      }
      $("#ft-roll-btn", screen).onclick = () => {
        if (fortuneRolls >= 2) return;
        fortuneRolls += 1;
        pendingFortune = pickRand(GD.FORTUNES);
        const isBad = String(pendingFortune.sign || "").includes("凶");
        AM.play(isBad ? "read_fail" : "coin", -1.0);
        preserveScroll(screen, draw);
      };
      screen.querySelectorAll(".track-card").forEach((el) => {
        el.onclick = () => {
          AM.play("click");
          selectedTrack = el.dataset.track;
          preserveScroll(screen, draw);
        };
      });
      $("#title-start-btn", screen).onclick = () => {
        AM.play("stamp", -2.0, 1.05);
        gc.startNewRun(selectedTrack);
        if (pendingFortune) {
          gc.addPerk(pendingFortune.perk);
          if (pendingFortune.grant_item) gc.addItem(pendingFortune.grant_item);
          const f = pendingFortune;
          pendingFortune = null;
          fortuneRolls = 0;
          setTimeout(() => Danmaku.push(`今日签运生效：${f.sign}（${f.buff}）`, "#C98A09"), 200);
        }
        showAct1Screen();
      };
    }

    draw();
  }

  // ========================= SCREEN 2: ACT 1 JD =========================
  function showAct1Screen() {
    currentScreen = "act1";
    act6ItemCallback = null;
    setChromeVisible(true);
    renderHud();

    const jd = gc.current_jd;
    const total = gc.total_red_flags_in_jd;
    const checked = new Set();
    const notes = [];
    let allBonusGiven = false;

    const screen = document.createElement("div");
    screen.className = "screen act-pad";
    contentHost.innerHTML = "";
    contentHost.appendChild(screen);

    Danmaku.push(`正在审阅：${jd.company} 的「${jd.title}」`, "#D63638");

    function draw() {
      const clausesHtml = jd.clauses
        .map((c, idx) => {
          let cls = "";
          let slotTxt = "待查";
          let slotStyle = "background:#F3EFE6;color:var(--ink-muted);border-color:var(--border);";
          if (checked.has(idx)) {
            if (c.flag_id) {
              cls = "checked red-hit";
              slotTxt = `× ${c.stamp || "画饼预警"}`;
              slotStyle = "background:var(--red);color:#FFFDF8;border-color:transparent;";
            } else {
              cls = "checked teal-hit";
              slotTxt = "✓ 正常";
              slotStyle = "background:var(--teal);color:#FFFDF8;border-color:transparent;";
            }
          }
          return `<div class="jd-clause ${cls}" data-idx="${idx}">
            <span class="jd-num">${idx + 1}.</span>
            <span class="jd-text">${esc(c.text)}</span>
            <span class="badge" style="flex-shrink:0;font-size:10px;${slotStyle}">${esc(slotTxt)}</span>
          </div>`;
        })
        .join("");

      const notesHtml =
        notes.length === 0
          ? `<div style="font-size:12px;color:var(--ink-muted);padding:6px 2px;">直接点上方招聘条款盖章（共 ${total} 个天坑，混着 2 句正常描述）。</div>`
          : notes
              .map(
                (n) => `<div class="note-card" style="background:${n.bg};border-color:${n.bd};">
                  <div class="note-card-title" style="color:${n.color};">${esc(n.title)}</div>
                  <div class="note-card-body">${esc(n.body)}</div>
                </div>`
              )
              .join("");

      const submitText = allBonusGiven
        ? "排雷满分！投递简历去反杀  →"
        : "看完了，先投一份简历  →";
      const submitStyle = allBonusGiven
        ? "background:var(--red);border-color:var(--red-dark);color:#FFFDF8;"
        : "background:var(--teal);border-color:#166B56;color:#FFFDF8;";

      screen.innerHTML = `
        <div class="card jd-sheet">
          <div class="jd-top-tags">
            <span class="badge" style="background:var(--slate);color:#FFFDF8;">招聘启事原件</span>
            <span class="badge" style="background:var(--red-soft);color:var(--red-dark);border-color:var(--red);">划出坑点盖章</span>
            <span class="jd-progress">已抓红旗 ${gc.red_flags_found} / ${total}</span>
          </div>
          <div class="jd-title">${esc(jd.title)}</div>
          <div class="jd-meta-row">
            <span class="jd-company">${esc(jd.company)}</span>
            <span class="badge" style="background:var(--amber-soft);color:#9A5B0D;border-color:var(--amber);">${esc(jd.salary)}</span>
          </div>
          <div class="divider"></div>
          <div class="jd-scroll">${clausesHtml}</div>
        </div>
        <div class="card jd-notes-panel">
          <div class="jd-notes-head">
            <img src="assets/images/icon_flag.svg" alt="" />
            <span>大白话翻译板（最新置顶）</span>
          </div>
          <div class="jd-notes-scroll" id="jd-notes-scroll">${notesHtml}</div>
        </div>
        <button id="act1-next-btn" class="btn-primary full-cta" style="${submitStyle}">${submitText}</button>
      `;

      const notesScroll = $("#jd-notes-scroll", screen);
      notesScroll.scrollTop = 0;

      screen.querySelectorAll(".jd-clause").forEach((el) => {
        el.onclick = () => {
          const idx = Number(el.dataset.idx);
          if (checked.has(idx)) return;
          checked.add(idx);
          const c = jd.clauses[idx];
          if (c.flag_id) {
            const stampTxt = c.stamp || "画饼预警";
            const info = GD.ALL_RED_FLAGS[c.flag_id];
            gc.addEvidence(c.flag_id);
            gc.recordQuote(c.flag_id, c.text);
            gc.applyEffects({ mind: 5, dignity: 4 }, false);
            Stamp.show(stampTxt, "#D63638", 6);
            Danmaku.push(c.danmaku || "快跑别回头！", "#353C49");
            notes.unshift({
              bg: "var(--red-soft)",
              bd: "var(--red)",
              color: "var(--red-dark)",
              title: `${stampTxt} · ${info.title}`,
              body: `大白话：${info.plain}`,
            });
            if (c.flag_id === "rf_social_ins") {
              gc.addItem("lawbook");
              AM.play("coin");
              notes.unshift({
                bg: "#F3E8FF",
                bd: "#7C3AED",
                color: "#5B21B6",
                title: "隐藏彩蛋 · 法条护体！",
                body: "识破社保违规条款！额外获得【劳动法小蓝书】。",
              });
              Danmaku.push("法务震怒！掉落【劳动法小蓝书】", "#7C3AED");
            }
            if (!allBonusGiven && gc.red_flags_found >= total) {
              allBonusGiven = true;
              AM.play("coin");
              gc.addItem("recorder");
              gc.applyEffects({ dignity: 11, mind: 9 }, false);
              notes.unshift({
                bg: "var(--gold-soft)",
                bd: "var(--gold)",
                color: "#8E6105",
                title: "火眼金睛！",
                body: "全部揪出！奖励【反画饼录音笔】与尊严 +11。",
              });
              Danmaku.push("全排雷完成！奖励录音笔", "#C98A09");
            }
          } else {
            gc.false_alarms += 1;
            AM.play("read_fail", 0.0);
            const penalty = gc.false_alarms >= 2
              ? { mind: -15, dignity: -10, money: -260 }
              : { mind: -11, dignity: -8, offer: -6 };
            gc.applyEffects(penalty, true);
            Stamp.show(gc.false_alarms === 1 ? "误伤福利!" : `草木皆兵 x${gc.false_alarms}!`, "#1F8A70", 5);
            notes.unshift({
              bg: "var(--teal-soft)",
              bd: "var(--teal)",
              color: "#125847",
              title: `误报 #${gc.false_alarms} · 乱点扣分!`,
              body: `${c.safe_note || "这是常规描述。"}（别盲点！）`,
            });
            Danmaku.push("误伤正常福利！心态尊严大幅下跌", "#1F8A70");
          }
          if (!gc.ending_triggered) preserveScroll(screen, draw, [".jd-scroll"]);
        };
      });

      $("#act1-next-btn", screen).onclick = () => {
        AM.play("paper");
        gc.spendLivingCost(68, "精印简历 + 续命美式");
        if (!gc.ending_triggered) showAct2Screen();
      };
    }

    draw();
  }

  // ========================= SCREEN 3: ACT 2 CHAT & GACHA =========================
  function showAct2Screen() {
    currentScreen = "act2";
    act6ItemCallback = null;
    gc.setStage(2, "第 2 幕 · 聊天与抽卡");
    renderHud();

    const chat = pickRand(GD.ACT2_CHATS);
    const shuffledChoices = shuffle((chat.choices || []).slice());
    const log = [];
    let introReady = false;
    let choiceLocked = false;
    let chatDone = false;
    let mode = "chat"; // "chat" | "gacha"

    // Gacha state
    const maxRerolls = Math.max(0, 3 - gc.countPerk("debuff_reroll_loss"));
    let rerollsLeft = maxRerolls;
    const maxLocks = 3;
    let submitted = false;
    const slots = GD.RESUME_SLOTS.map((s) => ({
      id: s.id,
      title: s.title,
      locked: false,
      current: pickRand(s.pool),
    }));

    const screen = document.createElement("div");
    screen.className = "screen act-pad";
    contentHost.innerHTML = "";
    contentHost.appendChild(screen);

    Danmaku.push("开销提示：精印简历 + 续命美式", "#D98218");

    function calcPersona(perkIds) {
      let pieN = 0, guardN = 0, salN = 0, debuffN = 0;
      for (const p of perkIds) {
        if (String(p).startsWith("debuff_")) debuffN++;
        else if (p === "perk_pie_dmg" || p === "perk_combo_double") pieN++;
        else if (p === "perk_mind_guard" || p === "perk_dignity_guard") guardN++;
        else if (p === "perk_salary_boost" || p === "perk_living_discount") salN++;
      }
      if (debuffN >= 3) return "天选冤种体质";
      if (pieN >= 2) return "谈薪破盾猛男";
      if (guardN >= 2) return "反PUA铁壁打工人";
      if (salN >= 2) return "搞钱精算大师";
      return "全能防坑选手";
    }

    function makeChatMsgEl(m) {
      const el = document.createElement("div");
      if (m.side === "system") {
        el.className = "chat-sys";
        el.textContent = m.text;
        return el;
      }
      if (m.side === "me") {
        el.className = "chat-row me";
        el.innerHTML = `${m.tag ? `<span class="chat-read-tag">${esc(m.tag)}</span>` : ""}
          <div class="chat-bubble me">${esc(m.text)}</div>
          <img src="assets/images/player_avatar.svg" alt="" />`;
        return el;
      }
      el.className = "chat-row hr";
      el.innerHTML = `<img src="assets/images/hr_smile.svg" alt="" />
        <div class="chat-bubble hr">${esc(m.text)}</div>`;
      return el;
    }

    let chatScrollEl = null;
    let chatTrayEl = null;

    function ensureChatShell() {
      if (chatScrollEl && chatTrayEl && screen.contains(chatScrollEl)) return;
      screen.innerHTML = `
        <div class="card chat-frame">
          <div class="chat-head">
            <img src="assets/images/hr_smile.svg" alt="" />
            <div class="chat-head-meta">
              <div class="chat-hr-name">${esc(chat.hr_name)}</div>
              <div class="chat-company">${esc(gc.current_jd.company)}</div>
            </div>
            <span class="badge" style="background:var(--teal);color:#FFFDF8;">招聘直聊</span>
          </div>
          <div class="chat-scroll" id="chat-scroll"></div>
          <div class="chat-tray" id="chat-tray"></div>
        </div>
      `;
      chatScrollEl = $("#chat-scroll", screen);
      chatTrayEl = $("#chat-tray", screen);
      log.forEach((m) => chatScrollEl.appendChild(makeChatMsgEl(m)));
    }

    function appendChatMessage(m) {
      log.push(m);
      ensureChatShell();
      chatScrollEl.appendChild(makeChatMsgEl(m));
      chatScrollEl.scrollTop = chatScrollEl.scrollHeight;
    }

    function renderChatTray() {
      ensureChatShell();
      let trayHtml = "";
      if (chatDone) {
        trayHtml = `<button id="act2-to-gacha" class="btn-primary full-cta" style="background:var(--amber);border-color:#B45309;color:#FFFDF8;">一键生成随机简历卡（可锁定重抽） →</button>`;
      } else if (!introReady) {
        trayHtml = `<div class="chat-tray-hint">对方消息加载中……</div>`;
      } else {
        trayHtml = `<div class="chat-tray-hint">选一句回复（无明牌标签，凭直觉判断！）：</div>
           ${shuffledChoices.map((c, idx) => `<button class="chat-choice-btn" data-idx="${idx}" ${choiceLocked ? "disabled" : ""}>${esc(c.text)}</button>`).join("")}`;
      }
      chatTrayEl.innerHTML = trayHtml;

      if (chatDone) {
        $("#act2-to-gacha", chatTrayEl).onclick = () => {
          AM.play("paper");
          mode = "gacha";
          chatScrollEl = null;
          chatTrayEl = null;
          drawGacha();
        };
      } else if (introReady && !choiceLocked) {
        chatTrayEl.querySelectorAll(".chat-choice-btn").forEach((btn) => {
          btn.onclick = () => {
            if (choiceLocked) return;
            choiceLocked = true;
            const c = shuffledChoices[Number(btn.dataset.idx)];
            AM.play("click");
            appendChatMessage({ side: "me", text: c.text, tag: "已读" });
            Stamp.show(c.stamp || "已发送", "#1F8A70", 4);
            if (c.danmaku) Danmaku.push(c.danmaku, "#353C49");
            const isCounter = !!(c.effects && c.effects.counter);
            gc.registerComboStep(isCounter);
            gc.applyEffects(c.effects || {}, true);
            if (c.item_reward) {
              gc.addItem(c.item_reward);
              AM.play("coin");
              setTimeout(() => Danmaku.push(`🎁 获得道具【${GD.ITEMS[c.item_reward].name}】！`, GD.ITEMS[c.item_reward].color), 400);
            }
            if (gc.ending_triggered) return;
            renderChatTray();

            // Sequential HR reply after 0.70s (matches Godot)
            setTimeout(() => {
              if (currentScreen !== "act2" || mode !== "chat" || gc.ending_triggered) return;
              AM.play("ding");
              appendChatMessage({ side: "hr", text: c.reply });
              chatDone = true;
              renderChatTray();
            }, 700);
          };
        });
      }
    }

    function playChatIntro() {
      ensureChatShell();
      renderChatTray();
      let delay = 100;
      for (const item of chat.opening_log) {
        const it = Object.assign({}, item);
        setTimeout(() => {
          if (currentScreen !== "act2" || mode !== "chat") return;
          if (it.side === "me") {
            AM.play("read_fail", -2.0);
            Danmaku.push("经典起手：已读不回 3 天", "#353C49");
          } else if (it.side === "hr") {
            AM.play("ding");
          }
          appendChatMessage(it);
        }, delay);
        delay += 500;
      }
      setTimeout(() => {
        if (currentScreen !== "act2" || mode !== "chat") return;
        introReady = true;
        renderChatTray();
      }, delay + 120);
    }

    function drawGacha() {
      const lockedCount = slots.filter((s) => s.locked).length;
      let buffN = 0;
      let debuffN = 0;
      const perkIds = [];
      const rowsHtml = slots
        .map((s, idx) => {
          const pid = s.current.perk || "";
          const isDebuff = pid.startsWith("debuff_");
          if (pid) {
            perkIds.push(pid);
            if (isDebuff) debuffN++;
            else buffN++;
          }
          const it = s.current.grant_item ? GD.ITEMS[s.current.grant_item] : null;
          return `<div class="slot-row ${s.locked ? "locked" : isDebuff ? "debuff" : ""}">
            <div class="slot-left">
              <div class="slot-title">${esc(s.title)}</div>
              <div class="slot-text">${esc(s.current.text)}</div>
              <div class="slot-tags">
                ${s.current.perk_label ? `<span class="badge" style="background:${isDebuff ? "var(--red-soft)" : "var(--blue-soft)"};color:${isDebuff ? "var(--red-dark)" : "var(--blue)"};border-color:${isDebuff ? "var(--red)" : "var(--blue)"};">${isDebuff ? "⚠ " : "★ "}${esc(s.current.perk_label)}</span>` : ""}
                ${it ? `<span class="badge" style="background:var(--gold-soft);color:#8E6105;border-color:var(--gold);">赠:${esc(it.name)}</span>` : ""}
              </div>
            </div>
            <button class="slot-lock-btn ${s.locked ? "locked" : ""}" data-idx="${idx}">
              <img src="assets/images/${s.locked ? "icon_lock.svg" : "icon_unlock.svg"}" alt="" />
              <span>${s.locked ? "已锁" : "锁定"}</span>
            </button>
          </div>`;
        })
        .join("");

      const persona = calcPersona(perkIds);

      screen.innerHTML = `
        <div class="card matcher-card">
          <div class="matcher-head">
            <span class="badge" style="background:var(--amber-soft);color:#9A5B0D;border-color:var(--amber);">免手抄！随机简历词条匹配</span>
            <h2>凑一套顺眼的「打工人人设」</h2>
            <p>每轮最多锁定 ${maxLocks} 个词条；纯随机抽取，负面词条较多，见好就锁！</p>
          </div>
          <div class="matcher-list">${rowsHtml}</div>
          <div class="summary-bar">
            <div class="summary-text">流派【${esc(persona)}】· 已锁 ${lockedCount}/${maxLocks} · <span style="color:var(--teal)">正面 ${buffN}</span> / <span style="color:var(--red)">负面 ${debuffN}</span></div>
            <button id="gacha-reroll-btn" ${rerollsLeft <= 0 || submitted ? "disabled" : ""} style="padding:6px 10px;font-size:11px;font-weight:700;white-space:nowrap;">
              <img src="assets/images/icon_refresh.svg" class="btn-icon" style="width:14px;height:14px;" alt="" />
              <span>${rerollsLeft > 0 ? `刷新(${rerollsLeft}/${maxRerolls})` : "已用完"}</span>
            </button>
          </div>
          <button id="gacha-confirm-btn" class="btn-primary full-cta" style="background:var(--teal);border-color:#166B56;color:#FFFDF8;" ${submitted ? "disabled" : ""}>就用这套词条 · 投递进入第 3 幕  →</button>
        </div>
      `;

      screen.querySelectorAll(".slot-lock-btn").forEach((btn) => {
        btn.onclick = () => {
          if (submitted) return;
          const s = slots[Number(btn.dataset.idx)];
          if (!s.locked && lockedCount >= maxLocks) {
            AM.play("click", -4.0, 0.72);
            Stamp.show(`最多锁 ${maxLocks} 个`, "#D63638", 4);
            return;
          }
          AM.play("click", -4.0, !s.locked ? 1.15 : 0.9);
          s.locked = !s.locked;
          preserveScroll(screen, drawGacha, [".matcher-list"]);
        };
      });

      $("#gacha-reroll-btn", screen).onclick = () => {
        if (rerollsLeft <= 0 || submitted) return;
        const anyUnlocked = slots.some((s) => !s.locked);
        if (!anyUnlocked) {
          Stamp.show("先解锁再刷", "#C98A09", 4);
          return;
        }
        rerollsLeft -= 1;
        AM.play("paper", -2.0, 1.12);
        slots.forEach((s, i) => {
          if (!s.locked) {
            const pool = GD.RESUME_SLOTS[i].pool;
            const prev = s.current?.text || "";
            let pick = pickRand(pool);
            if (pool.length > 1 && pick.text === prev) pick = pickRand(pool);
            s.current = pick;
          }
        });
        preserveScroll(screen, drawGacha, [".matcher-list"]);
      };

      $("#gacha-confirm-btn", screen).onclick = () => {
        if (submitted) return;
        submitted = true;
        slots.forEach((s) => {
          if (s.current.perk) gc.addPerk(s.current.perk);
          if (s.current.grant_item) gc.addItem(s.current.grant_item);
        });
        gc.resume_persona = persona;
        gc.form_completed = true;
        Stamp.show(persona, "#1F8A70", 5);
        AM.play("coin");
        setTimeout(() => {
          if (currentScreen !== "act2") return;
          gc.spendLivingCost(120, "通宵外卖 + 流量包");
          if (!gc.ending_triggered) showAct3Screen();
        }, 750);
      };
    }

    ensureChatShell();
    renderChatTray();
    playChatIntro();
  }

  // ========================= SCREEN 4: ACT 3 TASK =========================
  function showAct3Screen() {
    currentScreen = "act3";
    act6ItemCallback = null;
    gc.setStage(3, "第 3 幕 · 免费打工");
    renderHud();

    const task = pickRand(GD.ACT3_TASKS[gc.track_id]);
    gc.recordQuote(task.quote_id, task.title);
    const stripMeta = [
      { img: "assets/images/task_grind.svg", color: "#475569", soft: "#F1EFEA", tag: "硬扛" },
      { img: "assets/images/task_slacker.svg", color: "#1F8A70", soft: "#E6F5F0", tag: "摸鱼" },
      { img: "assets/images/task_watermark.svg", color: "#2563EB", soft: "#EBF2FE", tag: "防嫖" },
      { img: "assets/images/task_block.svg", color: "#D63638", soft: "#FEECEC", tag: "掀桌" },
    ];
    let chosenResult = null;

    const screen = document.createElement("div");
    screen.className = "screen task-scroll";
    contentHost.innerHTML = "";
    contentHost.appendChild(screen);

    if (task.danmaku) Danmaku.push(task.danmaku, "#D63638");

    function draw() {
      const stripsHtml = task.choices
        .map((c, idx) => {
          const m = stripMeta[idx % stripMeta.length];
          return `<div class="action-strip ${chosenResult ? "dimmed" : ""}" data-idx="${idx}" style="border-left-color:${m.color};">
            <img src="${m.img}" alt="" />
            <div class="action-mid">
              <div class="action-title-row">
                <span class="action-title" style="color:${m.color};">${esc(c.label)}</span>
                ${c.item_reward ? `<span class="badge" style="background:var(--gold-soft);color:#8E6105;border-color:var(--gold);font-size:10px;">★ 掉道具</span>` : ""}
              </div>
              <div class="action-desc">${esc(c.text)}</div>
            </div>
            <span class="boss-card-badge" style="color:${m.color};background:${m.soft};border-color:${m.color};">提交 →</span>
          </div>`;
        })
        .join("");

      const resultHtml = chosenResult
        ? `<div class="result-card" style="border-color:var(--teal);">
            <div class="result-title" style="color:${chosenResult.color};">工单回执：${esc(chosenResult.stamp)}</div>
            <div class="result-action">你的处理：${esc(chosenResult.text)}</div>
            <div class="result-body">${esc(chosenResult.body)}</div>
            <button id="act3-next-btn" class="btn-primary red full-cta">进入第 4 幕 · 业务面修罗场  →</button>
          </div>`
        : "";

      screen.innerHTML = `
        <div class="card task-brief">
          <div class="task-tags">
            <span class="badge" style="background:var(--red);color:#FFFDF8;">急件 · 免费试稿单</span>
            <span class="badge" style="background:var(--amber-soft);color:#9A5B0D;border-color:var(--amber);">今晚 22:00 截止</span>
          </div>
          <div class="task-title">${esc(task.title)}</div>
          <div class="divider"></div>
          <div class="task-desc">${esc(task.desc)}</div>
        </div>
        ${!chosenResult ? `<div style="font-size:13px;font-weight:700;color:var(--ink-soft);">选择处理方案并提交工单：</div><div class="strip-list">${stripsHtml}</div>` : resultHtml}
      `;

      if (!chosenResult) {
        screen.querySelectorAll(".action-strip").forEach((el) => {
          el.onclick = () => {
            const idx = Number(el.dataset.idx);
            const c = task.choices[idx];
            const m = stripMeta[idx % stripMeta.length];
            const eff = c.effects || {};
            let dmPool;
            if ((eff.counter || 0) > 0) {
              dmPool = ["反手就是一套组合拳", "这波老板得连夜改PPT", "直接给白嫖党上一课", "建议录屏发小红书避雷"];
            } else if ((eff.dignity || 0) < 0) {
              dmPool = ["免费劳力+1，老板笑出声", "试岗方案：上线直接变正式版", "这活干完人家连谢谢都不发", "尊严换空气，血亏"];
            } else {
              dmPool = ["打太极十级选手", "既没白给也没翻脸，老油条了", "这句抄下来明天发我老板"];
            }
            Danmaku.push(pickRand(dmPool), m.color);
            const deltas = gc.applyEffects(eff, true);
            let rewardNote = "";
            if (c.item_reward) {
              const rid = c.item_reward;
              gc.addItem(rid);
              AM.play("coin");
              Danmaku.push(`白嫖的【${GD.ITEMS[rid].name}】它不香吗？`, "#C98A09");
              rewardNote = `\n\n【获得道具】${GD.ITEMS[rid].name} — ${GD.ITEMS[rid].short}`;
            }
            Stamp.show(c.stamp, m.color, 5);
            if (gc.ending_triggered) return;
            const dParts = gc.formatDeltas(deltas);
            const deltaLine = dParts.length ? `\n数值变化：${dParts.join("  ·  ")}` : "";
            chosenResult = {
              stamp: c.stamp,
              text: c.text,
              color: m.color,
              body: c.result + deltaLine + rewardNote,
            };
            preserveScroll(screen, draw);
          };
        });
      } else {
        $("#act3-next-btn", screen).onclick = () => {
          AM.play("paper");
          gc.spendLivingCost(85, "跨城地铁 + 迟到打车");
          if (!gc.ending_triggered) showAct45Screen(4);
        };
      }
    }

    draw();
  }

  // ========================= SCREEN 5: ACT 4 & ACT 5 INTERVIEW =========================
  function showAct45Screen(actNum) {
    currentScreen = actNum === 4 ? "act4" : "act5";
    act6ItemCallback = null;
    gc.setStage(actNum, actNum === 4 ? "第 4 幕 · 业务面" : "第 5 幕 · 老板面");
    renderHud();

    let questions = [];
    if (actNum === 4) {
      const trackPool = GD.INTERVIEW_QUESTIONS[`act4_${gc.track_id}`] || [];
      const shared = shuffle(GD.INTERVIEW_QUESTIONS.act4_shared).slice(0, 2);
      questions = [...trackPool, ...shared].filter(Boolean);
    } else {
      questions = shuffle(GD.INTERVIEW_QUESTIONS.act5_boss).slice(0, 3);
    }

    let qIdx = 0;
    let currentMood = questions[0]?.mood || "neutral";
    let spokenLine = "";
    let replyText = "";
    let answered = false;
    let twistShown = false;
    let inTwist = false;
    let twistEvent = null;
    let twistDone = false;
    let twistResult = null;
    // Shuffle Act 5 boss choice cards once per question so clicks never re-shuffle
    const bossMeta = [
      { img: "assets/images/boss_card_flatter.svg", caption: "笑脸接饼", sub: "顺着王总的话捧一句", color: "#B45309", soft: "#FEF6E6" },
      { img: "assets/images/boss_card_logic.svg", caption: "冷静算账", sub: "拿底薪和规矩跟他讲", color: "#1F8A70", soft: "#E6F5F0" },
      { img: "assets/images/boss_card_clapback.svg", caption: "犀利反问", sub: "用他的逻辑原话顶回去", color: "#D63638", soft: "#FEECEC" }
    ];
    const shuffledChoicesByQ = actNum === 5
      ? questions.map((q) => shuffle((q.choices || []).map((c, idx) => ({ choice: c, meta: bossMeta[idx % 3] }))))
      : [];

    const screen = document.createElement("div");
    screen.className = "screen interview-scroll";
    contentHost.innerHTML = "";
    contentHost.appendChild(screen);

    function avatarFile(who, mood) {
      if (who === "player") return "assets/images/player_avatar.svg";
      if (who === "boss") {
        if (mood === "angry") return "assets/images/boss_angry.svg";
        if (mood === "confused" || mood === "shock") return "assets/images/boss_confused.svg";
        return "assets/images/boss_smug.svg";
      }
      if (mood === "frown") return "assets/images/lead_frown.svg";
      if (mood === "shock") return "assets/images/lead_shock.svg";
      return "assets/images/lead_neutral.svg";
    }

    function draw() {
      if (inTwist && twistEvent) {
        const twistIcons = ["assets/images/boss_card_logic.svg", "assets/images/task_watermark.svg"];
        const twistColors = ["#1F8A70", "#C97512"];
        const twistSofts = ["#E6F5F0", "#FEF6E6"];
        const choicesHtml = twistEvent.choices
          .map(
            (c, idx) => `<div class="action-strip ${twistDone ? "dimmed" : ""}" data-tidx="${idx}" style="border-left-color:${twistColors[idx % 2]};">
              <img src="${twistIcons[idx % 2]}" alt="" />
              <div class="action-mid">
                <div class="action-title" style="color:${twistColors[idx % 2]};">${esc(c.label)}</div>
                <div class="action-desc">${esc(c.text)}</div>
              </div>
              <span class="boss-card-badge" style="color:${twistColors[idx % 2]};background:${twistSofts[idx % 2]};border-color:${twistColors[idx % 2]};">回复 →</span>
            </div>`
          )
          .join("");
        screen.innerHTML = `
          <div class="card interviewer-card">
            <div class="avatar-card">
              <img src="${avatarFile("player", "smile")}" alt="" />
              <div class="avatar-name">你 · 机智打工人</div>
            </div>
            <div class="interviewer-info">
              <div style="display:flex;align-items:center;gap:6px;">
                <span class="badge" style="background:var(--slate);color:#FFFDF8;">幕间彩蛋</span>
              </div>
              <span class="typing-lbl">突发消息！</span>
              <div class="question-lbl">${esc(twistEvent.title)}</div>
              <div class="vibe-box">${esc(twistEvent.desc)}</div>
            </div>
          </div>
          ${twistDone && twistResult ? `<div class="reply-box" style="border-color:${twistResult._color};background:${twistResult._soft};">${esc(twistResult.result)}</div>` : ""}
          <div class="card input-area-card">
            <div style="display:flex;">
              <span class="badge" style="background:var(--teal-soft);color:#166B56;border:1px solid var(--teal);">收到一条突发通知，选个处理方式：</span>
            </div>
            <div class="strip-list">${choicesHtml}</div>
            ${twistDone ? `<button id="twist-next-btn" class="btn-primary full-cta" style="background:var(--teal);border-color:#166B56;color:#FFFDF8;">迎战终局 Boss · HR 谈薪  →</button>` : ""}
          </div>
        `;
        if (!twistDone) {
          screen.querySelectorAll(".action-strip").forEach((el) => {
            el.onclick = () => {
              const tidx = Number(el.dataset.tidx);
              const c = twistEvent.choices[tidx];
              gc.applyEffects(c.effects || {}, true);
              if (c.item_reward) {
                gc.addItem(c.item_reward);
                AM.play("coin");
                setTimeout(() => Danmaku.push(`🎁 获得道具【${GD.ITEMS[c.item_reward].name}】！`, GD.ITEMS[c.item_reward].color), 350);
              }
              Stamp.show(c.stamp, twistColors[tidx % 2], 5);
              twistResult = { ...c, _color: twistColors[tidx % 2], _soft: twistSofts[tidx % 2] };
              twistDone = true;
              if (!gc.ending_triggered) preserveScroll(screen, draw);
            };
          });
        } else {
          $("#twist-next-btn", screen).onclick = () => {
            AM.play("paper");
            showAct6Screen();
          };
        }
        return;
      }

      const q = questions[qIdx];
      gc.recordQuote(q.quote_id, q.question);
      const evCount = gc.getUnusedEvidenceCount();

      let inputHtml = "";
      if (actNum === 4) {
        inputHtml = `<div class="stance-grid">
          ${q.stances
            .map(
              (st, idx) => `<div class="stance-card ${answered ? "dimmed" : ""}" data-sidx="${idx}">
                <img src="assets/images/stance_${esc(st.stance)}.svg" alt="${esc(st.caption)}" />
                <strong style="font-size:13px;">${esc(st.caption)}</strong>
                <span class="stance-sub">点击出招</span>
              </div>`
            )
            .join("")}
        </div>`;
      } else {
        const deck = shuffledChoicesByQ[qIdx] || [];
        inputHtml = `<div style="font-size:13px;font-weight:700;color:var(--ink-soft);">王总圆桌出招——选一档接招语气：</div>
        <div class="strip-list">
          ${deck
            .map(
              (item, idx) => {
                const m = item.meta;
                return `<div class="action-strip ${answered ? "dimmed" : ""}" data-cidx="${idx}" style="border-left-color:${m.color};background:#FFFCF8;">
                  <img src="${m.img}" alt="${esc(m.caption)}" />
                  <div class="action-mid">
                    <div class="action-title" style="color:${m.color};">${esc(m.caption)}</div>
                    <div class="action-desc">${esc(m.sub)}</div>
                  </div>
                  <span class="boss-card-badge" style="color:${m.color};background:${m.soft};border-color:${m.color};">出牌 →</span>
                </div>`;
              }
            )
            .join("")}
        </div>`;
      }

      const evBtnHtml =
        q.evidence_choice && evCount > 0 && !answered
          ? `<button id="iv-ev-btn" class="evidence-btn">
              <img src="assets/images/stance_evidence.svg" class="btn-icon" style="width:22px;height:22px;" alt="" />
              <span>甩出防身证据卡反杀（剩 ${evCount} 张）</span>
            </button>`
          : "";

      const stageTag = actNum === 4 ? "业务面" : "老板面";
      const nextLabel =
        actNum === 5 && qIdx === questions.length - 1
          ? "进入突发插曲  →"
          : qIdx === questions.length - 1
          ? "进入下一幕  →"
          : "下一题  →";

      screen.innerHTML = `
        <div class="card interviewer-card">
          <div class="avatar-card ${answered ? "bounce" : ""}">
            <img src="${avatarFile(q.who, currentMood)}" alt="" />
            <div class="avatar-name">${esc(q.speaker_title)}</div>
          </div>
          <div class="interviewer-info">
            <div style="display:flex;align-items:center;gap:6px;">
              <span class="badge" style="background:var(--slate);color:#FFFDF8;">${stageTag} · ${qIdx + 1} / ${questions.length}</span>
            </div>
            <span class="typing-lbl">${esc(q.speaker_title)}：</span>
            <div class="question-lbl">${esc(q.question)}</div>
            <div class="vibe-box">${esc(q.vibe)}</div>
          </div>
        </div>
        ${spokenLine ? `<div class="spoken-box"><img src="assets/images/player_avatar.svg" alt="" /><span>你：「${esc(spokenLine)}」</span></div>` : ""}
        ${replyText ? `<div class="reply-box">${esc(replyText)}</div>` : ""}
        <div class="card input-area-card">
          ${inputHtml}
          ${evBtnHtml}
          ${answered ? `<button id="iv-next-btn" class="btn-primary full-cta" style="background:var(--teal);border-color:#166B56;color:#FFFDF8;">${nextLabel}</button>` : ""}
        </div>
      `;

      if (!answered) {
        if (q.danmaku) Danmaku.pushMany(q.danmaku, "#2563EB");

        screen.querySelectorAll(".stance-card").forEach((el) => {
          el.onclick = () => {
            const st = q.stances[Number(el.dataset.sidx)];
            handleAnswer(st.spoken, st.effects, st.mood, st.stamp, st.reply, st.item_reward);
          };
        });
        screen.querySelectorAll(".action-strip[data-cidx]").forEach((el) => {
          el.onclick = () => {
            const item = (shuffledChoicesByQ[qIdx] || [])[Number(el.dataset.cidx)];
            if (!item) return;
            const c = item.choice;
            handleAnswer(c.text, c.effects, c.mood, c.stamp, c.reply, c.item_reward);
          };
        });
        const evBtn = $("#iv-ev-btn", screen);
        if (evBtn) {
          evBtn.onclick = () => {
            const used = gc.consumeOneEvidence();
            if (!used) return;
            const ec = q.evidence_choice;
            handleAnswer(ec.spoken || ec.text, ec.effects, ec.mood, ec.stamp, ec.reply, null);
          };
        }
      } else {
        $("#iv-next-btn", screen).onclick = () => {
          AM.play("paper");
          if (qIdx + 1 < questions.length) {
            qIdx += 1;
            answered = false;
            spokenLine = "";
            replyText = "";
            currentMood = questions[qIdx].mood;
            draw();
          } else if (actNum === 5 && !twistShown) {
            twistShown = true;
            twistEvent = pickRand(GD.TWIST_EVENTS);
            inTwist = true;
            AM.play("coin");
            if (twistEvent.danmaku) Danmaku.pushMany(twistEvent.danmaku, "#1F8A70");
            draw();
          } else if (actNum === 4) {
            gc.spendLivingCost(60, "楼下咖啡馆干等两小时");
            if (!gc.ending_triggered) showAct45Screen(5);
          } else {
            showAct6Screen();
          }
        };
      }
    }

    function handleAnswer(spoken, effects, mood, stampTxt, reply, itemReward) {
      spokenLine = spoken;
      currentMood = mood || currentMood;
      replyText = reply || "";
      const isCounter = !!(effects && effects.counter);
      gc.registerComboStep(isCounter);
      gc.applyEffects(effects || {}, true);
      if (itemReward) {
        gc.addItem(itemReward);
        setTimeout(() => Danmaku.push(`🎁 获赠道具【${GD.ITEMS[itemReward].name}】！`, GD.ITEMS[itemReward].color), 380);
      }
      Stamp.show(stampTxt || "已回应", isCounter ? "#D63638" : "#2563EB", isCounter ? 7 : 4);
      answered = true;
      if (!gc.ending_triggered) preserveScroll(screen, draw);
    }

    draw();
  }

  // ========================= SCREEN 6: ACT 6 HR NEGOTIATION =========================
  function showAct6Screen() {
    currentScreen = "act6";
    gc.setStage(6, "第 6 幕 · HR 谈薪战");
    renderHud();

    const track = gc.getTrack();
    const maxRounds = 5;
    let round = 1;
    const maxPieHp = 210 + gc.countPerk("debuff_pie_shield") * 40;
    let pieHp = maxPieHp;

    let salBase = track.base_salary;
    const remain = Math.max(1000, gc.promised_salary - salBase);
    let salPerf = Math.floor(remain * 0.45);
    let salAllow = Math.floor(remain * 0.25);
    let salPie = remain - salPerf - salAllow;

    function calcNegotiated() {
      return Math.max(2500, salBase + Math.floor(salPerf * 0.55) + Math.floor(salAllow * 0.45));
    }
    gc.negotiated_salary = calcNegotiated();

    const deck = shuffle(GD.BOSS_ATTACKS);
    let curAtk = deck[0];
    let bossTitle = `HR 发动【${curAtk.title}】`;
    let bossLine = curAtk.line;
    gc.recordQuote(curAtk.quote_id, curAtk.line);
    let battleLog = "轮到你！点话术卡、JD 证据卡或右侧「道具」击碎护盾。";
    let busy = false;
    let battleEnded = false;

    const screen = document.createElement("div");
    screen.className = "screen act6-scroll";
    contentHost.innerHTML = "";
    contentHost.appendChild(screen);

    Danmaku.push(pickRand(curAtk.danmaku || []), "#D63638");
    AM.play("alarm", -3.0);

    function hrMoodImg() {
      if (pieHp <= 0) return "assets/images/hr_broken.svg";
      if (pieHp <= 35) return "assets/images/hr_panic.svg";
      if (pieHp <= 70) return "assets/images/hr_sweat.svg";
      return "assets/images/hr_smile.svg";
    }

    function nextAtkPreviewText() {
      if (round >= maxRounds) return "最后一回合！击碎护盾即可大获全胜";
      const nextAtk = deck[round % deck.length];
      return `下回合预告：【${nextAtk.title}】（心态-${nextAtk.mind_dmg} / 尊严-${nextAtk.dignity_dmg}）`;
    }

    function finishVictory() {
      busy = true;
      battleEnded = true;
      gc.hr_shield_broken = true;
      gc.negotiated_salary = calcNegotiated();
      bossTitle = "HR 画饼护盾彻底粉碎！";
      bossLine = "「别算了……再算下去连我自己都想辞职了！底薪给您按高档批！」";
      AM.play("victory");
      Stamp.show("护盾粉碎!", "#C98A09", 10);
      Danmaku.push("史诗级胜利！大饼碎了一地", "#C98A09");
      gc.applyEffects({ offer: 30, mind: 15, dignity: 12 }, false);
      preserveScroll(screen, draw, [".act6-bottom"]);
      setTimeout(() => {
        if (currentScreen === "act6") showEndingScreen(gc.resolveFinalEnding(false));
      }, 1200);
    }

    function bossCounterattack() {
      if (currentScreen !== "act6" || gc.ending_triggered) return;
      if (round >= maxRounds) {
        busy = false;
        battleEnded = true;
        Stamp.show("谈判结束", "#C98A09", 5);
        preserveScroll(screen, draw, [".act6-bottom"]);
        setTimeout(() => {
          if (currentScreen === "act6") showEndingScreen(gc.resolveFinalEnding(false));
        }, 550);
        return;
      }

      const atk = deck[round % deck.length];
      round += 1;
      curAtk = atk;
      bossTitle = `HR 反扑：【${atk.title}】`;
      bossLine = atk.line;
      if (atk.quote_id) gc.recordQuote(atk.quote_id, atk.line);
      Danmaku.push(pickRand(atk.danmaku || []), "#353C49");
      AM.play("alarm", -3.0);

      const cut = atk.salary_cut || 0;
      const actualCut = Math.min(cut, Math.max(0, salBase - 3000));
      salBase -= actualCut;
      salPie += Math.floor(actualCut * 0.7);
      gc.negotiated_salary = calcNegotiated();
      gc.applyEffects({ mind: -atk.mind_dmg, dignity: -atk.dignity_dmg }, true);
      if (gc.ending_triggered) return;

      busy = false;
      preserveScroll(screen, draw, [".act6-bottom"]);
    }

    // Hook for using props inside Act 6
    act6ItemCallback = (res) => {
      if (busy || battleEnded) return;
      if (res.pie_dmg > 0) {
        pieHp = Math.max(0, pieHp - res.pie_dmg);
        const gain = res.salary_gain || 0;
        salBase += gain;
        salPie = Math.max(0, salPie - Math.floor(gain * 0.7));
        gc.negotiated_salary = calcNegotiated();
        AM.play("shatter", -1.0);
        Stamp.show(res.stamp || "道具暴击", "#C98A09", 8);
        battleLog = `${res.text}（破盾 ${res.pie_dmg}，底薪 +¥${gain}）`;
        if (pieHp <= 0) {
          finishVictory();
          return;
        }
      } else {
        Stamp.show(res.stamp || "护盾展开", "#2563EB", 5);
        battleLog = res.text || battleLog;
      }
      preserveScroll(screen, draw, [".act6-bottom"]);
    };

    function playCard(card, isEvidence) {
      if (busy || battleEnded) return;
      busy = true;
      if (isEvidence) {
        const ev = gc.consumeOneEvidence();
        if (!ev) { busy = false; return; }
        AM.play("shatter", -1.0);
      } else {
        AM.play("click");
      }

      if (card.triggers_hr_quit_hint) gc.used_calc_hourly = true;

      const isCounter = isEvidence || (card.counter || 0) > 0;
      const combo = gc.registerComboStep(isCounter);
      const comboBonus = combo >= 2 ? 5 + gc.countPerk("perk_combo_double") * 3 : 0;
      const perkDmg = gc.countPerk("perk_pie_dmg") * 3;
      const perkGain = gc.countPerk("perk_salary_boost") * 200;
      const salCut = gc.countPerk("debuff_salary_cut") * 250;

      const dmg = card.pie_dmg + comboBonus + perkDmg;
      const gain = Math.max(100, card.salary_gain + perkGain - salCut);

      pieHp = Math.max(0, pieHp - dmg);
      salBase += gain;
      const conv = Math.min(salPie, Math.floor(gain * 0.75));
      salPie -= conv;
      salPerf = Math.max(0, salPerf - Math.floor(gain * 0.25));
      gc.negotiated_salary = calcNegotiated();

      Stamp.show(card.stamp, isEvidence ? "#C98A09" : "#D63638", isEvidence ? 8 : 6);
      let dmPool;
      let dmCol;
      if (isEvidence) {
        dmPool = ["拍桌！这把铁证糊脸上", "对面：完蛋，被截屏了", `画饼粉碎机启动（-${dmg}）`];
        dmCol = "#C98A09";
      } else if (isCounter) {
        dmPool = ["别画了，真当我是吃饼机器？", `刀刀见血，底薪 +¥${gain}`, "这话术我直接抄走拿去谈薪"];
        dmCol = "#D63638";
      } else if ((card.dignity_delta || 0) < 0) {
        dmPool = ["这波纯纯用尊严换米", `底薪 +¥${gain}，但心里堵得慌`, "行吧，谁跟钱过不去呢"];
        dmCol = "#353C49";
      } else {
        dmPool = [`稳得一批，慢慢挤牙膏（+¥${gain}）`, "继续拉扯，千万别先眨眼", "这波太极打得 HR 找不到北"];
        dmCol = "#1F8A70";
      }
      Danmaku.push(pickRand(dmPool), dmCol);

      gc.applyEffects({
        dignity: card.dignity_delta || 0,
        mind: card.mind_delta || 0,
        counter: card.counter || 0,
      });

      const bonusParts = [];
      if (comboBonus > 0) bonusParts.push(`连击x${combo} +${comboBonus}`);
      if (perkDmg > 0) bonusParts.push(`天赋破盾+${perkDmg}`);
      if (perkGain > 0) bonusParts.push(`抬价+¥${perkGain}`);
      if (salCut > 0) bonusParts.push(`压价-¥${salCut}`);
      const bonusTxt = bonusParts.length ? `（${bonusParts.join(" · ")}）` : "";
      const lineTxt = card.lines && card.lines.length ? `  ${pickRand(card.lines)}` : "";
      battleLog = `【${card.name}】护盾 -${dmg}${bonusTxt} 底薪 +¥${gain}${lineTxt}`;

      preserveScroll(screen, draw, [".act6-bottom"]);

      if (gc.ending_triggered) return;
      if (pieHp <= 0) {
        finishVictory();
        return;
      }

      // Beat before HR counterattacks (matches Godot's 0.70s tween)
      setTimeout(bossCounterattack, 700);
    }

    function draw() {
      const hpPct = clamp((pieHp / maxPieHp) * 100, 0, 100);
      const totalSal = Math.max(1, salBase + salPerf + salAllow + salPie);
      const unusedEv = gc.evidence_list.filter((e) => !e.used);
      const visibleEv = unusedEv.slice(0, 2);

      const negCardsHtml = GD.NEGOTIATION_CARDS.map((c, idx) => {
        const preview = c.lines && c.lines.length ? pickRand(c.lines) : c.desc;
        const acc = c.id === "soft_hold" ? "var(--teal)" : c.id === "take_pie" ? "var(--ink-muted)" : "var(--red)";
        return `<button class="neg-card-btn" data-nidx="${idx}" ${busy || battleEnded ? "disabled" : ""} style="border-color:${acc};">
          <span class="neg-name">【${esc(c.name)}】 破盾-${c.pie_dmg}</span>
          <span style="font-size:11px;color:var(--ink-soft);">${esc(preview)}</span>
        </button>`;
      }).join("");

      const evCardsHtml = visibleEv
        .map(
          (e, idx) => `<button class="neg-card-btn ev" data-evidx="${idx}" ${busy || battleEnded ? "disabled" : ""}>
            <span class="neg-name">★证据：${esc(e.title)}（破盾-26）</span>
            <span style="font-size:11px;">${esc(e.plain)}</span>
          </button>`
        )
        .join("");

      const reserveNote = unusedEv.length > 2 ? `<div class="ev-reserve-note">★ 证据池还有 ${unusedEv.length - 2} 张未亮出，打出后自动补位</div>` : "";

      screen.innerHTML = `
        <div class="act6-top">
          <div class="card boss-card">
            <div class="avatar-card">
              <img src="${hrMoodImg()}" alt="" />
              <div class="avatar-name">HR 总监 · Boss</div>
            </div>
            <div class="boss-right">
              <div class="boss-head">
                <span class="badge" style="background:var(--red);color:#FFFDF8;">终局 Boss 战</span>
                <span class="boss-round">回合 ${round} / ${maxRounds}</span>
              </div>
              <div class="next-atk-lbl">${esc(nextAtkPreviewText())}</div>
              <div class="pie-lbl">画饼护盾：${Math.max(0, pieHp)} / ${maxPieHp}</div>
              <div class="pie-bar-bg"><div class="pie-bar-fill" style="width:${hpPct}%"></div></div>
              <div class="boss-speech">
                <div class="boss-speech-title">${esc(bossTitle)}</div>
                <div class="boss-speech-line">${esc(bossLine)}</div>
              </div>
            </div>
          </div>
          <div class="sal-card">
            <div class="sal-total">稳拿底薪：¥${gc.negotiated_salary}/月（画饼 ¥${gc.promised_salary}）</div>
            <div class="sal-bar">
              <div class="sal-seg base" style="flex-grow:${Math.max(0.15, salBase / totalSal)}"></div>
              <div class="sal-seg perf" style="flex-grow:${Math.max(0.08, salPerf / totalSal)}"></div>
              <div class="sal-seg allow" style="flex-grow:${Math.max(0.05, salAllow / totalSal)}"></div>
              <div class="sal-seg pie" style="flex-grow:${Math.max(0.02, salPie / totalSal)}"></div>
            </div>
            <div class="sal-legend">底¥${salBase} · 绩¥${salPerf} · 补¥${salAllow} · 饼¥${salPie}</div>
          </div>
          <div class="battle-log">${esc(battleLog)}</div>
        </div>
        <div class="act6-bottom">
          <div class="cards-grid">${negCardsHtml}${evCardsHtml}${reserveNote}</div>
          <button id="act6-retreat-btn" class="retreat-btn" ${busy || battleEnded ? "disabled" : ""}>合上本子 · 体面撤退（保住尊严全身而退）</button>
        </div>
      `;

      if (!busy && !battleEnded) {
        screen.querySelectorAll("button[data-nidx]").forEach((btn) => {
          btn.onclick = () => {
            const c = GD.NEGOTIATION_CARDS[Number(btn.dataset.nidx)];
            playCard(c, false);
          };
        });
        screen.querySelectorAll("button[data-evidx]").forEach((btn) => {
          btn.onclick = () => {
            const e = visibleEv[Number(btn.dataset.evidx)];
            if (!e) return;
            playCard({
              id: "evidence",
              name: "证据：" + e.title,
              pie_dmg: 26,
              salary_gain: 1200,
              dignity_delta: 10,
              mind_delta: 5,
              stamp: "铁证破盾",
              counter: 1,
            }, true);
          };
        });
        $("#act6-retreat-btn", screen).onclick = () => {
          if (busy || battleEnded) return;
          busy = true;
          AM.play("paper");
          Stamp.show("体面撤退", "#2563EB", 5);
          setTimeout(() => {
            if (currentScreen === "act6") showEndingScreen(gc.resolveFinalEnding(true));
          }, 500);
        };
      }
    }

    draw();
  }

  // ========================= SCREEN 7: ENDING =========================
  function showEndingScreen(endingId) {
    currentScreen = "ending";
    act6ItemCallback = null;
    closeAllModals();
    setChromeVisible(false);
    Danmaku.clear();

    const end = GD.ENDINGS[endingId] || GD.ENDINGS.barely_landed;
    const isNew = SM.unlockEnding(end.id);
    SM.recordRun(gc.negotiated_salary, gc.red_flags_found, gc.counters_count);
    if (end.rank === "SSR" || end.rank === "SR") AM.play("victory");
    else AM.play("gameover");

    const track = gc.getTrack();
    const totalEndings = Object.keys(GD.ENDINGS).length;
    const totalFlags = Object.keys(GD.ALL_RED_FLAGS).length;
    const personaPart = gc.resume_persona ? `（人设：${gc.resume_persona}）` : "";
    const shareText = `【已读不回：求职大冒险】我通关了「${track.name}」${personaPart}，解锁 ${end.rank} 结局《${end.title}》！揪出 ${gc.red_flags_found} 条红旗、反杀 ${gc.counters_count} 次、最终底薪估算 ¥${gc.negotiated_salary}/月。`;
    const metaText = `${track.name}  ·  ${gc.current_jd.company}${gc.resume_persona ? `\n简历人设：${gc.resume_persona}` : ""}`;
    const cleanQ = String(gc.most_absurd_quote || "").trim().replace(/^「/, "").replace(/」$/, "");

    const screen = document.createElement("div");
    screen.className = "screen ending-scroll";
    screen.innerHTML = `
      <div class="poster" style="border-color:${end.color};">
        <div class="poster-tags">
          <span class="badge" style="background:var(--slate);color:#FFFDF8;">防坑战力报告</span>
          <span class="badge" style="background:${end.color}18;color:${end.color};border-color:${end.color};">${esc(end.tag)}</span>
          ${isNew ? `<span class="badge" style="background:var(--gold-soft);color:#8E6105;border-color:var(--gold);">★ 新解锁!</span>` : ""}
        </div>
        <div class="poster-head">
          <div class="poster-head-left">
            <div class="poster-title" style="color:var(--ink);">《${esc(end.title)}》</div>
            <div class="poster-meta">${esc(metaText)}</div>
          </div>
          <div class="poster-stamp" style="border-color:${end.color};color:${end.color};">
            <div class="poster-rank">${esc(end.rank)}</div>
            <div class="poster-stamp-txt">${esc(end.stamp)}</div>
          </div>
        </div>
        <div class="poster-epi">${esc(end.epilogue)}</div>
        <div class="metrics-grid">
          <div class="metric-chip" style="border-color:var(--teal);">
            <div class="metric-lbl">稳拿月薪估算</div>
            <div class="metric-val" style="color:var(--teal);">¥${gc.negotiated_salary}</div>
          </div>
          <div class="metric-chip" style="border-color:var(--red);">
            <div class="metric-lbl">揪出 JD 红旗</div>
            <div class="metric-val" style="color:var(--red);">${gc.red_flags_found} / ${gc.total_red_flags_in_jd}</div>
          </div>
          <div class="metric-chip" style="border-color:var(--gold);">
            <div class="metric-lbl">反杀 / 最高连击</div>
            <div class="metric-val" style="color:#A16207;">${gc.counters_count} 次 · x${Math.max(1, gc.max_combo)}</div>
          </div>
          <div class="metric-chip" style="border-color:var(--amber);">
            <div class="metric-lbl">求职总开销</div>
            <div class="metric-val" style="color:var(--amber);">¥${gc.living_cost_total}</div>
          </div>
        </div>
        <div class="quote-box">
          <div class="quote-lbl">本局遭遇最离谱名言：</div>
          <div class="quote-txt">「${esc(cleanQ)}」</div>
        </div>
        <div class="poster-prog">图鉴进度：结局 ${SM.data.endings_unlocked.length}/${totalEndings} · 红旗 ${SM.data.red_flags_unlocked.length}/${totalFlags} · 最高 ¥${SM.data.best_salary}</div>
        <button id="end-replay-btn" class="btn-primary red full-cta">再投一份 · 再来一局</button>
        <div class="poster-btn-row">
          <button id="end-copy-btn">复制战报文案</button>
          <button id="end-codex-btn">防坑图鉴</button>
          <button id="end-home-btn">返回主页</button>
        </div>
      </div>
    `;
    contentHost.innerHTML = "";
    contentHost.appendChild(screen);

    const copyBtn = $("#end-copy-btn", screen);
    copyBtn.onclick = () => {
      AM.play("coin");
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareText).then(
          () => { copyBtn.textContent = "✓ 已复制！"; },
          () => fallbackCopy(shareText)
        );
      } else {
        fallbackCopy(shareText);
      }
    };

    function fallbackCopy(text) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        copyBtn.textContent = "✓ 已复制！";
      } catch (e) {
        Stamp.show("请手动截图", "#D98218", 0);
      }
      ta.remove();
    }

    $("#end-codex-btn", screen).onclick = () => {
      AM.play("click");
      openCodexModal();
    };
    $("#end-home-btn", screen).onclick = () => {
      AM.play("click");
      showTitleScreen();
    };
    $("#end-replay-btn", screen).onclick = () => {
      AM.play("stamp", -2.0);
      gc.startNewRun(gc.track_id);
      showAct1Screen();
    };
  }

  // ========================= BOOT =========================
  showTitleScreen();
})();
