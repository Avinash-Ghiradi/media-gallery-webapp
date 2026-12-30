/* ==========================================================================
   LIVE CLASS PERIODS, TIMETABLE, BELL TIMINGS & ATTENDANCE
   ========================================================================== */

let lcData = null;
let lcCurrentIndex = 0;
let lcActiveView = 'live';
let lcClockTimer = null;
let lcAutoSlideTimer = null;
let lcAutoRefreshTimer = null;
let lcAutoFullscreenTimer = null;
let lcHoverPaused = false;
let lcRandomPhotos = [];
let lcReadyPhotos = [];
const lcBrokenPhotoUrls = new Set();

function escapeLcHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getTodayIstIso() {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  } catch (e) {
    return new Date().toISOString().slice(0, 10);
  }
}

function startLiveClassesClock() {
  if (lcClockTimer) clearInterval(lcClockTimer);
  const updateClock = () => {
    const el = document.getElementById('lcBannerDayTime');
    if (!el) return;
    const now = new Date();
    const dayStr = now.toLocaleDateString('en-US', { timeZone: 'Asia/Kolkata', weekday: 'long' }).toUpperCase();
    const timeStr = now.toLocaleTimeString('en-US', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    });
    const activeDay = lcData ? lcData.activeDay.toUpperCase() : dayStr;
    el.textContent = `${activeDay} • ${timeStr} IST`;
  };
  updateClock();
  lcClockTimer = setInterval(updateClock, 1000);
}

async function initializeLiveClassesTab() {
  startLiveClassesClock();
  const attDate = document.getElementById('lcAttDate');
  if (attDate && !attDate.value) attDate.value = getTodayIstIso();
  const card = document.getElementById('lcCarouselCard');
  if (card && !card.dataset.hoverBound) {
    card.dataset.hoverBound = '1';
    card.addEventListener('mouseenter', () => {
      if (!document.body.classList.contains('lc-fullscreen-mode')) {
        lcHoverPaused = true;
      }
    });
    card.addEventListener('mouseleave', () => { lcHoverPaused = false; });
  }
  await loadLiveClasses();
  startLiveClassesAutoSlide();
  if (lcAutoRefreshTimer) clearInterval(lcAutoRefreshTimer);
  lcAutoRefreshTimer = setInterval(() => {
    const tab = document.getElementById('liveClassesTab');
    if (tab && tab.classList.contains('active') && lcActiveView === 'live') {
      loadLiveClasses(true);
    }
  }, 60000);
  const lcTab = document.getElementById('liveClassesTab');
  if (lcTab && !lcTab.dataset.autoFsBound) {
    lcTab.dataset.autoFsBound = '1';
    ['mousemove', 'touchstart', 'click', 'keydown'].forEach(evt => {
      lcTab.addEventListener(evt, () => {
        if (!document.body.classList.contains('lc-fullscreen-mode') && lcActiveView === 'live') {
          scheduleLiveViewAutoFullscreen();
        }
      }, { passive: true });
    });
  }
  if (lcActiveView === 'live') {
    scheduleLiveViewAutoFullscreen();
  }
}

function startLiveClassesAutoSlide() {
  if (lcAutoSlideTimer) clearInterval(lcAutoSlideTimer);
  lcAutoSlideTimer = setInterval(() => {
    const tab = document.getElementById('liveClassesTab');
    if (!tab || !tab.classList.contains('active')) return;
    if (lcActiveView !== 'live' || lcHoverPaused) return;
    if (!lcData || !lcData.classesTimetable || lcData.classesTimetable.length <= 1) return;
    lcCurrentIndex = (lcCurrentIndex + 1) % lcData.classesTimetable.length;
    renderLiveClassesCarousel();
  }, 5000);
}

function switchLiveClassesView(view) {
  lcActiveView = view || 'live';
  const lcTab = document.getElementById('liveClassesTab');
  if (lcTab) lcTab.classList.toggle('lc-live-view-active', lcActiveView === 'live');
  if (lcActiveView !== 'live') {
    clearLiveViewAutoFullscreen();
    if (document.body.classList.contains('lc-fullscreen-mode')) {
      setLiveClassesFullscreen(false);
    }
  } else {
    scheduleLiveViewAutoFullscreen();
  }
  const fsBtn = document.getElementById('lcFullscreenBtn');
  if (fsBtn) fsBtn.style.display = lcActiveView === 'live' ? 'inline-flex' : 'none';

  const liveEl = document.getElementById('lcViewLive');
  const attEl = document.getElementById('lcViewAttendance');
  const myEl = document.getElementById('lcViewMyPeriods');
  const bellEl = document.getElementById('lcViewBell');
  const subEl = document.getElementById('lcViewSubstitution');
  const ageEl = document.getElementById('lcViewAgeCalculator');

  if (liveEl) liveEl.style.display = lcActiveView === 'live' ? 'block' : 'none';
  if (attEl) attEl.style.display = lcActiveView === 'attendance' ? 'block' : 'none';
  if (myEl) myEl.style.display = lcActiveView === 'myPeriods' ? 'block' : 'none';
  if (bellEl) bellEl.style.display = lcActiveView === 'bell' ? 'block' : 'none';
  if (subEl) subEl.style.display = lcActiveView === 'substitution' ? 'block' : 'none';
  if (ageEl) ageEl.style.display = lcActiveView === 'ageCalculator' ? 'block' : 'none';

  ['lcBtnLive', 'lcBtnAttendance', 'lcBtnMyPeriods', 'lcBtnBell', 'lcBtnSubstitution', 'lcBtnAgeCalc'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.classList.remove('active');
  });
  const activeMap = {
    live: 'lcBtnLive',
    attendance: 'lcBtnAttendance',
    myPeriods: 'lcBtnMyPeriods',
    bell: 'lcBtnBell',
    substitution: 'lcBtnSubstitution',
    ageCalculator: 'lcBtnAgeCalc'
  };
  const activeBtn = document.getElementById(activeMap[lcActiveView]);
  if (activeBtn) activeBtn.classList.add('active');

  if (lcActiveView === 'attendance') {
    loadAttendanceSummary();
  } else if (lcActiveView === 'substitution') {
    loadSubstitutionBoard();
  } else if (lcActiveView === 'ageCalculator') {
    initAgeCalculatorView();
  }
}

function clearLiveViewAutoFullscreen() {
  if (lcAutoFullscreenTimer) {
    clearTimeout(lcAutoFullscreenTimer);
    lcAutoFullscreenTimer = null;
  }
}

function scheduleLiveViewAutoFullscreen() {
  clearLiveViewAutoFullscreen();
  const lcTab = document.getElementById('liveClassesTab');
  if (!lcTab || !lcTab.classList.contains('active')) return;
  if (lcActiveView !== 'live' || window._isAttendanceOnly) return;
  if (document.body.classList.contains('lc-fullscreen-mode')) return;
  lcAutoFullscreenTimer = setTimeout(() => {
    const tab = document.getElementById('liveClassesTab');
    if (tab && tab.classList.contains('active') && lcActiveView === 'live' && !window._isAttendanceOnly && !document.body.classList.contains('lc-fullscreen-mode')) {
      setLiveClassesFullscreen(true);
    }
  }, 10000);
}

function setLiveClassesFullscreen(enable) {
  const isFull = !!enable;
  if (!isFull) {
    window._lcAutoIdleOpened = false;
  }
  if (!isFull && window._isPublicLiveView && typeof exitPublicLiveViewToLogin === 'function') {
    exitPublicLiveViewToLogin();
    return;
  }
  if (isFull) {
    clearLiveViewAutoFullscreen();
    lcHoverPaused = false;
  }
  document.body.classList.toggle('lc-fullscreen-mode', isFull);
  if (isFull) {
    startLiveClassesAutoSlide();
  }
  const btn = document.getElementById('lcFullscreenBtn');
  if (btn) {
    btn.classList.toggle('active', isFull);
    btn.innerHTML = isFull
      ? '<i class="fas fa-compress"></i> <span>Exit Full Screen</span>'
      : '<i class="fas fa-expand"></i> <span>Full Screen</span>';
  }
  try {
    if (isFull && !document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else if (!isFull && document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  } catch (e) {}
  if (!isFull && lcActiveView === 'live') {
    scheduleLiveViewAutoFullscreen();
  }
}

function toggleLiveClassesFullscreen() {
  const currentlyFull = document.body.classList.contains('lc-fullscreen-mode');
  if (!currentlyFull && lcActiveView !== 'live') {
    switchLiveClassesView('live');
  }
  setLiveClassesFullscreen(!currentlyFull);
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.body.classList.contains('lc-fullscreen-mode')) {
    setLiveClassesFullscreen(false);
  }
});

// Global 30-second idle timer: open Live Class Periods Full Screen whenever system is unused for 30+ seconds
const GLOBAL_IDLE_LIVE_KIOSK_MS = 30 * 1000;
let globalIdleLiveKioskTimer = null;
window._lcAutoIdleOpened = false;
window._lcAutoIdleOpenedAt = 0;
window._lcLastCursorPos = null;
window._lcPrevAppSection = null;

try {
  const _kioskSp = new URLSearchParams(window.location.search);
  if (_kioskSp.get('kiosk') === '1' || _kioskSp.get('live') === '1') {
    window._lcAutoIdleOpened = true;
    window._lcAutoIdleOpenedAt = Date.now();
  }
} catch (e) {}

function getCurrentActiveAppSection() {
  if (document.getElementById('sectionBtnHomework')?.classList.contains('active')) return 'homework';
  if (document.getElementById('sectionBtnExamination')?.classList.contains('active')) return 'examination';
  if (document.getElementById('sectionBtnLiveClasses')?.classList.contains('active')) return 'liveClasses';
  return 'gallery';
}

function dismissAutoIdleLiveKiosk() {
  if (!window._lcAutoIdleOpened) return;
  window._lcAutoIdleOpened = false;
  window._lcLastCursorPos = null;
  const prevSection = window._lcPrevAppSection;
  window._lcPrevAppSection = null;

  let isKioskWindow = false;
  try {
    const sp = new URLSearchParams(window.location.search);
    isKioskWindow = sp.get('kiosk') === '1' || sp.get('live') === '1';
  } catch (e) {}

  setLiveClassesFullscreen(false);

  if (isKioskWindow) {
    try { window.close(); } catch (e) {}
    try { window.blur(); } catch (e) {}
  } else if (prevSection && prevSection !== 'liveClasses' && typeof switchAppSection === 'function') {
    switchAppSection(prevSection);
  }
  resetGlobalIdleLiveKioskTimer();
}

function triggerGlobalIdleLiveKiosk() {
  if (window._isAttendanceOnly) return;
  if (document.body.classList.contains('lc-fullscreen-mode')) return;
  window._lcPrevAppSection = getCurrentActiveAppSection();
  window._lcAutoIdleOpened = true;
  window._lcAutoIdleOpenedAt = Date.now();
  window._lcLastCursorPos = null;
  const loginOv = document.getElementById('loginOverlay');
  if (loginOv && window.getComputedStyle(loginOv).display !== 'none') {
    if (typeof openPublicLiveView === 'function') openPublicLiveView();
    return;
  }
  if (typeof switchAppSection === 'function') switchAppSection('liveClasses');
  if (typeof switchLiveClassesView === 'function') switchLiveClassesView('live');
  setLiveClassesFullscreen(true);
}

function resetGlobalIdleLiveKioskTimer(e) {
  if (window._lcAutoIdleOpened && document.body.classList.contains('lc-fullscreen-mode')) {
    if (Date.now() - (window._lcAutoIdleOpenedAt || 0) > 1200) {
      if (e && e.type === 'mousemove') {
        if (!window._lcLastCursorPos) {
          window._lcLastCursorPos = { x: e.clientX, y: e.clientY };
        } else {
          const dist = Math.hypot((e.clientX || 0) - window._lcLastCursorPos.x, (e.clientY || 0) - window._lcLastCursorPos.y);
          if (dist > 8) {
            dismissAutoIdleLiveKiosk();
            return;
          }
        }
      } else if (e && (e.type === 'mousedown' || e.type === 'keydown' || e.type === 'touchstart' || e.type === 'click')) {
        dismissAutoIdleLiveKiosk();
        return;
      }
    }
  }
  if (globalIdleLiveKioskTimer) clearTimeout(globalIdleLiveKioskTimer);
  globalIdleLiveKioskTimer = setTimeout(triggerGlobalIdleLiveKiosk, GLOBAL_IDLE_LIVE_KIOSK_MS);
}

let lcCurrentQuote = {
  quote: 'Education is the most powerful weapon which you can use to change the world.',
  author: 'Nelson Mandela'
};
let lcCurrentPanchang = null;
let lcChannelVideos = [];
let lcYtVideoIndex = 0;
let lcYtPlayer = null;
let lcYtLastStateLabel = 'After School';
let lcYtApiRequested = false;

function shuffleLcVideos(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function playNextLcChannelVideo() {
  if (!lcChannelVideos || lcChannelVideos.length === 0) return;
  lcYtVideoIndex = lcYtVideoIndex + 1;
  if (lcYtVideoIndex >= lcChannelVideos.length) {
    lcChannelVideos = shuffleLcVideos(lcChannelVideos);
    lcYtVideoIndex = 0;
  }
  const vid = lcChannelVideos[lcYtVideoIndex];
  const titleEl = document.getElementById('lcYtTitleText');
  const cntEl = document.getElementById('lcYtCounterText');
  if (titleEl) titleEl.innerHTML = `<i class="fab fa-youtube" style="color:#ef4444;"></i> ${escapeLcHtml(vid.title || 'Success School, Indi')}`;
  if (cntEl) cntEl.innerHTML = `${lcYtVideoIndex + 1} / ${lcChannelVideos.length}`;
  if (lcYtPlayer && typeof lcYtPlayer.loadVideoById === 'function') {
    lcYtPlayer.loadVideoById(vid.id);
  }
}

function createLcYtPlayerInstance() {
  const host = document.getElementById('lcYtPlayerHost');
  if (!host || !lcChannelVideos.length || typeof YT === 'undefined' || !YT.Player) return;
  const vid = lcChannelVideos[lcYtVideoIndex % lcChannelVideos.length];
  try {
    if (lcYtPlayer && typeof lcYtPlayer.destroy === 'function') lcYtPlayer.destroy();
  } catch (e) {}
  lcYtPlayer = new YT.Player('lcYtPlayerHost', {
    width: '100%',
    height: '100%',
    videoId: vid.id,
    playerVars: {
      autoplay: 1,
      mute: 1,
      rel: 0,
      modestbranding: 1,
      playsinline: 1,
      enablejsapi: 1
    },
    events: {
      onReady: (ev) => {
        try { ev.target.mute(); ev.target.playVideo(); } catch (e) {}
      },
      onStateChange: (ev) => {
        if (ev.data === 0) playNextLcChannelVideo(); // YT.PlayerState.ENDED
      },
      onError: () => {
        playNextLcChannelVideo();
      }
    }
  });
}

function initOrMountLcYouTubePlayer(state) {
  lcYtLastStateLabel = state === 'before' ? 'Before School' : 'After School';
  if (typeof YT !== 'undefined' && YT.Player) {
    createLcYtPlayerInstance();
    return;
  }
  const prevReady = window.onYouTubeIframeAPIReady;
  window.onYouTubeIframeAPIReady = () => {
    if (typeof prevReady === 'function') try { prevReady(); } catch (e) {}
    createLcYtPlayerInstance();
  };
  if (!lcYtApiRequested) {
    lcYtApiRequested = true;
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
  }
}

async function fetchChannelYouTubeVideos() {
  try {
    const resp = await fetch('/api/public/channel-videos?_t=' + Date.now());
    const data = await resp.json();
    if (data && data.status === 'success' && Array.isArray(data.videos) && data.videos.length > 0) {
      const wasEmpty = lcChannelVideos.length === 0;
      lcChannelVideos = shuffleLcVideos(data.videos);
      if (wasEmpty) {
        lcYtVideoIndex = 0;
        renderLiveClassesCarousel();
      }
    }
  } catch (e) {}
}

fetchChannelYouTubeVideos();
setInterval(fetchChannelYouTubeVideos, 3600000);

function formatPanchangHtml(p) {
  if (!p) return '';
  const items = [
    p.vaar,
    p.sakaDate ? `${p.sakaDate} (${p.vikramSamvat || ''})` : '',
    p.paksha && p.tithi ? `${p.paksha} ${p.tithi}` : '',
    p.nakshatra ? `${p.nakshatra} Nakshatra` : '',
    p.ritu
  ].filter(Boolean);
  if (items.length === 0) return '';
  return `<span class="lc-panchang-tag"><i class="fas fa-om"></i> Panchang</span>` +
    `<span class="lc-panchang-line">${items.map(it => escapeLcHtml(it)).join(' &bull; ')}</span>`;
}

async function fetchLiveQuoteFromInternet() {
  try {
    const resp = await fetch('/api/public/quote?_t=' + Date.now());
    const data = await resp.json();
    if (data && data.status === 'success') {
      if (data.panchang) {
        lcCurrentPanchang = data.panchang;
        const pEl = document.getElementById('lcSpotlightPanchang');
        if (pEl) pEl.innerHTML = formatPanchangHtml(lcCurrentPanchang);
      }
      if (data.quote) {
        lcCurrentQuote = {
          quote: data.quote,
          author: data.author || 'Unknown'
        };
        const qEl = document.getElementById('lcSpotlightQuoteText');
        const aEl = document.getElementById('lcSpotlightQuoteAuthor');
        if (qEl) qEl.textContent = lcCurrentQuote.quote;
        if (aEl) aEl.innerHTML = `&mdash; ${escapeLcHtml(lcCurrentQuote.author)}`;
      }
    }
  } catch (e) {}
}

fetchLiveQuoteFromInternet();
setInterval(fetchLiveQuoteFromInternet, 60000);

['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'wheel', 'click'].forEach(evtName => {
  window.addEventListener(evtName, resetGlobalIdleLiveKioskTimer, { passive: true });
});
resetGlobalIdleLiveKioskTimer();

document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && document.body.classList.contains('lc-fullscreen-mode')) {
    setLiveClassesFullscreen(false);
  }
});

function openMarkAttendanceForClass(className) {
  switchLiveClassesView('attendance');
  setTimeout(() => {
    openAttendanceEditor(className);
  }, 150);
}

