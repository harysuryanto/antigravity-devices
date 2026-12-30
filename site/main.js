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
      if (heroVideo) {
        if (key === 'video') {
          heroVideo.play().catch(() => {});
        } else {
          heroVideo.pause();
        }
      }
    });
  });

  // Fullscreen Screenshot & Video Lightbox
  const lightbox = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxVideo = document.getElementById('lightbox-video');
  const lightboxCaption = document.getElementById('lightbox-caption');
  const lightboxClose = document.getElementById('lightbox-close');

  if (lightbox && lightboxImg && lightboxCaption && lightboxClose) {
    let closeTimer = null;

    function openLightbox(img) {
      clearTimeout(closeTimer);
      if (lightboxVideo) {
        lightboxVideo.pause();
        lightboxVideo.hidden = true;
        lightboxVideo.removeAttribute('src');
      }
      lightboxImg.hidden = false;
      lightboxImg.src = img.currentSrc || img.src;
      lightboxImg.alt = img.alt || '';
      const fig = img.closest('figure');
      const cap = fig ? fig.querySelector('figcaption') : null;
      lightboxCaption.textContent = cap ? cap.textContent.trim() : (img.alt || '');
      lightbox.hidden = false;
      document.body.style.overflow = 'hidden';
      requestAnimationFrame(() => {
        lightbox.classList.add('is-open');
      });
      lightboxClose.focus();
    }

    function openLightboxVideo(video) {
      if (!lightboxVideo) return;
      clearTimeout(closeTimer);
      lightboxImg.hidden = true;
      lightboxImg.src = '';
      lightboxVideo.hidden = false;
      lightboxVideo.src = video.currentSrc || video.querySelector('source')?.src || '';
      lightboxVideo.poster = video.poster || '';
      lightboxVideo.currentTime = video.currentTime || 0;
      lightboxVideo.play().catch(() => {});
      const fig = video.closest('figure');
      const cap = fig ? fig.querySelector('figcaption') : null;
      lightboxCaption.textContent = cap ? cap.textContent.trim() : (video.getAttribute('aria-label') || '');
      lightbox.hidden = false;
      document.body.style.overflow = 'hidden';
      requestAnimationFrame(() => {
        lightbox.classList.add('is-open');
      });
      lightboxClose.focus();
    }

    function closeLightbox() {
      if (lightbox.hidden) return;
      lightbox.classList.remove('is-open');
      document.body.style.overflow = '';
      closeTimer = setTimeout(() => {
        lightbox.hidden = true;
        lightboxImg.src = '';
        if (lightboxVideo) {
          lightboxVideo.pause();
          lightboxVideo.hidden = true;
          lightboxVideo.removeAttribute('src');
          lightboxVideo.load();
        }
      }, 220);
    }

    document.querySelectorAll('.feature-media img, .device-shot img').forEach((img) => {
      img.addEventListener('click', () => openLightbox(img));
    });

    document.querySelectorAll('.feature-media video').forEach((video) => {
      video.addEventListener('click', () => openLightboxVideo(video));
    });

    lightboxClose.addEventListener('click', (e) => {
      e.stopPropagation();
      closeLightbox();
    });

    lightbox.addEventListener('click', () => closeLightbox());

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !lightbox.hidden) {
        closeLightbox();
      }
    });
  }
})();
