(() => {
  const themeParam = new URLSearchParams(window.location.search).get('theme');
  if (themeParam === 'dark' || themeParam === 'light') {
    document.documentElement.setAttribute('data-theme', themeParam);
    const demoFrame = document.getElementById('demo-pane-frame');
    if (demoFrame) demoFrame.src = `demo-pane.html?theme=${themeParam}`;
  }

  const toastEl = document.getElementById('toast');
  let toastTimer = null;

  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 2200);
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }

  // Copy buttons for install commands
  document.querySelectorAll('[data-copy-target]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetId = btn.getAttribute('data-copy-target');
      const target = targetId ? document.getElementById(targetId) : null;
      if (!target) return;
      const text = target.textContent.trim();
      try {
        await copyText(text);
        const label = btn.querySelector('.copy-label');
        const original = label ? label.textContent : 'Copy';
        if (label) label.textContent = 'Copied';
        showToast('Install command copied');
        setTimeout(() => {
          if (label) label.textContent = original;
        }, 1800);
      } catch {
        showToast('Press Cmd+C to copy');
      }
    });
  });

  // Copyable prompt chips
  document.querySelectorAll('[data-copy-text]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const text = btn.getAttribute('data-copy-text');
      if (!text) return;
      try {
        await copyText(text);
        showToast('Prompt copied to clipboard');
      } catch {
        showToast('Could not copy prompt');
      }
    });
  });

  // Hero stage tab switcher
  const stageTabs = document.querySelectorAll('[data-stage-tab]');
  const stagePanels = document.querySelectorAll('[data-stage-panel]');
  const heroVideo = document.getElementById('hero-video');
  const videoToggle = document.getElementById('hero-video-toggle');
  const stageReadout = document.getElementById('stage-readout');

  const readouts = {
    video: '60 fps · 127.0.0.1 loopback',
    interactive: 'Interactive demo · Click Open or Start',
    ios: 'Light Appearance · iOS Simulator',
    android: 'Dark Appearance · Pixel 6 Emulator',
  };

  function updatePlayButton() {
    if (!heroVideo || !videoToggle) return;
    const use = videoToggle.querySelector('use');
    if (heroVideo.paused) {
      videoToggle.setAttribute('aria-label', 'Play demo video');
      if (use) use.setAttribute('href', '#i-play');
    } else {
      videoToggle.setAttribute('aria-label', 'Pause demo video');
      if (use) use.setAttribute('href', '#i-pause');
    }
  }

  stageTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const key = tab.getAttribute('data-stage-tab');
      stageTabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', String(active));
      });
      stagePanels.forEach((panel) => {
        const match = panel.getAttribute('data-stage-panel') === key;
        panel.hidden = !match;
        panel.classList.toggle('is-active', match);
      });
      if (stageReadout && key && readouts[key]) {
        stageReadout.textContent = readouts[key];
      }
      if (heroVideo && videoToggle) {
        if (key === 'video') {
          videoToggle.hidden = false;
          if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            heroVideo.play().catch(() => {});
          }
        } else {
          videoToggle.hidden = true;
          heroVideo.pause();
        }
        updatePlayButton();
      }
    });
  });

  if (heroVideo && videoToggle) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      heroVideo.pause();
      updatePlayButton();
    }

    videoToggle.addEventListener('click', () => {
      if (heroVideo.paused) {
        heroVideo.play().catch(() => {});
      } else {
        heroVideo.pause();
      }
      updatePlayButton();
    });

    heroVideo.addEventListener('play', updatePlayButton);
    heroVideo.addEventListener('pause', updatePlayButton);

    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting && !heroVideo.paused) {
              heroVideo.pause();
            }
          });
        },
        { threshold: 0.15 }
      );
      observer.observe(heroVideo);
    }
  }
})();