async function loadLiveClasses(silent = false) {
  const day = (document.getElementById('lcDaySelect') || {}).value || '';
  const card = document.getElementById('lcCarouselCard');
  if (card && !silent) {
    card.innerHTML = '<div class="loading-recent"><div class="spinner"></div><p>Loading live timetable...</p></div>';
  }

  try {
    const baseUrl = window._isPublicLiveView ? '/api/public/live-classes' : '/api/live-classes';
    const url = `${baseUrl}${day ? `?day=${encodeURIComponent(day)}` : ''}`;
    const res = await apiCall(url);
    if (!res || res.status !== 'success') {
      if (card && !silent) {
        card.innerHTML = `<p style="color:#ef4444;margin-bottom:10px;">${escapeLcHtml((res && res.message) || 'Failed to load live timetable.')}</p><button type="button" class="btn-secondary" onclick="loadLiveClasses()"><i class="fas fa-sync-alt"></i> Retry</button>`;
      }
      return;
    }

    lcData = res;
    if (res.attendanceTotals) {
      applyLiveViewKpiTotals(res.attendanceTotals);
    }
    const subBtn = document.getElementById('lcBtnSubstitution');
    if (subBtn) {
      subBtn.style.display = res.isAdmin ? '' : 'none';
    }
    if (lcCurrentIndex >= (res.classesTimetable || []).length) {
      lcCurrentIndex = 0;
    }
    renderLiveClassesTicker();
    renderLiveClassesCarousel();
    renderLiveClassesMyPeriods();
    populateAttendanceControls();
    populateBellControls();
    updateLiveViewAttendanceKpis();
    loadLiveViewRandomPhotos();
  } catch (err) {
    console.error('loadLiveClasses error:', err);
    if (card) {
      card.innerHTML = `<p style="color:#ef4444;margin-bottom:10px;">Error loading live classes: ${escapeLcHtml(err.message || '')}</p><button type="button" class="btn-secondary" onclick="loadLiveClasses()"><i class="fas fa-sync-alt"></i> Retry</button>`;
    }
  }
}

function preloadLiveViewPhotos(photos) {
  const toPreload = (photos || []).slice(0, 24);
  toPreload.forEach(photo => {
    if (!photo || !photo.imageUrl || lcBrokenPhotoUrls.has(photo.imageUrl)) return;
    if (lcReadyPhotos.some(p => p.imageUrl === photo.imageUrl)) return;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (!lcReadyPhotos.some(p => p.imageUrl === photo.imageUrl)) {
        const hadNone = lcReadyPhotos.length < 2;
        lcReadyPhotos.push(photo);
        if (hadNone && lcReadyPhotos.length === 2 && lcData) {
          renderLiveClassesCarousel();
        }
      }
    };
    img.onerror = () => {
      lcBrokenPhotoUrls.add(photo.imageUrl);
      lcRandomPhotos = lcRandomPhotos.filter(p => p.imageUrl !== photo.imageUrl);
    };
    img.src = photo.imageUrl;
  });
}

async function loadLiveViewRandomPhotos() {
  if (lcReadyPhotos.length >= 4) return; // already warm in memory
  try {
    const url = window._isPublicLiveView ? '/api/public/photos/random' : '/api/photos/random';
    const res = await apiCall(url);
    if (res && res.status === 'success' && Array.isArray(res.data)) {
      lcRandomPhotos = res.data.filter(p => p && p.imageUrl && !lcBrokenPhotoUrls.has(p.imageUrl));
      preloadLiveViewPhotos(lcRandomPhotos);
      if (lcRandomPhotos.length > 0 && lcData) {
        renderLiveClassesCarousel();
      }
    }
  } catch (err) {
    console.warn('loadLiveViewRandomPhotos error:', err);
  }
}

function handleSidePhotoError(imgEl, side) {
  if (!imgEl) return;
  const badSrc = imgEl.getAttribute('data-photo-url') || imgEl.src;
  if (badSrc) {
    lcBrokenPhotoUrls.add(badSrc);
    lcRandomPhotos = lcRandomPhotos.filter(p => p.imageUrl !== badSrc);
  }
  const retries = parseInt(imgEl.dataset.retries || '0', 10);
  if (retries < 5 && lcRandomPhotos.length > 0) {
    imgEl.dataset.retries = String(retries + 1);
    const nextPhoto = lcRandomPhotos[Math.floor(Math.random() * lcRandomPhotos.length)];
    if (nextPhoto && nextPhoto.imageUrl) {
      imgEl.setAttribute('data-photo-url', nextPhoto.imageUrl);
      imgEl.src = nextPhoto.imageUrl;
      const capSpan = imgEl.closest('.lc-side-photo-card')?.querySelector('.lc-side-photo-caption span');
      if (capSpan) {
        capSpan.textContent = [nextPhoto.eventName, nextPhoto.className].filter(Boolean).join(' • ') || 'School Moment';
      }
      return;
    }
  }
  // Fallback: keep card visible with clean branded placeholder so layout stays symmetric
  const cardEl = imgEl.closest('.lc-side-photo-card');
  if (cardEl) {
    cardEl.innerHTML = `
      <div class="lc-side-photo-fallback">
        <i class="fas fa-images"></i>
        <span>Success School Indi</span>
      </div>
    `;
  }
}

function buildSidePhotoCardHtml(photo, side) {
  if (!photo || !photo.imageUrl) {
    return `
      <div class="lc-side-photo-card lc-side-photo-${side}">
        <div class="lc-side-photo-fallback">
          <i class="fas fa-images"></i>
          <span>Success School Indi</span>
        </div>
      </div>
    `;
  }
  const caption = [photo.eventName, photo.className].filter(Boolean).join(' • ') || 'School Moment';
  return `
    <div class="lc-side-photo-card lc-side-photo-${side}">
      <div class="lc-side-photo-img-wrap">
        <img src="${escapeLcHtml(photo.imageUrl)}" data-photo-url="${escapeLcHtml(photo.imageUrl)}" alt="${escapeLcHtml(caption)}" decoding="async" fetchpriority="high" onerror="handleSidePhotoError(this, '${side}')">
      </div>
      <div class="lc-side-photo-caption"><i class="fas fa-camera"></i> <span>${escapeLcHtml(caption)}</span></div>
    </div>
  `;
}

function pickTwoRandomPhotos() {
  const readyPool = (lcReadyPhotos || []).filter(p => p && p.imageUrl && !lcBrokenPhotoUrls.has(p.imageUrl));
  const pool = readyPool.length >= 2
    ? readyPool
    : (lcRandomPhotos || []).filter(p => p && p.imageUrl && !lcBrokenPhotoUrls.has(p.imageUrl));
  if (pool.length === 0) return [null, null];
  if (pool.length === 1) return [pool[0], pool[0]];
  const i1 = Math.floor(Math.random() * pool.length);
  let i2 = Math.floor(Math.random() * pool.length);
  if (i2 === i1) i2 = (i1 + 1) % pool.length;
  return [pool[i1], pool[i2]];
}

function applyLiveViewKpiTotals(t) {
  if (!t) return;
  const kTotal = document.getElementById('lcLiveKpiTotal');
  const kPres = document.getElementById('lcLiveKpiPresent');
  const kAbs = document.getElementById('lcLiveKpiAbsent');
  const kNot = document.getElementById('lcLiveKpiNotMarked');
  if (kTotal) kTotal.textContent = t.totalStudents || 0;
  if (kPres) kPres.textContent = t.present || 0;
  if (kAbs) kAbs.textContent = t.absent || 0;
  if (kNot) kNot.textContent = t.notMarked || 0;
}

async function updateLiveViewAttendanceKpis() {
  try {
    const baseUrl = window._isPublicLiveView ? '/api/public/live-classes/attendance' : '/api/live-classes/attendance';
    const res = await apiCall(`${baseUrl}?date=${encodeURIComponent(getTodayIstIso())}`);
    if (res && res.status === 'success' && res.totals) {
      applyLiveViewKpiTotals(res.totals);
    }
  } catch (err) {
    console.warn('updateLiveViewAttendanceKpis error:', err);
  }
}

function selectLiveClassIndex(idx) {
  lcCurrentIndex = idx;
  renderLiveClassesCarousel();
  startLiveClassesAutoSlide();
}

function prevLiveClassCard() {
  if (!lcData || !lcData.classesTimetable.length) return;
  lcCurrentIndex = (lcCurrentIndex - 1 + lcData.classesTimetable.length) % lcData.classesTimetable.length;
  renderLiveClassesCarousel();
  startLiveClassesAutoSlide();
}

function nextLiveClassCard() {
  if (!lcData || !lcData.classesTimetable.length) return;
  lcCurrentIndex = (lcCurrentIndex + 1) % lcData.classesTimetable.length;
  renderLiveClassesCarousel();
  startLiveClassesAutoSlide();
}

function renderLiveClassesTicker() {
  if (!lcData) return;
  const list = lcData.classesTimetable || [];
  const tickerEl = document.getElementById('lcBottomTicker');
  if (!tickerEl || list.length === 0) return;

  const itemsMarkup = list.map((c, idx) => {
    const attBadge = c.attendanceToday ? `${c.attendanceToday.present}/${c.attendanceToday.totalStudents}` : 'Not Marked';
    return `
      <div class="lc-ticker-item ${idx === lcCurrentIndex ? 'active' : ''}" data-lc-idx="${idx}" onclick="selectLiveClassIndex(${idx})">
        <strong>🏫 ${escapeLcHtml(c.className)}</strong> <span style="opacity:0.85;">${escapeLcHtml(attBadge)}</span>
      </div>
    `;
  }).join('');
  tickerEl.innerHTML = `<div class="lc-ticker-track">${itemsMarkup}${itemsMarkup}</div>`;
}

function parseIstTimeMinutes(hhmm) {
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

function getCurrentIstMinutes() {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(new Date());
    const h = parseInt((parts.find(p => p.type === 'hour') || {}).value || '0', 10);
    const min = parseInt((parts.find(p => p.type === 'minute') || {}).value || '0', 10);
    return h * 60 + min;
  } catch (e) {
    return 0;
  }
}

function evaluateClassScheduleLive(cls) {
  let state = cls.dayState || (lcData && lcData.dayState);
  let slot = cls.currentSlot || (lcData && lcData.currentSlot);
  let currentPeriod = cls.currentPeriod || null;
  let nextPeriod = cls.nextPeriod || null;

  const daySelect = (document.getElementById('lcDaySelect') || {}).value || '';
  const sched = cls.bellSchedule || [];
  const periods = cls.periods || [];
  if (!daySelect && state !== 'holiday' && sched.length > 0) {
    const nowMin = getCurrentIstMinutes();
    const firstStart = parseIstTimeMinutes(sched[0].start);
    const lastEnd = parseIstTimeMinutes(sched[sched.length - 1].end);
    if (firstStart !== null && nowMin < firstStart) {
      state = 'before';
      slot = null;
      currentPeriod = null;
      nextPeriod = periods[0] || null;
    } else if (lastEnd !== null && nowMin >= lastEnd) {
      state = 'ended';
      slot = null;
      currentPeriod = null;
      nextPeriod = null;
    } else {
      const liveSlot = sched.find(s => {
        const st = parseIstTimeMinutes(s.start);
        const en = parseIstTimeMinutes(s.end);
        return st !== null && en !== null && nowMin >= st && nowMin < en;
      }) || null;
      if (liveSlot) {
        slot = liveSlot;
        state = liveSlot.type === 'break' ? 'break' : 'live';
        if (state === 'live' && liveSlot.type === 'period') {
          currentPeriod = periods.find(p => Number(p.period) === Number(liveSlot.period)) || null;
          nextPeriod = periods.find(p => Number(p.period) === Number(liveSlot.period) + 1) || null;
        } else if (state === 'break') {
          currentPeriod = null;
          const slotEndMin = parseIstTimeMinutes(liveSlot.end);
          const nextBell = sched.find(s => s.type === 'period' && parseIstTimeMinutes(s.start) >= slotEndMin);
          nextPeriod = nextBell ? (periods.find(p => Number(p.period) === Number(nextBell.period)) || null) : null;
        }
      }
    }
  }
  return { state, slot, currentPeriod, nextPeriod };
}

