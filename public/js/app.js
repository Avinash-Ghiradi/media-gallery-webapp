// Global state variables
let selectedFiles = [];
let schoolLogo = null;
let logoLoaded = false;
let recentFoldersData = [];
let recentBadgeCount = 0;
window.folderLinksData = null;
let watermarkEnabled = true;
let eventsForDeletion = [];
let currentWhatsAppData = null;
let currentDeletion = {
  type: '', // 'event' or 'class'
  eventName: '',
  className: '',
  eventIndex: -1,
  classIndex: -1
};
let currentUserAssignedClass = '';
let currentUserProfile = { username: '', fullName: '', assignedClass: '', details: '', photoUrl: '' };
let myProfilePendingPhoto = '';
let deferredInstallPrompt = null;

// Register Service Worker & handle PWA install prompt
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('Service worker registration failed:', err);
    });
  });
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const installBtn = document.getElementById('installAppBtn');
  if (installBtn) installBtn.style.display = 'inline-flex';
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  const installBtn = document.getElementById('installAppBtn');
  if (installBtn) installBtn.style.display = 'none';
});

async function installPWA() {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  const { outcome } = await deferredInstallPrompt.userChoice;
  if (outcome === 'accepted') {
    deferredInstallPrompt = null;
    const installBtn = document.getElementById('installAppBtn');
    if (installBtn) installBtn.style.display = 'none';
  }
}

// Helper for API fetch calls
async function apiCall(endpoint, method = 'GET', data = null) {
  const options = {
    method: method,
    headers: {
      'Content-Type': 'application/json'
    }
  };
  if (data) {
    options.body = JSON.stringify(data);
  }

  const response = await fetch(endpoint, options);
  if (!response.ok) {
    let errorMsg = `Server error (${response.status})`;
    try {
      const errJson = await response.json();
      if (errJson && errJson.message) errorMsg = errJson.message;
    } catch (e) {}
    throw new Error(errorMsg);
  }
  return await response.json();
}

// Initialize application on DOM load
document.addEventListener('DOMContentLoaded', function() {
  console.log('DOM loaded, initializing application...');

  document.getElementById('loginOverlay').style.display = 'flex';
  document.getElementById('mainApp').style.display = 'none';

  checkAuthentication();

  document.getElementById('dropArea').addEventListener('click', function() {
    document.getElementById('fileInput').click();
  });

  preloadSchoolLogo();
  loadAppBranding();
  enhanceAllDateInputsDMY();

  document.getElementById('password').addEventListener('keypress', function(event) {
    if (event.key === 'Enter') {
      login();
    }
  });
});

// Universal DD/MM/YYYY display wrapper for every <input type="date"> across all devices/locales
function formatIsoToDmyDisplay(iso) {
  const m = String(iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

function enhanceAllDateInputsDMY() {
  const nativeDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  document.querySelectorAll('input[type="date"]').forEach((inp) => {
    if (inp.dataset.dmyWrapped === '1') return;
    inp.dataset.dmyWrapped = '1';

    const wrap = document.createElement('div');
    wrap.className = 'dmy-date-wrap';
    if (inp.style.flex) wrap.style.flex = inp.style.flex;
    if (inp.style.minWidth) wrap.style.minWidth = inp.style.minWidth;
    if (inp.style.width === 'auto') wrap.style.width = 'auto';
    if (inp.id === 'lcAttDate') {
      wrap.classList.add('dmy-compact');
      wrap.style.minWidth = '115px';
    } else if (inp.id === 'hwTrackerDate') {
      wrap.classList.add('dmy-compact');
      wrap.style.minWidth = '135px';
    }

    const disp = document.createElement('span');
    disp.className = 'dmy-date-display';

    inp.parentNode.insertBefore(wrap, inp);
    wrap.appendChild(inp);
    wrap.appendChild(disp);

    const syncDisplay = () => {
      const val = nativeDesc && nativeDesc.get ? nativeDesc.get.call(inp) : inp.value;
      const formatted = formatIsoToDmyDisplay(val);
      disp.textContent = formatted || 'DD/MM/YYYY';
      disp.classList.toggle('is-empty', !formatted);
    };

    if (nativeDesc && nativeDesc.get && nativeDesc.set) {
      Object.defineProperty(inp, 'value', {
        configurable: true,
        get() { return nativeDesc.get.call(this); },
        set(v) {
          nativeDesc.set.call(this, v);
          syncDisplay();
        }
      });
    }

    inp.addEventListener('input', syncDisplay);
    inp.addEventListener('change', syncDisplay);
    inp.addEventListener('click', () => {
      if (typeof inp.showPicker === 'function') {
        try { inp.showPicker(); } catch (e) {}
      }
    });
    syncDisplay();
  });
}

// Tab switching
let lastGalleryTab = 'upload';

function switchAppSection(section) {
  if (section !== 'liveClasses') {
    if (typeof clearLiveViewAutoFullscreen === 'function') clearLiveViewAutoFullscreen();
    if (document.body.classList.contains('lc-fullscreen-mode') && typeof setLiveClassesFullscreen === 'function') {
      setLiveClassesFullscreen(false);
    }
  }
  const galBtn = document.getElementById('sectionBtnGallery');
  const hwBtn = document.getElementById('sectionBtnHomework');
  const lcBtn = document.getElementById('sectionBtnLiveClasses');
  const exBtn = document.getElementById('sectionBtnExamination');
  const compBtn = document.getElementById('sectionBtnCompetitions');
  const dsBtn = document.getElementById('sectionBtnDeviceSync');
  if (dsBtn) dsBtn.classList.remove('active');
  const noticeBtn = document.getElementById('sectionBtnNotice');
  if (noticeBtn) noticeBtn.classList.remove('active');
  const subNav = document.getElementById('gallerySubNav');
  const hwSubNav = document.getElementById('homeworkSubNav');
  const lcSubNav = document.getElementById('liveClassesSubNav');
  const exSubNav = document.getElementById('examinationSubNav');
  const compSubNav = document.getElementById('competitionsSubNav');
  const noticeSubNav = document.getElementById('noticeSubNav');

  if (section === 'homework') {
    if (galBtn) galBtn.classList.remove('active');
    if (lcBtn) lcBtn.classList.remove('active');
    if (exBtn) exBtn.classList.remove('active');
    if (compBtn) compBtn.classList.remove('active');
    if (hwBtn) hwBtn.classList.add('active');
    if (subNav) subNav.style.display = 'none';
    if (hwSubNav) hwSubNav.style.display = '';
    if (lcSubNav) lcSubNav.style.display = 'none';
    if (exSubNav) exSubNav.style.display = 'none';
    if (compSubNav) compSubNav.style.display = 'none';
    if (noticeSubNav) noticeSubNav.style.display = 'none';
    switchTab('homework');
  } else if (section === 'liveClasses') {
    if (galBtn) galBtn.classList.remove('active');
    if (hwBtn) hwBtn.classList.remove('active');
    if (exBtn) exBtn.classList.remove('active');
    if (compBtn) compBtn.classList.remove('active');
    if (lcBtn) lcBtn.classList.add('active');
    if (subNav) subNav.style.display = 'none';
    if (hwSubNav) hwSubNav.style.display = 'none';
    if (lcSubNav) lcSubNav.style.display = '';
    if (exSubNav) exSubNav.style.display = 'none';
    if (compSubNav) compSubNav.style.display = 'none';
    if (noticeSubNav) noticeSubNav.style.display = 'none';
    switchTab('liveClasses');
  } else if (section === 'examination') {
    if (galBtn) galBtn.classList.remove('active');
    if (hwBtn) hwBtn.classList.remove('active');
    if (lcBtn) lcBtn.classList.remove('active');
    if (compBtn) compBtn.classList.remove('active');
    if (exBtn) exBtn.classList.add('active');
    if (subNav) subNav.style.display = 'none';
    if (hwSubNav) hwSubNav.style.display = 'none';
    if (lcSubNav) lcSubNav.style.display = 'none';
    if (exSubNav) exSubNav.style.display = '';
    if (compSubNav) compSubNav.style.display = 'none';
    if (noticeSubNav) noticeSubNav.style.display = 'none';
    switchTab('examination');
  } else if (section === 'competitions') {
    if (galBtn) galBtn.classList.remove('active');
    if (hwBtn) hwBtn.classList.remove('active');
    if (lcBtn) lcBtn.classList.remove('active');
    if (exBtn) exBtn.classList.remove('active');
    if (compBtn) compBtn.classList.add('active');
    if (subNav) subNav.style.display = 'none';
    if (hwSubNav) hwSubNav.style.display = 'none';
    if (lcSubNav) lcSubNav.style.display = 'none';
    if (exSubNav) exSubNav.style.display = 'none';
    if (compSubNav) compSubNav.style.display = '';
    if (noticeSubNav) noticeSubNav.style.display = 'none';
    switchTab('competitions');
  } else if (section === 'deviceSync') {
    if (galBtn) galBtn.classList.remove('active');
    if (hwBtn) hwBtn.classList.remove('active');
    if (lcBtn) lcBtn.classList.remove('active');
    if (exBtn) exBtn.classList.remove('active');
    if (compBtn) compBtn.classList.remove('active');
    if (dsBtn) dsBtn.classList.add('active');
    if (subNav) subNav.style.display = 'none';
    if (hwSubNav) hwSubNav.style.display = 'none';
    if (lcSubNav) lcSubNav.style.display = 'none';
    if (exSubNav) exSubNav.style.display = 'none';
    if (compSubNav) compSubNav.style.display = 'none';
    if (noticeSubNav) noticeSubNav.style.display = 'none';
    switchTab('deviceSync');
  } else if (section === 'notice') {
    if (galBtn) galBtn.classList.remove('active');
    if (hwBtn) hwBtn.classList.remove('active');
    if (lcBtn) lcBtn.classList.remove('active');
    if (exBtn) exBtn.classList.remove('active');
    if (compBtn) compBtn.classList.remove('active');
    if (dsBtn) dsBtn.classList.remove('active');
    if (noticeBtn) noticeBtn.classList.add('active');
    if (subNav) subNav.style.display = 'none';
    if (hwSubNav) hwSubNav.style.display = 'none';
    if (lcSubNav) lcSubNav.style.display = 'none';
    if (exSubNav) exSubNav.style.display = 'none';
    if (compSubNav) compSubNav.style.display = 'none';
    if (noticeSubNav) noticeSubNav.style.display = '';
    switchTab('notice');
  } else {
    if (hwBtn) hwBtn.classList.remove('active');
    if (lcBtn) lcBtn.classList.remove('active');
    if (exBtn) exBtn.classList.remove('active');
    if (compBtn) compBtn.classList.remove('active');
    if (galBtn) galBtn.classList.add('active');
    if (subNav) subNav.style.display = '';
    if (hwSubNav) hwSubNav.style.display = 'none';
    if (lcSubNav) lcSubNav.style.display = 'none';
    if (exSubNav) exSubNav.style.display = 'none';
    if (compSubNav) compSubNav.style.display = 'none';
    if (noticeSubNav) noticeSubNav.style.display = 'none';
    switchTab(lastGalleryTab || 'upload');
  }
}

function switchTab(tabName) {
  const galBtn = document.getElementById('sectionBtnGallery');
  const hwBtn = document.getElementById('sectionBtnHomework');
  const lcBtn = document.getElementById('sectionBtnLiveClasses');
  const exBtn = document.getElementById('sectionBtnExamination');
  const compBtn = document.getElementById('sectionBtnCompetitions');
  const dsBtn = document.getElementById('sectionBtnDeviceSync');
  if (dsBtn) dsBtn.classList.remove('active');
  const noticeBtn = document.getElementById('sectionBtnNotice');
  if (noticeBtn) noticeBtn.classList.remove('active');
  const subNav = document.getElementById('gallerySubNav');
  const hwSubNav = document.getElementById('homeworkSubNav');
  const lcSubNav = document.getElementById('liveClassesSubNav');
  const exSubNav = document.getElementById('examinationSubNav');
  const compSubNav = document.getElementById('competitionsSubNav');
  const noticeSubNav = document.getElementById('noticeSubNav');

  if (tabName === 'homework') {
    if (galBtn) galBtn.classList.remove('active');
    if (lcBtn) lcBtn.classList.remove('active');
    if (exBtn) exBtn.classList.remove('active');
    if (compBtn) compBtn.classList.remove('active');
    if (hwBtn) hwBtn.classList.add('active');
    if (subNav) subNav.style.display = 'none';
    if (hwSubNav) hwSubNav.style.display = '';
    if (lcSubNav) lcSubNav.style.display = 'none';
    if (exSubNav) exSubNav.style.display = 'none';
    if (compSubNav) compSubNav.style.display = 'none';
    if (noticeSubNav) noticeSubNav.style.display = 'none';
  } else if (tabName === 'liveClasses') {
    if (galBtn) galBtn.classList.remove('active');
    if (hwBtn) hwBtn.classList.remove('active');
    if (exBtn) exBtn.classList.remove('active');
    if (compBtn) compBtn.classList.remove('active');
    if (lcBtn) lcBtn.classList.add('active');
    if (subNav) subNav.style.display = 'none';
    if (hwSubNav) hwSubNav.style.display = 'none';
    if (lcSubNav) lcSubNav.style.display = '';
    if (exSubNav) exSubNav.style.display = 'none';
    if (compSubNav) compSubNav.style.display = 'none';
    if (noticeSubNav) noticeSubNav.style.display = 'none';
  } else if (tabName === 'examination') {
    if (galBtn) galBtn.classList.remove('active');
    if (hwBtn) hwBtn.classList.remove('active');
    if (lcBtn) lcBtn.classList.remove('active');
    if (compBtn) compBtn.classList.remove('active');
    if (exBtn) exBtn.classList.add('active');
    if (subNav) subNav.style.display = 'none';
    if (hwSubNav) hwSubNav.style.display = 'none';
    if (lcSubNav) lcSubNav.style.display = 'none';
    if (exSubNav) exSubNav.style.display = '';
    if (compSubNav) compSubNav.style.display = 'none';
    if (noticeSubNav) noticeSubNav.style.display = 'none';
  } else if (tabName === 'competitions') {
    if (galBtn) galBtn.classList.remove('active');
    if (hwBtn) hwBtn.classList.remove('active');
    if (lcBtn) lcBtn.classList.remove('active');
    if (exBtn) exBtn.classList.remove('active');
    if (compBtn) compBtn.classList.add('active');
    if (subNav) subNav.style.display = 'none';
    if (hwSubNav) hwSubNav.style.display = 'none';
    if (lcSubNav) lcSubNav.style.display = 'none';
    if (exSubNav) exSubNav.style.display = 'none';
    if (compSubNav) compSubNav.style.display = '';
    if (noticeSubNav) noticeSubNav.style.display = 'none';
  } else if (tabName === 'deviceSync') {
    if (galBtn) galBtn.classList.remove('active');
    if (hwBtn) hwBtn.classList.remove('active');
    if (lcBtn) lcBtn.classList.remove('active');
    if (exBtn) exBtn.classList.remove('active');
    if (compBtn) compBtn.classList.remove('active');
    if (dsBtn) dsBtn.classList.add('active');
    if (subNav) subNav.style.display = 'none';
    if (hwSubNav) hwSubNav.style.display = 'none';
    if (lcSubNav) lcSubNav.style.display = 'none';
    if (exSubNav) exSubNav.style.display = 'none';
    if (compSubNav) compSubNav.style.display = 'none';
    if (noticeSubNav) noticeSubNav.style.display = 'none';
  } else if (tabName === 'notice') {
    if (galBtn) galBtn.classList.remove('active');
    if (hwBtn) hwBtn.classList.remove('active');
    if (lcBtn) lcBtn.classList.remove('active');
    if (exBtn) exBtn.classList.remove('active');
    if (compBtn) compBtn.classList.remove('active');
    if (dsBtn) dsBtn.classList.remove('active');
    if (noticeBtn) noticeBtn.classList.add('active');
    if (subNav) subNav.style.display = 'none';
    if (hwSubNav) hwSubNav.style.display = 'none';
    if (lcSubNav) lcSubNav.style.display = 'none';
    if (exSubNav) exSubNav.style.display = 'none';
    if (compSubNav) compSubNav.style.display = 'none';
    if (noticeSubNav) noticeSubNav.style.display = '';
  } else {
    lastGalleryTab = tabName;
    if (hwBtn) hwBtn.classList.remove('active');
    if (lcBtn) lcBtn.classList.remove('active');
    if (exBtn) exBtn.classList.remove('active');
    if (compBtn) compBtn.classList.remove('active');
    if (galBtn) galBtn.classList.add('active');
    if (subNav) subNav.style.display = '';
    if (hwSubNav) hwSubNav.style.display = 'none';
    if (lcSubNav) lcSubNav.style.display = 'none';
    if (exSubNav) exSubNav.style.display = 'none';
    if (compSubNav) compSubNav.style.display = 'none';
    if (noticeSubNav) noticeSubNav.style.display = 'none';
  }

  document.querySelectorAll('#gallerySubNav .tab-button').forEach(button => {
    button.classList.remove('active');
  });

  const activeButton = document.querySelector(`#gallerySubNav .tab-button[onclick*="${tabName}"]`);
  if (activeButton) {
    activeButton.classList.add('active');
  }

  document.querySelectorAll('.tab-content').forEach(content => {
    content.classList.remove('active');
  });
  const stuView = document.getElementById('qpgStudentsModal');
  if (stuView) stuView.style.display = 'none';
  const compSaveBtn = document.getElementById('compSaveBulkBtn');
  if (compSaveBtn) {
    compSaveBtn.style.display = (tabName === 'competitions' && typeof compActiveView !== 'undefined' && compActiveView === 'entry') ? 'inline-flex' : 'none';
  }

  const activeTab = document.getElementById(tabName + 'Tab');
  if (activeTab) {
    activeTab.classList.add('active');
  }

  if (tabName === 'folders') {
    const folderSelect = document.getElementById('folderEventSelect');
    if (folderSelect && (folderSelect.options.length <= 2 || folderSelect.options[0].textContent.includes('Error'))) {
      initializeFolderView();
    }
    loadFolderLinks();
  } else if (tabName === 'album') {
    loadAlbumMedia(false);
  } else if (tabName === 'recent') {
    loadRecentFolders();
    recentBadgeCount = 0;
    updateRecentBadge();
  } else if (tabName === 'whatsapp') {
    initializeWhatsAppTab();
  } else if (tabName === 'homework') {
    if (typeof initializeHomeworkTab === 'function') {
      initializeHomeworkTab();
    }
  } else if (tabName === 'liveClasses') {
    if (typeof initializeLiveClassesTab === 'function') {
      initializeLiveClassesTab();
    }
  } else if (tabName === 'examination') {
    if (typeof initializeExaminationTab === 'function') {
      initializeExaminationTab();
    }
  } else if (tabName === 'competitions') {
    if (typeof initializeCompetitionsTab === 'function') {
      initializeCompetitionsTab();
    }
  } else if (tabName === 'deviceSync') {
    if (typeof initializeDeviceSyncTab === 'function') {
      initializeDeviceSyncTab();
    }
  } else if (tabName === 'notice') {
    if (typeof initializeNoticeTab === 'function') {
      initializeNoticeTab();
    }
  } else if (tabName === 'delete') {
    loadEventsForDeletion();
  } else if (tabName === 'users') {
    loadUsersForAdmin();
  }
}

async function checkAuthentication() {
  console.log('Checking authentication...');
  try {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('kiosk') === '1' || sp.get('live') === '1') {
      openPublicLiveView();
      return;
    }
  } catch (e) {}
  try {
    const authStatus = await apiCall('/api/auth/status');
    if (authStatus && authStatus.isAuthenticated) {
      showMainApp(
        authStatus.username,
        authStatus.googleConfigured,
        authStatus.assignedClass || '',
        authStatus.photoUrl || '',
        authStatus.fullName || '',
        !!authStatus.mustChangePassword,
        authStatus.details || '',
        !!authStatus.secretChatAllowed
      );
    } else {
      showLogin();
    }
  } catch (error) {
    console.error('Auth check failed:', error);
    showLogin();
  }
}

function openPublicLiveView() {
  window._isPublicLiveView = true;
  window._isLiveViewOnly = true;
  const loginEl = document.getElementById('loginOverlay');
  const mainEl = document.getElementById('mainApp');
  if (loginEl) loginEl.style.display = 'none';
  if (mainEl) mainEl.style.display = 'block';

  ['sectionBtnGallery', 'sectionBtnHomework', 'sectionBtnExamination', 'usersNavBtn', 'liveClassesSubNav'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });

  switchAppSection('liveClasses');
  if (typeof initRealtimeLiveSync === 'function') initRealtimeLiveSync();
  setTimeout(() => {
    if (typeof switchLiveClassesView === 'function') switchLiveClassesView('live');
    if (typeof setLiveClassesFullscreen === 'function') setLiveClassesFullscreen(true);
  }, 100);
}

function exitPublicLiveViewToLogin() {
  window._isPublicLiveView = false;
  window._isLiveViewOnly = false;
  if (typeof clearLiveViewAutoFullscreen === 'function') clearLiveViewAutoFullscreen();
  document.body.classList.remove('lc-fullscreen-mode');
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  } catch (e) {}
  showLogin();
}

function showLogin() {
  currentUserAssignedClass = '';
  document.getElementById('mainApp').style.display = 'none';
  document.getElementById('loginOverlay').style.display = 'flex';
  const pwEl = document.getElementById('password');
  if (pwEl) pwEl.value = '';
  const statusMessage = document.getElementById('loginStatusMessage');
  if (statusMessage) statusMessage.style.display = 'none';
  if (typeof refreshLoginModeUI === 'function') {
    refreshLoginModeUI();
  } else if (typeof refreshLoginDeviceLockButton === 'function') {
    refreshLoginDeviceLockButton();
  }
}

function applyAssignedClassLock() {
  const classSelect = document.getElementById('className');
  const newClassInput = document.getElementById('newClassName');
  const badge = document.getElementById('assignedClassBadge');
  if (!classSelect) return;

  if (currentUserAssignedClass) {
    let hasOption = Array.from(classSelect.options).some(opt => opt.value === currentUserAssignedClass);
    if (!hasOption) {
      const option = document.createElement('option');
      option.value = currentUserAssignedClass;
      option.textContent = currentUserAssignedClass;
      classSelect.appendChild(option);
    }
    classSelect.value = currentUserAssignedClass;
    classSelect.disabled = true;
    if (newClassInput) {
      newClassInput.style.display = 'none';
      newClassInput.value = '';
    }
    if (badge) {
      badge.textContent = `Auto: ${currentUserAssignedClass}`;
      badge.style.display = 'inline-block';
    }
  } else {
    classSelect.disabled = false;
    if (badge) badge.style.display = 'none';
  }
}

function getTimeBasedGreetingInfo(date = new Date()) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) {
    return {
      greeting: 'Good Morning',
      emoji: '🌅',
      icon: 'fas fa-sun',
      theme: 'morning',
      bodyLine1: 'Welcome to Success School, Indi. Wishing you a positive, productive and successful day ahead.',
      bodyLine2: "Let's inspire, educate and make a difference! 🌟",
      signature: '— Management'
    };
  }
  if (hour >= 12 && hour < 17) {
    return {
      greeting: 'Good Afternoon',
      emoji: '☀️',
      icon: 'fas fa-sun',
      theme: 'afternoon',
      bodyLine1: 'Hope your day is going well. Your dedication, commitment and efforts are truly valued.',
      bodyLine2: 'Keep up the good work!',
      signature: '— Management'
    };
  }
  return {
    greeting: 'Good Evening',
    emoji: '🌙',
    icon: 'fas fa-moon',
    theme: 'evening',
    bodyLine1: 'Thank you for your valuable contributions and sincere efforts. Take some time to relax and recharge.',
    bodyLine2: 'Wishing you a peaceful evening!',
    signature: '— Management'
  };
}

function updateHeaderUserGreeting(displayName, assignedClass = '') {
  const userNameEl = document.getElementById('user-name');
  if (!userNameEl) return;
  const { greeting } = getTimeBasedGreetingInfo();
  const classNote = assignedClass ? ` (${assignedClass})` : '';
  userNameEl.textContent = `${greeting}, ${displayName}${classNote}`;
}

function showLoginGreetingToast(displayName, photoUrl = '', assignedClass = '') {
  const existing = document.querySelector('.welcome-splash-overlay');
  if (existing) existing.remove();

  const now = new Date();
  const { greeting, emoji, icon, theme, bodyLine1, bodyLine2, signature } = getTimeBasedGreetingInfo(now);
  const dateText = now.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
  const timeText = now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });

  const overlay = document.createElement('div');
  overlay.className = `welcome-splash-overlay greeting-theme-${theme}`;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', `${greeting}, Welcome back ${displayName}!`);

  const orb1 = document.createElement('div');
  orb1.className = 'welcome-splash-orb welcome-splash-orb-1';
  const orb2 = document.createElement('div');
  orb2.className = 'welcome-splash-orb welcome-splash-orb-2';
  overlay.appendChild(orb1);
  overlay.appendChild(orb2);

  const card = document.createElement('div');
  card.className = 'welcome-splash-card';

  const mediaWrap = document.createElement('div');
  mediaWrap.className = 'welcome-splash-media';
  const schoolLogoEl = document.getElementById('appLogoAdminImg') || document.getElementById('school-logo');
  const fallbackLogo = (schoolLogoEl && schoolLogoEl.src) || '';
  const avatarSrc = photoUrl || fallbackLogo;
  if (avatarSrc) {
    const avatarWrap = document.createElement('div');
    avatarWrap.className = 'welcome-splash-avatar-ring';
    const img = document.createElement('img');
    img.src = avatarSrc;
    img.alt = displayName;
    img.className = 'welcome-splash-avatar-img';
    if (!photoUrl) img.style.objectFit = 'contain';
    avatarWrap.appendChild(img);

    const badge = document.createElement('div');
    badge.className = 'welcome-splash-badge-icon';
    const badgeI = document.createElement('i');
    badgeI.className = icon;
    badge.appendChild(badgeI);
    avatarWrap.appendChild(badge);
    mediaWrap.appendChild(avatarWrap);
  } else {
    const iconBox = document.createElement('div');
    iconBox.className = 'welcome-splash-icon-box';
    const iconEl = document.createElement('i');
    iconEl.className = icon;
    iconBox.appendChild(iconEl);
    mediaWrap.appendChild(iconBox);
  }

  const metaRow = document.createElement('div');
  metaRow.className = 'welcome-splash-meta-row';
  const kickerEl = document.createElement('span');
  kickerEl.className = 'welcome-splash-kicker';
  kickerEl.textContent = `${emoji} ${greeting}`;
  const timeEl = document.createElement('span');
  timeEl.className = 'welcome-splash-time';
  timeEl.textContent = `${dateText} • ${timeText}`;
  metaRow.appendChild(kickerEl);
  metaRow.appendChild(timeEl);

  const nameEl = document.createElement('h2');
  nameEl.className = 'welcome-splash-name';
  const nameLabelSpan = document.createElement('span');
  nameLabelSpan.style.cssText = 'display:block;font-size:0.88rem;font-weight:600;color:#64748b;margin-bottom:4px;';
  nameLabelSpan.textContent = 'Welcome back,';
  const nameValueSpan = document.createElement('span');
  nameValueSpan.style.display = 'block';
  nameValueSpan.textContent = displayName;
  nameEl.appendChild(nameLabelSpan);
  nameEl.appendChild(nameValueSpan);

  const messageBox = document.createElement('div');
  messageBox.className = 'welcome-splash-message-box';
  const line1El = document.createElement('p');
  line1El.className = 'welcome-splash-subtitle';
  line1El.textContent = bodyLine1;
  const line2El = document.createElement('p');
  line2El.className = 'welcome-splash-highlight';
  line2El.textContent = bodyLine2;
  const sigEl = document.createElement('div');
  sigEl.className = 'welcome-splash-signature';
  sigEl.textContent = signature;
  messageBox.appendChild(line1El);
  messageBox.appendChild(line2El);
  messageBox.appendChild(sigEl);

  card.appendChild(mediaWrap);
  card.appendChild(metaRow);
  card.appendChild(nameEl);

  if (assignedClass) {
    const classPill = document.createElement('div');
    classPill.className = 'welcome-splash-class-pill';
    classPill.textContent = `Class: ${assignedClass}`;
    card.appendChild(classPill);
  }

  card.appendChild(messageBox);

  const continueBtn = document.createElement('button');
  continueBtn.type = 'button';
  continueBtn.className = 'welcome-splash-btn';
  continueBtn.innerHTML = '<span>Continue</span><i class="fas fa-arrow-right"></i>';

  const progressTrack = document.createElement('div');
  progressTrack.className = 'welcome-splash-progress-track';
  const progressBar = document.createElement('div');
  progressBar.className = 'welcome-splash-progress-bar';
  progressTrack.appendChild(progressBar);

  card.appendChild(continueBtn);
  card.appendChild(progressTrack);
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  const activeNoticesPromise = apiCall('/api/notices/active').catch(() => null);

  let dismissed = false;
  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    overlay.classList.add('hide');
    setTimeout(() => {
      if (overlay.parentNode) overlay.remove();
      activeNoticesPromise.then((res) => {
        if (res && res.status === 'success' && Array.isArray(res.notices) && res.notices.length > 0) {
          showActiveNoticesAfterWelcomeModal(res.notices);
        }
      }).catch(() => {});
    }, 360);
  };

  continueBtn.onclick = (e) => {
    e.stopPropagation();
    dismiss();
  };
  overlay.onclick = (e) => {
    if (e.target === overlay) dismiss();
  };

  setTimeout(dismiss, 5500);
}

