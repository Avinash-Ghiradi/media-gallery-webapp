/* ==========================================================================
   LIVE CLASS PERIODS, TIMETABLE, BELL TIMINGS & ATTENDANCE
   ========================================================================== */

let lcData = null;
let lcCurrentIndex = 0;
let lcActiveView = 'live';
let lcClockTimer = null;
let lcAutoSlideTimer = null;
let lcHoverPaused = false;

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
    card.addEventListener('mouseenter', () => { lcHoverPaused = true; });
    card.addEventListener('mouseleave', () => { lcHoverPaused = false; });
  }
  await loadLiveClasses();
  startLiveClassesAutoSlide();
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
  }, 4500);
}

function switchLiveClassesView(view) {
  lcActiveView = view || 'live';
  const liveEl = document.getElementById('lcViewLive');
  const attEl = document.getElementById('lcViewAttendance');
  const myEl = document.getElementById('lcViewMyPeriods');
  const bellEl = document.getElementById('lcViewBell');

  if (liveEl) liveEl.style.display = lcActiveView === 'live' ? 'block' : 'none';
  if (attEl) attEl.style.display = lcActiveView === 'attendance' ? 'block' : 'none';
  if (myEl) myEl.style.display = lcActiveView === 'myPeriods' ? 'block' : 'none';
  if (bellEl) bellEl.style.display = lcActiveView === 'bell' ? 'block' : 'none';

  ['lcBtnLive', 'lcBtnAttendance', 'lcBtnMyPeriods', 'lcBtnBell'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.classList.remove('active');
  });
  const activeMap = { live: 'lcBtnLive', attendance: 'lcBtnAttendance', myPeriods: 'lcBtnMyPeriods', bell: 'lcBtnBell' };
  const activeBtn = document.getElementById(activeMap[lcActiveView]);
  if (activeBtn) activeBtn.classList.add('active');
}