function renderLiveClassesCarousel() {
  if (!lcData) return;
  const list = lcData.classesTimetable || [];
  const card = document.getElementById('lcCarouselCard');
  const dotsEl = document.getElementById('lcCarouselDots');
  if (!card || list.length === 0) return;

  const cls = list[lcCurrentIndex] || list[0];
  const liveEval = evaluateClassScheduleLive(cls);
  const state = liveEval.state;
  const slot = liveEval.slot;
  const liveCurrentPeriod = liveEval.currentPeriod;
  const liveNextPeriod = liveEval.nextPeriod;

  let badgeClass = 'lc-badge-neutral';
  let badgeIcon = 'fa-clock';
  let badgeText = 'No Period Scheduled';
  let timeRangeText = slot && slot.start && slot.end ? `${slot.start} – ${slot.end}` : '';

  if (state === 'holiday') {
    badgeClass = 'lc-badge-amber';
    badgeIcon = 'fa-umbrella-beach';
    badgeText = 'Holiday (Sunday)';
  } else if (state === 'ended') {
    badgeClass = 'lc-badge-green';
    badgeIcon = 'fa-check-circle';
    badgeText = 'School Day Ended';
  } else if (state === 'before') {
    badgeClass = 'lc-badge-indigo';
    badgeIcon = 'fa-sun';
    badgeText = 'School Starts Soon';
  } else if (state === 'break' && slot) {
    badgeClass = 'lc-badge-amber';
    badgeIcon = 'fa-coffee';
    badgeText = slot.label || 'Break Time';
  } else if (liveCurrentPeriod) {
    badgeClass = 'lc-badge-live';
    badgeIcon = 'fa-broadcast-tower';
    badgeText = (slot && slot.label) ? `${slot.label} • LIVE` : 'LIVE NOW';
  }

  // Live period progress bar
  let progressHtml = '';
  if (slot && slot.start && slot.end && (state === 'break' || liveCurrentPeriod)) {
    const startMin = parseIstTimeMinutes(slot.start);
    const endMin = parseIstTimeMinutes(slot.end);
    const nowMin = getCurrentIstMinutes();
    if (startMin !== null && endMin !== null && endMin > startMin && nowMin >= startMin && nowMin <= endMin) {
      const pct = Math.min(100, Math.max(0, Math.round(((nowMin - startMin) / (endMin - startMin)) * 100)));
      const rem = Math.max(0, endMin - nowMin);
      progressHtml = `
        <div class="lc-slot-progress-wrap">
          <div class="lc-slot-progress-head">
            <span>Period Progress</span>
            <span>${rem} min remaining (${pct}%)</span>
          </div>
          <div class="lc-slot-progress-bar">
            <div class="lc-slot-progress-fill" style="width:${pct}%;"></div>
          </div>
        </div>
      `;
    }
  }

  const showChannelVideo = (state === 'before' || state === 'ended') && lcChannelVideos.length > 0;
  let heroLeftHtml = '';
  if (liveCurrentPeriod) {
    heroLeftHtml = `
      <div class="lc-hero-panel lc-hero-current">
        <div class="lc-panel-kicker"><i class="fas fa-book-open"></i> Current Session</div>
        <div class="lc-hero-subject">${escapeLcHtml(liveCurrentPeriod.subject)}</div>
        ${liveCurrentPeriod.teacher ? `<div class="lc-hero-teacher"><span class="lc-teacher-chip"><i class="fas fa-chalkboard-teacher"></i> ${escapeLcHtml(liveCurrentPeriod.teacher)}</span></div>` : ''}
        ${progressHtml}
      </div>
    `;
  } else if (!showChannelVideo) {
    const emptyMsg = state === 'holiday'
      ? 'Enjoy your Sunday! Classes resume on Monday.'
      : (state === 'break'
        ? 'Students are on break. Next period will begin shortly.'
        : (state === 'ended'
          ? 'All scheduled periods for today have completed.'
          : (state === 'before'
            ? 'Morning assembly & first period starting soon.'
            : 'No active class period at this moment.')));
    heroLeftHtml = `
      <div class="lc-hero-panel lc-hero-idle">
        <div class="lc-panel-kicker"><i class="fas ${badgeIcon}"></i> Session Status</div>
        <div class="lc-hero-subject" style="font-size:1.35rem;">${escapeLcHtml(badgeText)}</div>
        <div class="lc-hero-subcopy">${escapeLcHtml(emptyMsg)}</div>
        ${progressHtml}
      </div>
    `;
  }

  const firstVid = lcChannelVideos.length > 0
    ? (lcChannelVideos[lcYtVideoIndex % lcChannelVideos.length] || lcChannelVideos[0])
    : null;
  const ytPanelHtml = firstVid ? `
    <div class="lc-hero-panel lc-hero-video" id="lcYtVideoPanel">
      <div class="lc-yt-header">
        <span id="lcYtTitleText" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:78%;"><i class="fab fa-youtube" style="color:#ef4444;"></i> ${escapeLcHtml(firstVid.title || 'Success School, Indi')}</span>
        <span class="lc-yt-sub" id="lcYtCounterText">${(lcYtVideoIndex % lcChannelVideos.length) + 1} / ${lcChannelVideos.length}</span>
      </div>
      <div class="lc-yt-frame-wrap">
        <div id="lcYtPlayerHost"></div>
      </div>
    </div>
  ` : '';

  const nextHtml = liveNextPeriod
    ? `<div class="lc-side-card lc-side-next">
         <div class="lc-panel-kicker"><i class="fas fa-forward"></i> Up Next</div>
         <div class="lc-side-title">${escapeLcHtml(liveNextPeriod.subject)}</div>
         ${liveNextPeriod.teacher ? `<div class="lc-side-sub"><i class="fas fa-user-tie"></i> ${escapeLcHtml(liveNextPeriod.teacher)}</div>` : ''}
       </div>`
    : `<div class="lc-side-card lc-side-next lc-side-muted">
         <div class="lc-panel-kicker"><i class="fas fa-flag-checkered"></i> Up Next</div>
         <div class="lc-side-sub">No upcoming period</div>
       </div>`;

  const att = cls.attendanceToday;
  let attHtml = '';
  if (att) {
    const pct = att.totalStudents > 0 ? Math.round((att.present / att.totalStudents) * 100) : 0;
    attHtml = `
      <div class="lc-side-card lc-side-att-done">
        <div class="lc-panel-kicker"><i class="fas fa-user-check"></i> Today's Attendance</div>
        <div class="lc-att-score-row">
          <span class="lc-att-big">${att.present}<span class="lc-att-slash">/${att.totalStudents}</span></span>
          <span class="lc-att-pct">${pct}% Present</span>
        </div>
        <div class="lc-att-bar"><div class="lc-att-bar-fill" style="width:${pct}%;"></div></div>
        <div class="lc-side-sub" style="margin-top:6px;">${att.absent} Absent</div>
      </div>
    `;
  } else {
    const markBtn = window._isPublicLiveView
      ? ''
      : `<button type="button" class="lc-mark-att-cta" onclick="openMarkAttendanceForClass('${escapeLcHtml(cls.className)}')">
           <i class="fas fa-pen"></i> Mark Attendance
         </button>`;
    attHtml = `
      <div class="lc-side-card lc-side-att-pending">
        <div class="lc-panel-kicker"><i class="fas fa-hourglass-half"></i> Today's Attendance</div>
        <div class="lc-att-pending-pill">Not Marked Yet</div>
        ${markBtn}
      </div>
    `;
  }

  const [leftPhoto, rightPhoto] = pickTwoRandomPhotos();
  const hasPhotos = !!(leftPhoto || rightPhoto);

  // Keep spotlight shell & YouTube iframe mounted continuously so rotating across classes never restarts playback
  let spotlightEl = card.querySelector('.lc-spotlight-inner');
  if (!spotlightEl) {
    card.innerHTML = `
      <div class="lc-stage-shell ${hasPhotos ? 'has-photos' : ''}">
        ${hasPhotos ? buildSidePhotoCardHtml(leftPhoto, 'left') : ''}
        <div class="lc-carousel-card-inner lc-spotlight-inner">
          <div class="lc-spotlight-bg-img"></div>
          <div class="lc-spotlight-top">
            <div class="lc-spotlight-class">
              <span class="lc-class-emblem"><i class="fas fa-school"></i></span>
              <div>
                <div class="lc-class-name">${escapeLcHtml(cls.className)}</div>
              </div>
            </div>
            <div class="lc-spotlight-status"></div>
          </div>

          <div class="lc-spotlight-quote" id="lcSpotlightQuoteBox" style="${showChannelVideo ? 'display:none;' : ''}">
            <i class="fas fa-quote-left lc-quote-icon"></i>
            <div class="lc-quote-body">
              <div class="lc-panchang-strip" id="lcSpotlightPanchang">${formatPanchangHtml(lcCurrentPanchang)}</div>
              <div class="lc-quote-text" id="lcSpotlightQuoteText">${escapeLcHtml(lcCurrentQuote.quote)}</div>
              <div class="lc-quote-author" id="lcSpotlightQuoteAuthor">&mdash; ${escapeLcHtml(lcCurrentQuote.author)}</div>
            </div>
          </div>

          <div class="lc-spotlight-grid${showChannelVideo ? ' has-video' : ''}">
            <div class="lc-normal-hero-wrap" style="${showChannelVideo ? 'display:none;' : 'display:contents;'}">${heroLeftHtml}</div>
            <div class="lc-spotlight-side" style="${showChannelVideo ? 'display:none;' : ''}">${nextHtml}${attHtml}</div>
            ${showChannelVideo ? ytPanelHtml : ''}
          </div>
        </div>
        ${hasPhotos ? buildSidePhotoCardHtml(rightPhoto, 'right') : ''}
      </div>
    `;
    spotlightEl = card.querySelector('.lc-spotlight-inner');
    if (showChannelVideo && ytPanelHtml) {
      initOrMountLcYouTubePlayer(state);
    }
  } else {
    const clsNameEl = spotlightEl.querySelector('.lc-class-name');
    if (clsNameEl) clsNameEl.textContent = cls.className || '';

    const shellEl = card.querySelector('.lc-stage-shell');
    if (shellEl) shellEl.classList.toggle('has-photos', hasPhotos);

    const leftPhotoEl = card.querySelector('.lc-side-photo-left');
    if (leftPhoto) {
      const htmlL = buildSidePhotoCardHtml(leftPhoto, 'left');
      if (leftPhotoEl) leftPhotoEl.outerHTML = htmlL;
      else spotlightEl.insertAdjacentHTML('beforebegin', htmlL);
    } else if (leftPhotoEl) {
      leftPhotoEl.remove();
    }

    const rightPhotoEl = card.querySelector('.lc-side-photo-right');
    if (rightPhoto) {
      const htmlR = buildSidePhotoCardHtml(rightPhoto, 'right');
      if (rightPhotoEl) rightPhotoEl.outerHTML = htmlR;
      else spotlightEl.insertAdjacentHTML('afterend', htmlR);
    } else if (rightPhotoEl) {
      rightPhotoEl.remove();
    }
  }

  const statusEl = spotlightEl.querySelector('.lc-spotlight-status');
  if (statusEl) {
    statusEl.innerHTML = `
      <span class="lc-status-pill ${badgeClass}">
        ${badgeClass === 'lc-badge-live' ? '<span class="lc-live-pulse"></span>' : `<i class="fas ${badgeIcon}"></i>`}
        ${escapeLcHtml(badgeText)}
      </span>
      ${timeRangeText ? `<span class="lc-time-chip"><i class="far fa-clock"></i> ${escapeLcHtml(timeRangeText)}</span>` : ''}
    `;
  }

  const quoteBox = spotlightEl.querySelector('#lcSpotlightQuoteBox');
  if (quoteBox) {
    quoteBox.style.display = showChannelVideo ? 'none' : '';
    if (!showChannelVideo) {
      const pEl = quoteBox.querySelector('#lcSpotlightPanchang');
      const qEl = quoteBox.querySelector('#lcSpotlightQuoteText');
      const aEl = quoteBox.querySelector('#lcSpotlightQuoteAuthor');
      if (pEl) pEl.innerHTML = formatPanchangHtml(lcCurrentPanchang);
      if (qEl) qEl.textContent = lcCurrentQuote.quote;
      if (aEl) aEl.innerHTML = `&mdash; ${escapeLcHtml(lcCurrentQuote.author)}`;
    }
  }

  const gridEl = spotlightEl.querySelector('.lc-spotlight-grid');
  if (gridEl) {
    gridEl.classList.toggle('has-video', showChannelVideo);
    const normalHeroWrap = gridEl.querySelector('.lc-normal-hero-wrap');
    const sideEl = gridEl.querySelector('.lc-spotlight-side');
    let existingYtWrap = gridEl.querySelector('#lcYtVideoPanel');

    if (showChannelVideo) {
      if (normalHeroWrap) normalHeroWrap.style.display = 'none';
      if (sideEl) sideEl.style.display = 'none';
      if (existingYtWrap) {
        existingYtWrap.classList.remove('lc-yt-hidden');
        if (lcYtPlayer && typeof lcYtPlayer.playVideo === 'function') {
          try { lcYtPlayer.playVideo(); } catch (e) {}
        }
      } else if (ytPanelHtml) {
        gridEl.insertAdjacentHTML('beforeend', ytPanelHtml);
        initOrMountLcYouTubePlayer(state);
      }
    } else {
      if (existingYtWrap) existingYtWrap.classList.add('lc-yt-hidden');
      if (normalHeroWrap) {
        normalHeroWrap.innerHTML = heroLeftHtml;
        normalHeroWrap.style.display = 'contents';
      }
      if (sideEl) {
        sideEl.innerHTML = `${nextHtml}${attHtml}`;
        sideEl.style.display = '';
      }
    }
  }

  if (dotsEl) {
    dotsEl.innerHTML = list.map((_, idx) =>
      `<span class="lc-dot ${idx === lcCurrentIndex ? 'active' : ''}" onclick="selectLiveClassIndex(${idx})"></span>`
    ).join('');
  }

  document.querySelectorAll('#lcBottomTicker .lc-ticker-item').forEach(el => {
    const idx = parseInt(el.getAttribute('data-lc-idx'), 10);
    el.classList.toggle('active', idx === lcCurrentIndex);
  });
}

function renderLiveClassesMyPeriods() {
  if (!lcData) return;
  const labelEl = document.getElementById('lcMyPeriodsDayLabel');
  const listEl = document.getElementById('lcMyPeriodsList');
  if (labelEl) labelEl.textContent = lcData.activeDay;
  if (!listEl) return;

  const periods = lcData.myPeriods || [];
  const subs = lcData.mySubstitutions || [];

  let html = '';
  if (subs.length > 0) {
    html += `
      <div style="margin-bottom:14px;padding:12px;border:1px solid #f59e0b;background:#fffbeb;border-radius:10px;">
        <div style="font-weight:700;color:#92400e;margin-bottom:8px;">
          <i class="fas fa-exchange-alt"></i> Assigned Substitution Periods (${subs.length})
        </div>
        ${subs.map(s => `
          <div style="border:1px solid ${s.isLiveNow ? '#16a34a' : '#fcd34d'};background:${s.isLiveNow ? '#f0fdf4' : '#fff'};border-radius:8px;padding:9px 12px;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <span class="assigned-class-badge" style="background:#fef3c7;color:#92400e;">${s.isToday ? 'Today' : escapeLcHtml((s.dayName ? s.dayName.slice(0, 3) + ', ' : '') + (s.friendlyDate || s.date))} • Period ${s.period}</span>
              <strong style="margin-left:6px;color:#0f172a;">${escapeLcHtml(s.className)}</strong>
              <span style="margin-left:8px;color:#4338ca;font-weight:600;">${escapeLcHtml(s.subject)}</span>
              <span style="margin-left:8px;color:#64748b;font-size:0.82rem;">(In place of: ${escapeLcHtml(s.absentTeacher)})</span>
            </div>
            <div style="font-size:0.82rem;color:#475569;font-weight:600;">
              ${s.isLiveNow ? '<span style="color:#15803d;margin-right:8px;">● LIVE NOW</span>' : ''}
              <i class="fas fa-clock"></i> ${escapeLcHtml(s.time)}
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }

  if (periods.length === 0) {
    html += `<p style="color:#64748b;">No regular periods found for ${escapeLcHtml(lcData.teacherName)} on ${escapeLcHtml(lcData.activeDay)}.</p>`;
  } else {
    html += periods.map(p => `
      <div style="border:1px solid ${p.isLiveNow ? '#16a34a' : '#e2e8f0'};background:${p.isLiveNow ? '#f0fdf4' : '#fff'};border-radius:10px;padding:10px 12px;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <div>
          <span class="assigned-class-badge">Period ${p.period}</span>
          <strong style="margin-left:6px;color:#0f172a;">${escapeLcHtml(p.className)}</strong>
          <span style="margin-left:8px;color:#4338ca;font-weight:600;">${escapeLcHtml(p.subject)}</span>
        </div>
        <div style="font-size:0.82rem;color:#475569;font-weight:600;">
          ${p.isLiveNow ? '<span style="color:#15803d;margin-right:8px;">● LIVE NOW</span>' : ''}
          <i class="fas fa-clock"></i> ${escapeLcHtml(p.time)}
        </div>
      </div>
    `).join('');
  }

  listEl.innerHTML = html;
}

/* ==========================================================================
   ATTENDANCE SUMMARY & ONE-TIME CLASS STRENGTHS
   ========================================================================== */

let lcAttSummaryData = null;

function setAttendanceDateToday() {
  const el = document.getElementById('lcAttDate');
  if (el) el.value = getTodayIstIso();
  loadAttendanceSummary();
}

let lcStrengthsAuthCode = '';

function toggleClassStrengthsPanel() {
  const panel = document.getElementById('lcStrengthsPanel');
  if (!panel) return;
  if (panel.style.display === 'none') {
    const code = window.prompt('Type UPDATE to unlock Class Strengths:');
    if (code === null) return;
    const enteredCode = code.trim();
    if (enteredCode !== 'UPDATE' && enteredCode !== 'Principal@123') {
      showStatus('Invalid Principal code. Class Strengths remain locked.', 'error');
      return;
    }
    lcStrengthsAuthCode = enteredCode;
    panel.style.display = 'block';
  } else {
    panel.style.display = 'none';
  }
}

function populateAttendanceControls() {
  if (lcActiveView === 'attendance') {
    loadAttendanceSummary();
  }
}

async function loadAttendanceSummary() {
  const dateEl = document.getElementById('lcAttDate');
  const date = (dateEl && dateEl.value) ? dateEl.value : getTodayIstIso();
  if (dateEl && !dateEl.value) dateEl.value = date;

  const tableEl = document.getElementById('lcAttendanceSummaryTable');
  if (tableEl) {
    tableEl.innerHTML = '<div class="loading-recent"><div class="spinner"></div><p>Loading attendance summary...</p></div>';
  }

  try {
    const res = await apiCall(`/api/live-classes/attendance?date=${encodeURIComponent(date)}`);
    if (!res || res.status !== 'success') {
      if (tableEl) tableEl.innerHTML = '<p style="color:#ef4444;">Failed to load attendance summary.</p>';
      return;
    }

    lcAttSummaryData = res;
    const dateLabel = document.getElementById('lcAttSummaryDateLabel');
    if (dateLabel) dateLabel.textContent = res.friendlyDate || date;

    const t = res.totals || {};
    const kTotal = document.getElementById('lcKpiTotal');
    const kPres = document.getElementById('lcKpiPresent');
    const kAbs = document.getElementById('lcKpiAbsent');
    const kNot = document.getElementById('lcKpiNotMarked');
    if (kTotal) kTotal.textContent = t.totalStudents || 0;
    if (kPres) kPres.textContent = t.present || 0;
    if (kAbs) kAbs.textContent = t.absent || 0;
    if (kNot) kNot.textContent = t.notMarked || 0;
    if (date === getTodayIstIso()) {
      applyLiveViewKpiTotals(t);
    }

    // Populate one-time class strengths grid
    const stGrid = document.getElementById('lcStrengthsGrid');
    if (stGrid) {
      stGrid.innerHTML = (res.rows || []).map(r => `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:#fff;padding:8px 10px;border-radius:8px;border:1px solid #fde68a;">
          <span style="font-size:0.84rem;font-weight:600;color:#0f172a;">${escapeLcHtml(r.className)}</span>
          <input type="number" class="lc-strength-input" data-cls="${escapeLcHtml(r.className)}" value="${r.totalStrength || ''}" min="0" placeholder="0" style="width:72px;padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;">
        </div>
      `).join('');
    }

    if (tableEl) {
      const rowsHtml = (res.rows || []).map(r => `
        <tr style="border-bottom:1px solid #e2e8f0;background:#fff;">
          <td style="padding:12px 14px;font-weight:600;color:#0f172a;">🏫 ${escapeLcHtml(r.className)}</td>
          <td style="padding:12px 10px;text-align:center;font-weight:700;color:#0f172a;">${r.totalStrength || '&mdash;'}</td>
          <td style="padding:12px 10px;text-align:center;font-weight:700;color:#16a34a;">${r.marked ? r.present : '&mdash;'}</td>
          <td style="padding:12px 10px;text-align:center;font-weight:700;color:#dc2626;">${r.marked ? r.absent : '&mdash;'}</td>
          <td style="padding:12px 14px;text-align:right;">
            <button type="button" class="btn-secondary" style="padding:5px 14px;font-size:0.8rem;border-radius:999px;" onclick="openAttendanceEditor('${escapeLcHtml(r.className)}')">
              <i class="fas fa-pen"></i> ${r.marked ? 'Update' : 'Mark'}
            </button>
          </td>
        </tr>
      `).join('');

      tableEl.innerHTML = `
        <div style="overflow-x:auto;border:1px solid #e2e8f0;border-radius:12px;">
          <table style="width:100%;border-collapse:collapse;font-size:0.9rem;">
            <thead>
              <tr style="background:#0f172a;color:#fff;font-size:0.75rem;text-transform:uppercase;letter-spacing:0.06em;">
                <th style="padding:11px 14px;text-align:left;">Class</th>
                <th style="padding:11px 10px;text-align:center;">Total</th>
                <th style="padding:11px 10px;text-align:center;">Present</th>
                <th style="padding:11px 10px;text-align:center;">Absent</th>
                <th style="padding:11px 14px;text-align:right;"></th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      `;
    }
  } catch (err) {
    console.error('loadAttendanceSummary error:', err);
    if (tableEl) tableEl.innerHTML = '<p style="color:#ef4444;">Error loading attendance summary.</p>';
  }
}

function openAttendanceEditor(className) {
  const box = document.getElementById('lcAttEditorBox');
  const label = document.getElementById('lcAttEditorClassLabel');
  const clsInput = document.getElementById('lcAttClassSelect');
  const totalEl = document.getElementById('lcAttTotal');
  const presEl = document.getElementById('lcAttPresent');
  const notesEl = document.getElementById('lcAttNotes');

  if (!box || !clsInput) return;
  clsInput.value = className;
  if (label) label.textContent = className;

  const row = lcAttSummaryData && (lcAttSummaryData.rows || []).find(r => r.className === className);
  if (totalEl) totalEl.value = row && row.totalStrength ? row.totalStrength : '';
  if (presEl) presEl.value = row && row.marked ? row.present : '';
  if (notesEl) notesEl.value = row ? (row.notes || '') : '';

  box.style.display = 'block';
  updateAttendanceAbsentPreview();
  if (presEl && totalEl && totalEl.value) {
    presEl.focus();
  } else if (totalEl) {
    totalEl.focus();
  }
}

function closeAttendanceEditor() {
  const box = document.getElementById('lcAttEditorBox');
  if (box) box.style.display = 'none';
}

function updateAttendanceAbsentPreview() {
  const total = parseInt((document.getElementById('lcAttTotal') || {}).value, 10) || 0;
  const present = parseInt((document.getElementById('lcAttPresent') || {}).value, 10) || 0;
  const absent = Math.max(0, total - present);
  const el = document.getElementById('lcAttAbsentPreview');
  if (el) el.textContent = absent;
}

function addStrengthsCustomClass() {
  const input = document.getElementById('lcStrengthsNewClassInput');
  const rawName = input ? input.value.trim() : '';
  if (!rawName) {
    showStatus('Enter a class name to add.', 'error');
    return;
  }
  const grid = document.getElementById('lcStrengthsGrid');
  if (!grid) return;

  const existing = Array.from(document.querySelectorAll('.lc-strength-input'))
    .find(el => (el.getAttribute('data-cls') || '').toLowerCase() === rawName.toLowerCase());
  if (existing) {
    existing.focus();
    if (input) input.value = '';
    showStatus(`"${rawName}" is already in the list.`, 'info');
    return;
  }

  const card = document.createElement('div');
  card.style.cssText = 'background:#fff;border:1px solid #fde68a;border-radius:8px;padding:8px 10px;';
  card.innerHTML = `
    <label style="display:block;font-size:0.78rem;font-weight:700;color:#475569;margin-bottom:4px;">${escapeLcHtml(rawName)}</label>
    <input type="number" min="0" class="lc-strength-input" data-cls="${escapeLcHtml(rawName)}" value="0" placeholder="Total" style="width:100%;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;">
  `;
  grid.appendChild(card);
  if (input) input.value = '';
  const numInput = card.querySelector('input');
  if (numInput) numInput.focus();
  showStatus(`Added "${rawName}". Enter total strength and click Save Class Strengths.`, 'success');
}

