/* ==========================================================================
   COMPETITION ACHIEVEMENTS MANAGEMENT
   ========================================================================== */
let compData = { achievements: [], classes: [], classStudents: {}, classStrengths: {}, profile: {} };
let compActiveView = 'dashboard';
let compPendingPrizes = {}; // key -> 'Gold' | 'Silver' | 'Bronze' | ''
let compEligibleOnly = false;
let compCertSelectedKeys = new Set();
let compCertActiveClass = 'ALL';

const COMP_SUB_CATEGORIES = {
  Cultural: [
    'Best Out of Waste', 'Calligraphy', 'Classical Dance', 'Clay Modeling', 'Collage',
    'Craft', 'Dance', 'Debate', 'Drama', 'Drawing', 'Elocution', 'Essay Writing',
    'Fashion Show', 'Folk Dance', 'Group Song', 'Instrumental', 'Math Olympiad',
    'Mehendi', 'Music', 'Painting', 'Patriotic Song', 'Poetry', 'Poster Making',
    'Quiz', 'Rangoli', 'Recitation', 'Science Model', 'Singing', 'Skits',
    'Social Science Exhibition', 'Spell Bee', 'Story Telling'
  ],
  Sports: [
    'Athletics', 'Badminton', 'Basketball', 'Carrom', 'Chess', 'Cricket',
    'Discus Throw', 'Football', 'Gymnastics', 'Handball', 'High Jump', 'Hockey',
    'Javelin Throw', 'Kabaddi', 'Karate', 'Kho-Kho', 'Long Jump', 'Marathon',
    'Relay Race', 'Running', 'Shot Put', 'Skating', 'Swimming', 'Table Tennis',
    'Taekwondo', 'Tennis', 'Throwball', 'Volleyball', 'Yoga'
  ]
};

const COMP_CUSTOM_SUBCATS_KEY = 'comp_custom_subcats_v1';

function getStoredCustomCompSubCats() {
  try {
    const raw = localStorage.getItem(COMP_CUSTOM_SUBCATS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      Cultural: Array.isArray(parsed.Cultural) ? parsed.Cultural : [],
      Sports: Array.isArray(parsed.Sports) ? parsed.Sports : []
    };
  } catch (_) {
    return { Cultural: [], Sports: [] };
  }
}

