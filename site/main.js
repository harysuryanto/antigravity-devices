/* Devices for Antigravity — landing page behaviour
   No dependencies. Everything degrades to a readable page without JS. */

(function () {
  "use strict";

  var root = document.documentElement;
  var mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  var mqMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var toast = document.querySelector("[data-toast]");
  var toastTimer = null;

  /* ---------- Appearance ---------- */
  function readSaved() {
    try {
      var v = localStorage.getItem("devices-theme");
      return v === "light" || v === "dark" ? v : null;
    } catch (e) { return null; }
  }

  function applyTheme(theme, persist) {
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    if (persist) {
      try { localStorage.setItem("devices-theme", theme); } catch (e) {}
    }
    var toggle = document.getElementById("theme-toggle");
    if (toggle) {
      var next = theme === "dark" ? "light" : "dark";
      toggle.setAttribute("aria-label", "Switch to " + next + " appearance");
      var text = toggle.querySelector("[data-theme-label]");
      if (text) text.textContent = theme === "dark" ? "Light" : "Dark";
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#0e0f11" : "#e8e3d9");
  }

  applyTheme(readSaved() || (mqDark.matches ? "dark" : "light"), false);

  var themeToggle = document.getElementById("theme-toggle");
  if (themeToggle) {
    themeToggle.addEventListener("click", function () {
      applyTheme(root.dataset.theme === "dark" ? "light" : "dark", true);
    });
  }

  mqDark.addEventListener("change", function (event) {
    if (!readSaved()) applyTheme(event.matches ? "dark" : "light", false);
  });

  /* Warm the appearance-swapped captures after load so a theme change never
     shows an empty frame. The hidden variants stay out of the first viewport. */
  function warmAlternates() {
    document.querySelectorAll(".capture-frame .shot-light, .capture-frame .shot-dark").forEach(function (img) {
      var src = img.getAttribute("src");
      if (!src) return;
      var pre = new Image();
      pre.src = src;
    });
  }
  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(warmAlternates, { timeout: 2500 });
  } else {
    window.addEventListener("load", warmAlternates);
  }

  /* ---------- Live lamps ---------- */
  document.querySelectorAll(".led--live").forEach(function (led) {
    led.classList.add("is-pulsing");
  });

  /* ---------- Monitor feed patching ---------- */
  var monitor = document.querySelector("[data-monitor]");
  if (monitor) {
    var jacks = Array.prototype.slice.call(monitor.querySelectorAll("[data-feed]"));
    var feeds = Array.prototype.slice.call(monitor.querySelectorAll("[data-feed-el]"));
    var sourceLabel = monitor.querySelector("[data-feed-source]");
    var fpsLabel = monitor.querySelector("[data-feed-fps]");
    var toggle = monitor.querySelector("[data-feed-toggle]");
    var video = monitor.querySelector("#feed-a");
    var labels = {
      a: "FEED A · iPhone 17 Pro · iOS 26.2",
      b: "FEED B · Pixel 6 · Android 16"
    };
    var userPaused = mqMotion.matches;
    var heroVisible = true;

    function syncVideo() {
      if (!video) return;
      var activeFeed = monitor.querySelector('[data-feed][aria-pressed="true"]');
      var active = activeFeed ? activeFeed.getAttribute("data-feed") : "a";
      var shouldPlay = active === "a" && heroVisible && !userPaused && !mqMotion.matches;
      if (shouldPlay) {
        var p = video.play();
        if (p && typeof p.catch === "function") p.catch(function () { setPaused(true); });
      } else {
        video.pause();
      }
      if (toggle) {
        toggle.hidden = active !== "a";
        toggle.setAttribute("data-paused", userPaused || video.paused ? "true" : "false");
        toggle.setAttribute("aria-label", userPaused || video.paused ? "Play the demo recording" : "Pause the demo recording");
      }
    }

    function setPaused(paused) {
      userPaused = paused;
      syncVideo();
    }

    function patch(feed) {
      jacks.forEach(function (jack) {
        jack.setAttribute("aria-pressed", jack.getAttribute("data-feed") === feed ? "true" : "false");
      });
      feeds.forEach(function (el) {
        var isActive = el.getAttribute("data-feed-el") === feed;
        el.hidden = !isActive;
      });
      if (sourceLabel) sourceLabel.textContent = labels[feed] || labels.a;
      if (fpsLabel) fpsLabel.textContent = "60";
      syncVideo();
    }

    jacks.forEach(function (jack) {
      jack.addEventListener("click", function () {
        patch(jack.getAttribute("data-feed"));
      });
    });

    if (toggle) {
      toggle.hidden = false;
      toggle.addEventListener("click", function () {
        setPaused(!userPaused);
      });
    }

    if (video) {
      video.addEventListener("play", function () {
        if (toggle) { toggle.setAttribute("data-paused", "false"); toggle.setAttribute("aria-label", "Pause the demo recording"); }
      });
      video.addEventListener("pause", function () {
        if (toggle) { toggle.setAttribute("data-paused", "true"); toggle.setAttribute("aria-label", "Play the demo recording"); }
      });
    }

    mqMotion.addEventListener("change", function (event) {
      if (event.matches) { userPaused = true; }
      syncVideo();
    });

    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        heroVisible = entries[0].isIntersecting;
        syncVideo();
      }, { threshold: 0.05 }).observe(monitor);
    }

    syncVideo();
  }

  /* ---------- Copy install command ---------- */
  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.classList.remove("is-visible");
    }, 2600);
  }

  function fallbackCopy(text) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(area);
    return ok;
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () {
        return fallbackCopy(text);
      });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  document.querySelectorAll("[data-copy]").forEach(function (button) {
    button.addEventListener("click", function () {
      var target = document.getElementById(button.getAttribute("data-copy"));
      if (!target) return;
      var text = target.innerText.replace(/\s+$/, "");
      copyText(text).then(function (ok) {
        if (!ok) {
          showToast("Copy failed — select the command instead");
          return;
        }
        showToast("Install command copied");
        var label = button.querySelector("[data-copy-label]");
        var icon = button.querySelector("use");
        if (label) {
          var original = label.textContent;
          label.textContent = "Copied";
          if (icon) icon.setAttribute("href", "#i-check");
          window.setTimeout(function () {
            label.textContent = original;
            if (icon) icon.setAttribute("href", "#i-copy");
          }, 2400);
        }
      });
    });
  });
})();
