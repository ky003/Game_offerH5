// 1:1 port of SaveManager (localStorage) and GameController.
window.SaveManager = (function () {
  const SAVE_KEY = "read_no_reply_save_v1";

  function defaultData() {
    return {
      muted: false,
      total_runs: 0,
      best_salary: 0,
      best_red_flags: 0,
      best_counters: 0,
      endings_unlocked: [],
      red_flags_unlocked: [],
      quotes_unlocked: [],
    };
  }

  const data = defaultData();

  function load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        Object.keys(data).forEach((k) => {
          if (k in parsed) data[k] = parsed[k];
        });
      }
    } catch (e) {}
  }

  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch (e) {}
  }

  function unlockEnding(id) {
    if (data.endings_unlocked.includes(id)) return false;
    data.endings_unlocked.push(id);
    save();
    return true;
  }

  function unlockRedFlag(id) {
    if (data.red_flags_unlocked.includes(id)) return false;
    data.red_flags_unlocked.push(id);
    save();
    return true;
  }

  function unlockQuote(id) {
    if (data.quotes_unlocked.includes(id)) return false;
    data.quotes_unlocked.push(id);
    save();
    return true;
  }

  function recordRun(salary, redFlags, counters) {
    data.total_runs = (data.total_runs | 0) + 1;
    if (salary > (data.best_salary | 0)) data.best_salary = salary;
    if (redFlags > (data.best_red_flags | 0)) data.best_red_flags = redFlags;
    if (counters > (data.best_counters | 0)) data.best_counters = counters;
    save();
  }

  load();
  return { data, load, save, unlockEnding, unlockRedFlag, unlockQuote, recordRun };
})();