function getCompSubCategories(cat) {
  const category = cat === 'Sports' ? 'Sports' : 'Cultural';
  const base = COMP_SUB_CATEGORIES[category] || [];
  const custom = getStoredCustomCompSubCats()[category] || [];
  const fromAch = (Array.isArray(compData.achievements) ? compData.achievements : [])
    .filter(a => (a.category || 'Cultural') === category)
    .map(a => String(a.subCategory || '').trim())
    .filter(Boolean);
  const seen = new Map();
  [...base, ...custom, ...fromAch].forEach(item => {
    const clean = String(item || '').trim();
    if (!clean || clean === 'Other') return;
    const key = clean.toLowerCase();
    if (!seen.has(key)) seen.set(key, clean);
  });
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

function renderCompSubCategorySelect(selectedValue = '') {
  const cat = document.getElementById('compEntryCategory')?.value || 'Cultural';
  const subSel = document.getElementById('compEntrySubCategory');
  if (!subSel) return;
  const opts = getCompSubCategories(cat);
  const prev = selectedValue || subSel.value;
  subSel.innerHTML = opts.map(o => `<option value="${escapeCompHtml(o)}">${escapeCompHtml(o)}</option>`).join('') +
    '<option value="__ADD_CUSTOM__">+ Add New Competition...</option>';
  if (prev && opts.includes(prev)) {
    subSel.value = prev;
  } else if (opts.length > 0) {
    subSel.value = opts[0];
  }
}

function addCustomCompSubCategory() {
  const cat = document.getElementById('compEntryCategory')?.value || 'Cultural';
  const category = cat === 'Sports' ? 'Sports' : 'Cultural';
  const input = prompt(`Enter new ${category} competition name:`);
  const clean = String(input || '').trim();
  if (!clean) {
    renderCompSubCategorySelect();
    return;
  }
  const stored = getStoredCustomCompSubCats();
  const list = stored[category] || [];
  if (!list.some(x => x.toLowerCase() === clean.toLowerCase())) {
    list.push(clean);
    stored[category] = list;
    try { localStorage.setItem(COMP_CUSTOM_SUBCATS_KEY, JSON.stringify(stored)); } catch (_) {}
  }
  renderCompSubCategorySelect(clean);
  const nameEl = document.getElementById('compEntryName');
  if (nameEl && !nameEl.value.trim()) nameEl.value = clean;
  if (typeof showStatus === 'function') showStatus(`Added "${clean}" to ${category} competitions.`, 'success');
}

function onCompSubCategoryChange() {
  const subSel = document.getElementById('compEntrySubCategory');
  if (subSel && subSel.value === '__ADD_CUSTOM__') {
    addCustomCompSubCategory();
  }
}

function formatCompDateDdMmYyyy(raw) {
  const s = String(raw || '').trim();
  if (!s) return '—';
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) return `${iso[3].padStart(2, '0')}/${iso[2].padStart(2, '0')}/${iso[1]}`;
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (dmy) {
    const yr = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${dmy[1].padStart(2, '0')}/${dmy[2].padStart(2, '0')}/${yr}`;
  }
  return s;
}

function escapeCompHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function initializeCompetitionsTab() {
  const dateEl = document.getElementById('compEntryDate');
  if (dateEl && !dateEl.value) {
    const istNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const y = istNow.getFullYear();
    const m = String(istNow.getMonth() + 1).padStart(2, '0');
    const d = String(istNow.getDate()).padStart(2, '0');
    dateEl.value = `${y}-${m}-${d}`;
  }
  onCompEntryCategoryChange();
  loadCompetitionsData(false);
}

function switchCompetitionsView(viewName, presetCategory = '') {
  compActiveView = viewName === 'entry' ? 'entry' : 'dashboard';
  const catSel = document.getElementById('compEntryCategory');
  if (compActiveView === 'entry' && presetCategory && catSel) {
    const nextCat = presetCategory === 'Sports' ? 'Sports' : 'Cultural';
    if (catSel.value !== nextCat) {
      catSel.value = nextCat;
      onCompEntryCategoryChange();
    }
  }
  const activeCat = (catSel && catSel.value === 'Sports') ? 'Sports' : 'Cultural';
  const titleEl = document.getElementById('compEntryModeTitle');
  if (titleEl) {
    titleEl.textContent = activeCat === 'Sports' ? '⚽ Sports Competition Entry' : '🎭 Cultural Competition Entry';
  }
  const dEl = document.getElementById('compViewDashboard');
  const eEl = document.getElementById('compViewEntry');
  if (dEl) dEl.style.display = compActiveView === 'dashboard' ? 'block' : 'none';
  if (eEl) eEl.style.display = compActiveView === 'entry' ? 'block' : 'none';
  document.querySelectorAll('.comp-tab-button').forEach(b => b.classList.remove('active'));
  let activeBtnId = 'compBtnDashboard';
  if (compActiveView === 'entry') {
    activeBtnId = activeCat === 'Sports' ? 'compBtnSports' : 'compBtnCultural';
  }
  const activeBtn = document.getElementById(activeBtnId);
  if (activeBtn) activeBtn.classList.add('active');
  const floatSaveBtn = document.getElementById('compSaveBulkBtn');
  if (floatSaveBtn) floatSaveBtn.style.display = compActiveView === 'entry' ? 'inline-flex' : 'none';
  if (compActiveView === 'entry') {
    renderCompEntryStudentsTable();
  } else {
    renderCompetitionsDashboard();
  }
}

function getCompMaxSlots(category, eventType = 'Individual') {
  const cat = category === 'Sports' ? 'Sports' : 'Cultural';
  const ev = eventType === 'Group' ? 'Group' : 'Individual';
  const map = compData && compData.maxSlotsByCategory;
  const catVal = map && map[cat];
  const raw = (catVal && typeof catVal === 'object') ? catVal[ev] : (catVal != null ? catVal : (compData && compData.maxSlotsPerCategory));
  const n = parseInt(raw, 10);
  return Number.isFinite(n) && n >= 1 ? Math.min(50, n) : 5;
}

function syncCompMaxSlotsUi() {
  const activeCat = document.getElementById('compEntryCategory')?.value === 'Sports' ? 'Sports' : 'Cultural';
  const activeEv = document.getElementById('compEntryEventType')?.value === 'Group' ? 'Group' : 'Individual';
  const activeMax = getCompMaxSlots(activeCat, activeEv);
  const hint = document.getElementById('compMaxSlotsHint');
  if (hint) hint.textContent = `(max ${activeMax} ${activeCat} ${activeEv} slot(s) per student)`;
  const adminWrap = document.getElementById('compAdminSlotsControl');
  const isAdmin = !!(compData && compData.profile && compData.profile.isAdmin);
  if (adminWrap) adminWrap.style.display = isAdmin ? 'flex' : 'none';
  const cultInd = document.getElementById('compCulturalIndSlotsInput');
  const cultGrp = document.getElementById('compCulturalGrpSlotsInput');
  const sportInd = document.getElementById('compSportsIndSlotsInput');
  const sportGrp = document.getElementById('compSportsGrpSlotsInput');
  const cultGroup = document.getElementById('compCulturalSlotsGroup');
  const sportGroup = document.getElementById('compSportsSlotsGroup');
  if (cultGroup) cultGroup.style.display = activeCat === 'Sports' ? 'none' : 'inline-flex';
  if (sportGroup) sportGroup.style.display = activeCat === 'Sports' ? 'inline-flex' : 'none';
  if (cultInd && document.activeElement !== cultInd) cultInd.value = getCompMaxSlots('Cultural', 'Individual');
  if (cultGrp && document.activeElement !== cultGrp) cultGrp.value = getCompMaxSlots('Cultural', 'Group');
  if (sportInd && document.activeElement !== sportInd) sportInd.value = getCompMaxSlots('Sports', 'Individual');
  if (sportGrp && document.activeElement !== sportGrp) sportGrp.value = getCompMaxSlots('Sports', 'Group');
}

async function saveCompMaxSlots() {
  const cultInd = parseInt(document.getElementById('compCulturalIndSlotsInput')?.value || '5', 10);
  const cultGrp = parseInt(document.getElementById('compCulturalGrpSlotsInput')?.value || '5', 10);
  const sportInd = parseInt(document.getElementById('compSportsIndSlotsInput')?.value || '5', 10);
  const sportGrp = parseInt(document.getElementById('compSportsGrpSlotsInput')?.value || '5', 10);
  const btn = document.getElementById('compSaveSlotsBtn');
  if ([cultInd, cultGrp, sportInd, sportGrp].some(v => !Number.isFinite(v) || v < 1 || v > 50)) {
    if (typeof showStatus === 'function') showStatus('Please enter slot limits between 1 and 50.', 'error');
    return;
  }
  if (btn) { btn.disabled = true; btn.textContent = '...'; }
  try {
    const res = await apiCall('/api/competitions/settings', 'POST', {
      culturalIndividualSlots: cultInd,
      culturalGroupSlots: cultGrp,
      sportsIndividualSlots: sportInd,
      sportsGroupSlots: sportGrp
    });
    if (res && res.status === 'success') {
      compData.maxSlotsByCategory = res.maxSlotsByCategory || {
        Cultural: { Individual: cultInd, Group: cultGrp },
        Sports: { Individual: sportInd, Group: sportGrp }
      };
      syncCompMaxSlotsUi();
      renderCompEntryStudentsTable();
      if (typeof showStatus === 'function') showStatus(res.message || 'Slot limits updated!', 'success');
    } else {
      if (typeof showStatus === 'function') showStatus((res && res.message) || 'Failed to update slot limits.', 'error');
    }
  } catch (err) {
    if (typeof showStatus === 'function') showStatus('Error updating slot limits.', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Save'; }
  }
}

function setCompetitionsLoadingState(isLoading) {
  const refreshBtn = document.querySelector('#competitionsTab .page-heading button[onclick*="loadCompetitionsData"]');
  if (refreshBtn) {
    refreshBtn.disabled = isLoading;
    const icon = refreshBtn.querySelector('i');
    if (icon) icon.classList.toggle('fa-spin', isLoading);
  }
  if (!isLoading) return;
  const logoEl = document.getElementById('appLogoAdminImg') || document.getElementById('school-logo');
  const logoSrc = (logoEl && logoEl.src) || '';
  const spinnerHtml = (label) => `
    <div class="comp-logo-loader">
      <div class="comp-logo-ring-wrap">
        <div class="comp-logo-ring"></div>
        ${logoSrc
          ? `<img src="${escapeCompHtml(logoSrc)}" alt="Loading" class="comp-logo-img">`
          : `<i class="fas fa-trophy comp-logo-img" style="display:flex;align-items:center;justify-content:center;color:#2563eb;font-size:1.25rem;"></i>`}
      </div>
      <span>${label}</span>
    </div>
  `;
  const kpiEl = document.getElementById('compKpiGrid');
  if (kpiEl && (!kpiEl.children.length || kpiEl.textContent.includes('Loading'))) {
    kpiEl.innerHTML = `<div style="grid-column:1 / -1;">${spinnerHtml('Loading competition overview...')}</div>`;
  }
  const cultCard = document.getElementById('compCulturalCard');
  if (cultCard && !cultCard.children.length) cultCard.innerHTML = spinnerHtml('Loading Cultural stats...');
  const sportCard = document.getElementById('compSportsCard');
  if (sportCard && !sportCard.children.length) sportCard.innerHTML = spinnerHtml('Loading Sports stats...');
  const tallyEl = document.getElementById('compClassTallyList');
  if (tallyEl && !tallyEl.children.length) tallyEl.innerHTML = spinnerHtml('Loading class medal tally...');
  const recWrap = document.getElementById('compRecordsTableWrap');
  if (recWrap && !recWrap.children.length) recWrap.innerHTML = spinnerHtml('Loading competition records...');
  const entryWrap = document.getElementById('compEntryTableWrap');
  if (entryWrap && !entryWrap.children.length) entryWrap.innerHTML = spinnerHtml('Loading students list...');
}

async function loadCompetitionsData(force = false) {
  setCompetitionsLoadingState(true);
  try {
    const res = await apiCall('/api/competitions');
    if (res && res.status === 'success') {
      compData = res;
      if (res.classStudents && typeof res.classStudents === 'object') {
        try {
          Object.keys(localStorage).forEach(k => {
            if (k.startsWith('qpg_students_')) localStorage.removeItem(k);
          });
        } catch (_) {}
      }
      syncCompMaxSlotsUi();
      populateCompClassSelects();
      renderCompetitionsDashboard();
      if (compActiveView === 'entry') renderCompEntryStudentsTable();
      if (force && typeof showStatus === 'function') showStatus('Competition data refreshed!', 'success');
    }
  } catch (err) {
    if (typeof showStatus === 'function') showStatus('Failed to load competition data.', 'error');
  } finally {
    setCompetitionsLoadingState(false);
  }
}

function populateCompClassSelects() {
  const classes = Array.isArray(compData.classes) ? compData.classes : [];
  const entryCls = document.getElementById('compEntryClass');
  const filterCls = document.getElementById('compFilterClass');
  if (entryCls) {
    const prev = entryCls.value;
    entryCls.innerHTML = classes.map(c => `<option value="${escapeCompHtml(c)}">${escapeCompHtml(c)}</option>`).join('');
    if (prev && classes.includes(prev)) entryCls.value = prev;
  }
  if (filterCls) {
    const prevF = filterCls.value;
    filterCls.innerHTML = '<option value="">All Classes</option>' +
      classes.map(c => `<option value="${escapeCompHtml(c)}">${escapeCompHtml(c)}</option>`).join('');
    if (prevF) filterCls.value = prevF;
  }
}

function renderCompetitionsDashboard() {
  const list = Array.isArray(compData.achievements) ? compData.achievements : [];
  const total = list.length;
  const gold = list.filter(a => a.prize === 'Gold').length;
  const silver = list.filter(a => a.prize === 'Silver').length;
  const bronze = list.filter(a => a.prize === 'Bronze').length;
  const points = list.reduce((s, a) => s + (Number(a.points) || 0), 0);

  const kpiEl = document.getElementById('compKpiGrid');
  if (kpiEl) {
    const tiles = [
      { cls: 'comp-kpi-hero', icon: '🏆', v: total, l: 'Total Achievements', bg: 'linear-gradient(135deg,#eff6ff,#dbeafe)', col: '#1d4ed8', bd: '#93c5fd' },
      { cls: 'comp-kpi-hero', icon: '⭐', v: points, l: 'Total Points', bg: 'linear-gradient(135deg,#f0fdf4,#dcfce7)', col: '#15803d', bd: '#86efac' },
      { cls: 'comp-kpi-medal', icon: '🥇', v: gold, l: 'Gold', bg: 'linear-gradient(135deg,#fefce8,#fef08a)', col: '#a16207', bd: '#fde047' },
      { cls: 'comp-kpi-medal', icon: '🥈', v: silver, l: 'Silver', bg: 'linear-gradient(135deg,#f8fafc,#e2e8f0)', col: '#334155', bd: '#cbd5e1' },
      { cls: 'comp-kpi-medal', icon: '🥉', v: bronze, l: 'Bronze', bg: 'linear-gradient(135deg,#fff7ed,#ffedd5)', col: '#c2410c', bd: '#fdba74' }
    ];
    kpiEl.innerHTML = tiles.map(t => `
      <div class="${t.cls}" style="background:${t.bg};border:1px solid ${t.bd};border-radius:12px;padding:12px 8px;text-align:center;box-shadow:0 2px 6px rgba(15,23,42,0.04);">
        <div style="font-size:1.1rem;line-height:1;margin-bottom:4px;">${t.icon}</div>
        <div style="font-size:1.4rem;font-weight:900;color:${t.col};line-height:1.1;">${t.v}</div>
        <div style="font-size:0.72rem;color:#334155;font-weight:700;margin-top:4px;">${t.l}</div>
      </div>
    `).join('');
  }

  const renderCatCard = (elId, catName, title, sub, accentCol, tintBg, borderCol, iconClass) => {
    const box = document.getElementById(elId);
    if (!box) return;
    const subList = list.filter(a => a.category === catName);
    const cGold = subList.filter(a => a.prize === 'Gold').length;
    const cSilver = subList.filter(a => a.prize === 'Silver').length;
    const cBronze = subList.filter(a => a.prize === 'Bronze').length;
    const cPts = subList.reduce((s, a) => s + (Number(a.points) || 0), 0);
    const events = [...new Set(subList.map(a => a.competitionName || a.subCategory).filter(Boolean))];
    box.innerHTML = `
      <div class="card-title" style="display:flex;justify-content:space-between;align-items:center;">
        <span><i class="${iconClass}" style="color:${accentCol};"></i> ${title}</span>
        <span style="background:${tintBg};border:1px solid ${borderCol};color:${accentCol};padding:3px 10px;border-radius:999px;font-weight:800;font-size:0.78rem;">${cPts} pts</span>
      </div>
      <div style="font-size:0.76rem;color:#64748b;margin:-6px 0 12px;">${sub}</div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;text-align:center;margin-bottom:14px;padding:10px;background:${tintBg};border:1px solid ${borderCol};border-radius:10px;">
        <div>
          <div style="font-size:1.15rem;color:#ca8a04;"><i class="fas fa-medal"></i></div>
          <div style="font-weight:900;font-size:1.15rem;color:#0f172a;">${cGold}</div>
          <div style="font-size:0.72rem;color:#475569;">Gold</div>
        </div>
        <div>
          <div style="font-size:1.15rem;color:#64748b;"><i class="fas fa-medal"></i></div>
          <div style="font-weight:900;font-size:1.15rem;color:#0f172a;">${cSilver}</div>
          <div style="font-size:0.72rem;color:#475569;">Silver</div>
        </div>
        <div>
          <div style="font-size:1.15rem;color:#ea580c;"><i class="fas fa-medal"></i></div>
          <div style="font-weight:900;font-size:1.15rem;color:#0f172a;">${cBronze}</div>
          <div style="font-size:0.72rem;color:#475569;">Bronze</div>
        </div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.78rem;font-weight:700;color:#334155;margin-bottom:6px;">
        <span><i class="fas fa-star" style="color:${accentCol};"></i> Unique ${catName} Events</span>
        <span>${events.length}</span>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:5px;">
        ${events.length > 0
          ? events.map(ev => `<span style="background:${tintBg};border:1px solid ${borderCol};padding:2px 9px;border-radius:999px;font-size:0.74rem;font-weight:700;color:#1e293b;">${escapeCompHtml(ev)}</span>`).join('')
          : '<span style="font-size:0.75rem;color:#64748b;">No events recorded yet</span>'}
      </div>
    `;
  };

  renderCatCard('compCulturalCard', 'Cultural', 'Cultural Achievements', 'Arts, Literature & Creative Events', '#9333ea', '#fdf4ff', '#f0abfc', 'fas fa-palette');
  renderCatCard('compSportsCard', 'Sports', 'Sports Achievements', 'Athletics, Games & Sports Events', '#15803d', '#f0fdf4', '#bbf7d0', 'fas fa-futbol');

  const tallyEl = document.getElementById('compClassTallyList');
  if (tallyEl) {
    const byClass = {};
    list.forEach(a => {
      const cls = a.className || 'Unknown';
      if (!byClass[cls]) byClass[cls] = { students: new Set(), gold: 0, silver: 0, bronze: 0, pts: 0 };
      byClass[cls].students.add(String(a.studentName || '').toLowerCase());
      if (a.prize === 'Gold') byClass[cls].gold++;
      else if (a.prize === 'Silver') byClass[cls].silver++;
      else if (a.prize === 'Bronze') byClass[cls].bronze++;
      byClass[cls].pts += Number(a.points) || 0;
    });
    const entries = Object.entries(byClass).sort((a, b) => b[1].pts - a[1].pts);
    if (entries.length === 0) {
      tallyEl.innerHTML = '<p style="color:#64748b;font-size:0.84rem;margin:4px 0;">No achievements recorded yet. Go to <strong>Entry</strong> tab to add competition winners.</p>';
    } else {
      tallyEl.innerHTML = entries.map(([cls, info]) => {
        const totalClsSt = (compData.classStudents && Array.isArray(compData.classStudents[cls]) && compData.classStudents[cls].length)
          || Number((compData.classStrengths && compData.classStrengths[cls]) || 0)
          || info.students.size;
        const pct = totalClsSt > 0 ? Math.min(100, Math.round((info.students.size / totalClsSt) * 100)) : 100;
        return `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border:1px solid #e2e8f0;border-radius:10px;margin-bottom:8px;background:#ffffff;flex-wrap:wrap;gap:8px;">
            <div>
              <div style="font-weight:800;font-size:0.95rem;color:#0f172a;">🏆 ${escapeCompHtml(cls)}</div>
              <div style="font-size:0.76rem;color:#475569;margin-top:2px;">
                👥 ${info.students.size} participating student(s) &nbsp;|&nbsp; ${pct}% participation &nbsp;|&nbsp;
                🥇 ${info.gold} &nbsp; 🥈 ${info.silver} &nbsp; 🥉 ${info.bronze}
              </div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:1.15rem;font-weight:900;color:#b45309;">${info.pts}</div>
              <div style="font-size:0.7rem;color:#64748b;">total points</div>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  renderCompetitionsRecordsTable();
}

let compSortChain = []; // ordered list of { field, dir } — preserves priority without shuffling
let compColumnFilters = {}; // field -> Set of allowed string values

function getCompColValue(a, field) {
  if (field === 'student') return String(a.studentName || '').trim();
  if (field === 'class') return String(a.className || '').trim();
  if (field === 'category') return String(a.category || '').trim();
  if (field === 'competition') return String(a.competitionName || a.subCategory || '').trim();
  if (field === 'prize') return String(a.prize || '').trim();
  if (field === 'points') return String(Number(a.points) || 0);
  if (field === 'date') return String(a.date || '').trim();
  return '';
}

function getCompClassRank(cls) {
  const order = ['nursery', 'lkg', 'ukg', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'];
  const low = String(cls || '').trim().toLowerCase();
  const idx = order.findIndex(k => low.startsWith(k));
  return idx >= 0 ? idx : 999;
}

function populateCompCompetitionFilter() {
  const sel = document.getElementById('compFilterCompetition');
  if (!sel) return;
  const current = sel.value || '';
  const names = Array.from(new Set(
    (compData.achievements || []).map(a => String(a.competitionName || a.subCategory || '').trim()).filter(Boolean)
  )).sort((a, b) => a.localeCompare(b));
  sel.innerHTML = '<option value="">All Competitions</option>' +
    names.map(n => `<option value="${escapeCompHtml(n)}">${escapeCompHtml(n)}</option>`).join('');
  if (current && names.includes(current)) sel.value = current;
}

function closeCompColumnFilterPopover() {
  const pop = document.getElementById('compColFilterPopover');
  if (pop) pop.remove();
}

function openCompColumnFilterPopover(field, ev) {
  if (ev) ev.stopPropagation();
  const existing = document.getElementById('compColFilterPopover');
  const alreadySame = existing && existing.dataset.field === field;
  closeCompColumnFilterPopover();
  if (alreadySame) return;

  const anchor = ev && ev.currentTarget ? ev.currentTarget : null;
  const rect = anchor ? anchor.getBoundingClientRect() : { left: 100, bottom: 200 };

  // Collect unique values from records matching OTHER column/top filters
  const baseRows = getFilteredCompetitionRecords(field);
  const uniqueVals = Array.from(new Set(baseRows.map(a => getCompColValue(a, field)))).sort((a, b) => {
    if (field === 'class') return getCompClassRank(a) - getCompClassRank(b) || a.localeCompare(b);
    if (field === 'points') return Number(b) - Number(a);
    return a.localeCompare(b);
  });

  const activeSet = compColumnFilters[field];
  const pop = document.createElement('div');
  pop.id = 'compColFilterPopover';
  pop.dataset.field = field;
  pop.style.cssText = `position:fixed;top:${Math.min(window.innerHeight - 330, rect.bottom + 4)}px;left:${Math.min(window.innerWidth - 260, Math.max(8, rect.left - 180))}px;width:245px;background:#ffffff;border:1px solid #cbd5e1;border-radius:10px;box-shadow:0 12px 30px rgba(15,23,42,0.18);z-index:9999;padding:10px;font-size:0.78rem;`;
  pop.onclick = (e) => e.stopPropagation();

  pop.innerHTML = `
    <div style="display:flex;gap:5px;margin-bottom:8px;">
      <button type="button" onclick="applyCompColQuickSort('${field}','asc')" style="flex:1;min-height:0;height:28px;padding:0 6px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;color:#334155;font-size:0.72rem;font-weight:700;cursor:pointer;">▲ Sort A-Z</button>
      <button type="button" onclick="applyCompColQuickSort('${field}','desc')" style="flex:1;min-height:0;height:28px;padding:0 6px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;color:#334155;font-size:0.72rem;font-weight:700;cursor:pointer;">▼ Sort Z-A</button>
    </div>
    <input type="text" id="compColFilterSearchInput" placeholder="Search values..." oninput="filterCompColCheckboxList()" style="width:100%;height:30px;padding:0 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.76rem;box-sizing:border-box;margin-bottom:6px;">
    <div style="display:flex;justify-content:space-between;margin-bottom:5px;font-size:0.72rem;">
      <button type="button" onclick="toggleCompColAllChecks(true)" style="background:none;border:none;min-height:0;height:auto;color:#2563eb;font-weight:700;cursor:pointer;padding:2px 0;">Select All</button>
      <button type="button" onclick="toggleCompColAllChecks(false)" style="background:none;border:none;min-height:0;height:auto;color:#dc2626;font-weight:700;cursor:pointer;padding:2px 0;">Clear All</button>
    </div>
    <div id="compColFilterValuesList" style="max-height:175px;overflow-y:auto;border:1px solid #e2e8f0;border-radius:6px;padding:4px 6px;margin-bottom:8px;">
      ${uniqueVals.map(v => {
        const checked = !activeSet || activeSet.has(v);
        const label = v || '(Blank)';
        return `
          <label class="comp-col-chk-row" data-val="${escapeCompHtml(v.toLowerCase())}" style="display:flex;align-items:center;gap:6px;padding:3px 2px;cursor:pointer;font-size:0.76rem;color:#0f172a;">
            <input type="checkbox" class="comp-col-chk" value="${escapeCompHtml(v)}" ${checked ? 'checked' : ''} style="width:14px;height:14px;margin:0;">
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeCompHtml(label)}</span>
          </label>
        `;
      }).join('')}
    </div>
    <div style="display:flex;gap:6px;">
      <button type="button" onclick="resetCompColFilter('${field}')" style="flex:1;min-height:0;height:30px;padding:0 8px;border:1px solid #cbd5e1;border-radius:7px;background:#f8fafc;color:#475569;font-size:0.74rem;font-weight:700;cursor:pointer;">Reset</button>
      <button type="button" onclick="applyCompColFilter('${field}')" style="flex:1;min-height:0;height:30px;padding:0 8px;border:none;border-radius:7px;background:#2563eb;color:#fff;font-size:0.74rem;font-weight:700;cursor:pointer;">Apply</button>
    </div>
  `;
  document.body.appendChild(pop);
  setTimeout(() => {
    document.addEventListener('click', closeCompColumnFilterPopover, { once: true });
  }, 10);
}

function filterCompColCheckboxList() {
  const q = String(document.getElementById('compColFilterSearchInput')?.value || '').trim().toLowerCase();
  document.querySelectorAll('#compColFilterValuesList .comp-col-chk-row').forEach(row => {
    const val = row.dataset.val || '';
    row.style.display = (!q || val.includes(q)) ? 'flex' : 'none';
  });
}

function toggleCompColAllChecks(checked) {
  document.querySelectorAll('#compColFilterValuesList .comp-col-chk-row').forEach(row => {
    if (row.style.display !== 'none') {
      const cb = row.querySelector('.comp-col-chk');
      if (cb) cb.checked = checked;
    }
  });
}

function applyCompColQuickSort(field, dir) {
  const existing = compSortChain.find(s => s.field === field);
  if (existing) {
    existing.dir = dir;
  } else {
    compSortChain.push({ field, dir });
  }
  closeCompColumnFilterPopover();
  renderCompetitionsRecordsTable();
}

function applyCompColFilter(field) {
  const boxes = Array.from(document.querySelectorAll('#compColFilterValuesList .comp-col-chk'));
  const checkedVals = boxes.filter(b => b.checked).map(b => b.value);
  if (checkedVals.length === boxes.length) {
    delete compColumnFilters[field];
  } else {
    compColumnFilters[field] = new Set(checkedVals);
  }
  closeCompColumnFilterPopover();
  renderCompetitionsRecordsTable();
}

function resetCompColFilter(field) {
  delete compColumnFilters[field];
  closeCompColumnFilterPopover();
  renderCompetitionsRecordsTable();
}

function clearCompRecordFilters() {
  ['compFilterSearch', 'compFilterCategory', 'compFilterEventType', 'compFilterClass', 'compFilterCompetition', 'compFilterPrize', 'compSortBy', 'compSortBy2'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  compSortChain = [];
  compColumnFilters = {};
  closeCompColumnFilterPopover();
  renderCompetitionsRecordsTable();
}

function toggleCompRecordSort(field) {
  if (!field) return;
  const idx = compSortChain.findIndex(s => s.field === field);
  if (idx >= 0) {
    compSortChain[idx].dir = compSortChain[idx].dir === 'asc' ? 'desc' : 'asc';
  } else {
    compSortChain.push({ field, dir: (field === 'points' || field === 'date') ? 'desc' : 'asc' });
  }
  renderCompetitionsRecordsTable();
}

function onCompSortSelectChange() {
  renderCompetitionsRecordsTable();
}

function renderCompetitionsRecordsTable() {
  const wrap = document.getElementById('compRecordsTableWrap');
  if (!wrap) return;
  populateCompCompetitionFilter();
  const list = getFilteredCompetitionRecords();
  const countBadge = document.getElementById('compRecordsCountBadge');
  if (countBadge) countBadge.textContent = `${list.length}`;
  if (list.length === 0) {
    wrap.innerHTML = '<div style="padding:14px;color:#64748b;font-size:0.84rem;display:flex;align-items:center;gap:10px;flex-wrap:wrap;"><span>No achievement records match the active filters.</span><button type="button" onclick="clearCompRecordFilters()" style="padding:4px 10px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#2563eb;font-weight:700;font-size:0.76rem;cursor:pointer;">Clear All Filters</button></div>';
    return;
  }
  const sortIcon = (field) => {
    const idx = compSortChain.findIndex(s => s.field === field);
    if (idx < 0) return '<span style="opacity:0.4;font-size:0.7rem;margin-left:3px;">⇅</span>';
    const arrow = compSortChain[idx].dir === 'asc' ? '▲' : '▼';
    const num = compSortChain.length > 1 ? `<sup style="font-size:0.62rem;">${idx + 1}</sup>` : '';
    return `<span style="color:#2563eb;font-size:0.72rem;margin-left:3px;">${arrow}${num}</span>`;
  };
  const colHdr = (label, field) => {
    const hasFilter = Boolean(compColumnFilters[field]);
    const filterBtnStyle = hasFilter
      ? 'border:1px solid #2563eb;background:#dbeafe;color:#1d4ed8;'
      : 'border:1px solid #cbd5e1;background:#ffffff;color:#475569;';
    return `
      <th style="padding:8px;user-select:none;white-space:nowrap;">
        <div style="display:inline-flex;align-items:center;gap:5px;">
          <span onclick="toggleCompRecordSort('${field}')" style="cursor:pointer;">${label}${sortIcon(field)}</span>
          <button type="button" onclick="openCompColumnFilterPopover('${field}', event)" title="Filter ${label}" style="${filterBtnStyle}width:20px;height:20px;min-width:0;min-height:0;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:4px;font-size:0.66rem;line-height:1;cursor:pointer;">&#9662;</button>
        </div>
      </th>
    `;
  };
  wrap.innerHTML = `
    <table style="width:100%;border-collapse:collapse;font-size:0.82rem;">
      <thead>
        <tr style="background:#f8fafc;border-bottom:2px solid #e2e8f0;text-align:left;">
          ${colHdr('Student', 'student')}
          ${colHdr('Class', 'class')}
          ${colHdr('Category', 'category')}
          ${colHdr('Competition', 'competition')}
          ${colHdr('Prize', 'prize')}
          ${colHdr('Pts', 'points')}
          ${colHdr('Date', 'date')}
          <th style="padding:8px;">Action</th>
        </tr>
      </thead>
      <tbody>
        ${list.map(a => `
          <tr style="border-bottom:1px solid #f1f5f9;">
            <td style="padding:8px;font-weight:700;">${escapeCompHtml(a.studentName)}${a.rollNo ? ` <span style="color:#64748b;font-weight:500;">(#${escapeCompHtml(a.rollNo)})</span>` : ''}</td>
            <td style="padding:8px;">${escapeCompHtml(a.className)}</td>
            <td style="padding:8px;">${escapeCompHtml(a.category)} <span style="font-size:0.7rem;color:#64748b;">(${escapeCompHtml(a.eventType || 'Individual')})</span></td>
            <td style="padding:8px;">${escapeCompHtml(a.competitionName || a.subCategory)}</td>
            <td style="padding:8px;font-weight:700;">${a.prize === 'Gold' ? '🥇 Gold' : (a.prize === 'Silver' ? '🥈 Silver' : '🥉 Bronze')}</td>
            <td style="padding:8px;font-weight:800;">${a.points || 0}</td>
            <td style="padding:8px;">${escapeCompHtml(a.date || '')}</td>
            <td style="padding:8px;">
              <button type="button" onclick="deleteCompetitionAchievement('${escapeCompHtml(a.id)}')" style="padding:3px 8px;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.75rem;">
                <i class="fas fa-trash"></i>
              </button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

async function deleteCompetitionAchievement(id) {
  if (!id || !confirm('Remove this achievement record?')) return;
  try {
    const res = await apiCall(`/api/competitions/${encodeURIComponent(id)}`, 'DELETE');
    if (res && res.status === 'success') {
      compData.achievements = res.achievements || [];
      renderCompetitionsDashboard();
      if (typeof showStatus === 'function') showStatus('Achievement removed.', 'success');
    }
  } catch (err) {
    if (typeof showStatus === 'function') showStatus('Failed to remove achievement.', 'error');
  }
}

function onCompEntryClassChange() {
  compPendingPrizes = {};
  renderCompEntryStudentsTable();
}

function onCompEntryCategoryChange() {
  renderCompSubCategorySelect();
  compPendingPrizes = {};
  renderCompEntryStudentsTable();
}

function toggleCompEligibleOnly() {
  compEligibleOnly = !compEligibleOnly;
  const btn = document.getElementById('compEligibleOnlyBtn');
  if (btn) btn.textContent = compEligibleOnly ? 'Show All Students' : 'Show Only Eligible';
  renderCompEntryStudentsTable();
}

function clearCompEntrySelections() {
  compPendingPrizes = {};
  renderCompEntryStudentsTable();
}

function onCompPrizeSelect(key, prizeVal) {
  if (prizeVal) compPendingPrizes[key] = prizeVal;
  else delete compPendingPrizes[key];
  renderCompEntryStudentsTable();
}

function onCompGroupPrizeChange() {
  const prize = document.getElementById('compGroupBulkPrize')?.value || '';
  Object.keys(compPendingPrizes).forEach(k => {
    if (prize) compPendingPrizes[k] = prize;
    else delete compPendingPrizes[k];
  });
  renderCompEntryStudentsTable();
}

function toggleCompGroupParticipant(key, checked) {
  if (!checked) {
    delete compPendingPrizes[key];
    renderCompEntryStudentsTable();
    return;
  }
  const prize = document.getElementById('compGroupBulkPrize')?.value || '';
  if (!prize) {
    if (typeof showStatus === 'function') showStatus('Please select the Group Prize / Position first.', 'warning');
    const sel = document.getElementById('compGroupBulkPrize');
    if (sel) sel.focus();
    renderCompEntryStudentsTable();
    return;
  }
  compPendingPrizes[key] = prize;
  renderCompEntryStudentsTable();
}

function applyCompGroupPrizeToAll() {
  const prize = document.getElementById('compGroupBulkPrize')?.value || '';
  if (!prize) {
    if (typeof showStatus === 'function') showStatus('Please select the Group Prize / Position first.', 'warning');
    const sel = document.getElementById('compGroupBulkPrize');
    if (sel) sel.focus();
    return;
  }
  const cls = document.getElementById('compEntryClass')?.value || '';
  const cat = document.getElementById('compEntryCategory')?.value || 'Cultural';
  const eventType = document.getElementById('compEntryEventType')?.value === 'Group' ? 'Group' : 'Individual';
  const maxSlots = getCompMaxSlots(cat, eventType);
  const allAch = Array.isArray(compData.achievements) ? compData.achievements : [];
  getCompStudentsForClass(cls).forEach((st, idx) => {
    const existingCount = allAch.filter(a =>
      String(a.className || '').toLowerCase() === cls.toLowerCase() &&
      String(a.studentName || '').toLowerCase() === String(st.name || '').toLowerCase() &&
      String(a.category || '') === cat &&
      (String(a.eventType || 'Individual') === eventType)
    ).length;
    if (existingCount < maxSlots) {
      const key = `${cls}__${st.name}__${st.rollNo || idx + 1}`;
      compPendingPrizes[key] = prize;
    }
  });
  renderCompEntryStudentsTable();
}

function getCompStudentsForClass(cls) {
  const clsKey = String(cls || '').trim().toLowerCase();
  if (!clsKey) return [];
  if (compData && compData.classStudents && typeof compData.classStudents === 'object') {
    const exactKey = Object.keys(compData.classStudents).find(k => String(k).trim().toLowerCase() === clsKey);
    return exactKey && Array.isArray(compData.classStudents[exactKey]) ? compData.classStudents[exactKey] : [];
  }
  if (typeof exData !== 'undefined' && exData && exData.classStudentsMap && typeof exData.classStudentsMap === 'object') {
    return Array.isArray(exData.classStudentsMap[clsKey]) ? exData.classStudentsMap[clsKey] : [];
  }
  return [];
}

function renderCompEntryStudentsTable() {
  const wrap = document.getElementById('compEntryTableWrap');
  const statsEl = document.getElementById('compEntryStatsRow');
  if (!wrap) return;

  const cls = document.getElementById('compEntryClass')?.value || '';
  const sec = document.getElementById('compEntrySection')?.value || 'A';
  const cat = document.getElementById('compEntryCategory')?.value || 'Cultural';
  const eventType = document.getElementById('compEntryEventType')?.value === 'Group' ? 'Group' : 'Individual';
  const students = getCompStudentsForClass(cls);
  const allAch = Array.isArray(compData.achievements) ? compData.achievements : [];

  const maxSlots = getCompMaxSlots(cat, eventType);
  syncCompMaxSlotsUi();
  const groupBar = document.getElementById('compGroupPrizeBar');
  if (groupBar) groupBar.style.display = eventType === 'Group' ? 'block' : 'none';

  const rows = students.map((st, idx) => {
    const key = `${cls}__${st.name}__${st.rollNo || idx + 1}`;
    const existingCount = allAch.filter(a =>
      String(a.className || '').toLowerCase() === cls.toLowerCase() &&
      String(a.studentName || '').toLowerCase() === String(st.name || '').toLowerCase() &&
      String(a.category || '') === cat &&
      (String(a.eventType || 'Individual') === eventType)
    ).length;
    const slotsLeft = Math.max(0, maxSlots - existingCount);
    const prize = compPendingPrizes[key] || '';
    const pts = prize === 'Gold' ? 5 : (prize === 'Silver' ? 3 : (prize === 'Bronze' ? 1 : 0));
    return { st, idx, key, existingCount, slotsLeft, prize, pts };
  });

  const eligibleCount = rows.filter(r => r.slotsLeft > 0).length;
  const readyRows = rows.filter(r => r.prize);
  const previewPts = readyRows.reduce((s, r) => s + r.pts, 0);
  const floatSaveBtn = document.getElementById('compSaveBulkBtn');
  if (floatSaveBtn && !floatSaveBtn.disabled) {
    floatSaveBtn.innerHTML = readyRows.length > 0
      ? `<i class="fas fa-save"></i> Save Achievements (${readyRows.length})`
      : `<i class="fas fa-save"></i> Save Achievements`;
  }

  if (statsEl) {
    statsEl.innerHTML = [
      { v: rows.length, l: 'Total Students', bg: '#eff6ff', col: '#1d4ed8' },
      { v: readyRows.length, l: 'Entries Ready', bg: '#f0fdf4', col: '#15803d' },
      { v: eligibleCount, l: 'Eligible Students', bg: '#fefce8', col: '#a16207' },
      { v: previewPts, l: 'Total Points (Preview)', bg: '#faf5ff', col: '#7e22ce' }
    ].map(c => `
      <div style="background:${c.bg};border:1px solid #e2e8f0;border-radius:10px;padding:10px;text-align:center;">
        <div style="font-size:1.25rem;font-weight:900;color:${c.col};">${c.v}</div>
        <div style="font-size:0.72rem;color:#475569;font-weight:600;">${c.l}</div>
      </div>
    `).join('');
  }

  const displayRows = compEligibleOnly ? rows.filter(r => r.slotsLeft > 0) : rows;
  if (displayRows.length === 0) {
    wrap.innerHTML = `
      <div style="padding:18px;text-align:center;color:#64748b;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:10px;">
        No students found for <strong>${escapeCompHtml(cls || 'this class')}</strong>. Add students via <strong>Examination → Students List</strong> first.
      </div>
    `;
    return;
  }

  wrap.innerHTML = `
    <table style="width:100%;border-collapse:separate;border-spacing:0;font-size:0.82rem;">
      <thead>
        <tr style="background:#f8fafc;text-align:left;">
          <th style="padding:9px 10px;position:sticky;left:0;z-index:3;background:#f8fafc;border-bottom:2px solid #cbd5e1;box-shadow:2px 0 6px rgba(15,23,42,0.06);min-width:155px;">Student Name</th>
          <th style="padding:9px 8px;background:#fefce8;border-bottom:2px solid #cbd5e1;min-width:150px;">${eventType === 'Group' ? 'Team Participant' : 'Prize / Position'}</th>
          <th style="padding:9px 8px;border-bottom:2px solid #cbd5e1;white-space:nowrap;">Achievements</th>
          <th style="padding:9px 8px;border-bottom:2px solid #cbd5e1;white-space:nowrap;">Roll / Sec</th>
          <th style="padding:9px 8px;border-bottom:2px solid #cbd5e1;text-align:center;">Pts</th>
          <th style="padding:9px 8px;border-bottom:2px solid #cbd5e1;white-space:nowrap;">Status</th>
        </tr>
      </thead>
      <tbody>
        ${displayRows.map((r, i) => {
          const rowBg = r.slotsLeft === 0 ? '#f8fafc' : (r.prize ? '#f0fdf4' : '#ffffff');
          const rollStr = escapeCompHtml(r.st.rollNo || String(r.idx + 1));
          const secStr = escapeCompHtml(sec === 'All' ? 'A' : sec);
          return `
          <tr style="${r.slotsLeft === 0 ? 'opacity:0.68;' : ''}">
            <td style="padding:8px 10px;position:sticky;left:0;z-index:2;background:${rowBg};border-bottom:1px solid #f1f5f9;box-shadow:2px 0 6px rgba(15,23,42,0.06);">
              <div style="font-weight:700;color:#0f172a;line-height:1.25;">${i + 1}. ${escapeCompHtml(r.st.name)}</div>
              <div style="font-size:0.7rem;color:#64748b;margin-top:2px;">Roll ${rollStr} &bull; ${r.slotsLeft > 0 ? `<span style="color:#15803d;font-weight:700;">${r.slotsLeft} left</span>` : '<span style="color:#dc2626;font-weight:700;">Locked</span>'}</div>
            </td>
            <td style="padding:8px;background:${r.prize ? '#dcfce7' : '#fefce8'};border-bottom:1px solid #f1f5f9;">
              ${eventType === 'Group' ? `
                <label style="display:flex;align-items:center;gap:8px;cursor:${r.slotsLeft === 0 ? 'not-allowed' : 'pointer'};font-weight:700;font-size:0.8rem;color:${r.prize ? '#15803d' : '#334155'};margin:0;">
                  <input type="checkbox" ${r.prize ? 'checked' : ''} ${r.slotsLeft === 0 ? 'disabled' : ''}
                    onchange="toggleCompGroupParticipant('${escapeCompHtml(r.key)}', this.checked)"
                    style="width:18px!important;height:18px!important;margin:0!important;accent-color:#15803d;cursor:${r.slotsLeft === 0 ? 'not-allowed' : 'pointer'};">
                  <span>${r.slotsLeft === 0 ? 'Locked' : (r.prize ? (r.prize === 'Gold' ? '🥇 Gold (5 pts)' : (r.prize === 'Silver' ? '🥈 Silver (3 pts)' : '🥉 Bronze (1 pt)')) : 'Select Participant')}</span>
                </label>
              ` : `
                <select ${r.slotsLeft === 0 ? 'disabled title="Quota over - locked"' : ''} onchange="onCompPrizeSelect('${escapeCompHtml(r.key)}', this.value)"
                  style="width:100%;min-width:138px;padding:6px 8px;border:1px solid ${r.prize ? '#16a34a' : '#cbd5e1'};border-radius:8px;font-size:0.8rem;font-weight:700;background:${r.slotsLeft === 0 ? '#e2e8f0' : '#ffffff'};${r.slotsLeft === 0 ? 'cursor:not-allowed;' : ''}">
                  <option value="">-- Select Prize --</option>
                  <option value="Gold" ${r.prize === 'Gold' ? 'selected' : ''}>🥇 Gold (5 pts)</option>
                  <option value="Silver" ${r.prize === 'Silver' ? 'selected' : ''}>🥈 Silver (3 pts)</option>
                  <option value="Bronze" ${r.prize === 'Bronze' ? 'selected' : ''}>🥉 Bronze (1 pt)</option>
                </select>
              `}
            </td>
            <td style="padding:8px;background:${rowBg};border-bottom:1px solid #f1f5f9;font-size:0.75rem;white-space:nowrap;">
              <strong>${r.existingCount}/${maxSlots}</strong> (${r.slotsLeft} left)
            </td>
            <td style="padding:8px;background:${rowBg};border-bottom:1px solid #f1f5f9;white-space:nowrap;">${rollStr} / ${secStr}</td>
            <td style="padding:8px;background:${rowBg};border-bottom:1px solid #f1f5f9;font-weight:800;text-align:center;color:#0f172a;">${r.pts > 0 ? r.pts : '–'}</td>
            <td style="padding:8px;background:${rowBg};border-bottom:1px solid #f1f5f9;font-size:0.76rem;font-weight:700;white-space:nowrap;color:${r.slotsLeft > 0 ? '#15803d' : '#dc2626'};">
              ${r.slotsLeft > 0 ? `✅ ${r.slotsLeft} slot(s) left` : '🔒 Quota Over'}
            </td>
          </tr>
        `; }).join('')}
      </tbody>
    </table>
  `;
}

async function saveBulkCompetitions() {
  const cls = document.getElementById('compEntryClass')?.value || '';
  const sec = document.getElementById('compEntrySection')?.value || 'A';
  const cat = document.getElementById('compEntryCategory')?.value || 'Cultural';
  const eventType = document.getElementById('compEntryEventType')?.value === 'Group' ? 'Group' : 'Individual';
  const subCat = document.getElementById('compEntrySubCategory')?.value || '';
  const compName = (document.getElementById('compEntryName')?.value || '').trim() || subCat;
  const date = document.getElementById('compEntryDate')?.value || '';
  const venue = (document.getElementById('compEntryVenue')?.value || '').trim();

  const students = getCompStudentsForClass(cls);
  const entries = [];
  students.forEach((st, idx) => {
    const key = `${cls}__${st.name}__${st.rollNo || idx + 1}`;
    const prize = compPendingPrizes[key];
    if (prize) {
      entries.push({
        studentName: st.name,
        rollNo: st.rollNo || String(idx + 1),
        section: sec === 'All' ? 'A' : sec,
        prize
      });
    }
  });

  if (entries.length === 0) {
    if (typeof showStatus === 'function') showStatus('Please select at least one student prize first.', 'error');
    return;
  }

  const btn = document.getElementById('compSaveBulkBtn');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...'; }
  try {
    const res = await apiCall('/api/competitions/bulk', 'POST', {
      className: cls,
      section: sec,
      category: cat,
      eventType,
      subCategory: subCat,
      competitionName: compName,
      date,
      venue,
      entries
    });
    if (res && res.status === 'success') {
      compData.achievements = res.achievements || [];
      compPendingPrizes = {};
      renderCompEntryStudentsTable();
      renderCompetitionsDashboard();
      if (typeof showStatus === 'function') {
        showStatus(res.message || 'Achievements saved!', res.savedToCloud === false ? 'warning' : 'success');
      }
      if (res.sheetError && typeof showStatus === 'function') {
        console.warn('Competitions sheet save warning:', res.sheetError);
      }
      switchCompetitionsView('dashboard');
    } else {
      if (typeof showStatus === 'function') showStatus((res && res.message) || 'Failed to save.', 'error');
    }
  } catch (err) {
    if (typeof showStatus === 'function') showStatus('Error saving achievements.', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-save"></i> Save Achievements'; }
  }
}

/* ==========================================================================
   CERTIFICATE PRINTING (4 PER A4 PAGE)
   ========================================================================== */
function getCompStudentRecordsGrouped() {
  const list = Array.isArray(compData.achievements) ? compData.achievements : [];
  const map = {};
  list.forEach(a => {
    const key = `${a.className}__${String(a.studentName || '').trim().toLowerCase()}`;
    if (!map[key]) {
      map[key] = { key, className: a.className, studentName: a.studentName, rollNo: a.rollNo || '', items: [] };
    }
    map[key].items.push(a);
  });
  return Object.values(map);
}

function openCompCertificatesModal() {
  const modal = document.getElementById('compCertModal');
  if (!modal) return;
  compCertActiveClass = 'ALL';
  const grouped = getCompStudentRecordsGrouped();
  compCertSelectedKeys = new Set(grouped.map(g => g.key));
  renderCompCertStudentsList();
  renderCompCertPreview();
  modal.style.display = 'flex';
}

function closeCompCertificatesModal() {
  const modal = document.getElementById('compCertModal');
  if (modal) modal.style.display = 'none';
}

function setCompCertClassFilter(cls) {
  compCertActiveClass = cls;
  renderCompCertStudentsList();
}

function selectAllCompCertStudents(selectAll) {
  const grouped = getCompStudentRecordsGrouped();
  if (selectAll) grouped.forEach(g => compCertSelectedKeys.add(g.key));
  else compCertSelectedKeys.clear();
  renderCompCertStudentsList();
  renderCompCertPreview();
}

function toggleCompCertStudent(key) {
  if (compCertSelectedKeys.has(key)) compCertSelectedKeys.delete(key);
  else compCertSelectedKeys.add(key);
  updateCompCertCountBadge();
}

function updateCompCertCountBadge() {
  const b = document.getElementById('compCertSelCountBadge');
  if (!b) return;
  const cnt = compCertSelectedKeys.size;
  const pages = Math.max(1, Math.ceil(cnt / 4));
  b.textContent = `${cnt} student(s) selected (${pages} page${pages === 1 ? '' : 's'})`;
}

function renderCompCertStudentsList() {
  const pillsEl = document.getElementById('compCertClassPills');
  const boxEl = document.getElementById('compCertStudentsBox');
  if (!boxEl) return;

  const grouped = getCompStudentRecordsGrouped();
  const q = String(document.getElementById('compCertSearch')?.value || '').trim().toLowerCase();
  const classCounts = {};
  grouped.forEach(g => { classCounts[g.className] = (classCounts[g.className] || 0) + 1; });

  if (pillsEl) {
    const clsPills = [`<button type="button" onclick="setCompCertClassFilter('ALL')" style="padding:4px 12px;border-radius:999px;border:1px solid #2563eb;background:${compCertActiveClass === 'ALL' ? '#2563eb' : '#ffffff'};color:${compCertActiveClass === 'ALL' ? '#ffffff' : '#2563eb'};font-size:0.75rem;font-weight:700;cursor:pointer;">All Classes (${grouped.length})</button>`];
    Object.entries(classCounts).forEach(([c, n]) => {
      const act = compCertActiveClass === c;
      clsPills.push(`<button type="button" onclick="setCompCertClassFilter('${escapeCompHtml(c)}')" style="padding:4px 12px;border-radius:999px;border:1px solid #cbd5e1;background:${act ? '#2563eb' : '#ffffff'};color:${act ? '#ffffff' : '#334155'};font-size:0.75rem;font-weight:700;cursor:pointer;">${escapeCompHtml(c)} (${n})</button>`);
    });
    pillsEl.innerHTML = clsPills.join('');
  }

  const filtered = grouped.filter(g => {
    if (compCertActiveClass !== 'ALL' && g.className !== compCertActiveClass) return false;
    if (!q) return true;
    return g.studentName.toLowerCase().includes(q) || g.className.toLowerCase().includes(q) || g.items.some(i => String(i.competitionName || '').toLowerCase().includes(q));
  });

  if (filtered.length === 0) {
    boxEl.innerHTML = '<p style="color:#64748b;font-size:0.84rem;margin:0;">No student achievements recorded yet.</p>';
    updateCompCertCountBadge();
    return;
  }

  boxEl.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:8px;">
      ${filtered.map(g => {
        const chk = compCertSelectedKeys.has(g.key);
        const summary = g.items.map(i => `${i.prize} Medal in ${i.competitionName || i.subCategory}`).join(', ');
        return `
          <label style="display:flex;gap:8px;align-items:flex-start;padding:9px;border:1px solid ${chk ? '#93c5fd' : '#e2e8f0'};background:${chk ? '#eff6ff' : '#ffffff'};border-radius:9px;cursor:pointer;margin:0;">
            <input type="checkbox" ${chk ? 'checked' : ''} onchange="toggleCompCertStudent('${escapeCompHtml(g.key)}')" style="width:auto!important;height:auto!important;margin-top:3px;">
            <div style="min-width:0;">
              <div style="font-weight:800;font-size:0.83rem;color:#0f172a;">${escapeCompHtml(g.studentName)}</div>
              <div style="font-size:0.74rem;color:#475569;">🎓 ${escapeCompHtml(g.className)}</div>
              <div style="font-size:0.72rem;color:#64748b;margin-top:2px;">🏅 ${escapeCompHtml(summary)}</div>
            </div>
          </label>
        `;
      }).join('')}
    </div>
  `;
  updateCompCertCountBadge();
}

function buildCompCertPagesHtml() {
  const grouped = getCompStudentRecordsGrouped().filter(g => compCertSelectedKeys.has(g.key));
  const showLogo = document.getElementById('compCertShowLogo')?.checked !== false;
  const showBorders = document.getElementById('compCertShowBorders')?.checked !== false;
  const logoEl = document.getElementById('appLogoAdminImg') || document.getElementById('school-logo');
  const logoSrc = (logoEl && logoEl.src) || 'https://lh3.googleusercontent.com/d/1stbNALlpjg5CCGlXXX84l29UoolnvrbN';

  const pages = [];
  for (let i = 0; i < grouped.length; i += 4) {
    pages.push(grouped.slice(i, i + 4));
  }
  if (pages.length === 0) return '';

  return pages.map(chunk => `
    <div class="cc-a4-page">
      ${chunk.map(st => `
        <div class="cc-card" style="${showBorders ? 'border:1.8px solid #b45309;' : 'border:1px dashed #cbd5e1;'}">
          <div class="cc-hdr">
            ${showLogo && logoSrc ? `<img class="cc-logo" src="${escapeCompHtml(logoSrc)}" alt="Logo">` : ''}
            <div>
              <div class="cc-school">SUCCESS SCHOOL INDI</div>
              <div class="cc-title">ACHIEVEMENT CERTIFICATE</div>
            </div>
          </div>
          <div class="cc-name">${escapeCompHtml(st.studentName)}</div>
          <div class="cc-meta">
            <span>🎓 ${escapeCompHtml(st.className)}</span>
            <span>📅 2026-2027</span>
          </div>
          <div class="cc-sec-lbl">COMPETITION ACHIEVEMENTS</div>
          <div class="cc-list">
            ${st.items.slice(0, 5).map(it => {
              const pCls = it.prize === 'Gold' ? 'cc-gold' : (it.prize === 'Silver' ? 'cc-silver' : 'cc-bronze');
              return `
                <div class="cc-item">
                  <span>${escapeCompHtml(it.competitionName || it.subCategory)}</span>
                  <span class="cc-pill ${pCls}">${escapeCompHtml(it.prize)} Medal</span>
                </div>
              `;
            }).join('')}
          </div>
          <div class="cc-footer">
            <div class="cc-total-bar">🏆 TOTAL ACHIEVEMENTS: ${st.items.length}</div>
            <div class="cc-note">Recognized for outstanding performance in academic and co-curricular activities</div>
          </div>
        </div>
      `).join('')}
    </div>
  `).join('');
}

function getCompCertStyles() {
  return `
    .cc-a4-page {
      width: 190mm;
      background: #ffffff;
      padding: 4mm;
      margin: 0 auto 12px;
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 6mm;
      page-break-after: always;
      box-sizing: border-box;
    }
    .cc-a4-page:last-child { page-break-after: auto; }
    .cc-card {
      border-radius: 10px;
      padding: 10px 12px;
      min-height: 128mm;
      display: flex;
      flex-direction: column;
      background: #ffffff;
      box-sizing: border-box;
      font-family: 'Segoe UI', Arial, sans-serif;
    }
    .cc-hdr { display: flex; align-items: center; gap: 10px; border-bottom: 1.5px solid #e2e8f0; padding-bottom: 7px; }
    .cc-logo { width: 42px; height: 42px; object-fit: contain; flex-shrink: 0; }
    .cc-school { font-size: 13px; font-weight: 900; color: #1e3a8a; }
    .cc-title { font-size: 11px; font-weight: 800; color: #b45309; letter-spacing: 0.4px; }
    .cc-name { text-align: center; font-size: 15px; font-weight: 900; color: #0f172a; margin-top: 10px; }
    .cc-meta { display: flex; justify-content: space-between; font-size: 10.5px; font-weight: 700; color: #334155; margin: 6px 0 8px; padding-bottom: 6px; border-bottom: 1px dashed #cbd5e1; }
    .cc-sec-lbl { text-align: center; font-size: 10px; font-weight: 800; color: #b91c1c; letter-spacing: 0.4px; margin-bottom: 6px; }
    .cc-list { flex: 1; display: flex; flex-direction: column; gap: 5px; }
    .cc-item { display: flex; justify-content: space-between; align-items: center; font-size: 11px; font-weight: 700; color: #0f172a; padding: 4px 6px; border-bottom: 1px solid #f1f5f9; }
    .cc-pill { padding: 2px 8px; border-radius: 999px; font-size: 9.5px; font-weight: 800; }
    .cc-gold { background: #fef08a; color: #854d0e; }
    .cc-silver { background: #e2e8f0; color: #334155; }
    .cc-bronze { background: #fed7aa; color: #9a3412; }
    .cc-footer { margin-top: 8px; }
    .cc-total-bar { background: #1d4ed8; color: #ffffff; text-align: center; font-weight: 800; font-size: 10.5px; padding: 5px 8px; border-radius: 6px; }
    .cc-note { text-align: center; font-size: 8.5px; color: #64748b; font-style: italic; margin-top: 4px; }
  `;
}

function renderCompCertPreview() {
  const wrap = document.getElementById('compCertPreviewWrap');
  if (!wrap) return;
  const pagesHtml = buildCompCertPagesHtml();
  if (!pagesHtml) {
    wrap.style.display = 'none';
    return;
  }
  wrap.style.display = 'block';
  wrap.innerHTML = `<style>${getCompCertStyles()}</style>${pagesHtml}`;
}

function printCompCertificatesA4() {
  const pagesHtml = buildCompCertPagesHtml();
  if (!pagesHtml) {
    if (typeof showStatus === 'function') showStatus('Select at least one student to print certificates.', 'error');
    return;
  }
  const fullHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Competition Certificates</title>
<style>
  @page { size: A4 portrait; margin: 8mm; }
  body { margin: 0; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  ${getCompCertStyles()}
</style>
</head>
<body>${pagesHtml}</body>
</html>`;

  const oldFrame = document.getElementById('compCertPrintFrame');
  if (oldFrame) oldFrame.remove();
  const iframe = document.createElement('iframe');
  iframe.id = 'compCertPrintFrame';
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow ? iframe.contentWindow.document : iframe.contentDocument;
  doc.open();
  doc.write(fullHtml);
  doc.close();
  setTimeout(() => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } catch (_) {}
  }, 300);
}


function compareCompRecordsBySpec(a, b, spec) {
  if (!spec || !spec.field) return 0;
  const prizeRank = { Gold: 1, Silver: 2, Bronze: 3 };
  const mult = spec.dir === 'desc' ? -1 : 1;
  let cmp = 0;
  if (spec.field === 'student') {
    cmp = String(a.studentName || '').localeCompare(String(b.studentName || ''));
  } else if (spec.field === 'class') {
    cmp = getCompClassRank(a.className) - getCompClassRank(b.className);
    if (cmp === 0) cmp = String(a.className || '').localeCompare(String(b.className || ''));
  } else if (spec.field === 'category') {
    cmp = String(a.category || '').localeCompare(String(b.category || ''));
  } else if (spec.field === 'competition') {
    cmp = String(a.competitionName || a.subCategory || '').localeCompare(String(b.competitionName || b.subCategory || ''));
  } else if (spec.field === 'prize') {
    cmp = (prizeRank[a.prize] || 9) - (prizeRank[b.prize] || 9);
  } else if (spec.field === 'points') {
    cmp = (Number(a.points) || 0) - (Number(b.points) || 0);
  } else if (spec.field === 'date') {
    cmp = String(a.date || '').localeCompare(String(b.date || ''));
  }
  return cmp * mult;
}

function getFilteredCompetitionRecords(excludeColField = '') {
  const searchQ = String(document.getElementById('compFilterSearch')?.value || '').trim().toLowerCase();
  const catF = document.getElementById('compFilterCategory')?.value || '';
  const typeF = document.getElementById('compFilterEventType')?.value || '';
  const clsF = document.getElementById('compFilterClass')?.value || '';
  const compF = document.getElementById('compFilterCompetition')?.value || '';
  const prizeF = document.getElementById('compFilterPrize')?.value || '';

  const filtered = (compData.achievements || []).filter(a => {
    if (catF && a.category !== catF) return false;
    if (typeF && (a.eventType || 'Individual') !== typeF) return false;
    if (clsF && a.className !== clsF) return false;
    if (compF && String(a.competitionName || a.subCategory || '').trim() !== compF) return false;
    if (prizeF && a.prize !== prizeF) return false;
    if (searchQ) {
      const hay = `${a.studentName || ''} ${a.rollNo || ''} ${a.className || ''} ${a.competitionName || ''} ${a.subCategory || ''} ${a.date || ''}`.toLowerCase();
      if (!hay.includes(searchQ)) return false;
    }
    for (const [colField, allowedSet] of Object.entries(compColumnFilters)) {
      if (colField === excludeColField) continue;
      if (allowedSet && !allowedSet.has(getCompColValue(a, colField))) {
        return false;
      }
    }
    return true;
  });
  const defaultTieBreakers = [
    { field: 'class', dir: 'asc' },
    { field: 'student', dir: 'asc' },
    { field: 'competition', dir: 'asc' },
    { field: 'prize', dir: 'asc' }
  ];
  const activeChain = [...compSortChain];
  defaultTieBreakers.forEach(tb => {
    if (!activeChain.some(s => s.field === tb.field)) activeChain.push(tb);
  });
  return [...filtered].sort((a, b) => {
    for (const spec of activeChain) {
      const cmp = compareCompRecordsBySpec(a, b, spec);
      if (cmp !== 0) return cmp;
    }
    return 0;
  });
}

function exportCompetitionsExcel() {
  const list = getFilteredCompetitionRecords();
  if (list.length === 0) {
    if (typeof showStatus === 'function') showStatus('No competition records to export.', 'warning');
    return;
  }
  if (typeof XLSX === 'undefined') {
    if (typeof showStatus === 'function') showStatus('Excel library is still loading. Please try again.', 'error');
    return;
  }
  const rows = list.map((a, idx) => ({
    'S.No': idx + 1,
    'Student Name': a.studentName || '',
    'Roll No': a.rollNo || '',
    'Class': a.className || '',
    'Section': a.section || '',
    'Category': a.category || '',
    'Event Type': a.eventType || 'Individual',
    'Sub Category': a.subCategory || '',
    'Competition Name': a.competitionName || '',
    'Prize': a.prize || '',
    'Points': Number(a.points) || 0,
    'Date': a.date || '',
    'Venue': a.venue || '',
    'Recorded By': a.createdBy || ''
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Competitions');
  const istDate = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  XLSX.writeFile(wb, `Competition_Achievements_${istDate}.xlsx`);
  if (typeof showStatus === 'function') showStatus(`Downloaded ${list.length} record(s) to Excel (.xlsx)!`, 'success');
}

function printCompetitionsRecords(modeOverride) {
  const list = getFilteredCompetitionRecords();
  if (list.length === 0) {
    if (typeof showStatus === 'function') showStatus('No competition records to print.', 'warning');
    return;
  }
  const printMode = modeOverride || document.getElementById('compPrintModeSelect')?.value || 'classwise';
  const catF = document.getElementById('compFilterCategory')?.value || 'All Categories';
  const rawClsFilter = document.getElementById('compFilterClass')?.value || '';
  const clsF = rawClsFilter || 'All Classes';
  const logoEl = document.getElementById('appLogoAdminImg') || document.getElementById('school-logo');
  const logoSrc = (logoEl && logoEl.src) || '';
  const generatedIst = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true
  });

  const buildSectionHtml = (sectionList, sectionClassLabel, isFirstClass, hideClassTeacherSig = false, stampPrefix = 'Class') => {
    const totalPts = sectionList.reduce((s, a) => s + (Number(a.points) || 0), 0);
    const gold = sectionList.filter(a => a.prize === 'Gold').length;
    const silver = sectionList.filter(a => a.prize === 'Silver').length;
    const bronze = sectionList.filter(a => a.prize === 'Bronze').length;

    const FIRST_PAGE_ROWS = 34;
    const NEXT_PAGE_ROWS = 37;
    const pageChunks = [];
    if (sectionList.length <= FIRST_PAGE_ROWS) {
      pageChunks.push(sectionList);
    } else {
      pageChunks.push(sectionList.slice(0, FIRST_PAGE_ROWS));
      for (let i = FIRST_PAGE_ROWS; i < sectionList.length; i += NEXT_PAGE_ROWS) {
        pageChunks.push(sectionList.slice(i, i + NEXT_PAGE_ROWS));
      }
    }
    // Ensure last page has room (~150px) for Medal Cards + Class Teacher & Principal Signatures without overflowing
    const lastIdx = pageChunks.length - 1;
    const maxRowsWithFooter = lastIdx === 0 ? 26 : 28;
    if (pageChunks[lastIdx].length > maxRowsWithFooter) {
      const overflow = pageChunks[lastIdx].slice(maxRowsWithFooter);
      pageChunks[lastIdx] = pageChunks[lastIdx].slice(0, maxRowsWithFooter);
      pageChunks.push(overflow);
    }

    const contentPages = pageChunks.length;
    const needsDuplexPad = !hideClassTeacherSig && contentPages >= 3 && contentPages % 2 === 1;
    const totalOutputPages = needsDuplexPad ? contentPages + 1 : contentPages;
    let runningIdx = 0;

    const pagesHtml = pageChunks.map((chunk, pIdx) => {
      const rowsHtml = chunk.map(a => {
        runningIdx += 1;
        const pBadge = a.prize === 'Gold'
          ? '<span class="p-badge p-gold">🥇 Gold</span>'
          : (a.prize === 'Silver' ? '<span class="p-badge p-silver">🥈 Silver</span>' : '<span class="p-badge p-bronze">🥉 Bronze</span>');
        return `
          <tr>
            <td style="text-align:center;color:#64748b;font-weight:700;">${runningIdx}</td>
            <td style="font-weight:700;color:#0f172a;">${escapeCompHtml(a.studentName || '')}${a.rollNo ? ` <span style="color:#64748b;font-weight:500;">(#${escapeCompHtml(a.rollNo)})</span>` : ''}</td>
            <td>${escapeCompHtml(a.className || '')}</td>
            <td>${escapeCompHtml(a.category || '')} <span style="color:#64748b;font-size:9.5px;">(${escapeCompHtml(a.eventType || 'Individual')})</span></td>
            <td>${escapeCompHtml(a.competitionName || a.subCategory || '')}</td>
            <td>${pBadge}</td>
            <td style="text-align:center;font-weight:800;color:#1e3a8a;">${Number(a.points) || 0}</td>
            <td style="color:#475569;">${escapeCompHtml(a.date || '')}</td>
          </tr>
        `;
      }).join('');

      const headerBlock = `
        <div class="top-accent"></div>
        <div class="hdr">
          ${logoSrc ? `<img src="${escapeCompHtml(logoSrc)}" alt="Logo">` : ''}
          <div style="flex:1;">
            <h1>SUCCESS SCHOOL INDI</h1>
            <div class="sub">COMPETITION ACHIEVEMENTS REPORT &bull; ${escapeCompHtml(catF)}${contentPages > 1 ? ` &bull; Page ${pIdx + 1} of ${contentPages}` : ''}</div>
          </div>
          <div class="cls-pill">${escapeCompHtml(sectionClassLabel)}</div>
        </div>
      `;

      const isLastContentPage = pIdx === contentPages - 1;
      const medalSummaryBox = isLastContentPage ? `
        <div class="medal-cards-grid">
          <div class="medal-card mc-gold">
            <div class="mc-icon">🥇</div>
            <div class="mc-num">${gold}</div>
            <div class="mc-lbl">Gold</div>
          </div>
          <div class="medal-card mc-silver">
            <div class="mc-icon">🥈</div>
            <div class="mc-num">${silver}</div>
            <div class="mc-lbl">Silver</div>
          </div>
          <div class="medal-card mc-bronze">
            <div class="mc-icon">🥉</div>
            <div class="mc-num">${bronze}</div>
            <div class="mc-lbl">Bronze</div>
          </div>
        </div>
        <div class="medal-totals-line">Total Medals: <strong>${sectionList.length}</strong> &nbsp;&bull;&nbsp; Total Points: <strong>${totalPts}</strong></div>
        <div class="sig-row">
          ${hideClassTeacherSig ? '' : `<div class="sig-box">
            <div class="sig-line"></div>
            <div class="sig-lbl">Class Teacher Signature</div>
          </div>`}
          <div class="sig-box">
            <div class="sig-line"></div>
            <div class="sig-lbl">Principal Signature</div>
          </div>
        </div>
      ` : '';

      return `
        <div class="print-page" style="${(!isFirstClass || pIdx > 0) ? 'page-break-before: always;' : ''}">
          ${headerBlock}
          <table>
            <thead>
              <tr>
                <th style="text-align:center;width:32px;">No.</th>
                <th>Student</th>
                <th>Class</th>
                <th>Category</th>
                <th>Competition</th>
                <th>Prize</th>
                <th style="text-align:center;">Pts</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          ${medalSummaryBox}
          <div class="stamp">${escapeCompHtml(stampPrefix)}: ${escapeCompHtml(sectionClassLabel)} &bull; Page ${pIdx + 1} of ${totalOutputPages} &bull; Generated on ${escapeCompHtml(generatedIst)} IST</div>
        </div>
      `;
    });

    if (needsDuplexPad) {
      pagesHtml.push(`
        <div class="print-page blank-duplex-page" style="page-break-before: always;display:flex;align-items:center;justify-content:center;min-height:240mm;color:#94a3b8;font-size:11px;text-align:center;">
          <div>
            <div style="font-weight:700;margin-bottom:4px;">${escapeCompHtml(sectionClassLabel)} &mdash; Page ${totalOutputPages} of ${totalOutputPages}</div>
            <div>Intentionally blank page for both-side (duplex) printing separation</div>
          </div>
        </div>
      `);
    }

    return pagesHtml.join('');
  };

  let sectionsHtml = '';
  const distinctClasses = new Set(list.map(a => a.className || 'Unassigned'));
  if (printMode === 'competitionwise') {
    const byComp = new Map();
    list.forEach(a => {
      const compName = String(a.competitionName || a.subCategory || 'General').trim() || 'General';
      if (!byComp.has(compName)) byComp.set(compName, []);
      byComp.get(compName).push(a);
    });
    const sortedComps = Array.from(byComp.keys()).sort((a, b) => a.localeCompare(b));
    if (sortedComps.length > 1) {
      const compSections = sortedComps.map((compName, i) => buildSectionHtml(byComp.get(compName), compName, i === 0, true, 'Competition')).join('');
      const tallyRows = sortedComps.map((compName, idx) => {
        const items = byComp.get(compName) || [];
        const g = items.filter(x => x.prize === 'Gold').length;
        const s = items.filter(x => x.prize === 'Silver').length;
        const b = items.filter(x => x.prize === 'Bronze').length;
        const pts = items.reduce((acc, x) => acc + (Number(x.points) || 0), 0);
        return `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td style="font-weight:700;">${escapeCompHtml(compName)}</td>
            <td style="text-align:center;">${g}</td>
            <td style="text-align:center;">${s}</td>
            <td style="text-align:center;">${b}</td>
            <td style="text-align:center;font-weight:700;">${items.length}</td>
            <td style="text-align:center;font-weight:800;">${pts}</td>
          </tr>
        `;
      }).join('');
      const grandG = list.filter(x => x.prize === 'Gold').length;
      const grandS = list.filter(x => x.prize === 'Silver').length;
      const grandB = list.filter(x => x.prize === 'Bronze').length;
      const grandPts = list.reduce((acc, x) => acc + (Number(x.points) || 0), 0);
      const compTallyHtml = `
        <div class="print-page" style="page-break-before: always;">
          <div class="hdr">
            ${logoSrc ? `<img src="${escapeCompHtml(logoSrc)}" alt="Logo">` : ''}
            <div style="flex:1;">
              <h1>SUCCESS SCHOOL INDI — COMPETITION-WISE MEDAL TALLY SUMMARY</h1>
              <p>Filter: ${escapeCompHtml(catF)} | All Competitions Summary</p>
            </div>
            <div class="cls-pill">Medal Tally</div>
          </div>
          <table>
            <thead>
              <tr>
                <th style="text-align:center;width:36px;">No.</th>
                <th>Competition</th>
                <th style="text-align:center;">🥇 Gold</th>
                <th style="text-align:center;">🥈 Silver</th>
                <th style="text-align:center;">🥉 Bronze</th>
                <th style="text-align:center;">Total Medals</th>
                <th style="text-align:center;">Total Points</th>
              </tr>
            </thead>
            <tbody>
              ${tallyRows}
              <tr style="background:#eff6ff;font-weight:800;">
                <td colspan="2" style="text-align:right;">GRAND TOTAL</td>
                <td style="text-align:center;">${grandG}</td>
                <td style="text-align:center;">${grandS}</td>
                <td style="text-align:center;">${grandB}</td>
                <td style="text-align:center;">${list.length}</td>
                <td style="text-align:center;">${grandPts}</td>
              </tr>
            </tbody>
          </table>
          <div class="stamp">Generated on ${escapeCompHtml(generatedIst)} IST</div>
        </div>
      `;
      sectionsHtml = compSections + compTallyHtml;
    } else {
      sectionsHtml = buildSectionHtml(list, sortedComps[0] || clsF, true, true, 'Competition');
    }
  } else if (printMode === 'classwise' && distinctClasses.size > 1) {
    // Separate each class with its own header and duplex-friendly page count
    const byClass = new Map();
    list.forEach(a => {
      const cName = a.className || 'Unassigned';
      if (!byClass.has(cName)) byClass.set(cName, []);
      byClass.get(cName).push(a);
    });
    const sortedClasses = Array.from(byClass.keys()).sort((a, b) => {
      const diff = getCompClassRank(a) - getCompClassRank(b);
      return diff !== 0 ? diff : a.localeCompare(b);
    });
    const classSections = sortedClasses.map((cName, i) => buildSectionHtml(byClass.get(cName), cName, i === 0)).join('');
    const tallyRows = sortedClasses.map((cName, idx) => {
      const items = byClass.get(cName) || [];
      const g = items.filter(x => x.prize === 'Gold').length;
      const s = items.filter(x => x.prize === 'Silver').length;
      const b = items.filter(x => x.prize === 'Bronze').length;
      const pts = items.reduce((acc, x) => acc + (Number(x.points) || 0), 0);
      return `
        <tr>
          <td style="text-align:center;">${idx + 1}</td>
          <td style="font-weight:700;">${escapeCompHtml(cName)}</td>
          <td style="text-align:center;">${g}</td>
          <td style="text-align:center;">${s}</td>
          <td style="text-align:center;">${b}</td>
          <td style="text-align:center;font-weight:700;">${items.length}</td>
          <td style="text-align:center;font-weight:800;">${pts}</td>
        </tr>
      `;
    }).join('');
    const grandG = list.filter(x => x.prize === 'Gold').length;
    const grandS = list.filter(x => x.prize === 'Silver').length;
    const grandB = list.filter(x => x.prize === 'Bronze').length;
    const grandPts = list.reduce((acc, x) => acc + (Number(x.points) || 0), 0);
    const overallTallyHtml = `
      <div class="print-page" style="page-break-before: always;">
        <div class="hdr">
          ${logoSrc ? `<img src="${escapeCompHtml(logoSrc)}" alt="Logo">` : ''}
          <div style="flex:1;">
            <h1>SUCCESS SCHOOL INDI — CLASS-WISE MEDAL TALLY SUMMARY</h1>
            <p>Filter: ${escapeCompHtml(catF)} | All Classes Summary</p>
          </div>
          <div class="cls-pill">Medal Tally</div>
        </div>
        <table>
          <thead>
            <tr>
              <th style="text-align:center;width:36px;">No.</th>
              <th>Class</th>
              <th style="text-align:center;">🥇 Gold</th>
              <th style="text-align:center;">🥈 Silver</th>
              <th style="text-align:center;">🥉 Bronze</th>
              <th style="text-align:center;">Total Medals</th>
              <th style="text-align:center;">Total Points</th>
            </tr>
          </thead>
          <tbody>
            ${tallyRows}
            <tr style="background:#eff6ff;font-weight:800;">
              <td colspan="2" style="text-align:right;">GRAND TOTAL</td>
              <td style="text-align:center;">${grandG}</td>
              <td style="text-align:center;">${grandS}</td>
              <td style="text-align:center;">${grandB}</td>
              <td style="text-align:center;">${list.length}</td>
              <td style="text-align:center;">${grandPts}</td>
            </tr>
          </tbody>
        </table>
        <div class="stamp">Generated on ${escapeCompHtml(generatedIst)} IST</div>
      </div>
    `;
    sectionsHtml = classSections + overallTallyHtml;
  } else {
    sectionsHtml = buildSectionHtml(list, clsF, true, printMode === 'combined' && distinctClasses.size > 1);
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Competition Achievements Report</title>
<style>
  @page { size: A4 portrait; margin: 11mm; }
  body { margin: 0; font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .top-accent { height: 4px; background: linear-gradient(90deg, #1e3a8a, #3b82f6, #7c3aed); border-radius: 3px; margin-bottom: 8px; }
  .hdr { display: flex; align-items: center; gap: 14px; border-bottom: 2.5px solid #cbd5e1; padding-bottom: 10px; margin-bottom: 10px; }
  .hdr img { width: 56px; height: 56px; object-fit: contain; border-radius: 8px; background: #fff; }
  .hdr h1 { margin: 0; font-size: 18px; font-weight: 800; color: #1e3a8a; letter-spacing: 0.3px; }
  .hdr .sub { margin: 3px 0 0; font-size: 11.5px; color: #475569; font-weight: 700; }
  .cls-pill { background: linear-gradient(135deg, #1e3a8a, #2563eb); color: #ffffff; padding: 7px 18px; border-radius: 999px; font-size: 15px; font-weight: 800; white-space: nowrap; box-shadow: 0 2px 6px rgba(30,58,138,0.22); }
  .meta { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
  .m-pill { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 3px 8px; font-size: 10.5px; font-weight: 700; color: #334155; }
  .m-gold { background: #fefce8; border-color: #fde047; color: #854d0e; }
  .m-silver { background: #f8fafc; border-color: #cbd5e1; color: #334155; }
  .m-bronze { background: #fff7ed; border-color: #fdba74; color: #9a3412; }
  .m-pts { background: #eff6ff; border-color: #93c5fd; color: #1e3a8a; }
  .medal-cards-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-top: 12px; }
  .medal-card { border-radius: 10px; padding: 10px 8px; text-align: center; border: 1px solid #cbd5e1; }
  .mc-gold { background: #fef9c3; border-color: #fde047; color: #854d0e; }
  .mc-silver { background: #f1f5f9; border-color: #cbd5e1; color: #334155; }
  .mc-bronze { background: #ffedd5; border-color: #fdba74; color: #c2410c; }
  .mc-icon { font-size: 16px; line-height: 1.2; }
  .mc-num { font-size: 22px; font-weight: 800; line-height: 1.15; margin: 2px 0; }
  .mc-lbl { font-size: 11px; font-weight: 700; color: #334155; }
  .medal-totals-line { text-align: center; font-size: 10.5px; color: #475569; margin-top: 6px; font-weight: 600; }
  .sig-row { display: flex; justify-content: space-between; align-items: flex-end; gap: 40px; margin-top: 26px; padding: 0 14px; }
  .sig-box { width: 190px; text-align: center; }
  .sig-line { border-top: 1.5px solid #334155; margin-bottom: 4px; }
  .sig-lbl { font-size: 10.5px; font-weight: 700; color: #1e293b; }
  .p-badge { display: inline-block; padding: 1px 6px; border-radius: 999px; font-size: 10px; font-weight: 800; }
  .p-gold { background: #fef08a; color: #854d0e; }
  .p-silver { background: #e2e8f0; color: #334155; }
  .p-bronze { background: #fed7aa; color: #9a3412; }
  table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
  th { background: #1e3a8a; color: #fff; text-align: left; padding: 5px 6px; border: 1px solid #1e3a8a; font-weight: 700; }
  td { padding: 3.5px 6px; border: 1px solid #e2e8f0; }
  tr:nth-child(even) { background: #f8fafc; }
  .stamp { margin-top: 8px; text-align: right; font-size: 9.5px; color: #64748b; }
</style>
</head>
<body>${sectionsHtml}</body>
</html>`;

  const oldFrame = document.getElementById('compRecordsPrintFrame');
  if (oldFrame) oldFrame.remove();
  const iframe = document.createElement('iframe');
  iframe.id = 'compRecordsPrintFrame';
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow ? iframe.contentWindow.document : iframe.contentDocument;
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } catch (_) {}
  }, 250);
}

function buildCompEntrySheetPageHtml(cls, sec, cat, eventType, compName, dateVal, venue, maxSlots, logoSrc, generatedIst) {
  const students = getCompStudentsForClass(cls);
  if (!students || students.length === 0) return '';

  const allAch = Array.isArray(compData.achievements) ? compData.achievements : [];
  const eligible = students
    .map((st, idx) => {
      const existingCount = allAch.filter(a =>
        String(a.className || '').toLowerCase() === cls.toLowerCase() &&
        String(a.studentName || '').toLowerCase() === String(st.name || '').toLowerCase() &&
        String(a.category || '') === cat &&
        (String(a.eventType || 'Individual') === eventType)
      ).length;
      const slotsLeft = Math.max(0, maxSlots - existingCount);
      return { st, idx, existingCount, slotsLeft };
    })
    .filter(r => r.slotsLeft > 0);

  if (eligible.length === 0) return '';

  const catBg = cat === 'Sports' ? '#dcfce7' : '#f3e8ff';
  const catBorder = cat === 'Sports' ? '#16a34a' : '#9333ea';
  const catColor = cat === 'Sports' ? '#166534' : '#6b21a8';

  const rowsHtml = eligible.map((r, i) => `
    <tr>
      <td style="text-align:center;font-weight:700;">${i + 1}</td>
      <td style="text-align:center;">${escapeCompHtml(r.st.rollNo || String(r.idx + 1))}</td>
      <td style="font-weight:700;">${escapeCompHtml(r.st.name || '')}</td>
      <td style="text-align:center;">${escapeCompHtml(sec === 'All' ? (r.st.section || 'A') : sec)}</td>
      <td style="text-align:center;font-weight:700;color:#15803d;">${r.slotsLeft}/${maxSlots}</td>
      <td>&nbsp;</td>
      <td style="white-space:nowrap;font-size:11px;text-align:center;">&#9744; 1st &nbsp;&nbsp; &#9744; 2nd &nbsp;&nbsp; &#9744; 3rd</td>
    </tr>
  `).join('');

  return `
    <div class="entry-sheet-page">
      <div class="hdr">
        ${logoSrc ? `<img src="${escapeCompHtml(logoSrc)}" alt="Logo">` : ''}
        <div>
          <h1>SUCCESS SCHOOL INDI — COMPETITION ENTRY SHEET</h1>
          <p>Eligible Students List for Performance &amp; Position Recording (Quota-Full Students Excluded)</p>
        </div>
      </div>
      <div class="hero-meta">
        <div class="hero-box" style="background:#eff6ff;border-color:#2563eb;">
          <div class="hero-lbl" style="color:#1d4ed8;">Class / Section</div>
          <div class="hero-val" style="color:#1e3a8a;">${escapeCompHtml(cls)} (${escapeCompHtml(sec)})</div>
        </div>
        <div class="hero-box" style="background:${catBg};border-color:${catBorder};">
          <div class="hero-lbl" style="color:${catColor};">Category</div>
          <div class="hero-val" style="color:${catColor};">${escapeCompHtml(cat)} (${escapeCompHtml(eventType)})</div>
        </div>
        <div class="hero-box" style="background:#fef9c3;border-color:#ca8a04;">
          <div class="hero-lbl" style="color:#854d0e;">Competition</div>
          <div class="hero-val" style="color:#713f12;">${escapeCompHtml(compName)}</div>
        </div>
      </div>
      <div class="meta">
        <div><strong>Date:</strong> ${escapeCompHtml(formatCompDateDdMmYyyy(dateVal))}</div>
        <div><strong>Venue:</strong> ${escapeCompHtml(venue)}</div>
        <div><strong>Eligible:</strong> ${eligible.length} / ${students.length} (Max ${maxSlots} slots)</div>
      </div>
      <div style="font-size:10.5px;font-weight:700;color:#334155;background:#fefce8;border:1px solid #fde047;border-radius:5px;padding:5px 10px;margin-bottom:8px;">
        Position Key: &nbsp; 🥇 1st = Gold (5 pts) &nbsp;|&nbsp; 🥈 2nd = Silver (3 pts) &nbsp;|&nbsp; 🥉 3rd = Bronze (1 pt)
      </div>
      <table>
        <thead>
          <tr>
            <th style="width:28px;text-align:center;">S.No</th>
            <th style="width:36px;text-align:center;">Roll</th>
            <th style="min-width:135px;">Student Name</th>
            <th style="width:30px;text-align:center;">Sec</th>
            <th style="width:42px;text-align:center;">Slots</th>
            <th style="width:245px;">Performance / Remarks</th>
            <th style="width:135px;text-align:center;">Position / Prize</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <div class="sigs">
        <div class="sig-line">Judge / Teacher Signature</div>
        <div class="sig-line">Principal Signature</div>
      </div>
      <div class="stamp">Generated on ${escapeCompHtml(generatedIst)} IST</div>
    </div>
  `;
}

function toggleCompPrintClassesPicker() {
  const box = document.getElementById('compPrintClassesPicker');
  const wrap = document.getElementById('compPrintClassesCheckboxes');
  if (!box || !wrap) return;
  const isOpen = box.style.display !== 'none';
  if (isOpen) {
    box.style.display = 'none';
    return;
  }
  const classes = Array.isArray(compData.classes) ? compData.classes : [];
  const activeCls = document.getElementById('compEntryClass')?.value || '';
  wrap.innerHTML = classes.map(c => {
    const count = getCompStudentsForClass(c).length;
    const checked = c === activeCls ? 'checked' : '';
    return `
      <label style="display:inline-flex;align-items:center;gap:5px;padding:5px 10px;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;font-size:0.76rem;font-weight:700;cursor:pointer;">
        <input type="checkbox" class="comp-print-cls-cb" value="${escapeCompHtml(c)}" ${checked} style="width:auto!important;height:auto!important;margin:0!important;accent-color:#0f766e;">
        <span>${escapeCompHtml(c)}</span>
        <span style="font-size:0.68rem;color:#64748b;">(${count})</span>
      </label>
    `;
  }).join('');
  box.style.display = 'block';
}

function toggleAllCompPrintClasses(checked) {
  document.querySelectorAll('.comp-print-cls-cb').forEach(cb => { cb.checked = !!checked; });
}

function printSelectedCompClassesPdf() {
  const selected = Array.from(document.querySelectorAll('.comp-print-cls-cb:checked')).map(cb => cb.value).filter(Boolean);
  if (selected.length === 0) {
    if (typeof showStatus === 'function') showStatus('Please select at least one class to print.', 'warning');
    return;
  }
  printCompEntrySheetPdf(selected);
}

function printCompEntrySheetPdf(allClasses = false) {
  const cls = document.getElementById('compEntryClass')?.value || '';
  const sec = document.getElementById('compEntrySection')?.value || 'A';
  const cat = document.getElementById('compEntryCategory')?.value === 'Sports' ? 'Sports' : 'Cultural';
  const eventType = document.getElementById('compEntryEventType')?.value === 'Group' ? 'Group' : 'Individual';
  const subCat = document.getElementById('compEntrySubCategory')?.value || '';
  const compName = (document.getElementById('compEntryName')?.value || '').trim() || subCat || 'Competition';
  const dateVal = document.getElementById('compEntryDate')?.value || '';
  const venue = (document.getElementById('compEntryVenue')?.value || '').trim() || 'School Campus';
  const maxSlots = getCompMaxSlots(cat, eventType);

  const logoEl = document.getElementById('appLogoAdminImg') || document.getElementById('school-logo');
  const logoSrc = (logoEl && logoEl.src) || '';
  const generatedIst = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true
  });

  const isMulti = Array.isArray(allClasses) || allClasses === true;
  const targetClasses = Array.isArray(allClasses)
    ? allClasses
    : (allClasses ? (Array.isArray(compData.classes) ? compData.classes : []) : [cls]);

  const pages = targetClasses
    .map(c => buildCompEntrySheetPageHtml(c, sec, cat, eventType, compName, dateVal, venue, maxSlots, logoSrc, generatedIst))
    .filter(Boolean);

  if (pages.length === 0) {
    if (typeof showStatus === 'function') {
      showStatus(isMulti ? `No eligible students found in the selected classes for ${cat}.` : `No eligible students found in ${cls} for ${cat}.`, 'warning');
    }
    return;
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Competition Entry Sheet - ${isMulti ? 'Selected Classes' : escapeCompHtml(cls)} (${escapeCompHtml(cat)})</title>
<style>
  @page { size: A4 portrait; margin: 11mm; }
  body { margin: 0; font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .entry-sheet-page { page-break-after: always; }
  .entry-sheet-page:last-child { page-break-after: auto; }
  .hdr { display: flex; align-items: center; gap: 12px; border-bottom: 2px solid #15803d; padding-bottom: 8px; margin-bottom: 10px; }
  .hdr img { width: 50px; height: 50px; object-fit: contain; }
  .hdr h1 { margin: 0; font-size: 17px; color: #15803d; }
  .hdr p { margin: 2px 0 0; font-size: 11px; color: #475569; font-weight: 600; }
  .hero-meta { display: grid; grid-template-columns: 1fr 1fr 1.4fr; gap: 8px; margin-bottom: 8px; }
  .hero-box { border-radius: 7px; padding: 7px 10px; border: 2px solid #cbd5e1; background: #f8fafc; }
  .hero-lbl { font-size: 9px; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 800; color: #475569; margin-bottom: 2px; }
  .hero-val { font-size: 14px; font-weight: 900; color: #0f172a; }
  .meta { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px 12px; font-size: 11px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 10px; margin-bottom: 10px; }
  table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
  th { background: #15803d; color: #fff; text-align: left; padding: 8px 7px; border: 1px solid #15803d; }
  td { padding: 10px 7px; border: 1px solid #94a3b8; height: 28px; vertical-align: middle; }
  tr:nth-child(even) { background: #f8fafc; }
  .sigs { display: flex; justify-content: space-between; margin-top: 28px; font-size: 11px; font-weight: 700; color: #334155; }
  .sig-line { border-top: 1px solid #64748b; width: 180px; text-align: center; padding-top: 4px; }
  .stamp { margin-top: 10px; font-size: 10px; color: #64748b; text-align: right; }
</style>
</head>
<body>${pages.join('')}</body>
</html>`;

  const oldFrame = document.getElementById('compEntrySheetPrintFrame');
  if (oldFrame) oldFrame.remove();
  const iframe = document.createElement('iframe');
  iframe.id = 'compEntrySheetPrintFrame';
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow ? iframe.contentWindow.document : iframe.contentDocument;
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } catch (_) {}
  }, 250);
}