function showActiveNoticesAfterWelcomeModal(notices) {
  if (!Array.isArray(notices) || notices.length === 0) return;
  const existing = document.getElementById('activeNoticeWelcomeModal');
  if (existing) existing.remove();

  let currentIdx = 0;
  const modal = document.createElement('div');
  modal.id = 'activeNoticeWelcomeModal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(15,23,42,0.58);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;font-family:"Anek Kannada","Nirmala UI","Segoe UI",sans-serif;';

  const box = document.createElement('div');
  box.style.cssText = 'width:100%;max-width:560px;max-height:88vh;display:flex;flex-direction:column;background:#ffffff;border-radius:16px;box-shadow:0 24px 60px rgba(15,23,42,0.32);border:1px solid #cbd5e1;overflow:hidden;';
  modal.appendChild(box);
  document.body.appendChild(modal);

  const escHtml = (v) => String(v || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const closeModal = () => {
    if (modal.parentNode) modal.remove();
  };

  const renderCard = () => {
    const n = notices[currentIdx] || notices[0];
    const isTeacher = n.noticeType === 'teacher';
    const isFee = n.noticeType === 'fee';
    const badgeLabel = isTeacher ? 'Staff Circular' : (isFee ? 'Fee Notice' : 'School Notice');
    const badgeBg = isTeacher ? '#eef2ff' : (isFee ? '#ffedd5' : '#eff6ff');
    const badgeColor = isTeacher ? '#3730a3' : (isFee ? '#9a3412' : '#1d4ed8');
    const canOpenNoticeTab = Boolean(document.getElementById('sectionBtnNotice') && document.getElementById('sectionBtnNotice').style.display !== 'none');

    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 18px;background:linear-gradient(135deg,#1e3a8a,#4f46e5);color:#ffffff;">
        <div style="display:flex;align-items:center;gap:8px;min-width:0;">
          <i class="fas fa-bullhorn"></i>
          <strong style="font-size:0.96rem;letter-spacing:0.2px;">Active School Notice</strong>
          ${notices.length > 1 ? `<span style="background:rgba(255,255,255,0.2);padding:2px 8px;border-radius:999px;font-size:0.72rem;font-weight:700;">${currentIdx + 1} / ${notices.length}</span>` : ''}
        </div>
        <button type="button" id="activeNoticeCloseTopBtn" aria-label="Close" style="background:rgba(255,255,255,0.16);border:none;color:#ffffff;width:28px;height:28px;border-radius:999px;font-size:1rem;cursor:pointer;display:flex;align-items:center;justify-content:center;">&times;</button>
      </div>
      <div style="padding:16px 18px;overflow-y:auto;flex:1;background:#ffffff;color:#0f172a;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px;font-size:0.76rem;color:#475569;font-weight:700;">
          <span>${n.refNo ? `Notice: ${escHtml(n.refNo)}` : ''}</span>
          <span style="background:${badgeBg};color:${badgeColor};padding:2px 9px;border-radius:999px;font-weight:800;">${badgeLabel}</span>
          <span>${n.dateStr ? `Date: ${escHtml(n.dateStr)}` : ''}</span>
        </div>
        ${n.title ? `<h3 style="margin:4px 0 10px 0;text-align:center;font-size:1.06rem;font-weight:800;color:#0f172a;text-decoration:underline;">${escHtml(n.title)}</h3>` : ''}
        <div style="padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #4f46e5;border-radius:8px;font-size:0.9rem;line-height:1.55;">
          ${n.salutation ? `<div style="font-weight:700;margin-bottom:5px;color:#0f172a;">${escHtml(n.salutation)}</div>` : ''}
          <div style="white-space:pre-line;color:#1e293b;">${escHtml(n.body || '')}</div>
          ${n.wishLine ? `<div style="text-align:center;font-weight:800;margin-top:8px;color:#0f172a;">&ldquo;${escHtml(n.wishLine)}&rdquo;</div>` : ''}
        </div>
        ${n.regards ? `<div style="margin-top:10px;text-align:right;font-size:0.8rem;font-weight:800;color:#0f172a;white-space:pre-line;">${escHtml(n.regards)}</div>` : ''}
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:12px 18px;background:#f8fafc;border-top:1px solid #e2e8f0;">
        <div style="display:flex;gap:6px;">
          ${notices.length > 1 ? `
            <button type="button" id="activeNoticePrevBtn" ${currentIdx === 0 ? 'disabled' : ''} style="padding:6px 12px;border:1px solid #cbd5e1;border-radius:8px;background:#ffffff;color:#0f172a;font-size:0.78rem;font-weight:700;cursor:pointer;opacity:${currentIdx === 0 ? '0.45' : '1'};">&larr; Prev</button>
            <button type="button" id="activeNoticeNextBtn" ${currentIdx >= notices.length - 1 ? 'disabled' : ''} style="padding:6px 12px;border:1px solid #cbd5e1;border-radius:8px;background:#ffffff;color:#0f172a;font-size:0.78rem;font-weight:700;cursor:pointer;opacity:${currentIdx >= notices.length - 1 ? '0.45' : '1'};">Next &rarr;</button>
          ` : ''}
        </div>
        <div style="display:flex;gap:8px;">
          ${canOpenNoticeTab ? `<button type="button" id="activeNoticeOpenTabBtn" style="padding:7px 14px;border:1px solid #a5b4fc;border-radius:8px;background:#eef2ff;color:#3730a3;font-size:0.8rem;font-weight:700;cursor:pointer;"><i class="fas fa-bullhorn"></i> Open Notice</button>` : ''}
          <button type="button" id="activeNoticeOkBtn" style="padding:7px 18px;border:none;border-radius:8px;background:linear-gradient(135deg,#2563eb,#4f46e5);color:#ffffff;font-size:0.82rem;font-weight:800;cursor:pointer;">Got It</button>
        </div>
      </div>
    `;

    const closeBtn = document.getElementById('activeNoticeCloseTopBtn');
    const okBtn = document.getElementById('activeNoticeOkBtn');
    const prevBtn = document.getElementById('activeNoticePrevBtn');
    const nextBtn = document.getElementById('activeNoticeNextBtn');
    const openBtn = document.getElementById('activeNoticeOpenTabBtn');
    if (closeBtn) closeBtn.onclick = closeModal;
    if (okBtn) okBtn.onclick = closeModal;
    if (prevBtn) prevBtn.onclick = () => { if (currentIdx > 0) { currentIdx--; renderCard(); } };
    if (nextBtn) nextBtn.onclick = () => { if (currentIdx < notices.length - 1) { currentIdx++; renderCard(); } };
    if (openBtn) openBtn.onclick = () => {
      closeModal();
      if (typeof switchAppSection === 'function') switchAppSection('notice');
    };
  };

  modal.onclick = (e) => {
    if (e.target === modal) closeModal();
  };
  renderCard();
}

function showMainApp(username, googleConfigured, assignedClass = '', photoUrl = '', fullName = '', mustChangePassword = false, details = '', secretChatAllowed = false) {
  currentUserAssignedClass = assignedClass || '';
  currentUserProfile = {
    username: username || '',
    fullName: fullName || '',
    assignedClass: assignedClass || '',
    details: details || '',
    photoUrl: photoUrl || ''
  };
  const displayName = fullName || username || 'Admin';
  updateHeaderUserGreeting(displayName, currentUserAssignedClass);
  if (!window._greetingSyncInterval) {
    window._greetingSyncInterval = setInterval(() => {
      if (currentUserProfile) {
        const name = currentUserProfile.fullName || currentUserProfile.username || 'Admin';
        updateHeaderUserGreeting(name, currentUserProfile.assignedClass);
      }
    }, 5 * 60 * 1000);
  }
  const headerAvatar = document.getElementById('headerUserAvatar');
  if (headerAvatar) {
    headerAvatar.innerHTML = photoUrl
      ? `<img src="${photoUrl}" alt="${username}" class="user-avatar-img">`
      : '<i class="fas fa-user-shield"></i>';
  }
  document.getElementById('mainApp').style.display = 'block';
  document.getElementById('loginOverlay').style.display = 'none';

  // Detect Super Admin, Attendance-only & Live-View-only roles
  const detailsLower = String(details || '').trim().toLowerCase();
  const isSuperAdmin = detailsLower === 'super admin' || detailsLower === 'superadmin' || detailsLower === 'super administrator';
  window._isSuperAdmin = isSuperAdmin;
  const isAttendanceOnly = !isSuperAdmin && (detailsLower === 'attendance' || detailsLower === 'attendance staff' || detailsLower === 'attendance officer');
  const isLiveViewOnly = !isSuperAdmin && (detailsLower === 'live view' || detailsLower === 'liveview' || detailsLower === 'live display' || detailsLower === 'tv display' || detailsLower === 'display');
  window._currentUsername = username || '';
  window._isAttendanceOnly = isAttendanceOnly;
  window._isLiveViewOnly = isLiveViewOnly;
  if (!mustChangePassword && !isLiveViewOnly && username && typeof saveLastLoggedInUser === 'function') {
    saveLastLoggedInUser(username, displayName, photoUrl);
  }
  window._secretChatAllowed = !isLiveViewOnly && (!!secretChatAllowed || isSuperAdmin);
  const scWrap = document.getElementById('secretChatTriggerWrap');
  if (scWrap) scWrap.style.display = window._secretChatAllowed ? 'inline' : 'none';
  const scAssignBtn = document.getElementById('secretChatAssignBtn');
  if (scAssignBtn) scAssignBtn.style.display = isSuperAdmin ? 'inline-flex' : 'none';
  if (window._secretChatAllowed && typeof initSecretChatIcon === 'function') {
    initSecretChatIcon();
    if (typeof checkSecretChatUnread === 'function') checkSecretChatUnread();
  }
  if (!isLiveViewOnly && typeof initDevicePushMapping === 'function') {
    initDevicePushMapping();
  }
  if (!isLiveViewOnly && typeof checkSuggestionUnread === 'function') {
    setTimeout(() => checkSuggestionUnread(true), 1200);
  }
  if (!isLiveViewOnly && typeof syncDeviceLockStatusFromServer === 'function') {
    syncDeviceLockStatusFromServer(displayName, photoUrl, username);
  }
  if (!isLiveViewOnly && typeof maybeShowAppLockOnReopen === 'function') {
    maybeShowAppLockOnReopen(displayName, photoUrl, username);
  }
  if (typeof initRealtimeLiveSync === 'function') {
    initRealtimeLiveSync();
  }
  if (!isLiveViewOnly && typeof autoStartP2pBackgroundSync === 'function') {
    autoStartP2pBackgroundSync();
  }

  if (!isLiveViewOnly && window._justLoggedIn) {
    window._justLoggedIn = false;
    showLoginGreetingToast(displayName, photoUrl, currentUserAssignedClass);
  }
  if (isLiveViewOnly) {
    const galBtn = document.getElementById('sectionBtnGallery');
    const hwBtn = document.getElementById('sectionBtnHomework');
    const exBtn = document.getElementById('sectionBtnExamination');
    const usersNavBtn = document.getElementById('usersNavBtn');
    const lcSubNav = document.getElementById('liveClassesSubNav');
    if (galBtn) galBtn.style.display = 'none';
    if (hwBtn) hwBtn.style.display = 'none';
    if (exBtn) exBtn.style.display = 'none';
    if (usersNavBtn) usersNavBtn.style.display = 'none';
    if (lcSubNav) lcSubNav.style.display = 'none';
    switchAppSection('liveClasses');
    setTimeout(() => {
      if (typeof switchLiveClassesView === 'function') switchLiveClassesView('live');
      if (typeof setLiveClassesFullscreen === 'function') setLiveClassesFullscreen(true);
    }, 150);
    if (mustChangePassword) showForceChangePasswordModal();
    return;
  }

  if (isAttendanceOnly) {
    // Hide Gallery, Homework, Examination section buttons; show only Live Classes
    const galBtn = document.getElementById('sectionBtnGallery');
    const hwBtn = document.getElementById('sectionBtnHomework');
    const exBtn = document.getElementById('sectionBtnExamination');
    const usersNavBtn = document.getElementById('usersNavBtn');
    if (galBtn) galBtn.style.display = 'none';
    if (hwBtn) hwBtn.style.display = 'none';
    if (exBtn) exBtn.style.display = 'none';
    if (usersNavBtn) usersNavBtn.style.display = 'none';
    // Also hide sub-nav tabs except Attendance in Live Classes
    setTimeout(() => {
      const lcBtnLive = document.getElementById('lcBtnLive');
      const lcBtnMyPeriods = document.getElementById('lcBtnMyPeriods');
      const lcBtnBell = document.getElementById('lcBtnBell');
      const lcBtnSubstitution = document.getElementById('lcBtnSubstitution');
      if (lcBtnLive) lcBtnLive.style.display = 'none';
      if (lcBtnMyPeriods) lcBtnMyPeriods.style.display = 'none';
      if (lcBtnBell) lcBtnBell.style.display = 'none';
      if (lcBtnSubstitution) lcBtnSubstitution.style.display = 'none';
    }, 100);
    // Auto-navigate to Live Classes → Attendance
    switchAppSection('liveClasses');
    setTimeout(() => {
      if (typeof switchLiveClassesView === 'function') switchLiveClassesView('attendance');
    }, 200);
    // Skip Gallery and homework init
    if (mustChangePassword) showForceChangePasswordModal();
    if (typeof checkMySubstitutionNotifications === 'function') checkMySubstitutionNotifications();
    return;
  }

  const usersNavBtn = document.getElementById('usersNavBtn');
  if (usersNavBtn) {
    usersNavBtn.style.display = (!currentUserAssignedClass && isSuperAdmin) ? 'inline-flex' : 'none';
  }
  applyAssignedClassLock();
  loadEvents();
  initializeFolderView();
  loadRecentFolders();

  if (mustChangePassword) {
    showForceChangePasswordModal();
  }

  if (googleConfigured === false) {
    showStatus('⚠️ Running in Local Test Mode. To upload real files & folders to Google Drive, place your <code>credentials.json</code> file in the project folder.', 'warning');
  }

  if (typeof checkMySubstitutionNotifications === 'function') {
    checkMySubstitutionNotifications();
  }
}

async function setAppLogoBackground(bgGradient) {
  if (!bgGradient) return;
  try { localStorage.setItem('mysuccess_logo_bg', bgGradient); } catch (e) {}
  applySavedAppLogoBackground();
  try {
    const res = await apiCall('/api/branding/logo-bg', 'POST', { logoBg: bgGradient });
    if (res && res.status === 'success' && typeof showStatus === 'function') {
      showStatus(res.message || 'Logo background saved for all logins!', 'success');
    }
  } catch (e) {
    if (typeof showStatus === 'function') showStatus('Logo background updated locally.', 'info');
  }
}

function applySavedAppLogoBackground() {
  let bg = '';
  try { bg = localStorage.getItem('mysuccess_logo_bg') || ''; } catch (e) {}
  if (!bg) return;
  const resolved = (/^https?:\/\/|^\//i.test(bg) && !bg.includes('url('))
    ? `url('${bg}') center/cover no-repeat`
    : bg;
  ['school-logo', 'login-school-logo', 'appLogoAdminPreview'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.background = resolved;
  });
  document.querySelectorAll('.splash-logo-circle').forEach(el => {
    el.style.background = resolved;
  });
}

function handleLogoBgImageUpload() {
  const input = document.getElementById('logoBgImageInput');
  const file = input && input.files ? input.files[0] : null;
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const res = await apiCall('/api/branding/logo-bg-image', 'POST', { imageDataUrl: reader.result });
      if (res && res.status === 'success' && res.logoBg) {
        try { localStorage.setItem('mysuccess_logo_bg', res.logoBg); } catch (e) {}
        applySavedAppLogoBackground();
        if (typeof showStatus === 'function') showStatus(res.message || 'Background image uploaded!', 'success');
      } else {
        if (typeof showStatus === 'function') showStatus((res && res.message) || 'Failed to upload background image.', 'error');
      }
    } catch (err) {
      if (typeof showStatus === 'function') showStatus('Error uploading background image.', 'error');
    } finally {
      input.value = '';
    }
  };
  reader.readAsDataURL(file);
}

document.addEventListener('DOMContentLoaded', applySavedAppLogoBackground);

function showForceChangePasswordModal() {
  const modal = document.getElementById('forceChangePasswordModal');
  const errEl = document.getElementById('forceChangePasswordError');
  const newEl = document.getElementById('forceNewPassword');
  const confirmEl = document.getElementById('forceConfirmPassword');
  if (errEl) errEl.style.display = 'none';
  if (newEl) newEl.value = '';
  if (confirmEl) confirmEl.value = '';
  if (typeof refreshProfileDeviceLockUI === 'function') refreshProfileDeviceLockUI();
  if (modal) modal.style.display = 'flex';
  if (newEl) setTimeout(() => newEl.focus(), 100);
}

async function submitForcedPasswordChange() {
  const newEl = document.getElementById('forceNewPassword');
  const confirmEl = document.getElementById('forceConfirmPassword');
  const errEl = document.getElementById('forceChangePasswordError');
  const btn = document.getElementById('forceChangePasswordBtn');

  const newPassword = newEl ? newEl.value.trim() : '';
  const confirmPassword = confirmEl ? confirmEl.value.trim() : '';

  const showErr = (msg) => {
    if (errEl) {
      errEl.textContent = msg;
      errEl.style.display = 'block';
    }
  };

  if (newPassword.length < 6) {
    return showErr('New password must be at least 6 characters.');
  }
  if (newPassword === 'Success@123') {
    return showErr('Please choose a password different from Success@123.');
  }
  if (newPassword !== confirmPassword) {
    return showErr('Passwords do not match. Please re-enter.');
  }

  if (errEl) errEl.style.display = 'none';
  if (btn) btn.disabled = true;

  try {
    const res = await apiCall('/api/auth/change-password', 'POST', { newPassword });
    if (res && res.status === 'success') {
      const modal = document.getElementById('forceChangePasswordModal');
      if (modal) modal.style.display = 'none';
      showCopyNotification('Password updated successfully!');
    } else {
      showErr((res && res.message) || 'Failed to update password.');
    }
  } catch (err) {
    showErr('Error: ' + err.message);
  } finally {
    if (btn) btn.disabled = false;
  }
}

function updateRecentBadge() {
  const badge = document.getElementById('recentBadge');
  if (recentBadgeCount > 0) {
    badge.textContent = recentBadgeCount;
    badge.style.display = 'flex';
  } else {
    badge.style.display = 'none';
  }
}

async function loadRecentFolders(showRefresh = false) {
  const container = document.getElementById('recentFoldersContainer');

  if (!showRefresh) {
    container.innerHTML = `
      <div class="loading-recent">
        <div class="spinner"></div>
        <p>Loading recent uploads...</p>
      </div>
    `;
  }

  try {
    const result = await apiCall('/api/recent');
    if (result.status === 'success') {
      displayRecentFolders(result.data);
      const recentTab = document.getElementById('recentTab');
      if (!recentTab.classList.contains('active') && result.data.length > 0) {
        recentBadgeCount = result.data.length;
        updateRecentBadge();
      }
    } else {
      showRecentFoldersError(result.message);
    }
  } catch (error) {
    showRecentFoldersError(error.message);
  }
}

function displayRecentFolders(folders) {
  const container = document.getElementById('recentFoldersContainer');

  if (!folders || folders.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <i class="fas fa-folder-open"></i>
        <p>No recent uploads found</p>
        <p style="font-size: 0.875rem; color: var(--gray);">Upload some files to see them here</p>
      </div>
    `;
    return;
  }

  recentFoldersData = folders;
  let html = '<div class="recent-folders-grid">';

  folders.forEach((folder, index) => {
    const uploadTime = folder.uploadTime || 'Recently';
    const isNew = folder.isNew === true;
    const className = folder.className || 'Unknown Class';
    const eventName = folder.eventName || 'Unknown Event';
    const folderUrl = folder.folderUrl || '#';

    html += `
      <div class="recent-folder-card ${isNew ? 'new-folder' : ''}" id="recent-folder-${index}">
        <div class="recent-folder-header">
          <div class="recent-folder-info">
            <div class="recent-folder-title">${className}</div>
            <div class="recent-folder-subtitle">${eventName}</div>
          </div>
          <div class="recent-folder-time" title="Uploaded ${uploadTime}">
            <i class="far fa-clock"></i> ${uploadTime}
          </div>
        </div>
        
        <div class="recent-folder-actions">
          <div class="recent-folder-url" title="${folderUrl}">
            <i class="fas fa-link"></i> ${folderUrl}
          </div>
          <a href="${folderUrl}" target="_blank" class="recent-folder-btn">
            <i class="fas fa-external-link-alt"></i>
          </a>
          <button class="recent-folder-btn copy" onclick="copyRecentFolderLink('${folderUrl}', ${index})">
            <i class="fas fa-copy"></i>
          </button>
        </div>
      </div>
    `;
  });

  html += '</div>';
  container.innerHTML = html;

  setTimeout(() => {
    folders.forEach((folder, index) => {
      const card = document.getElementById(`recent-folder-${index}`);
      if (card) card.classList.remove('new-folder');
    });
  }, 2000);
}

function showRecentFoldersError(message) {
  const container = document.getElementById('recentFoldersContainer');
  container.innerHTML = `
    <div style="color: var(--error); padding: 2rem; text-align: center;">
      <i class="fas fa-exclamation-triangle" style="font-size: 2rem; margin-bottom: 1rem;"></i>
      <p>${message}</p>
      <button onclick="loadRecentFolders(true)" class="refresh-btn" style="margin-top: 1rem;">
        <i class="fas fa-sync-alt"></i> Try Again
      </button>
    </div>
  `;
}

function copyRecentFolderLink(url, index) {
  navigator.clipboard.writeText(url).then(() => {
    showCopyNotification('Copied folder link!');

    const button = document.querySelector(`#recent-folder-${index} .recent-folder-btn.copy`);
    if (button) {
      const originalHtml = button.innerHTML;
      button.innerHTML = '<i class="fas fa-check"></i>';
      button.style.background = 'var(--success)';
      button.style.color = 'white';

      setTimeout(() => {
        button.innerHTML = originalHtml;
        button.style.background = '';
        button.style.color = '';
      }, 1000);
    }
  }).catch(err => {
    console.error('Failed to copy: ', err);
    showStatus('Failed to copy folder link', 'error');
  });
}

function handleLogoError() {
  const logoElement = document.getElementById('school-logo');
  const fallbackElement = document.querySelector('.logo-fallback');
  if (logoElement && fallbackElement) {
    logoElement.style.display = 'none';
    fallbackElement.style.display = 'flex';
  }
}

function handleLoginLogoError() {
  const logoElement = document.getElementById('login-school-logo');
  const fallbackElement = document.querySelector('.login-logo-fallback');
  if (logoElement && fallbackElement) {
    logoElement.style.display = 'none';
    fallbackElement.style.display = 'flex';
  }
}

function handleEnterKey(event) {
  if (event.key === 'Enter') login();
}

async function login() {
  const usernameEl = document.getElementById('loginUsername');
  const username = usernameEl ? usernameEl.value.trim() : '';
  const password = document.getElementById('password').value.trim();
  const loginBtn = document.getElementById('loginBtn');
  const loading = document.getElementById('loginLoading');
  const statusMessage = document.getElementById('loginStatusMessage');

  if (!password) {
    showLoginStatus('Please enter a password', 'error');
    return;
  }

  loginBtn.disabled = true;
  if (loading) loading.style.display = 'block';
  if (statusMessage) statusMessage.style.display = 'none';

  try {
    const result = await apiCall('/api/auth/login', 'POST', { username, password });
    if (loading) loading.style.display = 'none';
    if (loginBtn) loginBtn.disabled = false;

    if (result && result.status === 'success') {
      window._justLoggedIn = true;
      window._appUnlockedThisLoad = true;
      showLoginStatus('Login successful! Loading application...', 'success');
      if (result.username) {
        setTimeout(() => {
          showMainApp(
            result.username,
            true,
            result.assignedClass || '',
            result.photoUrl || '',
            result.fullName || '',
            !!result.mustChangePassword,
            result.details || '',
            !!result.secretChatAllowed
          );
        }, 250);
      } else {
        setTimeout(() => checkAuthentication(), 250);
      }
    } else {
      showLoginStatus(result.message || 'Invalid password', 'error');
    }
  } catch (error) {
    if (loading) loading.style.display = 'none';
    if (loginBtn) loginBtn.disabled = false;
    showLoginStatus('Login failed: ' + error.message, 'error');
  }
}

function showLoginStatus(message, type) {
  const statusMessage = document.getElementById('loginStatusMessage');
  if (statusMessage) {
    statusMessage.textContent = message;
    statusMessage.className = `status-message login-status-${type}`;
    statusMessage.style.display = 'block';
  }
}

async function logout() {
  if (confirm('Are you sure you want to logout?')) {
    try {
      await apiCall('/api/auth/logout', 'POST');
    } catch (e) {}
    window.location.reload();
  }
  return false;
}

function showCopyNotification(text) {
  const existingNotification = document.querySelector('.copy-notification');
  if (existingNotification) existingNotification.remove();

  const notification = document.createElement('div');
  notification.className = 'copy-notification';
  notification.innerHTML = `<i class="fas fa-check-circle"></i><span>${text}</span>`;
  document.body.appendChild(notification);

  setTimeout(() => {
    if (notification.parentNode) notification.remove();
  }, 2000);
}

function preloadSchoolLogo(customUrl = '') {
  schoolLogo = new Image();
  schoolLogo.crossOrigin = "anonymous";
  schoolLogo.onload = function() {
    logoLoaded = true;
    console.log("School logo loaded successfully");
  };
  schoolLogo.onerror = function() {
    console.warn("School logo failed to load, will use text-only watermark");
    logoLoaded = false;
  };
  schoolLogo.src = customUrl || "https://lh3.googleusercontent.com/d/1stbNALlpjg5CCGlXXX84l29UoolnvrbN";
}

function applyBrandingLogoUrl(logoUrl) {
  if (!logoUrl) return;
  document.documentElement.style.setProperty('--app-logo-url', `url("${logoUrl}")`);
  const loginLogo = document.getElementById('login-school-logo');
  const headerLogo = document.getElementById('school-logo');
  const splashLogo = document.getElementById('splash-school-logo');
  const adminLogo = document.getElementById('appLogoAdminImg');
  if (loginLogo) loginLogo.src = logoUrl;
  if (headerLogo) headerLogo.src = logoUrl;
  if (splashLogo) splashLogo.src = logoUrl;
  if (adminLogo) adminLogo.src = logoUrl;
}

function applyPhotoWatermarkLogoUrl(photoLogoUrl) {
  if (!photoLogoUrl) return;
  const photoAdminLogo = document.getElementById('photoLogoAdminImg');
  if (photoAdminLogo) photoAdminLogo.src = photoLogoUrl;
  const lcBannerLogo = document.getElementById('lcBannerWatermarkLogo');
  if (lcBannerLogo) {
    lcBannerLogo.src = photoLogoUrl;
    lcBannerLogo.style.display = 'block';
  }
  preloadSchoolLogo(photoLogoUrl);
}

function applyLiveViewCardBackground(bgUrl, opacityPct) {
  const op = Math.max(0, Math.min(100, Number(opacityPct !== undefined && opacityPct !== '' ? opacityPct : 20)));
  const root = document.documentElement;
  if (bgUrl) {
    root.style.setProperty('--lc-card-bg-image', `url("${bgUrl}")`);
  } else {
    root.style.setProperty('--lc-card-bg-image', 'none');
  }
  root.style.setProperty('--lc-card-bg-opacity', String(op / 100));

  const slider = document.getElementById('liveViewBgOpacitySlider');
  const valEl = document.getElementById('liveViewBgOpacityVal');
  const prevImg = document.getElementById('liveViewBgAdminPreviewImg');
  const clearBtn = document.getElementById('clearLiveViewBgBtn');
  if (slider) slider.value = String(op);
  if (valEl) valEl.textContent = `${op}%`;
  if (prevImg) {
    prevImg.style.backgroundImage = bgUrl ? `url("${bgUrl}")` : 'none';
    prevImg.style.opacity = String(op / 100);
  }
  if (clearBtn) clearBtn.style.display = bgUrl ? 'inline-flex' : 'none';
}

function previewLiveViewBgOpacity(val) {
  const op = Math.max(0, Math.min(100, Number(val || 0)));
  document.documentElement.style.setProperty('--lc-card-bg-opacity', String(op / 100));
  const valEl = document.getElementById('liveViewBgOpacityVal');
  const prevImg = document.getElementById('liveViewBgAdminPreviewImg');
  if (valEl) valEl.textContent = `${op}%`;
  if (prevImg) prevImg.style.opacity = String(op / 100);
}

async function saveLiveViewBgOpacity(val) {
  const op = Math.max(0, Math.min(100, Number(val || 0)));
  previewLiveViewBgOpacity(op);
  try {
    const res = await apiCall('/api/branding/live-view-bg-opacity', 'POST', { opacity: op });
    if (res && res.status === 'success' && typeof showStatus === 'function') {
      showStatus(res.message || `Live View card opacity saved (${op}%)!`, 'success');
    }
  } catch (e) {
    if (typeof showStatus === 'function') showStatus('Failed to save opacity.', 'error');
  }
}

function handleLiveViewBgUpload() {
  const input = document.getElementById('liveViewBgImageInput');
  const file = input && input.files ? input.files[0] : null;
  if (!file) return;
  const opacity = Number((document.getElementById('liveViewBgOpacitySlider') || {}).value || 20);
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const res = await apiCall('/api/branding/live-view-bg', 'POST', { imageDataUrl: reader.result, opacity });
      if (res && res.status === 'success') {
        applyLiveViewCardBackground(res.liveViewBg, res.liveViewBgOpacity ?? opacity);
        if (typeof showStatus === 'function') showStatus(res.message || 'Live View background uploaded!', 'success');
      } else {
        if (typeof showStatus === 'function') showStatus((res && res.message) || 'Failed to upload background.', 'error');
      }
    } catch (err) {
      if (typeof showStatus === 'function') showStatus('Error uploading Live View background.', 'error');
    } finally {
      input.value = '';
    }
  };
  reader.readAsDataURL(file);
}

async function clearLiveViewBgImage() {
  try {
    const res = await apiCall('/api/branding/live-view-bg', 'DELETE');
    if (res && res.status === 'success') {
      const op = Number((document.getElementById('liveViewBgOpacitySlider') || {}).value || 20);
      applyLiveViewCardBackground('', op);
      if (typeof showStatus === 'function') showStatus(res.message || 'Live View background removed.', 'success');
    }
  } catch (e) {
    if (typeof showStatus === 'function') showStatus('Failed to remove background.', 'error');
  }
}