function openMarkAttendanceForClass(className) {
  switchLiveClassesView('attendance');
  const sel = document.getElementById('lcAttClassSelect');
  if (sel && className) {
    sel.value = className;
    prefillAttendanceForClass();
  }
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
      if (card) {
        card.innerHTML = `<p style="color:#ef4444;margin-bottom:10px;">${escapeLcHtml((res && res.message) || 'Failed to load live timetable.')}</p><button type="button" class="btn-secondary" onclick="loadLiveClasses()"><i class="fas fa-sync-alt"></i> Retry</button>`;
      }
      return;
    }

    lcData = res;
    if (lcCurrentIndex >= (res.classesTimetable || []).length) {
      lcCurrentIndex = 0;
    }
    renderLiveClassesTicker();
    renderLiveClassesCarousel();
    renderLiveClassesMyPeriods();
    populateAttendanceControls();
    populateBellControls();
  } catch (err) {
    console.error('loadLiveClasses error:', err);
    if (card) {
      card.innerHTML = `<p style="color:#ef4444;margin-bottom:10px;">Error loading live classes: ${escapeLcHtml(err.message || '')}</p><button type="button" class="btn-secondary" onclick="loadLiveClasses()"><i class="fas fa-sync-alt"></i> Retry</button>`;
    }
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

function renderLiveClassesCarousel() {
  if (!lcData) return;
  const list = lcData.classesTimetable || [];
  const card = document.getElementById('lcCarouselCard');
  const dotsEl = document.getElementById('lcCarouselDots');
  if (!card || list.length === 0) return;

  const cls = list[lcCurrentIndex] || list[0];
  const state = cls.dayState || lcData.dayState;
  const slot = cls.currentSlot || lcData.currentSlot;

  let statusBadge = '';
  let liveSubjectHtml = '';

  if (state === 'holiday') {
    statusBadge = '<div style="display:inline-block;padding:6px 14px;border-radius:999px;background:#fef3c7;color:#b45309;font-weight:700;font-size:0.88rem;margin:10px 0;">Holiday (Sunday)</div>';
  } else if (state === 'ended') {
    statusBadge = '<div style="display:inline-block;padding:6px 14px;border-radius:999px;background:#dcfce7;color:#15803d;font-weight:700;font-size:0.88rem;margin:10px 0;"><i class="fas fa-check-square"></i> Day Ended</div>';
  } else if (state === 'before') {
    statusBadge = '<div style="display:inline-block;padding:6px 14px;border-radius:999px;background:#eef2ff;color:#4338ca;font-weight:700;font-size:0.88rem;margin:10px 0;"><i class="fas fa-clock"></i> School Starts Soon</div>';
  } else if (state === 'break' && slot) {
    statusBadge = `<div style="display:inline-block;padding:6px 14px;border-radius:999px;background:#fef3c7;color:#b45309;font-weight:700;font-size:0.88rem;margin:10px 0;"><i class="fas fa-coffee"></i> ${escapeLcHtml(slot.label)} (${escapeLcHtml(slot.start)} - ${escapeLcHtml(slot.end)})</div>`;
  } else if (cls.currentPeriod) {
    statusBadge = `<div style="display:inline-block;padding:6px 14px;border-radius:999px;background:#dcfce7;color:#15803d;font-weight:700;font-size:0.88rem;margin:10px 0;"><i class="fas fa-circle" style="font-size:0.65rem;vertical-align:middle;"></i> ${escapeLcHtml(slot ? slot.label : 'Live')} (${escapeLcHtml(slot ? `${slot.start} - ${slot.end}` : '')})</div>`;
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
    ? `<div style="font-size:0.85rem;color:#475569;margin-bottom:10px;">Up Next: <strong>${escapeLcHtml(cls.nextPeriod.subject)}</strong>${cls.nextPeriod.teacher ? ` (${escapeLcHtml(cls.nextPeriod.teacher)})` : ''}</div>`
    : '';

  const att = cls.attendanceToday;
  const attHtml = att
    ? `<div style="margin:8px 0 12px 0;">
         <span style="display:inline-block;padding:5px 12px;border-radius:999px;background:#dcfce7;color:#15803d;font-weight:700;font-size:0.84rem;">
           <i class="fas fa-user-check"></i> Attendance: ${att.present}/${att.totalStudents} Present (${att.absent} Absent)
         </span>
       </div>`
    : `<div style="margin:8px 0 12px 0;">
         <div style="display:inline-block;padding:5px 12px;border-radius:999px;background:#fef3c7;color:#92400e;font-weight:600;font-size:0.84rem;margin-bottom:8px;">
           <i class="fas fa-hourglass-half"></i> Attendance not marked yet
         </div><br>
         <button type="button" class="btn-secondary" style="padding:5px 12px;font-size:0.82rem;border-radius:999px;" onclick="openMarkAttendanceForClass('${escapeLcHtml(cls.className)}')">
           <i class="fas fa-pen"></i> Mark Attendance
         </button>
       </div>`;

  const periodsStrip = (cls.periods || []).length > 0
    ? cls.periods.map(p => {
        const isNow = state === 'live' && slot && slot.period === p.period;
        return `
          <div style="padding:6px 10px;border-radius:8px;border:1px solid ${isNow ? '#16a34a' : '#e2e8f0'};background:${isNow ? '#dcfce7' : '#f8fafc'};font-size:0.78rem;text-align:left;">
            <div style="font-weight:700;color:${isNow ? '#15803d' : '#4338ca'};">P${p.period}: ${escapeLcHtml(p.subject)}</div>
            ${p.teacher ? `<div style="color:#64748b;font-size:0.72rem;">${escapeLcHtml(p.teacher)}</div>` : ''}
          </div>
        `;
      }).join('')
    : '<div style="font-size:0.84rem;color:#64748b;">No timetable rows found for this day in TimeTable sheet.</div>';

  card.innerHTML = `
    <div class="lc-carousel-card-inner">
      <div style="font-size:1.45rem;font-weight:800;color:#0f172a;">🏫 ${escapeLcHtml(cls.className)}</div>
      ${statusBadge}
      ${liveSubjectHtml}
      ${attHtml}
      ${nextHtml}
      <div style="margin-top:14px;padding-top:12px;border-top:1px solid #e2e8f0;display:flex;flex-wrap:wrap;gap:6px;justify-content:center;">
        ${periodsStrip}
      </div>
    </div>
  `;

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

/* ==========================================================================
   ATTENDANCE MANAGEMENT
   ========================================================================== */

function populateAttendanceControls() {
  if (!lcData) return;
  const sel = document.getElementById('lcAttClassSelect');
  const sumEl = document.getElementById('lcAttendanceSummaryTable');
  const classes = (lcData.classesTimetable || []).map(c => c.className);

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
    prefillAttendanceForClass();
  }

  if (sumEl) {
    const rows = (lcData.classesTimetable || []).map(c => {
      const a = c.attendanceToday;
      const badge = a
        ? `<span style="color:#15803d;font-weight:700;">&#10003; ${a.present}/${a.totalStudents} (${a.absent} Absent)</span>`
        : `<span style="color:#dc2626;font-weight:600;">&#10007; Not Marked</span>`;
      return `
        <tr style="border-bottom:1px solid #e2e8f0;">
          <td style="padding:8px;"><strong>${escapeLcHtml(c.className)}</strong></td>
          <td style="padding:8px;">${badge}</td>
          <td style="padding:8px;font-size:0.8rem;color:#64748b;">${a ? escapeLcHtml(a.markedBy) : '-'}</td>
          <td style="padding:8px;text-align:right;">
            <button type="button" class="btn-secondary" style="padding:4px 10px;font-size:0.78rem;" onclick="openMarkAttendanceForClass('${escapeLcHtml(c.className)}')">Mark</button>
          </td>
        </tr>
      `;
    }).join('');
    sumEl.innerHTML = `
      <div style="overflow-x:auto;">
        <table style="width:100%;border-collapse:collapse;font-size:0.86rem;">
          <thead>
            <tr style="background:#f8fafc;border-bottom:2px solid #e2e8f0;text-align:left;color:#475569;font-size:0.78rem;text-transform:uppercase;">
              <th style="padding:8px;">Class</th>
              <th style="padding:8px;">Status</th>
              <th style="padding:8px;">Marked By</th>
              <th style="padding:8px;text-align:right;">Action</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }
}

function prefillAttendanceForClass() {
  if (!lcData) return;
  const cls = (document.getElementById('lcAttClassSelect') || {}).value || '';
  const match = (lcData.classesTimetable || []).find(c => c.className === cls);
  const att = match ? match.attendanceToday : null;

  const totalEl = document.getElementById('lcAttTotal');
  const presEl = document.getElementById('lcAttPresent');
  const notesEl = document.getElementById('lcAttNotes');

  if (att) {
    if (totalEl) totalEl.value = att.totalStudents;
    if (presEl) presEl.value = att.present;
    if (notesEl) notesEl.value = att.notes || '';
  } else {
    if (totalEl) totalEl.value = '';
    if (presEl) presEl.value = '';
    if (notesEl) notesEl.value = '';
  }
  updateAttendanceAbsentPreview();
}

function updateAttendanceAbsentPreview() {
  const total = parseInt((document.getElementById('lcAttTotal') || {}).value, 10) || 0;
  const present = parseInt((document.getElementById('lcAttPresent') || {}).value, 10) || 0;
  const absent = Math.max(0, total - present);
  const el = document.getElementById('lcAttAbsentPreview');
  if (el) el.textContent = `Absent: ${absent}`;
}

async function saveClassAttendance() {
  const date = (document.getElementById('lcAttDate') || {}).value || getTodayIstIso();
  const className = (document.getElementById('lcAttClassSelect') || {}).value || '';
  const totalStudents = parseInt((document.getElementById('lcAttTotal') || {}).value, 10) || 0;
  const present = parseInt((document.getElementById('lcAttPresent') || {}).value, 10) || 0;
  const notes = ((document.getElementById('lcAttNotes') || {}).value || '').trim();
  const btn = document.getElementById('lcSaveAttBtn');

  if (!className || totalStudents <= 0) {
    showStatus('Please select Class and enter Total Students (> 0).', 'error');
    return;
  }
  if (present > totalStudents) {
    showStatus('Present count cannot exceed Total Students.', 'error');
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
      await loadLiveClasses();
    } else {
      showStatus((res && res.message) || 'Failed to save attendance.', 'error');
    }
  } catch (err) {
    showStatus('Error saving attendance.', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-save"></i> Save Attendance';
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
        <label style="display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border:1.5px solid ${checked ? '#1b5e3f' : '#cbd5e1'};border-radius:999px;background:${checked ? '#dcfce7' : '#fff'};color:${checked ? '#14532d' : '#334155'};font-size:0.84rem;font-weight:600;cursor:pointer;">
          <input type="checkbox" class="lc-bell-class-cb" value="${escapeLcHtml(c)}" ${checked ? 'checked' : ''} onchange="refreshBellCheckboxStyles()" style="appearance:auto;-webkit-appearance:checkbox;width:16px!important;height:16px!important;min-width:16px!important;padding:0!important;margin:0!important;border:none!important;accent-color:#1b5e3f;cursor:pointer;">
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
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;padding:8px;border:1px solid #e2e8f0;border-radius:8px;background:#fff;">
      <select onchange="updateBellSlotField(${idx}, 'type', this.value)" style="width:auto;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.82rem;">
        <option value="period" ${s.type === 'period' ? 'selected' : ''}>Period</option>
        <option value="break" ${s.type === 'break' ? 'selected' : ''}>Break</option>
      </select>
      <input type="text" value="${escapeLcHtml(s.label)}" oninput="updateBellSlotField(${idx}, 'label', this.value)" placeholder="Label" style="width:auto;flex:1;min-width:110px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.84rem;">
      <input type="time" value="${escapeLcHtml(s.start)}" oninput="updateBellSlotField(${idx}, 'start', this.value)" style="width:auto;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.84rem;">
      <span style="color:#64748b;">to</span>
      <input type="time" value="${escapeLcHtml(s.end)}" oninput="updateBellSlotField(${idx}, 'end', this.value)" style="width:auto;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.84rem;">
      <button type="button" onclick="removeBellEditorSlot(${idx})" style="width:28px;height:28px;min-width:28px;border-radius:6px;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;cursor:pointer;padding:0;"><i class="fas fa-times"></i></button>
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
    lbl.style.borderColor = cb.checked ? '#1b5e3f' : '#cbd5e1';
    lbl.style.background = cb.checked ? '#dcfce7' : '#fff';
    lbl.style.color = cb.checked ? '#14532d' : '#334155';
  });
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
