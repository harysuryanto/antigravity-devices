(() => {
  const themeParam = new URLSearchParams(window.location.search).get('theme');
  if (themeParam === 'dark' || themeParam === 'light') {
    document.documentElement.setAttribute('data-theme', themeParam);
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

  // Interactive Devices Pane Demo
  const simGroupsEl = document.getElementById('sim-groups');
  const simTabsEl = document.getElementById('sim-tabs');
  const simAllBtn = document.getElementById('sim-all-btn');
  const simOpenCountEl = document.getElementById('sim-open-count');
  const simPickerEl = document.getElementById('sim-picker');
  const simViewerEl = document.getElementById('sim-viewer');
  const simSearchEl = document.getElementById('sim-search');
  const simAgentEl = document.getElementById('sim-agent-control');
  const simTelemetryEl = document.getElementById('sim-telemetry-info');
  const simFrameEl = document.getElementById('sim-device-frame');
  const simImgEl = document.getElementById('sim-device-img');
  const simFlashEl = document.getElementById('sim-flash');

  if (simGroupsEl && simTabsEl && simAllBtn && simPickerEl && simViewerEl) {
    const devices = [
      { id: 'iphone-17-pro', name: 'iPhone 17 Pro', platform: 'ios', runtime: 'iOS 26.0', status: 'running', res: '1206×2622 · serve-sim', img: 'assets/img/iphone-preview.webp' },
      { id: 'iphone-16', name: 'iPhone 16', platform: 'ios', runtime: 'iOS 26.0', status: 'stopped', res: '1179×2556 · serve-sim', img: 'assets/img/iphone-preview.webp' },
      { id: 'pixel-6', name: 'Pixel 6', platform: 'android', runtime: 'API 35 · Metal', status: 'running', res: '1080×2400 · mmap + libx264', img: 'assets/img/pixel-preview.webp' },
      { id: 'pixel-9-pro', name: 'Pixel 9 Pro', platform: 'android', runtime: 'API 35 · Metal', status: 'stopped', res: '1280×2856 · mmap + libx264', img: 'assets/img/pixel-preview.webp' },
    ];

    let openTabs = ['iphone-17-pro'];
    let activeView = 'picker'; // 'picker' or device id
    let searchQuery = '';
    let isRotated = false;
    let showBezel = true;

    function getDevice(id) {
      return devices.find((d) => d.id === id);
    }

    function openDevice(id) {
      const dev = getDevice(id);
      if (!dev) return;
      if (!openTabs.includes(id)) {
        openTabs.push(id);
      }
      activeView = id;
      renderSim();
    }

    function closeTab(id) {
      const dev = getDevice(id);
      openTabs = openTabs.filter((t) => t !== id);
      if (activeView === id) {
        activeView = openTabs.length ? openTabs[openTabs.length - 1] : 'picker';
      }
      if (dev && dev.status === 'running') {
        showToast(`Tab closed · ${dev.name} is still running`);
      }
      renderSim();
    }

    function startDevice(id) {
      const dev = getDevice(id);
      if (!dev || dev.status !== 'stopped') return;
      dev.status = 'booting';
      renderSim();
      setTimeout(() => {
        dev.status = 'running';
        openDevice(id);
        showToast(`${dev.name} booted`);
      }, 600);
    }

    function stopDevice(id) {
      const dev = getDevice(id);
      if (!dev) return;
      dev.status = 'stopped';
      openTabs = openTabs.filter((t) => t !== id);
      if (activeView === id) {
        activeView = 'picker';
      }
      showToast(`${dev.name} stopped`);
      renderSim();
    }

    function renderSim() {
      if (simOpenCountEl) simOpenCountEl.textContent = String(openTabs.length);
      simAllBtn.classList.toggle('is-active', activeView === 'picker');

      // Render tabs
      simTabsEl.innerHTML = '';
      openTabs.forEach((id) => {
        const dev = getDevice(id);
        if (!dev) return;
        const tab = document.createElement('div');
        tab.className = 'sim-tab' + (activeView === id ? ' is-active' : '');
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-selected', String(activeView === id));
        tab.innerHTML = `<span class="sim-tab-dot" aria-hidden="true"></span><span>${dev.name}</span><button type="button" class="sim-tab-close" aria-label="Close ${dev.name} tab">×</button>`;
        tab.addEventListener('click', (e) => {
          if (e.target.closest('.sim-tab-close')) {
            e.stopPropagation();
            closeTab(id);
            return;
          }
          activeView = id;
          renderSim();
        });
        tab.addEventListener('auxclick', (e) => {
          if (e.button === 1) {
            e.preventDefault();
            closeTab(id);
          }
        });
        simTabsEl.appendChild(tab);
      });

      // Toggle picker vs viewer
      const onPicker = activeView === 'picker';
      simPickerEl.hidden = !onPicker;
      simViewerEl.hidden = onPicker;

      if (onPicker) {
        const q = searchQuery.trim().toLowerCase();
        const groups = [
          { key: 'ios', title: 'iOS Simulators' },
          { key: 'android', title: 'Android Emulators' },
        ];
        simGroupsEl.innerHTML = '';
        groups.forEach((g) => {
          const items = devices.filter(
            (d) => d.platform === g.key && (!q || d.name.toLowerCase().includes(q) || d.runtime.toLowerCase().includes(q))
          );
          const section = document.createElement('div');
          section.innerHTML = `<h4 class="sim-group-title">${g.title}</h4>`;
          const list = document.createElement('ul');
          list.className = 'sim-list';
          items.forEach((d) => {
            const li = document.createElement('li');
            li.className = 'sim-row';
            const statusText = d.status === 'running' ? 'Running' : d.status === 'booting' ? 'Starting…' : 'Stopped';
            li.innerHTML = `
              <div class="sim-row-info">
                <div class="sim-row-name">
                  <span class="sim-status-dot ${d.status === 'running' ? 'is-running' : ''}" aria-hidden="true"></span>
                  <span>${d.name}</span>
                </div>
                <div class="sim-row-meta">${d.runtime} · ${statusText}</div>
              </div>
              <div class="sim-row-actions"></div>
            `;
            const actions = li.querySelector('.sim-row-actions');
            if (d.status === 'running') {
              const openBtn = document.createElement('button');
              openBtn.type = 'button';
              openBtn.className = 'sim-btn sim-btn--primary';
              openBtn.textContent = 'Open';
              openBtn.addEventListener('click', () => openDevice(d.id));
              const stopBtn = document.createElement('button');
              stopBtn.type = 'button';
              stopBtn.className = 'sim-btn';
              stopBtn.textContent = 'Stop';
              stopBtn.addEventListener('click', () => stopDevice(d.id));
              actions.append(openBtn, stopBtn);
            } else {
              const startBtn = document.createElement('button');
              startBtn.type = 'button';
              startBtn.className = 'sim-btn';
              startBtn.textContent = d.status === 'booting' ? 'Starting…' : 'Start';
              startBtn.disabled = d.status === 'booting';
              startBtn.addEventListener('click', () => startDevice(d.id));
              actions.append(startBtn);
            }
            list.appendChild(li);
          });
          section.appendChild(list);
          simGroupsEl.appendChild(section);
        });
      } else {
        const dev = getDevice(activeView);
        if (dev && simImgEl && simTelemetryEl && simFrameEl) {
          simImgEl.src = dev.img;
          simImgEl.alt = `${dev.name} interactive preview`;
          simTelemetryEl.textContent = `${dev.name} · ${dev.res}`;
          simFrameEl.classList.toggle('is-rotated', isRotated);
          simFrameEl.classList.toggle('no-bezel', !showBezel);
        }
      }
    }

    simAllBtn.addEventListener('click', () => {
      activeView = 'picker';
      renderSim();
    });

    if (simSearchEl) {
      simSearchEl.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        renderSim();
      });
    }

    if (simAgentEl) {
      simAgentEl.addEventListener('change', () => {
        showToast(simAgentEl.checked ? 'Agent control enabled' : 'Agent control paused (manual-only)');
      });
    }

    document.querySelectorAll('[data-sim-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-sim-action');
        const dev = getDevice(activeView);
        if (action === 'rotate') {
          isRotated = !isRotated;
          btn.classList.toggle('is-active', isRotated);
          renderSim();
        } else if (action === 'bezel') {
          showBezel = !showBezel;
          btn.classList.toggle('is-active', !showBezel);
          renderSim();
        } else if (action === 'screenshot') {
          if (simFlashEl) {
            simFlashEl.classList.add('is-flashing');
            setTimeout(() => simFlashEl.classList.remove('is-flashing'), 180);
          }
          showToast('Screenshot saved to Desktop');
        } else if (action === 'home' && dev) {
          showToast(`Home sent to ${dev.name}`);
        }
      });
    });

    renderSim();
  }
})();