async function loadAppBranding() {
  try {
    const res = await apiCall('/api/branding');
    if (res && res.logoUrl) {
      applyBrandingLogoUrl(res.logoUrl);
    }
    if (res && (res.photoLogoUrl || res.logoUrl)) {
      applyPhotoWatermarkLogoUrl(res.photoLogoUrl || res.logoUrl);
    }
    if (res && res.logoBg) {
      try { localStorage.setItem('mysuccess_logo_bg', res.logoBg); } catch (e) {}
      applySavedAppLogoBackground();
    }
    if (res) {
      applyLiveViewCardBackground(res.liveViewBg || '', res.liveViewBgOpacity !== undefined ? res.liveViewBgOpacity : 20);
    }
    const appLinkEl = document.getElementById('appLogoLinkInput');
    const photoLinkEl = document.getElementById('photoLogoLinkInput');
    if (appLinkEl && res && /^https?:\/\/|^\//i.test(String(res.savedAppLogoLink || ''))) appLinkEl.value = res.savedAppLogoLink;
    if (photoLinkEl && res && /^https?:\/\/|^\//i.test(String(res.savedPhotoLogoLink || ''))) photoLinkEl.value = res.savedPhotoLogoLink;
  } catch (e) {
    console.warn('Could not load custom branding:', e.message);
  }
}

async function saveBrandingLink(kind) {
  const isPhoto = kind === 'photo';
  const input = document.getElementById(isPhoto ? 'photoLogoLinkInput' : 'appLogoLinkInput');
  const link = input ? input.value.trim() : '';
  if (!link || !link.startsWith('http')) {
    showNoticePopup('Please enter a valid image URL starting with http/https.', '', 'Invalid Link');
    return;
  }
  const endpoint = isPhoto ? '/api/branding/photo-logo' : '/api/branding/logo';
  try {
    const res = await apiCall(endpoint, 'POST', { logoLink: link });
    if (res && res.status === 'success') {
      if (isPhoto) applyPhotoWatermarkLogoUrl(res.photoLogoUrl);
      else applyBrandingLogoUrl(res.logoUrl);
      showCopyNotification(res.message || 'Logo link saved!');
    } else {
      showNoticePopup((res && res.message) || 'Failed to save logo link', '', 'Error');
    }
  } catch (err) {
    showNoticePopup('Error saving logo link: ' + err.message, '', 'Error');
  }
}

function uploadLogoToEndpoint(inputId, btnId, maxDim, endpoint, onSuccessUrl) {
  const input = document.getElementById(inputId);
  const btn = document.getElementById(btnId);
  if (!input || !input.files || !input.files[0]) return;

  const file = input.files[0];
  const reader = new FileReader();
  reader.onload = function(e) {
    const img = new Image();
    img.onload = async function() {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);

      const logoDataUrl = canvas.toDataURL('image/png');
      if (btn) btn.disabled = true;
      try {
        const res = await apiCall(endpoint, 'POST', { logoDataUrl });
        if (res && res.status === 'success') {
          onSuccessUrl(res);
          showCopyNotification(res.message || 'Logo updated!');
        } else {
          showNoticePopup((res && res.message) || 'Failed to upload logo', '', 'Error');
        }
      } catch (err) {
        showNoticePopup('Error uploading logo: ' + err.message, '', 'Error');
      } finally {
        if (btn) btn.disabled = false;
        input.value = '';
      }
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function handleAppLogoUpload() {
  uploadLogoToEndpoint('appLogoInput', 'uploadAppLogoBtn', 512, '/api/branding/logo', (res) => {
    applyBrandingLogoUrl(res.logoUrl);
    const appLinkEl = document.getElementById('appLogoLinkInput');
    if (appLinkEl && res.savedAppLogoLink) appLinkEl.value = res.savedAppLogoLink;
  });
}

function handlePhotoLogoUpload() {
  uploadLogoToEndpoint('photoLogoInput', 'uploadPhotoLogoBtn', 800, '/api/branding/photo-logo', (res) => {
    applyPhotoWatermarkLogoUrl(res.photoLogoUrl);
    const photoLinkEl = document.getElementById('photoLogoLinkInput');
    if (photoLinkEl && res.savedPhotoLogoLink) photoLinkEl.value = res.savedPhotoLogoLink;
  });
}

function handleClassSelectChange() {
  const classSelect = document.getElementById('className');
  const newClassInput = document.getElementById('newClassName');

  if (classSelect && newClassInput) {
    if (classSelect.value === 'new') {
      newClassInput.style.display = 'block';
    } else {
      newClassInput.style.display = 'none';
      newClassInput.value = '';
    }
  }
}

async function loadClassFolders(preserveClass = '') {
  const eventSelect = document.getElementById('eventName');
  const eventName = eventSelect ? eventSelect.value : '';

  const newEventInput = document.getElementById('newEventName');
  if (newEventInput) {
    newEventInput.style.display = eventName === 'new' ? 'block' : 'none';
    if (eventName !== 'new') newEventInput.value = '';
  }

  if (eventName && eventName !== 'new') {
    try {
      const folders = await apiCall(`/api/events/${encodeURIComponent(eventName)}/classes`);
      const classSelect = document.getElementById('className');
      if (classSelect) {
        classSelect.innerHTML = '<option value="">-- Select Class --</option><option value="new">+ Create New Class</option>';

        if (folders && folders.length > 0) {
          folders.forEach(function(folder) {
            const option = document.createElement('option');
            option.value = folder;
            option.textContent = folder;
            classSelect.appendChild(option);
          });
          if (preserveClass && folders.includes(preserveClass)) {
            classSelect.value = preserveClass;
            handleClassSelectChange();
          }
        } else {
          const option = document.createElement('option');
          option.value = '';
          option.textContent = 'No classes found for this event';
          option.disabled = true;
          classSelect.appendChild(option);
        }
      }
    } catch (error) {
      showStatus('Error loading classes: ' + error.message, 'error');
    } finally {
      applyAssignedClassLock();
    }
  } else {
    const classSelect = document.getElementById('className');
    if (classSelect) {
      classSelect.innerHTML = '<option value="">-- Select Class --</option><option value="new">+ Create New Class</option>';
    }
    applyAssignedClassLock();
  }
}

async function loadEvents(options = {}) {
  const { silent = false, preserveEvent = '', preserveClass = '' } = options;
  if (!silent) {
    showStatus('Loading events...', 'warning');
  }
  try {
    const folders = await apiCall('/api/events');
    const select = document.getElementById('eventName');
    if (select) {
      select.innerHTML = '<option value="">-- Select Event --</option><option value="new">+ Create New Event</option>';

      if (folders && folders.length > 0) {
        folders.forEach(function(folder) {
          const option = document.createElement('option');
          option.value = folder;
          option.textContent = folder;
          select.appendChild(option);
        });
        if (preserveEvent && folders.includes(preserveEvent)) {
          select.value = preserveEvent;
          await loadClassFolders(preserveClass);
        }
        if (!silent) {
          showStatus('Events loaded successfully', 'success');
        }
      } else {
        const option = document.createElement('option');
        option.value = '';
        option.textContent = 'No events found';
        option.disabled = true;
        select.appendChild(option);
        if (!silent) {
          showStatus('No events found. Create a new one.', 'warning');
        }
      }
    }
  } catch (error) {
    if (!silent) {
      showStatus('Error loading events: ' + error.message, 'error');
    }
  }
}

async function initializeFolderView() {
  const select = document.getElementById('folderEventSelect');
  if (select) {
    select.innerHTML = '<option value="">-- Loading Events --</option>';
    select.disabled = true;
  }

  try {
    const eventNames = await apiCall('/api/events/sheet2');
    if (select) {
      select.innerHTML = '<option value="">-- Select Event to View Folders --</option><option value="all">All Events</option>';
      select.disabled = false;

      if (eventNames && eventNames.length > 0) {
        eventNames.forEach(eventName => {
          const option = document.createElement('option');
          option.value = eventName;
          option.textContent = eventName;
          select.appendChild(option);
        });
      } else {
        select.innerHTML = '<option value="">-- No Events Found --</option>';
      }
    }
  } catch (error) {
    console.error('Error loading folder view events:', error);
    if (select) {
      select.innerHTML = '<option value="">-- Error Loading Events --</option>';
      select.disabled = false;
    }
  }
}

function loadFolderLinks() {
  const eventSelect = document.getElementById('folderEventSelect');
  const eventName = eventSelect ? eventSelect.value : '';

  if (!eventName) {
    showNoticePopup('Please select an event to view folder links', 'folderEventSelect');
    return;
  }

  const container = document.getElementById('folderLinksContainer');
  const linksDiv = document.getElementById('folderLinks');
  const title = document.getElementById('foldersTitle');

  if (linksDiv) {
    linksDiv.innerHTML = '<div style="text-align: center; padding: 2rem;"><div class="spinner" style="width: 2rem; height: 2rem; margin-bottom: 1rem;"></div><p>Loading folder links...</p></div>';
  }
  if (container) container.style.display = 'block';

  if (eventName === 'all') {
    if (title) title.textContent = 'All Folder Links (With Watermark)';
    loadAllFolderLinks();
  } else {
    if (title) title.textContent = `Folder Links for: ${eventName}`;
    loadEventFolderLinks(eventName);
  }
}

async function loadWithoutWatermarkFolders() {
  const eventSelect = document.getElementById('folderEventSelect');
  const eventName = eventSelect ? eventSelect.value : '';

  if (!eventName) {
    showNoticePopup('Please select an event (or All Events) to get Without Watermark photos', 'folderEventSelect');
    return;
  }

  const container = document.getElementById('folderLinksContainer');
  const linksDiv = document.getElementById('folderLinks');
  const title = document.getElementById('foldersTitle');

  if (linksDiv) {
    linksDiv.innerHTML = '<div style="text-align: center; padding: 2rem;"><div class="spinner" style="width: 2rem; height: 2rem; margin-bottom: 1rem;"></div><p>Loading Without Watermark folders...</p></div>';
  }
  if (container) container.style.display = 'block';

  try {
    if (eventName === 'all') {
      if (title) title.textContent = 'Without Watermark Photos — All Events';
      const result = await apiCall('/api/folders/without-watermark');
      if (result.status === 'success') {
        displayAllFolderLinks(result.data);
      } else {
        showFolderLinksError(result.message);
      }
    } else {
      if (title) title.textContent = `Without Watermark Photos — ${eventName}`;
      const result = await apiCall(`/api/folders/without-watermark/${encodeURIComponent(eventName)}`);
      if (result.status === 'success') {
        displayEventFolderLinks(eventName, result.data);
      } else {
        showFolderLinksError(result.message);
      }
    }
  } catch (error) {
    showFolderLinksError(error.message);
  }
}

async function loadAllFolderLinks() {
  try {
    const result = await apiCall('/api/folders/links');
    if (result.status === 'success') {
      displayAllFolderLinks(result.data);
    } else {
      showFolderLinksError(result.message);
    }
  } catch (error) {
    showFolderLinksError(error.message);
  }
}

async function loadEventFolderLinks(eventName) {
  try {
    const result = await apiCall(`/api/folders/links/${encodeURIComponent(eventName)}`);
    if (result.status === 'success') {
      displayEventFolderLinks(eventName, result.data);
    } else {
      showFolderLinksError(result.message);
    }
  } catch (error) {
    showFolderLinksError(error.message);
  }
}

function displayAllFolderLinks(folderData) {
  const linksDiv = document.getElementById('folderLinks');
  if (!linksDiv) return;

  if (!folderData || folderData.length === 0) {
    showEmptyFolderLinksState('No folder links found. Please upload files first.');
    return;
  }

  window.folderLinksData = folderData;
  let html = '<div style="display: grid; gap: 1.5rem;">';

  folderData.forEach((event, eventIndex) => {
    const eventName = event.eventName || 'Unknown Event';
    const classes = event.classes || [];

    if (classes.length === 0) return;

    html += `<div class="event-header">
      <span>${eventName}</span>
      <button class="event-copy-btn" onclick="copyEventFolderLinks(${eventIndex})">
        <i class="fas fa-copy"></i> Copy All
      </button>
    </div>`;

    classes.forEach((cls) => {
      const className = cls.className || 'Unknown Class';
      const folderUrl = cls.folderUrl || '#';

      html += `<div class="folder-card">
        <div class="folder-header">
          <div class="folder-title">
            <h4>${className}</h4>
            <div class="folder-subtitle">${eventName}</div>
          </div>
          <div class="folder-actions">
            <a href="${folderUrl}" target="_blank" class="copy-folder-btn">
              <i class="fas fa-external-link-alt"></i> Open
            </a>
            <button class="copy-folder-btn" onclick="copyFolderLink('${folderUrl}', '${eventName} - ${className}')">
              <i class="fas fa-copy"></i> Copy
            </button>
          </div>
        </div>
        <div class="link-item">
          <div class="link-item-content">
            <div class="link-header">Folder URL</div>
            <div class="link-url" style="word-break: break-all;">${folderUrl}</div>
          </div>
          <div class="link-actions">
            <a href="${folderUrl}" target="_blank" class="link-action-btn">
              <i class="fas fa-external-link-alt"></i>
            </a>
            <button onclick="copyFolderLink('${folderUrl}', '${eventName} - ${className}')" class="link-action-btn link-copy-btn">
              <i class="fas fa-copy"></i>
            </button>
          </div>
        </div>
      </div>`;
    });
  });

  html += '</div>';
  linksDiv.innerHTML = html;
}

function displayEventFolderLinks(eventName, folderData) {
  const linksDiv = document.getElementById('folderLinks');
  if (!linksDiv) return;

  if (!folderData || folderData.length === 0) {
    linksDiv.innerHTML = `<div style="padding: 2rem; text-align: center; color: var(--gray);">
      <i class="fas fa-folder-open" style="font-size: 2rem; margin-bottom: 1rem; opacity: 0.5;"></i>
      <p>No folder links found for ${eventName}</p>
    </div>`;
    return;
  }

  window.folderLinksData = { eventName: eventName, classes: folderData };

  let html = `<div class="event-header" style="margin-bottom: 1.5rem;">
    <span>${eventName}</span>
    <button class="event-copy-btn" onclick="copyAllEventFolderLinks()">
      <i class="fas fa-copy"></i> Copy All
    </button>
  </div>`;

  html += '<div style="display: grid; gap: 1rem;">';

  folderData.forEach((cls) => {
    const className = cls.className || 'Unknown Class';
    const folderUrl = cls.folderUrl || '#';

    html += `<div class="folder-card">
      <div class="folder-header">
        <div class="folder-title">
          <h4>${className}</h4>
          <div class="folder-subtitle">${eventName}</div>
        </div>
        <div class="folder-actions">
          <a href="${folderUrl}" target="_blank" class="copy-folder-btn">
            <i class="fas fa-external-link-alt"></i> Open
          </a>
          <button class="copy-folder-btn" onclick="copyFolderLink('${folderUrl}', '${eventName} - ${className}')">
            <i class="fas fa-copy"></i> Copy
          </button>
        </div>
      </div>
      <div class="link-item">
        <div class="link-item-content">
          <div class="link-header">Folder URL</div>
          <div class="link-url">${folderUrl}</div>
        </div>
        <div class="link-actions">
          <a href="${folderUrl}" target="_blank" class="link-action-btn">
            <i class="fas fa-external-link-alt"></i>
          </a>
          <button onclick="copyFolderLink('${folderUrl}', '${className}')" class="link-action-btn link-copy-btn">
            <i class="fas fa-copy"></i>
          </button>
        </div>
      </div>
    </div>`;
  });

  html += '</div>';
  linksDiv.innerHTML = html;
}

function showFolderLinksError(message) {
  const linksDiv = document.getElementById('folderLinks');
  const container = document.getElementById('folderLinksContainer');

  if (linksDiv) {
    linksDiv.innerHTML = `<div style="color: var(--error); padding: 2rem; text-align: center;">
      <i class="fas fa-exclamation-triangle" style="font-size: 2rem; margin-bottom: 1rem;"></i>
      <h4>Error Loading Folder Links</h4>
      <p>${message}</p>
      <div style="margin-top: 1rem;">
        <button onclick="loadFolderLinks()" class="refresh-btn" style="margin-right: 0.5rem;">
          <i class="fas fa-sync-alt"></i> Try Again
        </button>
        <button onclick="initializeFolderView()" class="btn-secondary">
          <i class="fas fa-redo"></i> Reload Events
        </button>
      </div>
    </div>`;
  }
  if (container) container.style.display = 'block';
}

function showEmptyFolderLinksState(message) {
  const linksDiv = document.getElementById('folderLinks');
  if (linksDiv) {
    linksDiv.innerHTML = `<div style="padding: 3rem; text-align: center; color: var(--gray);">
      <i class="fas fa-folder-open" style="font-size: 3rem; margin-bottom: 1rem; opacity: 0.5;"></i>
      <h4 style="margin-bottom: 0.5rem; color: var(--dark);">No Folder Links Found</h4>
      <p>${message}</p>
      <div style="margin-top: 1.5rem;">
        <button onclick="switchTab('upload')" class="btn-primary">
          <i class="fas fa-cloud-upload-alt"></i> Upload Files First
        </button>
      </div>
    </div>`;
  }
}

function copyFolderLink(url, label) {
  navigator.clipboard.writeText(url).then(() => {
    showCopyNotification('Copied the link!');
    showStatus(`Folder link for ${label} copied to clipboard!`, 'success');
  }).catch(err => {
    console.error('Failed to copy: ', err);
    showStatus('Failed to copy folder link', 'error');
  });
}

function copyEventFolderLinks(eventIndex) {
  if (!window.folderLinksData || !window.folderLinksData[eventIndex]) {
    showStatus('No data available to copy', 'error');
    return;
  }

  const event = window.folderLinksData[eventIndex];
  let textToCopy = `Event: ${event.eventName}\n` + '='.repeat(50) + '\n\n';

  event.classes.forEach((cls, index) => {
    textToCopy += `${index + 1}. ${cls.className}\n   Folder: ${cls.folderUrl}\n\n`;
  });

  navigator.clipboard.writeText(textToCopy).then(() => {
    showCopyNotification('Copied all links for ' + event.eventName);
    showStatus(`Copied all folder links for ${event.eventName} to clipboard!`, 'success');
  }).catch(err => {
    console.error('Failed to copy: ', err);
    showStatus('Failed to copy folder links', 'error');
  });
}

function copyAllEventFolderLinks() {
  if (!window.folderLinksData || !window.folderLinksData.classes) {
    showStatus('No data available to copy', 'error');
    return;
  }

  const eventName = window.folderLinksData.eventName;
  const classes = window.folderLinksData.classes;

  let textToCopy = `Event: ${eventName}\n` + '='.repeat(50) + '\n\n';
  classes.forEach((cls, index) => {
    textToCopy += `${index + 1}. ${cls.className}\n   Folder: ${cls.folderUrl}\n\n`;
  });

  navigator.clipboard.writeText(textToCopy).then(() => {
    showCopyNotification('Copied all links for ' + eventName);
    showStatus(`Copied all folder links for ${eventName} to clipboard!`, 'success');
  }).catch(err => {
    console.error('Failed to copy: ', err);
    showStatus('Failed to copy folder links', 'error');
  });
}

function copyAllFolderLinks() {
  if (!window.folderLinksData) {
    showStatus('No data available to copy', 'error');
    return;
  }

  let textToCopy = 'ALL FOLDER LINKS\n' + '='.repeat(50) + '\n\n';
  let totalCount = 0;

  window.folderLinksData.forEach((event, eventIndex) => {
    textToCopy += `EVENT: ${event.eventName}\n` + '-'.repeat(50) + '\n';
    event.classes.forEach((cls, classIndex) => {
      totalCount++;
      textToCopy += `${classIndex + 1}. ${cls.className}\n   Folder: ${cls.folderUrl}\n\n`;
    });
    if (eventIndex < window.folderLinksData.length - 1) textToCopy += '\n';
  });

  textToCopy += `\nTotal: ${totalCount} folder links`;

  navigator.clipboard.writeText(textToCopy).then(() => {
    showCopyNotification('Copied all ' + totalCount + ' links!');
    showStatus(`Copied ${totalCount} folder links to clipboard!`, 'success');
  }).catch(err => {
    console.error('Failed to copy: ', err);
    showStatus('Failed to copy folder links', 'error');
  });
}

// High-quality smart photo compression (caps longest side at 1600px with 82% JPEG quality)
function compressPhotoHighQuality(file, maxDim = 1600, quality = 0.82) {
  return new Promise((resolve) => {
    if (!file || !file.type || !file.type.startsWith('image/') || file.type === 'image/gif') {
      return resolve({ blob: file, filename: file.name });
    }
    const reader = new FileReader();
    reader.onload = function(e) {
      const img = new Image();
      img.onload = function() {
        const longest = Math.max(img.width, img.height);
        // If already reasonably sized and small, keep original bytes untouched
        if (longest <= maxDim && file.size <= 900 * 1024) {
          return resolve({ blob: file, filename: file.name });
        }
        const scale = Math.min(1, maxDim / longest);
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, targetW, targetH);

        canvas.toBlob((blob) => {
          if (!blob) return resolve({ blob: file, filename: file.name });
          // Ensure .jpg extension when re-encoded as JPEG
          const outName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
          resolve({ blob, filename: outName });
        }, 'image/jpeg', quality);
      };
      img.onerror = () => resolve({ blob: file, filename: file.name });
      img.src = e.target.result;
    };
    reader.onerror = () => resolve({ blob: file, filename: file.name });
    reader.readAsDataURL(file);
  });
}

// Client-side HTML5 Canvas Watermarking (with high-quality compression)
function addWatermarkToImage(file, eventName, className, callback) {
  if (!watermarkEnabled) {
    readFileAsDataURL(file).then(result => callback(result));
    return;
  }

  const schoolName = "SUCCESS SCHOOL INDI";
  const currentDate = new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' });
  const safeEventName = typeof eventName === 'string' ? eventName : 'Event';
  const watermarkText = `${schoolName} | ${safeEventName} | ${currentDate}`;

  const reader = new FileReader();
  reader.onload = function(e) {
    const img = new Image();
    img.onload = function() {
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const targetW = Math.max(1, Math.round(img.width * scale));
      const targetH = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');

      canvas.width = targetW;
      canvas.height = targetH;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, targetW, targetH);

      const borderMargin = Math.max(12, Math.min(targetW, targetH) * 0.025);
      const borderWidth = Math.max(4, Math.min(targetW, targetH) * 0.004);
      const cornerRadius = Math.max(10, Math.min(targetW, targetH) * 0.012);

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = borderWidth;

      ctx.beginPath();
      ctx.moveTo(borderMargin + cornerRadius, borderMargin);
      ctx.lineTo(canvas.width - borderMargin - cornerRadius, borderMargin);
      ctx.quadraticCurveTo(canvas.width - borderMargin, borderMargin, canvas.width - borderMargin, borderMargin + cornerRadius);
      ctx.lineTo(canvas.width - borderMargin, canvas.height - borderMargin - cornerRadius);
      ctx.quadraticCurveTo(canvas.width - borderMargin, canvas.height - borderMargin, canvas.width - borderMargin - cornerRadius, canvas.height - borderMargin);
      ctx.lineTo(borderMargin + cornerRadius, canvas.height - borderMargin);
      ctx.quadraticCurveTo(borderMargin, canvas.height - borderMargin, borderMargin, canvas.height - borderMargin - cornerRadius);
      ctx.lineTo(borderMargin, borderMargin + cornerRadius);
      ctx.quadraticCurveTo(borderMargin, borderMargin, borderMargin + cornerRadius, borderMargin);
      ctx.closePath();
      ctx.stroke();

      const fontSize = Math.max(22, Math.min(targetW, targetH) * 0.028);
      ctx.font = `bold ${fontSize}px Arial`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';

      const textMetrics = ctx.measureText(watermarkText);
      const textWidth = textMetrics.width;
      const textHeight = fontSize;

      const x = canvas.width / 2;
      const y = canvas.height - borderMargin - 15;
      const padding = 15;
      const textCornerRadius = 8;

      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.beginPath();
      ctx.moveTo(x - textWidth/2 - padding + textCornerRadius, y - textHeight - padding/2);
      ctx.lineTo(x + textWidth/2 + padding - textCornerRadius, y - textHeight - padding/2);
      ctx.quadraticCurveTo(x + textWidth/2 + padding, y - textHeight - padding/2, x + textWidth/2 + padding, y - textHeight - padding/2 + textCornerRadius);
      ctx.lineTo(x + textWidth/2 + padding, y + padding/2 - textCornerRadius);
      ctx.quadraticCurveTo(x + textWidth/2 + padding, y + padding/2, x + textWidth/2 + padding - textCornerRadius, y + padding/2);
      ctx.lineTo(x - textWidth/2 - padding + textCornerRadius, y + padding/2);
      ctx.quadraticCurveTo(x - textWidth/2 - padding, y + padding/2, x - textWidth/2 - padding, y + padding/2 - textCornerRadius);
      ctx.lineTo(x - textWidth/2 - padding, y - textHeight - padding/2 + textCornerRadius);
      ctx.quadraticCurveTo(x - textWidth/2 - padding, y - textHeight - padding/2, x - textWidth/2 - padding + textCornerRadius, y - textHeight - padding/2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.fillText(watermarkText, x, y);

      if (logoLoaded && schoolLogo && schoolLogo.complete) {
        const logoWidth = targetW * 0.4;
        const logoAspectRatio = schoolLogo.naturalWidth / schoolLogo.naturalHeight;
        const logoHeight = logoWidth / logoAspectRatio;
        const logoX = canvas.width - logoWidth - borderMargin - 15;
        const logoY = borderMargin + 15;

        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(schoolLogo, logoX, logoY, logoWidth, logoHeight);
        ctx.restore();
      }

      canvas.toBlob(function(blob) {
        const reader = new FileReader();
        reader.onload = function(e) {
          const base64 = e.target.result.split(',')[1];
          const outName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
          callback({
            filename: outName,
            data: base64,
            contentType: 'image/jpeg',
            size: blob.size
          });
        };
        reader.readAsDataURL(blob);
      }, 'image/jpeg', 0.82);
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

let noticeFocusTargetId = '';

function showNoticePopup(message, focusElementId = '', title = 'Action Required') {
  const modal = document.getElementById('noticeModal');
  const titleEl = document.getElementById('noticeModalTitle');
  const msgEl = document.getElementById('noticeModalMessage');
  if (!modal || !msgEl) {
    alert(message);
    return;
  }
  noticeFocusTargetId = focusElementId;
  if (titleEl) titleEl.textContent = title;
  msgEl.textContent = message;
  modal.style.display = 'flex';
}

function closeNoticeModal() {
  const modal = document.getElementById('noticeModal');
  if (modal) modal.style.display = 'none';
  if (noticeFocusTargetId) {
    const el = document.getElementById(noticeFocusTargetId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus();
    }
    noticeFocusTargetId = '';
  }
}

// Validate and return selected event and class names
function getSelectedEventAndClass() {
  const eventSelect = document.getElementById('eventName');
  const eventNameInput = document.getElementById('newEventName');
  const eventName = eventSelect && eventSelect.value === 'new' ? eventNameInput.value.trim() : (eventSelect ? eventSelect.value : '');

  const classSelect = document.getElementById('className');
  const classNameInput = document.getElementById('newClassName');
  const className = classSelect && classSelect.value === 'new' ? classNameInput.value.trim() : (classSelect ? classSelect.value : '');

  if (!eventName) {
    showNoticePopup('Please select or enter an event name first', 'eventName');
    return null;
  }
  if (eventSelect && eventSelect.value === 'new' && eventName.length < 3) {
    showNoticePopup('Event name must be at least 3 characters', 'newEventName');
    return null;
  }
  if (!className) {
    showNoticePopup('Please select or enter a class name first', 'className');
    return null;
  }
  if (classSelect && classSelect.value === 'new' && className.length < 2) {
    showNoticePopup('Class name must be at least 2 characters', 'newClassName');
    return null;
  }

  return { eventName, className };
}

let liveCameraStream = null;
let liveCameraFacing = 'environment';
let liveCameraSelection = null;
let livePendingReviewFile = null;
let livePendingReviewUrl = '';
let uploadWakeLock = null;

// Screen Wake Lock helper to keep uploads running reliably on mobile
async function requestUploadWakeLock() {
  try {
    if ('wakeLock' in navigator && !uploadWakeLock) {
      uploadWakeLock = await navigator.wakeLock.request('screen');
      uploadWakeLock.addEventListener('release', () => {
        uploadWakeLock = null;
      });
    }
  } catch (e) {}
}

function releaseUploadWakeLock() {
  try {
    if (uploadWakeLock) {
      uploadWakeLock.release();
      uploadWakeLock = null;
    }
  } catch (e) {}
}

// Persistent IndexedDB Queue (survives app minimize, screen off, sleep & tab close)
const IDB_NAME = 'SuccessGalleryUploadDB';
const IDB_STORE = 'pendingUploads';

function openClientUploadDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbPutUpload(item) {
  const db = await openClientUploadDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGetAllUploads() {
  const db = await openClientUploadDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbDeleteUpload(id) {
  const db = await openClientUploadDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function registerBackgroundSyncIfSupported() {
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && 'sync' in reg) {
        await reg.sync.register('upload-pending-photos');
      } else if (reg && reg.active) {
        reg.active.postMessage({ type: 'TRIGGER_BG_UPLOAD' });
      }
    }
  } catch (e) {}
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'BG_UPLOAD_DONE') {
      instantCompletedCount++;
      updateCameraQueueUI();
      loadEvents({ silent: true, preserveEvent: event.data.eventName, preserveClass: event.data.className });
      loadRecentFolders();
    }
  });
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    registerBackgroundSyncIfSupported();
  } else if (document.visibilityState === 'visible') {
    processInstantCameraQueue();
  }
});

window.addEventListener('online', () => {
  processInstantCameraQueue();
});

window.addEventListener('load', () => {
  setTimeout(() => processInstantCameraQueue(), 1200);
  const splash = document.getElementById('appSplashOverlay');
  if (splash) {
    setTimeout(() => {
      splash.classList.add('fade-out');
      setTimeout(() => { splash.style.display = 'none'; }, 500);
    }, 900);
  }
});

function toggleDeviceUploadCard() {
  const card = document.getElementById('deviceUploadCard');
  if (!card) return;
  const isHidden = card.style.display === 'none';
  card.style.display = isHidden ? 'block' : 'none';
  if (isHidden) {
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

// Open in-app continuous camera viewfinder (falls back to native file input if unavailable)
async function triggerDirectCamera() {
  const selection = getSelectedEventAndClass();
  if (!selection) return;

  liveCameraSelection = selection;
  const continuousToggle = document.getElementById('continuousCameraToggle');
  const useLiveCamera = (!continuousToggle || continuousToggle.checked) &&
    navigator.mediaDevices &&
    typeof navigator.mediaDevices.getUserMedia === 'function';

  if (useLiveCamera) {
    const opened = await openLiveCamera(selection);
    if (opened) return;
  }

  const cameraInput = document.getElementById('cameraInput');
  if (cameraInput) {
    cameraInput.value = '';
    cameraInput.click();
  }
}

let liveFlashEnabled = false;
let livePhysicalRotationDeg = 0;
let liveMotionListenerActive = false;
let liveAspectRatio = '4:3';

function getLiveTargetAspectRatio() {
  if (liveAspectRatio === 'full') {
    const stage = document.querySelector('.live-camera-stage');
    if (stage) {
      const rect = stage.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return Math.max(rect.width, rect.height) / Math.min(rect.width, rect.height);
      }
    }
    return Math.max(window.innerWidth, window.innerHeight) / Math.max(1, Math.min(window.innerWidth, window.innerHeight));
  }
  return liveAspectRatio === '16:9' ? (16 / 9) : (4 / 3);
}

function updateLiveViewportAspect() {
  const viewport = document.getElementById('liveCameraViewport');
  const stage = document.querySelector('.live-camera-stage');
  const btn = document.getElementById('liveAspectBtn');
  if (btn) btn.textContent = liveAspectRatio === 'full' ? 'Full' : liveAspectRatio;
  if (!viewport || !stage) return;

  const rect = stage.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  if (liveAspectRatio === 'full') {
    viewport.style.width = `${Math.round(rect.width)}px`;
    viewport.style.height = `${Math.round(rect.height)}px`;
    return;
  }

  const isPortraitScreen = rect.height >= rect.width;
  const baseRatio = liveAspectRatio === '16:9' ? (16 / 9) : (4 / 3);
  const targetRatio = isPortraitScreen ? (1 / baseRatio) : baseRatio;

  let w = rect.width;
  let h = w / targetRatio;
  if (h > rect.height) {
    h = rect.height;
    w = h * targetRatio;
  }
  viewport.style.width = `${Math.round(w)}px`;
  viewport.style.height = `${Math.round(h)}px`;
}

function toggleLiveAspectRatio() {
  if (liveAspectRatio === '4:3') liveAspectRatio = '16:9';
  else if (liveAspectRatio === '16:9') liveAspectRatio = 'full';
  else liveAspectRatio = '4:3';
  updateLiveViewportAspect();
}

window.addEventListener('resize', () => {
  const modal = document.getElementById('liveCameraModal');
  if (modal && modal.style.display !== 'none') {
    updateLiveViewportAspect();
  }
});

function updateLiveLevelUI(ax, ay, az) {
  const levelEl = document.getElementById('liveCameraLevel');
  const lineEl = document.getElementById('liveLevelLine');
  const degEl = document.getElementById('liveLevelDeg');
  if (!levelEl || !lineEl || !degEl) return;

  // When phone is held flat (e.g. shooting down at a document), show level as Flat
  if (typeof az === 'number' && Math.abs(az) > 8.6 && Math.hypot(ax, ay) < 3.5) {
    levelEl.classList.add('is-level');
    lineEl.style.transform = 'rotate(0deg)';
    degEl.textContent = '0°';
    return;
  }

  let tiltDeg = 0;
  if (Math.abs(ax) > Math.abs(ay)) {
    // Physical landscape
    tiltDeg = Math.atan2(ay, Math.abs(ax)) * (180 / Math.PI);
  } else {
    // Physical portrait
    tiltDeg = Math.atan2(ax, Math.abs(ay)) * (180 / Math.PI);
  }
  const rounded = Math.round(tiltDeg);
  const isLevel = Math.abs(tiltDeg) <= 1.5;
  levelEl.classList.toggle('is-level', isLevel);
  lineEl.style.transform = `rotate(${(-tiltDeg).toFixed(1)}deg)`;
  degEl.textContent = `${Math.abs(rounded)}°`;
}

function handleLiveDeviceMotion(e) {
  const g = e && e.accelerationIncludingGravity;
  if (!g || typeof g.x !== 'number' || typeof g.y !== 'number') return;
  const ax = g.x;
  const ay = g.y;
  const az = typeof g.z === 'number' ? g.z : 0;
  // Detect physical landscape tilt even when OS Auto-Rotate is disabled
  if (Math.abs(ax) > Math.abs(ay) * 1.35 && Math.abs(ax) > 4.5) {
    livePhysicalRotationDeg = ax > 0 ? -90 : 90;
  } else if (Math.abs(ay) > Math.abs(ax) * 1.35 && Math.abs(ay) > 4.5) {
    livePhysicalRotationDeg = 0;
  }
  updateLiveLevelUI(ax, ay, az);
}

function startLiveOrientationSensor() {
  livePhysicalRotationDeg = 0;
  if (!liveMotionListenerActive && typeof window !== 'undefined' && 'DeviceMotionEvent' in window) {
    window.addEventListener('devicemotion', handleLiveDeviceMotion);
    liveMotionListenerActive = true;
  }
}

function stopLiveOrientationSensor() {
  if (liveMotionListenerActive) {
    window.removeEventListener('devicemotion', handleLiveDeviceMotion);
    liveMotionListenerActive = false;
  }
  livePhysicalRotationDeg = 0;
}

function updateLiveFlashButtonState() {
  const btn = document.getElementById('liveFlashBtn');
  if (!btn) return;
  const track = liveCameraStream && liveCameraStream.getVideoTracks()[0];
  const caps = track && typeof track.getCapabilities === 'function' ? track.getCapabilities() : {};
  const supported = Boolean(caps && caps.torch);
  btn.classList.toggle('flash-unsupported', !supported);
  btn.classList.toggle('flash-on', Boolean(supported && liveFlashEnabled));
  btn.title = supported
    ? (liveFlashEnabled ? 'Flash Light: ON (Tap to turn off)' : 'Flash Light: OFF (Tap to turn on)')
    : 'Flash Light not supported on this camera';
}

async function toggleLiveCameraFlash() {
  const track = liveCameraStream && liveCameraStream.getVideoTracks()[0];
  if (!track) return;
  const caps = typeof track.getCapabilities === 'function' ? track.getCapabilities() : {};
  if (!caps || !caps.torch) {
    showNoticePopup('Flash light is not supported on this camera (try switching to the rear camera).', '', 'Flash Unavailable');
    liveFlashEnabled = false;
    updateLiveFlashButtonState();
    return;
  }
  const nextState = !liveFlashEnabled;
  try {
    await track.applyConstraints({ advanced: [{ torch: nextState }] });
    liveFlashEnabled = nextState;
  } catch (err) {
    console.warn('Torch toggle failed:', err.message);
    liveFlashEnabled = false;
  }
  updateLiveFlashButtonState();
}

async function openLiveCamera(selection) {
  const modal = document.getElementById('liveCameraModal');
  const video = document.getElementById('liveCameraVideo');
  const destLabel = document.getElementById('liveCameraDestLabel');
  if (!modal || !video) return false;

  if (destLabel && selection) {
    destLabel.textContent = `${selection.eventName} > ${selection.className}`;
  }
  cancelLiveCapturedPhoto();
  updateCameraQueueUI();
  requestUploadWakeLock();
  startLiveOrientationSensor();

  try {
    stopLiveCameraStream();
    startLiveOrientationSensor();
    liveCameraStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: liveCameraFacing },
        width: { ideal: 4096 },
        height: { ideal: 3072 },
        focusMode: { ideal: 'continuous' }
      },
      audio: false
    });
    video.srcObject = liveCameraStream;
    video.style.transform = liveCameraFacing === 'user' ? 'scaleX(-1)' : '';
    await video.play();
    liveFlashEnabled = false;
    updateLiveFlashButtonState();
    modal.style.display = 'flex';
    requestAnimationFrame(() => updateLiveViewportAspect());
    return true;
  } catch (err) {
    console.warn('Live camera unavailable, falling back to system camera:', err.message);
    stopLiveOrientationSensor();
    return false;
  }
}