window.createGameController = function () {
  const GD = window.GameData;
  const SM = window.SaveManager;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const pickRand = (arr) => arr[Math.floor(Math.random() * arr.length)];

  const listeners = {
    stats: [],
    stage: [],
    instantEnd: [],
    danger: [],
  };

  const gc = {
    track_id: "programmer",
    current_jd: null,
    act_index: 0,
    stage_title: "求职准备",

    money: 4500,
    max_money: 10000,
    mind: 85,
    dignity: 85,
    offer: 0,

    evidence_list: [],
    items: [],
    shield_active: false,
    red_flags_found: 0,
    total_red_flags_in_jd: 6,
    false_alarms: 0,
    counters_count: 0,
    hr_shield_broken: false,
    used_calc_hourly: false,
    negotiated_salary: 0,
    promised_salary: 15000,
    most_absurd_quote: "刚发布2年的框架要5年经验",
    quotes_met: [],
    resume_persona: "",
    form_completed: false,
    ending_triggered: false,
    combo_count: 0,
    max_combo: 0,
    living_cost_total: 0,
    active_perks: [],

    on(evt, fn) { if (listeners[evt]) listeners[evt].push(fn); },
    _emit(evt, ...args) { (listeners[evt] || []).forEach((fn) => fn(...args)); },

    addPerk(perkId) {
      if (perkId) {
        this.active_perks.push(perkId);
        this._emit("stats", this.getSnapshot(), {});
      }
    },
    hasPerk(perkId) { return this.active_perks.includes(perkId); },
    countPerk(perkId) { return this.active_perks.filter((p) => p === perkId).length; },

    startNewRun(selectedTrack) {
      this.track_id = GD.TRACKS[selectedTrack] ? selectedTrack : "programmer";
      const t = GD.TRACKS[this.track_id];
      this.money = t.start_money;
      this.mind = 85;
      this.dignity = 85;
      this.offer = 0;
      this.promised_salary = t.promised_salary;
      this.negotiated_salary = t.base_salary;
      this.evidence_list = [];
      this.items = [pickRand(["shield", "lag", "smoke"])];
      this.active_perks = [];
      this.shield_active = false;
      this.red_flags_found = 0;
      this.false_alarms = 0;
      this.counters_count = 0;
      this.hr_shield_broken = false;
      this.used_calc_hourly = false;
      this.quotes_met = [];
      this.resume_persona = "";
      this.form_completed = false;
      this.ending_triggered = false;
      this.combo_count = 0;
      this.max_combo = 0;
      this.living_cost_total = 0;

      this.current_jd = pickRand(GD.JD_POOL[this.track_id]);
      this.total_red_flags_in_jd = this.current_jd.clauses.filter((c) => c.flag_id).length;
      this.most_absurd_quote = "扁平化管理，老板直接对接每个提交";
      this.setStage(1, "第 1 幕 · JD 排雷");
      this.emitAll();
    },

    setStage(idx, title) {
      this.act_index = idx;
      this.stage_title = title;
      this._emit("stage", idx, title);
    },

    getTrack() { return GD.TRACKS[this.track_id]; },

    getSnapshot() {
      return {
        money: this.money,
        max_money: this.max_money,
        mind: this.mind,
        dignity: this.dignity,
        offer: this.offer,
        shield_active: this.shield_active,
        evidence_count: this.getUnusedEvidenceCount(),
        items_count: this.items.length,
        perks_count: this.active_perks.length,
        combo_count: this.combo_count,
      };
    },

    emitAll() {
      this._emit("stats", this.getSnapshot(), {});
    },

    spendLivingCost(amount, reason) {
      if (amount <= 0) return {};
      let finalCost = amount;
      if (this.hasPerk("perk_living_discount")) {
        finalCost = Math.max(50, Math.round(finalCost * 0.75));
      }
      if (this.hasPerk("debuff_living_tax")) {
        finalCost = Math.round(finalCost * 1.8);
      }
      this.living_cost_total += finalCost;
      // Match Godot: apply_effects({"money": -finalCost}, true)
      const deltas = this.applyEffects({ money: -finalCost }, true);
      deltas.reason = reason;
      return deltas;
    },

    registerComboStep(isCounter) {
      if (isCounter) {
        this.combo_count += 1;
        if (this.combo_count > this.max_combo) this.max_combo = this.combo_count;
      } else {
        this.combo_count = 0;
      }
      this._emit("stats", this.getSnapshot(), {});
      return this.combo_count;
    },

    formatDeltas(deltas) {
      const parts = [];
      if (deltas.offer) parts.push(`Offer ${deltas.offer > 0 ? "+" : ""}${deltas.offer}%`);
      if (deltas.mind) parts.push(`心态 ${deltas.mind > 0 ? "+" : ""}${deltas.mind}`);
      if (deltas.dignity) parts.push(`尊严 ${deltas.dignity > 0 ? "+" : ""}${deltas.dignity}`);
      if (deltas.money) parts.push(`存款 ${deltas.money > 0 ? "+" : "-"}¥${Math.abs(deltas.money)}`);
      if (deltas.mind_blocked) parts.push("护盾免疫伤害");
      return parts;
    },

    applyEffects(effects, allowInstantEnd = true) {
      const deltas = {};
      if ("money" in effects) {
        const rawM = effects.money | 0;
        let dm = rawM === 0 ? 0 : Math.round(rawM * 1.8);
        if (rawM !== 0 && Math.abs(dm) < 200) dm = rawM > 0 ? 200 : -200;
        this.money = clamp(this.money + dm, 0, this.max_money);
        deltas.money = dm;
      }
      if ("mind" in effects) {
        const rawMind = effects.mind | 0;
        let dmind = rawMind === 0 ? 0 : Math.round(rawMind * 1.65);
        if (rawMind !== 0 && Math.abs(dmind) < 6) dmind = rawMind > 0 ? 6 : -6;
        if (dmind < 0 && this.hasPerk("perk_mind_guard")) dmind = Math.min(-1, Math.round(dmind * 0.8));
        if (dmind < 0 && this.hasPerk("debuff_mind_fragile")) dmind = Math.round(dmind * 1.3);
        if (dmind < 0 && this.shield_active) {
          this.shield_active = false;
          dmind = 0;
          deltas.mind_blocked = true;
        }
        this.mind = clamp(this.mind + dmind, 0, 100);
        if (dmind !== 0) deltas.mind = dmind;
      }
      if ("dignity" in effects) {
        const rawD = effects.dignity | 0;
        let dd = rawD === 0 ? 0 : Math.round(rawD * 1.65);
        if (rawD !== 0 && Math.abs(dd) < 6) dd = rawD > 0 ? 6 : -6;
        if (dd < 0 && this.hasPerk("perk_dignity_guard")) dd = Math.min(-1, Math.round(dd * 0.8));
        if (dd < 0 && this.hasPerk("debuff_dignity_fragile")) dd = Math.round(dd * 1.3);
        if (dd < 0 && deltas.mind_blocked) dd = 0;
        this.dignity = clamp(this.dignity + dd, 0, 100);
        if (dd !== 0) deltas.dignity = dd;
      }
      if ("offer" in effects) {
        const rawOf = effects.offer | 0;
        const dof = rawOf === 0 ? 0 : Math.round(rawOf * 1.3);
        this.offer = clamp(this.offer + dof, 0, 100);
        deltas.offer = dof;
      }
      if ("counter" in effects) {
        this.counters_count += effects.counter | 0;
      }

      this._emit("stats", this.getSnapshot(), deltas);

      if (this.mind <= 22 && this.mind > 0) this._emit("danger", "心态");
      else if (this.dignity <= 22 && this.dignity > 0) this._emit("danger", "尊严");
      else if (this.money <= 800 && this.money > 0) this._emit("danger", "存款");

      if (allowInstantEnd && !this.ending_triggered) {
        if (this.money <= 0) {
          this.ending_triggered = true;
          this._emit("instantEnd", "bankrupt");
        } else if (this.mind <= 0) {
          this.ending_triggered = true;
          this._emit("instantEnd", "madness");
        } else if (this.dignity <= 0) {
          this.ending_triggered = true;
          this._emit("instantEnd", "slave");
        }
      }
      return deltas;
    },

    addEvidence(flagId) {
      if (!GD.ALL_RED_FLAGS[flagId]) return false;
      if (this.evidence_list.some((e) => e.flag_id === flagId)) return false;
      const info = GD.ALL_RED_FLAGS[flagId];
      this.evidence_list.push({ flag_id: flagId, title: info.title, plain: info.plain, used: false });
      this.red_flags_found += 1;
      SM.unlockRedFlag(flagId);
      this._emit("stats", this.getSnapshot(), {});
      return true;
    },

    getUnusedEvidenceCount() {
      return this.evidence_list.filter((e) => !e.used).length;
    },

    consumeOneEvidence() {
      for (let i = 0; i < this.evidence_list.length; i++) {
        if (!this.evidence_list[i].used) {
          this.evidence_list[i].used = true;
          this._emit("stats", this.getSnapshot(), {});
          return this.evidence_list[i];
        }
      }
      return null;
    },

    addItem(itemId) {
      if (!GD.ITEMS[itemId] || this.items.length >= 4) return;
      this.items.push(itemId);
      this._emit("stats", this.getSnapshot(), {});
    },

    useItem(itemId) {
      const idx = this.items.indexOf(itemId);
      if (idx < 0) return null;
      this.items.splice(idx, 1);
      this._emit("stats", this.getSnapshot(), {});
      const info = GD.ITEMS[itemId];
      switch (itemId) {
        case "shield":
          this.shield_active = true;
          this.applyEffects({ mind: 10 }, false);
          return { stamp: info.stamp, text: "已开启【已读不回护盾】！下一次大饼伤害自动免疫，心态 +10。", pie_dmg: 0, salary_gain: 0 };
        case "smoke":
          this.applyEffects({ offer: 15, dignity: 12 }, false);
          return { stamp: info.stamp, text: "甩出「保密协议」烟雾弹！Offer +15、尊严 +12。", pie_dmg: 20, salary_gain: 700 };
        case "recorder":
          this.applyEffects({ dignity: 15, counter: 1 }, false);
          return { stamp: info.stamp, text: "红灯亮起！HR 瞬间语气柔和了八度！尊严 +15。", pie_dmg: 35, salary_gain: 1500 };
        case "lag":
          this.applyEffects({ mind: 18, dignity: 6 }, false);
          return { stamp: info.stamp, text: "「喂？您刚刚说啥？卡住了没听清！」心态 +18、尊严 +6。", pie_dmg: 22, salary_gain: 800 };
        case "lawbook":
          this.applyEffects({ dignity: 18, counter: 1 }, false);
          return { stamp: info.stamp, text: "翻开《劳动法》第 38 条朗读！HR 瞬间端正坐姿，尊严 +18。", pie_dmg: 40, salary_gain: 1800 };
      }
      return null;
    },

    recordQuote(quoteId, quoteText) {
      if (quoteId) SM.unlockQuote(quoteId);
      if (!this.quotes_met.includes(quoteText)) this.quotes_met.push(quoteText);
      if (quoteText.length > this.most_absurd_quote.length || Math.random() < 0.35) {
        this.most_absurd_quote = quoteText;
      }
    },

    resolveFinalEnding(retreated) {
      if (this.money <= 0) return "bankrupt";
      if (this.mind <= 0) return "madness";
      if (this.dignity <= 0) return "slave";
      if (retreated) return "retreat";
      if (this.hr_shield_broken && this.used_calc_hourly && this.dignity >= 78) return "hr_quit";
      if (this.hr_shield_broken && (this.negotiated_salary >= Math.floor(this.promised_salary * 0.9) || (this.dignity >= 82 && this.counters_count >= 4))) return "master";
      if (this.red_flags_found >= Math.max(4, this.total_red_flags_in_jd - 1) && this.counters_count >= 3) return "advisor";
      if (this.offer < 45 && !this.hr_shield_broken) return "ghosted";
      if (this.negotiated_salary < Math.floor(this.promised_salary * 0.56) && this.dignity < 60) return "fullstack_one";
      return "barely_landed";
    },
  };

  return gc;
};