async function saveAllClassStrengths() {
  const inputs = Array.from(document.querySelectorAll('.lc-strength-input'));
  const strengths = inputs.map(inp => ({
    className: inp.getAttribute('data-cls'),
    totalStrength: parseInt(inp.value, 10) || 0
  })).filter(x => x.className);

  const btn = document.getElementById('lcSaveStrengthsBtn');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';
  }
  try {
    const res = await apiCall('/api/live-classes/strengths', 'POST', { strengths, authCode: lcStrengthsAuthCode });
    if (res && res.status === 'success') {
      showStatus('Class strengths saved!', 'success');
      toggleClassStrengthsPanel();
      await loadAttendanceSummary();
      await loadLiveClasses();
    } else {
      showStatus((res && res.message) || 'Failed to save strengths.', 'error');
    }
  } catch (err) {
    showStatus('Error saving class strengths.', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-save"></i> Save Class Strengths';
    }
  }
}

async function saveClassAttendance() {
  const date = (document.getElementById('lcAttDate') || {}).value || getTodayIstIso();
  const className = (document.getElementById('lcAttClassSelect') || {}).value || '';
  const totalStudents = parseInt((document.getElementById('lcAttTotal') || {}).value, 10) || 0;
  const present = parseInt((document.getElementById('lcAttPresent') || {}).value, 10) || 0;
  const notes = ((document.getElementById('lcAttNotes') || {}).value || '').trim();
  const btn = document.getElementById('lcSaveAttBtn');

  if (!className || totalStudents <= 0) {
    showStatus('Please enter Total Strength (> 0) for this class.', 'error');
    return;
  }
  if (present > totalStudents) {
    showStatus('Present count cannot exceed Total Strength.', 'error');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';
  }

  try {
    const res = await apiCall('/api/live-classes/attendance', 'POST', {
      date, className, totalStudents, present, notes
    });
    if (res && res.status === 'success') {
      showStatus(res.message || 'Attendance saved!', 'success');
      closeAttendanceEditor();
      await loadAttendanceSummary();
      await loadLiveClasses();
    } else {
      showStatus((res && res.message) || 'Failed to save attendance.', 'error');
    }
  } catch (err) {
    showStatus('Error saving attendance.', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-check"></i> Save Present Count';
    }
  }
}

/* ==========================================================================
   PER-CLASS & BULK BELL TIMINGS EDITOR
   ========================================================================== */

let lcEditingSlots = [];

function populateBellControls() {
  if (!lcData) return;
  const sel = document.getElementById('lcBellClassSelect');
  const dayTypeSel = document.getElementById('lcBellDayType');
  const cbBox = document.getElementById('lcBellClassCheckboxes');
  const classes = (lcData.classesTimetable || []).map(c => c.className);

  if (dayTypeSel && lcData.dayType) {
    dayTypeSel.value = lcData.dayType;
  }

  if (sel) {
    const prev = sel.value;
    sel.innerHTML = '';
    classes.forEach(c => {
      const opt = document.createElement('option');
      opt.value = c;
      opt.textContent = c;
      sel.appendChild(opt);
    });
    if (prev && classes.includes(prev)) sel.value = prev;
  }

  if (cbBox) {
    const currentSel = sel ? sel.value : '';
    cbBox.innerHTML = classes.map(c => {
      const checked = c === currentSel;
      return `
        <label style="display:inline-flex;align-items:center;gap:5px;padding:3px 6px;border:none;border-radius:4px;background:${checked ? '#ecfdf5' : 'transparent'};color:${checked ? '#14532d' : '#1e293b'};font-size:0.78rem;font-weight:${checked ? '700' : '600'};line-height:1.25;white-space:nowrap;cursor:pointer;">
          <input type="checkbox" class="lc-bell-class-cb" value="${escapeLcHtml(c)}" ${checked ? 'checked' : ''} onchange="refreshBellCheckboxStyles()" style="appearance:auto;-webkit-appearance:checkbox;width:14px!important;height:14px!important;min-width:14px!important;padding:0!important;margin:0!important;border:none!important;accent-color:#1b5e3f;cursor:pointer;">
          <span>${escapeLcHtml(c)}</span>
        </label>
      `;
    }).join('');
  }

  renderBellEditorSlots();
}

function renderBellEditorSlots() {
  if (!lcData) return;
  const cls = (document.getElementById('lcBellClassSelect') || {}).value || '';
  const match = (lcData.classesTimetable || []).find(c => c.className === cls);
  const base = (match && match.bellSchedule) ? match.bellSchedule : (lcData.bellSchedule || []);
  lcEditingSlots = base.map(s => ({ ...s }));
  drawBellEditorRows();
}

function drawBellEditorRows() {
  const container = document.getElementById('lcBellEditorRows');
  if (!container) return;
  container.innerHTML = lcEditingSlots.map((s, idx) => `
    <div style="display:flex;align-items:center;gap:4px;margin-bottom:5px;flex-wrap:nowrap;padding:4px 6px;border:1px solid #e2e8f0;border-radius:8px;background:#fff;overflow-x:auto;">
      <select onchange="updateBellSlotField(${idx}, 'type', this.value)" style="width:64px;min-width:64px;flex-shrink:0;padding:4px 3px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.75rem;">
        <option value="period" ${s.type === 'period' ? 'selected' : ''}>Period</option>
        <option value="break" ${s.type === 'break' ? 'selected' : ''}>Break</option>
      </select>
      <input type="text" value="${escapeLcHtml(s.label)}" oninput="updateBellSlotField(${idx}, 'label', this.value)" placeholder="Label" style="flex:1 1 70px;min-width:65px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.75rem;">
      <input type="time" value="${escapeLcHtml(s.start)}" oninput="updateBellSlotField(${idx}, 'start', this.value)" style="width:88px;min-width:84px;flex-shrink:0;padding:4px 3px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.74rem;">
      <span style="color:#64748b;font-size:0.72rem;flex-shrink:0;">-</span>
      <input type="time" value="${escapeLcHtml(s.end)}" oninput="updateBellSlotField(${idx}, 'end', this.value)" style="width:88px;min-width:84px;flex-shrink:0;padding:4px 3px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.74rem;">
      <button type="button" onclick="removeBellEditorSlot(${idx})" style="width:24px;height:24px;min-width:24px;flex-shrink:0;border-radius:6px;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;cursor:pointer;padding:0;font-size:0.75rem;"><i class="fas fa-times"></i></button>
    </div>
  `).join('');
}

function updateBellSlotField(idx, field, val) {
  if (!lcEditingSlots[idx]) return;
  lcEditingSlots[idx][field] = val;
}

function addBellEditorSlot() {
  const nextPeriodNum = lcEditingSlots.filter(s => s.type === 'period').length + 1;
  lcEditingSlots.push({
    type: 'period',
    period: nextPeriodNum,
    label: `${nextPeriodNum}th Period`,
    start: '15:00',
    end: '15:45'
  });
  drawBellEditorRows();
}

function removeBellEditorSlot(idx) {
  lcEditingSlots.splice(idx, 1);
  drawBellEditorRows();
}

function refreshBellCheckboxStyles() {
  document.querySelectorAll('.lc-bell-class-cb').forEach(cb => {
    const lbl = cb.closest('label');
    if (!lbl) return;
    lbl.style.background = cb.checked ? '#ecfdf5' : 'transparent';
    lbl.style.color = cb.checked ? '#14532d' : '#1e293b';
    lbl.style.fontWeight = cb.checked ? '700' : '600';
  });
}

function addBellCustomClass() {
  const input = document.getElementById('lcBellNewClassInput');
  const rawName = input ? input.value.trim() : '';
  if (!rawName) {
    showStatus('Enter a class name to add.', 'error');
    return;
  }
  if (!lcData) lcData = { classesTimetable: [], bellSchedule: [] };
  if (!Array.isArray(lcData.classesTimetable)) lcData.classesTimetable = [];

  const exists = lcData.classesTimetable.some(c => c.className.toLowerCase() === rawName.toLowerCase());
  if (!exists) {
    lcData.classesTimetable.push({
      className: rawName,
      periods: [],
      bellSchedule: (lcEditingSlots && lcEditingSlots.length > 0) ? [...lcEditingSlots] : (lcData.bellSchedule || [])
    });
  }

  const prevChecked = new Set(Array.from(document.querySelectorAll('.lc-bell-class-cb:checked')).map(cb => cb.value));
  prevChecked.add(rawName);
  populateBellControls();

  const sel = document.getElementById('lcBellClassSelect');
  if (sel) sel.value = rawName;
  document.querySelectorAll('.lc-bell-class-cb').forEach(cb => {
    cb.checked = prevChecked.has(cb.value);
  });
  refreshBellCheckboxStyles();
  if (input) input.value = '';
  showStatus(`Added "${rawName}" to class list.`, 'success');
}

function toggleAllBellClasses(checked) {
  document.querySelectorAll('.lc-bell-class-cb').forEach(cb => {
    cb.checked = !!checked;
  });
  refreshBellCheckboxStyles();
}

async function saveBellTimingsForm() {
  const dayType = (document.getElementById('lcBellDayType') || {}).value || 'Weekday';
  const selectedClasses = Array.from(document.querySelectorAll('.lc-bell-class-cb:checked')).map(cb => cb.value);
  const btn = document.getElementById('lcSaveBellBtn');

  if (selectedClasses.length === 0) {
    showStatus('Select at least one class under "Apply Timings To".', 'error');
    return;
  }

  // Re-index period numbers cleanly
  let pNum = 0;
  const cleanSlots = lcEditingSlots.map(s => {
    if (s.type === 'period') {
      pNum += 1;
      return { type: 'period', period: pNum, label: s.label || `Period ${pNum}`, start: s.start, end: s.end };
    }
    return { type: 'break', label: s.label || 'Break', start: s.start, end: s.end };
  });

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';
  }

  try {
    const res = await apiCall('/api/live-classes/timings', 'POST', {
      classes: selectedClasses,
      dayType,
      slots: cleanSlots
    });
    if (res && res.status === 'success') {
      showStatus(res.message || 'Period timings saved!', 'success');
      await loadLiveClasses();
    } else {
      showStatus((res && res.message) || 'Failed to save period timings.', 'error');
    }
  } catch (err) {
    showStatus('Error saving period timings.', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-save"></i> Save Period Timings';
    }
  }
}

/* ==========================================================================
   TEACHER SUBSTITUTION (PRINCIPAL / ADMIN ONLY)
   ========================================================================== */

let lcSubBoardData = null;

function setSubstitutionDateToday() {
  const el = document.getElementById('lcSubDate');
  if (el) el.value = getTodayIstIso();
  loadSubstitutionBoard();
}

let lcSubSelectedAbsent = new Set();
let lcSubLeaveConfig = {}; // teacherName -> { mode: 'full'|'first'|'second'|'particular', periods: Set<number> }
let lcSubPendingAssignments = {};

function getSubEntryKey(absentTeacher, period, className) {
  return `${String(absentTeacher || '').trim()}__${Number(period)}__${String(className || '').trim()}`;
}

function getTeacherLeaveCfg(teacherName) {
  const name = String(teacherName || '').trim();
  if (!lcSubLeaveConfig[name]) {
    lcSubLeaveConfig[name] = { mode: 'full', periods: new Set() };
  }
  return lcSubLeaveConfig[name];
}

function isPeriodCoveredByLeave(teacherName, periodObj) {
  const name = String(teacherName || '').trim();
  if (!lcSubSelectedAbsent.has(name)) return false;
  const cfg = getTeacherLeaveCfg(name);
  if (cfg.mode === 'first') return periodObj.sessionHalf !== 'second';
  if (cfg.mode === 'second') return periodObj.sessionHalf === 'second';
  if (cfg.mode === 'particular') return cfg.periods.has(Number(periodObj.period));
  return true;
}

function isTeacherAbsentAtPeriod(teacherName, periodNum) {
  const norm = String(teacherName || '').trim().toLowerCase();
  const matched = Array.from(lcSubSelectedAbsent).find(t => t.toLowerCase() === norm);
  if (!matched) return false;
  const cfg = getTeacherLeaveCfg(matched);
  if (cfg.mode === 'full') return true;
  if (cfg.mode === 'particular') return cfg.periods.has(Number(periodNum));
  const periods = (lcSubBoardData && lcSubBoardData.teacherPeriods && lcSubBoardData.teacherPeriods[matched]) || [];
  const pObj = periods.find(p => Number(p.period) === Number(periodNum));
  if (pObj) {
    return cfg.mode === 'first' ? pObj.sessionHalf !== 'second' : pObj.sessionHalf === 'second';
  }
  // Fallback if teacher has no scheduled class at periodNum: infer half from any period at periodNum or period number
  const allPeriods = Object.values((lcSubBoardData && lcSubBoardData.teacherPeriods) || {}).flat();
  const sample = allPeriods.find(p => Number(p.period) === Number(periodNum));
  const half = sample ? sample.sessionHalf : (Number(periodNum) > 4 ? 'second' : 'first');
  return cfg.mode === 'first' ? half !== 'second' : half === 'second';
}

function setAbsentTeacherLeaveMode(teacherName, mode) {
  const name = String(teacherName || '').trim();
  const cfg = getTeacherLeaveCfg(name);
  cfg.mode = mode;
  const periods = (lcSubBoardData && lcSubBoardData.teacherPeriods && lcSubBoardData.teacherPeriods[name]) || [];
  if (mode === 'particular' && cfg.periods.size === 0 && periods.length > 0) {
    cfg.periods.add(Number(periods[0].period));
  }
  // Clear pending assignments for periods no longer covered by leave
  periods.forEach(p => {
    if (!isPeriodCoveredByLeave(name, p)) {
      delete lcSubPendingAssignments[getSubEntryKey(name, p.period, p.className)];
    }
  });
  renderSubstitutionAbsentPeriods();
}

function toggleAbsentTeacherPeriod(teacherName, periodNum) {
  const name = String(teacherName || '').trim();
  const cfg = getTeacherLeaveCfg(name);
  cfg.mode = 'particular';
  const pNum = Number(periodNum);
  if (cfg.periods.has(pNum)) {
    cfg.periods.delete(pNum);
    const periods = (lcSubBoardData && lcSubBoardData.teacherPeriods && lcSubBoardData.teacherPeriods[name]) || [];
    periods.filter(p => Number(p.period) === pNum).forEach(p => {
      delete lcSubPendingAssignments[getSubEntryKey(name, p.period, p.className)];
    });
  } else {
    cfg.periods.add(pNum);
  }
  renderSubstitutionAbsentPeriods();
}

function toggleAbsentTeacher(teacherName) {
  const name = String(teacherName || '').trim();
  if (!name) return;
  if (lcSubSelectedAbsent.has(name)) {
    lcSubSelectedAbsent.delete(name);
    delete lcSubLeaveConfig[name];
    Object.keys(lcSubPendingAssignments).forEach(k => {
      if (k.startsWith(`${name}__`)) delete lcSubPendingAssignments[k];
    });
  } else {
    lcSubSelectedAbsent.add(name);
    lcSubLeaveConfig[name] = { mode: 'full', periods: new Set() };
    // Remove this teacher if they were tentatively assigned as a substitute elsewhere during their absent periods
    Object.keys(lcSubPendingAssignments).forEach(k => {
      if (String(lcSubPendingAssignments[k] || '').toLowerCase() === name.toLowerCase()) {
        const pNum = Number(k.split('__')[1]);
        if (isTeacherAbsentAtPeriod(name, pNum)) {
          delete lcSubPendingAssignments[k];
        }
      }
    });
  }
  renderAbsentTeachersPicker();
  renderSubstitutionAbsentPeriods();
}

function clearSelectedAbsentTeachers() {
  lcSubSelectedAbsent.clear();
  lcSubLeaveConfig = {};
  lcSubPendingAssignments = {};
  renderAbsentTeachersPicker();
  renderSubstitutionAbsentPeriods();
}

function renderAbsentTeachersPicker() {
  const wrap = document.getElementById('lcSubAbsentTeachersList');
  if (!wrap || !lcSubBoardData) return;
  const teachers = lcSubBoardData.teachers || [];
  if (teachers.length === 0) {
    wrap.innerHTML = '<span style="color:#64748b;font-size:0.82rem;">No teachers found in timetable.</span>';
    return;
  }
  wrap.innerHTML = teachers.map(t => {
    const isSelected = lcSubSelectedAbsent.has(t);
    const pCount = ((lcSubBoardData.teacherPeriods && lcSubBoardData.teacherPeriods[t]) || []).length;
    return `
      <button type="button" onclick="toggleAbsentTeacher('${escapeLcHtml(t).replace(/'/g, "\\'")}')"
        style="width:auto!important;min-height:0!important;flex:0 0 auto;display:inline-flex;align-items:center;gap:4px;padding:4px 9px!important;border-radius:7px;font-size:0.72rem;font-weight:700;line-height:1.2;cursor:pointer;border:1px solid ${isSelected ? '#ef4444' : '#cbd5e1'};background:${isSelected ? '#fef2f2' : '#ffffff'};color:${isSelected ? '#b91c1c' : '#334155'};">
        <i class="fas ${isSelected ? 'fa-user-times' : 'fa-user'}" style="font-size:0.68rem;"></i>
        <span>${escapeLcHtml(t)}</span>
        <span style="font-size:0.64rem;opacity:0.75;">(${pCount}p)</span>
      </button>
    `;
  }).join('');
}

async function loadSubstitutionBoard() {
  const dateEl = document.getElementById('lcSubDate');
  const date = (dateEl && dateEl.value) ? dateEl.value : getTodayIstIso();
  if (dateEl && !dateEl.value) dateEl.value = date;

  const savedEl = document.getElementById('lcSubSavedList');
  if (savedEl) {
    savedEl.innerHTML = '<div class="loading-recent"><div class="spinner"></div><p>Loading substitution board...</p></div>';
  }

  try {
    const res = await apiCall(`/api/live-classes/substitutions?date=${encodeURIComponent(date)}`);
    if (!res || res.status !== 'success') {
      if (savedEl) savedEl.innerHTML = `<p style="color:#ef4444;">${escapeLcHtml((res && res.message) || 'Failed to load substitution board.')}</p>`;
      return;
    }

    lcSubBoardData = res;
    const badge = document.getElementById('lcSubDayBadge');
    if (badge) badge.textContent = `${res.dayName} • ${res.friendlyDate}`;

    const validTeachers = new Set(res.teachers || []);
    lcSubSelectedAbsent = new Set(Array.from(lcSubSelectedAbsent).filter(t => validTeachers.has(t)));
    if (lcSubSelectedAbsent.size === 0 && Array.isArray(res.savedSubstitutions)) {
      res.savedSubstitutions.forEach(s => {
        if (s.absentTeacher && validTeachers.has(s.absentTeacher)) {
          lcSubSelectedAbsent.add(s.absentTeacher);
        }
      });
    }

    renderAbsentTeachersPicker();
    renderSubstitutionAbsentPeriods();
    renderSavedSubstitutionsList(res.savedSubstitutions || []);
    updateSubstitutionWhatsappBox(res.whatsappText || '', res.pdfUrl || '');
  } catch (err) {
    if (savedEl) savedEl.innerHTML = '<p style="color:#ef4444;">Error loading substitution board.</p>';
  }
}