function stopLiveCameraStream() {
  if (liveCameraStream) {
    liveCameraStream.getTracks().forEach((t) => {
      if (liveFlashEnabled && typeof t.applyConstraints === 'function') {
        t.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {});
      }
      t.stop();
    });
    liveCameraStream = null;
  }
  liveFlashEnabled = false;
  updateLiveFlashButtonState();
  stopLiveOrientationSensor();
  const video = document.getElementById('liveCameraVideo');
  if (video) video.srcObject = null;
}

function closeLiveCamera() {
  cancelLiveCapturedPhoto();
  stopLiveCameraStream();
  const modal = document.getElementById('liveCameraModal');
  if (modal) modal.style.display = 'none';
  if (instantUploadingCount === 0) {
    releaseUploadWakeLock();
  }
}

async function switchLiveCameraFacing() {
  liveCameraFacing = liveCameraFacing === 'environment' ? 'user' : 'environment';
  if (liveCameraSelection) {
    await openLiveCamera(liveCameraSelection);
  }
}

function showLiveReviewOverlay(file) {
  cancelLiveCapturedPhoto();
  livePendingReviewFile = file;
  livePendingReviewUrl = URL.createObjectURL(file);
  const img = document.getElementById('liveCameraReviewImg');
  const overlay = document.getElementById('liveCameraReviewOverlay');
  if (img) img.src = livePendingReviewUrl;
  if (overlay) overlay.style.display = 'flex';
}

function cancelLiveCapturedPhoto() {
  const overlay = document.getElementById('liveCameraReviewOverlay');
  const img = document.getElementById('liveCameraReviewImg');
  if (overlay) overlay.style.display = 'none';
  if (img) img.src = '';
  if (livePendingReviewUrl) {
    URL.revokeObjectURL(livePendingReviewUrl);
    livePendingReviewUrl = '';
  }
  livePendingReviewFile = null;
}

async function confirmLiveCapturedPhoto() {
  if (!livePendingReviewFile || !liveCameraSelection) {
    cancelLiveCapturedPhoto();
    return;
  }
  const file = livePendingReviewFile;
  const selection = { ...liveCameraSelection };
  cancelLiveCapturedPhoto();
  await enqueuePhotoForBackgroundUpload(file, selection.eventName, selection.className);
}

function getBlobDimensions(blob) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      URL.revokeObjectURL(url);
      resolve({ width, height });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

function mirrorImageBlobHorizontal(blob, quality = 0.82) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      canvas.toBlob((outBlob) => resolve(outBlob || blob), 'image/jpeg', quality);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(blob);
    };
    img.src = url;
  });
}

function rotateImageBlob(blob, degrees, quality = 0.92) {
  const normalized = ((degrees % 360) + 360) % 360;
  if (normalized === 0) return Promise.resolve(blob);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const swap = normalized === 90 || normalized === 270;
      const canvas = document.createElement('canvas');
      canvas.width = swap ? h : w;
      canvas.height = swap ? w : h;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((normalized * Math.PI) / 180);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      URL.revokeObjectURL(url);
      canvas.toBlob((outBlob) => {
        resolve(outBlob || blob);
      }, 'image/jpeg', quality);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(blob);
    };
    img.src = url;
  });
}

function cropImageToAspectRatio(blob, targetRatio, quality = 0.84) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const isLandscape = w >= h;
      const desiredAspect = isLandscape ? targetRatio : (1 / targetRatio);
      const currentAspect = w / h;

      if (Math.abs(currentAspect - desiredAspect) <= 0.02) {
        URL.revokeObjectURL(url);
        return resolve(blob);
      }

      let sx = 0, sy = 0, sw = w, sh = h;
      if (currentAspect > desiredAspect) {
        sw = Math.round(h * desiredAspect);
        sx = Math.round((w - sw) / 2);
      } else {
        sh = Math.round(w / desiredAspect);
        sy = Math.round((h - sh) / 2);
      }

      const maxDim = 1920;
      const scale = Math.min(1, maxDim / Math.max(sw, sh));
      const outW = Math.max(1, Math.round(sw * scale));
      const outH = Math.max(1, Math.round(sh * scale));

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
      URL.revokeObjectURL(url);
      canvas.toBlob((outBlob) => resolve(outBlob || blob), 'image/jpeg', quality);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(blob);
    };
    img.src = url;
  });
}

async function rotateLiveCapturedPhoto() {
  if (!livePendingReviewFile) return;
  const rotatedBlob = await rotateImageBlob(livePendingReviewFile, 90, 0.92);
  const rotatedFile = new File([rotatedBlob], livePendingReviewFile.name, {
    type: 'image/jpeg',
    lastModified: Date.now()
  });
  showLiveReviewOverlay(rotatedFile);
}

async function captureLiveCameraPhoto() {
  const video = document.getElementById('liveCameraVideo');
  const flash = document.getElementById('liveCameraFlash');
  const shutterBtn = document.getElementById('liveShutterBtn');
  if (!video || !liveCameraSelection) return;

  if (flash) {
    flash.classList.add('active');
    setTimeout(() => flash.classList.remove('active'), 140);
  }
  if (shutterBtn) shutterBtn.disabled = true;

  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const uniqueSuffix = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
    const fileName = `photo_${timestamp}_${uniqueSuffix}.jpg`;
    const videoHasSize = video.videoWidth > 0 && video.videoHeight > 0;
    const videoIsLandscape = videoHasSize ? (video.videoWidth >= video.videoHeight) : null;
    // If OS Auto-Rotate is off so video stays portrait while phone is held sideways,
    // rotate the captured photo into true landscape using the gravity sensor angle.
    const extraRotateDeg = (videoIsLandscape === false && livePhysicalRotationDeg !== 0)
      ? livePhysicalRotationDeg
      : 0;

    // Prefer full-resolution ImageCapture API for crisp, clear camera photos
    const track = liveCameraStream && liveCameraStream.getVideoTracks()[0];
    if (track && typeof ImageCapture === 'function') {
      try {
        const imageCapture = new ImageCapture(track);
        const rawBlob = await imageCapture.takePhoto();
        const dims = await getBlobDimensions(rawBlob);
        const photoIsLandscape = dims ? (dims.width >= dims.height) : null;

        // Guard against Android ImageCapture.takePhoto() orientation bug where
        // takePhoto() returns portrait for a landscape viewfinder (or vice versa)
        if (!dims || videoIsLandscape === null || photoIsLandscape === videoIsLandscape) {
          const rawFile = new File([rawBlob], fileName, { type: rawBlob.type || 'image/jpeg', lastModified: Date.now() });
          const compressed = await compressPhotoHighQuality(rawFile, 1600, 0.82);
          const mirroredBlob = liveCameraFacing === 'user' ? await mirrorImageBlobHorizontal(compressed.blob, 0.82) : compressed.blob;
          const orientedBlob = extraRotateDeg ? await rotateImageBlob(mirroredBlob, extraRotateDeg, 0.82) : mirroredBlob;
          const targetRatio = getLiveTargetAspectRatio();
          const croppedBlob = await cropImageToAspectRatio(orientedBlob, targetRatio, 0.82);
          const finalFile = new File([croppedBlob], fileName, { type: 'image/jpeg', lastModified: Date.now() });
          showLiveReviewOverlay(finalFile);
          return;
        } else {
          console.warn(`ImageCapture orientation mismatch (photo ${dims.width}x${dims.height} vs video ${video.videoWidth}x${video.videoHeight}), using video frame`);
        }
      } catch (icErr) {
        console.warn('ImageCapture fallback to video frame:', icErr.message);
      }
    }

    if (!video.videoWidth || !video.videoHeight) return;
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const w = Math.max(1, Math.round(video.videoWidth * scale));
    const h = Math.max(1, Math.round(video.videoHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (liveCameraFacing === 'user') {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, w, h);

    await new Promise((resolve) => {
      canvas.toBlob(async (blob) => {
        if (blob) {
          const orientedBlob = extraRotateDeg ? await rotateImageBlob(blob, extraRotateDeg, 0.82) : blob;
          const targetRatio = getLiveTargetAspectRatio();
          const croppedBlob = await cropImageToAspectRatio(orientedBlob, targetRatio, 0.82);
          const capturedFile = new File([croppedBlob], fileName, { type: 'image/jpeg', lastModified: Date.now() });
          showLiveReviewOverlay(capturedFile);
        }
        resolve();
      }, 'image/jpeg', 0.82);
    });
  } finally {
    if (shutterBtn) shutterBtn.disabled = false;
  }
}

let instantCameraQueue = [];
let instantUploadingCount = 0;
let instantCompletedCount = 0;
let instantFailedCount = 0;

async function updateCameraQueueUI() {
  const box = document.getElementById('cameraQueueStatus');
  const liveText = document.getElementById('liveCameraQueueText');
  let idbPending = 0;
  try {
    const items = await idbGetAllUploads();
    idbPending = items.length;
  } catch (e) {}
  const pending = Math.max(idbPending, instantCameraQueue.length + instantUploadingCount);
  const parts = [];
  if (pending > 0) parts.push(`<i class="fas fa-spinner fa-spin"></i> Uploading ${pending} photo(s)...`);
  if (instantCompletedCount > 0) parts.push(`<span style="color: var(--success);">✅ ${instantCompletedCount} uploaded</span>`);
  if (instantFailedCount > 0) parts.push(`<span style="color: var(--error);">⚠️ ${instantFailedCount} failed</span>`);

  if (liveText) {
    liveText.innerHTML = parts.length > 0 ? parts.join(' • ') : 'Ready to capture';
  }

  if (!box) return;
  if (pending === 0 && instantCompletedCount === 0 && instantFailedCount === 0) {
    box.style.display = 'none';
    return;
  }
  box.style.display = 'block';
  box.innerHTML = parts.join(' &nbsp;•&nbsp; ');
}

async function enqueuePhotoForBackgroundUpload(file, eventName, className) {
  requestUploadWakeLock();
  const id = `up_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  try {
    const compressedOriginal = await compressPhotoHighQuality(file, 1920, 0.84);
    const files = [];
    const originalFiles = [];

    if (watermarkEnabled) {
      const watermarked = await new Promise((resolve) => {
        addWatermarkToImage(file, eventName, className, resolve);
      });
      const wmBlob = base64ToBlob(watermarked.data, watermarked.contentType);
      files.push({ blob: wmBlob, filename: watermarked.filename });
      originalFiles.push({ blob: compressedOriginal.blob, filename: compressedOriginal.filename });
    } else {
      files.push({ blob: compressedOriginal.blob, filename: compressedOriginal.filename });
    }

    await idbPutUpload({
      id,
      eventName,
      className,
      addWatermark: watermarkEnabled,
      files,
      originalFiles,
      status: 'pending',
      createdAt: Date.now()
    });
    if (document.visibilityState === 'hidden' || !navigator.onLine) {
      await registerBackgroundSyncIfSupported();
    }
    updateCameraQueueUI();
    processInstantCameraQueue();
  } catch (err) {
    instantFailedCount++;
    updateCameraQueueUI();
    showStatus('Error queueing photo: ' + err.message, 'error');
  }
}

// Immediately queue captured photo for background compression & upload without blocking next shot
function handleDirectCameraCapture() {
  const cameraInput = document.getElementById('cameraInput');
  if (!cameraInput || !cameraInput.files || cameraInput.files.length === 0) return;

  const selection = getSelectedEventAndClass();
  if (!selection) return;

  const file = cameraInput.files[0];
  if (file.size > 500 * 1024 * 1024) {
    showNoticePopup('Captured photo exceeds 500MB limit and cannot be uploaded', '', 'File Too Large');
    cameraInput.value = '';
    return;
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const uniqueSuffix = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
  const ext = (file.name && file.name.includes('.')) ? file.name.split('.').pop() : 'jpg';
  const renamedFile = new File([file], `photo_${timestamp}_${uniqueSuffix}.${ext}`, {
    type: file.type || 'image/jpeg',
    lastModified: file.lastModified
  });

  enqueuePhotoForBackgroundUpload(renamedFile, selection.eventName, selection.className);
  cameraInput.value = '';
}

async function processInstantCameraQueue() {
  if (instantUploadingCount >= 2) return;

  const runQueueStep = async () => {
    let items = [];
    try {
      items = await idbGetAllUploads();
    } catch (e) {
      return false;
    }
    if (!items.length) {
      if (!liveCameraStream) releaseUploadWakeLock();
      updateCameraQueueUI();
      return false;
    }

    const now = Date.now();
    const item = items.find((it) => it.status !== 'uploading' || !it.startedAt || (now - it.startedAt) >= 120000);
    if (!item) return false;

    instantUploadingCount++;
    requestUploadWakeLock();
    item.status = 'uploading';
    item.startedAt = Date.now();
    await idbPutUpload(item);
    updateCameraQueueUI();

    try {
      const formData = new FormData();
      formData.append('eventName', item.eventName);
      formData.append('className', item.className);
      formData.append('addWatermark', item.addWatermark ? 'true' : 'false');
      (item.files || []).forEach((f) => formData.append('files', f.blob, f.filename));
      (item.originalFiles || []).forEach((f) => formData.append('originalFiles', f.blob, f.filename));

      const res = await fetch('/api/upload-multipart', {
        method: 'POST',
        body: formData
      });
      const result = await res.json();

      if (res.ok && result && result.status === 'success') {
        await idbDeleteUpload(item.id);
        instantCompletedCount++;
        loadEvents({ silent: true, preserveEvent: item.eventName, preserveClass: item.className });
        loadRecentFolders();
      } else {
        item.status = 'pending';
        await idbPutUpload(item);
        instantFailedCount++;
        showStatus(`Instant upload failed: ${(result && result.message) || res.status}`, 'error');
      }
    } catch (err) {
      item.status = 'pending';
      await idbPutUpload(item);
      await registerBackgroundSyncIfSupported();
      instantFailedCount++;
    } finally {
      instantUploadingCount--;
      updateCameraQueueUI();
    }
    return true;
  };

  let hadMore = false;
  if (navigator.locks && typeof navigator.locks.request === 'function') {
    hadMore = await navigator.locks.request('sg_upload_queue_lock', async () => runQueueStep());
  } else {
    hadMore = await runQueueStep();
  }
  if (hadMore) {
    setTimeout(() => processInstantCameraQueue(), 150);
  }
}

// Upload Files Action
function uploadFiles() {
  const selection = getSelectedEventAndClass();
  if (!selection) return;
  if (selectedFiles.length === 0) return showNoticePopup('Please select at least one file');

  if (!watermarkEnabled) {
    if (!confirm('Watermark is turned OFF. Images will be uploaded without watermark or border.\n\nClick OK to continue or Cancel to turn watermark ON.')) {
      document.getElementById('watermarkToggle').checked = true;
      toggleWatermark();
      return;
    }
  }

  processAndUploadFiles(selectedFiles, selection.eventName, selection.className, false);
}

// Convert base64 string to Blob for multipart upload
function base64ToBlob(base64, contentType) {
  const byteCharacters = atob(base64);
  const byteArrays = [];
  for (let offset = 0; offset < byteCharacters.length; offset += 8192) {
    const slice = byteCharacters.slice(offset, offset + 8192);
    const byteNumbers = new Array(slice.length);
    for (let i = 0; i < slice.length; i++) {
      byteNumbers[i] = slice.charCodeAt(i);
    }
    byteArrays.push(new Uint8Array(byteNumbers));
  }
  return new Blob(byteArrays, { type: contentType || 'application/octet-stream' });
}

// Shared processing & upload pipeline for both manual and instant camera uploads
function processAndUploadFiles(filesToUpload, eventName, className, isInstantCamera = false) {
  const loading = document.getElementById('loading');
  const progressContainer = document.getElementById('progressContainer');
  const takePhotoBtn = document.getElementById('takePhotoBtn');
  if (loading) loading.style.display = 'block';
  if (progressContainer) progressContainer.style.display = 'block';
  if (takePhotoBtn) takePhotoBtn.disabled = true;

  updateProgress(0);
  showStatus(
    isInstantCamera
      ? `Photo captured! ${watermarkEnabled ? 'Applying watermark & ' : ''}uploading immediately...`
      : `Preparing files ${watermarkEnabled ? 'with watermark' : 'without watermark'}...`,
    'success'
  );

  const preparedBlobs = [];
  const originalBlobs = [];
  let processedCount = 0;

  filesToUpload.forEach((file, index) => {
    if (file.type.startsWith('image/') && watermarkEnabled) {
      compressPhotoHighQuality(file).then((compressedOrig) => {
        originalBlobs[index] = compressedOrig;
        addWatermarkToImage(file, eventName, className, function(watermarkedFile) {
          preparedBlobs[index] = {
            blob: base64ToBlob(watermarkedFile.data, watermarkedFile.contentType),
            filename: watermarkedFile.filename
          };
          processedCount++;
          updateProgress((processedCount / filesToUpload.length) * 30);

          if (processedCount === filesToUpload.length) {
            uploadToDrive(preparedBlobs, eventName, className, originalBlobs);
          }
        });
      });
    } else if (file.type.startsWith('image/')) {
      compressPhotoHighQuality(file).then((compressedOrig) => {
        preparedBlobs[index] = compressedOrig;
        processedCount++;
        updateProgress((processedCount / filesToUpload.length) * 30);

        if (processedCount === filesToUpload.length) {
          uploadToDrive(preparedBlobs, eventName, className, originalBlobs);
        }
      });
    } else {
      preparedBlobs[index] = {
        blob: file,
        filename: file.name
      };
      processedCount++;
      updateProgress((processedCount / filesToUpload.length) * 30);

      if (processedCount === filesToUpload.length) {
        uploadToDrive(preparedBlobs, eventName, className, originalBlobs);
      }
    }
  });
}

function uploadMultipartWithProgress(formData) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload-multipart', true);

    xhr.upload.onprogress = function(e) {
      if (e.lengthComputable) {
        const uploadPct = 30 + (e.loaded / e.total) * 70;
        updateProgress(uploadPct);
      }
    };

    xhr.onload = function() {
      try {
        const json = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(json);
        } else {
          reject(new Error((json && json.message) || `Server error (${xhr.status})`));
        }
      } catch (err) {
        reject(new Error(`Server error (${xhr.status})`));
      }
    };

    xhr.onerror = function() {
      reject(new Error('Network error during upload. Please check your connection.'));
    };

    xhr.send(formData);
  });
}

async function uploadToDrive(preparedBlobs, eventName, className, originalBlobs = []) {
  const validItems = preparedBlobs.filter(item => item !== undefined);
  const validOriginals = (originalBlobs || []).filter(item => item !== undefined);
  const takePhotoBtn = document.getElementById('takePhotoBtn');

  try {
    const formData = new FormData();
    formData.append('eventName', eventName);
    formData.append('className', className);
    formData.append('addWatermark', watermarkEnabled ? 'true' : 'false');
    validItems.forEach((item) => {
      formData.append('files', item.blob, item.filename);
    });
    validOriginals.forEach((item) => {
      formData.append('originalFiles', item.blob, item.filename);
    });

    const result = await uploadMultipartWithProgress(formData);

    const loading = document.getElementById('loading');
    const progressContainer = document.getElementById('progressContainer');
    if (loading) loading.style.display = 'none';
    if (progressContainer) progressContainer.style.display = 'none';
    if (takePhotoBtn) takePhotoBtn.disabled = false;

    if (result.status === 'success') {
      let message = `<strong>Upload successful!</strong><br>`;
      message += `${result.urls.length} file${result.urls.length !== 1 ? 's' : ''} saved `;
      if (result.withWatermarkFolderUrl && result.withoutWatermarkFolderUrl) {
        message += `into separate folders for <strong>${eventName} &gt; ${className}</strong>:<br>`;
        message += `<div style="margin: 8px 0; display: flex; flex-wrap: wrap; gap: 8px;">`;
        message += `<a href="${result.withWatermarkFolderUrl}" target="_blank" style="font-weight: 600;"><i class="fab fa-whatsapp"></i> With Watermark (WhatsApp)</a>`;
        message += `<a href="${result.withoutWatermarkFolderUrl}" target="_blank" style="font-weight: 600;"><i class="fas fa-folder-open"></i> Without Watermark (Original)</a>`;
        message += `</div>`;
      } else {
        message += result.watermarkApplied ? '<strong>WITH watermark</strong> ' : '<strong>WITHOUT watermark</strong> ';
        message += `to <a href="${result.folderUrl}" target="_blank">${eventName} &gt; ${className}</a><br><br>`;
      }

      message += '<strong>Uploaded files:</strong><ul>';
      result.urls.forEach(function(file) {
        if (file.url) {
          message += `<li><a href="${file.url}" target="_blank">${file.savedName}</a></li>`;
        } else {
          message += `<li>${file.originalName} - <span style="color: var(--error);">${file.error}</span></li>`;
        }
      });
      message += '</ul>';

      showStatus(message, 'success');
      clearSelection(false);

      loadEvents({ silent: true, preserveEvent: eventName, preserveClass: className });
      initializeFolderView();
      loadRecentFolders();
    } else {
      showStatus('Error: ' + result.message, 'error');
    }
  } catch (error) {
    const loading = document.getElementById('loading');
    const progressContainer = document.getElementById('progressContainer');
    if (loading) loading.style.display = 'none';
    if (progressContainer) progressContainer.style.display = 'none';
    if (takePhotoBtn) takePhotoBtn.disabled = false;
    showStatus('Upload Error: ' + error.message, 'error');
  }
}

function readFileAsDataURL(file) {
  return new Promise(function(resolve, reject) {
    const reader = new FileReader();
    reader.onload = function(e) {
      const data = e.target.result.split(',')[1];
      resolve({
        filename: file.name,
        data: data,
        contentType: file.type,
        size: file.size
      });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function handleDragOver(e) {
  e.preventDefault();
  e.stopPropagation();
  const dropArea = document.getElementById('dropArea');
  if (dropArea) dropArea.classList.add('active');
}

function handleDragLeave(e) {
  e.preventDefault();
  e.stopPropagation();
  const dropArea = document.getElementById('dropArea');
  if (dropArea) dropArea.classList.remove('active');
}

function handleDrop(e) {
  e.preventDefault();
  e.stopPropagation();
  const dropArea = document.getElementById('dropArea');
  if (dropArea) dropArea.classList.remove('active');

  const files = e.dataTransfer.files;
  if (files.length) processFiles(files);
}

function handleFileSelect() {
  const fileInput = document.getElementById('fileInput');
  if (fileInput && fileInput.files.length) {
    processFiles(fileInput.files);
  }
}

function processFiles(files) {
  const supportedFiles = Array.from(files).filter(file =>
    file.type.match('image.*') ||
    file.type.match('video.*') ||
    file.name.toLowerCase().endsWith('.pdf')
  );

  if (supportedFiles.length === 0) {
    showStatus('Please select only supported files (images, videos, PDFs)', 'error');
    return;
  }

  const oversizedFiles = supportedFiles.filter(file => file.size > 500 * 1024 * 1024);
  if (oversizedFiles.length > 0) {
    showStatus(`Some files exceed 500MB limit and won't be uploaded: ${oversizedFiles.map(f => f.name).join(', ')}`, 'warning');
  }

  const validFiles = supportedFiles.filter(file => file.size <= 500 * 1024 * 1024);
  validFiles.forEach(file => {
    if (!selectedFiles.some(f => f.name === file.name && f.size === file.size && f.lastModified === file.lastModified)) {
      selectedFiles.push(file);
    }
  });

  updateFilePreview();
  updateFileCount();
}

function updateFilePreview() {
  const preview = document.getElementById('preview');
  if (!preview) return;

  preview.innerHTML = '';
  if (selectedFiles.length === 0) {
    preview.innerHTML = '<p style="grid-column: 1 / -1; text-align: center; color: var(--gray); padding: 2rem;">No files selected</p>';
    return;
  }

  selectedFiles.forEach((file, index) => {
    const previewItem = document.createElement('div');
    previewItem.className = 'preview-item';

    const isImage = file.type.includes('image');
    const isVideo = file.type.includes('video');
    const isPDF = file.name.toLowerCase().endsWith('.pdf');

    let thumbnailContent = '';
    if (isImage) {
      const objectUrl = URL.createObjectURL(file);
      thumbnailContent = `<img src="${objectUrl}" alt="${file.name}" data-index="${index}">`;
    } else if (isVideo) {
      thumbnailContent = `<div style="display: flex; align-items: center; justify-content: center; height: 140px; background-color: var(--light-gray);"><i class="fas fa-play-circle" style="font-size: 2rem; color: var(--primary);"></i></div>`;
    } else if (isPDF) {
      thumbnailContent = `<div style="display: flex; align-items: center; justify-content: center; height: 140px; background-color: var(--error-light);"><i class="fas fa-file-pdf" style="font-size: 2rem; color: var(--error);"></i></div>`;
    }

    previewItem.innerHTML = `
      ${thumbnailContent}
      <button class="remove-btn" onclick="removeFile(${index})"><i class="fas fa-times"></i></button>
      <div class="file-info">
        <div class="file-name" title="${file.name}">${file.name}</div>
        <div class="file-size">${formatFileSize(file.size)}</div>
      </div>
    `;

    preview.appendChild(previewItem);
  });
}

function updateFileCount() {
  const countElement = document.getElementById('fileCount');
  if (!countElement) return;

  const totalSize = selectedFiles.reduce((sum, file) => sum + file.size, 0);
  if (selectedFiles.length === 0) {
    countElement.textContent = '0 files selected';
  } else {
    countElement.textContent = `${selectedFiles.length} file${selectedFiles.length !== 1 ? 's' : ''} selected • ${formatFileSize(totalSize)}`;
  }
}

function removeFile(index) {
  selectedFiles.splice(index, 1);
  updateFilePreview();
  updateFileCount();
}

function clearSelection(askConfirmation = true) {
  if (selectedFiles.length === 0) return;
  if (askConfirmation && !confirm('Are you sure you want to clear all selected files?')) {
    return;
  }
  selectedFiles = [];
  const fileInput = document.getElementById('fileInput');
  if (fileInput) fileInput.value = '';
  updateFilePreview();
  updateFileCount();
  if (askConfirmation) {
    showStatus('Selection cleared', 'success');
  }
}

function updateProgress(percent) {
  const progressBar = document.getElementById('progressBar');
  if (progressBar) {
    progressBar.style.width = Math.round(percent) + '%';
  }
}

function formatFileSize(bytes) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function showStatus(message, type) {
  const statusDiv = document.getElementById('status');
  if (statusDiv) {
    statusDiv.className = `status-${type}`;
    statusDiv.innerHTML = message;
    statusDiv.style.display = 'block';

    if (type === 'success') {
      setTimeout(() => {
        if (statusDiv.className === `status-${type}`) {
          statusDiv.style.display = 'none';
        }
      }, 5000);
    }
  }
}

function toggleWatermark() {
  const toggle = document.getElementById('watermarkToggle');
  const statusText = document.getElementById('watermarkStatusText');

  watermarkEnabled = toggle.checked;
  if (watermarkEnabled) {
    statusText.textContent = 'ON';
    statusText.className = 'watermark-status watermark-on';
    showStatus('Watermark and border will be applied to images', 'success');
  } else {
    statusText.textContent = 'OFF';
    statusText.className = 'watermark-status watermark-off';
    showStatus('Watermark and border will NOT be applied to images', 'warning');
  }
}

// Delete Tab logic
async function loadEventsForDeletion(showRefresh = false) {
  const container = document.getElementById('deleteEventsContainer');
  if (!showRefresh) {
    container.innerHTML = `<div class="loading-delete"><div class="spinner"></div><p>Loading events and classes...</p></div>`;
  }

  try {
    const result = await apiCall('/api/manage/events');
    if (result.status === 'success') {
      displayEventsForDeletion(result.data);
    } else {
      showDeleteTabError(result.message);
    }
  } catch (error) {
    showDeleteTabError(error.message);
  }
}

