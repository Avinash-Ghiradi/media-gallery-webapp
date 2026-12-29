/* ==========================================================================
   SCHOOL NOTICE GENERATOR & CLASS-STRENGTH BATCH PRINT
   - Supports 2, 4, 6, 8 slips per A4 sheet (or Auto by message length)
   - Supports Particular Class, All/Selected Classes (by student strength), or Custom count
   - Supports English & Kannada Unicode cleanly
   ========================================================================== */

const NOTICE_SCHOOL_CFG_KEY = 'mysuccess_notice_school_cfg';
let noticeClassStudentsMap = {}; // lowerClassName -> [students]
let noticeTodayAttendanceMap = {}; // lowerClassName -> { marked, present, absent, totalStrength }
let noticeFeeStudents = []; // [{ studentName, className, rollNo, remainingFees, totalFees, paidFees }]
let noticeSavedList = [];
let noticeEditingId = '';
let noticeClassDisplayNames = []; // ordered list of class names
let noticePerClassDetailsMap = {}; // lowerClassName -> custom competition/details text
let noticeUserProfile = null; // { isAdmin, isClassTeacher, classTeacherOf }
let noticeInitialized = false;

const NOTICE_CLASS_ORDER = [
  'Nursery', 'LKG A', 'LKG B', 'UKG',
  '1st Standard', '2nd Standard', '3rd Standard A', '3rd Standard B',
  '4th Standard', '5th Standard', '6th Standard'
];

function escapeNoticeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getNoticeTodayDdMmYyyy() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  }).formatToParts(new Date());
  const d = parts.find(p => p.type === 'day')?.value || '01';
  const m = parts.find(p => p.type === 'month')?.value || '01';
  const y = parts.find(p => p.type === 'year')?.value || '2026';
  return `${d}/${m}/${y}`;
}

function getCurrentAcademicYearStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const startY = m >= 4 ? y : y - 1;
  const endYShort = String((startY + 1) % 100).padStart(2, '0');
  return `${startY}-${endYShort}`;
}

function getNextNoticeRefNo(prefix = 'Notice') {
  const acad = getCurrentAcademicYearStr();
  let maxNum = 0;
  (noticeSavedList || []).forEach(n => {
    const ref = String(n && n.refNo ? n.refNo : '').trim();
    const match = ref.match(/\/(\d+)\s*$/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (Number.isFinite(num) && num > maxNum) maxNum = num;
    }
  });
  return `${prefix}/${acad}/${String(maxNum + 1).padStart(2, '0')}`;
}

function loadNoticeSchoolDefaults() {
  try {
    const saved = JSON.parse(localStorage.getItem(NOTICE_SCHOOL_CFG_KEY) || '{}') || {};
    const setIfEmpty = (id, val) => {
      const el = document.getElementById(id);
      if (el && !el.value) el.value = val;
    };
    setIfEmpty('noticeTagline', saved.tagline || 'Success Eduventures');
    setIfEmpty('noticeSchoolName', saved.schoolName || 'SUCCESS SCHOOL, INDI');
    setIfEmpty('noticeSchoolAddress', saved.address || 'Pin Code - 586 209, Dist || Vijayapur, Karnataka');
    setIfEmpty('noticeSchoolEmail', saved.email || 'successschoolindi@gmail.com');
    setIfEmpty('noticeSchoolPhone', saved.phone || '9900944375, 9964882070');
    const defaultRegards = 'Regards, : -/Principal\nSuccess School, Indi';
    const isOldDefault = !saved.regards
      || saved.regards === 'Regards : -/HM, Success School, Indi'
      || saved.regards === '-/Principal\nSuccess School, Indi'
      || saved.regards === 'Regards,\n-/Principal\nSuccess School, Indi';
    setIfEmpty('noticeRegards', isOldDefault ? defaultRegards : saved.regards);
  } catch (_) {}

  const dateEl = document.getElementById('noticeDateInput');
  if (dateEl && !dateEl.value) dateEl.value = getNoticeTodayDdMmYyyy();
  const refEl = document.getElementById('noticeRefInput');
  if (refEl && !refEl.value) {
    refEl.value = getNextNoticeRefNo(getNoticeType() === 'fee' ? 'Fees' : 'Notice');
    refEl.dataset.autoSet = 'true';
  }
}

function saveNoticeSchoolDefaults() {
  try {
    const cfg = {
      tagline: document.getElementById('noticeTagline')?.value || '',
      schoolName: document.getElementById('noticeSchoolName')?.value || '',
      address: document.getElementById('noticeSchoolAddress')?.value || '',
      email: document.getElementById('noticeSchoolEmail')?.value || '',
      phone: document.getElementById('noticeSchoolPhone')?.value || '',
      regards: document.getElementById('noticeRegards')?.value || ''
    };
    localStorage.setItem(NOTICE_SCHOOL_CFG_KEY, JSON.stringify(cfg));
  } catch (_) {}
}

function switchNoticeSubTab(tabKey = 'write') {
  const key = (tabKey === 'preview' || tabKey === 'saved') ? tabKey : 'write';
  document.querySelectorAll('#noticeSubNav .notice-tab-button').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-notice-tab') === key);
  });
  const writePanel = document.getElementById('noticeWritePanel');
  const prevPanel = document.getElementById('noticePreviewPrintPanel');
  const savedPanel = document.getElementById('noticeSavedPanel');
  if (writePanel) writePanel.style.display = key === 'write' ? 'block' : 'none';
  if (prevPanel) prevPanel.style.display = key === 'preview' ? 'block' : 'none';
  if (savedPanel) savedPanel.style.display = key === 'saved' ? 'block' : 'none';
  if (key === 'preview') {
    renderNoticeLivePreview();
    updateNoticeStrengthSummary();
  } else if (key === 'saved') {
    loadSavedNoticesList();
  }
}

async function initializeNoticeTab() {
  loadNoticeSchoolDefaults();
  if (!noticeInitialized) {
    noticeInitialized = true;
    await Promise.all([refreshNoticeClassStrengths(), loadSavedNoticesList()]);
  } else {
    renderNoticeClassControls();
    renderSavedNoticesList();
    refreshNoticeClassStrengths();
  }
  renderNoticeLivePreview();
}

async function loadSavedNoticesList() {
  try {
    const res = await apiCall('/api/notices', 'GET');
    if (res && res.status === 'success') {
      noticeSavedList = Array.isArray(res.notices) ? res.notices : [];
      renderSavedNoticesList();
      const refEl = document.getElementById('noticeRefInput');
      if (refEl && !noticeEditingId && refEl.dataset.autoSet !== 'false') {
        refEl.value = getNextNoticeRefNo(getNoticeType() === 'fee' ? 'Fees' : 'Notice');
        refEl.dataset.autoSet = 'true';
        renderNoticeLivePreview();
      }
    }
  } catch (_) {}
}

function updateNoticeSaveButtonUi() {
  const saveBtn = document.getElementById('noticeSaveBtn');
  const newBtn = document.getElementById('noticeNewBtn');
  const isEditing = Boolean(noticeEditingId);
  if (saveBtn) {
    saveBtn.innerHTML = isEditing
      ? '<i class="fas fa-sync-alt"></i> Update Notice'
      : '<i class="fas fa-save"></i> Save Notice';
    saveBtn.style.color = isEditing ? '#1d4ed8' : '#047857';
    saveBtn.style.borderColor = isEditing ? '#93c5fd' : '#86efac';
    saveBtn.style.background = isEditing ? '#eff6ff' : '#ecfdf5';
  }
  if (newBtn) {
    newBtn.style.display = isEditing ? 'inline-flex' : 'none';
  }
}

function startNewNotice() {
  noticeEditingId = '';
  const setVal = (elId, v) => { const el = document.getElementById(elId); if (el) el.value = v || ''; };
  setVal('noticeAiSubjectsInput', '');
  setVal('noticeTitleInput', '');
  setVal('noticeBodyInput', '');
  setVal('noticeWishInput', '');
  setVal('noticeSide2AiSubjectsInput', '');
  setVal('noticeSide2TitleInput', '');
  setVal('noticeSide2BodyInput', '');
  setVal('noticeSide2WishInput', '');
  setVal('noticeSide2Regards', '');
  noticePerClassDetailsMap = {};
  renderNoticePerClassInputs();
  const refEl = document.getElementById('noticeRefInput');
  if (refEl) {
    refEl.value = getNextNoticeRefNo(getNoticeType() === 'fee' ? 'Fees' : 'Notice');
    refEl.dataset.autoSet = 'true';
  }
  updateNoticeSaveButtonUi();
  renderNoticeLivePreview();
}

async function saveCurrentNotice(silent = false) {
  const wasEditing = Boolean(noticeEditingId);
  const title = String(document.getElementById('noticeTitleInput')?.value || '').trim();
  const body = String(document.getElementById('noticeBodyInput')?.value || '').trim();
  if (!title && !body) {
    if (!silent && typeof showStatus === 'function') showStatus('Enter a notice title or message first.', 'warning');
    return false;
  }
  const plan = getNoticePrintPlan();
  const payload = {
    id: noticeEditingId || '',
    noticeType: getNoticeType(),
    refNo: document.getElementById('noticeRefInput')?.value || '',
    dateStr: document.getElementById('noticeDateInput')?.value || getNoticeTodayDdMmYyyy(),
    title,
    salutation: document.getElementById('noticeSalutationInput')?.value || '',
    body,
    wishLine: document.getElementById('noticeWishInput')?.value || '',
    regards: document.getElementById('noticeRegards')?.value || '',
    perSheet: document.getElementById('noticePerSheetSelect')?.value || '6',
    totalCopies: plan.totalCopies,
    bothSides: Boolean(document.getElementById('noticeBothSidesChk')?.checked),
    side2Title: document.getElementById('noticeSide2TitleInput')?.value || '',
    side2Body: document.getElementById('noticeSide2BodyInput')?.value || '',
    side2WishLine: document.getElementById('noticeSide2WishInput')?.value || '',
    side2Regards: document.getElementById('noticeSide2Regards')?.value || '',
    perClassMode: Boolean(document.getElementById('noticePerClassModeChk')?.checked),
    perClassTargetSide: document.getElementById('noticePerClassTargetSide')?.value || 'auto',
    perClassDetails: { ...noticePerClassDetailsMap },
    applyScope: document.getElementById('noticeApplyScopeSelect')?.value || 'all',
    selectedClasses: Array.from(document.querySelectorAll('.notice-cls-chk:checked')).map(cb => cb.value),
    staffRows: getNoticeType() === 'teacher' ? noticeTeacherStaffRows.map(r => ({
      name: String(r.name || '').trim(),
      designation: String(r.designation || '').trim(),
      className: String(r.className || '').trim(),
      selected: Boolean(r.selected)
    })) : []
  };
  try {
    const res = await apiCall('/api/notices', 'POST', payload);
    if (res && res.status === 'success') {
      if (res.notice && res.notice.id) noticeEditingId = res.notice.id;
      updateNoticeSaveButtonUi();
      noticeSavedList = Array.isArray(res.notices) ? res.notices : noticeSavedList;
      renderSavedNoticesList();
      if (!silent && typeof showStatus === 'function') {
        if (res.sheetSynced === false) {
          showStatus(`Saved locally, but Google Sheet sync failed (${res.sheetError || 'check Sheet/GAS deploy'}).`, 'warning');
        } else {
          showStatus(wasEditing ? 'Notice updated in Google Sheet!' : 'Notice saved to Google Sheet!', 'success');
        }
      }
      return true;
    }
    return false;
  } catch (err) {
    if (!silent && typeof showStatus === 'function') showStatus('Could not save notice: ' + err.message, 'error');
    return false;
  }
}

