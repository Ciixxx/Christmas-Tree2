/**
 * ============================================================================
 *  梦幻极光 3D 粒子圣诞树贺卡 — 音频与水晶八音盒合成引擎 (audio.js)
 *  零外部音频依赖：纯 Web Audio API 合成空灵水晶八音盒圣诞曲 + 互动星光音效
 *  同时支持在 config.js 配置 customBgmUrl 无缝切换自定义 MP3
 * ============================================================================
 */
(function (global) {
  "use strict";

  // 音符频率表 (Hz)
  var NOTE_FREQ = {
    C2: 65.41, D2: 73.42, E2: 82.41, F2: 87.31, G2: 98.0, A2: 110.0, B2: 123.47,
    C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, B3: 246.94,
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0, B5: 987.77,
    C6: 1046.5, D6: 1174.66, E6: 1318.51, F6: 1396.91, G6: 1567.98, A6: 1760.0, B6: 1975.53,
    C7: 2093.0, D7: 2349.32, E7: 2637.02
  };

  // 和谐的 C 利底亚/五声音阶，用于指尖星花轻响，与圣诞曲完全和谐
  var SPARKLE_SCALE = [
    NOTE_FREQ.C6, NOTE_FREQ.D6, NOTE_FREQ.E6,
    NOTE_FREQ.G6, NOTE_FREQ.A6, NOTE_FREQ.C7, NOTE_FREQ.D7
  ];

  /**
   * 编排《平安夜 (Silent Night)》+《We Wish You a Merry Christmas》柔和水晶八音盒串烧
   * 每条事件: [beatStart, melodyNoteOrNull, durationBeats, velocity, chordArpNotesOrNull]
   * 3/4 拍，每拍约 0.66 秒，温柔治愈节奏
   */
  function buildChristmasScore() {
    var events = [];
    var b = 0;

    function add(melody, dur, vel, arp) {
      events.push({
        beat: b,
        melody: melody,
        dur: dur,
        vel: vel || 0.72,
        arp: arp || null
      });
      b += dur;
    }

    // ---------- 第一乐章：Silent Night (平安夜) 柔和八音盒 ----------
    // Bar 1-2: G5. A5 G5 | E5---
    add("G5", 1.5, 0.72, ["C4", "G4", "E5"]);
    add("A5", 0.5, 0.64, null);
    add("G5", 1.0, 0.68, ["C4"]);
    add("E5", 3.0, 0.66, ["C4", "G4", "C5"]);

    // Bar 3-4: G5. A5 G5 | E5---
    add("G5", 1.5, 0.72, ["C4", "G4", "E5"]);
    add("A5", 0.5, 0.64, null);
    add("G5", 1.0, 0.68, ["C4"]);
    add("E5", 3.0, 0.66, ["C4", "G4", "C5"]);

    // Bar 5-6: D6-- D6 | B5---
    add("D6", 2.0, 0.76, ["G3", "D4", "B4"]);
    add("D6", 1.0, 0.70, ["G4"]);
    add("B5", 3.0, 0.68, ["G3", "D4", "G4"]);

    // Bar 7-8: C6-- C6 | G5---
    add("C6", 2.0, 0.76, ["C4", "G4", "E5"]);
    add("C6", 1.0, 0.70, ["E4"]);
    add("G5", 3.0, 0.66, ["C4", "E4", "G4"]);

    // Bar 9-10: A5-- A5 | C6. B5 A5
    add("A5", 2.0, 0.74, ["F3", "C4", "A4"]);
    add("A5", 1.0, 0.68, ["F4"]);
    add("C6", 1.5, 0.76, ["F3", "C4", "A4"]);
    add("B5", 0.5, 0.66, null);
    add("A5", 1.0, 0.68, ["F4"]);

    // Bar 11-12: G5. A5 G5 | E5---
    add("G5", 1.5, 0.72, ["C4", "G4", "E5"]);
    add("A5", 0.5, 0.64, null);
    add("G5", 1.0, 0.66, ["G4"]);
    add("E5", 3.0, 0.64, ["C4", "G4", "C5"]);

    // Bar 13-14: A5-- A5 | C6. B5 A5
    add("A5", 2.0, 0.74, ["F3", "C4", "A4"]);
    add("A5", 1.0, 0.68, ["F4"]);
    add("C6", 1.5, 0.76, ["F3", "C4", "A4"]);
    add("B5", 0.5, 0.66, null);
    add("A5", 1.0, 0.68, ["F4"]);

    // Bar 15-16: G5. A5 G5 | E5---
    add("G5", 1.5, 0.72, ["C4", "G4", "E5"]);
    add("A5", 0.5, 0.64, null);
    add("G5", 1.0, 0.66, ["G4"]);
    add("E5", 3.0, 0.64, ["C4", "G4", "C5"]);

    // Bar 17-18: D6-- D6 | F6. D6 B5
    add("D6", 2.0, 0.78, ["G3", "D4", "B4"]);
    add("D6", 1.0, 0.72, ["G4"]);
    add("F6", 1.5, 0.80, ["G3", "F4", "B4"]);
    add("D6", 0.5, 0.68, null);
    add("B5", 1.0, 0.68, ["G4"]);

    // Bar 19-20: C6--- | E6---
    add("C6", 3.0, 0.78, ["C4", "G4", "E5"]);
    add("E6", 3.0, 0.76, ["C4", "G4", "C5"]);

    // Bar 21-22: C6 G5 E5 | G5. F5 D5
    add("C6", 1.0, 0.70, ["C4", "G4"]);
    add("G5", 1.0, 0.64, ["E4"]);
    add("E5", 1.0, 0.62, ["C4"]);
    add("G5", 1.5, 0.68, ["G3", "D4", "B4"]);
    add("F5", 0.5, 0.60, null);
    add("D5", 1.0, 0.60, ["G3"]);

    // Bar 23-24: C5--- (温暖留白过渡)
    add("C5", 4.0, 0.70, ["C4", "G4", "D5", "E5"]);

    // ---------- 第二乐章：We Wish You a Merry Christmas 轻柔星光变奏 ----------
    add("G5", 1.0, 0.66, null);

    // Bar 1: C6 C6 D6 C6 B5
    add("C6", 1.0, 0.74, ["C4", "G4", "E5"]);
    add("C6", 0.5, 0.66, null);
    add("D6", 0.5, 0.70, null);
    add("C6", 0.5, 0.66, null);
    add("B5", 0.5, 0.64, null);

    // Bar 2: A5 A5 A5
    add("A5", 1.0, 0.72, ["F3", "C4", "A4"]);
    add("A5", 1.0, 0.66, ["F4"]);
    add("A5", 1.0, 0.68, null);

    // Bar 3: D6 D6 E6 D6 C6
    add("D6", 1.0, 0.75, ["D4", "A4", "F5"]);
    add("D6", 0.5, 0.66, null);
    add("E6", 0.5, 0.72, null);
    add("D6", 0.5, 0.66, null);
    add("C6", 0.5, 0.64, null);

    // Bar 4: B5 G5 G5
    add("B5", 1.0, 0.72, ["G3", "D4", "B4"]);
    add("G5", 1.0, 0.64, ["G4"]);
    add("G5", 1.0, 0.66, null);

    // Bar 5: E6 E6 F6 E6 D6
    add("E6", 1.0, 0.78, ["C4", "G4", "E5"]);
    add("E6", 0.5, 0.68, null);
    add("F6", 0.5, 0.74, null);
    add("E6", 0.5, 0.68, null);
    add("D6", 0.5, 0.66, null);

    // Bar 6: C6 A5 G5 G5
    add("C6", 1.0, 0.74, ["A3", "E4", "C5"]);
    add("A5", 1.0, 0.66, ["E4"]);
    add("G5", 0.5, 0.62, null);
    add("G5", 0.5, 0.64, null);

    // Bar 7: A5 D6 B5
    add("A5", 1.0, 0.70, ["F3", "C4", "A4"]);
    add("D6", 1.0, 0.74, ["G3", "D4", "B4"]);
    add("B5", 1.0, 0.70, ["G4"]);

    // Bar 8: C6--- (温暖余韵 + 气口后循环)
    add("C6", 4.5, 0.76, ["C4", "G4", "E5", "G5"]);

    return {
      events: events,
      totalBeats: b
    };
  }

  function AuroraAudioController() {
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.bgmGain = null;
    this.delayLeft = null;
    this.delayRight = null;
    this.customAudioEl = null;

    this.isMuted = false;
    this.isPlaying = false;
    this.isUsingCustomMp3 = false;

    this.score = buildChristmasScore();
    this.beatDuration = 0.66; // 约 91 BPM 梦幻八音盒速度
    this.schedulerTimer = null;
    this.nextEventIndex = 0;
    this.loopOriginTime = 0;
    this.sparkleCounter = 0;

    this._bindLifecycle();
  }

  AuroraAudioController.prototype._bindLifecycle = function () {
    var self = this;
    // 页面退到微信后台自动暂停，回到前台且未静音时平滑恢复
    document.addEventListener("visibilitychange", function () {
      if (!self.isPlaying) return;
      if (document.hidden) {
        if (self.ctx && self.ctx.state === "running") {
          self.ctx.suspend().catch(function () {});
        }
        if (self.customAudioEl && !self.customAudioEl.paused) {
          self.customAudioEl.pause();
        }
      } else if (!self.isMuted) {
        if (self.ctx && self.ctx.state === "suspended") {
          self.ctx.resume().catch(function () {});
        }
        if (self.isUsingCustomMp3 && self.customAudioEl) {
          self.customAudioEl.play().catch(function () {});
        }
      }
    });

    // 微信内桥接事件辅助唤醒
    document.addEventListener("WeixinJSBridgeReady", function () {
      if (self.isPlaying && !self.isMuted) {
        if (self.ctx && self.ctx.state === "suspended") {
          self.ctx.resume().catch(function () {});
        }
        if (self.isUsingCustomMp3 && self.customAudioEl) {
          self.customAudioEl.play().catch(function () {});
        }
      }
    });
  };

  AuroraAudioController.prototype._ensureContext = function () {
    if (this.ctx) {
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(function () {});
      }
      return true;
    }

    var AudioCtx = global.AudioContext || global.webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      var ctx = new AudioCtx();
      this.ctx = ctx;

      // 防爆音轻压缩器
      var compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.18;

      var masterGain = ctx.createGain();
      var cfgVol = (global.AURORA_CONFIG && global.AURORA_CONFIG.audio && global.AURORA_CONFIG.audio.masterVolume) || 0.72;
      masterGain.gain.value = this.isMuted ? 0.0001 : cfgVol;

      // 梦幻立体声延迟混响网络（为水晶八音盒和星光风铃营造极光空间感）
      var reverbSend = ctx.createGain();
      reverbSend.gain.value = 0.42;

      var lowpass = ctx.createBiquadFilter();
      lowpass.type = "lowpass";
      lowpass.frequency.value = 2600;

      var delayL = ctx.createDelay(1.0);
      delayL.delayTime.value = 0.29;
      var delayR = ctx.createDelay(1.0);
      delayR.delayTime.value = 0.43;

      var fbL = ctx.createGain();
      fbL.gain.value = 0.34;
      var fbR = ctx.createGain();
      fbR.gain.value = 0.32;

      var wetGain = ctx.createGain();
      wetGain.gain.value = 0.48;

      reverbSend.connect(lowpass);
      lowpass.connect(delayL);
      lowpass.connect(delayR);

      delayL.connect(fbL);
      fbL.connect(delayR);
      delayR.connect(fbR);
      fbR.connect(delayL);

      delayL.connect(wetGain);
      delayR.connect(wetGain);

      var bgmGain = ctx.createGain();
      bgmGain.gain.value = 0.78;
      var sfxGain = ctx.createGain();
      sfxGain.gain.value = 0.9;

      // 干湿路由汇入总压限器
      bgmGain.connect(compressor);
      bgmGain.connect(reverbSend);
      sfxGain.connect(compressor);
      sfxGain.connect(reverbSend);
      wetGain.connect(compressor);

      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.masterGain = masterGain;
      this.bgmGain = bgmGain;
      this.sfxGain = sfxGain;
      this.delayLeft = delayL;
      this.delayRight = delayR;

      if (ctx.state === "suspended") {
        ctx.resume().catch(function () {});
      }
      return true;
    } catch (e) {
      return false;
    }
  };

  /**
   * 合成清澈温暖的水晶八音盒 / 钢片琴音色
   */
  AuroraAudioController.prototype._triggerCelestaNote = function (freq, startTime, duration, velocity, dest) {
    if (!this.ctx || !freq) return;
    var ctx = this.ctx;
    var target = dest || this.bgmGain;
    var vel = Math.max(0.05, Math.min(1.0, velocity || 0.65));

    var noteGain = ctx.createGain();
    var peak = 0.17 * vel;
    noteGain.gain.setValueAtTime(0.0001, startTime);
    noteGain.gain.linearRampToValueAtTime(peak, startTime + 0.008);
    noteGain.gain.exponentialRampToValueAtTime(peak * 0.36, startTime + 0.22);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.max(0.55, duration));
    noteGain.connect(target);

    // 1. 基频温暖正弦波
    var osc1 = ctx.createOscillator();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(freq, startTime);
    osc1.connect(noteGain);

    // 2. 二倍柔和泛音（增强晶体明亮度）
    var osc2 = ctx.createOscillator();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(freq * 2.0, startTime);
    var g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.16, startTime);
    g2.gain.exponentialRampToValueAtTime(0.001, startTime + Math.min(0.45, duration * 0.55));
    osc2.connect(g2);
    g2.connect(noteGain);

    // 3. 极短金属拨片敲击泛音（八音盒灵动感核心）
    var osc3 = ctx.createOscillator();
    osc3.type = "triangle";
    osc3.frequency.setValueAtTime(Math.min(freq * 5.04, 10500), startTime);
    var g3 = ctx.createGain();
    g3.gain.setValueAtTime(0.055 * vel, startTime);
    g3.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.048);
    osc3.connect(g3);
    g3.connect(noteGain);

    var stopAt = startTime + Math.max(0.6, duration) + 0.05;
    osc1.start(startTime);
    osc2.start(startTime);
    osc3.start(startTime);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    osc3.stop(startTime + 0.07);
  };

  /**
   * 合成轻柔极光氛围和弦铺底（极轻音量，托住八音盒空灵感）
   */
  AuroraAudioController.prototype._triggerWarmPad = function (freq, startTime, duration, velocity) {
    if (!this.ctx || !freq) return;
    var ctx = this.ctx;
    var osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq * 0.5, startTime);

    var gain = ctx.createGain();
    var peak = 0.045 * (velocity || 0.6);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peak, startTime + 0.45);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration + 0.4);

    osc.connect(gain);
    gain.connect(this.bgmGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.5);
  };

  AuroraAudioController.prototype._scheduleBgmLoop = function () {
    if (!this.ctx || this.isUsingCustomMp3 || !this.isPlaying) return;
    var ctx = this.ctx;
    if (ctx.state !== "running") return;

    var lookAhead = 0.42;
    var now = ctx.currentTime;
    var events = this.score.events;
    var loopDuration = this.score.totalBeats * this.beatDuration;

    // 防止切后台很久导致时间漂移堆积
    if (this.loopOriginTime + events[this.nextEventIndex].beat * this.beatDuration < now - 1.0) {
      this.loopOriginTime = now + 0.08;
      this.nextEventIndex = 0;
    }

    var safety = 0;
    while (safety < 16) {
      safety++;
      var ev = events[this.nextEventIndex];
      var evTime = this.loopOriginTime + ev.beat * this.beatDuration;
      if (evTime > now + lookAhead) break;

      if (evTime >= now - 0.05) {
        var noteTime = Math.max(now + 0.01, evTime);
        var durSec = Math.max(0.75, ev.dur * this.beatDuration * 1.35);

        // 主旋律八音盒音符
        if (ev.melody && NOTE_FREQ[ev.melody]) {
          this._triggerCelestaNote(NOTE_FREQ[ev.melody], noteTime, durSec, ev.vel, this.bgmGain);
        }

        // 温柔竖琴分解和弦伴奏
        if (ev.arp && ev.arp.length) {
          for (var i = 0; i < ev.arp.length; i++) {
            var arpFreq = NOTE_FREQ[ev.arp[i]];
            if (arpFreq) {
              var offset = i * 0.055;
              this._triggerCelestaNote(arpFreq, noteTime + offset, 1.75, 0.36, this.bgmGain);
              if (i === 0 && ev.arp.length >= 3) {
                this._triggerWarmPad(arpFreq, noteTime, ev.dur * this.beatDuration * 1.4, 0.5);
              }
            }
          }
        }
      }

      this.nextEventIndex++;
      if (this.nextEventIndex >= events.length) {
        this.nextEventIndex = 0;
        this.loopOriginTime += loopDuration;
      }
    }
  };

  AuroraAudioController.prototype.unlockAndStartBgm = function () {
    var ready = this._ensureContext();
    this.isPlaying = true;

    var customUrl =
      global.AURORA_CONFIG &&
      global.AURORA_CONFIG.audio &&
      typeof global.AURORA_CONFIG.audio.customBgmUrl === "string"
        ? global.AURORA_CONFIG.audio.customBgmUrl.trim()
        : "";

    if (customUrl) {
      this._startCustomMp3(customUrl);
      return ready;
    }

    if (ready) {
      this._startSynthBgm();
    }
    return ready;
  };

  AuroraAudioController.prototype._startCustomMp3 = function (url) {
    var self = this;
    try {
      if (!this.customAudioEl) {
        var el = document.createElement("audio");
        el.loop = true;
        el.preload = "auto";
        el.src = url;
        el.volume = (global.AURORA_CONFIG && global.AURORA_CONFIG.audio && global.AURORA_CONFIG.audio.masterVolume) || 0.72;
        el.addEventListener("error", function () {
          // 自定义 MP3 加载失败时自动无感回退至内置水晶八音盒
          self.isUsingCustomMp3 = false;
          self._startSynthBgm();
        });
        this.customAudioEl = el;
      }
      this.isUsingCustomMp3 = true;
      this.customAudioEl.muted = this.isMuted;
      var p = this.customAudioEl.play();
      if (p && typeof p.catch === "function") {
        p.catch(function () {
          self.isUsingCustomMp3 = false;
          self._startSynthBgm();
        });
      }
    } catch (e) {
      this.isUsingCustomMp3 = false;
      this._startSynthBgm();
    }
  };

  AuroraAudioController.prototype._startSynthBgm = function () {
    if (!this.ctx) return;
    if (this.schedulerTimer) return;
    // 稍微延后 0.65 秒让开场星河汇聚风铃先划破宁静夜空，再优雅衔接圣诞八音盒旋律
    this.loopOriginTime = this.ctx.currentTime + 0.65;
    this.nextEventIndex = 0;

    var self = this;
    this.schedulerTimer = setInterval(function () {
      self._scheduleBgmLoop();
    }, 110);
  };

  AuroraAudioController.prototype.toggleMute = function () {
    this.isMuted = !this.isMuted;
    var cfgVol = (global.AURORA_CONFIG && global.AURORA_CONFIG.audio && global.AURORA_CONFIG.audio.masterVolume) || 0.72;

    if (this.ctx && this.masterGain) {
      var now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.isMuted ? 0.0001 : cfgVol, now, 0.04);
      if (!this.isMuted && this.ctx.state === "suspended") {
        this.ctx.resume().catch(function () {});
      }
    }

    if (this.customAudioEl) {
      this.customAudioEl.muted = this.isMuted;
      if (!this.isMuted && this.isPlaying && this.customAudioEl.paused) {
        this.customAudioEl.play().catch(function () {});
      }
    }

    return this.isMuted;
  };

  AuroraAudioController.prototype._canPlaySfx = function () {
    var enabled =
      !global.AURORA_CONFIG ||
      !global.AURORA_CONFIG.audio ||
      global.AURORA_CONFIG.audio.enableSfx !== false;
    return enabled && !this.isMuted && this._ensureContext();
  };

  /** 音效 1：粒子龙卷汇聚成树的星河升腾风铃 + 树顶点亮大九和弦 */
  AuroraAudioController.prototype.playConvergeSwirl = function () {
    if (!this._canPlaySfx()) return;
    var now = this.ctx.currentTime + 0.02;
    var swirlNotes = [
      "C4", "G4", "D5", "E5", "G5", "B5",
      "C6", "D6", "E6", "G6", "B6", "C7"
    ];
    for (var i = 0; i < swirlNotes.length; i++) {
      var t = now + i * 0.14 + Math.pow(i / swirlNotes.length, 1.5) * 0.35;
      var vel = 0.28 + (i / swirlNotes.length) * 0.42;
      this._triggerCelestaNote(NOTE_FREQ[swirlNotes[i]], t, 1.8, vel, this.sfxGain);
    }

    // 约 3.15s 时树顶八角星璀璨绽放的温暖和弦
    var crownTime = now + 3.1;
    var crownChord = ["C5", "G5", "D6", "E6", "C7"];
    for (var j = 0; j < crownChord.length; j++) {
      this._triggerCelestaNote(NOTE_FREQ[crownChord[j]], crownTime + j * 0.045, 2.6, 0.62, this.sfxGain);
    }
  };

  /** 音效 2：指尖点击星花风铃（按点击横坐标映射清脆音高） */
  AuroraAudioController.prototype.playTapSparkle = function (normX) {
    if (!this._canPlaySfx()) return;
    var idx;
    if (typeof normX === "number" && !isNaN(normX)) {
      idx = Math.floor(Math.max(0, Math.min(0.999, normX)) * SPARKLE_SCALE.length);
    } else {
      idx = this.sparkleCounter++ % SPARKLE_SCALE.length;
    }
    var freq = SPARKLE_SCALE[idx];
    var now = this.ctx.currentTime + 0.005;
    this._triggerCelestaNote(freq, now, 1.15, 0.56, this.sfxGain);
    // 伴随一颗极轻的五度泛音星光
    this._triggerCelestaNote(freq * 1.5 > 4000 ? freq * 0.75 : freq * 1.5, now + 0.055, 0.85, 0.24, this.sfxGain);
  };

  /** 音效 3：点击树顶八角星触发「极光流星雨」天琴滑音 */
  AuroraAudioController.prototype.playMeteorShower = function () {
    if (!this._canPlaySfx()) return;
    var now = this.ctx.currentTime + 0.01;
    var cascade = ["E7", "D7", "C7", "A6", "G6", "E6", "D6", "C6", "E6", "G6", "B6", "D7", "E7"];
    for (var i = 0; i < cascade.length; i++) {
      var f = NOTE_FREQ[cascade[i]];
      if (f) {
        this._triggerCelestaNote(f, now + i * 0.068, 1.6, 0.58 - i * 0.015, this.sfxGain);
      }
    }
  };

  /** 音效 4：放飞圣诞心愿星辰的上升彗星风铃 */
  AuroraAudioController.prototype.playWishLaunch = function () {
    if (!this._canPlaySfx()) return;
    var now = this.ctx.currentTime + 0.01;
    var launch = ["C5", "E5", "G5", "B5", "D6", "G6", "C7"];
    for (var i = 0; i < launch.length; i++) {
      this._triggerCelestaNote(NOTE_FREQ[launch[i]], now + i * 0.085, 1.9, 0.45 + i * 0.05, this.sfxGain);
    }
  };

  /** 音效 5：展开极光贺卡信封的温柔双音提示 */
  AuroraAudioController.prototype.playCardOpen = function () {
    if (!this._canPlaySfx()) return;
    var now = this.ctx.currentTime + 0.01;
    this._triggerCelestaNote(NOTE_FREQ.G5, now, 1.4, 0.45, this.sfxGain);
    this._triggerCelestaNote(NOTE_FREQ.D6, now + 0.09, 1.8, 0.52, this.sfxGain);
    this._triggerCelestaNote(NOTE_FREQ.E6, now + 0.18, 2.0, 0.48, this.sfxGain);
  };

  global.AuroraAudio = new AuroraAudioController();
})(window);
