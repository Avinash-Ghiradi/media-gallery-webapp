/* ==========================================================================
   LIVE CLASS PERIODS & TIMETABLE VIEWER
   ========================================================================== */

let lcData = null;
let lcCurrentIndex = 0;
let lcActiveView = 'live';
let lcClockTimer = null;

function escapeLcHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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
  await loadLiveClasses();
}

function switchLiveClassesView(view) {
  lcActiveView = view || 'live';
  const liveEl = document.getElementById('lcViewLive');
  const myEl = document.getElementById('lcViewMyPeriods');
  const bellEl = document.getElementById('lcViewBell');

  if (liveEl) liveEl.style.display = lcActiveView === 'live' ? 'block' : 'none';
  if (myEl) myEl.style.display = lcActiveView === 'myPeriods' ? 'block' : 'none';
  if (bellEl) bellEl.style.display = lcActiveView === 'bell' ? 'block' : 'none';

  ['lcBtnLive', 'lcBtnMyPeriods', 'lcBtnBell'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.classList.remove('active');
  });
  const activeMap = { live: 'lcBtnLive', myPeriods: 'lcBtnMyPeriods', bell: 'lcBtnBell' };
  const activeBtn = document.getElementById(activeMap[lcActiveView]);
  if (activeBtn) activeBtn.classList.add('active');
}

async function loadLiveClasses() {
  const day = (document.getElementById('lcDaySelect') || {}).value || '';
  const card = document.getElementById('lcCarouselCard');
  if (card) {
    card.innerHTML = '<div class="loading-recent"><div class="spinner"></div><p>Loading live timetable...</p></div>';
  }

  try {
    const url = `/api/live-classes${day ? `?day=${encodeURIComponent(day)}` : ''}`;
    const res = await apiCall(url);
    if (!res || res.status !== 'success') {
      if (card) card.innerHTML = '<p style="color:#ef4444;">Failed to load live timetable.</p>';
      return;
    }

    lcData = res;
    if (lcCurrentIndex >= (res.classesTimetable || []).length) {
      lcCurrentIndex = 0;
    }
    renderLiveClassesCarousel();
    renderLiveClassesMyPeriods();
    renderLiveClassesBellSchedule();
  } catch (err) {
    console.error('loadLiveClasses error:', err);
    if (card) card.innerHTML = '<p style="color:#ef4444;">Error loading live classes.</p>';
  }
}

function selectLiveClassIndex(idx) {
  lcCurrentIndex = idx;
  renderLiveClassesCarousel();
}

function prevLiveClassCard() {
  if (!lcData || !lcData.classesTimetable.length) return;
  lcCurrentIndex = (lcCurrentIndex - 1 + lcData.classesTimetable.length) % lcData.classesTimetable.length;
  renderLiveClassesCarousel();
}

function nextLiveClassCard() {
  if (!lcData || !lcData.classesTimetable.length) return;
  lcCurrentIndex = (lcCurrentIndex + 1) % lcData.classesTimetable.length;
  renderLiveClassesCarousel();
}