function loadSavedNoticeIntoEditor(id) {
  const n = noticeSavedList.find(x => x.id === id);
  if (!n) return;
  noticeEditingId = n.id;
  const setVal = (elId, v) => { const el = document.getElementById(elId); if (el) el.value = v || ''; };
  const isSavedTeacher = n.noticeType === 'teacher';
  if (isSavedTeacher && Array.isArray(n.staffRows) && n.staffRows.length > 0) {
    noticeTeacherStaffRows = n.staffRows.map(r => {
      let desig = String(r.designation || '').trim();
      let cls = String(r.className || '').trim();
      const match = !cls && desig.match(/^Class Teacher\s*\(([^)]+)\)$/i);
      if (match) {
        desig = 'Class Teacher';
        cls = match[1].trim();
      }
      return {
        name: String(r.name || '').trim(),
        designation: desig || 'Teacher',
        className: cls || '-',
        selected: r.selected !== false
      };
    });
    noticeTeacherStaffLoaded = true;
  }
  setVal('noticeTypeSelect', isSavedTeacher ? 'general' : (n.noticeType || 'general'));
  onNoticeTypeChange();
  const qtySel = document.getElementById('noticeQtyModeSelect');
  if (qtySel) {
    qtySel.value = isSavedTeacher ? 'teacher' : 'multi';
    onNoticeQtyModeChange();
  }
  setVal('noticeRefInput', n.refNo);
  const refEl = document.getElementById('noticeRefInput');
  if (refEl) refEl.dataset.autoSet = 'false';
  setVal('noticeDateInput', n.dateStr);
  setVal('noticeTitleInput', n.title);
  setVal('noticeSalutationInput', n.salutation);
  setVal('noticeBodyInput', n.body);
  setVal('noticeWishInput', n.wishLine);
  setVal('noticeRegards', n.regards);
  setVal('noticePerSheetSelect', n.perSheet || '6');

  const bothChk = document.getElementById('noticeBothSidesChk');
  if (bothChk) bothChk.checked = Boolean(n.bothSides);
  setVal('noticeSide2TitleInput', n.side2Title || '');
  setVal('noticeSide2BodyInput', n.side2Body || '');
  setVal('noticeSide2WishInput', n.side2WishLine || '');
  setVal('noticeSide2Regards', n.side2Regards || '');
  toggleNoticeBothSidesBox();

  const perClsChk = document.getElementById('noticePerClassModeChk');
  if (perClsChk) perClsChk.checked = Boolean(n.perClassMode);
  setVal('noticePerClassTargetSide', n.perClassTargetSide || 'auto');
  noticePerClassDetailsMap = (n.perClassDetails && typeof n.perClassDetails === 'object') ? { ...n.perClassDetails } : {};
  toggleNoticePerClassBox();

  const scopeSel = document.getElementById('noticeApplyScopeSelect');
  const savedScope = n.applyScope === 'selected' ? 'selected' : 'all';
  if (scopeSel) scopeSel.value = savedScope;
  const writeSelBox = document.getElementById('noticeWriteSelectedClassesBox');
  if (writeSelBox) writeSelBox.style.display = savedScope === 'selected' ? 'block' : 'none';
  if (savedScope === 'selected' && Array.isArray(n.selectedClasses)) {
    const selSet = new Set(n.selectedClasses.map(c => String(c || '').trim().toLowerCase()));
    document.querySelectorAll('.notice-cls-chk, .notice-write-cls-chk').forEach(cb => {
      cb.checked = selSet.has(String(cb.value || '').trim().toLowerCase());
    });
  } else {
    toggleAllNoticeClasses(true);
  }

  updateNoticeSaveButtonUi();
  renderNoticeLivePreview();
  switchNoticeSubTab('write');
  if (typeof showStatus === 'function') showStatus(`Loaded "${n.title || 'Notice'}" into editor. Click "Update Notice" to save changes.`, 'success');
}

async function toggleSavedNoticeActive(id) {
  if (!id) return;
  try {
    const res = await apiCall(`/api/notices/${encodeURIComponent(id)}/toggle-active`, 'POST', {});
    if (res && res.status === 'success') {
      noticeSavedList = Array.isArray(res.notices) ? res.notices : noticeSavedList;
      renderSavedNoticesList();
      if (typeof showStatus === 'function') {
        showStatus(res.isActive ? 'Notice marked Active (will show after Welcome Back).' : 'Notice marked Inactive.', 'success');
      }
    }
  } catch (_) {}
}

async function deleteSavedNotice(id) {
  if (!id || !confirm('Delete this saved notice?')) return;
  try {
    const res = await apiCall(`/api/notices/${encodeURIComponent(id)}`, 'DELETE');
    if (res && res.status === 'success') {
      if (noticeEditingId === id) {
        noticeEditingId = '';
        updateNoticeSaveButtonUi();
      }
      noticeSavedList = Array.isArray(res.notices) ? res.notices : [];
      renderSavedNoticesList();
    }
  } catch (_) {}
}