function onSubSelectChanged(absentTeacher, period, className, subTeacher) {
  const key = getSubEntryKey(absentTeacher, period, className);
  if (subTeacher) {
    lcSubPendingAssignments[key] = subTeacher;
  } else {
    delete lcSubPendingAssignments[key];
  }
  renderSubstitutionAbsentPeriods();
}

function getSubWorkloadAndBusyState() {
  const savedSubs = (lcSubBoardData && lcSubBoardData.savedSubstitutions) || [];
  const countBySub = {};
  const busyByPeriod = {};

  const addRecord = (subTeacher, period, ownerKey) => {
    const norm = String(subTeacher || '').trim().toLowerCase();
    if (!norm) return;
    countBySub[norm] = (countBySub[norm] || 0) + 1;
    const p = Number(period);
    if (!busyByPeriod[p]) busyByPeriod[p] = {};
    if (!busyByPeriod[p][norm]) busyByPeriod[p][norm] = ownerKey;
  };

  savedSubs.forEach(s => {
    const key = getSubEntryKey(s.absentTeacher, s.period, s.className);
    if (!(key in lcSubPendingAssignments)) {
      addRecord(s.substituteTeacher, s.period, key);
    }
  });

  Object.entries(lcSubPendingAssignments).forEach(([key, subTeacher]) => {
    const parts = key.split('__');
    const period = Number(parts[1]);
    addRecord(subTeacher, period, key);
  });

  return { countBySub, busyByPeriod };
}

function autoAssignAllSubstitutions() {
  if (!lcSubBoardData || lcSubSelectedAbsent.size === 0) {
    showStatus('Please select at least one absent teacher first.', 'warning');
    return;
  }
  const absentLower = new Set(Array.from(lcSubSelectedAbsent).map(t => t.toLowerCase()));
  const savedSubs = lcSubBoardData.savedSubstitutions || [];
  const { countBySub, busyByPeriod } = getSubWorkloadAndBusyState();
  let assignedCount = 0;

  Array.from(lcSubSelectedAbsent).forEach(absentTeacher => {
    const periods = ((lcSubBoardData.teacherPeriods && lcSubBoardData.teacherPeriods[absentTeacher]) || [])
      .filter(p => isPeriodCoveredByLeave(absentTeacher, p));
    periods.forEach(p => {
      const key = getSubEntryKey(absentTeacher, p.period, p.className);
      const existing = savedSubs.find(s =>
        Number(s.period) === Number(p.period) &&
        String(s.className || '').toLowerCase() === String(p.className || '').toLowerCase() &&
        String(s.absentTeacher || '').toLowerCase() === absentTeacher.toLowerCase()
      );
      const currentSub = (key in lcSubPendingAssignments)
        ? lcSubPendingAssignments[key]
        : (existing ? existing.substituteTeacher : '');
      if (currentSub) return;

      const freeList = (lcSubBoardData.freeTeachersByPeriod && lcSubBoardData.freeTeachersByPeriod[p.period]) || [];
      const candidates = freeList
        .filter(t => {
          const low = t.toLowerCase();
          if (isTeacherAbsentAtPeriod(t, p.period)) return false;
          if (busyByPeriod[p.period] && busyByPeriod[p.period][low]) return false;
          return true;
        })
        .sort((a, b) => (countBySub[a.toLowerCase()] || 0) - (countBySub[b.toLowerCase()] || 0));

      if (candidates.length > 0) {
        const chosen = candidates[0];
        const low = chosen.toLowerCase();
        lcSubPendingAssignments[key] = chosen;
        countBySub[low] = (countBySub[low] || 0) + 1;
        if (!busyByPeriod[p.period]) busyByPeriod[p.period] = {};
        busyByPeriod[p.period][low] = key;
        assignedCount++;
      }
    });
  });

  renderSubstitutionAbsentPeriods();
  showStatus(
    assignedCount > 0
      ? `Auto-assigned ${assignedCount} period(s) fairly across free teachers. Review and click Save!`
      : 'All periods already have substitutes or no free teachers are available.',
    assignedCount > 0 ? 'success' : 'info'
  );
}

function renderSubstitutionAbsentPeriods() {
  const container = document.getElementById('lcSubPeriodsContainer');
  const summaryBar = document.getElementById('lcSubSummaryBar');
  const saveBtn = document.getElementById('lcSaveSubBtn');
  if (!container) return;

  if (!lcSubBoardData || lcSubSelectedAbsent.size === 0) {
    container.innerHTML = '<p style="color:#64748b;">Select one or more absent teachers above to view their periods and assign free substitutes.</p>';
    if (summaryBar) summaryBar.style.display = 'none';
    if (saveBtn) saveBtn.style.display = 'none';
    return;
  }

  const absentList = Array.from(lcSubSelectedAbsent);
  const absentLower = new Set(absentList.map(t => t.toLowerCase()));
  const savedSubs = lcSubBoardData.savedSubstitutions || [];
  const { countBySub, busyByPeriod } = getSubWorkloadAndBusyState();

  let totalPeriods = 0;
  let assignedPeriods = 0;

  const sectionsHtml = absentList.map(absentTeacher => {
    const allTeacherPeriods = (lcSubBoardData.teacherPeriods && lcSubBoardData.teacherPeriods[absentTeacher]) || [];
    const cfg = getTeacherLeaveCfg(absentTeacher);
    const escT = escapeLcHtml(absentTeacher).replace(/'/g, "\\'");
    const lunchInfo = lcSubBoardData.lunchTime ? `Lunch: ${escapeLcHtml(lcSubBoardData.lunchTime)}` : '2 Sessions';

    const modeBtn = (m, label) => {
      const active = cfg.mode === m;
      return `<button type="button" onclick="setAbsentTeacherLeaveMode('${escT}', '${m}')" style="width:auto!important;min-height:0!important;padding:3px 9px!important;border-radius:6px;font-size:0.71rem;font-weight:700;cursor:pointer;border:1px solid ${active ? '#dc2626' : '#cbd5e1'};background:${active ? '#dc2626' : '#ffffff'};color:${active ? '#ffffff' : '#334155'};">${label}</button>`;
    };

    const particularPickerHtml = cfg.mode === 'particular' && allTeacherPeriods.length > 0 ? `
      <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px;padding:6px 8px;background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;align-items:center;">
        <span style="font-size:0.71rem;font-weight:700;color:#9a3412;">Select Absent Period(s):</span>
        ${allTeacherPeriods.map(p => {
          const chk = cfg.periods.has(Number(p.period));
          const halfTag = p.sessionHalf === 'second' ? 'After Lunch' : 'Before Lunch';
          return `
            <label style="display:inline-flex;align-items:center;gap:4px;padding:2px 8px;background:${chk ? '#fef2f2' : '#fff'};border:1px solid ${chk ? '#ef4444' : '#cbd5e1'};border-radius:6px;font-size:0.71rem;font-weight:700;cursor:pointer;color:${chk ? '#b91c1c' : '#334155'};">
              <input type="checkbox" ${chk ? 'checked' : ''} onchange="toggleAbsentTeacherPeriod('${escT}', ${p.period})" style="margin:0;">
              <span>P${p.period} (${escapeLcHtml(p.className)})</span>
              <span style="font-size:0.62rem;opacity:0.7;">${halfTag}</span>
            </label>
          `;
        }).join('')}
      </div>
    ` : '';

    const periods = allTeacherPeriods.filter(p => isPeriodCoveredByLeave(absentTeacher, p));
    if (allTeacherPeriods.length === 0) {
      return `
        <div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;margin-bottom:10px;background:#f8fafc;">
          <strong style="color:#b91c1c;"><i class="fas fa-user-times"></i> ${escapeLcHtml(absentTeacher)}</strong>
          <span style="color:#64748b;font-size:0.82rem;margin-left:8px;">No periods scheduled on ${escapeLcHtml(lcSubBoardData.dayName)}.</span>
        </div>
      `;
    }

    const rowsHtml = periods.length === 0
      ? `<div style="padding:8px 10px;font-size:0.78rem;color:#64748b;background:#f8fafc;border-radius:8px;">No periods in the selected leave session (${cfg.mode === 'first' ? '1st Half / Before Lunch' : (cfg.mode === 'second' ? '2nd Half / After Lunch' : 'Particular Periods')}).</div>`
      : periods.map(p => {
      totalPeriods++;
      const key = getSubEntryKey(absentTeacher, p.period, p.className);
      const existing = savedSubs.find(s =>
        Number(s.period) === Number(p.period) &&
        String(s.className || '').toLowerCase() === String(p.className || '').toLowerCase() &&
        String(s.absentTeacher || '').toLowerCase() === absentTeacher.toLowerCase()
      );
      const selectedSub = (key in lcSubPendingAssignments)
        ? lcSubPendingAssignments[key]
        : (existing ? existing.substituteTeacher : '');
      if (selectedSub) assignedPeriods++;

      const freeList = (lcSubBoardData.freeTeachersByPeriod && lcSubBoardData.freeTeachersByPeriod[p.period]) || [];
      const availableList = freeList
        .filter(t => !isTeacherAbsentAtPeriod(t, p.period))
        .sort((a, b) => (countBySub[a.toLowerCase()] || 0) - (countBySub[b.toLowerCase()] || 0));

      const optionsList = [...availableList];
      if (selectedSub && !optionsList.includes(selectedSub) && !isTeacherAbsentAtPeriod(selectedSub, p.period)) {
        optionsList.unshift(selectedSub);
      }

      const halfBadge = p.sessionHalf === 'second'
        ? '<span style="font-size:0.66rem;background:#fef3c7;color:#92400e;padding:1px 6px;border-radius:999px;font-weight:700;margin-left:6px;">2nd Half (After Lunch)</span>'
        : '<span style="font-size:0.66rem;background:#e0f2fe;color:#0369a1;padding:1px 6px;border-radius:999px;font-weight:700;margin-left:6px;">1st Half (Before Lunch)</span>';

      return `
        <div style="border:1px solid ${selectedSub ? '#bbf7d0' : '#e2e8f0'};background:${selectedSub ? '#f0fdf4' : '#ffffff'};border-radius:9px;padding:9px 11px;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <div>
            <span class="assigned-class-badge">Period ${p.period}</span>
            <strong style="margin-left:6px;color:#0f172a;">${escapeLcHtml(p.className)}</strong>
            <span style="margin-left:8px;color:#4338ca;font-weight:600;">${escapeLcHtml(p.subject || 'General')}</span>
            ${halfBadge}
            <div style="font-size:0.76rem;color:#64748b;margin-top:2px;"><i class="fas fa-clock"></i> ${escapeLcHtml(p.time)} • ${availableList.length} free</div>
          </div>
          <div style="min-width:220px;flex:0 1 280px;">
            <select class="lc-sub-select" data-absent="${escapeLcHtml(absentTeacher)}" data-period="${p.period}" data-class="${escapeLcHtml(p.className)}" data-subject="${escapeLcHtml(p.subject || '')}"
              onchange="onSubSelectChanged('${escapeLcHtml(absentTeacher).replace(/'/g, "\\'")}', ${p.period}, '${escapeLcHtml(p.className).replace(/'/g, "\\'")}', this.value)"
              style="width:100%;padding:7px 8px;border:1px solid ${selectedSub ? '#16a34a' : '#cbd5e1'};border-radius:8px;background:#fff;font-weight:600;">
              <option value="">-- Select Free Substitute --</option>
              ${optionsList.map(t => {
                const low = t.toLowerCase();
                const owner = busyByPeriod[p.period] && busyByPeriod[p.period][low];
                const isConflict = owner && owner !== key;
                const subCount = countBySub[low] || 0;
                const label = isConflict
                  ? `${t} (Busy in P${p.period})`
                  : `${t} (${subCount} sub${subCount === 1 ? '' : 's'})`;
                return `<option value="${escapeLcHtml(t)}" ${selectedSub === t ? 'selected' : ''} ${isConflict ? 'disabled' : ''}>${escapeLcHtml(label)}</option>`;
              }).join('')}
            </select>
          </div>
        </div>
      `;
    }).join('');

    return `
      <div style="border:1px solid #fecaca;border-radius:12px;padding:10px 12px;margin-bottom:12px;background:#fffafa;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
          <div>
            <strong style="color:#b91c1c;font-size:0.92rem;"><i class="fas fa-user-times"></i> Absent: ${escapeLcHtml(absentTeacher)}</strong>
            <span style="font-size:0.72rem;font-weight:700;color:#64748b;margin-left:8px;">${periods.length}/${allTeacherPeriods.length} period(s) &bull; ${lunchInfo}</span>
          </div>
          <div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center;">
            ${modeBtn('full', 'Full Day')}
            ${modeBtn('first', '1st Half (Before Lunch)')}
            ${modeBtn('second', '2nd Half (After Lunch)')}
            ${modeBtn('particular', 'Particular Period(s)')}
          </div>
        </div>
        ${particularPickerHtml}
        ${rowsHtml}
      </div>
    `;
  }).join('');

  container.innerHTML = sectionsHtml;
  if (summaryBar) {
    summaryBar.style.display = 'flex';
    summaryBar.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;align-items:center;padding:8px 12px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:9px;margin-bottom:10px;font-size:0.82rem;font-weight:700;color:#1e3a8a;';
    summaryBar.innerHTML = `
      <span><i class="fas fa-users-slash"></i> ${absentList.length} Absent Teacher(s)</span>
      <span>&bull;</span>
      <span><i class="fas fa-chalkboard"></i> ${totalPeriods} Period(s) to Cover</span>
      <span>&bull;</span>
      <span style="color:${assignedPeriods === totalPeriods && totalPeriods > 0 ? '#15803d' : '#b45309'};"><i class="fas fa-check-circle"></i> ${assignedPeriods}/${totalPeriods} Assigned</span>
    `;
  }
  if (saveBtn) saveBtn.style.display = totalPeriods > 0 ? 'inline-flex' : 'none';
}

async function saveSubstitutionAssignments() {
  const date = (document.getElementById('lcSubDate') || {}).value || getTodayIstIso();
  if (lcSubSelectedAbsent.size === 0) {
    showStatus('Please select at least one absent teacher.', 'error');
    return;
  }

  const selects = Array.from(document.querySelectorAll('.lc-sub-select'));
  const entries = selects
    .filter(sel => sel.value)
    .map(sel => ({
      className: sel.getAttribute('data-class'),
      period: parseInt(sel.getAttribute('data-period'), 10),
      subject: sel.getAttribute('data-subject') || '',
      absentTeacher: sel.getAttribute('data-absent') || '',
      substituteTeacher: sel.value
    }));

  if (entries.length === 0) {
    showStatus('Select at least one substitute teacher.', 'error');
    return;
  }

  const btn = document.getElementById('lcSaveSubBtn');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving &amp; Generating PDF...';
  }

  try {
    const res = await apiCall('/api/live-classes/substitutions', 'POST', { date, entries });
    if (res && res.status === 'success') {
      lcSubPendingAssignments = {};
      showStatus(res.message || 'Substitutions saved & Signature PDF generated!', 'success');
      updateSubstitutionWhatsappBox(res.whatsappText || '', res.pdfUrl || '');
      await loadSubstitutionBoard();
      if (res.whatsappText) {
        updateSubstitutionWhatsappBox(res.whatsappText, res.pdfUrl || '');
      }
      await loadLiveClasses();
    } else {
      showStatus((res && res.message) || 'Failed to save substitutions.', 'error');
    }
  } catch (err) {
    showStatus('Error saving substitutions.', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-save"></i> Save All Substitutions &amp; Generate PDF';
    }
  }
}

function renderSavedSubstitutionsList(list) {
  const el = document.getElementById('lcSubSavedList');
  if (!el) return;
  if (!list || list.length === 0) {
    el.innerHTML = '<p style="color:#64748b;">No substitutions assigned for this date yet.</p>';
    return;
  }

  el.innerHTML = list.map((s, idx) => `
    <div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;background:#fff;">
      <div>
        <span class="assigned-class-badge">${idx + 1}. ${escapeLcHtml(s.className)} — Period ${s.period}</span>
        <span style="margin-left:8px;color:#4338ca;font-weight:600;">${escapeLcHtml(s.subject || 'General')}</span>
        <div style="font-size:0.84rem;color:#334155;margin-top:4px;">
          👤 In place of: <strong>${escapeLcHtml(s.absentTeacher)}</strong> &rarr; 🔄 Substitute: <strong style="color:#15803d;">${escapeLcHtml(s.substituteTeacher)}</strong>
        </div>
      </div>
      <button type="button" class="btn-secondary" style="border-color:#fecaca;color:#dc2626;padding:5px 10px;font-size:0.8rem;" onclick="deleteSubstitutionEntry('${escapeLcHtml(s.subId)}')">
        <i class="fas fa-trash-alt"></i> Remove
      </button>
    </div>
  `).join('');
}

async function deleteSubstitutionEntry(subId) {
  if (!subId) return;
  try {
    const res = await apiCall(`/api/live-classes/substitutions/${encodeURIComponent(subId)}`, 'DELETE');
    if (res && res.status === 'success') {
      showStatus('Substitution removed.', 'success');
      await loadSubstitutionBoard();
      await loadLiveClasses();
    } else {
      showStatus((res && res.message) || 'Failed to remove substitution.', 'error');
    }
  } catch (err) {
    showStatus('Error removing substitution.', 'error');
  }
}

function updateSubstitutionWhatsappBox(text, pdfUrl) {
  const box = document.getElementById('lcSubWhatsappBox');
  const ta = document.getElementById('lcSubWhatsappText');
  const link = document.getElementById('lcSubPdfLink');
  if (!box || !ta) return;

  if (!text) {
    box.style.display = 'none';
    return;
  }
  box.style.display = 'block';
  ta.value = text;
  if (link) {
    if (pdfUrl) {
      link.href = pdfUrl;
      link.style.display = 'inline-flex';
    } else {
      link.style.display = 'none';
    }
  }
}