function renderLiveClassesCarousel() {
  if (!lcData) return;
  const list = lcData.classesTimetable || [];
  const card = document.getElementById('lcCarouselCard');
  const dotsEl = document.getElementById('lcCarouselDots');
  const tickerEl = document.getElementById('lcBottomTicker');
  if (!card || list.length === 0) return;

  const cls = list[lcCurrentIndex] || list[0];
  let statusBadge = '';
  let liveSubjectHtml = '';

  if (lcData.dayState === 'holiday') {
    statusBadge = '<div style="display:inline-block;padding:6px 14px;border-radius:999px;background:#fef3c7;color:#b45309;font-weight:700;font-size:0.88rem;margin:10px 0;">Holiday (Sunday)</div>';
  } else if (lcData.dayState === 'ended') {
    statusBadge = '<div style="display:inline-block;padding:6px 14px;border-radius:999px;background:#dcfce7;color:#15803d;font-weight:700;font-size:0.88rem;margin:10px 0;"><i class="fas fa-check-square"></i> Day Ended</div>';
  } else if (lcData.dayState === 'before') {
    statusBadge = '<div style="display:inline-block;padding:6px 14px;border-radius:999px;background:#eef2ff;color:#4338ca;font-weight:700;font-size:0.88rem;margin:10px 0;"><i class="fas fa-clock"></i> School Starts Soon</div>';
  } else if (lcData.dayState === 'break' && lcData.currentSlot) {
    statusBadge = `<div style="display:inline-block;padding:6px 14px;border-radius:999px;background:#fef3c7;color:#b45309;font-weight:700;font-size:0.88rem;margin:10px 0;"><i class="fas fa-coffee"></i> ${escapeLcHtml(lcData.currentSlot.label)} (${escapeLcHtml(lcData.currentSlot.start)} - ${escapeLcHtml(lcData.currentSlot.end)})</div>`;
  } else if (cls.currentPeriod) {
    statusBadge = `<div style="display:inline-block;padding:6px 14px;border-radius:999px;background:#dcfce7;color:#15803d;font-weight:700;font-size:0.88rem;margin:10px 0;"><i class="fas fa-circle" style="font-size:0.65rem;vertical-align:middle;"></i> ${escapeLcHtml(lcData.currentSlot ? lcData.currentSlot.label : 'Live')} (${escapeLcHtml(lcData.currentSlot ? `${lcData.currentSlot.start} - ${lcData.currentSlot.end}` : '')})</div>`;
    liveSubjectHtml = `
      <div style="margin:8px 0 12px 0;">
        <div style="font-size:1.35rem;font-weight:800;color:#1e1b4b;">${escapeLcHtml(cls.currentPeriod.subject)}</div>
        ${cls.currentPeriod.teacher ? `<div style="font-size:0.95rem;color:#475569;margin-top:2px;"><i class="fas fa-chalkboard-teacher"></i> ${escapeLcHtml(cls.currentPeriod.teacher)}</div>` : ''}
      </div>
    `;
  } else {
    statusBadge = '<div style="display:inline-block;padding:6px 14px;border-radius:999px;background:#f1f5f9;color:#475569;font-weight:700;font-size:0.88rem;margin:10px 0;">No Period Scheduled</div>';
  }

  const nextHtml = cls.nextPeriod
    ? `<div style="font-size:0.85rem;color:#475569;margin-bottom:12px;">Up Next: <strong>${escapeLcHtml(cls.nextPeriod.subject)}</strong>${cls.nextPeriod.teacher ? ` (${escapeLcHtml(cls.nextPeriod.teacher)})` : ''}</div>`
    : '';

  const periodsStrip = (cls.periods || []).length > 0
    ? cls.periods.map(p => {
        const isNow = lcData.dayState === 'live' && lcData.currentSlot && lcData.currentSlot.period === p.period;
        return `
          <div style="padding:6px 10px;border-radius:8px;border:1px solid ${isNow ? '#16a34a' : '#e2e8f0'};background:${isNow ? '#dcfce7' : '#f8fafc'};font-size:0.78rem;text-align:left;">
            <div style="font-weight:700;color:${isNow ? '#15803d' : '#4338ca'};">P${p.period}: ${escapeLcHtml(p.subject)}</div>
            ${p.teacher ? `<div style="color:#64748b;font-size:0.72rem;">${escapeLcHtml(p.teacher)}</div>` : ''}
          </div>
        `;
      }).join('')
    : '<div style="font-size:0.84rem;color:#64748b;">No timetable rows found for this day in TimeTable sheet.</div>';

  card.innerHTML = `
    <div style="font-size:1.45rem;font-weight:800;color:#0f172a;">🏫 ${escapeLcHtml(cls.className)}</div>
    ${statusBadge}
    ${liveSubjectHtml}
    ${nextHtml}
    <div style="margin-top:14px;padding-top:12px;border-top:1px solid #e2e8f0;display:flex;flex-wrap:wrap;gap:6px;justify-content:center;">
      ${periodsStrip}
    </div>
  `;

  if (dotsEl) {
    dotsEl.innerHTML = list.map((_, idx) =>
      `<span class="lc-dot ${idx === lcCurrentIndex ? 'active' : ''}" onclick="selectLiveClassIndex(${idx})"></span>`
    ).join('');
  }

  if (tickerEl) {
    tickerEl.innerHTML = list.map((c, idx) => {
      let summary = 'Free';
      if (lcData.dayState === 'ended') summary = 'Day Ended';
      else if (lcData.dayState === 'holiday') summary = 'Holiday';
      else if (lcData.dayState === 'break') summary = 'Break';
      else if (c.currentPeriod) summary = c.currentPeriod.subject;
      else if (c.nextPeriod) summary = `Next: ${c.nextPeriod.subject}`;

      return `
        <div class="lc-ticker-item ${idx === lcCurrentIndex ? 'active' : ''}" onclick="selectLiveClassIndex(${idx})">
          <strong>🏫 ${escapeLcHtml(c.className)}</strong> <span style="opacity:0.85;">${escapeLcHtml(summary)}</span>
        </div>
      `;
    }).join('');
  }
}

function renderLiveClassesMyPeriods() {
  if (!lcData) return;
  const labelEl = document.getElementById('lcMyPeriodsDayLabel');
  const listEl = document.getElementById('lcMyPeriodsList');
  if (labelEl) labelEl.textContent = lcData.activeDay;
  if (!listEl) return;

  const periods = lcData.myPeriods || [];
  if (periods.length === 0) {
    listEl.innerHTML = `<p style="color:#64748b;">No periods found for ${escapeLcHtml(lcData.teacherName)} on ${escapeLcHtml(lcData.activeDay)}.</p>`;
    return;
  }

  listEl.innerHTML = periods.map(p => `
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

function renderLiveClassesBellSchedule() {
  if (!lcData) return;
  const labelEl = document.getElementById('lcBellDayLabel');
  const listEl = document.getElementById('lcBellScheduleList');
  if (labelEl) labelEl.textContent = lcData.activeDay;
  if (!listEl) return;

  const bell = lcData.bellSchedule || [];
  listEl.innerHTML = bell.map(b => `
    <div style="display:flex;justify-content:space-between;padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:0.9rem;background:${b.type === 'break' ? '#fffbeb' : '#fff'};">
      <strong>${escapeLcHtml(b.label)}</strong>
      <span style="color:#475569;font-weight:600;">${escapeLcHtml(b.start)} &ndash; ${escapeLcHtml(b.end)} IST</span>
    </div>
  `).join('');
}