function renderSavedNoticesList() {
  const wrap = document.getElementById('noticeSavedListWrap');
  if (!wrap) return;
  const q = String(document.getElementById('noticeSavedSearchInput')?.value || '').trim().toLowerCase();
  const filtered = (noticeSavedList || []).filter(n => {
    if (!q) return true;
    return `${n.title || ''} ${n.refNo || ''} ${n.body || ''} ${n.dateStr || ''}`.toLowerCase().includes(q);
  });
  if (filtered.length === 0) {
    wrap.innerHTML = '<div style="padding:14px;text-align:center;color:#64748b;font-size:0.82rem;background:#f8fafc;border-radius:8px;">No saved notices found.</div>';
    return;
  }
  wrap.innerHTML = filtered.map(n => {
    const isFee = n.noticeType === 'fee';
    const isTeacher = n.noticeType === 'teacher';
    const isActive = n.isActive !== false;
    const badge = isTeacher
      ? '<span style="background:#eef2ff;color:#3730a3;padding:2px 7px;border-radius:999px;font-size:0.68rem;font-weight:800;">Staff Circular</span>'
      : (isFee
        ? '<span style="background:#ffedd5;color:#9a3412;padding:2px 7px;border-radius:999px;font-size:0.68rem;font-weight:800;">Fee Notice</span>'
        : '<span style="background:#eff6ff;color:#1d4ed8;padding:2px 7px;border-radius:999px;font-size:0.68rem;font-weight:800;">General</span>');
    const activeBtn = `<button type="button" onclick="toggleSavedNoticeActive('${escapeNoticeHtml(n.id)}')" title="Toggle Active Notice popup on login" style="padding:5px 10px;min-height:0;border:1px solid ${isActive ? '#86efac' : '#cbd5e1'};border-radius:7px;background:${isActive ? '#ecfdf5' : '#f8fafc'};color:${isActive ? '#047857' : '#64748b'};font-size:0.72rem;font-weight:700;cursor:pointer;">${isActive ? '&#9679; Active' : '&#9675; Inactive'}</button>`;
    return `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;padding:10px 12px;border:1px solid #e2e8f0;border-radius:10px;background:#ffffff;">
        <div style="flex:1 1 260px;min-width:0;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <strong style="font-size:0.88rem;color:#0f172a;">${escapeNoticeHtml(n.title || 'Untitled Notice')}</strong>
            ${badge}
            ${n.refNo ? `<span style="font-size:0.72rem;color:#64748b;">(${escapeNoticeHtml(n.refNo)})</span>` : ''}
          </div>
          <div style="font-size:0.76rem;color:#475569;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
            ${escapeNoticeHtml(n.body || '')}
          </div>
          <div style="font-size:0.7rem;color:#94a3b8;margin-top:2px;">
            Date: ${escapeNoticeHtml(n.dateStr || '')} &bull; Saved by ${escapeNoticeHtml(n.createdBy || 'Staff')} &bull; ${escapeNoticeHtml(n.updatedAtIst || '')}
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0;align-items:center;">
          ${activeBtn}
          <button type="button" onclick="loadSavedNoticeIntoEditor('${escapeNoticeHtml(n.id)}')" style="padding:5px 11px;min-height:0;border:1px solid #bfdbfe;border-radius:7px;background:#eff6ff;color:#1d4ed8;font-size:0.74rem;font-weight:700;cursor:pointer;">
            <i class="fas fa-folder-open"></i> Load
          </button>
          <button type="button" onclick="deleteSavedNotice('${escapeNoticeHtml(n.id)}')" style="padding:5px 9px;min-height:0;border:1px solid #fecaca;border-radius:7px;background:#fef2f2;color:#dc2626;font-size:0.74rem;font-weight:700;cursor:pointer;">
            <i class="fas fa-trash"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');
}

async function refreshNoticeClassStrengths() {
  const map = {};
  const pullFromObj = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    Object.keys(obj).forEach(k => {
      const arr = Array.isArray(obj[k]) ? obj[k] : [];
      const low = String(k || '').trim().toLowerCase();
      if (low && arr.length > 0) map[low] = arr;
    });
  };

  if (typeof compData !== 'undefined' && compData && compData.classStudents) {
    pullFromObj(compData.classStudents);
  }
  if (Object.keys(map).length === 0 && typeof exData !== 'undefined' && exData && exData.classStudentsMap) {
    pullFromObj(exData.classStudentsMap);
  }
  if (Object.keys(map).length === 0) {
    try {
      const res = await apiCall('/api/competitions', 'GET');
      if (res && res.classStudents) pullFromObj(res.classStudents);
    } catch (_) {}
  }
  if (Object.keys(map).length === 0) {
    try {
      const res = await apiCall('/api/examination', 'GET');
      if (res && res.classStudentsMap) pullFromObj(res.classStudentsMap);
    } catch (_) {}
  }

  noticeClassStudentsMap = map;
  const attMap = {};
  const attOrderedNames = [];
  const origNameByLow = {};
  Object.keys(map).forEach(low => {
    const first = Array.isArray(map[low]) && map[low][0];
    if (first && first.className) origNameByLow[low] = String(first.className).trim();
  });
  try {
    const todayIso = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const attRes = await apiCall(`/api/live-classes/attendance?date=${encodeURIComponent(todayIso)}`, 'GET');
    if (attRes && attRes.status === 'success' && Array.isArray(attRes.rows)) {
      attRes.rows.forEach(r => {
        const clsName = String(r.className || '').trim();
        const low = clsName.toLowerCase();
        if (low) {
          attOrderedNames.push(clsName);
          origNameByLow[low] = clsName;
          attMap[low] = {
            marked: Boolean(r.marked),
            present: Number(r.present) || 0,
            absent: Number(r.absent) || 0,
            totalStrength: Number(r.totalStrength) || 0
          };
        }
      });
    }
  } catch (_) {}
  noticeTodayAttendanceMap = attMap;

  const ordered = [];
  const seenLow = new Set();
  const addCls = (name) => {
    const clean = String(name || '').trim();
    const low = clean.toLowerCase();
    if (!low || seenLow.has(low)) return;
    seenLow.add(low);
    ordered.push(origNameByLow[low] || clean);
  };

  if (attOrderedNames.length > 0) {
    attOrderedNames.forEach(addCls);
  } else {
    NOTICE_CLASS_ORDER.forEach(addCls);
    Object.keys(map).sort().forEach(k => addCls(origNameByLow[k] || k));
  }

  // Always fetch fresh profile so switching accounts / Class Teacher logins scope immediately
  try {
    const pRes = await apiCall('/api/homework/profile', 'GET');
    const prof = (pRes && pRes.profile) ? pRes.profile : pRes;
    if (prof && typeof prof.isAdmin === 'boolean') {
      noticeUserProfile = prof;
    }
  } catch (_) {}

  let finalOrdered = ordered;
  if (noticeUserProfile && noticeUserProfile.isAdmin === false) {
    const rawAllowed = (Array.isArray(noticeUserProfile.classTeacherOf) && noticeUserProfile.classTeacherOf.length > 0)
      ? noticeUserProfile.classTeacherOf
      : (Array.isArray(noticeUserProfile.assignedClasses) ? noticeUserProfile.assignedClasses : []);
    const allowedSet = new Set(
      rawAllowed.map(c => String(c || '').trim().toLowerCase()).filter(Boolean)
    );
    if (allowedSet.size > 0) {
      finalOrdered = ordered.filter(c => allowedSet.has(String(c || '').trim().toLowerCase()));
      if (finalOrdered.length === 0) {
        finalOrdered = rawAllowed.map(c => String(c || '').trim()).filter(Boolean);
      }
    } else {
      finalOrdered = [];
    }
  }

  noticeClassDisplayNames = finalOrdered;
  const scopeWrap = document.getElementById('noticeApplyScopeWrap');
  if (scopeWrap) {
    const isRestrictedTeacher = Boolean(noticeUserProfile && noticeUserProfile.isAdmin === false);
    scopeWrap.style.display = isRestrictedTeacher ? 'none' : 'block';
  }
  renderNoticeClassControls();
  renderNoticePerClassInputs();
}

function toggleNoticePerClassBox() {
  const chk = document.getElementById('noticePerClassModeChk');
  const box = document.getElementById('noticePerClassBox');
  if (box) box.style.display = chk && chk.checked ? 'block' : 'none';
  if (chk && chk.checked) renderNoticePerClassInputs();
  renderNoticeLivePreview();
}

function renderNoticePerClassInputs() {
  const grid = document.getElementById('noticePerClassGrid');
  if (!grid) return;
  grid.innerHTML = noticeClassDisplayNames.map(c => {
    const low = String(c || '').trim().toLowerCase();
    const val = noticePerClassDetailsMap[low] || '';
    return `
      <div style="display:flex;align-items:center;gap:6px;background:#fff;border:1px solid #e2e8f0;border-radius:7px;padding:4px 7px;">
        <span style="font-size:0.72rem;font-weight:700;color:#1e293b;min-width:92px;white-space:nowrap;">${escapeNoticeHtml(c)}</span>
        <input type="text" data-notice-cls="${escapeNoticeHtml(low)}" value="${escapeNoticeHtml(val)}" oninput="onNoticePerClassDetailInput(this)" placeholder="Competition / details..." style="flex:1;min-width:0;height:28px;padding:0 7px;border:1px solid #cbd5e1;border-radius:5px;font-size:0.74rem;box-sizing:border-box;">
      </div>
    `;
  }).join('');
}

function onNoticePerClassDetailInput(input) {
  const low = String(input?.getAttribute('data-notice-cls') || '').trim().toLowerCase();
  if (!low) return;
  noticePerClassDetailsMap[low] = String(input.value || '');
  updateNoticeStrengthSummary();
  renderNoticeLivePreview();
}

function clearNoticePerClassDetails() {
  noticePerClassDetailsMap = {};
  renderNoticePerClassInputs();
  renderNoticeLivePreview();
}

function getNoticeClassCustomDetail(clsName, isSide2 = false) {
  const chk = document.getElementById('noticePerClassModeChk');
  if (!chk || !chk.checked) return '';
  const target = document.getElementById('noticePerClassTargetSide')?.value || 'auto';
  const bothSides = Boolean(document.getElementById('noticeBothSidesChk')?.checked);
  if (target === 'auto') {
    if (bothSides && !isSide2) return '';
    if (!bothSides && isSide2) return '';
  } else if (target === 'side1' && isSide2) {
    return '';
  } else if (target === 'side2' && !isSide2) {
    return '';
  }
  const low = String(clsName || '').trim().toLowerCase();
  return String(noticePerClassDetailsMap[low] || '').trim();
}

function getNoticePerClassAiSummary(isSide2 = false) {
  const chk = document.getElementById('noticePerClassModeChk');
  if (!chk || !chk.checked) return '';
  const entries = noticeClassDisplayNames
    .map(c => ({ c, d: getNoticeClassCustomDetail(c, isSide2) }))
    .filter(x => x.d)
    .slice(0, 6)
    .map(x => `${x.c}: ${x.d}`);
  return entries.join('; ');
}

function toggleNoticeBothSidesBox() {
  const chk = document.getElementById('noticeBothSidesChk');
  const box = document.getElementById('noticeSide2Box');
  const prev2 = document.getElementById('noticeLivePreviewSide2Container');
  const on = Boolean(chk && chk.checked);
  if (box) box.style.display = on ? 'block' : 'none';
  if (prev2) prev2.style.display = on ? 'block' : 'none';
  updateNoticeStrengthSummary();
  renderNoticeLivePreview();
}

let noticeTeacherStaffRows = [];
let noticeTeacherStaffLoaded = false;
let noticeCallerDesignation = 'Principal';
let noticeCallerName = '';

function getStaffCircularRegardsText() {
  const desig = String(noticeCallerDesignation || 'Principal').trim() || 'Principal';
  const name = String(noticeCallerName || '').trim();
  return name
    ? `Regards, : ${name}\n${desig}, Success School, Indi`
    : `Regards, : -/${desig}\nSuccess School, Indi`;
}

function getNoticeType() {
  if (document.getElementById('noticeQtyModeSelect')?.value === 'teacher') return 'teacher';
  return document.getElementById('noticeTypeSelect')?.value || 'general';
}

async function loadNoticeTeacherStaff(forceRefresh = false) {
  if (noticeTeacherStaffLoaded && !forceRefresh && noticeTeacherStaffRows.length > 0) {
    renderNoticeTeacherStaffList();
    return;
  }
  const listEl = document.getElementById('noticeTeacherStaffList');
  if (listEl) {
    listEl.innerHTML = '<div style="font-size:0.74rem;color:#4338ca;padding:6px;">Loading staff list...</div>';
  }
  try {
    const res = await apiCall('/api/notice/staff-list');
    if (res) {
      if (res.callerDesignation) noticeCallerDesignation = String(res.callerDesignation).trim() || 'Principal';
      if (res.callerName !== undefined) noticeCallerName = String(res.callerName || '').trim();
      if (getNoticeType() === 'teacher') {
        const regEl = document.getElementById('noticeRegards');
        if (regEl && (!regEl.value.trim() || /^Regards,\s*:/i.test(regEl.value.trim()))) {
          regEl.value = getStaffCircularRegardsText();
        }
      }
    }
    const staff = Array.isArray(res && res.staff) ? res.staff : [];
    noticeTeacherStaffRows = staff.map(s => ({
      name: String(s.name || '').trim(),
      designation: String(s.designation || 'Teacher').trim(),
      className: String(s.className || '-').trim(),
      selected: true
    })).filter(s => s.name);
    noticeTeacherStaffLoaded = true;
  } catch (_) {
    if (!noticeTeacherStaffRows.length) noticeTeacherStaffRows = [];
  }
  renderNoticeTeacherStaffList();
  renderNoticeLivePreview();
}

function renderNoticeTeacherStaffList() {
  const listEl = document.getElementById('noticeTeacherStaffList');
  const cntEl = document.getElementById('noticeTeacherStaffCount');
  const selectedCount = noticeTeacherStaffRows.filter(r => r.selected !== false && String(r.name || '').trim()).length;
  if (cntEl) cntEl.textContent = String(selectedCount);
  if (!listEl) return;
  if (noticeTeacherStaffRows.length === 0) {
    listEl.innerHTML = '<div style="font-size:0.74rem;color:#64748b;padding:6px;background:#fff;border-radius:6px;">No staff loaded. Click "+ Add Staff" to add rows manually.</div>';
    return;
  }
  listEl.innerHTML = noticeTeacherStaffRows.map((row, idx) => `
    <div style="display:flex;align-items:center;gap:4px;background:#ffffff;border:1px solid #c7d2fe;border-radius:6px;padding:3px 6px;">
      <input type="checkbox" ${row.selected !== false ? 'checked' : ''} onchange="updateNoticeStaffRow(${idx}, 'selected', this.checked)" style="margin:0;width:13px;height:13px;flex-shrink:0;">
      <span style="font-size:0.68rem;font-weight:700;color:#64748b;width:18px;flex-shrink:0;">${idx + 1}.</span>
      <input type="text" value="${escapeNoticeHtml(row.name)}" oninput="updateNoticeStaffRow(${idx}, 'name', this.value)" placeholder="Staff Name" style="flex:1.3 1 100px;min-width:0;height:26px;padding:0 6px;border:1px solid #e2e8f0;border-radius:5px;font-size:0.73rem;font-weight:700;box-sizing:border-box;">
      <input type="text" value="${escapeNoticeHtml(row.designation)}" oninput="updateNoticeStaffRow(${idx}, 'designation', this.value)" placeholder="Designation" style="flex:0.9 1 75px;min-width:0;height:26px;padding:0 6px;border:1px solid #e2e8f0;border-radius:5px;font-size:0.71rem;box-sizing:border-box;">
      <input type="text" value="${escapeNoticeHtml(row.className || '-')}" oninput="updateNoticeStaffRow(${idx}, 'className', this.value)" placeholder="Class" style="flex:0.8 1 68px;min-width:0;height:26px;padding:0 6px;border:1px solid #e2e8f0;border-radius:5px;font-size:0.71rem;box-sizing:border-box;">
      <button type="button" onclick="removeNoticeStaffRow(${idx})" title="Remove" style="padding:2px 6px;min-height:0;border:1px solid #fecaca;border-radius:5px;background:#fef2f2;color:#dc2626;font-size:0.7rem;font-weight:700;cursor:pointer;flex-shrink:0;">&times;</button>
    </div>
  `).join('');
}

function updateNoticeStaffRow(idx, field, val) {
  if (!noticeTeacherStaffRows[idx]) return;
  noticeTeacherStaffRows[idx][field] = val;
  const cntEl = document.getElementById('noticeTeacherStaffCount');
  if (cntEl) {
    cntEl.textContent = String(noticeTeacherStaffRows.filter(r => r.selected !== false && String(r.name || '').trim()).length);
  }
  renderNoticeLivePreview();
}

function addNoticeStaffRow() {
  noticeTeacherStaffRows.push({ name: '', designation: 'Teacher', className: '-', selected: true });
  noticeTeacherStaffLoaded = true;
  renderNoticeTeacherStaffList();
  renderNoticeLivePreview();
}

function removeNoticeStaffRow(idx) {
  noticeTeacherStaffRows.splice(idx, 1);
  renderNoticeTeacherStaffList();
  renderNoticeLivePreview();
}

function toggleAllNoticeStaff(checked) {
  noticeTeacherStaffRows.forEach(r => { r.selected = Boolean(checked); });
  renderNoticeTeacherStaffList();
  renderNoticeLivePreview();
}

function onNoticeTypeChange() {
  const type = getNoticeType();
  const isFee = type === 'fee';
  const isTeacher = type === 'teacher';

  const feeBox = document.getElementById('noticeFeeExcelBox');
  if (feeBox) feeBox.style.display = isFee ? 'block' : 'none';

  const teacherBox = document.getElementById('noticeTeacherStaffBox');
  if (teacherBox) teacherBox.style.display = isTeacher ? 'block' : 'none';

  const applyScopeWrap = document.getElementById('noticeApplyScopeWrap');
  if (applyScopeWrap) applyScopeWrap.style.display = isTeacher ? 'none' : 'block';

  document.querySelectorAll('.notice-sal-parent-btn').forEach(b => { b.style.display = isTeacher ? 'none' : 'inline-block'; });
  document.querySelectorAll('.notice-sal-teacher-btn').forEach(b => { b.style.display = isTeacher ? 'inline-block' : 'none'; });

  const salEl = document.getElementById('noticeSalutationInput');
  const aiLangEl = document.getElementById('noticeAiLangSelect');
  const perSheetEl = document.getElementById('noticePerSheetSelect');
  const qtyModeEl = document.getElementById('noticeQtyModeSelect');
  const customCntEl = document.getElementById('noticeCustomCountInput');

  if (isTeacher) {
    loadNoticeTeacherStaff(false);
    if (aiLangEl) aiLangEl.value = 'Both';
    if (salEl && (!salEl.value.trim() || salEl.value.trim() === 'ಆತ್ಮೀಯ ಪಾಲಕರೇ' || salEl.value.trim() === 'Dear Parents,' || salEl.value.trim() === 'Dear Teachers & Staff,')) {
      salEl.value = 'Respected Staff,';
    }
    if (perSheetEl) perSheetEl.value = '1';
    if (qtyModeEl) {
      qtyModeEl.value = 'custom';
      if (customCntEl) customCntEl.value = '1';
      onNoticeQtyModeChange();
    }
    const refEl = document.getElementById('noticeRefInput');
    if (refEl && (!refEl.value.trim() || refEl.dataset.autoSet === 'true')) {
      refEl.value = getNextNoticeRefNo('StaffCircular');
      refEl.dataset.autoSet = 'true';
    }
  } else {
    if (salEl && (salEl.value.trim() === 'Respected Staff,' || salEl.value.trim() === 'Dear Teachers & Staff,' || salEl.value.trim() === 'ಆತ್ಮೀಯ ಸಿಬ್ಬಂದಿ ವರ್ಗದವರೇ,' || salEl.value.trim() === 'ಆತ್ಮೀಯ ಶಿಕ್ಷಕರು ಮತ್ತು ಸಿಬ್ಬಂದಿಯವರೇ,')) {
      salEl.value = 'ಆತ್ಮೀಯ ಪಾಲಕರೇ';
    }
    if (perSheetEl && perSheetEl.value === '1') perSheetEl.value = '6';
    if (qtyModeEl && qtyModeEl.value === 'custom' && customCntEl && customCntEl.value === '1') {
      qtyModeEl.value = 'multi';
      onNoticeQtyModeChange();
    }
    if (isFee) {
      const titleEl = document.getElementById('noticeTitleInput');
      if (titleEl && !titleEl.value.trim()) titleEl.value = 'Fee Reminder Notice';
      const refEl = document.getElementById('noticeRefInput');
      if (refEl && (!refEl.value.trim() || refEl.dataset.autoSet === 'true')) {
        refEl.value = getNextNoticeRefNo('Fees');
        refEl.dataset.autoSet = 'true';
      }
    } else {
      const refEl = document.getElementById('noticeRefInput');
      if (refEl && (!refEl.value.trim() || refEl.dataset.autoSet === 'true')) {
        refEl.value = getNextNoticeRefNo('Notice');
        refEl.dataset.autoSet = 'true';
      }
    }
  }
  renderNoticeClassControls();
  renderNoticeLivePreview();
}

function downloadNoticeFeeSampleExcel() {
  if (typeof XLSX === 'undefined') {
    if (typeof showStatus === 'function') showStatus('Excel library is still loading.', 'warning');
    return;
  }
  const sampleRows = [
    { 'Student Name': 'Aarav Tolanur', 'Class': 'Nursery', 'Roll No': '01', 'Total Fees': 15000, 'Paid Fees': 10000, 'Remaining Fees': 5000 },
    { 'Student Name': 'Adviti Pattar', 'Class': 'Nursery', 'Roll No': '02', 'Total Fees': 15000, 'Paid Fees': 15000, 'Remaining Fees': 0 },
    { 'Student Name': 'Shreya Awati', 'Class': 'UKG', 'Roll No': '24', 'Total Fees': 18000, 'Paid Fees': 12000, 'Remaining Fees': 6000 }
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'RemainingFees');
  XLSX.writeFile(wb, 'Sample_Remaining_Fees.xlsx');
}

function parseNoticeFeeNumber(val) {
  const num = Number(String(val ?? '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(num) ? Math.max(0, num) : 0;
}

function handleNoticeFeeExcelUpload(file) {
  if (!file) return;
  if (typeof XLSX === 'undefined') {
    if (typeof showStatus === 'function') showStatus('Excel library is still loading.', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const wb = XLSX.read(ev.target.result, { type: 'array' });
      const firstSheet = wb.SheetNames[0];
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], { defval: '' });
      const pickCol = (row, patterns) => {
        const keys = Object.keys(row);
        for (const p of patterns) {
          const k = keys.find(key => p.test(String(key).trim().toLowerCase()));
          if (k !== undefined && String(row[k]).trim() !== '') return row[k];
        }
        return '';
      };

      const parsed = [];
      rows.forEach(r => {
        const studentName = String(pickCol(r, [/^student.?name$/, /^full.?name$/, /^name$/])).trim();
        const className = String(pickCol(r, [/^class.?name$/, /^class$/, /^std$/])).trim();
        const rollNo = String(pickCol(r, [/^roll.?no/, /^roll.?number$/, /^admission/, /^adm/])).trim();
        const totalFees = parseNoticeFeeNumber(pickCol(r, [/total.?fee/, /^total$/]));
        const paidFees = parseNoticeFeeNumber(pickCol(r, [/paid.?fee/, /^paid$/]));
        let remainingFees = parseNoticeFeeNumber(pickCol(r, [/remain/, /pending/, /balance/, /due/, /^fee/, /^amount$/]));
        if (!remainingFees && totalFees > paidFees) {
          remainingFees = totalFees - paidFees;
        }
        if (studentName) {
          parsed.push({ studentName, className, rollNo, totalFees, paidFees, remainingFees });
        }
      });

      noticeFeeStudents = parsed;
      const dueList = parsed.filter(s => s.remainingFees > 0);
      const totalDue = dueList.reduce((acc, s) => acc + s.remainingFees, 0);
      const statusEl = document.getElementById('noticeFeeStatusBadge');
      if (statusEl) {
        statusEl.textContent = `${dueList.length} due (${parsed.length} total) • ₹${totalDue.toLocaleString('en-IN')}`;
      }
      if (typeof showStatus === 'function') {
        showStatus(`Loaded ${parsed.length} student(s) from Excel (${dueList.length} with remaining fees).`, 'success');
      }
      renderNoticeClassControls();
      renderNoticeLivePreview();
    } catch (err) {
      if (typeof showStatus === 'function') showStatus('Could not read Excel file: ' + err.message, 'error');
    }
  };
  reader.readAsArrayBuffer(file);
}

function getActiveNoticeFeeStudentsForClass(clsName = '') {
  const onlyDue = document.getElementById('noticeFeeOnlyDueChk')?.checked !== false;
  const lowCls = String(clsName || '').trim().toLowerCase();
  return noticeFeeStudents.filter(s => {
    if (onlyDue && !(s.remainingFees > 0)) return false;
    if (lowCls && String(s.className || '').trim().toLowerCase() !== lowCls) return false;
    return true;
  });
}

function getNoticeCountSource() {
  return document.getElementById('noticeCountSourceSelect')?.value || 'strength';
}

function getNoticeClassStrength(clsName) {
  if (getNoticeType() === 'fee' && noticeFeeStudents.length > 0) {
    return getActiveNoticeFeeStudentsForClass(clsName).length;
  }
  const low = String(clsName || '').trim().toLowerCase();
  const source = getNoticeCountSource();
  if (source === 'attendance') {
    const att = noticeTodayAttendanceMap[low];
    return att && att.marked ? att.present : 0;
  }
  const arr = noticeClassStudentsMap[low];
  if (Array.isArray(arr) && arr.length > 0) return arr.length;
  const att = noticeTodayAttendanceMap[low];
  return att ? (att.totalStrength || 0) : 0;
}

function getNoticeClassCountLabel(clsName) {
  if (getNoticeType() === 'fee' && noticeFeeStudents.length > 0) {
    return `${getNoticeClassStrength(clsName)} fee due`;
  }
  const low = String(clsName || '').trim().toLowerCase();
  const source = getNoticeCountSource();
  const cnt = getNoticeClassStrength(clsName);
  if (source === 'attendance') {
    const att = noticeTodayAttendanceMap[low];
    if (!att || !att.marked) return `${cnt} (not marked)`;
    return `${cnt} present`;
  }
  return `${cnt} students`;
}

function onNoticeCountSourceChange() {
  renderNoticeClassControls();
}

function renderNoticeClassControls() {
  const singleSel = document.getElementById('noticeSingleClassSelect');
  if (singleSel) {
    const prev = singleSel.value;
    singleSel.innerHTML = noticeClassDisplayNames.map(c => {
      return `<option value="${escapeNoticeHtml(c)}">${escapeNoticeHtml(c)} (${escapeNoticeHtml(getNoticeClassCountLabel(c))})</option>`;
    }).join('');
    if (prev && noticeClassDisplayNames.includes(prev)) singleSel.value = prev;
  }

  const multiWrap = document.getElementById('noticeMultiClassesWrap');
  const writeGrid = document.getElementById('noticeWriteClassesGrid');
  const buildChipHtml = (c, clsAttr) => {
    const cnt = getNoticeClassStrength(c);
    return `
      <label style="display:flex;align-items:center;justify-content:space-between;gap:4px;padding:3px 7px;background:#ffffff;border:1px solid #cbd5e1;border-radius:6px;font-size:0.71rem;font-weight:700;cursor:pointer;min-width:0;box-sizing:border-box;">
        <span style="display:inline-flex;align-items:center;gap:4px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
          <input type="checkbox" class="${clsAttr}" value="${escapeNoticeHtml(c)}" ${cnt > 0 ? 'checked' : ''} onchange="syncNoticeClassSelection('${clsAttr}', this)" style="margin:0;width:13px;height:13px;flex-shrink:0;">
          <span style="overflow:hidden;text-overflow:ellipsis;">${escapeNoticeHtml(c)}</span>
        </span>
        <span style="background:#eff6ff;color:#1d4ed8;padding:1px 5px;border-radius:999px;font-size:0.65rem;flex-shrink:0;">${cnt}</span>
      </label>
    `;
  };
  if (multiWrap) {
    multiWrap.innerHTML = noticeClassDisplayNames.map(c => buildChipHtml(c, 'notice-cls-chk')).join('');
  }
  if (writeGrid) {
    writeGrid.innerHTML = noticeClassDisplayNames.map(c => buildChipHtml(c, 'notice-write-cls-chk')).join('');
  }
  onNoticeQtyModeChange();
}

function syncNoticeClassSelection(sourceClass, cb) {
  const val = cb.value;
  const checked = cb.checked;
  const otherSelector = sourceClass === 'notice-write-cls-chk' ? '.notice-cls-chk' : '.notice-write-cls-chk';
  document.querySelectorAll(otherSelector).forEach(other => {
    if (other.value === val) other.checked = checked;
  });
  const allBoxes = Array.from(document.querySelectorAll('.notice-cls-chk'));
  const allChecked = allBoxes.length > 0 && allBoxes.every(x => x.checked);
  const scopeSel = document.getElementById('noticeApplyScopeSelect');
  if (scopeSel && sourceClass === 'notice-cls-chk') {
    scopeSel.value = allChecked ? 'all' : 'selected';
    const box = document.getElementById('noticeWriteSelectedClassesBox');
    if (box) box.style.display = scopeSel.value === 'selected' ? 'block' : 'none';
  }
  updateNoticeStrengthSummary();
  renderNoticeLivePreview();
}

function onNoticeApplyScopeChange() {
  const scope = document.getElementById('noticeApplyScopeSelect')?.value || 'all';
  const box = document.getElementById('noticeWriteSelectedClassesBox');
  if (box) box.style.display = scope === 'selected' ? 'block' : 'none';
  if (scope === 'all') {
    toggleAllNoticeClasses(true);
  }
  const qtySel = document.getElementById('noticeQtyModeSelect');
  if (qtySel && qtySel.value !== 'multi') {
    qtySel.value = 'multi';
    onNoticeQtyModeChange();
  }
  renderNoticeLivePreview();
}

function toggleAllNoticeClasses(checked) {
  document.querySelectorAll('.notice-cls-chk, .notice-write-cls-chk').forEach(cb => {
    cb.checked = checked;
  });
  updateNoticeStrengthSummary();
  renderNoticeLivePreview();
}

function onNoticeQtyModeChange() {
  const mode = document.getElementById('noticeQtyModeSelect')?.value || 'multi';
  const isTeacher = mode === 'teacher';
  const multiBox = document.getElementById('noticeAllClassesBox');
  const customBox = document.getElementById('noticeCustomCountBox');
  const teacherBox = document.getElementById('noticeTeacherStaffBox');
  const perSheetEl = document.getElementById('noticePerSheetSelect');
  const salEl = document.getElementById('noticeSalutationInput');
  const aiLangEl = document.getElementById('noticeAiLangSelect');

  if (multiBox) multiBox.style.display = mode === 'multi' ? 'block' : 'none';
  if (customBox) customBox.style.display = mode === 'custom' ? 'block' : 'none';
  if (teacherBox) teacherBox.style.display = isTeacher ? 'block' : 'none';

  document.querySelectorAll('.notice-sal-parent-btn').forEach(b => { b.style.display = isTeacher ? 'none' : 'inline-block'; });
  document.querySelectorAll('.notice-sal-teacher-btn').forEach(b => { b.style.display = isTeacher ? 'inline-block' : 'none'; });

  if (isTeacher) {
    loadNoticeTeacherStaff(false);
    if (perSheetEl) perSheetEl.value = '1';
    if (aiLangEl) aiLangEl.value = 'Both';
    const curSal = salEl ? salEl.value.trim() : '';
    if (salEl && (!curSal || /ಪಾಲಕರೇ|parents|^respected staff,?$/i.test(curSal))) {
      salEl.value = 'Respected Staff members,';
    }
    const regEl = document.getElementById('noticeRegards');
    if (regEl && (!regEl.value.trim() || /^Regards,\s*:/i.test(regEl.value.trim()))) {
      regEl.value = getStaffCircularRegardsText();
    }
  } else {
    if (perSheetEl && perSheetEl.value === '1') perSheetEl.value = '6';
    const curSal = salEl ? salEl.value.trim() : '';
    if (salEl && /respected staff|ಸಿಬ್ಬಂದಿ ವರ್ಗದವರೇ/i.test(curSal)) {
      salEl.value = 'ಆತ್ಮೀಯ ಪಾಲಕರೇ';
    }
    const regEl = document.getElementById('noticeRegards');
    if (regEl && (regEl.value.includes('President,') || regEl.value.includes('Administrator,') || (noticeCallerName && regEl.value.includes(noticeCallerName)))) {
      regEl.value = 'Regards, : -/Principal\nSuccess School, Indi';
    }
  }
  updateNoticeStrengthSummary();
  renderNoticeLivePreview();
}

function getEffectiveNoticePerSheet() {
  const raw = document.getElementById('noticePerSheetSelect')?.value || 'auto';
  if (raw !== 'auto') return parseInt(raw, 10) || 6;
  const msgLen = String(document.getElementById('noticeBodyInput')?.value || '').trim().length;
  if (msgLen <= 160) return 8;
  if (msgLen <= 380) return 6;
  if (msgLen <= 650) return 4;
  return 2;
}

function getNoticePrintPlan() {
  const mode = document.getElementById('noticeQtyModeSelect')?.value || 'multi';
  const extra = Math.max(0, parseInt(document.getElementById('noticeExtraCopiesInput')?.value || '0', 10) || 0);
  const perSheet = getEffectiveNoticePerSheet();
  const bundles = [];

  const isFeeMode = getNoticeType() === 'fee' && noticeFeeStudents.length > 0;
  const perClassOn = Boolean(document.getElementById('noticePerClassModeChk')?.checked);
  const skipEmptyComp = Boolean(document.getElementById('noticeSkipEmptyCompClassChk')?.checked);
  const bothSidesOn = Boolean(document.getElementById('noticeBothSidesChk')?.checked);
  const isClassSkipped = (clsName) => {
    if (!perClassOn || !skipEmptyComp || bothSidesOn) return false;
    const low = String(clsName || '').trim().toLowerCase();
    return !String(noticePerClassDetailsMap[low] || '').trim();
  };

  if (mode === 'teacher') {
    bundles.push({ className: 'Staff Circular', copies: Math.max(1, 1 + extra), strength: 1, feeList: [] });
  } else if (mode === 'particular') {
    const cls = document.getElementById('noticeSingleClassSelect')?.value || '';
    const strength = getNoticeClassStrength(cls);
    const feeList = isFeeMode ? getActiveNoticeFeeStudentsForClass(cls) : [];
    const copies = isClassSkipped(cls) ? 0 : (isFeeMode ? feeList.length : Math.max(1, strength + extra));
    if (copies > 0) bundles.push({ className: cls || 'Class', copies, strength, feeList });
  } else if (mode === 'multi') {
    document.querySelectorAll('.notice-cls-chk:checked').forEach(cb => {
      const cls = cb.value;
      if (isClassSkipped(cls)) return;
      const strength = getNoticeClassStrength(cls);
      const feeList = isFeeMode ? getActiveNoticeFeeStudentsForClass(cls) : [];
      const copies = isFeeMode ? feeList.length : (strength + extra);
      if (copies > 0) bundles.push({ className: cls, copies, strength, feeList });
    });
  } else {
    const feeList = isFeeMode ? getActiveNoticeFeeStudentsForClass('') : [];
    const custom = isFeeMode
      ? feeList.length
      : Math.max(1, parseInt(document.getElementById('noticeCustomCountInput')?.value || '6', 10) || 6);
    bundles.push({ className: '', copies: custom, strength: custom, feeList });
  }

  const totalCopies = bundles.reduce((s, b) => s + b.copies, 0);
  const totalSheets = bundles.reduce((s, b) => s + Math.ceil(b.copies / perSheet), 0);
  return { mode, perSheet, bundles, totalCopies, totalSheets };
}

function updateNoticeStrengthSummary() {
  const el = document.getElementById('noticeStrengthSummary');
  if (!el) return;
  const plan = getNoticePrintPlan();
  const bothSides = Boolean(document.getElementById('noticeBothSidesChk')?.checked);
  const autoTag = (document.getElementById('noticePerSheetSelect')?.value || 'auto') === 'auto' ? ` (Auto: ${plan.perSheet}/sheet)` : '';
  const isLandscape = plan.perSheet === 6 || plan.perSheet === 8;
  const duplexEdge = isLandscape ? 'Flip on Short Edge (Landscape)' : 'Flip on Long Edge (Portrait)';
  const duplexTag = bothSides
    ? ` &bull; Both-Side: <strong>${plan.totalSheets * 2}</strong> A4 sides<div style="margin-top:4px;font-size:0.74rem;color:#047857;font-weight:700;"><i class="fas fa-print"></i> Duplex Setting: Select <u>${duplexEdge}</u> when printing</div>`
    : '';
  el.innerHTML = `Total Notices: <strong>${plan.totalCopies}</strong> &bull; Per Sheet: <strong>${plan.perSheet}${escapeNoticeHtml(autoTag)}</strong> &bull; A4 Sheets Needed: <strong>${plan.totalSheets}</strong>${duplexTag}`;
}

function setNoticeSalutationPreset(val) {
  const el = document.getElementById('noticeSalutationInput');
  if (el) {
    el.value = val;
    renderNoticeLivePreview();
  }
}

async function generateNoticeWithAi() {
  const subjEl = document.getElementById('noticeAiSubjectsInput');
  const titleEl = document.getElementById('noticeTitleInput');
  const subjects = String(subjEl?.value || '').trim();
  const title = String(titleEl?.value || '').trim();
  if (!subjects && !title) {
    if (typeof showStatus === 'function') showStatus('Please enter Subjects / Topic first (e.g. Drawing & Quiz Competition).', 'warning');
    if (subjEl) subjEl.focus();
    return;
  }
  const btn = document.getElementById('noticeAiGenerateBtn');
  const lang = document.getElementById('noticeAiLangSelect')?.value || 'Kannada';
  const dateStr = document.getElementById('noticeDateInput')?.value || getNoticeTodayDdMmYyyy();
  const schoolName = document.getElementById('noticeSchoolName')?.value || 'Success School, Indi';

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Writing...';
  }
  try {
    const res = await apiCall('/api/notice/ai-generate', 'POST', {
      subjects,
      noticeTitle: title,
      language: lang,
      dateStr,
      schoolName,
      noticeType: getNoticeType(),
      perClassCompetitions: getNoticePerClassAiSummary(false)
    });
    if (res && res.status === 'success') {
      const salEl = document.getElementById('noticeSalutationInput');
      const bodyEl = document.getElementById('noticeBodyInput');
      const wishEl = document.getElementById('noticeWishInput');
      if (titleEl && res.title) titleEl.value = res.title;
      if (salEl && res.salutation) salEl.value = res.salutation;
      if (bodyEl && res.body) bodyEl.value = res.body;
      if (wishEl) wishEl.value = res.wishLine || '';
      renderNoticeLivePreview();
      if (typeof showStatus === 'function') showStatus('AI created Notice Name & Message!', 'success');
    } else {
      if (typeof showStatus === 'function') showStatus((res && res.message) || 'Could not generate notice.', 'error');
    }
  } catch (err) {
    if (typeof showStatus === 'function') showStatus('AI notice error: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-magic"></i> AI Write';
    }
  }
}

async function generateNoticeSide2WithAi() {
  const subjEl = document.getElementById('noticeSide2AiSubjectsInput');
  const titleEl = document.getElementById('noticeSide2TitleInput');
  const subjects = String(subjEl?.value || '').trim();
  const title = String(titleEl?.value || '').trim();
  if (!subjects && !title) {
    if (typeof showStatus === 'function') showStatus('Enter Side 2 Subject / Topic first.', 'warning');
    if (subjEl) subjEl.focus();
    return;
  }
  const btn = document.getElementById('noticeSide2AiBtn');
  const lang = document.getElementById('noticeAiLangSelect')?.value || 'Kannada';
  const dateStr = document.getElementById('noticeDateInput')?.value || getNoticeTodayDdMmYyyy();
  const schoolName = document.getElementById('noticeSchoolName')?.value || 'Success School, Indi';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Writing...';
  }
  try {
    const res = await apiCall('/api/notice/ai-generate', 'POST', {
      subjects,
      noticeTitle: title,
      language: lang,
      dateStr,
      schoolName,
      perClassCompetitions: getNoticePerClassAiSummary(true)
    });
    if (res && res.status === 'success') {
      const bodyEl = document.getElementById('noticeSide2BodyInput');
      const wishEl = document.getElementById('noticeSide2WishInput');
      if (titleEl && res.title) titleEl.value = res.title;
      if (bodyEl && res.body) bodyEl.value = res.body;
      if (wishEl) wishEl.value = res.wishLine || '';
      renderNoticeLivePreview();
      if (typeof showStatus === 'function') showStatus('AI created Side 2 Notice Name & Message!', 'success');
    } else {
      if (typeof showStatus === 'function') showStatus((res && res.message) || 'Could not generate Side 2 notice.', 'error');
    }
  } catch (err) {
    if (typeof showStatus === 'function') showStatus('AI Side 2 error: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-magic"></i> AI Write Side 2';
    }
  }
}

async function convertNoticeToBilingualStaff() {
  const titleEl = document.getElementById('noticeTitleInput');
  const bodyEl = document.getElementById('noticeBodyInput');
  const salEl = document.getElementById('noticeSalutationInput');
  const existingBody = String(bodyEl?.value || '').trim();
  const noticeTitle = String(titleEl?.value || '').trim();
  if (!existingBody && !noticeTitle) {
    if (typeof showStatus === 'function') showStatus('Enter a notice title or message first.', 'warning');
    return;
  }
  const btn = document.getElementById('noticeTeacherBilingualBtn');
  const origHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Formatting...';
  }
  try {
    const res = await apiCall('/api/notice/ai-generate', 'POST', {
      subjects: noticeTitle || existingBody,
      noticeTitle,
      existingBody,
      language: 'Both',
      dateStr: document.getElementById('noticeDateInput')?.value || getNoticeTodayDdMmYyyy(),
      schoolName: document.getElementById('noticeSchoolName')?.value || 'Success School, Indi',
      noticeType: 'teacher'
    });
    if (res && res.status === 'success') {
      if (titleEl && res.title) titleEl.value = res.title;
      if (salEl) salEl.value = res.salutation || 'Respected Staff members,';
      if (bodyEl && res.body) bodyEl.value = res.body;
      renderNoticeLivePreview();
      if (typeof showStatus === 'function') showStatus('Formatted notice in Kannada + English!', 'success');
    } else {
      if (typeof showStatus === 'function') showStatus((res && res.message) || 'Could not convert message.', 'error');
    }
  } catch (err) {
    if (typeof showStatus === 'function') showStatus('Bilingual format error: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml;
    }
  }
}

function buildSingleNoticeSlipHtml(perSheet, classBadgeText = '', feeStudent = null, side2Override = null) {
  const isSide2 = Boolean(side2Override);
  const tagline = document.getElementById('noticeTagline')?.value || 'Success Eduventures';
  const schoolName = document.getElementById('noticeSchoolName')?.value || 'SUCCESS SCHOOL, INDI';
  const address = document.getElementById('noticeSchoolAddress')?.value || 'Pin Code - 586 209, Dist || Vijayapur, Karnataka';
  const email = document.getElementById('noticeSchoolEmail')?.value || 'successschoolindi@gmail.com';
  const phone = document.getElementById('noticeSchoolPhone')?.value || '9900944375, 9964882070';
  const refNo = document.getElementById('noticeRefInput')?.value || '';
  const dateStr = document.getElementById('noticeDateInput')?.value || getNoticeTodayDdMmYyyy();
  const title = isSide2 ? (side2Override.title || 'Notice (Side 2)') : (document.getElementById('noticeTitleInput')?.value || 'Notice');
  const salutation = document.getElementById('noticeSalutationInput')?.value || '';
  const bodyRaw = isSide2 ? (side2Override.body || '') : (document.getElementById('noticeBodyInput')?.value || '');
  const wishLine = isSide2 ? (side2Override.wishLine || '') : (document.getElementById('noticeWishInput')?.value || '');
  const regards = (isSide2 && side2Override.regards) ? side2Override.regards : (document.getElementById('noticeRegards')?.value || 'Regards, : -/Principal\nSuccess School, Indi');
  const showClassOnSlip = Boolean(document.getElementById('noticeShowClassOnSlipChk')?.checked);

  const logoEl = document.getElementById('photoLogoAdminImg') || document.getElementById('lcBannerLogo') || document.getElementById('appLogoAdminImg');
  const logoSrc = (logoEl && logoEl.src) || '';

  // Auto-scale typography by perSheet density & message length
  const isTeacherCircular = !isSide2 && getNoticeType() === 'teacher';
  const msgLen = bodyRaw.trim().length;
  let bodyFont = 11;
  let titleFont = 12;
  let bannerMaxH = 44;
  if (perSheet === 1) {
    bodyFont = msgLen > 900 ? 11.5 : 12.5;
    titleFont = 14.5;
    bannerMaxH = 66;
  } else if (perSheet === 8) {
    bodyFont = msgLen > 140 ? 8.8 : 9.5;
    titleFont = 10.5;
    bannerMaxH = 34;
  } else if (perSheet === 6) {
    bodyFont = msgLen > 320 ? 9.5 : 10.5;
    titleFont = 11.5;
    bannerMaxH = 42;
  } else if (perSheet === 4) {
    bodyFont = msgLen > 520 ? 10.5 : 11.5;
    titleFont = 12.5;
    bannerMaxH = 52;
  } else {
    bodyFont = msgLen > 850 ? 11.5 : 13;
    titleFont = 14;
    bannerMaxH = 62;
  }

  const bodyHtml = escapeNoticeHtml(bodyRaw).replace(/\n/g, '<br>');
  const feeBoxHtml = feeStudent ? `
    <div style="margin:3px 0;padding:3px 6px;background:#fef3c7;border:1px solid #d97706;border-radius:4px;font-size:${Math.max(8.5, bodyFont - 0.5)}px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:4px;">
      <span><strong>Student:</strong> ${escapeNoticeHtml(feeStudent.studentName)}${feeStudent.rollNo ? ` (#${escapeNoticeHtml(feeStudent.rollNo)})` : ''}</span>
      <span><strong>Remaining Fees: ₹${Number(feeStudent.remainingFees || 0).toLocaleString('en-IN')}</strong></span>
    </div>
  ` : '';
  const slipClassText = isTeacherCircular
    ? 'Staff Circular'
    : ((feeStudent && feeStudent.className) ? feeStudent.className : classBadgeText);
  const classCustomDetail = isTeacherCircular ? '' : getNoticeClassCustomDetail(slipClassText, isSide2);
  const classDetailHtml = classCustomDetail ? `
    <div style="margin:3px 0;padding:3px 6px;background:#f1f5f9;border-left:3px solid #0284c7;border-radius:3px;font-size:${Math.max(8.5, bodyFont - 0.5)}px;font-weight:700;color:#0f172a;">
      ${escapeNoticeHtml(slipClassText || 'Class')}: ${escapeNoticeHtml(classCustomDetail)}
    </div>
  ` : '';

  let staffSignTableHtml = '';
  if (isTeacherCircular) {
    const activeStaff = noticeTeacherStaffRows.filter(r => r.selected !== false && String(r.name || '').trim());
    const showDesig = Boolean(document.getElementById('noticeTeacherShowDesigChk')?.checked);
    const rowPad = activeStaff.length > 20 ? '4.5px 6px' : (activeStaff.length > 15 ? '6px 7px' : '7.5px 8px');
    const rowHeight = activeStaff.length > 20 ? '24px' : (activeStaff.length > 15 ? '28px' : '32px');
    const tblFont = activeStaff.length > 20 ? 9.5 : (activeStaff.length > 15 ? 10 : 10.5);
    const rowsHtml = activeStaff.length > 0
      ? activeStaff.map((s, i) => `
          <tr style="height:${rowHeight};${i % 2 === 1 ? 'background:#f8fafc;' : 'background:#ffffff;'}">
            <td style="border:1px solid #475569;padding:${rowPad};text-align:center;font-weight:700;color:#334155;">${i + 1}</td>
            <td style="border:1px solid #475569;padding:${rowPad};font-weight:700;color:#0f172a;">${escapeNoticeHtml(s.name)}</td>
            ${showDesig ? `<td style="border:1px solid #475569;padding:${rowPad};color:#334155;">${escapeNoticeHtml(s.designation || 'Teacher')}</td><td style="border:1px solid #475569;padding:${rowPad};color:#0f172a;font-weight:600;">${escapeNoticeHtml(s.className || '-')}</td>` : ''}
            <td style="border:1px solid #475569;padding:${rowPad};min-width:115px;"></td>
          </tr>
        `).join('')
      : `<tr><td colspan="${showDesig ? 5 : 3}" style="border:1px solid #475569;padding:8px;text-align:center;color:#64748b;">No staff selected. Add or select staff in Write Notices.</td></tr>`;

    staffSignTableHtml = `
      <div style="margin-top:4px;padding-top:8px;border-top:1.5px solid #0f172a;">
        <div style="font-size:${tblFont}px;font-weight:800;margin-bottom:4px;color:#0f172a;text-transform:uppercase;letter-spacing:0.4px;display:flex;justify-content:space-between;align-items:center;">
          <span>Staff Acknowledgement &amp; Signature</span>
          <span style="font-size:${Math.max(8, tblFont - 1.2)}px;font-weight:600;color:#475569;text-transform:none;">Total Staff: ${activeStaff.length}</span>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:${tblFont}px;">
          <thead>
            <tr style="background:#e2e8f0;color:#0f172a;">
              <th style="border:1px solid #334155;padding:${rowPad};width:34px;text-align:center;font-weight:800;">Sl.No</th>
              <th style="border:1px solid #334155;padding:${rowPad};text-align:left;font-weight:800;">Teacher / Staff Name</th>
              ${showDesig ? `<th style="border:1px solid #334155;padding:${rowPad};text-align:left;font-weight:800;">Designation</th><th style="border:1px solid #334155;padding:${rowPad};text-align:left;font-weight:800;">Class</th>` : ''}
              <th style="border:1px solid #334155;padding:${rowPad};width:125px;text-align:center;font-weight:800;">Signature</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
  }

  const teacherBodyStyle = isTeacherCircular
    ? `flex:0 0 auto !important;font-size:${bodyFont}px;line-height:1.45;margin:6px 0 4px 0;padding:8px 12px;background:#f8fafc;border:1px solid #cbd5e1;border-left:4px solid #0f172a;border-radius:5px;`
    : `font-size:${bodyFont}px;flex:1;line-height:1.35;margin:3px 0;`;

  const effectiveRegards = (isTeacherCircular && (!regards.trim() || /^Regards,\s*:\s*-\/(Principal|President|Administrator)/i.test(regards.trim())))
    ? getStaffCircularRegardsText()
    : regards;
  const regardsBlock = `<div class="n-regards" style="font-size:${Math.max(9, bodyFont - 0.5)}px;font-weight:800;line-height:1.3;margin:${isTeacherCircular ? '28px 0 6px 0' : '5px 0 0 0'};text-align:right;color:#0f172a;">${escapeNoticeHtml(effectiveRegards).replace(/\n/g, '<br>')}</div>`;
  const effectiveSalutation = (isTeacherCircular && (!salutation.trim() || /ಪಾಲಕರೇ|parents/i.test(salutation.trim())))
    ? 'Respected Staff members,'
    : salutation;

  return `
    <div class="n-slip" style="display:flex;flex-direction:column;justify-content:${isTeacherCircular ? 'flex-start' : 'space-between'};background:#fff;color:#000;font-family:'Anek Kannada','Nirmala UI','Noto Sans Kannada','Segoe UI',Arial,sans-serif;">
      <div class="n-hdr" style="display:flex;align-items:center;justify-content:center;padding:3px 6px;background:#d1d5db;border-radius:4px;">
        ${logoSrc ? `<img class="n-logo" src="${escapeNoticeHtml(logoSrc)}" alt="School Branding Logo" style="max-width:100%;max-height:${bannerMaxH}px;width:auto;height:auto;object-fit:contain;display:block;margin:0 auto;">` : `<div style="font-weight:900;font-size:15px;">${escapeNoticeHtml(schoolName)}</div>`}
      </div>
      <div class="n-contact" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:4px;font-size:8.5px;border-bottom:1.2px solid #000;padding:3px 0;margin-top:2px;">
        <span>${email ? `Visit us : <u>${escapeNoticeHtml(email)}</u>` : ''}</span>
        ${showClassOnSlip && slipClassText ? `<span style="background:#0f172a;color:#ffffff;padding:1px 8px;border-radius:4px;font-weight:800;font-size:9px;letter-spacing:0.3px;">${escapeNoticeHtml(slipClassText)}</span>` : ''}
        <span>${phone ? `Contact us : <u>${escapeNoticeHtml(phone)}</u>` : ''}</span>
      </div>
      <div class="n-ref-row" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;font-size:9px;font-weight:600;padding:3px 0;">
        <span>${refNo ? `Notice : ${escapeNoticeHtml(refNo)}` : ''}</span>
        <span>${dateStr ? `Date : ${escapeNoticeHtml(dateStr)}` : ''}</span>
      </div>
      ${title ? `<div class="n-title" style="font-size:${titleFont}px;text-align:center;font-weight:800;margin:${isTeacherCircular ? '4px 0' : '2px 0'};"><u>${escapeNoticeHtml(title)}</u></div>` : ''}
      ${feeBoxHtml}
      ${classDetailHtml}
      <div class="n-body" style="${teacherBodyStyle}">
        ${effectiveSalutation ? `<div class="n-sal" style="font-weight:700;margin-bottom:3px;color:#0f172a;">${escapeNoticeHtml(effectiveSalutation)}</div>` : ''}
        <div class="n-msg" style="text-align:justify;text-indent:18px;">${bodyHtml || '<span style="color:#94a3b8;">Enter notice message...</span>'}</div>
        ${wishLine ? `<div class="n-wish" style="text-align:center;font-weight:800;margin-top:5px;">&ldquo;${escapeNoticeHtml(wishLine)}&rdquo;</div>` : ''}
      </div>
      ${isTeacherCircular ? regardsBlock : ''}
      ${staffSignTableHtml}
      ${isTeacherCircular ? '' : regardsBlock}
    </div>
  `;
}

function getNoticeSide2Data() {
  if (!document.getElementById('noticeBothSidesChk')?.checked) return null;
  return {
    title: document.getElementById('noticeSide2TitleInput')?.value || '',
    body: document.getElementById('noticeSide2BodyInput')?.value || '',
    wishLine: document.getElementById('noticeSide2WishInput')?.value || '',
    regards: document.getElementById('noticeSide2Regards')?.value || ''
  };
}

function renderNoticeLivePreview() {
  saveNoticeSchoolDefaults();
  updateNoticeStrengthSummary();
  const wrap = document.getElementById('noticeLivePreviewWrap');
  const writeWrap = document.getElementById('noticeWriteLivePreviewWrap');
  if (!wrap && !writeWrap) return;
  const perSheet = getEffectiveNoticePerSheet();
  let sampleFeeStudent = null;
  if (getNoticeType() === 'fee') {
    const due = getActiveNoticeFeeStudentsForClass('');
    sampleFeeStudent = due[0] || { studentName: 'Sample Student', className: 'Nursery', rollNo: '01', remainingFees: 5000 };
  }
  let previewClass = (noticeUserProfile && !noticeUserProfile.isAdmin && noticeClassDisplayNames[0])
    ? noticeClassDisplayNames[0]
    : 'Sample Class';
  const applyScope = document.getElementById('noticeApplyScopeSelect')?.value || 'all';
  if (applyScope === 'selected') {
    const checkedCls = Array.from(document.querySelectorAll('.notice-cls-chk:checked')).map(c => c.value);
    if (checkedCls.length === 1) previewClass = checkedCls[0];
    else if (checkedCls.length > 1) previewClass = checkedCls[0];
  } else if (!noticeUserProfile || noticeUserProfile.isAdmin) {
    previewClass = 'All Classes';
  }
  if (document.getElementById('noticePerClassModeChk')?.checked) {
    const firstEntered = noticeClassDisplayNames.find(c => {
      const low = String(c || '').trim().toLowerCase();
      return Boolean(noticePerClassDetailsMap[low]);
    });
    if (firstEntered) previewClass = firstEntered;
  }
  const slip1Html = buildSingleNoticeSlipHtml(perSheet, previewClass, sampleFeeStudent, null);
  if (wrap) wrap.innerHTML = slip1Html;
  if (writeWrap) writeWrap.innerHTML = slip1Html;

  const side2Data = getNoticeSide2Data();
  const slip2Html = side2Data ? buildSingleNoticeSlipHtml(perSheet, previewClass, sampleFeeStudent, side2Data) : '';
  [
    ['noticeLivePreviewWrapSide2', 'noticeLivePreviewSide2Container'],
    ['noticeWriteLivePreviewWrapSide2', 'noticeWriteLivePreviewSide2Container']
  ].forEach(([wId, cId]) => {
    const sWrap = document.getElementById(wId);
    const sCont = document.getElementById(cId);
    if (sCont && sWrap) {
      sCont.style.display = side2Data ? 'block' : 'none';
      if (side2Data) sWrap.innerHTML = slip2Html;
    }
  });
}

async function printSchoolNotices() {
  saveNoticeSchoolDefaults();
  if (getNoticeType() === 'fee' && noticeFeeStudents.length === 0) {
    if (typeof showStatus === 'function') showStatus('Please upload the Fee Excel sheet (.xlsx) first.', 'warning');
    return;
  }
  const plan = getNoticePrintPlan();
  if (plan.totalCopies <= 0 || plan.bundles.length === 0) {
    if (typeof showStatus === 'function') showStatus('Select at least 1 class with students or enter custom copies.', 'warning');
    return;
  }
  const savedOk = await saveCurrentNotice(true);
  if (!savedOk) {
    if (typeof showStatus === 'function') showStatus('Please enter Notice Title or Message so it can be saved before printing.', 'warning');
    return;
  }

  const perSheet = plan.perSheet;
  const isLandscape = perSheet === 6 || perSheet === 8;
  const cols = (perSheet === 1 || perSheet === 2) ? 1 : 2;
  const rows = Math.ceil(perSheet / cols);
  const pageHeightMm = isLandscape ? 196 : 283; // A4 minus margins
  const slipHeightMm = (pageHeightMm / rows).toFixed(2);

  let sheetsHtml = '';
  let sheetCounter = 0;

  const side2Data = getNoticeSide2Data();
  const buildSheetHtml = (bundle, startIdx, countOnThisSheet, isBackSide, addPageBreak) => {
    let slips = '';
    for (let gridPos = 0; gridPos < perSheet; gridPos++) {
      const colIdx = gridPos % cols;
      const rowIdx = Math.floor(gridPos / cols);
      // Mirror columns horizontally on Back Side so Front+Back align on duplex flip for the same student
      const slotIdx = isBackSide && cols > 1 ? (rowIdx * cols + (cols - 1 - colIdx)) : gridPos;
      const isNotLastCol = cols > 1 && colIdx < cols - 1;
      const isNotLastRow = rows > 1 && rowIdx < rows - 1;
      const cutClasses = [
        'n-cut-cell',
        isNotLastCol ? 'n-cut-right' : '',
        isNotLastRow ? 'n-cut-bottom' : ''
      ].filter(Boolean).join(' ');
      let slipInner = '<div class="n-slip n-slip-empty"></div>';
      if (slotIdx < countOnThisSheet) {
        const feeStu = Array.isArray(bundle.feeList) && bundle.feeList.length > 0 ? bundle.feeList[startIdx + slotIdx] : null;
        slipInner = buildSingleNoticeSlipHtml(perSheet, bundle.className, feeStu, isBackSide ? side2Data : null);
      }
      const scissorRight = isNotLastCol && rowIdx === 0 ? '<span class="n-scissor-v">✂</span>' : '';
      const scissorBottom = isNotLastRow && colIdx === 0 ? '<span class="n-scissor-h">✂</span>' : '';
      slips += `<div class="${cutClasses}">${scissorRight}${scissorBottom}${slipInner}</div>`;
    }
    return `
      <div class="n-sheet" style="${addPageBreak ? 'page-break-before: always;' : ''}grid-template-columns:repeat(${cols}, 1fr);grid-template-rows:repeat(${rows}, ${slipHeightMm}mm);">
        ${slips}
      </div>
    `;
  };

  const blankSide2IfNoComp = Boolean(document.getElementById('noticeBlankSide2IfNoCompChk')?.checked);
  const perClassModeOn = Boolean(document.getElementById('noticePerClassModeChk')?.checked);

  plan.bundles.forEach(bundle => {
    const numSheets = Math.ceil(bundle.copies / perSheet);
    const clsLow = String(bundle.className || '').trim().toLowerCase();
    const hasClassComp = Boolean(noticePerClassDetailsMap[clsLow] && String(noticePerClassDetailsMap[clsLow]).trim());
    const skipSide2Content = Boolean(side2Data && blankSide2IfNoComp && perClassModeOn && bundle.className && !hasClassComp);

    for (let s = 0; s < numSheets; s++) {
      const startIdx = s * perSheet;
      const countOnThisSheet = Math.min(perSheet, bundle.copies - startIdx);
      sheetsHtml += buildSheetHtml(bundle, startIdx, countOnThisSheet, false, sheetCounter > 0);
      sheetCounter++;
      if (side2Data) {
        if (skipSide2Content) {
          sheetsHtml += `<div class="n-sheet" style="page-break-before: always;height:${pageHeightMm}mm;"></div>`;
        } else {
          sheetsHtml += buildSheetHtml(bundle, startIdx, countOnThisSheet, true, true);
        }
        sheetCounter++;
      }
    }
  });

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>School Notice Print</title>
<link href="https://fonts.googleapis.com/css2?family=Anek+Kannada:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
  @page { size: A4 ${isLandscape ? 'landscape' : 'portrait'}; margin: 6mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: 'Anek Kannada', 'Nirmala UI', 'Noto Sans Kannada', 'Segoe UI', Arial, sans-serif; color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .n-sheet { display: grid; width: 100%; }
  .n-cut-cell { position: relative; padding: 2.2mm; height: 100%; }
  .n-cut-right { border-right: 1px dashed #64748b; }
  .n-cut-bottom { border-bottom: 1px dashed #64748b; }
  .n-scissor-v { position: absolute; right: -5.5px; top: 1px; font-size: 10px; line-height: 1; color: #475569; background: #fff; padding: 0 1px; z-index: 2; }
  .n-scissor-h { position: absolute; left: 1px; bottom: -5.5px; font-size: 10px; line-height: 1; color: #475569; background: #fff; padding: 0 1px; z-index: 2; }
  .n-slip { border: 1.2px solid #000; padding: 5px 8px; height: 100%; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; background: #fff; }
  .n-slip-empty { border: 1px dashed #cbd5e1; }
  .n-hdr { display: flex; align-items: center; gap: 8px; }
  .n-logo { width: 42px; height: 34px; object-fit: contain; flex-shrink: 0; }
  .n-hdr-text { flex: 1; text-align: center; line-height: 1.1; }
  .n-tagline { font-size: 8.5px; font-weight: 700; }
  .n-school { font-weight: 900; letter-spacing: 0.4px; }
  .n-addr { font-size: 8.5px; font-weight: 700; }
  .n-contact { display: flex; justify-content: space-between; font-size: 8.5px; border-bottom: 1.2px solid #000; padding: 2px 0; margin-top: 2px; }
  .n-ref-row { display: flex; justify-content: space-between; font-size: 9px; font-weight: 600; padding: 2px 0; }
  .n-title { text-align: center; font-weight: 800; margin: 2px 0; }
  .n-body { flex: 1; line-height: 1.32; }
  .n-sal { font-weight: 600; margin-bottom: 2px; }
  .n-msg { text-align: justify; text-indent: 18px; }
  .n-wish { text-align: center; font-weight: 800; margin-top: 4px; }
  .n-regards { font-weight: 600; margin-top: 3px; }
</style>
</head>
<body>${sheetsHtml}</body>
</html>`;

  let iframe = document.getElementById('noticePrintHiddenFrame');
  if (!iframe) {
    iframe = document.createElement('iframe');
    iframe.id = 'noticePrintHiddenFrame';
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    document.body.appendChild(iframe);
  }
  const doc = iframe.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();
  const triggerPrint = () => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } catch (_) {}
  };
  try {
    if (doc.fonts && doc.fonts.ready) {
      Promise.race([doc.fonts.ready, new Promise(r => setTimeout(r, 900))]).then(() => setTimeout(triggerPrint, 120));
    } else {
      setTimeout(triggerPrint, 450);
    }
  } catch (_) {
    setTimeout(triggerPrint, 450);
  }
}

async function renderNoticeSlipToCanvas(className) {
  const perSheet = getEffectiveNoticePerSheet();
  const side2Data = getNoticeSide2Data();
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-99999px;top:0;width:540px;background:#ffffff;padding:12px;font-family:"Anek Kannada","Nirmala UI","Noto Sans Kannada","Segoe UI",Arial,sans-serif;color:#000;z-index:-1;';
  const slip1 = buildSingleNoticeSlipHtml(perSheet, className, null, null);
  let inner = `<div style="border:1.5px solid #000;border-radius:6px;padding:8px;background:#fff;">${slip1}</div>`;
  if (side2Data) {
    const slip2 = buildSingleNoticeSlipHtml(perSheet, className, null, side2Data);
    inner += `<div style="margin-top:10px;border:1.5px solid #166534;border-radius:6px;padding:8px;background:#fff;">${slip2}</div>`;
  }
  host.innerHTML = inner;
  document.body.appendChild(host);
  try {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    return await window.html2canvas(host, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      allowTaint: true
    });
  } finally {
    host.remove();
  }
}

async function downloadNoticeJpg() {
  if (typeof window.html2canvas !== 'function') {
    if (typeof showStatus === 'function') showStatus('Image generator is still loading, please try again in a second.', 'warning');
    return;
  }
  const btn = document.getElementById('noticeDownloadJpgBtn');
  const origHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving JPG...';
  }
  try {
    await saveCurrentNotice(true);
    const plan = getNoticePrintPlan();
    const perClassOn = Boolean(document.getElementById('noticePerClassModeChk')?.checked);
    const mode = plan.mode;
    const dateStr = String(document.getElementById('noticeDateInput')?.value || getNoticeTodayDdMmYyyy()).replace(/\//g, '-');

    const targetClasses = (mode === 'multi' && perClassOn && plan.bundles.length > 0)
      ? plan.bundles.map(b => b.className)
      : [mode === 'particular'
          ? (document.getElementById('noticeSingleClassSelect')?.value || '')
          : (mode === 'multi' && plan.bundles[0] ? plan.bundles[0].className : '')];

    for (const cls of targetClasses) {
      const canvas = await renderNoticeSlipToCanvas(cls);
      const jpgBlob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.95));
      const dlUrl = URL.createObjectURL(jpgBlob);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = `Notice_${(cls || 'School').replace(/[^a-z0-9]+/gi, '_')}_${dateStr}.jpg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(dlUrl), 3000);
      if (targetClasses.length > 1) await new Promise(r => setTimeout(r, 200));
    }

    if (typeof showStatus === 'function') {
      showStatus(
        targetClasses.length > 1
          ? `Downloaded ${targetClasses.length} class Notice JPGs!`
          : 'Notice JPG downloaded!',
        'success'
      );
    }
  } catch (err) {
    if (typeof showStatus === 'function') showStatus('Could not create Notice JPG: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml || '<i class="fas fa-image"></i> Download JPG';
    }
  }
}

let noticePreparedShareFiles = [];

async function triggerNoticeNativeShare(files, title, dateStr) {
  if (!navigator.share) {
    if (typeof showStatus === 'function') showStatus('Native Share is not supported on this browser. Downloading JPG instead.', 'info');
    await downloadNoticeJpg();
    return false;
  }
  try {
    if (navigator.canShare && !navigator.canShare({ files })) {
      // Some Android browsers reject multi-file share; try single first file
      if (files.length > 1 && navigator.canShare({ files: [files[0]] })) {
        await navigator.share({ title, text: `${title} (${dateStr})`, files: [files[0]] });
        return true;
      }
      if (typeof showStatus === 'function') showStatus('This browser cannot share JPG files directly. Downloading JPG instead.', 'info');
      await downloadNoticeJpg();
      return false;
    }
    await navigator.share({ title, text: `${title} (${dateStr})`, files });
    if (typeof showStatus === 'function') showStatus('Notice JPG shared!', 'success');
    return true;
  } catch (err) {
    if (err && err.name === 'AbortError') return false;
    if (err && err.name === 'NotAllowedError') {
      // User gesture expired while html2canvas was rendering — show a 0ms tap button!
      renderNoticeShareReadyBox(files, title, dateStr);
      if (typeof showStatus === 'function') showStatus('JPG ready! Tap "Open WhatsApp Share" below to attach & send.', 'info');
      return false;
    }
    throw err;
  }
}

function renderNoticeShareReadyBox(files, title, dateStr) {
  let box = document.getElementById('noticeMobileShareReadyBox');
  if (!box) {
    box = document.createElement('div');
    box.id = 'noticeMobileShareReadyBox';
    box.style.cssText = 'margin-top:8px;padding:10px 12px;background:#f0fdf4;border:1px solid #86efac;border-radius:10px;';
    const btn = document.getElementById('noticeShareMobileBtn');
    const summaryRow = btn ? btn.closest('div')?.parentElement : null;
    if (summaryRow && summaryRow.parentElement) {
      summaryRow.parentElement.insertBefore(box, summaryRow.nextSibling);
    }
  }
  noticePreparedShareFiles = files;
  box.style.display = 'block';
  box.innerHTML = `
    <div style="font-size:0.78rem;font-weight:700;color:#166534;margin-bottom:6px;">
      <i class="fab fa-whatsapp"></i> Notice JPG Ready (${files.length} file${files.length > 1 ? 's' : ''}) — Tap to Share:
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:6px;">
      ${files.map((f, i) => `
        <button type="button" onclick="sharePreparedNoticeFile(${i}, '${escapeNoticeHtml(title).replace(/'/g, '')}', '${escapeNoticeHtml(dateStr).replace(/'/g, '')}')" style="padding:7px 12px;min-height:0;border:none;border-radius:7px;background:#16a34a;color:#fff;font-size:0.76rem;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:5px;">
          <i class="fab fa-whatsapp"></i> Share ${escapeNoticeHtml(f.name.replace(/^Notice_/, '').replace(/\.jpg$/i, ''))}
        </button>
      `).join('')}
    </div>
  `;
}

async function sharePreparedNoticeFile(idx, title, dateStr) {
  const f = noticePreparedShareFiles[idx];
  if (!f) return;
  try {
    await navigator.share({ title: title || f.name, text: `${title || 'School Notice'} (${dateStr || ''})`, files: [f] });
  } catch (err) {
    if (err && err.name !== 'AbortError' && typeof showStatus === 'function') {
      showStatus('Share failed: ' + err.message, 'error');
    }
  }
}

async function shareNoticeJpgMobile() {
  if (typeof window.html2canvas !== 'function') {
    if (typeof showStatus === 'function') showStatus('Image generator is still loading, please try again in a second.', 'warning');
    return;
  }
  const btn = document.getElementById('noticeShareMobileBtn');
  const origHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Preparing...';
  }
  try {
    // Save in background so we don't expire the mobile tap gesture!
    saveCurrentNotice(true).catch(() => {});
    const plan = getNoticePrintPlan();
    const perClassOn = Boolean(document.getElementById('noticePerClassModeChk')?.checked);
    const mode = plan.mode;
    const dateStr = String(document.getElementById('noticeDateInput')?.value || getNoticeTodayDdMmYyyy()).replace(/\//g, '-');
    const title = String(document.getElementById('noticeTitleInput')?.value || 'School Notice').trim();

    const targetClasses = (mode === 'multi' && perClassOn && plan.bundles.length > 0)
      ? plan.bundles.map(b => b.className)
      : [mode === 'particular'
          ? (document.getElementById('noticeSingleClassSelect')?.value || '')
          : (mode === 'multi' && plan.bundles[0] ? plan.bundles[0].className : '')];

    const files = [];
    for (const cls of targetClasses) {
      const canvas = await renderNoticeSlipToCanvas(cls);
      const jpgBlob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.95));
      const safeName = `Notice_${(cls || 'School').replace(/[^a-z0-9]+/gi, '_')}_${dateStr}.jpg`;
      files.push(new File([jpgBlob], safeName, { type: 'image/jpeg' }));
    }

    if (files.length > 1) {
      renderNoticeShareReadyBox(files, title, dateStr);
      if (typeof showStatus === 'function') showStatus(`Prepared ${files.length} class JPGs! Tap each class button below to share to WhatsApp.`, 'success');
    } else {
      await triggerNoticeNativeShare(files, title, dateStr);
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    if (typeof showStatus === 'function') showStatus('Could not share Notice JPG: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml || '<i class="fab fa-whatsapp"></i> Share JPG';
    }
  }
}
