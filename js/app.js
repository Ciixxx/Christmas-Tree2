/**
 * ============================================================================
 *  梦幻极光 3D 粒子圣诞树贺卡 — 交互主控、贺卡打字机与专属链接系统 (app.js)
 * ============================================================================
 */
(function (global) {
  "use strict";

  var WISH_STORAGE_KEY = "aurora_xmas_wishes_2026_v1";

  // ===================== UTF-8 URL-Safe Base64 贺卡编解码 =====================
  function encodeCardPayload(cardObj) {
    var payload = {
      to: String(cardObj.to || "").slice(0, 40),
      msg: String(cardObj.msg || cardObj.message || "").slice(0, 420),
      from: String(cardObj.from || "").slice(0, 48)
    };
    var json = JSON.stringify(payload);
    var bytes;
    if (typeof TextEncoder !== "undefined") {
      bytes = new TextEncoder().encode(json);
    } else {
      var utf8Str = unescape(encodeURIComponent(json));
      bytes = new Uint8Array(utf8Str.length);
      for (var i = 0; i < utf8Str.length; i++) bytes[i] = utf8Str.charCodeAt(i);
    }
    var binary = "";
    for (var j = 0; j < bytes.length; j++) {
      binary += String.fromCharCode(bytes[j]);
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function decodeCardPayload(encoded) {
    if (!encoded || typeof encoded !== "string") return null;
    try {
      var b64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
      while (b64.length % 4 !== 0) b64 += "=";
      var binary = atob(b64);
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      var json;
      if (typeof TextDecoder !== "undefined") {
        json = new TextDecoder("utf-8").decode(bytes);
      } else {
        json = decodeURIComponent(escape(binary));
      }
      var parsed = JSON.parse(json);
      if (!parsed || typeof parsed !== "object") return null;
      return {
        to: typeof parsed.to === "string" ? parsed.to.slice(0, 40) : "",
        message: typeof parsed.msg === "string" ? parsed.msg.slice(0, 420) : "",
        from: typeof parsed.from === "string" ? parsed.from.slice(0, 48) : ""
      };
    } catch (e) {
      return null;
    }
  }

  function parseCardFromLocation(searchStr, hashStr) {
    var search = typeof searchStr === "string" ? searchStr : "";
    var hash = typeof hashStr === "string" ? hashStr : "";
    var rawCode = null;
    var openCreator = false;

    try {
      var params = new URLSearchParams(search);
      if (params.get("c")) rawCode = params.get("c");
      if (params.get("make") === "1" || params.has("make")) openCreator = true;
    } catch (e) {}

    if (hash) {
      var cleanHash = hash.replace(/^#/, "");
      var m = cleanHash.match(/(?:^|&)c=([^&]+)/);
      if (!rawCode && m && m[1]) {
        rawCode = decodeURIComponent(m[1]);
      }
      if (/(?:^|&)make(?:=1)?(?:&|$)/.test(cleanHash)) {
        openCreator = true;
      }
    }

    return {
      card: rawCode ? decodeCardPayload(rawCode) : null,
      openCreator: openCreator
    };
  }

  function buildShareUrl(baseUrl, cardObj) {
    var encoded = encodeCardPayload(cardObj);
    var cleanBase = String(baseUrl || "").trim();
    if (!cleanBase) {
      cleanBase = window.location.href.split("#")[0].split("?")[0];
    } else {
      cleanBase = cleanBase.split("#")[0].split("?")[0];
    }
    var isFile = /^file:/i.test(cleanBase);
    return isFile ? cleanBase + "#c=" + encoded : cleanBase + "?c=" + encoded;
  }

  // 暴露编解码工具以便单测与调试
  global.AuroraCardCodec = {
    encodeCardPayload: encodeCardPayload,
    decodeCardPayload: decodeCardPayload,
    parseCardFromLocation: parseCardFromLocation,
    buildShareUrl: buildShareUrl
  };

  // 非浏览器环境（如 Node 单元测试导入）直接结束
  if (typeof document === "undefined") return;

  // ===================== 页面主控初始化 =====================
  document.addEventListener("DOMContentLoaded", function () {
    var cfg = global.AURORA_CONFIG || {};
    var defCard = cfg.defaultCard || {
      to: "致 亲爱的你：",
      message: "愿这棵极光圣诞树点亮你的冬夜，圣诞快乐！",
      from: "祝你圣诞快乐的朋友 · 2026.12"
    };

    // 解析 URL 定制参数
    var locState = parseCardFromLocation(window.location.search, window.location.hash);
    var activeCard = {
      to: (locState.card && locState.card.to) || defCard.to,
      message: (locState.card && locState.card.message) || defCard.message,
      from: (locState.card && locState.card.from) || defCard.from,
      isCustom: !!locState.card
    };

    // DOM 引用
    var canvas = document.getElementById("aurora-canvas");
    var introOverlay = document.getElementById("intro-overlay");
    var introTeaser = document.getElementById("intro-teaser");
    var igniteBtn = document.getElementById("ignite-btn");
    var musicBtn = document.getElementById("music-btn");
    var bottomHud = document.getElementById("bottom-hud");
    var sceneHint = document.getElementById("scene-hint");
    var openCardBtn = document.getElementById("open-card-btn");
    var openWishBtn = document.getElementById("open-wish-btn");
    var wishCountBadge = document.getElementById("wish-count-badge");
    var toastEl = document.getElementById("toast");
    var wishTooltip = document.getElementById("wish-tooltip");
    var wishTooltipText = document.getElementById("wish-tooltip-text");

    // 贺卡弹窗元素
    var cardModal = document.getElementById("card-modal");
    var cardToEl = document.getElementById("card-to");
    var cardBodyEl = document.getElementById("card-body");
    var cardFromWrap = document.getElementById("card-from-wrap");
    var cardFromEl = document.getElementById("card-from");
    var holdProgressBar = document.getElementById("hold-progress-bar");
    var closeCardBtn = document.getElementById("close-card-btn");
    var collapseCardBtn = document.getElementById("collapse-card-btn");

    // 许愿弹窗元素
    var wishModal = document.getElementById("wish-modal");
    var wishInput = document.getElementById("wish-input");
    var wishCharCount = document.getElementById("wish-char-count");
    var wishPresetsBox = document.getElementById("wish-presets");
    var launchWishBtn = document.getElementById("launch-wish-btn");
    var closeWishBtn = document.getElementById("close-wish-btn");

    // 隐藏生成器弹窗元素
    var creatorModal = document.getElementById("creator-modal");
    var creatorTemplatesBox = document.getElementById("creator-templates");
    var makeToInput = document.getElementById("make-to");
    var makeMsgInput = document.getElementById("make-msg");
    var makeFromInput = document.getElementById("make-from");
    var makeBaseUrlInput = document.getElementById("make-base-url");
    var fileUrlTip = document.getElementById("file-url-tip");
    var generatedUrlWrap = document.getElementById("generated-url-wrap");
    var generatedUrlOutput = document.getElementById("generated-url-output");
    var copyLinkBtn = document.getElementById("copy-link-btn");
    var previewCardBtn = document.getElementById("preview-card-btn");
    var closeCreatorBtn = document.getElementById("close-creator-btn");
    var webglFallback = document.getElementById("webgl-fallback");

    // 应用状态
    var appState = "INTRO"; // INTRO | CONVERGING | ACTIVE
    var toastTimer = null;
    var hintFadeTimer = null;
    var wishTooltipTimer = null;
    var activeWishStarForTooltip = null;
    var typewriterTimer = null;
    var isTypingCard = false;

    // 1. 初始化 WebGL 引擎
    var engine = new global.AuroraEngine(canvas);
    if (!engine.isSupported) {
      webglFallback.hidden = false;
    } else {
      engine.start();
    }

    window.addEventListener("resize", function () {
      engine.resize();
    });

    // 更新开场预告称呼（若是朋友收到的定制专属链接，温柔点题）
    function refreshIntroTeaser() {
      if (activeCard.isCustom && activeCard.to) {
        var cleanTo = activeCard.to.replace(/^致\s*/i, "").replace(/[：:]\s*$/, "").trim();
        introTeaser.textContent = cleanTo ? "一份致「" + cleanTo + "」的圣诞极光" : "2026 · MERRY CHRISTMAS";
      } else {
        introTeaser.textContent = "2026 · MERRY CHRISTMAS";
      }
    }
    refreshIntroTeaser();

    // ===================== Toast 与心愿气泡 =====================
    function showToast(text, durationMs) {
      toastEl.textContent = text;
      toastEl.classList.add("is-visible");
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () {
        toastEl.classList.remove("is-visible");
      }, durationMs || 2600);
    }

    function showWishTooltip(wishStar, durationMs) {
      if (!wishStar) return;
      activeWishStarForTooltip = wishStar;
      wishTooltipText.textContent = "「" + wishStar.text + "」";
      updateWishTooltipPosition();
      wishTooltip.classList.add("is-visible");
      if (wishTooltipTimer) clearTimeout(wishTooltipTimer);
      wishTooltipTimer = setTimeout(function () {
        wishTooltip.classList.remove("is-visible");
        activeWishStarForTooltip = null;
      }, durationMs || 4200);
    }

    function updateWishTooltipPosition() {
      if (!activeWishStarForTooltip) return;
      var sc = engine.getWishStarScreenPos(activeWishStarForTooltip);
      if (!sc.visible) return;
      var safeX = Math.max(135, Math.min(window.innerWidth - 135, sc.x));
      var safeY = Math.max(96, Math.min(window.innerHeight - 130, sc.y));
      wishTooltip.style.left = safeX + "px";
      wishTooltip.style.top = safeY + "px";
    }

    // 随心愿星环绕平滑跟随气泡位置
    setInterval(function () {
      if (activeWishStarForTooltip && wishTooltip.classList.contains("is-visible")) {
        updateWishTooltipPosition();
      }
    }, 50);

    // ===================== 模态窗管理 =====================
    function hasOpenModal() {
      return !cardModal.hidden || !wishModal.hidden || !creatorModal.hidden;
    }

    function openModalEl(modalEl) {
      modalEl.hidden = false;
      // 强制一次重排以触发过渡动画
      void modalEl.offsetWidth;
      modalEl.classList.add("is-open");
    }

    function closeModalEl(modalEl) {
      modalEl.classList.remove("is-open");
      setTimeout(function () {
        if (!modalEl.classList.contains("is-open")) {
          modalEl.hidden = true;
        }
      }, 340);
    }

    // ===================== 贺卡打字机渲染（100% XSS 安全 textContent） =====================
    function stopTypewriter() {
      if (typewriterTimer) {
        clearTimeout(typewriterTimer);
        typewriterTimer = null;
      }
      isTypingCard = false;
    }

    function renderCardTextInstant() {
      stopTypewriter();
      cardBodyEl.textContent = activeCard.message;
    }

    function startCardTypewriter() {
      stopTypewriter();
      cardToEl.textContent = activeCard.to;
      cardFromEl.textContent = activeCard.from;
      cardBodyEl.textContent = "";

      var fullText = activeCard.message || "";
      var chars = Array.from(fullText);
      var idx = 0;
      isTypingCard = true;

      var textNode = document.createTextNode("");
      var cursorEl = document.createElement("span");
      cursorEl.className = "typewriter-cursor";
      cursorEl.textContent = "✦";
      cardBodyEl.appendChild(textNode);
      cardBodyEl.appendChild(cursorEl);

      function step() {
        if (!isTypingCard) return;
        if (idx >= chars.length) {
          isTypingCard = false;
          if (cursorEl.parentNode) cursorEl.parentNode.removeChild(cursorEl);
          return;
        }
        var ch = chars[idx++];
        textNode.nodeValue += ch;
        // 自动平滑滚到最底方便阅读
        cardBodyEl.scrollTop = cardBodyEl.scrollHeight;

        var delay = 38;
        if (ch === "\n") delay = 170;
        else if ("，。！？、,.!?".indexOf(ch) !== -1) delay = 135;

        typewriterTimer = setTimeout(step, delay);
      }

      typewriterTimer = setTimeout(step, 220);
    }

    function openGreetingCard() {
      openCardBtn.classList.remove("has-unread");
      global.AuroraAudio.playCardOpen();
      openModalEl(cardModal);
      startCardTypewriter();
    }

    function closeGreetingCard() {
      stopTypewriter();
      closeModalEl(cardModal);
    }

    cardBodyEl.addEventListener("click", function () {
      if (isTypingCard) {
        renderCardTextInstant();
      }
    });

    openCardBtn.addEventListener("click", openGreetingCard);
    closeCardBtn.addEventListener("click", closeGreetingCard);
    collapseCardBtn.addEventListener("click", closeGreetingCard);
    cardModal.addEventListener("click", function (e) {
      if (e.target === cardModal) closeGreetingCard();
    });

    // ===================== 阶段一 -> 阶段二 -> 阶段三 =====================
    function enterActiveStage() {
      appState = "ACTIVE";
      bottomHud.classList.add("is-visible");
      if (hintFadeTimer) clearTimeout(hintFadeTimer);
      hintFadeTimer = setTimeout(function () {
        sceneHint.classList.add("is-faded");
      }, 7500);
    }

    function enableGyroParallaxIfSupported() {
      var bindOrientation = function () {
        window.addEventListener("deviceorientation", function (ev) {
          if (ev.gamma === null || ev.beta === null) return;
          var nx = Math.max(-1, Math.min(1, ev.gamma / 32));
          var ny = Math.max(-1, Math.min(1, (ev.beta - 52) / 30));
          engine.setParallaxTarget(nx, ny);
        });
      };

      if (typeof DeviceOrientationEvent !== "undefined") {
        if (typeof DeviceOrientationEvent.requestPermission === "function") {
          try {
            DeviceOrientationEvent.requestPermission()
              .then(function (state) {
                if (state === "granted") bindOrientation();
              })
              .catch(function () {});
          } catch (e) {}
        } else {
          bindOrientation();
        }
      }
    }

    igniteBtn.addEventListener("click", function () {
      if (appState !== "INTRO") return;
      appState = "CONVERGING";

      // 1. 同步在点击手势内解锁音频、播放汇聚风铃与水晶八音盒圣诞曲
      global.AuroraAudio.unlockAndStartBgm();
      global.AuroraAudio.playConvergeSwirl();
      musicBtn.classList.add("is-playing");

      // 2. 在点击手势内优雅尝试开启手机陀螺仪微视差
      enableGyroParallaxIfSupported();

      // 3. 退场开场蒙层并启动 3.5 秒粒子龙卷螺旋汇聚动画
      introOverlay.classList.add("is-hidden");
      setTimeout(function () {
        introOverlay.style.display = "none";
      }, 950);

      engine.startConvergence(function () {
        enterActiveStage();
        showToast("✨ 极光圣诞树已点亮，轻触下方信封查收祝福", 3200);
      });
    });

    // 音乐静音开关
    musicBtn.addEventListener("click", function () {
      if (!global.AuroraAudio.isPlaying && appState !== "INTRO") {
        global.AuroraAudio.unlockAndStartBgm();
        musicBtn.classList.add("is-playing");
        musicBtn.classList.remove("is-muted");
        showToast("🎵 已开启水晶八音盒");
        return;
      }
      var muted = global.AuroraAudio.toggleMute();
      musicBtn.classList.toggle("is-muted", muted);
      showToast(muted ? "🔇 已静音" : "🎵 音乐已恢复", 1600);
    });

    // ===================== 心愿星互动与本地持久化 =====================
    var savedWishes = [];

    function loadSavedWishes() {
      try {
        var raw = localStorage.getItem(WISH_STORAGE_KEY);
        if (!raw) return;
        var arr = JSON.parse(raw);
        if (!Array.isArray(arr)) return;
        savedWishes = arr.filter(function (w) {
          return w && typeof w.text === "string" && w.text.trim();
        }).slice(-20);
        for (var i = 0; i < savedWishes.length; i++) {
          engine.addWishStar(savedWishes[i], false);
        }
        updateWishBadge();
      } catch (e) {}
    }

    function persistWishes() {
      try {
        localStorage.setItem(WISH_STORAGE_KEY, JSON.stringify(savedWishes.slice(-20)));
      } catch (e) {}
    }

    function updateWishBadge() {
      if (savedWishes.length > 0) {
        wishCountBadge.textContent = String(savedWishes.length);
        wishCountBadge.hidden = false;
      } else {
        wishCountBadge.hidden = true;
      }
    }

    loadSavedWishes();

    // 渲染快捷心愿灵感签
    var wishPresets = cfg.wishPresets || [];
    for (var wp = 0; wp < wishPresets.length; wp++) {
      (function (presetText) {
        var chip = document.createElement("button");
        chip.type = "button";
        chip.className = "preset-chip";
        chip.textContent = presetText;
        chip.addEventListener("click", function () {
          wishInput.value = presetText;
          wishCharCount.textContent = String(presetText.length);
          wishInput.focus();
        });
        wishPresetsBox.appendChild(chip);
      })(wishPresets[wp]);
    }

    wishInput.addEventListener("input", function () {
      wishCharCount.textContent = String(wishInput.value.length);
    });

    openWishBtn.addEventListener("click", function () {
      openModalEl(wishModal);
      setTimeout(function () {
        wishInput.focus();
      }, 120);
    });

    closeWishBtn.addEventListener("click", function () {
      closeModalEl(wishModal);
    });

    wishModal.addEventListener("click", function (e) {
      if (e.target === wishModal) closeModalEl(wishModal);
    });

    launchWishBtn.addEventListener("click", function () {
      var text = wishInput.value.trim();
      if (!text) {
        showToast("先写下一句属于你的圣诞心愿吧 ✨", 2000);
        wishInput.focus();
        return;
      }
      var wishObj = {
        id: "w_" + Date.now(),
        text: text.slice(0, 40),
        ts: Date.now()
      };
      savedWishes.push(wishObj);
      persistWishes();
      updateWishBadge();

      wishInput.value = "";
      wishCharCount.textContent = "0";
      closeModalEl(wishModal);

      var star = engine.addWishStar(wishObj, true);
      global.AuroraAudio.playWishLaunch();
      showToast("🌟 心愿已化作星辰飞入圣诞树环绕守护", 3000);

      setTimeout(function () {
        showWishTooltip(star, 4000);
      }, 2150);
    });

    // ===================== 隐藏专属贺卡链接生成器（长按落款 2 秒或 #make） =====================
    var holdRafId = null;
    var holdStartTs = 0;
    var holdTriggered = false;

    function cancelSignatureHold() {
      if (holdRafId) {
        cancelAnimationFrame(holdRafId);
        holdRafId = null;
      }
      holdStartTs = 0;
      holdProgressBar.classList.remove("is-charging");
      holdProgressBar.style.transform = "scaleX(0)";
    }

    function openCreatorModal() {
      makeToInput.value = activeCard.to;
      makeMsgInput.value = activeCard.message;
      makeFromInput.value = activeCard.from;

      var baseClean = window.location.href.split("#")[0].split("?")[0];
      makeBaseUrlInput.value = baseClean;
      fileUrlTip.hidden = !/^file:/i.test(baseClean);
      generatedUrlWrap.hidden = true;

      if (!cardModal.hidden) closeGreetingCard();
      openModalEl(creatorModal);
    }

    cardFromWrap.addEventListener("pointerdown", function (e) {
      if (e.button && e.button !== 0) return;
      cancelSignatureHold();
      holdStartTs = performance.now();
      holdTriggered = false;

      function tickHold(now) {
        var elapsed = now - holdStartTs;
        if (elapsed > 450) {
          var ratio = Math.min(1, (elapsed - 450) / 1550);
          holdProgressBar.classList.add("is-charging");
          holdProgressBar.style.transform = "scaleX(" + ratio.toFixed(3) + ")";
        }
        if (elapsed >= 2000 && !holdTriggered) {
          holdTriggered = true;
          cancelSignatureHold();
          if (navigator.vibrate) {
            try { navigator.vibrate(25); } catch (err) {}
          }
          global.AuroraAudio.playCardOpen();
          openCreatorModal();
          return;
        }
        holdRafId = requestAnimationFrame(tickHold);
      }
      holdRafId = requestAnimationFrame(tickHold);
    });

    cardFromWrap.addEventListener("pointerup", cancelSignatureHold);
    cardFromWrap.addEventListener("pointerleave", cancelSignatureHold);
    cardFromWrap.addEventListener("pointercancel", cancelSignatureHold);

    // 渲染生成器一键祝福模板按钮
    var templates = cfg.cardTemplates || [];
    for (var ti = 0; ti < templates.length; ti++) {
      (function (tpl) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "preset-chip";
        btn.textContent = tpl.label;
        btn.addEventListener("click", function () {
          makeToInput.value = tpl.to;
          makeMsgInput.value = tpl.message;
          showToast("已填入「" + tpl.label + "」模板", 1600);
        });
        creatorTemplatesBox.appendChild(btn);
      })(templates[ti]);
    }

    function copyTextSafely(text) {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function" && window.isSecureContext) {
        return navigator.clipboard.writeText(text).then(function () {
          return true;
        }).catch(function () {
          return fallbackCopy(text);
        });
      }
      return Promise.resolve(fallbackCopy(text));
    }

    function fallbackCopy(text) {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, text.length);
        var ok = document.execCommand("copy");
        document.body.removeChild(ta);
        return ok;
      } catch (e) {
        return false;
      }
    }

    copyLinkBtn.addEventListener("click", function () {
      var draft = {
        to: makeToInput.value.trim() || defCard.to,
        msg: makeMsgInput.value.trim() || defCard.message,
        from: makeFromInput.value.trim() || defCard.from
      };
      var shareUrl = buildShareUrl(makeBaseUrlInput.value, draft);
      generatedUrlOutput.value = shareUrl;
      generatedUrlWrap.hidden = false;

      copyTextSafely(shareUrl).then(function (ok) {
        if (ok) {
          showToast("✅ 专属分享链接已复制，快去微信发给朋友吧！", 3200);
        } else {
          generatedUrlOutput.focus();
          generatedUrlOutput.select();
          showToast("链接已生成，请长按输入框复制发送给朋友", 3200);
        }
      });
    });

    previewCardBtn.addEventListener("click", function () {
      activeCard = {
        to: makeToInput.value.trim() || defCard.to,
        message: makeMsgInput.value.trim() || defCard.message,
        from: makeFromInput.value.trim() || defCard.from,
        isCustom: true
      };
      refreshIntroTeaser();
      closeModalEl(creatorModal);
      if (appState !== "ACTIVE") {
        introOverlay.style.display = "none";
        engine.skipToActive();
        enterActiveStage();
      }
      setTimeout(openGreetingCard, 200);
    });

    closeCreatorBtn.addEventListener("click", function () {
      closeModalEl(creatorModal);
    });

    creatorModal.addEventListener("click", function (e) {
      if (e.target === creatorModal) closeModalEl(creatorModal);
    });

    // 若网址带 #make 或 ?make=1，直接呈现极光树背景并弹出专属定制生成器
    if (locState.openCreator) {
      introOverlay.style.display = "none";
      engine.skipToActive();
      enterActiveStage();
      setTimeout(openCreatorModal, 180);
    }

    // 监听同标签页内手动在地址栏追加 #make 或切换 #c=... 参数
    window.addEventListener("hashchange", function () {
      var updated = parseCardFromLocation(window.location.search, window.location.hash);
      if (updated.card) {
        activeCard = {
          to: updated.card.to || defCard.to,
          message: updated.card.message || defCard.message,
          from: updated.card.from || defCard.from,
          isCustom: true
        };
        refreshIntroTeaser();
      }
      if (updated.openCreator) {
        if (appState !== "ACTIVE") {
          introOverlay.style.display = "none";
          engine.skipToActive();
          enterActiveStage();
        }
        openCreatorModal();
      }
    });

    // ===================== 画布多指触控、鼠标拖拽、缩放与精准点击消歧 =====================
    var activePointers = new Map();
    var primaryDownX = 0;
    var primaryDownY = 0;
    var primaryDownTime = 0;
    var primaryMovedDist = 0;
    var hadMultiTouch = false;
    var prevPinchDist = 0;
    var lastTrailTs = 0;

    function getTwoPointerDist() {
      var vals = Array.from(activePointers.values());
      if (vals.length < 2) return 0;
      return Math.hypot(vals[0].x - vals[1].x, vals[0].y - vals[1].y);
    }

    canvas.addEventListener("pointerdown", function (e) {
      if (hasOpenModal()) return;
      canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 1) {
        primaryDownX = e.clientX;
        primaryDownY = e.clientY;
        primaryDownTime = performance.now();
        primaryMovedDist = 0;
        hadMultiTouch = false;
        engine.setDragging(true);
      } else if (activePointers.size === 2) {
        hadMultiTouch = true;
        prevPinchDist = getTwoPointerDist();
      }
    });

    canvas.addEventListener("pointermove", function (e) {
      // 桌面端悬停也提供平滑 3D 景深微视差
      if (e.pointerType === "mouse" && !hasOpenModal()) {
        var nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
        var ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
        engine.setParallaxTarget(nx, ny);
      }

      if (!activePointers.has(e.pointerId)) return;
      var prev = activePointers.get(e.pointerId);
      var dx = e.clientX - prev.x;
      var dy = e.clientY - prev.y;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 1) {
        primaryMovedDist += Math.hypot(dx, dy);
        engine.rotateBy(dx, dy);

        // 活跃态拖动时在指尖洒落轻盈极光星尘轨迹
        var now = performance.now();
        if (appState === "ACTIVE" && now - lastTrailTs > 28) {
          lastTrailTs = now;
          engine.spawnPointerTrail(e.clientX, e.clientY);
          sceneHint.classList.add("is-faded");
        }
      } else if (activePointers.size === 2) {
        var currDist = getTwoPointerDist();
        if (prevPinchDist > 0) {
          engine.zoomBy((prevPinchDist - currDist) * 0.024);
        }
        prevPinchDist = currDist;
      }
    });

    function handlePointerRelease(e, isCancel) {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.delete(e.pointerId);

      if (activePointers.size < 2) {
        prevPinchDist = 0;
      }
      if (activePointers.size === 0) {
        engine.setDragging(false);

        // 点击消歧：未多指缩放、移动 < 10px、时长 < 400ms 视为「轻点（Tap）」
        var elapsed = performance.now() - primaryDownTime;
        if (!isCancel && !hadMultiTouch && primaryMovedDist < 10 && elapsed < 400 && appState === "ACTIVE" && !hasOpenModal()) {
          sceneHint.classList.add("is-faded");
          handleSceneTap(e.clientX, e.clientY);
        }
      }
    }

    canvas.addEventListener("pointerup", function (e) {
      handlePointerRelease(e, false);
    });
    canvas.addEventListener("pointercancel", function (e) {
      handlePointerRelease(e, true);
    });

    // 桌面鼠标滚轮缩放
    canvas.addEventListener("wheel", function (e) {
      if (hasOpenModal()) return;
      e.preventDefault();
      engine.zoomBy(e.deltaY * 0.0045);
    }, { passive: false });

    function handleSceneTap(clientX, clientY) {
      // 1. 优先检测是否命中树顶立体八角星（彩蛋：极光流星雨 + 脉冲波）
      var starSc = engine.getTopStarScreenPos();
      if (starSc.visible && Math.hypot(starSc.x - clientX, starSc.y - clientY) < 52) {
        engine.triggerStarEasterEgg();
        global.AuroraAudio.playMeteorShower();
        showToast("🌠 极光流星雨已降临，愿星河回应你的期许", 3000);
        return;
      }

      // 2. 其次检测是否命中环绕心愿星
      var wishHit = engine.hitTestWishStar(clientX, clientY);
      if (wishHit) {
        engine.spawnTapFirework(wishHit.screen.x, wishHit.screen.y);
        global.AuroraAudio.playTapSparkle(clientX / Math.max(1, window.innerWidth));
        showWishTooltip(wishHit.star, 4500);
        return;
      }

      // 3. 点击其他星域：绽放指尖极光粒子烟花与星尘涟漪
      engine.spawnTapFirework(clientX, clientY);
      global.AuroraAudio.playTapSparkle(clientX / Math.max(1, window.innerWidth));
    }
  });
})(window);