function displayEventsForDeletion(events) {
  const container = document.getElementById('deleteEventsContainer');

  if (!events || events.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <i class="fas fa-folder-open"></i>
        <h3>No events found</h3>
        <p>No events have been created yet. Upload some files to create events.</p>
        <button class="btn-primary" onclick="switchTab('upload')" style="margin-top: 1rem;">
          <i class="fas fa-cloud-upload-alt"></i> Go to Upload
        </button>
      </div>
    `;
    return;
  }

  eventsForDeletion = events;
  let html = '<div class="events-container">';

  events.forEach((event, eventIndex) => {
    const eventName = event.name || 'Unknown Event';
    const classCount = event.classCount || 0;
    const dateCreated = event.dateCreated ? new Date(event.dateCreated).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Unknown date';

    html += `
      <div class="event-card" id="event-${eventIndex}">
        <div class="event-header">
          <div>
            <div class="event-title">${eventName}</div>
            <div class="event-info">
              <span class="event-info-item"><i class="fas fa-folder"></i> ${classCount} class${classCount !== 1 ? 'es' : ''}</span>
              <span class="event-info-item"><i class="fas fa-calendar-alt"></i> Created: ${dateCreated}</span>
            </div>
          </div>
          <div class="event-actions">
            <a href="${event.url}" target="_blank" class="view-class-btn"><i class="fas fa-external-link-alt"></i> Open</a>
            <button class="delete-event-btn" onclick="showDeleteEventConfirmation('${eventName}', ${eventIndex})"><i class="fas fa-trash-alt"></i> Delete Event</button>
          </div>
        </div>
        <div class="event-details">
          <h4 style="margin-bottom: 1rem; color: var(--gray); font-size: 0.875rem;"><i class="fas fa-users"></i> Classes in this event</h4>
          <div class="classes-list">
    `;

    const classes = event.classes || [];
    if (classes.length === 0) {
      html += `<div style="text-align: center; padding: 1rem; color: var(--gray);"><i class="fas fa-info-circle"></i> No classes in this event</div>`;
    } else {
      classes.forEach((cls, classIndex) => {
        const className = cls.name || 'Unknown Class';
        const fileCount = cls.fileCount || 0;
        const clsDate = cls.dateCreated ? new Date(cls.dateCreated).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Unknown date';

        html += `
          <div class="class-item" id="class-${eventIndex}-${classIndex}">
            <div class="class-info">
              <div class="class-icon"><i class="fas fa-folder"></i></div>
              <div class="class-details">
                <div class="class-name">${className}</div>
                <div class="class-stats">
                  <span><i class="fas fa-file"></i> ${fileCount} files</span>
                  <span><i class="fas fa-calendar-alt"></i> ${clsDate}</span>
                </div>
              </div>
            </div>
            <div class="class-actions">
              <a href="${cls.url}" target="_blank" class="view-class-btn"><i class="fas fa-external-link-alt"></i> Open</a>
              <button class="delete-class-btn" onclick="showDeleteClassConfirmation('${eventName}', '${className}', ${eventIndex}, ${classIndex})"><i class="fas fa-trash-alt"></i> Delete</button>
            </div>
          </div>
        `;
      });
    }

    html += `</div></div></div>`;
  });

  html += '</div>';
  container.innerHTML = html;
}

function showDeleteTabError(message) {
  const container = document.getElementById('deleteEventsContainer');
  container.innerHTML = `
    <div style="color: var(--error); padding: 2rem; text-align: center;">
      <i class="fas fa-exclamation-triangle" style="font-size: 2rem; margin-bottom: 1rem;"></i>
      <p>${message}</p>
      <button onclick="loadEventsForDeletion(true)" class="refresh-btn" style="margin-top: 1rem;">
        <i class="fas fa-sync-alt"></i> Try Again
      </button>
    </div>
  `;
}

function showDeleteEventConfirmation(eventName, eventIndex) {
  currentDeletion = { type: 'event', eventName, eventIndex, className: '', classIndex: -1 };
  const modal = document.getElementById('confirmationModal');
  document.getElementById('modalTitle').textContent = `Delete Event: ${eventName}`;
  document.getElementById('modalMessage').innerHTML = `
    <strong>⚠️ WARNING: This action cannot be undone!</strong><br><br>
    You are about to delete the entire event <strong>"${eventName}"</strong>.<br><br>
    This will delete:
    <ul>
      <li>All class folders within this event</li>
      <li>All files within those class folders</li>
      <li>The event folder itself</li>
    </ul>
    <strong>Are you absolutely sure you want to proceed?</strong>
  `;
  const confirmBtn = document.getElementById('confirmDeleteBtn');
  if (confirmBtn) {
    confirmBtn.disabled = false;
    confirmBtn.innerHTML = '<i class="fas fa-trash-alt"></i> Delete Entire Event';
  }
  modal.style.display = 'flex';
}

function showDeleteClassConfirmation(eventName, className, eventIndex, classIndex) {
  currentDeletion = { type: 'class', eventName, className, eventIndex, classIndex };
  const modal = document.getElementById('confirmationModal');
  document.getElementById('modalTitle').textContent = `Delete Class: ${className}`;
  document.getElementById('modalMessage').innerHTML = `
    <strong>⚠️ WARNING: This action cannot be undone!</strong><br><br>
    You are about to delete class folder <strong>"${className}"</strong> from event <strong>"${eventName}"</strong>.
  `;
  const confirmBtn = document.getElementById('confirmDeleteBtn');
  if (confirmBtn) {
    confirmBtn.disabled = false;
    confirmBtn.innerHTML = '<i class="fas fa-trash-alt"></i> Delete Class Folder';
  }
  modal.style.display = 'flex';
}

function cancelDeletion() {
  document.getElementById('confirmationModal').style.display = 'none';
  const confirmBtn = document.getElementById('confirmDeleteBtn');
  if (confirmBtn) confirmBtn.disabled = false;
  currentDeletion = { type: '', eventName: '', className: '', eventIndex: -1, classIndex: -1 };
}

function confirmDeletion() {
  const confirmBtn = document.getElementById('confirmDeleteBtn');
  if (confirmBtn) {
    confirmBtn.disabled = true;
    confirmBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Deleting...';
  }

  if (currentDeletion.type === 'event') {
    deleteEvent();
  } else if (currentDeletion.type === 'class') {
    deleteClass();
  }
}

async function deleteEvent() {
  try {
    const result = await apiCall(`/api/manage/event/${encodeURIComponent(currentDeletion.eventName)}`, 'DELETE');
    document.getElementById('confirmationModal').style.display = 'none';

    if (result.status === 'success') {
      showStatus(result.message, 'success');
      const eventCard = document.getElementById(`event-${currentDeletion.eventIndex}`);
      if (eventCard) eventCard.style.display = 'none';

      loadEvents();
      initializeFolderView();
      loadRecentFolders();
    } else {
      showStatus('Error: ' + result.message, 'error');
    }
  } catch (error) {
    document.getElementById('confirmationModal').style.display = 'none';
    showStatus('Deletion Error: ' + error.message, 'error');
  } finally {
    const confirmBtn = document.getElementById('confirmDeleteBtn');
    if (confirmBtn) confirmBtn.disabled = false;
    currentDeletion = { type: '', eventName: '', className: '', eventIndex: -1, classIndex: -1 };
  }
}

async function deleteClass() {
  try {
    const result = await apiCall(`/api/manage/class/${encodeURIComponent(currentDeletion.eventName)}/${encodeURIComponent(currentDeletion.className)}`, 'DELETE');
    document.getElementById('confirmationModal').style.display = 'none';

    if (result.status === 'success') {
      showStatus(result.message, 'success');
      const classItem = document.getElementById(`class-${currentDeletion.eventIndex}-${currentDeletion.classIndex}`);
      if (classItem) classItem.style.display = 'none';

      loadEvents();
      initializeFolderView();
      loadRecentFolders();
    } else {
      showStatus('Error: ' + result.message, 'error');
    }
  } catch (error) {
    document.getElementById('confirmationModal').style.display = 'none';
    showStatus('Deletion Error: ' + error.message, 'error');
  } finally {
    const confirmBtn = document.getElementById('confirmDeleteBtn');
    if (confirmBtn) confirmBtn.disabled = false;
    currentDeletion = { type: '', eventName: '', className: '', eventIndex: -1, classIndex: -1 };
  }
}

// WhatsApp tab functionality
function initializeWhatsAppTab() {
  loadWhatsAppEvents();
}

async function loadWhatsAppEvents() {
  const select = document.getElementById('whatsappEventSelect');
  if (select) {
    select.innerHTML = '<option value="">-- Loading Events --</option>';
    select.disabled = true;
  }

  try {
    const result = await apiCall('/api/whatsapp/events');
    if (result.status === 'success' && select) {
      select.innerHTML = '<option value="">-- Select Event --</option>';
      select.disabled = false;

      if (result.data && result.data.length > 0) {
        result.data.forEach(eventName => {
          const option = document.createElement('option');
          option.value = eventName;
          option.textContent = eventName;
          select.appendChild(option);
        });

        select.onchange = function() {
          const eventName = this.value;
          if (eventName) {
            loadWhatsAppClasses(eventName);
          } else {
            const classSelect = document.getElementById('whatsappClassSelect');
            if (classSelect) {
              classSelect.innerHTML = '<option value="">-- Select Class --</option>';
              classSelect.disabled = true;
            }
            document.getElementById('whatsappPreview').textContent = 'Select a folder to preview the WhatsApp message...';
            currentWhatsAppData = null;
            updateWhatsAppButtons(false);
          }
        };
      } else {
        select.innerHTML = '<option value="">-- No Events Found --</option>';
      }
    }
  } catch (error) {
    showStatus('Error loading WhatsApp events: ' + error.message, 'error');
  }
}

async function loadWhatsAppClasses(eventName) {
  const classSelect = document.getElementById('whatsappClassSelect');
  if (classSelect) {
    classSelect.innerHTML = '<option value="">-- Loading Classes --</option>';
    classSelect.disabled = true;
  }

  const preview = document.getElementById('whatsappPreview');
  if (preview) preview.textContent = 'Loading class information...';

  currentWhatsAppData = null;
  updateWhatsAppButtons(false);

  try {
    const result = await apiCall(`/api/whatsapp/classes/${encodeURIComponent(eventName)}`);
    if (result.status === 'success' && classSelect) {
      classSelect.innerHTML = '<option value="">-- Select Class --</option>';
      classSelect.disabled = false;

      if (result.data && result.data.length > 0) {
        result.data.forEach(classInfo => {
          const option = document.createElement('option');
          option.value = classInfo.className;
          option.textContent = classInfo.className;
          option.dataset.url = classInfo.folderUrl;
          classSelect.appendChild(option);
        });

        classSelect.onchange = function() {
          const selectedOption = this.options[this.selectedIndex];
          if (selectedOption.value) {
            const eventSelect = document.getElementById('whatsappEventSelect');
            loadWhatsAppPreview(eventSelect.value, selectedOption.value);
          } else {
            if (preview) preview.textContent = 'Select a folder to preview the WhatsApp message...';
            currentWhatsAppData = null;
            updateWhatsAppButtons(false);
          }
        };
      } else {
        classSelect.innerHTML = '<option value="">-- No Classes Found --</option>';
      }
    }
  } catch (error) {
    showStatus('Error loading classes: ' + error.message, 'error');
  }
}

async function loadWhatsAppPreview(eventName, className) {
  const preview = document.getElementById('whatsappPreview');
  if (preview) preview.textContent = 'Loading preview...';

  updateWhatsAppButtons(false);

  try {
    const result = await apiCall(`/api/whatsapp/info/${encodeURIComponent(eventName)}/${encodeURIComponent(className)}`);
    if (result.status === 'success') {
      currentWhatsAppData = result;
      if (preview) {
        preview.textContent = result.formattedMessage.replace(/\*\*/g, '').replace(/\*/g, '• ');
      }
      updateWhatsAppButtons(true);
      showStatus(`Loaded folder: ${eventName} > ${className}`, 'success');
    } else {
      if (preview) preview.textContent = 'Error: ' + result.message;
      updateWhatsAppButtons(false);
    }
  } catch (error) {
    if (preview) preview.textContent = 'Error: ' + error.message;
    updateWhatsAppButtons(false);
  }
}

function updateWhatsAppButtons(enabled) {
  const copyBtn = document.getElementById('copyWhatsAppBtn');
  const whatsappBtn = document.getElementById('openWhatsAppBtn');

  if (copyBtn) copyBtn.disabled = !enabled;
  if (whatsappBtn) {
    whatsappBtn.disabled = !enabled;
    if (enabled && currentWhatsAppData) {
      whatsappBtn.onclick = function() {
        window.open(currentWhatsAppData.whatsappLink, '_blank', 'noopener,noreferrer');
      };
    }
  }
}

function copyWhatsAppMessage() {
  if (!currentWhatsAppData) return showStatus('Please select a folder first', 'error');

  navigator.clipboard.writeText(currentWhatsAppData.formattedMessage)
    .then(() => {
      showCopyNotification('WhatsApp message copied to clipboard!');
      showStatus('Message copied. You can now paste it in WhatsApp Web or mobile app.', 'success');
    })
    .catch(err => {
      console.error('Failed to copy:', err);
      showStatus('Failed to copy message. Please try again.', 'error');
    });
}

function openWhatsApp() {
  if (!currentWhatsAppData) return showStatus('Please select a folder first', 'error');
  window.open(currentWhatsAppData.whatsappLink, '_blank', 'noopener,noreferrer');
}

/* ==========================================================================
   ADMIN USER MANAGEMENT
   ========================================================================== */

let adminUsersCache = [];
let editingOriginalUsername = '';
let pendingUserPhotoData = '';

function updateUserPhotoPreview(src) {
  const preview = document.getElementById('userPhotoPreview');
  const removeBtn = document.getElementById('removeUserPhotoBtn');
  if (!preview) return;

  if (src) {
    preview.innerHTML = `<img src="${src}" alt="Profile Photo">`;
    if (removeBtn) removeBtn.style.display = 'inline-flex';
  } else {
    preview.innerHTML = '<i class="fas fa-user"></i>';
    if (removeBtn) removeBtn.style.display = 'none';
  }
}

function clearUserPhoto() {
  pendingUserPhotoData = '';
  const input = document.getElementById('newUserPhotoInput');
  if (input) input.value = '';
  updateUserPhotoPreview('');
}

function handleUserPhotoSelect() {
  const input = document.getElementById('newUserPhotoInput');
  if (!input || !input.files || !input.files[0]) return;

  const file = input.files[0];
  const reader = new FileReader();
  reader.onload = function(e) {
    const img = new Image();
    img.onload = function() {
      const size = 200;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');

      const minSide = Math.min(img.width, img.height);
      const sx = (img.width - minSide) / 2;
      const sy = (img.height - minSide) / 2;
      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

      pendingUserPhotoData = canvas.toDataURL('image/jpeg', 0.8);
      updateUserPhotoPreview(pendingUserPhotoData);
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function handleAdminClassSelectChange() {
  const select = document.getElementById('newUserClass');
  const customInput = document.getElementById('newUserClassCustom');
  if (select && customInput) {
    customInput.style.display = select.value === '__custom__' ? 'block' : 'none';
    if (select.value !== '__custom__') customInput.value = '';
  }
}

function handleAdminRoleSelectChange() {
  const select = document.getElementById('newUserDetails');
  const customInput = document.getElementById('newUserDetailsCustom');
  if (select && customInput) {
    customInput.style.display = select.value === '__custom__' ? 'block' : 'none';
    if (select.value !== '__custom__') customInput.value = '';
  }
}

function setSelectOrCustomValue(selectId, customInputId, value) {
  const select = document.getElementById(selectId);
  const customInput = document.getElementById(customInputId);
  if (!select) return;

  const cleanVal = (value || '').trim();
  if (!cleanVal) {
    select.value = '';
    if (customInput) {
      customInput.style.display = 'none';
      customInput.value = '';
    }
    return;
  }

  const hasOption = Array.from(select.options).some(opt => opt.value === cleanVal && opt.value !== '__custom__');
  if (hasOption) {
    select.value = cleanVal;
    if (customInput) {
      customInput.style.display = 'none';
      customInput.value = '';
    }
  } else {
    select.value = '__custom__';
    if (customInput) {
      customInput.style.display = 'block';
      customInput.value = cleanVal;
    }
  }
}

function editUserFromAdmin(index) {
  const user = adminUsersCache[index];
  if (!user) return;

  editingOriginalUsername = user.username;
  pendingUserPhotoData = user.photoUrl || '';

  const titleEl = document.getElementById('userFormTitle');
  const cancelBtn = document.getElementById('cancelEditUserBtn');
  if (titleEl) titleEl.textContent = `Edit User: ${user.fullName || user.username}`;
  if (cancelBtn) cancelBtn.style.display = 'inline-flex';

  document.getElementById('newUserUsername').value = user.username;
  const fullNameEl = document.getElementById('newUserFullName');
  if (fullNameEl) fullNameEl.value = user.fullName || '';
  document.getElementById('newUserPassword').value = user.password;
  setSelectOrCustomValue('newUserClass', 'newUserClassCustom', user.assignedClass || '');
  setSelectOrCustomValue('newUserDetails', 'newUserDetailsCustom', user.details || '');
  updateUserPhotoPreview(pendingUserPhotoData);

  const card = document.getElementById('userEditorCard');
  if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function resetUserForm() {
  editingOriginalUsername = '';
  pendingUserPhotoData = '';
  const titleEl = document.getElementById('userFormTitle');
  const cancelBtn = document.getElementById('cancelEditUserBtn');
  if (titleEl) titleEl.textContent = 'Add or Update User';
  if (cancelBtn) cancelBtn.style.display = 'none';

  document.getElementById('newUserUsername').value = '';
  const fullNameEl = document.getElementById('newUserFullName');
  if (fullNameEl) fullNameEl.value = '';
  document.getElementById('newUserPassword').value = 'Success@123';
  setSelectOrCustomValue('newUserClass', 'newUserClassCustom', '');
  setSelectOrCustomValue('newUserDetails', 'newUserDetailsCustom', '');
  clearUserPhoto();
}

async function loadUsersForAdmin() {
  const container = document.getElementById('usersListContainer');
  if (!container) return;

  container.innerHTML = `<div class="loading-recent"><div class="spinner"></div><p>Loading users from Google Sheet...</p></div>`;

  try {
    const res = await apiCall('/api/users');
    if (res && res.status === 'success') {
      const users = res.data || [];
      adminUsersCache = users;
      if (users.length === 0) {
        container.innerHTML = '<div class="empty-state"><p>No users found in sheet.</p></div>';
        return;
      }

      let html = '<div class="users-list">';
      users.forEach((u, index) => {
        const badgeText = u.assignedClass ? `Class: ${u.assignedClass}` : 'Admin (All Classes)';
        const safeUser = u.username.replace(/'/g, "\\'");
        const displayName = u.fullName ? `${u.fullName}` : u.username;
        const avatarHtml = u.photoUrl
          ? `<img src="${u.photoUrl}" alt="${displayName}">`
          : '<i class="fas fa-user"></i>';

        html += `
          <div class="user-row-card">
            <div class="user-row-left">
              <div class="user-list-avatar">${avatarHtml}</div>
              <div class="user-row-info">
                <div class="user-row-name">
                  <span>${displayName}</span>
                  <span class="assigned-class-badge">${badgeText}</span>
                </div>
                <div class="user-row-meta">
                  Mobile/ID: <strong>${u.username}</strong> • Password: <strong>${u.password}</strong>${u.details ? ` • ${u.details}` : ''}
                </div>
              </div>
            </div>
            <div class="user-row-actions">
              <button type="button" class="edit-user-btn" onclick="editUserFromAdmin(${index})">
                <i class="fas fa-edit"></i> Edit
              </button>
              <button type="button" class="delete-class-btn" onclick="deleteUserFromAdmin('${safeUser}')">
                <i class="fas fa-trash-alt"></i> Remove
              </button>
            </div>
          </div>
        `;
      });
      html += '</div>';
      container.innerHTML = html;
    } else {
      container.innerHTML = `<div class="empty-state"><p>${(res && res.message) || 'Failed to load users'}</p></div>`;
    }
  } catch (err) {
    container.innerHTML = `<div class="empty-state"><p>Error: ${err.message}</p></div>`;
  }
}

async function saveUserFromAdmin() {
  const usernameEl = document.getElementById('newUserUsername');
  const fullNameEl = document.getElementById('newUserFullName');
  const passwordEl = document.getElementById('newUserPassword');
  const classEl = document.getElementById('newUserClass');
  const classCustomEl = document.getElementById('newUserClassCustom');
  const detailsEl = document.getElementById('newUserDetails');
  const detailsCustomEl = document.getElementById('newUserDetailsCustom');
  const saveBtn = document.getElementById('saveUserBtn');

  const username = usernameEl ? usernameEl.value.trim() : '';
  const fullName = fullNameEl ? fullNameEl.value.trim() : '';
  const password = (passwordEl ? passwordEl.value.trim() : '') || (fullName ? 'Success@123' : '');
  const assignedClass = classEl
    ? (classEl.value === '__custom__' ? (classCustomEl ? classCustomEl.value.trim() : '') : classEl.value.trim())
    : '';
  const details = detailsEl
    ? (detailsEl.value === '__custom__' ? (detailsCustomEl ? detailsCustomEl.value.trim() : '') : detailsEl.value.trim())
    : '';

  if (!username) {
    showNoticePopup('Please enter a mobile number or username', 'newUserUsername');
    return;
  }
  if (!password) {
    showNoticePopup('Please enter a password', 'newUserPassword');
    return;
  }

  if (saveBtn) saveBtn.disabled = true;
  try {
    const res = await apiCall('/api/users', 'POST', {
      username,
      fullName,
      password,
      assignedClass,
      details,
      photoUrl: pendingUserPhotoData,
      originalUsername: editingOriginalUsername
    });
    if (res && res.status === 'success') {
      showCopyNotification(res.message || 'User saved!');
      resetUserForm();
      loadUsersForAdmin();
    } else {
      showNoticePopup((res && res.message) || 'Failed to save user', '', 'Error');
    }
  } catch (err) {
    showNoticePopup('Error saving user: ' + err.message, '', 'Error');
  } finally {
    if (saveBtn) saveBtn.disabled = false;
  }
}

async function deleteUserFromAdmin(username) {
  if (!confirm(`Remove user "${username}" from Google Sheet?`)) return;
  try {
    const res = await apiCall(`/api/users/${encodeURIComponent(username)}`, 'DELETE');
    if (res && res.status === 'success') {
      showCopyNotification(res.message || 'User removed');
      loadUsersForAdmin();
    } else {
      showNoticePopup((res && res.message) || 'Failed to remove user', '', 'Error');
    }
  } catch (err) {
    showNoticePopup('Error removing user: ' + err.message, '', 'Error');
  }
}

async function applyDefaultPasswordToAllNamedUsers() {
  if (!confirm('Set default password "Success@123" for all users who have a Full Name in the sheet? They will be required to change it on their next login.')) {
    return;
  }
  try {
    const res = await apiCall('/api/users/apply-default-password', 'POST');
    if (res && res.status === 'success') {
      showCopyNotification(res.message || 'Default password applied!');
      loadUsersForAdmin();
    } else {
      showNoticePopup((res && res.message) || 'Failed to apply default password', '', 'Error');
    }
  } catch (err) {
    showNoticePopup('Error: ' + err.message, '', 'Error');
  }
}

/* ==========================================================================
   MY PROFILE (SELF-SERVICE FOR ALL USERS)
   ========================================================================== */

function updateMyProfilePhotoPreview(src) {
  const preview = document.getElementById('myProfilePhotoPreview');
  const removeBtn = document.getElementById('removeMyProfilePhotoBtn');
  if (!preview) return;
  if (src) {
    preview.innerHTML = `<img src="${src}" alt="My Profile Photo">`;
    if (removeBtn) removeBtn.style.display = 'inline-flex';
  } else {
    preview.innerHTML = '<i class="fas fa-user"></i>';
    if (removeBtn) removeBtn.style.display = 'none';
  }
}

function clearMyProfilePhoto() {
  myProfilePendingPhoto = '';
  const input = document.getElementById('myProfilePhotoInput');
  if (input) input.value = '';
  updateMyProfilePhotoPreview('');
}

function handleMyProfilePhotoSelect() {
  const input = document.getElementById('myProfilePhotoInput');
  if (!input || !input.files || !input.files[0]) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    const img = new Image();
    img.onload = function() {
      const size = 200;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const minSide = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - minSide) / 2, (img.height - minSide) / 2, minSide, minSide, 0, 0, size, size);
      myProfilePendingPhoto = canvas.toDataURL('image/jpeg', 0.8);
      updateMyProfilePhotoPreview(myProfilePendingPhoto);
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(input.files[0]);
}

function openMyProfileModal() {
  const modal = document.getElementById('myProfileModal');
  const errEl = document.getElementById('myProfileError');
  if (errEl) errEl.style.display = 'none';

  document.getElementById('myProfileUsername').value = currentUserProfile.username || '';
  document.getElementById('myProfileClass').value = currentUserProfile.assignedClass || 'Admin (All Classes)';
  document.getElementById('myProfileFullName').value = currentUserProfile.fullName || '';
  const detailsEl = document.getElementById('myProfileDetails');
  if (detailsEl) {
    detailsEl.value = currentUserProfile.details || '';
    detailsEl.disabled = !window._isSuperAdmin;
  }
  document.getElementById('myProfileNewPassword').value = '';

  myProfilePendingPhoto = currentUserProfile.photoUrl || '';
  updateMyProfilePhotoPreview(myProfilePendingPhoto);

  if (typeof refreshProfileDeviceLockUI === 'function') refreshProfileDeviceLockUI();
  if (modal) modal.style.display = 'flex';
}

function closeMyProfileModal() {
  const modal = document.getElementById('myProfileModal');
  if (modal) modal.style.display = 'none';
}

async function saveMyProfile() {
  const fullName = document.getElementById('myProfileFullName').value.trim();
  const details = window._isSuperAdmin
    ? document.getElementById('myProfileDetails').value.trim()
    : (currentUserProfile.details || '');
  const newPassword = document.getElementById('myProfileNewPassword').value.trim();
  const errEl = document.getElementById('myProfileError');
  const btn = document.getElementById('saveMyProfileBtn');

  if (newPassword && newPassword.length < 6) {
    if (errEl) {
      errEl.textContent = 'New password must be at least 6 characters.';
      errEl.style.display = 'block';
    }
    return;
  }
  if (newPassword === 'Success@123') {
    if (errEl) {
      errEl.textContent = 'Please choose a password different from Success@123.';
      errEl.style.display = 'block';
    }
    return;
  }

  if (errEl) errEl.style.display = 'none';
  if (btn) btn.disabled = true;

  try {
    const res = await apiCall('/api/auth/profile', 'POST', {
      fullName,
      details,
      photoUrl: myProfilePendingPhoto,
      newPassword
    });
    if (res && res.status === 'success') {
      const updated = res.user || {};
      currentUserProfile.fullName = updated.fullName !== undefined ? updated.fullName : fullName;
      currentUserProfile.details = updated.details !== undefined ? updated.details : details;
      currentUserProfile.photoUrl = updated.photoUrl !== undefined ? updated.photoUrl : myProfilePendingPhoto;

      const displayName = currentUserProfile.fullName || currentUserProfile.username || 'Admin';
      updateHeaderUserGreeting(displayName, currentUserProfile.assignedClass);

      const headerAvatar = document.getElementById('headerUserAvatar');
      if (headerAvatar) {
        headerAvatar.innerHTML = currentUserProfile.photoUrl
          ? `<img src="${currentUserProfile.photoUrl}" alt="${displayName}" class="user-avatar-img">`
          : '<i class="fas fa-user-shield"></i>';
      }

      closeMyProfileModal();
      showCopyNotification(res.message || 'Profile updated!');
    } else if (errEl) {
      errEl.textContent = (res && res.message) || 'Failed to update profile';
      errEl.style.display = 'block';
    }
  } catch (err) {
    if (errEl) {
      errEl.textContent = 'Error: ' + err.message;
      errEl.style.display = 'block';
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

/* ==========================================================================
   DEVICE PUSH NOTIFICATION MAPPING (5-MIN PERIOD & 04:30 PM HOMEWORK ALERTS)
   ========================================================================== */

function getOrCreateDeviceKey() {
  try {
    let key = localStorage.getItem('mysuccess_device_id');
    if (!key) {
      key = (window.crypto && typeof window.crypto.randomUUID === 'function')
        ? window.crypto.randomUUID()
        : ('dev-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10));
      localStorage.setItem('mysuccess_device_id', key);
    }
    return key;
  } catch (e) {
    return 'dev-browser-' + Math.random().toString(36).slice(2, 10);
  }
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function updatePushAlertUiState(stateText, color) {
  const label = document.getElementById('pushAlertToggleText');
  const icon = document.getElementById('pushAlertIcon');
  if (label) label.textContent = stateText;
  if (icon) icon.style.color = color || '';
}

async function syncDevicePushSubscription() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    updatePushAlertUiState('No Push', '#94a3b8');
    return false;
  }
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const keyRes = await apiCall('/api/push/vapid-public-key');
    if (!keyRes || keyRes.status !== 'success' || !keyRes.publicKey) {
      return false;
    }
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(keyRes.publicKey)
    });
  }
  const res = await apiCall('/api/push/subscribe', 'POST', {
    deviceKey: getOrCreateDeviceKey(),
    subscription: sub.toJSON ? sub.toJSON() : sub,
    userAgent: navigator.userAgent
  });
  if (res && res.status === 'success') {
    updatePushAlertUiState('Alerts On', '#86efac');
    return true;
  }
  return false;
}

async function initDevicePushMapping() {
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    updatePushAlertUiState('No Push', '#94a3b8');
    return;
  }
  if (Notification.permission === 'granted') {
    try {
      await syncDevicePushSubscription();
    } catch (err) {
      console.warn('Auto push mapping failed:', err);
    }
  } else if (Notification.permission === 'denied') {
    updatePushAlertUiState('Alerts Blocked', '#fca5a5');
  } else {
    updatePushAlertUiState('Enable Alerts', '#fde047');
  }
}

async function toggleDevicePushAlerts() {
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    showStatus('Push notifications are not supported on this browser.', 'error');
    return;
  }
  if (Notification.permission === 'denied') {
    showStatus('Notifications are blocked in your browser settings. Please allow notifications for this site.', 'error');
    return;
  }
  if (Notification.permission === 'default') {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      updatePushAlertUiState(perm === 'denied' ? 'Alerts Blocked' : 'Enable Alerts', perm === 'denied' ? '#fca5a5' : '#fde047');
      return;
    }
  }
  try {
    const ok = await syncDevicePushSubscription();
    if (ok) {
      const testRes = await apiCall('/api/push/test', 'POST', {});
      if (testRes && testRes.status === 'success') {
        showCopyNotification('Device mapped & test notification sent!');
      } else {
        showCopyNotification('Device mapped for class & homework alerts!');
      }
    }
  } catch (err) {
    showStatus('Could not enable alerts: ' + err.message, 'error');
  }
}

/* ==========================================================================
   REAL-TIME AUTO REFRESH ACROSS LOGINS (SSE)
   ========================================================================== */

let liveSyncSource = null;
const liveSyncTimers = {};

function triggerLiveDomainRefresh(domain) {
  if (!domain) return;
  if (liveSyncTimers[domain]) clearTimeout(liveSyncTimers[domain]);
  liveSyncTimers[domain] = setTimeout(async () => {
    try {
      if (domain === 'homework') {
        if (typeof loadMyHomeworkList === 'function') loadMyHomeworkList();
        if (typeof loadHomeworkHistory === 'function') loadHomeworkHistory();
        if (typeof loadConsolidatedHomework === 'function') loadConsolidatedHomework();
        if (typeof loadHomeworkTracker === 'function') loadHomeworkTracker();
      } else if (domain === 'liveClasses') {
        if (typeof loadLiveClasses === 'function') loadLiveClasses(true);
        if (typeof loadAttendanceSummary === 'function') loadAttendanceSummary();
        if (typeof loadSubstitutionBoard === 'function') loadSubstitutionBoard();
        if (typeof checkMySubstitutionNotifications === 'function') checkMySubstitutionNotifications();
      } else if (domain === 'examination') {
        if (typeof loadExaminationData === 'function') loadExaminationData();
      } else if (domain === 'gallery') {
        if (typeof loadEvents === 'function') loadEvents();
        if (typeof loadRecentFolders === 'function') loadRecentFolders(false);
        if (typeof loadEventsForDeletion === 'function') loadEventsForDeletion(false);
        if (typeof loadWhatsAppEvents === 'function') loadWhatsAppEvents();
        const albumTab = document.getElementById('albumTab');
        if (albumTab && albumTab.classList.contains('active') && typeof loadAlbumMedia === 'function') {
          loadAlbumMedia(true);
        }
      } else if (domain === 'users') {
        if (typeof loadUsersForAdmin === 'function') loadUsersForAdmin();
      } else if (domain === 'branding') {
        if (typeof loadAppBranding === 'function') loadAppBranding();
      }
    } catch (err) {
      console.warn('Auto-refresh error for', domain, err);
    }
  }, 300);
}

function initRealtimeLiveSync() {
  if (typeof EventSource === 'undefined') return;
  if (liveSyncSource && liveSyncSource.readyState !== EventSource.CLOSED) return;

  try {
    liveSyncSource = new EventSource('/api/live-sync');
    liveSyncSource.onmessage = (event) => {
      if (!event || !event.data) return;
      try {
        const msg = JSON.parse(event.data);
        if (msg && msg.domain === 'secretChat') {
          if (typeof handleSecretChatLiveEvent === 'function') {
            handleSecretChatLiveEvent(msg);
          }
        } else if (msg && msg.domain === 'secretChatPresence') {
          if (typeof handleSecretChatPresenceEvent === 'function') {
            handleSecretChatPresenceEvent(msg);
          }
        } else if (msg && msg.domain === 'secretChatActivity') {
          if (typeof handleSecretChatActivityEvent === 'function') {
            handleSecretChatActivityEvent(msg);
          }
        } else if (msg && msg.domain === 'secretChatTheme') {
          if (typeof handleSecretChatThemeEvent === 'function') {
            handleSecretChatThemeEvent(msg);
          }
        } else if (msg && msg.domain === 'secretChatAccess') {
          if (typeof refreshSecretChatAccessState === 'function') {
            refreshSecretChatAccessState();
          }
        } else if (msg && msg.domain === 'suggestionNew') {
          if (typeof handleSuggestionLiveEvent === 'function') {
            handleSuggestionLiveEvent(msg);
          }
        } else if (msg && msg.domain) {
          triggerLiveDomainRefresh(msg.domain);
        }
      } catch (e) {}
    };
    liveSyncSource.onerror = () => {
      // Browser EventSource automatically reconnects; close & retry cleanly if permanently closed
      if (liveSyncSource && liveSyncSource.readyState === EventSource.CLOSED) {
        liveSyncSource = null;
        setTimeout(initRealtimeLiveSync, 5000);
      }
    };
  } catch (err) {
    console.warn('Live sync init failed:', err);
  }
}

if (!window._liveSyncVisibilityWired) {
  window._liveSyncVisibilityWired = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      const mainApp = document.getElementById('mainApp');
      if (mainApp && mainApp.style.display !== 'none') {
        initRealtimeLiveSync();
        if (typeof loadLiveClasses === 'function' && window._activeAppSection === 'liveClasses') {
          loadLiveClasses(true);
        }
      }
    }
  });
}

/* ==========================================================================
   PHOTO & VIDEO ALBUM VIEWER + LIGHTBOX
   ========================================================================== */

let albumAllItems = [];
let albumFilteredItems = [];
let albumMediaTypeFilter = 'all';
let albumLightboxIndex = -1;
let albumLoadedOnce = false;
let albumVisibleLimit = 48;
let albumSlideshowTimer = null;
let albumSlideshowPlaying = false;

function escapeAlbumHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function loadAlbumMedia(forceRefresh = false) {
  const grid = document.getElementById('albumGrid');
  if (!grid) return;
  if (albumLoadedOnce && !forceRefresh && albumAllItems.length > 0) {
    renderAlbumGrid();
    return;
  }
  grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:30px;color:#64748b;"><i class="fas fa-spinner fa-spin"></i> Loading photos &amp; videos...</div>';
  try {
    const res = await apiCall('/api/album');
    if (!res || res.status !== 'success') {
      grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:30px;color:#dc2626;">Could not load album media.</div>';
      return;
    }
    albumLoadedOnce = true;
    albumAllItems = Array.isArray(res.items) ? res.items : [];

    const evSel = document.getElementById('albumFilterEvent');
    const clsSel = document.getElementById('albumFilterClass');
    if (evSel) {
      const prev = evSel.value;
      const events = res.events || [];
      evSel.innerHTML = '<option value="">All Events</option>' +
        events.map(e => `<option value="${escapeAlbumHtml(e)}">${escapeAlbumHtml(e)}</option>`).join('');
      if (prev && events.includes(prev)) evSel.value = prev;
    }
    if (clsSel) {
      const prev = clsSel.value;
      const classes = res.classes || [];
      clsSel.innerHTML = '<option value="">All Classes</option>' +
        classes.map(c => `<option value="${escapeAlbumHtml(c)}">${escapeAlbumHtml(c)}</option>`).join('');
      if (prev && classes.includes(prev)) clsSel.value = prev;
    }
    renderAlbumGrid();
  } catch (err) {
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:30px;color:#dc2626;">Error loading album: ' + escapeAlbumHtml(err.message) + '</div>';
  }
}

function setAlbumMediaTypeFilter(type, btnEl) {
  albumMediaTypeFilter = type || 'all';
  albumVisibleLimit = 48;
  document.querySelectorAll('.album-pill').forEach(b => b.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  renderAlbumGrid();
}

function loadMoreAlbumItems() {
  albumVisibleLimit += 48;
  renderAlbumGrid(true);
}

function renderAlbumGrid(keepLimit = false) {
  const grid = document.getElementById('albumGrid');
  const badge = document.getElementById('albumCountBadge');
  if (!grid) return;

  if (!keepLimit) albumVisibleLimit = 48;

  const fEvent = ((document.getElementById('albumFilterEvent') || {}).value || '').toLowerCase();
  const fClass = ((document.getElementById('albumFilterClass') || {}).value || '').toLowerCase();

  albumFilteredItems = albumAllItems.filter(item => {
    if (fEvent && String(item.eventName || '').toLowerCase() !== fEvent) return false;
    if (fClass && String(item.className || '').toLowerCase() !== fClass) return false;
    if (albumMediaTypeFilter === 'photo' && item.mediaType !== 'photo') return false;
    if (albumMediaTypeFilter === 'video' && item.mediaType !== 'video') return false;
    return true;
  });

  if (badge) {
    badge.textContent = `${albumFilteredItems.length} item${albumFilteredItems.length === 1 ? '' : 's'}`;
  }

  if (albumFilteredItems.length === 0) {
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:36px;color:#64748b;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:12px;">No photos or videos found for this filter.</div>';
    return;
  }

  const visible = albumFilteredItems.slice(0, albumVisibleLimit);
  const cardsHtml = visible.map((item, idx) => {
    const thumb = String(item.thumbUrl || '').replace(/=w\d+$/i, '=w300');
    return `
    <div class="album-card" onclick="openAlbumLightbox(${idx})">
      <div class="album-thumb-wrap">
        <img src="${escapeAlbumHtml(thumb)}" alt="${escapeAlbumHtml(item.fileName)}" loading="lazy" decoding="async"
          onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';">
        <div class="album-thumb-fallback" style="display:none;">
          <i class="fas ${item.mediaType === 'video' ? 'fa-film' : 'fa-image'}"></i>
        </div>
        ${item.mediaType === 'video' ? '<div class="album-video-badge"><i class="fas fa-play"></i> Video</div>' : ''}
      </div>
      <div class="album-card-meta">
        <div class="album-card-event">${escapeAlbumHtml(item.eventName || 'Event')}</div>
        <div class="album-card-sub">${escapeAlbumHtml(item.className || '')}</div>
      </div>
    </div>
  `;
  }).join('');

  const remaining = albumFilteredItems.length - visible.length;
  const moreHtml = remaining > 0
    ? `<div style="grid-column:1/-1;text-align:center;padding:12px 0;">
         <button type="button" class="btn-secondary lc-inline-btn" onclick="loadMoreAlbumItems()" style="padding:8px 20px;font-weight:700;">
           <i class="fas fa-chevron-down"></i> Load More (${remaining} remaining)
         </button>
       </div>`
    : '';
  grid.innerHTML = cardsHtml + moreHtml;
}

function openAlbumLightbox(idx) {
  if (idx < 0 || idx >= albumFilteredItems.length) return;
  albumLightboxIndex = idx;
  const modal = document.getElementById('albumLightboxModal');
  if (typeof refreshProfileDeviceLockUI === 'function') refreshProfileDeviceLockUI();
  if (modal) modal.style.display = 'flex';
  renderAlbumLightboxItem();
}

function closeAlbumLightbox() {
  stopAlbumSlideshow();
  const modal = document.getElementById('albumLightboxModal');
  const wrap = document.getElementById('albumLbMediaWrap');
  if (wrap) wrap.innerHTML = '';
  if (modal) modal.style.display = 'none';
  albumLightboxIndex = -1;
}

function navigateAlbumLightbox(delta) {
  if (albumFilteredItems.length === 0) return;
  albumLightboxIndex = (albumLightboxIndex + delta + albumFilteredItems.length) % albumFilteredItems.length;
  renderAlbumLightboxItem();
  if (albumSlideshowPlaying) {
    scheduleNextAlbumSlide();
  }
}

function getAlbumSlideshowIntervalMs() {
  const sel = document.getElementById('albumLbSpeedSelect');
  const v = sel ? parseInt(sel.value, 10) : 5000;
  return isNaN(v) || v < 1500 ? 5000 : v;
}

function updateAlbumSlideshowBtnUi() {
  const btn = document.getElementById('albumLbPlayBtn');
  if (!btn) return;
  if (albumSlideshowPlaying) {
    btn.classList.add('is-playing');
    btn.innerHTML = '<i class="fas fa-pause"></i> Pause';
  } else {
    btn.classList.remove('is-playing');
    btn.innerHTML = '<i class="fas fa-play"></i> Auto Play';
  }
}

function scheduleNextAlbumSlide() {
  if (albumSlideshowTimer) clearTimeout(albumSlideshowTimer);
  if (!albumSlideshowPlaying) return;
  const current = albumFilteredItems[albumLightboxIndex];
  const baseMs = getAlbumSlideshowIntervalMs();
  const delayMs = (current && current.mediaType === 'video') ? Math.max(baseMs, 12000) : baseMs;
  albumSlideshowTimer = setTimeout(() => {
    if (!albumSlideshowPlaying) return;
    navigateAlbumLightbox(1);
  }, delayMs);
}

function startAlbumSlideshow() {
  if (!albumFilteredItems || albumFilteredItems.length === 0) {
    showStatus('No photos or videos available for slideshow.', 'warning');
    return;
  }
  if (albumLightboxIndex < 0) {
    openAlbumLightbox(0);
  }
  albumSlideshowPlaying = true;
  updateAlbumSlideshowBtnUi();
  scheduleNextAlbumSlide();
}

function stopAlbumSlideshow() {
  albumSlideshowPlaying = false;
  if (albumSlideshowTimer) {
    clearTimeout(albumSlideshowTimer);
    albumSlideshowTimer = null;
  }
  updateAlbumSlideshowBtnUi();
}

function toggleAlbumSlideshow() {
  if (albumSlideshowPlaying) {
    stopAlbumSlideshow();
  } else {
    startAlbumSlideshow();
  }
}

function onAlbumSlideshowSpeedChange() {
  if (albumSlideshowPlaying) {
    scheduleNextAlbumSlide();
  }
}

/* ==========================================================================
   PRIVATE 1-TO-1 SECRET CHAT + CUSTOM ICON
   ========================================================================== */

let secretChatPeersList = [];

function renderSecretChatIconHtml(val) {
  const s = String(val || '').trim();
  if (!s) return '<i class="fas fa-bookmark"></i>';
  if (s.startsWith('fa') || s.startsWith('fas ') || s.startsWith('far ') || s.startsWith('fab ')) {
    const cls = s.includes(' ') ? s : `fas ${s}`;
    return `<i class="${escapeAlbumHtml(cls)}"></i>`;
  }
  return `<span>${escapeAlbumHtml(s)}</span>`;
}

function initSecretChatIcon() {
  let saved = '';
  try { saved = localStorage.getItem('mysuccess_secret_chat_icon') || ''; } catch (e) {}
  const html = renderSecretChatIconHtml(saved);
  const topEl = document.getElementById('secretChatDisplayIcon');
  const modalEl = document.getElementById('secretChatModalIcon');
  if (topEl) topEl.innerHTML = html;
  if (modalEl) modalEl.innerHTML = html;
}

function setSecretChatCustomIcon(val, isFaClass = false) {
  const clean = String(val || '').trim();
  if (!clean) return;
  try { localStorage.setItem('mysuccess_secret_chat_icon', clean); } catch (e) {}
  initSecretChatIcon();
  const box = document.getElementById('secretChatIconPickerBox');
  if (box) box.style.display = 'none';
  showCopyNotification('Display icon updated!');
}

function applyCustomSecretChatIcon() {
  const inp = document.getElementById('secretChatCustomIconInput');
  const val = (inp && inp.value || '').trim();
  if (!val) return;
  setSecretChatCustomIcon(val);
}

function toggleSecretChatIconPicker() {
  const box = document.getElementById('secretChatIconPickerBox');
  if (!box) return;
  box.style.display = box.style.display === 'none' ? 'block' : 'none';
}

async function refreshSecretChatAccessState() {
  try {
    const authStatus = await apiCall('/api/auth/status');
    if (!authStatus || !authStatus.isAuthenticated) return;
    window._secretChatAllowed = !window._isLiveViewOnly && (!!authStatus.secretChatAllowed || !!window._isSuperAdmin);
    const scWrap = document.getElementById('secretChatTriggerWrap');
    if (scWrap) scWrap.style.display = window._secretChatAllowed ? 'inline' : 'none';
    if (!window._secretChatAllowed) {
      closeSecretChatModal();
    } else {
      initSecretChatIcon();
      if (typeof checkSecretChatUnread === 'function') checkSecretChatUnread();
    }
  } catch (e) {}
}

async function toggleSecretChatAccessBox() {
  const box = document.getElementById('secretChatAccessBox');
  if (!box) return;
  const open = box.style.display === 'none';
  box.style.display = open ? 'block' : 'none';
  if (open) {
    await loadSecretChatAccessUsers();
  }
}

let secretChatAllUsersForAccess = [];

async function loadSecretChatAccessUsers() {
  const listEl = document.getElementById('secretChatAccessList');
  const selEl = document.getElementById('secretChatGrantSelect');
  if (!listEl || !selEl) return;
  listEl.innerHTML = '<div style="font-size:0.78rem;color:#64748b;">Loading...</div>';
  try {
    const res = await apiCall('/api/secret-chat/access');
    if (!res || res.status !== 'success' || !Array.isArray(res.users)) {
      listEl.innerHTML = '<div style="font-size:0.78rem;color:#dc2626;">Could not load access list.</div>';
      return;
    }
    secretChatAllUsersForAccess = res.users;
    renderSecretChatAccessUi();
  } catch (err) {
    listEl.innerHTML = '<div style="font-size:0.78rem;color:#dc2626;">Error loading access list.</div>';
  }
}

function renderSecretChatAccessUi() {
  const listEl = document.getElementById('secretChatAccessList');
  const selEl = document.getElementById('secretChatGrantSelect');
  if (!listEl || !selEl) return;

  const granted = secretChatAllUsersForAccess.filter(u => u.allowed);
  const notGranted = secretChatAllUsersForAccess.filter(u => !u.allowed);

  selEl.innerHTML = '<option value="">Select user to grant access...</option>' +
    notGranted.map(u => `<option value="${escapeAlbumHtml(u.username)}">${escapeAlbumHtml(u.fullName)}${u.designation ? ' (' + escapeAlbumHtml(u.designation) + ')' : ''}</option>`).join('');

  if (granted.length === 0) {
    listEl.innerHTML = '<span style="font-size:0.76rem;color:#64748b;">No users assigned yet. Select a user above and click Grant.</span>';
  } else {
    listEl.innerHTML = granted.map(u => `
      <span style="display:inline-flex;align-items:center;gap:6px;background:#ffffff;border:1px solid #93c5fd;color:#1e3a8a;padding:4px 9px;border-radius:999px;font-size:0.76rem;font-weight:700;">
        <span>${escapeAlbumHtml(u.fullName)}</span>
        <button type="button" onclick="revokeSecretChatUserAccess('${escapeAlbumHtml(u.username)}')" title="Remove access" style="background:none;border:none;color:#dc2626;font-weight:800;cursor:pointer;padding:0;width:auto!important;line-height:1;">&times;</button>
      </span>
    `).join('');
  }
}

function showSecretChatAccessMsg(msg, isErr = false) {
  const el = document.getElementById('secretChatAccessStatus');
  if (!el) return;
  el.textContent = msg;
  el.style.color = isErr ? '#dc2626' : '#15803d';
  el.style.display = 'block';
  setTimeout(() => { el.style.display = 'none'; }, 3500);
}

async function persistSecretChatAllowedList(nextAllowed) {
  const btn = document.getElementById('secretChatAccessSaveBtn');
  if (btn) btn.disabled = true;
  try {
    const res = await apiCall('/api/secret-chat/access', 'POST', { allowedUsers: nextAllowed });
    if (res && res.status === 'success') {
      const savedSet = new Set((res.allowedUsers || nextAllowed).map(x => String(x).toLowerCase()));
      secretChatAllUsersForAccess.forEach(u => {
        u.allowed = savedSet.has(String(u.username).toLowerCase());
      });
      renderSecretChatAccessUi();
      await loadSecretChatPeers();
      showSecretChatAccessMsg('Access updated!', false);
    } else {
      showSecretChatAccessMsg((res && res.message) || 'Failed to save access.', true);
    }
  } catch (err) {
    showSecretChatAccessMsg('Error: ' + err.message, true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function grantSecretChatUserAccess() {
  const selEl = document.getElementById('secretChatGrantSelect');
  const uname = selEl ? selEl.value.trim() : '';
  if (!uname) {
    showSecretChatAccessMsg('Please select a user first.', true);
    return;
  }
  const current = secretChatAllUsersForAccess.filter(u => u.allowed).map(u => u.username);
  if (!current.includes(uname)) current.push(uname);
  await persistSecretChatAllowedList(current);
}

async function revokeSecretChatUserAccess(uname) {
  const next = secretChatAllUsersForAccess
    .filter(u => u.allowed && String(u.username).toLowerCase() !== String(uname).toLowerCase())
    .map(u => u.username);
  await persistSecretChatAllowedList(next);
}

async function checkSecretChatUnread() {
  if (!window._secretChatAllowed) return;
  try {
    const res = await apiCall('/api/secret-chat/unread');
    const dot = document.getElementById('secretChatUnreadDot');
    if (dot) {
      dot.style.display = (res && res.status === 'success' && res.unreadCount > 0) ? 'block' : 'none';
    }
  } catch (e) {}
}

function getSecretChatAutoDelKey() {
  const me = String(window._currentUsername || '').trim().toLowerCase() || 'anon';
  return `scAutoDelete_${me}`;
}

function isSecretChatAutoDeleteEnabled() {
  try {
    return localStorage.getItem(getSecretChatAutoDelKey()) === '1';
  } catch (e) {
    return false;
  }
}

function updateSecretChatAutoDelUi() {
  const btn = document.getElementById('secretChatAutoDelBtn');
  if (!btn) return;
  const on = isSecretChatAutoDeleteEnabled();
  btn.innerHTML = `<i class="fas fa-fire"></i> Auto-Del: ${on ? 'ON' : 'OFF'}`;
  btn.style.background = on ? '#7c2d12' : '#242f3d';
  btn.style.color = on ? '#fed7aa' : '#94a3b8';
  btn.style.borderColor = on ? '#ea580c' : '#334155';
}

function toggleSecretChatAutoDelete() {
  try {
    const next = !isSecretChatAutoDeleteEnabled();
    localStorage.setItem(getSecretChatAutoDelKey(), next ? '1' : '0');
  } catch (e) {}
  updateSecretChatAutoDelUi();
}

const SECRET_CHAT_BG_PRESETS = {
  default: [10, 18, 30],
  ocean: [12, 74, 110],
  aurora: [49, 46, 129],
  emerald: [6, 78, 59],
  sunset: [124, 45, 18],
  rose: [76, 5, 25],
  midnight: [2, 6, 23]
};
let _scCurrentTheme = { bg: 'default', opacity: 0.76, bgImageUrl: '' };

function applySecretChatTheme(theme) {
  const t = theme || {};
  const bgKey = SECRET_CHAT_BG_PRESETS[t.bg] ? t.bg : 'default';
  const opacity = Math.min(0.96, Math.max(0.25, Number(t.opacity) || 0.76));
  const bgImageUrl = t.bgImageUrl !== undefined ? String(t.bgImageUrl || '') : (_scCurrentTheme.bgImageUrl || '');
  _scCurrentTheme = { bg: bgKey, opacity, bgImageUrl };

  const rgb = SECRET_CHAT_BG_PRESETS[bgKey];
  const modalCard = document.querySelector('#secretChatModal .sc-tg-modal');
  const msgList = document.getElementById('secretChatMessages');
  if (modalCard) {
    modalCard.style.setProperty('background', `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${opacity})`, 'important');
  }
  if (msgList) {
    const listAlpha = Math.max(0.18, Math.min(0.85, opacity - 0.14)).toFixed(2);
    msgList.style.backgroundColor = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${listAlpha})`;
    if (bgImageUrl) {
      const overlay = (1 - Math.min(0.85, Math.max(0.15, opacity - 0.1))).toFixed(2);
      msgList.style.backgroundImage = `linear-gradient(rgba(10,18,30,${overlay}), rgba(10,18,30,${overlay})), url('${bgImageUrl}')`;
      msgList.style.backgroundSize = 'cover';
      msgList.style.backgroundPosition = 'center';
    } else {
      msgList.style.backgroundImage = '';
      msgList.style.backgroundSize = '';
      msgList.style.backgroundPosition = '';
    }
  }
  const clearBtn = document.getElementById('secretChatClearBgImgBtn');
  if (clearBtn) clearBtn.style.display = bgImageUrl ? 'inline-flex' : 'none';
  const rangeEl = document.getElementById('secretChatOpacityRange');
  const valEl = document.getElementById('secretChatOpacityVal');
  const pct = Math.round(opacity * 100);
  if (rangeEl) rangeEl.value = String(pct);
  if (valEl) valEl.textContent = `${pct}%`;
}