function copySubstitutionMessage() {
  const ta = document.getElementById('lcSubWhatsappText');
  if (!ta || !ta.value) return;
  navigator.clipboard.writeText(ta.value).then(() => {
    showStatus('Substitution list copied to clipboard!', 'success');
  }).catch(() => {
    ta.select();
    document.execCommand('copy');
    showStatus('Substitution list copied!', 'success');
  });
}

function sendSubstitutionToWhatsApp() {
  const ta = document.getElementById('lcSubWhatsappText');
  if (!ta || !ta.value) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(ta.value).catch(() => {});
  }
  const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(ta.value)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

function printSubstitutionSheetPdf() {
  const subs = (lcSubBoardData && Array.isArray(lcSubBoardData.savedSubstitutions))
    ? [...lcSubBoardData.savedSubstitutions].sort((a, b) => Number(a.period) - Number(b.period))
    : [];
  if (subs.length === 0) {
    showStatus('No saved substitutions for this date to print.', 'error');
    return;
  }
  const dayName = (lcSubBoardData && lcSubBoardData.dayName) || '';
  const friendlyDate = (lcSubBoardData && lcSubBoardData.friendlyDate) || (document.getElementById('lcSubDate')?.value || '');
  const dateLabel = [dayName, friendlyDate].filter(Boolean).join(', ');
  const generatedIst = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });

  const photoLogoEl = document.getElementById('photoLogoAdminImg') || document.getElementById('lcBannerWatermarkLogo') || document.getElementById('school-logo');
  const brandingLogoUrl = (typeof schoolLogo !== 'undefined' && schoolLogo && schoolLogo.src)
    ? schoolLogo.src
    : ((photoLogoEl && photoLogoEl.src) || 'https://lh3.googleusercontent.com/d/1stbNALlpjg5CCGlXXX84l29UoolnvrbN');

  const rowsHtml = subs.map((s, idx) => `
    <tr>
      <td class="c-no">${idx + 1}</td>
      <td class="c-class">${escapeLcHtml(s.className || '')}</td>
      <td class="c-per"><span class="per-pill">P-${escapeLcHtml(String(s.period || ''))}</span></td>
      <td class="c-sub">${escapeLcHtml(s.subject || 'General')}</td>
      <td class="c-abs">${escapeLcHtml(s.absentTeacher || '')}</td>
      <td class="c-rep">${escapeLcHtml(s.substituteTeacher || '')}</td>
      <td class="c-sig"></td>
    </tr>
  `).join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Substitution Sheet — ${escapeLcHtml(dateLabel)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: 'Segoe UI', Arial, sans-serif;
    color: #0f172a;
    background: #ffffff;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .toolbar {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding: 10px 14px;
    background: #f1f5f9;
    border-bottom: 1px solid #cbd5e1;
  }
  .toolbar button {
    padding: 8px 16px;
    border: none;
    border-radius: 8px;
    background: #1d4ed8;
    color: #ffffff;
    font-weight: 700;
    font-size: 13px;
    cursor: pointer;
  }
  .sheet {
    max-width: 794px;
    margin: 0 auto;
    padding: 18px 20px;
  }
  .hdr-card {
    border: 2px solid #1e3a8a;
    border-radius: 10px;
    overflow: hidden;
    margin-bottom: 14px;
  }
  .hdr-top {
    background: linear-gradient(135deg, #1e3a8a 0%, #1d4ed8 100%);
    color: #ffffff;
    padding: 12px 18px 10px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
  }
  .hdr-logo-wrap {
    width: 40%;
    background: transparent;
    border-radius: 0;
    padding: 0;
    box-shadow: none;
    display: flex;
    align-items: center;
    justify-content: center;
    margin: 0 auto;
  }
  .hdr-logo {
    width: 100%;
    max-width: 100%;
    height: auto;
    display: block;
  }
  .hdr-top .school-addr {
    color: #e0e7ff;
    font-size: 10.5px;
    font-weight: 600;
    margin-top: 7px;
    letter-spacing: 0.2px;
  }
  .school-name {
    font-size: 21px;
    font-weight: 900;
    letter-spacing: 0.8px;
    margin: 0;
  }
  .school-tag {
    font-size: 11.5px;
    font-style: italic;
    opacity: 0.92;
    margin-top: 2px;
  }
  .school-addr {
    font-size: 10.5px;
    opacity: 0.9;
    margin-top: 4px;
  }
  .hdr-meta {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 10px 16px;
    background: #eff6ff;
    border-top: 1px solid #bfdbfe;
    font-size: 12.5px;
  }
  .doc-title {
    font-weight: 800;
    color: #1e3a8a;
    font-size: 13.5px;
    letter-spacing: 0.3px;
  }
  .meta-pills {
    display: flex;
    gap: 8px;
    align-items: center;
    font-weight: 700;
    color: #1e293b;
  }
  .pill {
    background: #ffffff;
    border: 1px solid #93c5fd;
    border-radius: 999px;
    padding: 3px 10px;
    font-size: 11.5px;
  }
  .tbl-wrap {
    border: 1.5px solid #1e3a8a;
    border-radius: 10px;
    overflow: hidden;
    margin-top: 10px;
  }
  table {
    width: 100%;
    table-layout: fixed;
    border-collapse: collapse;
    font-size: 11.5px;
  }
  thead th {
    background: #1e3a8a;
    color: #ffffff;
    font-weight: 700;
    text-align: left;
    padding: 9px 8px;
    border-right: 1px solid rgba(255,255,255,0.22);
    border-bottom: 1.5px solid #1e3a8a;
    font-size: 10.5px;
    text-transform: uppercase;
    letter-spacing: 0.4px;
  }
  thead th:last-child { border-right: none; }
  tbody td {
    padding: 10px 8px;
    border-top: 1px solid #cbd5e1;
    border-right: 1px solid #cbd5e1;
    vertical-align: middle;
    word-wrap: break-word;
  }
  tbody td:last-child { border-right: none; }
  tbody tr:nth-child(even) {
    background: #f8fafc;
  }
  .c-no { width: 6%; text-align: center; font-weight: 700; color: #475569; }
  .c-class { font-weight: 700; color: #0f172a; width: 16%; }
  .c-per { width: 9%; text-align: center; }
  .per-pill {
    display: inline-block;
    background: #eff6ff;
    color: #1e40af;
    border: 1px solid #93c5fd;
    border-radius: 6px;
    padding: 2px 7px;
    font-weight: 800;
    font-size: 10.5px;
  }
  .c-sub { width: 13%; color: #334155; font-weight: 600; }
  .c-abs { width: 20%; color: #475569; }
  .c-rep { width: 21%; font-weight: 800; color: #047857; }
  .c-sig { width: 15%; height: 34px; }
  .note-box {
    margin-top: 14px;
    padding: 9px 12px;
    border: 1px dashed #94a3b8;
    border-radius: 8px;
    background: #f8fafc;
    font-size: 11px;
    color: #475569;
  }
  .sig-footer {
    margin-top: 38px;
    display: flex;
    justify-content: space-between;
    gap: 24px;
    padding: 0 6px;
    font-size: 12px;
    font-weight: 700;
    color: #1e293b;
  }
  .sig-col {
    width: 220px;
    text-align: center;
  }
  .sig-line {
    border-top: 1.5px solid #334155;
    padding-top: 6px;
  }
  .gen-stamp {
    margin-top: 18px;
    text-align: right;
    font-size: 10px;
    color: #64748b;
  }
  @media print {
    .toolbar { display: none !important; }
    .sheet { padding: 0; }
  }
</style>
</head>
<body>
  <div class="sheet">
    <div class="hdr-card">
      <div class="hdr-top">
        ${brandingLogoUrl
          ? `<div class="hdr-logo-wrap"><img class="hdr-logo" src="${escapeLcHtml(brandingLogoUrl)}" alt="School Branding Logo"></div>`
          : `<h1 class="school-name">SUCCESS SCHOOL INDI</h1><div class="school-tag">Education for Excellence</div>`
        }
        <div class="school-addr">Bhyavanti Nagar, Indi, Karnataka &nbsp;|&nbsp; &#128222; +91 99648 82070</div>
      </div>
      <div class="hdr-meta">
        <div class="doc-title">TEACHER SUBSTITUTION SIGNATURE SHEET</div>
        <div class="meta-pills">
          <span class="pill">&#128197; ${escapeLcHtml(dateLabel)}</span>
          <span class="pill">Total: ${subs.length}</span>
        </div>
      </div>
    </div>

    <div class="tbl-wrap">
      <table>
        <colgroup>
          <col style="width:5%;">
          <col style="width:15%;">
          <col style="width:8%;">
          <col style="width:11%;">
          <col style="width:23%;">
          <col style="width:24%;">
          <col style="width:14%;">
        </colgroup>
        <thead>
          <tr>
            <th style="text-align:center;">No.</th>
            <th>Class</th>
            <th style="text-align:center;">Period</th>
            <th>Subject</th>
            <th>In Place Of</th>
            <th>Substitute Teacher</th>
            <th style="text-align:center;">Signature</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </div>

    <div class="note-box">
      <strong>Instructions:</strong> Respected substitute teachers are requested to sign in the Signature column before/after engaging the assigned period and maintain class discipline.
    </div>

    <div class="sig-footer">
      <div class="sig-col"><div class="sig-line">Prepared By (Coordinator)</div></div>
      <div class="sig-col"><div class="sig-line">Principal Signature</div></div>
    </div>

    <div class="gen-stamp">Generated on ${escapeLcHtml(generatedIst)} IST</div>
  </div>
</body>
</html>`;

  const oldFrame = document.getElementById('lcSubPrintFrame');
  if (oldFrame) oldFrame.remove();
  const iframe = document.createElement('iframe');
  iframe.id = 'lcSubPrintFrame';
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow ? iframe.contentWindow.document : iframe.contentDocument;
  doc.open();
  doc.write(html);
  doc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } catch (_) {}
  };
  const logoImg = doc.querySelector('.hdr-logo');
  if (logoImg && !logoImg.complete) {
    let printed = false;
    const once = () => {
      if (printed) return;
      printed = true;
      setTimeout(triggerPrint, 80);
    };
    logoImg.onload = once;
    logoImg.onerror = once;
    setTimeout(once, 1500);
  } else {
    setTimeout(triggerPrint, 120);
  }
}

function openMySubstitutionsFromBanner() {
  if (typeof switchModule === 'function') {
    switchModule('liveClasses');
  }
  setTimeout(() => {
    switchLiveClassesView('myPeriods');
  }, 150);
}

async function checkMySubstitutionNotifications() {
  try {
    const res = await apiCall('/api/live-classes');
    if (!res || res.status !== 'success') return;
    lcData = res;
    const subs = Array.isArray(res.mySubstitutions) ? res.mySubstitutions : [];

    const mainBadge = document.getElementById('liveClassesSubBadge');
    const subBadge = document.getElementById('lcMyPeriodsBadge');
    [mainBadge, subBadge].forEach(b => {
      if (!b) return;
      if (subs.length > 0) {
        b.textContent = String(subs.length);
        b.style.display = 'inline-block';
      } else {
        b.style.display = 'none';
      }
    });

    const banner = document.getElementById('loginSubstitutionBanner');
    const bannerTitle = document.getElementById('loginSubBannerTitle');
    const bannerList = document.getElementById('loginSubBannerList');
    if (banner && bannerTitle && bannerList) {
      if (subs.length > 0) {
        bannerTitle.textContent = `You have ${subs.length} Substitution Period${subs.length > 1 ? 's' : ''} Assigned`;
        bannerList.innerHTML = subs.map(s => {
          const when = s.isToday ? 'Today' : `${s.dayName ? s.dayName.slice(0, 3) + ', ' : ''}${s.friendlyDate || s.date}`;
          return `<div>• <strong>${escapeLcHtml(when)}</strong> — <strong>${escapeLcHtml(s.className)}</strong> (Period ${s.period}, ${escapeLcHtml(s.subject || 'General')}) in place of <em>${escapeLcHtml(s.absentTeacher)}</em></div>`;
        }).join('');
        banner.style.display = 'block';

        const sig = subs.map(s => s.subId || `${s.date}-${s.className}-${s.period}`).join('|');
        const storeKey = `lc_sub_seen_${res.teacherName || 'user'}`;
        if (sessionStorage.getItem(storeKey) !== sig && typeof showNoticeModal === 'function') {
          sessionStorage.setItem(storeKey, sig);
          const summaryLines = subs.map(s => {
            const when = s.isToday ? 'Today' : `${s.friendlyDate || s.date}`;
            return `• ${when}: ${s.className} — Period ${s.period} (${s.subject || 'General'}) in place of ${s.absentTeacher}`;
          }).join('\n');
          showNoticeModal(
            '🔄 Substitution Assigned',
            `You have ${subs.length} substitution period${subs.length > 1 ? 's' : ''} assigned:\n\n${summaryLines}\n\nOpen Live Classes → My Periods to view full details.`
          );
        }
      } else {
        banner.style.display = 'none';
      }
    }
  } catch (err) {
    console.warn('checkMySubstitutionNotifications error:', err);
  }
}

/* ==========================================================================
   AGE CALCULATOR (GRADE PLACEMENT + CUTOFF SETTINGS)
   ========================================================================== */
const LC_AGE_CALC_STORAGE_KEY = 'mysuccess_age_calc_settings_v1';
const LC_AGE_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];
const LC_AGE_MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const LC_AGE_DEFAULT_SETTINGS = {
  cutoffMonth: 6,
  cutoffDay: 1,
  academicStartMonth: 4,
  academicStartDay: 11,
  minBirthYear: 2010,
  locked: true,
  grades: [
    { grade: 'Nursery', minYears: 2, minMonths: 10 },
    { grade: 'LKG', minYears: 3, minMonths: 10 },
    { grade: 'UKG', minYears: 4, minMonths: 10 },
    { grade: '1st Standard', minYears: 5, minMonths: 10 },
    { grade: '2nd Standard', minYears: 6, minMonths: 10 },
    { grade: '3rd Standard', minYears: 7, minMonths: 10 },
    { grade: '4th Standard', minYears: 8, minMonths: 10 },
    { grade: '5th Standard', minYears: 9, minMonths: 10 },
    { grade: '6th Standard', minYears: 10, minMonths: 10 },
    { grade: '7th Standard', minYears: 11, minMonths: 10 },
    { grade: '8th Standard', minYears: 12, minMonths: 10 },
    { grade: '9th Standard', minYears: 13, minMonths: 10 },
    { grade: '10th Standard', minYears: 14, minMonths: 10 },
    { grade: '11th Standard', minYears: 16, minMonths: 10 },
    { grade: '12th Standard', minYears: 17, minMonths: 10 }
  ]
};

let lcAgeCalcSettings = { ...LC_AGE_DEFAULT_SETTINGS, grades: LC_AGE_DEFAULT_SETTINGS.grades.map(g => ({ ...g })) };
let lcAgeCalcLoaded = false;

function getAgeOrdinalSuffix(day) {
  const d = Number(day) || 1;
  if (d >= 11 && d <= 13) return `${d}th`;
  const r = d % 10;
  if (r === 1) return `${d}st`;
  if (r === 2) return `${d}nd`;
  if (r === 3) return `${d}rd`;
  return `${d}th`;
}

function getCurrentAcademicSessionDates(cfg) {
  const nowParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date()).split('-').map(Number);
  const curY = nowParts[0];
  const curM = nowParts[1];
  const curD = nowParts[2];
  const startM = Number(cfg.academicStartMonth) || 4;
  const startD = Number(cfg.academicStartDay) || 11;
  const startYear = (curM > startM || (curM === startM && curD >= startD)) ? curY : (curY - 1);
  const endYear = startYear + 1;
  const acadLabel = `${startYear}-${String(endYear % 100).padStart(2, '0')}`;

  const endDateObj = new Date(startYear + 1, startM - 1, startD - 1);
  const endMonthName = LC_AGE_MONTH_NAMES[endDateObj.getMonth()];
  const endDayNum = endDateObj.getDate();
  const endActualYear = endDateObj.getFullYear();

  const cutM = Number(cfg.cutoffMonth) || 6;
  const cutD = Number(cfg.cutoffDay) || 1;
  const cutoffYear = cutM < startM ? endYear : startYear;

  return {
    startYear,
    endYear,
    acadLabel,
    startMonthName: LC_AGE_MONTH_NAMES[startM - 1],
    startMonthShort: LC_AGE_MONTH_SHORT[startM - 1],
    startDay: startD,
    endMonthName,
    endDay: endDayNum,
    endActualYear,
    cutoffYear,
    cutoffMonth: cutM,
    cutoffDay: cutD,
    cutoffMonthName: LC_AGE_MONTH_NAMES[cutM - 1]
  };
}

async function initAgeCalculatorView() {
  try {
    const cached = localStorage.getItem(LC_AGE_CALC_STORAGE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && typeof parsed === 'object') lcAgeCalcSettings = parsed;
    }
  } catch (_) {}

  renderAgeCalculatorHeaderAndMeta();
  populateAgeCalcSettingsForm();

  if (!lcAgeCalcLoaded) {
    try {
      const res = await apiCall('/api/live-classes/age-calculator-settings');
      if (res && res.status === 'success' && res.settings) {
        lcAgeCalcSettings = res.settings;
        lcAgeCalcLoaded = true;
        try { localStorage.setItem(LC_AGE_CALC_STORAGE_KEY, JSON.stringify(lcAgeCalcSettings)); } catch (_) {}
        renderAgeCalculatorHeaderAndMeta();
        populateAgeCalcSettingsForm();
      }
    } catch (_) {}
  }

  const settingsWrap = document.getElementById('lcAgeSettingsWrap');
  if (settingsWrap && typeof currentUserProfile !== 'undefined' && currentUserProfile) {
    const cls = String(currentUserProfile.assignedClass || '').trim();
    const isAdmin = !cls || /^(admin|super\s*admin|all|office)$/i.test(cls);
    settingsWrap.style.display = isAdmin ? 'block' : 'none';
  }
}

function renderAgeCalculatorHeaderAndMeta() {
  const s = getCurrentAcademicSessionDates(lcAgeCalcSettings);
  const logoEl = document.getElementById('appLogoAdminImg') || document.getElementById('school-logo');
  const calcLogo = document.getElementById('lcAgeCalcLogo');
  if (calcLogo && logoEl && logoEl.src) calcLogo.src = logoEl.src;

  const acadBadge = document.getElementById('lcAgeAcadBadge');
  if (acadBadge) {
    acadBadge.textContent = `Academic Year ${s.acadLabel} (Starts ${s.startMonthShort} ${s.startDay})`;
  }
  const subBanner = document.getElementById('lcAgeSubBanner');
  if (subBanner) {
    subBanner.textContent = `Age-on-cutoff based grade placement | Fixed Cutoff: ${s.cutoffMonthName} ${getAgeOrdinalSuffix(s.cutoffDay)} | Academic year starts ${s.startMonthName} ${getAgeOrdinalSuffix(s.startDay)}`;
  }
  const cutoffLine = document.getElementById('lcAgeCutoffLine');
  if (cutoffLine) {
    const lockPrefix = lcAgeCalcSettings.locked ? '&#128274; Cutoff (fixed):' : '&#128275; Cutoff (editable):';
    cutoffLine.innerHTML = `${lockPrefix} ${escapeLcHtml(s.cutoffMonthName)} ${s.cutoffDay}, ${s.cutoffYear}`;
  }
  const sessionLine = document.getElementById('lcAgeSessionLine');
  if (sessionLine) {
    sessionLine.innerHTML = `&#128197; Session: ${escapeLcHtml(s.startMonthName)} ${s.startDay}, ${s.startYear} &ndash; ${escapeLcHtml(s.endMonthName)} ${s.endDay}, ${s.endActualYear}`;
  }
  const lockPill = document.getElementById('lcAgeLockPill');
  if (lockPill) {
    lockPill.textContent = lcAgeCalcSettings.locked ? 'LOCKED' : 'UNLOCKED (CUSTOM SETTINGS)';
    lockPill.style.background = lcAgeCalcSettings.locked ? '#155e75' : '#b45309';
  }
  const minY = Number(lcAgeCalcSettings.minBirthYear) || 2010;
  const h1 = document.getElementById('lcAgeRangeHint1');
  if (h1) h1.innerHTML = `&#128197; Day: 1-31 | Month: 1-12 | Year: ${minY} to cutoff year (auto updates)`;
  const h2 = document.getElementById('lcAgeRangeHint2');
  if (h2) h2.innerHTML = `&#128197; Valid year range: ${minY} to ${s.cutoffYear} (auto advances)`;

  const footerEl = document.getElementById('lcAgeFooterLegend');
  if (footerEl) {
    const grades = Array.isArray(lcAgeCalcSettings.grades) ? lcAgeCalcSettings.grades : [];
    const chipsHtml = grades.map(g => `<span class="age-chip">${escapeLcHtml(g.grade)}: <strong>&ge; ${g.minYears}y ${g.minMonths}m</strong></span>`).join('');
    footerEl.innerHTML = `
      <div style="font-weight:700;color:#0f172a;margin-bottom:8px;"><i class="fas fa-layer-group" style="color:#4f46e5;"></i> Grade Age Mapping (Cutoff: ${escapeLcHtml(s.cutoffMonthName)} ${getAgeOrdinalSuffix(s.cutoffDay)} Every Year)</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;">${chipsHtml}</div>
    `;
  }
}

let lcAgeAutoResetTimer = null;
let lcAgeAutoResetTick = null;

function clearAgeAutoResetTimers() {
  if (lcAgeAutoResetTimer) {
    clearTimeout(lcAgeAutoResetTimer);
    lcAgeAutoResetTimer = null;
  }
  if (lcAgeAutoResetTick) {
    clearInterval(lcAgeAutoResetTick);
    lcAgeAutoResetTick = null;
  }
  const hint = document.getElementById('lcAgeAutoResetHint');
  if (hint) {
    hint.style.display = 'none';
    hint.textContent = '';
  }
}

function scheduleAgeAutoReset() {
  clearAgeAutoResetTimers();
  let remaining = 15;
  const hint = document.getElementById('lcAgeAutoResetHint');
  if (hint) {
    hint.style.display = 'block';
    hint.textContent = `Auto-resetting in ${remaining}s...`;
  }
  lcAgeAutoResetTick = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      clearAgeAutoResetTimers();
      return;
    }
    const el = document.getElementById('lcAgeAutoResetHint');
    if (el) el.textContent = `Auto-resetting in ${remaining}s...`;
  }, 1000);
  lcAgeAutoResetTimer = setTimeout(() => {
    resetAgeCalculator();
  }, 15000);
}

function getAgeCartoonMascotSvg(size = 56) {
  return `
    <svg class="age-cartoon-svg" width="${size}" height="${size}" viewBox="0 0 110 110" style="flex-shrink:0;" aria-hidden="true">
      <polygon class="age-cartoon-star" points="16,24 19,30 25,31 20,35 21,41 16,38 11,41 12,35 7,31 13,30" fill="#fbbf24"/>
      <polygon class="age-cartoon-star" style="animation-delay:0.8s" points="92,18 94,23 99,24 95,27 96,32 92,29 88,32 89,27 85,24 90,23" fill="#34d399"/>
      <polygon points="55,10 85,22 55,34 25,22" fill="#1e293b"/>
      <rect x="40" y="26" width="30" height="8" rx="3" fill="#334155"/>
      <line x1="82" y1="23" x2="82" y2="39" stroke="#f59e0b" stroke-width="2.5" stroke-linecap="round"/>
      <circle cx="82" cy="40" r="3" fill="#f59e0b"/>
      <circle cx="55" cy="50" r="21" fill="#fde68a" stroke="#f59e0b" stroke-width="2"/>
      <circle cx="42" cy="54" r="3.5" fill="#fca5a5" opacity="0.7"/>
      <circle cx="68" cy="54" r="3.5" fill="#fca5a5" opacity="0.7"/>
      <circle class="age-cartoon-eye" cx="47" cy="48" r="3.2" fill="#0f172a"/>
      <circle class="age-cartoon-eye" cx="63" cy="48" r="3.2" fill="#0f172a"/>
      <path d="M47 56 Q55 63 63 56" fill="none" stroke="#0f172a" stroke-width="2.4" stroke-linecap="round"/>
      <rect x="38" y="71" width="34" height="26" rx="12" fill="#16a34a"/>
      <rect x="49" y="71" width="12" height="14" rx="4" fill="#ffffff"/>
      <path d="M38 78 Q25 84 28 94" fill="none" stroke="#fde68a" stroke-width="6" stroke-linecap="round"/>
      <g class="age-cartoon-arm">
        <path d="M72 78 Q88 68 92 54" fill="none" stroke="#fde68a" stroke-width="6" stroke-linecap="round"/>
        <circle cx="92" cy="53" r="4.5" fill="#fde68a"/>
      </g>
    </svg>
  `;
}

function sanitizeAgeDobPart(el, maxLen, resBoxId, emptyBoxId) {
  el.value = String(el.value || '').replace(/\D/g, '').slice(0, maxLen);
  const val = el.value;
  if (!val) return true;

  const num = parseInt(val, 10);
  const showQuickErr = (msg) => {
    const emptyBox = document.getElementById(emptyBoxId);
    const resBox = document.getElementById(resBoxId);
    if (emptyBox) emptyBox.style.display = 'none';
    if (resBox) {
      resBox.style.display = 'block';
      resBox.style.background = '#fef2f2';
      resBox.style.borderColor = '#fca5a5';
      resBox.innerHTML = `<div style="font-size:0.84rem;font-weight:700;color:#b91c1c;"><i class="fas fa-exclamation-circle"></i> ${escapeLcHtml(msg)}</div>`;
    }
  };

  if (el.id.includes('Day')) {
    if (num > 31 || (val.length === 2 && num < 1)) {
      el.value = '';
      showQuickErr('Day must be between 01 and 31 — cleared.');
      return false;
    }
  } else if (el.id.includes('Month')) {
    if (num > 12 || (val.length === 2 && num < 1)) {
      el.value = '';
      showQuickErr('Month must be between 01 and 12 — cleared.');
      return false;
    }
  } else if (el.id.includes('Year') && val.length === 4) {
    const s = getCurrentAcademicSessionDates(lcAgeCalcSettings);
    const minY = Number(lcAgeCalcSettings.minBirthYear) || 2010;
    if (num < minY || num > s.cutoffYear) {
      el.value = '';
      showQuickErr(`Year must be between ${minY} and ${s.cutoffYear} — cleared.`);
      return false;
    }
  }
  return true;
}

function onAgeDobPartInput(el, nextId, maxLen) {
  const ok = sanitizeAgeDobPart(el, maxLen, 'lcAgeResultBox', 'lcAgeEmptyState');
  if (!ok) return;
  if (el.value.length >= maxLen && nextId) {
    const nextEl = document.getElementById(nextId);
    if (nextEl) nextEl.focus();
  }
  const dStr = document.getElementById('lcAgeDobDay')?.value || '';
  const mStr = document.getElementById('lcAgeDobMonth')?.value || '';
  const yStr = document.getElementById('lcAgeDobYear')?.value || '';
  if (dStr.length >= 1 && mStr.length >= 1 && yStr.length === 4) {
    calculateAgePlacement();
  } else {
    clearAgeAutoResetTimers();
    const resBox = document.getElementById('lcAgeResultBox');
    const emptyBox = document.getElementById('lcAgeEmptyState');
    if (resBox) resBox.style.display = 'none';
    if (emptyBox) emptyBox.style.display = 'block';
  }
}

function calculateAgePlacement() {
  const dStr = document.getElementById('lcAgeDobDay')?.value || '';
  const mStr = document.getElementById('lcAgeDobMonth')?.value || '';
  const yStr = document.getElementById('lcAgeDobYear')?.value || '';
  const d = parseInt(dStr, 10);
  const m = parseInt(mStr, 10);
  const y = parseInt(yStr, 10);

  const s = getCurrentAcademicSessionDates(lcAgeCalcSettings);
  const minY = Number(lcAgeCalcSettings.minBirthYear) || 2010;
  const resBox = document.getElementById('lcAgeResultBox');
  const emptyBox = document.getElementById('lcAgeEmptyState');
  const showErr = (msg) => {
    if (emptyBox) emptyBox.style.display = 'none';
    if (resBox) {
      resBox.style.display = 'block';
      resBox.style.background = '#fef2f2';
      resBox.style.borderColor = '#fca5a5';
      resBox.innerHTML = `<div style="font-size:0.85rem;font-weight:700;color:#b91c1c;"><i class="fas fa-exclamation-circle"></i> ${escapeLcHtml(msg)}</div>`;
    }
  };

  if (!d || !m || !y || yStr.length < 4) return showErr('Please enter complete Date of Birth (DD / MM / YYYY).');
  if (m < 1 || m > 12) return showErr('Month must be between 1 and 12.');
  if (d < 1 || d > 31) return showErr('Day must be between 1 and 31.');
  if (y < minY || y > s.cutoffYear) return showErr(`Year must be between ${minY} and ${s.cutoffYear}.`);

  const dob = new Date(y, m - 1, d);
  if (dob.getFullYear() !== y || dob.getMonth() !== (m - 1) || dob.getDate() !== d) {
    return showErr('Invalid calendar date. Please check Day and Month.');
  }

  const cutoffDate = new Date(s.cutoffYear, s.cutoffMonth - 1, s.cutoffDay);
  if (dob > cutoffDate) {
    return showErr(`Date of Birth cannot be after cutoff date (${s.cutoffMonthName} ${s.cutoffDay}, ${s.cutoffYear}).`);
  }

  let years = cutoffDate.getFullYear() - dob.getFullYear();
  let months = cutoffDate.getMonth() - dob.getMonth();
  let days = cutoffDate.getDate() - dob.getDate();

  if (days < 0) {
    months -= 1;
    const prevMonthDays = new Date(cutoffDate.getFullYear(), cutoffDate.getMonth(), 0).getDate();
    days += prevMonthDays;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  const totalMonths = years * 12 + months;
  const sortedGrades = [...(lcAgeCalcSettings.grades || [])].sort(
    (a, b) => (a.minYears * 12 + a.minMonths) - (b.minYears * 12 + b.minMonths)
  );
  let matchedGrade = null;
  for (const g of sortedGrades) {
    if (totalMonths >= (Number(g.minYears) * 12 + Number(g.minMonths))) {
      matchedGrade = g;
    }
  }

  const dobFmt = `${String(d).padStart(2, '0')} ${LC_AGE_MONTH_SHORT[m - 1]} ${y}`;
  const cutoffFmt = `${s.cutoffMonthName} ${s.cutoffDay}, ${s.cutoffYear}`;

  if (resBox) {
    if (emptyBox) emptyBox.style.display = 'none';
    resBox.classList.remove('age-calc-result-anim');
    void resBox.offsetWidth;
    resBox.classList.add('age-calc-result-anim');
    resBox.style.display = 'block';
    if (matchedGrade) {
      resBox.style.background = 'linear-gradient(135deg, #ecfdf5, #eff6ff)';
      resBox.style.borderColor = '#86efac';
      resBox.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
          <span style="font-size:0.74rem;font-weight:700;color:#475569;">DOB: <strong>${escapeLcHtml(dobFmt)}</strong></span>
          <span style="font-size:0.74rem;font-weight:700;color:#475569;">As on ${escapeLcHtml(cutoffFmt)}</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px;">
          <div style="background:#ffffff;border:1px solid #c7d2fe;border-radius:11px;padding:7px 6px;text-align:center;">
            <div style="font-size:1.18rem;font-weight:900;color:#4338ca;line-height:1.1;">${years}</div>
            <div style="font-size:0.66rem;font-weight:700;color:#64748b;text-transform:uppercase;">Years</div>
          </div>
          <div style="background:#ffffff;border:1px solid #c7d2fe;border-radius:11px;padding:7px 6px;text-align:center;">
            <div style="font-size:1.18rem;font-weight:900;color:#4338ca;line-height:1.1;">${months}</div>
            <div style="font-size:0.66rem;font-weight:700;color:#64748b;text-transform:uppercase;">Months</div>
          </div>
          <div style="background:#ffffff;border:1px solid #c7d2fe;border-radius:11px;padding:7px 6px;text-align:center;">
            <div style="font-size:1.18rem;font-weight:900;color:#4338ca;line-height:1.1;">${days}</div>
            <div style="font-size:0.66rem;font-weight:700;color:#64748b;text-transform:uppercase;">Days</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:10px 12px;background:#ffffff;border:1.5px solid #86efac;border-radius:12px;box-shadow:0 4px 14px rgba(22,163,74,0.1);">
          <div style="display:flex;align-items:center;gap:10px;">
            ${getAgeCartoonMascotSvg(54)}
            <div>
              <div style="font-size:0.7rem;font-weight:700;color:#64748b;text-transform:uppercase;">Eligible Grade Placement</div>
              <div style="font-size:1.3rem;font-weight:900;color:#15803d;">${escapeLcHtml(matchedGrade.grade)}</div>
            </div>
          </div>
          <span style="background:#dcfce7;color:#166534;padding:5px 11px;border-radius:999px;font-size:0.74rem;font-weight:800;">Min: ${matchedGrade.minYears}y ${matchedGrade.minMonths}m</span>
        </div>
      `;
    } else {
      const firstG = sortedGrades[0];
      resBox.style.background = '#fff7ed';
      resBox.style.borderColor = '#fdba74';
      resBox.innerHTML = `
        <div style="font-size:0.92rem;font-weight:800;color:#0f172a;margin-bottom:4px;">
          Exact Age: <span style="color:#c2410c;">${years} Years, ${months} Months, ${days} Days</span>
        </div>
        <div style="font-size:0.82rem;font-weight:700;color:#9a3412;">
          Below minimum age for ${escapeLcHtml(firstG ? firstG.grade : 'Nursery')} (${firstG ? `${firstG.minYears}y ${firstG.minMonths}m` : '2y 10m'}).
        </div>
      `;
    }
  }
}

function resetAgeCalculator() {
  clearAgeAutoResetTimers();
  ['lcAgeDobDay', 'lcAgeDobMonth', 'lcAgeDobYear'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const resBox = document.getElementById('lcAgeResultBox');
  const emptyBox = document.getElementById('lcAgeEmptyState');
  if (resBox) resBox.style.display = 'none';
  if (emptyBox) emptyBox.style.display = 'block';
  const dEl = document.getElementById('lcAgeDobDay');
  if (dEl) dEl.focus();
}

function toggleAgeCalcSettingsPanel() {
  const panel = document.getElementById('lcAgeSettingsPanel');
  if (!panel) return;
  const open = panel.style.display === 'none';
  panel.style.display = open ? 'block' : 'none';
  if (open) populateAgeCalcSettingsForm();
}

function populateAgeCalcSettingsForm() {
  const monthOpts = LC_AGE_MONTH_NAMES.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('');
  const cutMSel = document.getElementById('lcAgeSetCutoffMonth');
  const acadMSel = document.getElementById('lcAgeSetAcadMonth');
  if (cutMSel) {
    cutMSel.innerHTML = monthOpts;
    cutMSel.value = String(lcAgeCalcSettings.cutoffMonth || 6);
  }
  if (acadMSel) {
    acadMSel.innerHTML = monthOpts;
    acadMSel.value = String(lcAgeCalcSettings.academicStartMonth || 4);
  }
  const cutD = document.getElementById('lcAgeSetCutoffDay');
  const acadD = document.getElementById('lcAgeSetAcadDay');
  const minY = document.getElementById('lcAgeSetMinYear');
  const lockChk = document.getElementById('lcAgeSetLockedChk');
  if (cutD) cutD.value = String(lcAgeCalcSettings.cutoffDay || 1);
  if (acadD) acadD.value = String(lcAgeCalcSettings.academicStartDay || 11);
  if (minY) minY.value = String(lcAgeCalcSettings.minBirthYear || 2010);
  if (lockChk) lockChk.checked = Boolean(lcAgeCalcSettings.locked);

  renderAgeCalcSettingsGrades();
}

function renderAgeCalcSettingsGrades() {
  const listEl = document.getElementById('lcAgeSetGradesList');
  if (!listEl) return;
  const grades = Array.isArray(lcAgeCalcSettings.grades) ? lcAgeCalcSettings.grades : [];
  listEl.innerHTML = grades.map((g, idx) => `
    <div style="display:flex;align-items:center;gap:6px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:7px;padding:4px 7px;">
      <input type="text" value="${escapeLcHtml(g.grade)}" oninput="lcAgeCalcSettings.grades[${idx}].grade=this.value" placeholder="Grade" style="flex:1.4 1 110px;min-width:0;height:28px;padding:0 7px;border:1px solid #cbd5e1;border-radius:5px;font-size:0.76rem;font-weight:700;background:#fff;">
      <input type="number" min="0" max="25" value="${Number(g.minYears) || 0}" oninput="lcAgeCalcSettings.grades[${idx}].minYears=parseInt(this.value,10)||0" title="Min Years" style="width:54px;height:28px;padding:0 5px;border:1px solid #cbd5e1;border-radius:5px;font-size:0.76rem;font-weight:700;text-align:center;background:#fff;">
      <span style="font-size:0.7rem;font-weight:700;color:#64748b;">y</span>
      <input type="number" min="0" max="11" value="${Number(g.minMonths) || 0}" oninput="lcAgeCalcSettings.grades[${idx}].minMonths=parseInt(this.value,10)||0" title="Min Months" style="width:50px;height:28px;padding:0 5px;border:1px solid #cbd5e1;border-radius:5px;font-size:0.76rem;font-weight:700;text-align:center;background:#fff;">
      <span style="font-size:0.7rem;font-weight:700;color:#64748b;">m</span>
      <button type="button" onclick="removeAgeCalcGradeRow(${idx})" style="padding:2px 7px;min-height:0;border:1px solid #fecaca;border-radius:5px;background:#fef2f2;color:#dc2626;font-size:0.72rem;font-weight:700;cursor:pointer;">&times;</button>
    </div>
  `).join('');
}

function addAgeCalcGradeRow() {
  if (!Array.isArray(lcAgeCalcSettings.grades)) lcAgeCalcSettings.grades = [];
  lcAgeCalcSettings.grades.push({ grade: '', minYears: 0, minMonths: 0 });
  renderAgeCalcSettingsGrades();
}

function removeAgeCalcGradeRow(idx) {
  if (!Array.isArray(lcAgeCalcSettings.grades)) return;
  lcAgeCalcSettings.grades.splice(idx, 1);
  renderAgeCalcSettingsGrades();
}

async function saveAgeCalcSettings() {
  const payload = {
    cutoffMonth: parseInt(document.getElementById('lcAgeSetCutoffMonth')?.value || '6', 10) || 6,
    cutoffDay: parseInt(document.getElementById('lcAgeSetCutoffDay')?.value || '1', 10) || 1,
    academicStartMonth: parseInt(document.getElementById('lcAgeSetAcadMonth')?.value || '4', 10) || 4,
    academicStartDay: parseInt(document.getElementById('lcAgeSetAcadDay')?.value || '11', 10) || 11,
    minBirthYear: parseInt(document.getElementById('lcAgeSetMinYear')?.value || '2010', 10) || 2010,
    locked: Boolean(document.getElementById('lcAgeSetLockedChk')?.checked),
    grades: (lcAgeCalcSettings.grades || []).filter(g => String(g.grade || '').trim())
  };
  try {
    const res = await apiCall('/api/live-classes/age-calculator-settings', 'POST', payload);
    if (res && res.status === 'success' && res.settings) {
      lcAgeCalcSettings = res.settings;
      try { localStorage.setItem(LC_AGE_CALC_STORAGE_KEY, JSON.stringify(lcAgeCalcSettings)); } catch (_) {}
      renderAgeCalculatorHeaderAndMeta();
      populateAgeCalcSettingsForm();
      if (typeof showStatus === 'function') showStatus('Age Calculator settings saved!', 'success');
    } else {
      if (typeof showStatus === 'function') showStatus((res && res.message) || 'Could not save settings.', 'error');
    }
  } catch (err) {
    if (typeof showStatus === 'function') showStatus('Save error: ' + err.message, 'error');
  }
}

async function resetAgeCalcSettingsDefaults() {
  lcAgeCalcSettings = { ...LC_AGE_DEFAULT_SETTINGS, grades: LC_AGE_DEFAULT_SETTINGS.grades.map(g => ({ ...g })) };
  populateAgeCalcSettingsForm();
  await saveAgeCalcSettings();
}

let loginAgeAutoResetTimer = null;
let loginAgeAutoResetTick = null;

function clearLoginAgeAutoReset() {
  if (loginAgeAutoResetTimer) {
    clearTimeout(loginAgeAutoResetTimer);
    loginAgeAutoResetTimer = null;
  }
  if (loginAgeAutoResetTick) {
    clearInterval(loginAgeAutoResetTick);
    loginAgeAutoResetTick = null;
  }
  const h = document.getElementById('loginAgeAutoResetHint');
  if (h) {
    h.style.display = 'none';
    h.textContent = '';
  }
}

function resetLoginAgeCalculator() {
  clearLoginAgeAutoReset();
  ['loginAgeDobDay', 'loginAgeDobMonth', 'loginAgeDobYear'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const resBox = document.getElementById('loginAgeResultBox');
  const emptyBox = document.getElementById('loginAgeEmptyState');
  if (resBox) resBox.style.display = 'none';
  if (emptyBox) emptyBox.style.display = 'block';
  const dEl = document.getElementById('loginAgeDobDay');
  if (dEl) dEl.focus();
}

function scheduleLoginAgeAutoReset() {
  clearLoginAgeAutoReset();
  let remaining = 15;
  const h = document.getElementById('loginAgeAutoResetHint');
  if (h) {
    h.style.display = 'block';
    h.textContent = `Auto-resetting in ${remaining}s...`;
  }
  loginAgeAutoResetTick = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      clearLoginAgeAutoReset();
      return;
    }
    const el = document.getElementById('loginAgeAutoResetHint');
    if (el) el.textContent = `Auto-resetting in ${remaining}s...`;
  }, 1000);
  loginAgeAutoResetTimer = setTimeout(() => {
    resetLoginAgeCalculator();
  }, 15000);
}

function onLoginAgeDobPartInput(el, nextId, maxLen) {
  const ok = sanitizeAgeDobPart(el, maxLen, 'loginAgeResultBox', 'loginAgeEmptyState');
  if (!ok) return;
  if (el.value.length >= maxLen && nextId) {
    const nextEl = document.getElementById(nextId);
    if (nextEl) nextEl.focus();
  }
  const dStr = document.getElementById('loginAgeDobDay')?.value || '';
  const mStr = document.getElementById('loginAgeDobMonth')?.value || '';
  const yStr = document.getElementById('loginAgeDobYear')?.value || '';
  if (dStr.length >= 1 && mStr.length >= 1 && yStr.length === 4) {
    calculateLoginAgePlacement();
  } else {
    clearLoginAgeAutoReset();
    const resBox = document.getElementById('loginAgeResultBox');
    const emptyBox = document.getElementById('loginAgeEmptyState');
    if (resBox) resBox.style.display = 'none';
    if (emptyBox) emptyBox.style.display = 'block';
  }
}

function calculateLoginAgePlacement() {
  const d = parseInt(document.getElementById('loginAgeDobDay')?.value || '', 10);
  const m = parseInt(document.getElementById('loginAgeDobMonth')?.value || '', 10);
  const yStr = document.getElementById('loginAgeDobYear')?.value || '';
  const y = parseInt(yStr, 10);
  const s = getCurrentAcademicSessionDates(lcAgeCalcSettings);
  const minY = Number(lcAgeCalcSettings.minBirthYear) || 2010;
  const resBox = document.getElementById('loginAgeResultBox');
  const emptyBox = document.getElementById('loginAgeEmptyState');

  const showErr = (msg) => {
    if (emptyBox) emptyBox.style.display = 'none';
    if (resBox) {
      resBox.style.display = 'block';
      resBox.style.background = '#fef2f2';
      resBox.style.borderColor = '#fca5a5';
      resBox.innerHTML = `<div style="font-size:0.84rem;font-weight:700;color:#b91c1c;"><i class="fas fa-exclamation-circle"></i> ${escapeLcHtml(msg)}</div>`;
    }
  };

  if (!d || !m || !y || yStr.length < 4) return showErr('Please enter complete Date of Birth (DD / MM / YYYY).');
  if (m < 1 || m > 12) return showErr('Month must be between 1 and 12.');
  if (d < 1 || d > 31) return showErr('Day must be between 1 and 31.');
  if (y < minY || y > s.cutoffYear) return showErr(`Year must be between ${minY} and ${s.cutoffYear}.`);

  const dob = new Date(y, m - 1, d);
  if (dob.getFullYear() !== y || dob.getMonth() !== (m - 1) || dob.getDate() !== d) {
    return showErr('Invalid calendar date. Please check Day and Month.');
  }
  const cutoffDate = new Date(s.cutoffYear, s.cutoffMonth - 1, s.cutoffDay);
  if (dob > cutoffDate) {
    return showErr(`Date of Birth cannot be after cutoff date (${s.cutoffMonthName} ${s.cutoffDay}, ${s.cutoffYear}).`);
  }

  let years = cutoffDate.getFullYear() - dob.getFullYear();
  let months = cutoffDate.getMonth() - dob.getMonth();
  let days = cutoffDate.getDate() - dob.getDate();
  if (days < 0) {
    months -= 1;
    days += new Date(cutoffDate.getFullYear(), cutoffDate.getMonth(), 0).getDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  const totalMonths = years * 12 + months;
  const sortedGrades = [...(lcAgeCalcSettings.grades || [])].sort(
    (a, b) => (a.minYears * 12 + a.minMonths) - (b.minYears * 12 + b.minMonths)
  );
  let matchedGrade = null;
  for (const g of sortedGrades) {
    if (totalMonths >= (Number(g.minYears) * 12 + Number(g.minMonths))) matchedGrade = g;
  }

  const dobFmt = `${String(d).padStart(2, '0')} ${LC_AGE_MONTH_SHORT[m - 1]} ${y}`;
  const cutoffFmt = `${s.cutoffMonthName} ${s.cutoffDay}, ${s.cutoffYear}`;

  if (emptyBox) emptyBox.style.display = 'none';
  if (resBox) {
    resBox.style.display = 'block';
    if (matchedGrade) {
      resBox.style.background = 'linear-gradient(135deg, #ecfdf5, #eff6ff)';
      resBox.style.borderColor = '#86efac';
      resBox.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px;">
          <span style="font-size:0.72rem;font-weight:700;color:#475569;">DOB: <strong>${escapeLcHtml(dobFmt)}</strong></span>
          <span style="font-size:0.72rem;font-weight:700;color:#475569;">As on ${escapeLcHtml(cutoffFmt)}</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px;">
          <div style="background:#ffffff;border:1px solid #c7d2fe;border-radius:10px;padding:6px;text-align:center;">
            <div style="font-size:1.15rem;font-weight:900;color:#4338ca;line-height:1.1;">${years}</div>
            <div style="font-size:0.64rem;font-weight:700;color:#64748b;text-transform:uppercase;">Years</div>
          </div>
          <div style="background:#ffffff;border:1px solid #c7d2fe;border-radius:10px;padding:6px;text-align:center;">
            <div style="font-size:1.15rem;font-weight:900;color:#4338ca;line-height:1.1;">${months}</div>
            <div style="font-size:0.64rem;font-weight:700;color:#64748b;text-transform:uppercase;">Months</div>
          </div>
          <div style="background:#ffffff;border:1px solid #c7d2fe;border-radius:10px;padding:6px;text-align:center;">
            <div style="font-size:1.15rem;font-weight:900;color:#4338ca;line-height:1.1;">${days}</div>
            <div style="font-size:0.64rem;font-weight:700;color:#64748b;text-transform:uppercase;">Days</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:9px 11px;background:#ffffff;border:1.5px solid #86efac;border-radius:10px;">
          <div style="display:flex;align-items:center;gap:8px;">
            ${getAgeCartoonMascotSvg(48)}
            <div>
              <div style="font-size:0.68rem;font-weight:700;color:#64748b;text-transform:uppercase;">Eligible Grade Placement</div>
              <div style="font-size:1.22rem;font-weight:900;color:#15803d;">${escapeLcHtml(matchedGrade.grade)}</div>
            </div>
          </div>
          <span style="background:#dcfce7;color:#166534;padding:4px 10px;border-radius:999px;font-size:0.72rem;font-weight:800;">Min: ${matchedGrade.minYears}y ${matchedGrade.minMonths}m</span>
        </div>
      `;
    } else {
      const firstG = sortedGrades[0];
      resBox.style.background = '#fff7ed';
      resBox.style.borderColor = '#fdba74';
      resBox.innerHTML = `
        <div style="font-size:0.9rem;font-weight:800;color:#0f172a;margin-bottom:4px;">
          Exact Age: <span style="color:#c2410c;">${years} Years, ${months} Months, ${days} Days</span>
        </div>
        <div style="font-size:0.8rem;font-weight:700;color:#9a3412;">
          Below minimum age for ${escapeLcHtml(firstG ? firstG.grade : 'Nursery')} (${firstG ? `${firstG.minYears}y ${firstG.minMonths}m` : '2y 10m'}).
        </div>
      `;
    }
    try {
      const yEl = document.getElementById('loginAgeDobYear');
      if (yEl && document.activeElement === yEl) yEl.blur();
      resBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (_) {}
  }
}

async function openLoginAgeCalculatorModal() {
  try {
    const res = await fetch('/api/public/age-calculator-settings');
    const json = await res.json();
    if (json && json.status === 'success' && json.settings) {
      lcAgeCalcSettings = json.settings;
    }
  } catch (_) {}

  const existing = document.getElementById('loginAgeCalcModal');
  if (existing) existing.remove();

  const s = getCurrentAcademicSessionDates(lcAgeCalcSettings);
  const minY = Number(lcAgeCalcSettings.minBirthYear) || 2010;

  const modal = document.createElement('div');
  modal.id = 'loginAgeCalcModal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.style.cssText = 'position:fixed;inset:0;z-index:10500;background:rgba(15,23,42,0.58);backdrop-filter:blur(4px);display:flex;align-items:flex-start;justify-content:center;padding:12px;overflow-y:auto;-webkit-overflow-scrolling:touch;';

  modal.innerHTML = `
    <div style="width:100%;max-width:460px;margin:auto 0;max-height:calc(100dvh - 24px);display:flex;flex-direction:column;background:#ffffff;border-radius:16px;box-shadow:0 24px 60px rgba(15,23,42,0.32);border:1px solid #cbd5e1;overflow:hidden;animation:fadeIn 0.25s ease;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 16px;background:linear-gradient(135deg,#1e3a8a,#4f46e5);color:#ffffff;flex-shrink:0;">
        <div style="display:flex;align-items:center;gap:8px;min-width:0;">
          <i class="fas fa-birthday-cake"></i>
          <div style="min-width:0;">
            <div style="font-size:0.94rem;font-weight:800;">Age Calculator</div>
            <div style="font-size:0.7rem;opacity:0.92;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">AY ${escapeLcHtml(s.acadLabel)} &bull; Cutoff: ${escapeLcHtml(s.cutoffMonthName)} ${s.cutoffDay}, ${s.cutoffYear}</div>
          </div>
        </div>
        <button type="button" id="loginAgeCloseBtn" class="lc-inline-btn" aria-label="Close" style="width:30px!important;height:30px;min-height:0;padding:0;flex:0 0 auto;background:rgba(255,255,255,0.18);border:none;color:#ffffff;border-radius:999px;font-size:1.05rem;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;">&times;</button>
      </div>
      <div style="padding:12px 14px;overflow-y:auto;flex:1;">
        <div style="background:#fef9c3;border:1px solid #fde047;border-radius:8px;padding:5px 8px;font-size:0.72rem;font-weight:700;color:#713f12;margin-bottom:10px;text-align:center;">
          &#128197; Session: ${escapeLcHtml(s.startMonthName)} ${s.startDay}, ${s.startYear} &ndash; ${escapeLcHtml(s.endMonthName)} ${s.endDay}, ${s.endActualYear}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
          <span style="font-size:0.7rem;font-weight:800;color:#334155;text-transform:uppercase;white-space:nowrap;">Date of Birth (DD/MM/YYYY)</span>
          <button type="button" onclick="resetLoginAgeCalculator()" class="lc-inline-btn" style="width:auto!important;flex:0 0 auto;padding:3px 10px;min-height:0;border:1px solid #cbd5e1;border-radius:999px;background:#f8fafc;color:#64748b;font-size:0.68rem;font-weight:700;cursor:pointer;">&times; Clear</button>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1.25fr;gap:6px;padding:8px 12px;border:1.5px solid #cbd5e1;border-radius:12px;background:#f8fafc;margin-bottom:6px;">
          <div style="text-align:center;">
            <div style="font-size:0.62rem;font-weight:800;color:#64748b;">DD</div>
            <input type="text" id="loginAgeDobDay" inputmode="numeric" maxlength="2" placeholder="DD" oninput="onLoginAgeDobPartInput(this, 'loginAgeDobMonth', 2)" style="width:100%;border:none;outline:none;text-align:center;font-size:1.08rem;font-weight:800;color:#0f172a;background:transparent;">
          </div>
          <div style="text-align:center;border-left:1px solid #e2e8f0;border-right:1px solid #e2e8f0;">
            <div style="font-size:0.62rem;font-weight:800;color:#64748b;">MM</div>
            <input type="text" id="loginAgeDobMonth" inputmode="numeric" maxlength="2" placeholder="MM" oninput="onLoginAgeDobPartInput(this, 'loginAgeDobYear', 2)" style="width:100%;border:none;outline:none;text-align:center;font-size:1.08rem;font-weight:800;color:#0f172a;background:transparent;">
          </div>
          <div style="text-align:center;">
            <div style="font-size:0.62rem;font-weight:800;color:#64748b;">YYYY</div>
            <input type="text" id="loginAgeDobYear" inputmode="numeric" maxlength="4" placeholder="YYYY" oninput="onLoginAgeDobPartInput(this, null, 4)" style="width:100%;border:none;outline:none;text-align:center;font-size:1.08rem;font-weight:800;color:#0f172a;background:transparent;">
          </div>
        </div>
        <div style="font-size:0.68rem;color:#64748b;margin-bottom:8px;text-align:center;">Valid year range: ${minY} to ${s.cutoffYear} &bull; Auto-calculates on entry</div>
        <div id="loginAgeAutoResetHint" style="display:none;font-size:0.7rem;font-weight:800;color:#4f46e5;margin-bottom:6px;text-align:center;"></div>
        <div id="loginAgeEmptyState" style="display:none;"></div>
        <div id="loginAgeResultBox" style="display:none;padding:10px 12px;border-radius:12px;background:linear-gradient(135deg,#ecfdf5,#eff6ff);border:1.5px solid #86efac;"></div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
  const close = () => {
    clearLoginAgeAutoReset();
    if (modal.parentNode) modal.remove();
  };
  document.getElementById('loginAgeCloseBtn').onclick = close;
  modal.onclick = (e) => { if (e.target === modal) close(); };
  setTimeout(() => {
    const dEl = document.getElementById('loginAgeDobDay');
    if (dEl) dEl.focus();
  }, 50);
}