function triggerSecretChatBgImagePick() {
  const sel = document.getElementById('secretChatPeerSelect');
  if (!sel || !sel.value) return;
  const inp = document.getElementById('secretChatBgFileInput');
  if (inp) {
    window._secretChatPickingFileUntil = Date.now() + 180000;
    inp.value = '';
    inp.click();
  }
}

let _scCropImg = null;
let _scCropOffsetX = 0;
let _scCropOffsetY = 0;
let _scCropDragging = false;
let _scCropStartX = 0;
let _scCropStartY = 0;

function initSecretChatCropEvents() {
  const canvas = document.getElementById('secretChatCropCanvas');
  if (!canvas || canvas._scWired) return;
  canvas._scWired = true;
  const startDrag = (cx, cy) => {
    _scCropDragging = true;
    _scCropStartX = cx;
    _scCropStartY = cy;
    canvas.style.cursor = 'grabbing';
  };
  const moveDrag = (cx, cy) => {
    if (!_scCropDragging) return;
    _scCropOffsetX += cx - _scCropStartX;
    _scCropOffsetY += cy - _scCropStartY;
    _scCropStartX = cx;
    _scCropStartY = cy;
    renderSecretChatCropCanvas();
  };
  const endDrag = () => {
    _scCropDragging = false;
    canvas.style.cursor = 'grab';
  };
  canvas.addEventListener('mousedown', e => startDrag(e.clientX, e.clientY));
  window.addEventListener('mousemove', e => moveDrag(e.clientX, e.clientY));
  window.addEventListener('mouseup', endDrag);
  canvas.addEventListener('touchstart', e => {
    if (e.touches && e.touches[0]) startDrag(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });
  canvas.addEventListener('touchmove', e => {
    if (_scCropDragging && e.touches && e.touches[0]) {
      e.preventDefault();
      moveDrag(e.touches[0].clientX, e.touches[0].clientY);
    }
  }, { passive: false });
  canvas.addEventListener('touchend', endDrag);
}

function renderSecretChatCropCanvas() {
  const canvas = document.getElementById('secretChatCropCanvas');
  const zoomEl = document.getElementById('secretChatCropZoom');
  if (!canvas || !_scCropImg) return;
  const ctx = canvas.getContext('2d');
  const cw = canvas.width;
  const ch = canvas.height;
  ctx.clearRect(0, 0, cw, ch);

  const zoom = (zoomEl ? Number(zoomEl.value) : 100) / 100;
  const baseScale = Math.max(cw / _scCropImg.width, ch / _scCropImg.height);
  const scale = baseScale * zoom;
  const dw = _scCropImg.width * scale;
  const dh = _scCropImg.height * scale;
  const maxOx = Math.max(0, (dw - cw) / 2);
  const maxOy = Math.max(0, (dh - ch) / 2);
  _scCropOffsetX = Math.max(-maxOx, Math.min(maxOx, _scCropOffsetX));
  _scCropOffsetY = Math.max(-maxOy, Math.min(maxOy, _scCropOffsetY));
  const dx = (cw - dw) / 2 + _scCropOffsetX;
  const dy = (ch - dh) / 2 + _scCropOffsetY;
  ctx.drawImage(_scCropImg, dx, dy, dw, dh);
}

function cancelSecretChatBgCrop() {
  _scCropImg = null;
  const wrap = document.getElementById('secretChatCropWrap');
  if (wrap) wrap.style.display = 'none';
  const fileInp = document.getElementById('secretChatBgFileInput');
  if (fileInp) fileInp.value = '';
}

async function handleSecretChatBgImageSelected(fileInp) {
  window._secretChatPickingFileUntil = 0;
  const file = fileInp && fileInp.files && fileInp.files[0];
  const sel = document.getElementById('secretChatPeerSelect');
  const peer = sel ? sel.value : '';
  if (!file || !peer) return;

  initSecretChatCropEvents();
  const img = new Image();
  const localUrl = URL.createObjectURL(file);
  img.onload = () => {
    URL.revokeObjectURL(localUrl);
    _scCropImg = img;
    _scCropOffsetX = 0;
    _scCropOffsetY = 0;
    const zoomEl = document.getElementById('secretChatCropZoom');
    if (zoomEl) zoomEl.value = '100';
    const wrap = document.getElementById('secretChatCropWrap');
    if (wrap) wrap.style.display = 'block';
    renderSecretChatCropCanvas();
  };
  img.src = localUrl;
}

async function applySecretChatBgCrop() {
  const canvas = document.getElementById('secretChatCropCanvas');
  const btn = document.getElementById('secretChatCropApplyBtn');
  const sel = document.getElementById('secretChatPeerSelect');
  const peer = sel ? sel.value : '';
  if (!canvas || !_scCropImg || !peer) return;
  if (btn) btn.disabled = true;
  try {
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.88));
    if (!blob) return;
    const localPreview = URL.createObjectURL(blob);
    applySecretChatTheme({ bg: _scCurrentTheme.bg, opacity: _scCurrentTheme.opacity, bgImageUrl: localPreview });
    cancelSecretChatBgCrop();
    const fd = new FormData();
    fd.append('peer', peer);
    fd.append('file', blob, `bg_${Date.now()}.jpg`);
    const resp = await fetch('/api/secret-chat/theme-image', { method: 'POST', body: fd });
    const res = await resp.json().catch(() => null);
    if (res && res.status === 'success' && res.theme) {
      applySecretChatTheme(res.theme);
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function clearSecretChatBgImage() {
  const sel = document.getElementById('secretChatPeerSelect');
  const peer = sel ? sel.value : '';
  applySecretChatTheme({ bg: _scCurrentTheme.bg, opacity: _scCurrentTheme.opacity, bgImageUrl: '' });
  if (!peer) return;
  await apiCall('/api/secret-chat/theme', 'POST', {
    peer,
    bg: _scCurrentTheme.bg,
    opacity: _scCurrentTheme.opacity,
    clearBgImage: true
  }).catch(() => {});
}

function toggleSecretChatBgBox() {
  const box = document.getElementById('secretChatBgBox');
  if (!box) return;
  const open = box.style.display === 'none';
  box.style.display = open ? 'block' : 'none';
}

async function saveSecretChatThemeToServer() {
  const sel = document.getElementById('secretChatPeerSelect');
  const peer = sel ? sel.value : '';
  if (!peer) return;
  await apiCall('/api/secret-chat/theme', 'POST', {
    peer,
    bg: _scCurrentTheme.bg,
    opacity: _scCurrentTheme.opacity
  }).catch(() => {});
}

function selectSecretChatBg(bgKey) {
  applySecretChatTheme({ bg: bgKey, opacity: _scCurrentTheme.opacity });
  saveSecretChatThemeToServer();
}

function onSecretChatOpacityInput(val, shouldSave) {
  const opacity = Math.min(0.96, Math.max(0.25, Number(val) / 100));
  applySecretChatTheme({ bg: _scCurrentTheme.bg, opacity });
  if (shouldSave) saveSecretChatThemeToServer();
}

function handleSecretChatThemeEvent(msg) {
  const me = String(window._currentUsername || '').trim().toLowerCase();
  if (!me || !msg || !msg.theme) return;
  const sender = String(msg.sender || '').trim().toLowerCase();
  const target = String(msg.target || '').trim().toLowerCase();
  if (me !== sender && me !== target) return;
  const sel = document.getElementById('secretChatPeerSelect');
  const activePeer = sel ? String(sel.value || '').trim().toLowerCase() : '';
  if (activePeer === sender || activePeer === target) {
    applySecretChatTheme(msg.theme);
  }
}

function toggleSecretChatOptionsBar() {
  const bar = document.getElementById('secretChatOptionsBar');
  if (!bar) return;
  const open = bar.style.display === 'none';
  bar.style.display = open ? 'flex' : 'none';
  if (!open) {
    const ab = document.getElementById('secretChatAccessBox');
    const ib = document.getElementById('secretChatIconPickerBox');
    const bb = document.getElementById('secretChatBgBox');
    if (ab) ab.style.display = 'none';
    if (ib) ib.style.display = 'none';
    if (bb) bb.style.display = 'none';
  }
}

async function openSecretChatModal() {
  if (!window._secretChatAllowed) return;
  const modal = document.getElementById('secretChatModal');
  const dot = document.getElementById('secretChatUnreadDot');
  if (dot) dot.style.display = 'none';
  updateSecretChatAutoDelUi();
  if (modal) {
    modal.hidden = false;
    modal.style.visibility = 'visible';
    modal.style.opacity = '1';
    modal.style.display = 'flex';
  }
  startSecretChatWatchdog();
  await loadSecretChatPeers();
  const sel = document.getElementById('secretChatPeerSelect');
  if (sel) {
    if (!sel.value && Array.isArray(secretChatPeersList) && secretChatPeersList.length > 0) {
      const unreadPeer = secretChatPeersList.find(p => p.hasUnread);
      if (unreadPeer) {
        sel.value = unreadPeer.username;
      } else if (secretChatPeersList.length === 1) {
        sel.value = secretChatPeersList[0].username;
      }
    }
    if (sel.value) {
      await loadSecretChatMessages();
      checkSecretChatUnread();
    }
  }
}

let _scLastActivityAt = 0;
let _scLastHeartbeatAt = 0;
let _scWatchdogTimer = null;

function touchSecretChatActivity() {
  _scLastActivityAt = Date.now();
}

function stopSecretChatWatchdog() {
  if (_scWatchdogTimer) {
    clearInterval(_scWatchdogTimer);
    _scWatchdogTimer = null;
  }
}

function startSecretChatWatchdog() {
  if (typeof cancelSecretChatVoiceRecording === 'function') cancelSecretChatVoiceRecording();
  stopSecretChatWatchdog();
  _scLastActivityAt = Date.now();
  _scLastHeartbeatAt = Date.now();
  _scWatchdogTimer = setInterval(() => {
    const modal = document.getElementById('secretChatModal');
    if (!modal || modal.hidden || modal.style.display === 'none') {
      if (typeof cancelSecretChatVoiceRecording === 'function') cancelSecretChatVoiceRecording();
  stopSecretChatWatchdog();
      return;
    }
    const now = Date.now();
    // Sleep / screen-off gap detected (> 2.5s jump between 1s ticks)
    if (now - _scLastHeartbeatAt > 2500) {
      lockAndHideSecretChat();
      return;
    }
    _scLastHeartbeatAt = now;
    // Inactivity auto-lock (25s with no touch/mouse/key/scroll) before device screen timeout
    if (now - _scLastActivityAt > 25000) {
      lockAndHideSecretChat();
    }
  }, 1000);
}

function lockAndHideSecretChat() {
  if (window._secretChatPickingFileUntil && Date.now() < window._secretChatPickingFileUntil) {
    return;
  }
  if (typeof cancelSecretChatVoiceRecording === 'function') cancelSecretChatVoiceRecording();
  stopSecretChatWatchdog();
  const modal = document.getElementById('secretChatModal');
  if (modal) {
    modal.hidden = true;
    modal.style.setProperty('display', 'none', 'important');
    modal.style.visibility = 'hidden';
    modal.style.opacity = '0';
  }
  const box = document.getElementById('secretChatMessages');
  if (box) box.innerHTML = '';
  const inp = document.getElementById('secretChatInput');
  if (inp) inp.value = '';
  const sel = document.getElementById('secretChatPeerSelect');
  if (sel) sel.value = '';
  const emojiBox = document.getElementById('secretChatEmojiBox');
  if (emojiBox) emojiBox.style.display = 'none';
  const accBox = document.getElementById('secretChatAccessBox');
  if (accBox) accBox.style.display = 'none';
  const iconBox = document.getElementById('secretChatIconPickerBox');
  if (iconBox) iconBox.style.display = 'none';
  const optBar = document.getElementById('secretChatOptionsBar');
  if (optBar) optBar.style.display = 'none';
  updateSecretChatHeaderForPeer('');
  try {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
  } catch (e) {}
}

if (!window._secretChatScreenLockWired) {
  window._secretChatScreenLockWired = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      lockAndHideSecretChat();
    }
  });
  window.addEventListener('pagehide', lockAndHideSecretChat);
  window.addEventListener('pageshow', (e) => {
    if (e && e.persisted) lockAndHideSecretChat();
  });
  window.addEventListener('blur', lockAndHideSecretChat);
  window.addEventListener('freeze', lockAndHideSecretChat);
  window.addEventListener('beforeunload', lockAndHideSecretChat);
  ['mousemove', 'mousedown', 'keydown', 'touchstart', 'input', 'scroll'].forEach(ev => {
    document.addEventListener(ev, touchSecretChatActivity, { passive: true, capture: true });
  });
}

function closeSecretChatModal() {
  const modal = document.getElementById('secretChatModal');
  const box = document.getElementById('secretChatMessages');
  if (box) {
    box.innerHTML = '<div data-sc-empty="1" style="text-align:center;color:#7f91a4;font-size:0.82rem;padding:50px 10px;">Select a person above to start chatting.</div>';
  }
  updateSecretChatHeaderForPeer('');
  const optBar = document.getElementById('secretChatOptionsBar');
  if (optBar) optBar.style.display = 'none';
  if (modal) modal.style.display = 'none';
}

const _scPeerActivityState = {};
const _scPeerActivityTimers = {};

function formatSecretChatLastSeen(ts) {
  const n = Number(ts);
  if (!n || Number.isNaN(n)) return '';
  const diffSec = Math.floor((Date.now() - n) / 1000);
  if (diffSec < 60) return 'last seen just now';
  const d = new Date(n);
  const timeStr = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).toUpperCase();
  const todayStr = new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' });
  const msgDateStr = d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' });
  if (todayStr === msgDateStr) return `last seen today at ${timeStr}`;
  const yestStr = new Date(Date.now() - 86400000).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' });
  if (yestStr === msgDateStr) return `last seen yesterday at ${timeStr}`;
  const dayMon = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'Asia/Kolkata' });
  return `last seen ${dayMon} at ${timeStr}`;
}

function updateSecretChatHeaderForPeer(peerUsername) {
  const titleEl = document.getElementById('secretChatModalTitle');
  const subEl = document.getElementById('secretChatModalSub');
  const avatarEl = document.getElementById('secretChatModalAvatar');
  const peerObj = peerUsername ? secretChatPeersList.find(p => p.username === peerUsername) : null;
  if (!peerObj) {
    if (titleEl) titleEl.textContent = 'Chat';
    if (subEl) { subEl.textContent = ''; subEl.style.display = 'none'; }
    if (avatarEl) avatarEl.innerHTML = '<i class="fas fa-comments"></i>';
    return;
  }
  if (titleEl) titleEl.textContent = peerObj.fullName || peerObj.username;
  if (subEl) {
    const low = String(peerObj.username || '').trim().toLowerCase();
    const act = _scPeerActivityState[low] || '';
    if (act === 'typing') {
      subEl.innerHTML = '<span style="color:#4ade80;font-weight:600;">typing...</span>';
      subEl.style.display = 'block';
    } else if (act === 'photo') {
      subEl.innerHTML = '<span style="color:#60a5fa;font-weight:600;">sending photo...</span>';
      subEl.style.display = 'block';
    } else if (act === 'video') {
      subEl.innerHTML = '<span style="color:#60a5fa;font-weight:600;">sending video...</span>';
      subEl.style.display = 'block';
    } else if (act === 'audio') {
      subEl.innerHTML = '<span style="color:#fca5a5;font-weight:600;">recording voice...</span>';
      subEl.style.display = 'block';
    } else if (peerObj.online) {
      subEl.innerHTML = '<span style="color:#4ade80;font-weight:600;">● online</span>' + (peerObj.designation ? ` <span style="color:#94a3b8;">• ${escapeAlbumHtml(peerObj.designation)}</span>` : '');
      subEl.style.display = 'block';
    } else if (peerObj.lastSeen) {
      subEl.innerHTML = `<span style="color:#94a3b8;">${escapeAlbumHtml(formatSecretChatLastSeen(peerObj.lastSeen))}</span>`;
      subEl.style.display = 'block';
    } else if (peerObj.designation) {
      subEl.innerHTML = `<span style="color:#94a3b8;">${escapeAlbumHtml(peerObj.designation)}</span>`;
      subEl.style.display = 'block';
    } else {
      subEl.innerHTML = '<span style="color:#94a3b8;">offline</span>';
      subEl.style.display = 'block';
    }
  }
  if (avatarEl) {
    const initials = (peerObj.fullName || peerObj.username || '?')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(w => w[0].toUpperCase())
      .join('') || '?';
    if (peerObj.photoUrl) {
      avatarEl.innerHTML = `<img src="${escapeAlbumHtml(peerObj.photoUrl)}" alt="${escapeAlbumHtml(peerObj.fullName || '')}" style="width:34px;height:34px;border-radius:50%;object-fit:cover;display:block;" onerror="this.parentElement.textContent='${escapeAlbumHtml(initials)}'">`;
    } else {
      avatarEl.textContent = initials;
    }
  }
}

async function loadSecretChatPeers() {
  const sel = document.getElementById('secretChatPeerSelect');
  if (!sel) return;
  try {
    const res = await apiCall('/api/secret-chat/users');
    if (res && res.status === 'success' && Array.isArray(res.peers)) {
      secretChatPeersList = res.peers;
      const prev = sel.value;
      sel.innerHTML = '<option value="">Select person to chat...</option>' +
        res.peers.map(p => `<option value="${escapeAlbumHtml(p.username)}">${p.online ? '🟢 ' : ''}${escapeAlbumHtml(p.fullName)}${p.designation ? ' (' + escapeAlbumHtml(p.designation) + ')' : ''}${p.hasUnread ? ' • New' : ''}</option>`).join('');
      if (prev && res.peers.some(p => p.username === prev)) {
        sel.value = prev;
      }
    }
  } catch (err) {
    console.warn('loadSecretChatPeers error:', err);
  }
}

function formatSecretChatTime(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  // If already short like "01:38 pm" or "1:38 PM"
  if (/^\d{1,2}:\d{2}(\s?(am|pm))?$/i.test(s)) return s;
  // Extract HH:MM from long JS Date strings like "Sun Apr 12 2026 13:38:00 GMT+0500 (Pakistan Standard Time)" or "12/04 13:38"
  const m = s.match(/(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*(am|pm))?/i);
  if (m) {
    let h = parseInt(m[1], 10);
    const min = m[2];
    let ampm = m[3] ? m[3].toUpperCase() : '';
    if (!ampm) {
      ampm = h >= 12 ? 'PM' : 'AM';
      h = h % 12 || 12;
    }
    return `${h}:${min} ${ampm}`;
  }
  return s;
}

async function loadSecretChatMessages() {
  const sel = document.getElementById('secretChatPeerSelect');
  const box = document.getElementById('secretChatMessages');
  if (!sel || !box) return;
  const peer = sel.value;
  updateSecretChatHeaderForPeer(peer);
  clearSecretChatReply();
  toggleSecretChatSelectMode(false);
  _scMessagesById = {};
  if (!peer) {
    box.innerHTML = '<div data-sc-empty="1" style="text-align:center;color:#7f91a4;font-size:0.82rem;padding:50px 10px;">Select a person above to start chatting.</div>';
    return;
  }
  try {
    const res = await apiCall(`/api/secret-chat/messages?peer=${encodeURIComponent(peer)}`);
    if (!res || res.status !== 'success') {
      box.innerHTML = '<div style="text-align:center;color:#f87171;font-size:0.82rem;padding:20px;">Could not load messages.</div>';
      return;
    }
    if (res.theme) {
      applySecretChatTheme(res.theme);
    }
    const msgs = Array.isArray(res.messages) ? res.messages : [];
    if (msgs.length === 0) {
      box.innerHTML = '<div data-sc-empty="1" style="text-align:center;color:#7f91a4;font-size:0.82rem;padding:50px 10px;">No messages yet. Say hello!</div>';
      return;
    }
    const me = String(window._currentUsername || '').trim().toLowerCase();
    box.innerHTML = msgs.map(m => {
      if (m && m.id) _scMessagesById[m.id] = m;
      const isMe = String(m.senderUsername || '').trim().toLowerCase() === me;
      return buildSecretChatBubbleHtml(m, isMe, false);
    }).join('');
    box.scrollTop = box.scrollHeight;
  } catch (err) {
    box.innerHTML = '<div style="text-align:center;color:#dc2626;font-size:0.82rem;padding:20px;">Error loading messages.</div>';
  }
}

function toggleSecretChatEmojiPicker() {
  const box = document.getElementById('secretChatEmojiBox');
  if (!box) return;
  box.style.display = box.style.display === 'none' ? 'flex' : 'none';
}

function insertSecretChatEmoji(emoji) {
  const inp = document.getElementById('secretChatInput');
  if (!inp) return;
  const start = typeof inp.selectionStart === 'number' ? inp.selectionStart : inp.value.length;
  const end = typeof inp.selectionEnd === 'number' ? inp.selectionEnd : inp.value.length;
  inp.value = inp.value.slice(0, start) + emoji + inp.value.slice(end);
  const pos = start + emoji.length;
  inp.focus();
  if (typeof inp.setSelectionRange === 'function') {
    inp.setSelectionRange(pos, pos);
  }
}

let _scMessagesById = {};
let _scReplyTo = null;
let _scSelectMode = false;
const _scSelectedIds = new Set();

function setSecretChatReply(msgId) {
  const m = _scMessagesById[msgId];
  if (!m) return;
  const senderName = m.senderName || m.senderUsername || 'User';
  const snippet = m.text || (m.mediaType === 'video' ? '🎥 Video' : (m.mediaType === 'audio' ? '🎤 Voice note' : (m.mediaType === 'image' ? '📷 Photo' : '')));
  _scReplyTo = {
    id: m.id || '',
    senderName,
    text: String(snippet || '').slice(0, 140),
    mediaType: m.mediaType || ''
  };
  const bar = document.getElementById('secretChatReplyBar');
  const sEl = document.getElementById('secretChatReplySender');
  const tEl = document.getElementById('secretChatReplyText');
  if (sEl) sEl.textContent = senderName;
  if (tEl) tEl.textContent = snippet;
  if (bar) bar.style.display = 'flex';
  const inp = document.getElementById('secretChatInput');
  if (inp) inp.focus();
}

function clearSecretChatReply() {
  _scReplyTo = null;
  const bar = document.getElementById('secretChatReplyBar');
  if (bar) bar.style.display = 'none';
}

function updateSecretChatSelectBar() {
  const bar = document.getElementById('secretChatSelectBar');
  const cnt = document.getElementById('secretChatSelectCount');
  if (cnt) cnt.textContent = `${_scSelectedIds.size} selected`;
  if (bar) bar.style.display = _scSelectMode ? 'flex' : 'none';
  document.querySelectorAll('#secretChatMessages .sc-select-chk').forEach(el => {
    el.style.display = _scSelectMode ? 'inline-flex' : 'none';
    const row = el.closest('.sc-msg-row');
    const id = row ? row.getAttribute('data-msg-id') : '';
    const isSel = !!(id && _scSelectedIds.has(id));
    el.innerHTML = isSel
      ? '<i class="fas fa-check-circle" style="color:#38bdf8;"></i>'
      : '<i class="far fa-circle" style="color:#64748b;"></i>';
    const bubble = row ? row.querySelector('.sc-bubble-me, .sc-bubble-peer') : null;
    if (bubble) bubble.classList.toggle('sc-bubble-selected', isSel);
  });
}

function toggleSecretChatSelectMode(forceState) {
  _scSelectMode = typeof forceState === 'boolean' ? forceState : !_scSelectMode;
  if (!_scSelectMode) _scSelectedIds.clear();
  const btn = document.getElementById('secretChatSelectToggleBtn');
  if (btn) {
    btn.style.background = _scSelectMode ? '#1d4ed8' : '#242f3d';
    btn.style.color = _scSelectMode ? '#fff' : '#cbd5e1';
  }
  updateSecretChatSelectBar();
}

function onSecretChatRowClick(msgId) {
  if (!_scSelectMode || !msgId) return;
  if (_scSelectedIds.has(msgId)) _scSelectedIds.delete(msgId);
  else _scSelectedIds.add(msgId);
  updateSecretChatSelectBar();
}

async function deleteSelectedSecretChatMessages() {
  const sel = document.getElementById('secretChatPeerSelect');
  const peer = sel ? sel.value : '';
  const ids = Array.from(_scSelectedIds);
  if (!peer || ids.length === 0) return;
  const res = await apiCall('/api/secret-chat/delete-messages', 'POST', { peer, ids });
  if (res && res.status === 'success') {
    ids.forEach(id => {
      delete _scMessagesById[id];
      const row = document.querySelector(`#secretChatMessages .sc-msg-row[data-msg-id="${CSS.escape(id)}"]`);
      if (row) row.remove();
    });
    toggleSecretChatSelectMode(false);
  }
}

function buildSecretChatBubbleHtml(m, isMe, isPending = false, domId = '') {
  const tickIcon = isPending ? 'fa-check' : 'fa-check-double';
  const tickColor = isPending ? '#93adc6' : '#60a5fa';
  const msgId = (m && m.id) || domId || '';
  const idAttr = domId ? ` id="${escapeAlbumHtml(domId)}"` : '';
  const dataIdAttr = msgId ? ` data-msg-id="${escapeAlbumHtml(msgId)}"` : '';
  let quoteHtml = '';
  if (m && m.replyTo && (m.replyTo.senderName || m.replyTo.text || m.replyTo.mediaType)) {
    const qText = m.replyTo.text || (m.replyTo.mediaType === 'video' ? '🎥 Video' : (m.replyTo.mediaType === 'audio' ? '🎤 Voice note' : '📷 Photo'));
    quoteHtml = `
      <div class="sc-reply-quote">
        <div class="sc-reply-quote-sender">${escapeAlbumHtml(m.replyTo.senderName || '')}</div>
        <div class="sc-reply-quote-text">${escapeAlbumHtml(qText)}</div>
      </div>
    `;
  }
  let mediaHtml = '';
  if (m && m.mediaUrl) {
    if (m.mediaType === 'video') {
      mediaHtml = `<video class="sc-media-video" src="${escapeAlbumHtml(m.mediaUrl)}" controls playsinline preload="metadata"></video>`;
    } else if (m.mediaType === 'audio') {
      mediaHtml = `<audio class="sc-media-audio" src="${escapeAlbumHtml(m.mediaUrl)}" controls preload="metadata"></audio>`;
    } else {
      mediaHtml = `<img class="sc-media-img" src="${escapeAlbumHtml(m.mediaUrl)}" alt="Photo" onclick="if(!_scSelectMode) window.open('${escapeAlbumHtml(m.mediaUrl)}', '_blank')">`;
    }
  }
  const textHtml = (m && m.text) ? `<div>${escapeAlbumHtml(m.text)}</div>` : '';
  const replyBtnHtml = msgId && !isPending
    ? `<button type="button" class="sc-reply-btn" onclick="event.stopPropagation();setSecretChatReply('${escapeAlbumHtml(msgId)}')" title="Reply"><i class="fas fa-reply"></i></button>`
    : '';
  const chkHtml = `<span class="sc-select-chk" style="display:${_scSelectMode ? 'inline-flex' : 'none'};"><i class="far fa-circle"></i></span>`;
  return `
    <div${idAttr}${dataIdAttr} class="sc-msg-row ${isMe ? 'sc-msg-row-me' : 'sc-msg-row-peer'}" onclick="onSecretChatRowClick('${escapeAlbumHtml(msgId)}')">
      ${chkHtml}
      ${isMe ? replyBtnHtml : ''}
      <div class="${isMe ? 'sc-bubble-me' : 'sc-bubble-peer'}">
        ${quoteHtml}
        ${mediaHtml}
        ${textHtml}
        <div class="sc-bubble-time">
          <span>${escapeAlbumHtml(formatSecretChatTime((m && m.createdAt) || ''))}</span>
          ${isMe ? `<span class="sc-tick-icon" style="color:${tickColor};font-size:0.72rem;" title="${isPending ? 'Sending...' : 'Sent'}"><i class="fas ${tickIcon}"></i></span>` : ''}
        </div>
      </div>
      ${!isMe ? replyBtnHtml : ''}
    </div>
  `;
}

let _scMediaRecorder = null;
let _scVoiceChunks = [];
let _scVoiceStream = null;
let _scVoiceTimer = null;
let _scVoiceSeconds = 0;
let _scVoiceSendOnStop = false;

function updateSecretChatRecTimeUi() {
  const el = document.getElementById('secretChatRecTime');
  if (!el) return;
  const mins = Math.floor(_scVoiceSeconds / 60);
  const secs = String(_scVoiceSeconds % 60).padStart(2, '0');
  el.textContent = `${mins}:${secs}`;
}

function cleanupSecretChatVoiceRecorder() {
  if (_scVoiceTimer) { clearInterval(_scVoiceTimer); _scVoiceTimer = null; }
  if (_scVoiceStream) {
    try { _scVoiceStream.getTracks().forEach(t => t.stop()); } catch (e) {}
    _scVoiceStream = null;
  }
  _scMediaRecorder = null;
  const bar = document.getElementById('secretChatRecBar');
  if (bar) bar.style.display = 'none';
  const micBtn = document.getElementById('secretChatMicBtn');
  if (micBtn) micBtn.style.color = '#fca5a5';
}

function cancelSecretChatVoiceRecording() {
  _scVoiceSendOnStop = false;
  if (_scMediaRecorder && _scMediaRecorder.state !== 'inactive') {
    try { _scMediaRecorder.stop(); } catch (e) {}
  }
  const sel = document.getElementById('secretChatPeerSelect');
  if (sel && sel.value) sendSecretChatActivity(sel.value, 'idle');
  cleanupSecretChatVoiceRecorder();
}

function stopAndSendSecretChatVoice() {
  if (!_scMediaRecorder || _scMediaRecorder.state === 'inactive') return;
  _scVoiceSendOnStop = true;
  try { _scMediaRecorder.stop(); } catch (e) { cleanupSecretChatVoiceRecorder(); }
}

async function toggleSecretChatVoiceRecording() {
  if (_scMediaRecorder && _scMediaRecorder.state !== 'inactive') {
    stopAndSendSecretChatVoice();
    return;
  }
  const sel = document.getElementById('secretChatPeerSelect');
  const peer = sel ? sel.value : '';
  if (!peer) {
    showStatus('Please select a person to chat with first.', 'warning');
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
    showStatus('Voice recording is not supported in this browser.', 'error');
    return;
  }
  try {
    _scVoiceStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : (MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '');
    _scVoiceChunks = [];
    _scVoiceSendOnStop = false;
    _scMediaRecorder = mimeType ? new MediaRecorder(_scVoiceStream, { mimeType }) : new MediaRecorder(_scVoiceStream);
    _scMediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) _scVoiceChunks.push(e.data);
    };
    _scMediaRecorder.onstop = async () => {
      const shouldSend = _scVoiceSendOnStop;
      const chunks = _scVoiceChunks.slice();
      const recMime = (_scMediaRecorder && _scMediaRecorder.mimeType) || 'audio/webm';
      cleanupSecretChatVoiceRecorder();
      if (shouldSend && chunks.length > 0) {
        const blob = new Blob(chunks, { type: recMime });
        await sendSecretChatAudioBlob(blob, recMime);
      } else {
        sendSecretChatActivity(peer, 'idle');
      }
    };
    _scMediaRecorder.start();
    _scVoiceSeconds = 0;
    updateSecretChatRecTimeUi();
    _scVoiceTimer = setInterval(() => {
      _scVoiceSeconds++;
      updateSecretChatRecTimeUi();
      if (_scVoiceSeconds >= 120) stopAndSendSecretChatVoice();
    }, 1000);
    const bar = document.getElementById('secretChatRecBar');
    if (bar) bar.style.display = 'flex';
    const micBtn = document.getElementById('secretChatMicBtn');
    if (micBtn) micBtn.style.color = '#ef4444';
    sendSecretChatActivity(peer, 'audio');
  } catch (err) {
    cleanupSecretChatVoiceRecorder();
    showStatus('Microphone access denied or unavailable.', 'error');
  }
}

async function sendSecretChatAudioBlob(blob, mimeType) {
  const sel = document.getElementById('secretChatPeerSelect');
  const box = document.getElementById('secretChatMessages');
  const peer = sel ? sel.value : '';
  if (!peer || !blob) return;

  const peerObj = secretChatPeersList.find(p => p.username === peer);
  const peerName = peerObj ? peerObj.fullName : peer;
  const nowStr = new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).toUpperCase();
  const tempId = 'sc-voice-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
  const localUrl = URL.createObjectURL(blob);
  const autoDelOn = isSecretChatAutoDeleteEnabled();
  const replySnapshot = _scReplyTo ? { ..._scReplyTo } : null;
  clearSecretChatReply();

  if (box) {
    if (autoDelOn) {
      box.querySelectorAll('.sc-msg-row').forEach(el => el.remove());
      _scMessagesById = {};
    }
    const emptyEl = box.querySelector('[data-sc-empty="1"]');
    if (emptyEl) emptyEl.remove();
    box.insertAdjacentHTML('beforeend', buildSecretChatBubbleHtml({ text: '', mediaType: 'audio', mediaUrl: localUrl, replyTo: replySnapshot, createdAt: nowStr }, true, true, tempId));
    box.scrollTop = box.scrollHeight;
  }

  try {
    const ext = String(mimeType || '').includes('mp4') ? 'm4a' : (String(mimeType || '').includes('ogg') ? 'ogg' : 'webm');
    const fd = new FormData();
    fd.append('peer', peer);
    fd.append('peerName', peerName);
    fd.append('caption', '');
    fd.append('autoDeleteAfterReply', autoDelOn ? 'true' : 'false');
    if (replySnapshot) fd.append('replyTo', JSON.stringify(replySnapshot));
    fd.append('file', blob, `voice_${Date.now()}.${ext}`);
    const resp = await fetch('/api/secret-chat/send-media', { method: 'POST', body: fd });
    const res = await resp.json().catch(() => ({ status: 'error', message: 'Voice upload failed' }));
    const tempEl = document.getElementById(tempId);
    if (res && res.status === 'success') {
      if (res.message && res.message.id && tempEl) {
        _scMessagesById[res.message.id] = res.message;
        tempEl.outerHTML = buildSecretChatBubbleHtml(res.message, true, false);
      }
    } else if (tempEl) {
      tempEl.style.opacity = '0.5';
    }
  } finally {
    sendSecretChatActivity(peer, 'idle');
  }
}

function triggerSecretChatMediaPick() {
  const sel = document.getElementById('secretChatPeerSelect');
  if (!sel || !sel.value) {
    showStatus('Please select a person to chat with first.', 'warning');
    return;
  }
  const fileInp = document.getElementById('secretChatFileInput');
  if (fileInp) {
    window._secretChatPickingFileUntil = Date.now() + 180000;
    fileInp.value = '';
    fileInp.click();
  }
}

function triggerSecretChatCameraPick() {
  const sel = document.getElementById('secretChatPeerSelect');
  if (!sel || !sel.value) {
    showStatus('Please select a person to chat with first.', 'warning');
    return;
  }
  const camInp = document.getElementById('secretChatCameraInput');
  if (camInp) {
    window._secretChatPickingFileUntil = Date.now() + 180000;
    camInp.value = '';
    camInp.click();
  }
}

async function handleSecretChatFileSelected(fileInp) {
  window._secretChatPickingFileUntil = 0;
  const file = fileInp && fileInp.files && fileInp.files[0];
  if (!file) return;
  const sel = document.getElementById('secretChatPeerSelect');
  const inp = document.getElementById('secretChatInput');
  const box = document.getElementById('secretChatMessages');
  const peer = sel ? sel.value : '';
  if (!peer) return;

  const mimeLower = String(file.type || '').toLowerCase();
  const extLower = (String(file.name || '').split('.').pop() || '').toLowerCase();
  const isVideo = mimeLower.startsWith('video/') || ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', '3gp', '3gpp', 'wmv', 'flv'].includes(extLower);
  const mediaType = isVideo ? 'video' : 'image';
  const caption = inp ? inp.value.trim() : '';
  if (inp) inp.value = '';

  const emojiBox = document.getElementById('secretChatEmojiBox');
  if (emojiBox) emojiBox.style.display = 'none';

  const peerObj = secretChatPeersList.find(p => p.username === peer);
  const peerName = peerObj ? peerObj.fullName : peer;
  const nowStr = new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).toUpperCase();
  const tempId = 'sc-media-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
  const localUrl = URL.createObjectURL(file);
  sendSecretChatActivity(peer, mediaType);

  const autoDelOn = isSecretChatAutoDeleteEnabled();
  const replySnapshot = _scReplyTo ? { ..._scReplyTo } : null;
  clearSecretChatReply();
  if (box) {
    if (autoDelOn) {
      box.querySelectorAll('.sc-msg-row').forEach(el => el.remove());
      _scMessagesById = {};
    }
    const emptyEl = box.querySelector('[data-sc-empty="1"]');
    if (emptyEl) emptyEl.remove();
    box.insertAdjacentHTML('beforeend', buildSecretChatBubbleHtml({ text: caption, mediaType, mediaUrl: localUrl, replyTo: replySnapshot, createdAt: nowStr }, true, true, tempId));
    box.scrollTop = box.scrollHeight;
  }

  try {
    const fd = new FormData();
    fd.append('peer', peer);
    fd.append('peerName', peerName);
    fd.append('caption', caption);
    fd.append('autoDeleteAfterReply', autoDelOn ? 'true' : 'false');
    if (replySnapshot) fd.append('replyTo', JSON.stringify(replySnapshot));
    fd.append('file', file);
    const resp = await fetch('/api/secret-chat/send-media', { method: 'POST', body: fd });
    const res = await resp.json().catch(() => ({ status: 'error', message: 'Upload failed' }));
    const tempEl = document.getElementById(tempId);
    if (res && res.status === 'success') {
      if (res.message && res.message.id && tempEl) {
        _scMessagesById[res.message.id] = res.message;
        tempEl.outerHTML = buildSecretChatBubbleHtml(res.message, true, false);
      } else if (tempEl) {
        const tick = tempEl.querySelector('.sc-tick-icon');
        if (tick) {
          tick.style.color = '#60a5fa';
          tick.title = 'Sent';
          tick.innerHTML = '<i class="fas fa-check-double"></i>';
        }
      }
    } else {
      if (tempEl) tempEl.style.opacity = '0.5';
      if (box) {
        box.insertAdjacentHTML('beforeend', `<div style="text-align:center;color:#f87171;font-size:0.78rem;padding:4px;">${escapeAlbumHtml((res && res.message) || 'Failed to send media.')}</div>`);
        box.scrollTop = box.scrollHeight;
      }
    }
  } catch (err) {
    const tempEl = document.getElementById(tempId);
    if (tempEl) tempEl.style.opacity = '0.5';
  } finally {
    sendSecretChatActivity(peer, 'idle');
    fileInp.value = '';
  }
}

let _scLastTypingSentAt = 0;
let _scTypingIdleTimer = null;

function sendSecretChatActivity(peer, state) {
  if (!peer) return;
  fetch('/api/secret-chat/activity', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ peer, state })
  }).catch(() => {});
}

function notifySecretChatTyping() {
  const sel = document.getElementById('secretChatPeerSelect');
  const peer = sel ? sel.value : '';
  if (!peer) return;
  const now = Date.now();
  if (now - _scLastTypingSentAt > 1800) {
    _scLastTypingSentAt = now;
    sendSecretChatActivity(peer, 'typing');
  }
  if (_scTypingIdleTimer) clearTimeout(_scTypingIdleTimer);
  _scTypingIdleTimer = setTimeout(() => {
    _scLastTypingSentAt = 0;
    sendSecretChatActivity(peer, 'idle');
  }, 2600);
}

function handleSecretChatPresenceEvent(msg) {
  if (!msg || !msg.user) return;
  const userLow = String(msg.user).trim().toLowerCase();
  const peerObj = secretChatPeersList.find(p => String(p.username || '').trim().toLowerCase() === userLow);
  if (peerObj) {
    peerObj.online = !!msg.online;
    if (!msg.online) {
      peerObj.lastSeen = msg.lastSeen || Date.now();
    }
    const sel = document.getElementById('secretChatPeerSelect');
    if (sel && String(sel.value || '').trim().toLowerCase() === userLow) {
      updateSecretChatHeaderForPeer(sel.value);
    }
  }
}

function handleSecretChatActivityEvent(msg) {
  const me = String(window._currentUsername || '').trim().toLowerCase();
  if (!me || !msg) return;
  const sender = String(msg.sender || '').trim().toLowerCase();
  const target = String(msg.target || '').trim().toLowerCase();
  if (target !== me || !sender) return;

  const state = String(msg.state || 'idle').trim().toLowerCase();
  if (_scPeerActivityTimers[sender]) {
    clearTimeout(_scPeerActivityTimers[sender]);
    delete _scPeerActivityTimers[sender];
  }
  if (state === 'idle') {
    delete _scPeerActivityState[sender];
  } else {
    _scPeerActivityState[sender] = state;
    const ttl = (state === 'photo' || state === 'video') ? 15000 : 3800;
    _scPeerActivityTimers[sender] = setTimeout(() => {
      delete _scPeerActivityState[sender];
      const sel = document.getElementById('secretChatPeerSelect');
      if (sel && String(sel.value || '').trim().toLowerCase() === sender) {
        updateSecretChatHeaderForPeer(sel.value);
      }
    }, ttl);
  }
  const sel = document.getElementById('secretChatPeerSelect');
  if (sel && String(sel.value || '').trim().toLowerCase() === sender) {
    updateSecretChatHeaderForPeer(sel.value);
  }
}

async function sendSecretChatMessage() {
  const sel = document.getElementById('secretChatPeerSelect');
  const inp = document.getElementById('secretChatInput');
  const box = document.getElementById('secretChatMessages');
  if (!sel || !inp) return;
  const peer = sel.value;
  const text = inp.value.trim();
  if (!peer) {
    showStatus('Please select a person to chat with.', 'warning');
    return;
  }
  if (!text) return;

  const emojiBox = document.getElementById('secretChatEmojiBox');
  if (emojiBox) emojiBox.style.display = 'none';

  const peerObj = secretChatPeersList.find(p => p.username === peer);
  const peerName = peerObj ? peerObj.fullName : peer;
  const nowStr = new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).toUpperCase();
  const tempId = 'sc-temp-' + Date.now() + '-' + Math.floor(Math.random() * 1000);

  const autoDelOn = isSecretChatAutoDeleteEnabled();
  const replySnapshot = _scReplyTo ? { ..._scReplyTo } : null;
  clearSecretChatReply();

  // Super-fast optimistic UI: clear input, remove previous bubbles only if Auto-Del is ON on my side
  if (_scTypingIdleTimer) { clearTimeout(_scTypingIdleTimer); _scTypingIdleTimer = null; }
  _scLastTypingSentAt = 0;
  sendSecretChatActivity(peer, 'idle');
  inp.value = '';
  inp.focus();

  if (box) {
    if (autoDelOn) {
      box.querySelectorAll('.sc-msg-row').forEach(el => el.remove());
      _scMessagesById = {};
    }
    const emptyEl = box.querySelector('[data-sc-empty="1"]');
    if (emptyEl) emptyEl.remove();
    box.insertAdjacentHTML('beforeend', buildSecretChatBubbleHtml({ text, replyTo: replySnapshot, createdAt: nowStr }, true, true, tempId));
    box.scrollTop = box.scrollHeight;
  }

  try {
    const res = await apiCall('/api/secret-chat/send', 'POST', { peer, peerName, text, autoDeleteAfterReply: autoDelOn, replyTo: replySnapshot });
    const tempEl = document.getElementById(tempId);
    if (res && res.status === 'success') {
      if (res.message && res.message.id && tempEl) {
        _scMessagesById[res.message.id] = res.message;
        tempEl.outerHTML = buildSecretChatBubbleHtml(res.message, true, false);
      } else if (tempEl) {
        const tick = tempEl.querySelector('.sc-tick-icon');
        if (tick) {
          tick.style.color = '#60a5fa';
          tick.title = 'Sent';
          tick.innerHTML = '<i class="fas fa-check-double"></i>';
        }
      }
    } else {
      if (tempEl) tempEl.style.opacity = '0.55';
      if (box) {
        box.insertAdjacentHTML('beforeend', `<div style="text-align:center;color:#f87171;font-size:0.78rem;padding:4px;">${escapeAlbumHtml((res && res.message) || 'Failed to send message.')}</div>`);
        box.scrollTop = box.scrollHeight;
      }
    }
  } catch (err) {
    const tempEl = document.getElementById(tempId);
    if (tempEl) tempEl.style.opacity = '0.55';
  }
}

async function clearSecretChatConversation() {
  const sel = document.getElementById('secretChatPeerSelect');
  if (!sel || !sel.value) return;
  if (!confirm('Clear all private messages with this person?')) return;
  const res = await apiCall(`/api/secret-chat/clear?peer=${encodeURIComponent(sel.value)}`, 'DELETE');
  if (res && res.status === 'success') {
    loadSecretChatMessages();
  }
}

function handleSecretChatLiveEvent(msg) {
  const me = String(window._currentUsername || '').trim().toLowerCase();
  if (!me || !msg) return;
  const sender = String(msg.sender || '').trim().toLowerCase();
  const target = String(msg.target || '').trim().toLowerCase();
  if (me !== sender && me !== target) return;

  // Ignore our own send echo (already rendered optimistically)
  if (sender === me && msg.message) return;

  const modal = document.getElementById('secretChatModal');
  const isOpen = modal && modal.style.display !== 'none';
  if (isOpen) {
    const sel = document.getElementById('secretChatPeerSelect');
    const activePeer = sel ? String(sel.value || '').trim().toLowerCase() : '';
    if (activePeer === sender || activePeer === target) {
      const box = document.getElementById('secretChatMessages');
      if (Array.isArray(msg.deletedIds) && msg.deletedIds.length > 0 && box) {
        msg.deletedIds.forEach(id => {
          delete _scMessagesById[id];
          const row = box.querySelector(`.sc-msg-row[data-msg-id="${CSS.escape(String(id))}"]`);
          if (row) row.remove();
        });
      } else if (msg.message && box) {
        if (msg.message.id) _scMessagesById[msg.message.id] = msg.message;
        // One-sided Auto-Del: do NOT erase the other side's screen when sender replies
        const emptyEl = box.querySelector('[data-sc-empty="1"]');
        if (emptyEl) emptyEl.remove();
        box.insertAdjacentHTML('beforeend', buildSecretChatBubbleHtml(msg.message, false, false));
        box.scrollTop = box.scrollHeight;
      } else {
        loadSecretChatMessages();
      }
    } else if (target === me) {
      loadSecretChatPeers();
      const dot = document.getElementById('secretChatUnreadDot');
      if (dot) dot.style.display = 'block';
    }
  } else if (target === me) {
    const dot = document.getElementById('secretChatUnreadDot');
    if (dot) dot.style.display = 'block';
  }
}

function renderAlbumLightboxItem() {
  const item = albumFilteredItems[albumLightboxIndex];
  const wrap = document.getElementById('albumLbMediaWrap');
  const titleEl = document.getElementById('albumLbTitle');
  const metaEl = document.getElementById('albumLbMeta');
  const linkEl = document.getElementById('albumLbDriveLink');
  if (!item || !wrap) return;

  if (item.mediaType === 'video') {
    wrap.innerHTML = `<iframe src="${escapeAlbumHtml(item.previewUrl)}" allow="autoplay; fullscreen" allowfullscreen style="width:min(860px, 88vw);height:min(520px, 68vh);border:none;border-radius:10px;background:#000;"></iframe>`;
  } else {
    wrap.innerHTML = `<img src="${escapeAlbumHtml(item.fullUrl)}" alt="${escapeAlbumHtml(item.fileName)}" style="max-width:90vw;max-height:74vh;border-radius:10px;object-fit:contain;box-shadow:0 8px 30px rgba(0,0,0,0.45);">`;
  }

  if (titleEl) titleEl.textContent = item.fileName || (item.mediaType === 'video' ? 'Video' : 'Photo');
  if (metaEl) metaEl.textContent = `${item.eventName || ''} ${item.className ? '• ' + item.className : ''} (${albumLightboxIndex + 1} / ${albumFilteredItems.length})`;
  if (linkEl) linkEl.href = item.fileUrl || '#';
}

if (!window._albumKeyWired) {
  window._albumKeyWired = true;
  document.addEventListener('keydown', (e) => {
    const modal = document.getElementById('albumLightboxModal');
    if (!modal || modal.style.display === 'none') return;
    if (e.key === 'Escape') closeAlbumLightbox();
    else if (e.key === 'ArrowLeft') navigateAlbumLightbox(-1);
    else if (e.key === 'ArrowRight') navigateAlbumLightbox(1);
  });
}

/* ==========================================================================
   ANONYMOUS SUGGESTION BOX (AI MODERATED + ADMIN / SUPER ADMIN AUDIT)
   ========================================================================== */

let _sugAllCache = [];
let _sugActiveTab = 'send';

function escapeSugHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatSugTime(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });
  } catch (e) {
    return '';
  }
}

function updateSuggestionCharCount() {
  const ta = document.getElementById('suggestionMessageInput');
  const cnt = document.getElementById('suggestionCharCount');
  if (ta && cnt) {
    cnt.textContent = `${ta.value.length} / 1000`;
  }
}

function showSuggestionSendStatus(msg, isError) {
  const el = document.getElementById('suggestionSendStatus');
  if (!el) return;
  if (!msg) {
    el.style.display = 'none';
    return;
  }
  el.textContent = msg;
  el.className = `status-message ${isError ? 'login-status-error' : 'login-status-success'}`;
  el.style.display = 'block';
}

function openSuggestionBoxModal(initialTab = 'send') {
  const modal = document.getElementById('suggestionBoxModal');
  if (!modal) return;
  const allBtn = document.getElementById('sugTabAllBtn');
  if (allBtn) {
    allBtn.style.display = window._isSuperAdmin ? 'inline-flex' : 'none';
  }
  showSuggestionSendStatus('', false);
  modal.style.display = 'flex';
  loadSuggestionStaffList();
  switchSuggestionBoxTab(initialTab || 'send');
}

function updateSuggestionUnreadBadge(count) {
  const n = Math.max(0, Number(count) || 0);
  window._sugUnreadCount = n;
  ['suggestionHeaderBadge', 'sugInboxTabBadge'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    if (n > 0) {
      el.textContent = n > 99 ? '99+' : String(n);
      el.style.display = 'inline-flex';
    } else {
      el.style.display = 'none';
    }
  });
}

function showSuggestionAlertToast(text) {
  const existing = document.querySelector('.sug-toast-alert');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = 'sug-toast-alert';
  toast.setAttribute('role', 'status');
  toast.innerHTML = `
    <span class="sug-toast-icon"><i class="fas fa-comment-dots"></i></span>
    <div class="sug-toast-body">
      <div class="sug-toast-title">New Anonymous Suggestion</div>
      <div class="sug-toast-msg">${escapeSugHtml(text)}</div>
    </div>
    <span class="sug-toast-cta">View</span>
  `;
  toast.onclick = () => {
    toast.remove();
    openSuggestionBoxModal('inbox');
  };
  document.body.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('hide');
    setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, 300);
  }, 5500);
}

async function checkSuggestionUnread(showBanner = false) {
  try {
    const res = await apiCall('/api/suggestions/unread');
    if (res && res.status === 'success') {
      const count = Number(res.unreadCount) || 0;
      updateSuggestionUnreadBadge(count);
      if (showBanner && count > 0) {
        showSuggestionAlertToast(
          count === 1
            ? 'You have 1 unread anonymous suggestion.'
            : `You have ${count} unread anonymous suggestions.`
        );
      }
    }
  } catch (e) {}
}

function handleSuggestionLiveEvent(msg) {
  const me = String(window._currentUsername || '').trim().toLowerCase();
  const target = String((msg && msg.recipientUsername) || '').trim().toLowerCase();
  if (!me || !target || me !== target) return;

  const modal = document.getElementById('suggestionBoxModal');
  const isOpenInbox = modal && modal.style.display !== 'none' && _sugActiveTab === 'inbox';
  if (isOpenInbox) {
    loadSuggestionInbox();
    return;
  }

  const nextCount = (Number(window._sugUnreadCount) || 0) + 1;
  updateSuggestionUnreadBadge(nextCount);
  showSuggestionAlertToast('You received a new anonymous suggestion!');
}

function closeSuggestionBoxModal() {
  const modal = document.getElementById('suggestionBoxModal');
  if (modal) modal.style.display = 'none';
}

function switchSuggestionBoxTab(tab) {
  _sugActiveTab = tab;
  const sendView = document.getElementById('sugViewSend');
  const inboxView = document.getElementById('sugViewInbox');
  const allView = document.getElementById('sugViewAll');

  const btnSend = document.getElementById('sugTabSendBtn');
  const btnInbox = document.getElementById('sugTabInboxBtn');
  const btnAll = document.getElementById('sugTabAllBtn');

  if (sendView) sendView.style.display = tab === 'send' ? 'block' : 'none';
  if (inboxView) inboxView.style.display = tab === 'inbox' ? 'block' : 'none';
  if (allView) allView.style.display = (tab === 'all' && window._isSuperAdmin) ? 'block' : 'none';

  if (btnSend) btnSend.classList.toggle('active', tab === 'send');
  if (btnInbox) btnInbox.classList.toggle('active', tab === 'inbox');
  if (btnAll) btnAll.classList.toggle('active', tab === 'all');

  if (tab === 'inbox') loadSuggestionInbox();
  if (tab === 'all' && window._isSuperAdmin) loadAllSuggestionsForAdmin();
}

async function loadSuggestionStaffList() {
  const sel = document.getElementById('suggestionRecipientSelect');
  if (!sel) return;
  try {
    const res = await apiCall('/api/suggestions/staff');
    if (res && res.status === 'success' && Array.isArray(res.staff)) {
      const prev = sel.value;
      sel.innerHTML = '<option value="">-- Select Staff Member --</option>' +
        res.staff.map(u => {
          const cleanRole = String(u.details || '').trim();
          const hideRole = /^(super\s*admin|superadmin|super\s*administrator)$/i.test(cleanRole);
          const role = (cleanRole && !hideRole) ? ` (${escapeSugHtml(cleanRole)})` : '';
          return `<option value="${escapeSugHtml(u.username)}">${escapeSugHtml(u.fullName)}${role}</option>`;
        }).join('');
      if (prev) sel.value = prev;
    } else {
      sel.innerHTML = '<option value="">Could not load staff list</option>';
    }
  } catch (e) {
    sel.innerHTML = '<option value="">Error loading staff list</option>';
  }
}

async function submitAnonymousSuggestion() {
  const sel = document.getElementById('suggestionRecipientSelect');
  const cat = document.getElementById('suggestionCategorySelect');
  const msgEl = document.getElementById('suggestionMessageInput');
  const btn = document.getElementById('suggestionSubmitBtn');

  const recipientUsername = sel ? sel.value.trim() : '';
  const category = cat ? cat.value.trim() : 'General Suggestion';
  const message = msgEl ? msgEl.value.trim() : '';

  if (!recipientUsername) {
    showSuggestionSendStatus('Please select a staff member.', true);
    return;
  }
  if (message.length < 3) {
    showSuggestionSendStatus('Please write a message (at least 3 characters).', true);
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> AI Checking...';
  }
  showSuggestionSendStatus('', false);

  try {
    const res = await apiCall('/api/suggestions', 'POST', {
      recipientUsername,
      category,
      message
    });
    if (res && res.status === 'success') {
      if (msgEl) msgEl.value = '';
      updateSuggestionCharCount();
      showSuggestionSendStatus(res.message || 'Suggestion sent anonymously!', false);
      showCopyNotification('Suggestion sent anonymously!');
    } else {
      showSuggestionSendStatus((res && res.message) || 'Message could not be sent.', true);
    }
  } catch (err) {
    showSuggestionSendStatus(err.message || 'Failed to send suggestion.', true);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-shield-alt"></i> Check &amp; Send Anonymously';
    }
  }
}

async function loadSuggestionInbox() {
  const listEl = document.getElementById('sugInboxList');
  if (!listEl) return;
  listEl.innerHTML = '<div class="sug-empty"><i class="fas fa-spinner fa-spin"></i> Loading suggestions...</div>';
  try {
    const res = await apiCall('/api/suggestions/inbox');
    updateSuggestionUnreadBadge(0);
    const items = (res && res.status === 'success' && Array.isArray(res.suggestions)) ? res.suggestions : [];
    if (items.length === 0) {
      listEl.innerHTML = '<div class="sug-empty">No anonymous suggestions received yet.</div>';
      return;
    }
    listEl.innerHTML = items.map(item => `
      <div class="sug-card">
        <div class="sug-meta-row">
          <span class="sug-badge"><i class="fas fa-user-secret"></i> Anonymous Staff</span>
          <span class="sug-cat-pill">${escapeSugHtml(item.category || 'General')}</span>
          <span class="sug-time">${escapeSugHtml(formatSugTime(item.createdAt))}</span>
        </div>
        <div class="sug-msg-text">${escapeSugHtml(item.message)}</div>
      </div>
    `).join('');
  } catch (e) {
    listEl.innerHTML = `<div class="sug-empty">${escapeSugHtml(e.message || 'Failed to load inbox.')}</div>`;
  }
}

async function loadAllSuggestionsForAdmin() {
  const listEl = document.getElementById('sugAllList');
  if (!listEl || !window._isSuperAdmin) return;
  listEl.innerHTML = '<div class="sug-empty"><i class="fas fa-spinner fa-spin"></i> Loading all comments...</div>';
  try {
    const res = await apiCall('/api/suggestions/all');
    if (res && res.status === 'success' && Array.isArray(res.suggestions)) {
      _sugAllCache = res.suggestions;
      renderAllSuggestionsList();
    } else {
      listEl.innerHTML = `<div class="sug-empty">${escapeSugHtml((res && res.message) || 'Access denied.')}</div>`;
    }
  } catch (e) {
    listEl.innerHTML = `<div class="sug-empty">${escapeSugHtml(e.message || 'Failed to load comments.')}</div>`;
  }
}

function renderAllSuggestionsList() {
  const listEl = document.getElementById('sugAllList');
  const searchEl = document.getElementById('sugAdminSearchInput');
  if (!listEl) return;
  const q = searchEl ? searchEl.value.trim().toLowerCase() : '';
  const filtered = _sugAllCache.filter(item => {
    if (!q) return true;
    return (
      String(item.senderName || '').toLowerCase().includes(q) ||
      String(item.senderUsername || '').toLowerCase().includes(q) ||
      String(item.recipientName || '').toLowerCase().includes(q) ||
      String(item.category || '').toLowerCase().includes(q) ||
      String(item.message || '').toLowerCase().includes(q)
    );
  });

  if (filtered.length === 0) {
    listEl.innerHTML = '<div class="sug-empty">No matching comments found.</div>';
    return;
  }

  listEl.innerHTML = filtered.map(item => `
    <div class="sug-card sug-card-admin">
      <div class="sug-meta-row">
        <span class="sug-badge sug-badge-sender"><i class="fas fa-user"></i> From: ${escapeSugHtml(item.senderName || item.senderUsername)}</span>
        <span class="sug-badge sug-badge-to"><i class="fas fa-arrow-right"></i> To: ${escapeSugHtml(item.recipientName || item.recipientUsername)}</span>
        <span class="sug-cat-pill">${escapeSugHtml(item.category || 'General')}</span>
        <span class="sug-time">${escapeSugHtml(formatSugTime(item.createdAt))}</span>
        <button type="button" class="sug-del-btn" onclick="deleteSuggestionAsAdmin('${escapeSugHtml(item.id)}')" title="Delete">
          <i class="fas fa-trash-alt"></i>
        </button>
      </div>
      <div class="sug-msg-text">${escapeSugHtml(item.message)}</div>
    </div>
  `).join('');
}

async function deleteSuggestionAsAdmin(id) {
  if (!id || !window._isSuperAdmin) return;
  if (!confirm('Delete this suggestion?')) return;
  try {
    const res = await apiCall(`/api/suggestions/${encodeURIComponent(id)}`, 'DELETE');
    if (res && res.status === 'success') {
      _sugAllCache = _sugAllCache.filter(item => item.id !== id);
      renderAllSuggestionsList();
      showCopyNotification('Suggestion deleted');
    }
  } catch (e) {
    alert(e.message || 'Failed to delete');
  }
}

/* ==========================================================================
   WEBAUTHN DEVICE LOCK UNLOCK (FINGERPRINT / FACE / PIN / WINDOWS HELLO)
   ========================================================================== */

const DEVICE_LOCK_CRED_KEY = 'sg_device_lock_cred';
const APP_LOCK_ENABLED_KEY = 'sg_app_lock_enabled';
const LAST_USER_KEY = 'sg_last_login_user';

function saveLastLoggedInUser(username, displayName, photoUrl = '') {
  try {
    if (!username) return;
    localStorage.setItem(LAST_USER_KEY, JSON.stringify({
      username: String(username).trim(),
      displayName: String(displayName || username).trim(),
      photoUrl: String(photoUrl || '').trim()
    }));
  } catch (e) {}
}

function getLastLoggedInUser() {
  try {
    const raw = localStorage.getItem(LAST_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function switchLoginAccountMode() {
  window._forceFullLoginFields = true;
  const userGroup = document.getElementById('loginUsernameGroup');
  const savedBar = document.getElementById('loginSavedUserBar');
  const userEl = document.getElementById('loginUsername');
  const pwEl = document.getElementById('password');
  if (savedBar) savedBar.style.display = 'none';
  if (userGroup) userGroup.style.display = 'block';
  if (userEl) {
    userEl.value = '';
    userEl.focus();
  }
  if (pwEl) pwEl.value = '';
  refreshLoginDeviceLockButton();
}

function toggleLoginPasswordVisibility() {
  const pwEl = document.getElementById('password');
  const eyeEl = document.getElementById('loginPwEyeIcon');
  if (!pwEl) return;
  const isPw = pwEl.type === 'password';
  pwEl.type = isPw ? 'text' : 'password';
  if (eyeEl) {
    eyeEl.className = isPw ? 'fas fa-eye-slash' : 'fas fa-eye';
  }
}

function refreshLoginModeUI() {
  const savedUser = !window._forceFullLoginFields ? getLastLoggedInUser() : null;
  const savedBar = document.getElementById('loginSavedUserBar');
  const userGroup = document.getElementById('loginUsernameGroup');
  const userEl = document.getElementById('loginUsername');
  const pwEl = document.getElementById('password');

  if (savedUser && savedUser.username) {
    if (userEl) userEl.value = savedUser.username;
    if (userGroup) userGroup.style.display = 'none';
    if (savedBar) {
      savedBar.style.display = 'block';
      const avEl = document.getElementById('loginSavedUserAvatar');
      const nameEl = document.getElementById('loginSavedUserName');
      const subEl = document.getElementById('loginSavedUserSub');
      if (avEl) {
        avEl.innerHTML = savedUser.photoUrl
          ? `<img src="${escapeSugHtml(savedUser.photoUrl)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`
          : '<i class="fas fa-user"></i>';
      }
      if (nameEl) nameEl.textContent = savedUser.displayName || savedUser.username;
      if (subEl) subEl.textContent = savedUser.username;
    }
    if (pwEl) pwEl.focus();
  } else {
    if (savedBar) savedBar.style.display = 'none';
    if (userGroup) userGroup.style.display = 'block';
    if (userEl) {
      userEl.value = '';
      userEl.focus();
    }
  }
  refreshLoginDeviceLockButton();
}

function b64UrlToUint8Array(b64url) {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
  const b64 = (b64url + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

function arrayBufferToB64Url(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function getSavedDeviceLockCred() {
  try {
    const raw = localStorage.getItem(DEVICE_LOCK_CRED_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function isWebAuthnSupportedOnDevice() {
  return !!(window.isSecureContext && window.PublicKeyCredential && navigator.credentials);
}

async function syncDeviceLockStatusFromServer(displayName, photoUrl, username) {
  try {
    const saved = getSavedDeviceLockCred();
    const res = await apiCall('/api/auth/webauthn/status', 'GET');
    if (!res || res.status !== 'success') return;
    const serverIds = Array.isArray(res.credentialIds) ? res.credentialIds : [];
    const meLower = String(username || '').trim().toLowerCase();

    if (saved && saved.credentialId && String(saved.username || '').trim().toLowerCase() === meLower) {
      if (serverIds.length === 0 || !serverIds.includes(saved.credentialId)) {
        if (!saved.credToken) {
          localStorage.removeItem(DEVICE_LOCK_CRED_KEY);
          localStorage.removeItem(APP_LOCK_ENABLED_KEY);
          refreshLoginDeviceLockButton();
          if (typeof refreshProfileDeviceLockUI === 'function') refreshProfileDeviceLockUI();
        }
      } else {
        const nextSaved = {
          ...saved,
          username: username || saved.username,
          displayName: displayName || saved.displayName || username,
          photoUrl: photoUrl !== undefined ? photoUrl : (saved.photoUrl || '')
        };
        localStorage.setItem(DEVICE_LOCK_CRED_KEY, JSON.stringify(nextSaved));
        if (localStorage.getItem(APP_LOCK_ENABLED_KEY) === null) {
          localStorage.setItem(APP_LOCK_ENABLED_KEY, '1');
        }
      }
    }
  } catch (e) {}
}

function refreshLoginDeviceLockButton() {
  const cardBtn = document.getElementById('loginDeviceLockBtn');
  const standaloneBtn = document.getElementById('loginDeviceLockStandaloneBtn');
  const standaloneHint = document.getElementById('loginDeviceLockStandaloneHint');
  const savedBar = document.getElementById('loginSavedUserBar');
  const divEl = document.getElementById('loginOrDivider');
  const saved = getSavedDeviceLockCred();
  const hasSavedCard = savedBar && savedBar.style.display !== 'none';
  const webAuthnReady = isWebAuthnSupportedOnDevice();
  const savedUser = getLastLoggedInUser();
  const userEl = document.getElementById('loginUsername');
  const activeUsername = (saved && saved.username) || (savedUser && savedUser.username) || (userEl ? userEl.value.trim() : '');
  const supported = !!(saved && saved.credentialId && webAuthnReady);

  const renderBtnState = (isAvailable, labelName) => {
    if (isAvailable && webAuthnReady) {
      if (hasSavedCard) {
        if (cardBtn) cardBtn.style.display = 'flex';
        if (standaloneBtn) standaloneBtn.style.display = 'none';
      } else {
        if (cardBtn) cardBtn.style.display = 'none';
        if (standaloneBtn) standaloneBtn.style.display = 'flex';
        if (standaloneHint) {
          standaloneHint.textContent = labelName
            ? `Unlock as ${labelName}`
            : 'Fingerprint, Face, or PIN';
        }
      }
      if (divEl) divEl.style.display = 'flex';
    } else {
      if (cardBtn) cardBtn.style.display = 'none';
      if (standaloneBtn) standaloneBtn.style.display = 'none';
      if (divEl) divEl.style.display = 'none';
    }
  };

  renderBtnState(supported, saved && saved.displayName);

  if (webAuthnReady && activeUsername && !window._checkingWebAuthnUser) {
    window._checkingWebAuthnUser = true;
    fetch('/api/auth/webauthn/has-device-lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: activeUsername,
        credentialId: saved && saved.credentialId ? saved.credentialId : ''
      })
    })
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!data || data.status !== 'success') return;
        if (data.hasDeviceLock) {
          renderBtnState(true, (saved && saved.displayName) || (savedUser && savedUser.displayName) || activeUsername);
        } else if (saved && (!saved.credToken)) {
          localStorage.removeItem(DEVICE_LOCK_CRED_KEY);
          localStorage.removeItem(APP_LOCK_ENABLED_KEY);
          renderBtnState(false, '');
        }
      })
      .catch(() => {})
      .finally(() => {
        window._checkingWebAuthnUser = false;
      });
  }
}

function showDeviceLockProfileMsg(msg, isError) {
  const el = document.getElementById('deviceLockMsg');
  if (!el) return;
  if (!msg) {
    el.style.display = 'none';
    return;
  }
  el.textContent = msg;
  el.className = `status-message ${isError ? 'login-status-error' : 'login-status-success'}`;
  el.style.display = 'block';
}

function refreshProfileDeviceLockUI() {
  const statusEl = document.getElementById('deviceLockStatusText');
  const btn = document.getElementById('enableDeviceLockBtn');
  const toggleRow = document.getElementById('appLockToggleRow');
  const toggleChk = document.getElementById('appLockReopenToggle');
  showDeviceLockProfileMsg('', false);

  if (!isWebAuthnSupportedOnDevice()) {
    if (statusEl) statusEl.textContent = 'Not supported in this browser (requires HTTPS / Chrome / Safari / PWA).';
    if (btn) btn.style.display = 'none';
    if (toggleRow) toggleRow.style.display = 'none';
    return;
  }

  const saved = getSavedDeviceLockCred();
  const meLower = String((currentUserProfile && currentUserProfile.username) || '').trim().toLowerCase();
  const isMine = saved && saved.credentialId && String(saved.username || '').trim().toLowerCase() === meLower;

  if (isMine) {
    if (statusEl) statusEl.textContent = 'Enabled on this device (Fingerprint / Face / PIN)';
    if (btn) {
      btn.style.display = 'inline-flex';
      btn.innerHTML = '<i class="fas fa-trash-alt"></i> Disable';
      btn.onclick = disableDeviceLockOnThisDevice;
    }
    if (toggleRow) toggleRow.style.display = 'flex';
    if (toggleChk) toggleChk.checked = localStorage.getItem(APP_LOCK_ENABLED_KEY) === '1';
  } else {
    if (statusEl) statusEl.textContent = 'Not enabled on this device yet';
    if (btn) {
      btn.style.display = 'inline-flex';
      btn.innerHTML = '<i class="fas fa-lock"></i> Enable';
      btn.onclick = enableDeviceLockOnThisDevice;
    }
    if (toggleRow) toggleRow.style.display = 'none';
  }
}

async function enableDeviceLockOnThisDevice() {
  if (!isWebAuthnSupportedOnDevice()) {
    showDeviceLockProfileMsg('Device Lock requires HTTPS and a compatible browser.', true);
    return;
  }
  const btn = document.getElementById('enableDeviceLockBtn');
  if (btn) btn.disabled = true;
  showDeviceLockProfileMsg('', false);

  try {
    const optRes = await apiCall('/api/auth/webauthn/register-options', 'POST', {});
    if (!optRes || optRes.status !== 'success' || !optRes.options) {
      throw new Error((optRes && optRes.message) || 'Could not start device lock setup.');
    }
    const opts = optRes.options;
    const publicKey = {
      challenge: b64UrlToUint8Array(opts.challenge),
      rp: opts.rp,
      user: {
        id: b64UrlToUint8Array(opts.user.id),
        name: opts.user.name,
        displayName: opts.user.displayName
      },
      pubKeyCredParams: opts.pubKeyCredParams,
      authenticatorSelection: opts.authenticatorSelection,
      excludeCredentials: (opts.excludeCredentials || []).map(c => ({
        type: c.type,
        id: b64UrlToUint8Array(c.id),
        transports: c.transports
      })),
      timeout: opts.timeout || 60000,
      attestation: 'none'
    };

    const cred = await navigator.credentials.create({ publicKey });
    if (!cred || !cred.response) {
      throw new Error('Device lock setup was cancelled.');
    }
    const spkiBuf = typeof cred.response.getPublicKey === 'function' ? cred.response.getPublicKey() : null;
    const authDataBuf = typeof cred.response.getAuthenticatorData === 'function' ? cred.response.getAuthenticatorData() : null;
    if (!spkiBuf || !authDataBuf) {
      throw new Error('This browser does not expose WebAuthn public key APIs. Please use Chrome, Edge, or Safari.');
    }
    const alg = typeof cred.response.getPublicKeyAlgorithm === 'function' ? cred.response.getPublicKeyAlgorithm() : -7;

    const verifyRes = await apiCall('/api/auth/webauthn/register-verify', 'POST', {
      credentialId: cred.id,
      clientDataJSON: arrayBufferToB64Url(cred.response.clientDataJSON),
      authenticatorData: arrayBufferToB64Url(authDataBuf),
      publicKeySpki: arrayBufferToB64Url(spkiBuf),
      alg,
      deviceLabel: navigator.platform || 'Device'
    });
    if (!verifyRes || verifyRes.status !== 'success') {
      throw new Error((verifyRes && verifyRes.message) || 'Verification failed.');
    }

    localStorage.setItem(DEVICE_LOCK_CRED_KEY, JSON.stringify({
      credentialId: verifyRes.credentialId || cred.id,
      credToken: verifyRes.credToken || '',
      username: currentUserProfile.username,
      displayName: currentUserProfile.fullName || currentUserProfile.username,
      photoUrl: currentUserProfile.photoUrl || ''
    }));
    localStorage.setItem(APP_LOCK_ENABLED_KEY, '1');
    window._appUnlockedThisLoad = true;
    refreshProfileDeviceLockUI();
    refreshLoginDeviceLockButton();
    showDeviceLockProfileMsg('Device lock unlock enabled on this device!', false);
  } catch (err) {
    showDeviceLockProfileMsg(formatFriendlyDeviceLockError(err, 'Could not enable device lock on this device.'), true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function disableDeviceLockOnThisDevice() {
  const saved = getSavedDeviceLockCred();
  if (saved && saved.credentialId) {
    try {
      await apiCall(`/api/auth/webauthn/${encodeURIComponent(saved.credentialId)}`, 'DELETE');
    } catch (e) {}
  }
  localStorage.removeItem(DEVICE_LOCK_CRED_KEY);
  localStorage.removeItem(APP_LOCK_ENABLED_KEY);
  refreshProfileDeviceLockUI();
  refreshLoginDeviceLockButton();
  showDeviceLockProfileMsg('Device lock disabled on this device.', false);
}

function toggleAppLockOnReopen(enabled) {
  localStorage.setItem(APP_LOCK_ENABLED_KEY, enabled ? '1' : '0');
  showDeviceLockProfileMsg(
    enabled ? 'App will require Device Lock when reopened.' : 'App Lock on reopen turned off.',
    false
  );
}

async function performWebAuthnAssertion() {
  const saved = getSavedDeviceLockCred();
  const usernameInput = document.getElementById('loginUsername');
  const username = (saved && saved.username) || (usernameInput ? usernameInput.value.trim() : '');
  const credentialId = saved && saved.credentialId ? saved.credentialId : '';
  const credToken = saved && saved.credToken ? saved.credToken : '';

  let optRes;
  try {
    optRes = await apiCall('/api/auth/webauthn/login-options', 'POST', { credentialId, username, credToken });
  } catch (err) {
    const msg = String((err && err.message) || '');
    if (msg.includes('No device lock registered') || msg.includes('not found')) {
      localStorage.removeItem(DEVICE_LOCK_CRED_KEY);
      localStorage.removeItem(APP_LOCK_ENABLED_KEY);
      refreshLoginDeviceLockButton();
      if (typeof refreshProfileDeviceLockUI === 'function') refreshProfileDeviceLockUI();
      throw new Error('Device lock expired after server update. Please sign in with password once and re-enable Device Lock in Profile.');
    }
    throw err;
  }
  if (!optRes || optRes.status !== 'success' || !optRes.options) {
    throw new Error((optRes && optRes.message) || 'No device lock found.');
  }
  const opts = optRes.options;
  const publicKey = {
    challenge: b64UrlToUint8Array(opts.challenge),
    rpId: opts.rpId,
    allowCredentials: (opts.allowCredentials || []).map(c => ({
      type: c.type,
      id: b64UrlToUint8Array(c.id),
      transports: c.transports
    })),
    userVerification: 'required',
    timeout: opts.timeout || 60000
  };

  const assertion = await navigator.credentials.get({ publicKey });
  if (!assertion || !assertion.response) {
    throw new Error('Device lock unlock was cancelled.');
  }

  const verifyRes = await apiCall('/api/auth/webauthn/login-verify', 'POST', {
    credentialId: assertion.id,
    credToken,
    clientDataJSON: arrayBufferToB64Url(assertion.response.clientDataJSON),
    authenticatorData: arrayBufferToB64Url(assertion.response.authenticatorData),
    signature: arrayBufferToB64Url(assertion.response.signature)
  });
  if (!verifyRes || verifyRes.status !== 'success') {
    throw new Error((verifyRes && verifyRes.message) || 'Device lock verification failed.');
  }
  try {
    const nextCred = {
      credentialId: assertion.id || credentialId,
      credToken: verifyRes.credToken || credToken || '',
      username: verifyRes.username || username,
      displayName: verifyRes.fullName || (saved && saved.displayName) || verifyRes.username || username,
      photoUrl: verifyRes.photoUrl !== undefined ? verifyRes.photoUrl : ((saved && saved.photoUrl) || '')
    };
    localStorage.setItem(DEVICE_LOCK_CRED_KEY, JSON.stringify(nextCred));
    if (nextCred.username && typeof saveLastLoggedInUser === 'function') {
      saveLastLoggedInUser(nextCred.username, nextCred.displayName, nextCred.photoUrl);
    }
  } catch (e) {}
  return verifyRes;
}

function formatFriendlyDeviceLockError(err, fallbackMsg) {
  const name = err && err.name ? String(err.name) : '';
  const msg = err && err.message ? String(err.message) : '';
  if (name === 'NotAllowedError' || /timed out|not allowed|webauthn-2/i.test(msg)) {
    return 'Verification was cancelled or timed out. Please tap again or use your password.';
  }
  if (name === 'InvalidStateError') {
    return 'Device lock is already set up on this device.';
  }
  if (name === 'NotSupportedError' || name === 'SecurityError') {
    return 'Device lock is not available here. Please use your password.';
  }
  const clean = msg.replace(/\s*See:\s*https?:\/\/\S+/gi, '').trim();
  return clean || fallbackMsg || 'Verification failed. Please try again.';
}

async function loginWithDeviceLock() {
  const btn = document.getElementById('loginDeviceLockBtn');
  if (btn) btn.disabled = true;
  showLoginStatus('Waiting for device lock verification...', 'success');
  try {
    await performWebAuthnAssertion();
    window._justLoggedIn = true;
    window._appUnlockedThisLoad = true;
    showLoginStatus('Unlocked! Loading application...', 'success');
    setTimeout(() => checkAuthentication(), 400);
  } catch (err) {
    showLoginStatus(formatFriendlyDeviceLockError(err, 'Device lock failed. Please use your password.'), 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function maybeShowAppLockOnReopen(displayName, photoUrl, username) {
  if (window._appUnlockedThisLoad) return;
  const saved = getSavedDeviceLockCred();
  const meLower = String(username || '').trim().toLowerCase();
  const lockOn = localStorage.getItem(APP_LOCK_ENABLED_KEY) === '1';
  if (!lockOn || !saved || !saved.credentialId || !isWebAuthnSupportedOnDevice()) return;
  if (String(saved.username || '').trim().toLowerCase() !== meLower) return;

  const overlay = document.getElementById('appLockOverlay');
  if (!overlay) return;
  const avatarEl = document.getElementById('appLockAvatar');
  const nameEl = document.getElementById('appLockUserName');
  const errEl = document.getElementById('appLockError');
  if (avatarEl) {
    avatarEl.innerHTML = photoUrl
      ? `<img src="${escapeSugHtml(photoUrl)}" alt="${escapeSugHtml(displayName)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`
      : '<i class="fas fa-fingerprint"></i>';
  }
  if (nameEl) nameEl.textContent = displayName || username;
  if (errEl) errEl.style.display = 'none';
  overlay.style.display = 'flex';
}

async function unlockAppWithDeviceLock() {
  const btn = document.getElementById('appLockUnlockBtn');
  const errEl = document.getElementById('appLockError');
  const overlay = document.getElementById('appLockOverlay');
  if (btn) btn.disabled = true;
  if (errEl) errEl.style.display = 'none';
  try {
    await performWebAuthnAssertion();
    window._appUnlockedThisLoad = true;
    if (overlay) overlay.style.display = 'none';
  } catch (err) {
    if (errEl) {
      errEl.textContent = formatFriendlyDeviceLockError(err, 'Verification failed. Try again or use your password.');
      errEl.style.display = 'block';
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function unlockAppWithPasswordFallback() {
  const overlay = document.getElementById('appLockOverlay');
  if (overlay) overlay.style.display = 'none';
  try { await apiCall('/api/auth/logout', 'POST'); } catch (e) {}
  showLogin();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    window._appHiddenAt = Date.now();
  } else if (window._appHiddenAt && Date.now() - window._appHiddenAt > 60000) {
    window._appHiddenAt = 0;
    if (currentUserProfile && currentUserProfile.username && !window._isLiveViewOnly) {
      window._appUnlockedThisLoad = false;
      const name = currentUserProfile.fullName || currentUserProfile.username;
      maybeShowAppLockOnReopen(name, currentUserProfile.photoUrl, currentUserProfile.username);
    }
  }
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', refreshLoginModeUI);
} else {
  refreshLoginModeUI();
}
