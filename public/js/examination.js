/* ==========================================================================
   EXAMINATION MANAGEMENT (CREATE, EXISTING, HISTORY, TIMETABLE)
   ========================================================================== */

let exData = null;
let exActiveView = 'create';
let exQuestionStructure = [{ type: 'MCQ', count: 5, marksEach: 1 }];

const QUESTION_TYPES = [
  'Activity Based', 'Addition', 'Backward Counting', 'Case Study',
  'Complete the Pattern', 'Complete the Table', 'Convert Kg to Gram',
  'Convert Km to Metre', 'Convert Litre to Millilitre',
  'Convert Rupees to Paisa and Paisa to Rupees', 'Count the Money',
  'Division', 'Draw 2D and 3D Shapes', 'Draw Diagram', 'Diagram / Map', 'Essay',
  'Essay / Paragraph', 'Expand the Number', 'Fill in the Blanks',
  'Fill in the Boxes with Correct Symbol (<, =, >)',
  'Find the Place Value and Face Value', 'Find the Unit Place and Tens Place',
  'Forward Counting', 'Give Examples of the Given Objects', 'Label Diagram',
  'Long Answer', 'Map Work', 'Match the Following', 'MCQ', 'Multiplication',
  'One Word Answer', 'One Word / Sentence', 'Oral Questions', 'Oral / Practical',
  'Picture Identification', 'Practical',
  'Read the Clock and Say the Time', 'Reasoning', 'Short Answer',
  'Solve the Word Problem', 'Subtraction', 'True / False', 'Very Short Answer',
  'Write in Short Form', 'Write the Number Name', 'Write the Tables',
  'Writing Descriptive', 'Other'
];

function customQuestionSubjectMatches(savedSub, currentSub) {
  const a = String(savedSub || '').trim().toLowerCase();
  const b = String(currentSub || '').trim().toLowerCase();
  if (!a || a === 'all' || !b) return true;
  if (a === b) return true;
  const families = ['math', 'social', 'english', 'kannada', 'hindi', 'computer'];
  for (const fam of families) {
    if (a.includes(fam) && b.includes(fam)) return true;
  }
  if ((a.includes('science') || a.includes('evs')) && (b.includes('science') || b.includes('evs'))) return true;
  if ((a.includes('gk') || a.includes('g.k')) && (b.includes('gk') || b.includes('g.k'))) return true;
  return false;
}

function mergeCustomQuestionTypes(baseList, subject) {
  const customRows = (exData && Array.isArray(exData.customQuestionTypes)) ? exData.customQuestionTypes : [];
  const matching = customRows
    .filter(c => c.questionType && customQuestionSubjectMatches(c.subject, subject))
    .map(c => c.questionType.trim());
  if (matching.length === 0) return baseList;

  const withoutOther = baseList.filter(t => t !== 'Other');
  const seen = new Set(withoutOther.map(t => t.toLowerCase()));
  matching.forEach(qt => {
    if (!seen.has(qt.toLowerCase())) {
      seen.add(qt.toLowerCase());
      withoutOther.push(qt);
    }
  });
  withoutOther.push('Other');
  return withoutOther;
}

function getQuestionTypesForSubject(subject) {
  const s = String(subject || '').trim().toLowerCase();
  if (!s) return mergeCustomQuestionTypes(QUESTION_TYPES, '');

  const common = [
    'MCQ', 'Fill in the Blanks', 'True / False', 'Match the Following',
    'One Word Answer', 'One Word / Sentence', 'Very Short Answer',
    'Short Answer', 'Long Answer', 'Oral Questions', 'Oral / Practical',
    'Picture Identification', 'Activity Based', 'Case Study',
    'Reasoning', 'Other'
  ];

  let list = QUESTION_TYPES;
  if (s.includes('math')) {
    list = [
      'Addition', 'Subtraction', 'Multiplication', 'Division',
      'Backward Counting', 'Forward Counting', 'Complete the Pattern',
      'Complete the Table', 'Convert Kg to Gram', 'Convert Km to Metre',
      'Convert Litre to Millilitre', 'Convert Rupees to Paisa and Paisa to Rupees',
      'Count the Money', 'Draw 2D and 3D Shapes', 'Expand the Number',
      'Fill in the Boxes with Correct Symbol (<, =, >)',
      'Find the Place Value and Face Value', 'Find the Unit Place and Tens Place',
      'Read the Clock and Say the Time', 'Solve the Word Problem',
      'Write in Short Form', 'Write the Number Name', 'Write the Tables',
      ...common
    ];
  } else if (s.includes('science') || s.includes('evs')) {
    list = [
      'Draw Diagram', 'Label Diagram', 'Diagram / Map', 'Give Examples of the Given Objects',
      'Practical', ...common
    ];
  } else if (s.includes('social')) {
    list = [
      'Map Work', 'Draw Diagram', 'Label Diagram', 'Diagram / Map', 'Essay',
      'Essay / Paragraph', 'Give Examples of the Given Objects', ...common
    ];
  } else if (s.includes('english') || s.includes('kannada') || s.includes('hindi')) {
    list = [
      'Essay', 'Essay / Paragraph', 'Writing Descriptive', 'Give Examples of the Given Objects',
      ...common
    ];
  } else if (s.includes('computer') || s.includes('gk') || s.includes('g.k')) {
    list = [
      'Practical', 'Draw Diagram', 'Label Diagram',
      'Give Examples of the Given Objects', ...common
    ];
  }

  return mergeCustomQuestionTypes(list, subject);
}

function escapeExHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getTodayExIstIso() {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  } catch (e) {
    return new Date().toISOString().slice(0, 10);
  }
}

function isExamDateLocked(dateStr) {
  const s = String(dateStr || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return s < getTodayExIstIso();
}

function formatExDateDMY(dateStr) {
  const s = String(dateStr || '').trim();
  if (!s) return '';
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) return `${dmy[1].padStart(2, '0')}/${dmy[2].padStart(2, '0')}/${dmy[3]}`;
  return s;
}

function initializeExaminationTab() {
  renderExamQuestionRows();
  updateExamSummaryCard();
  if (!exData) {
    loadExaminationData();
  }
}

function switchExaminationView(view) {
  exActiveView = view || 'create';
  const views = {
    create: 'exViewCreate',
    existing: 'exViewExisting',
    history: 'exViewHistory',
    timetable: 'exViewTimetable',
    papers: 'exViewPapers',
    generator: 'exViewGenerator',
    worksheets: 'exViewWorksheets',
    send: 'exViewSend'
  };
  Object.keys(views).forEach(k => {
    const el = document.getElementById(views[k]);
    if (el) el.style.display = k === exActiveView ? 'block' : 'none';
  });

  const btns = {
    create: 'exBtnCreate',
    existing: 'exBtnExisting',
    history: 'exBtnHistory',
    timetable: 'exBtnTimetable',
    papers: 'exBtnPapers',
    generator: 'exBtnGenerator',
    worksheets: 'exBtnWorksheets',
    send: 'exClassTeacherNavBtn'
  };
  Object.keys(btns).forEach(k => {
    const b = document.getElementById(btns[k]);
    if (b) b.classList.toggle('active', k === exActiveView);
  });

  try {
    if (exActiveView === 'existing') renderExistingExamPatterns();
    if (exActiveView === 'history') renderExamHistory();
    if (exActiveView === 'timetable') renderExamTimetable();
    if (exActiveView === 'papers') renderExamQuestionPapers();
    if (exActiveView === 'generator' && typeof initQuestionPaperGenerator === 'function') initQuestionPaperGenerator();
    if (exActiveView === 'worksheets' && typeof initWorksheetsTab === 'function') initWorksheetsTab();
    if (exActiveView === 'send') loadConsolidatedExamination();
  } catch (err) {
    console.error('switchExaminationView render error:', err);
  }
}

window.switchExaminationView = switchExaminationView;

document.addEventListener('click', (ev) => {
  const btn = ev.target && ev.target.closest ? ev.target.closest('#examinationSubNav .ex-tab-button') : null;
  if (!btn) return;
  const tab = btn.getAttribute('data-ex-tab');
  if (tab) {
    switchExaminationView(tab);
  }
});

async function loadExaminationData(isManualRefresh = false) {
  const btn = document.getElementById('exRefreshBtn');
  if (btn && isManualRefresh) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Refreshing...';
  }
  try {
    const res = await apiCall(`/api/examination?_t=${Date.now()}`);
    if (!res || res.status !== 'success') {
      showStatus((res && res.message) || 'Failed to load examination data.', 'error');
      return;
    }
    exData = res;
    populateExamDropdowns();
    renderExistingExamPatterns();
    renderExamHistory();
    renderExamTimetable();
    renderExamQuestionPapers();
    if (typeof renderQpgSavedList === 'function') renderQpgSavedList();
    if (exActiveView === 'generator' && typeof initQuestionPaperGenerator === 'function') {
      initQuestionPaperGenerator();
    }
    if (exActiveView === 'send') loadConsolidatedExamination();
    if (isManualRefresh) showStatus('Examination data refreshed!', 'success');
  } catch (err) {
    showStatus('Error loading examination data.', 'error');
  } finally {
    if (btn && isManualRefresh) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-sync-alt"></i> Refresh';
    }
  }
}

function populateExamDropdowns() {
  if (!exData) return;

  const fillSelect = (id, list, placeholder, defaultVal) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const prev = sel.value;
    sel.innerHTML = `<option value="">${escapeExHtml(placeholder)}</option>` +
      (list || []).map(v => `<option value="${escapeExHtml(v)}">${escapeExHtml(v)}</option>`).join('');
    if (prev && (list || []).includes(prev)) {
      sel.value = prev;
    } else if (defaultVal && (list || []).includes(defaultVal)) {
      sel.value = defaultVal;
    }
  };

  const getLatestExamName = (data) => {
    const names = (data && data.examNames) || [];
    if (names.length === 0) return '';
    let bestName = '';
    let bestDate = '';
    (data.examTimetable || []).forEach(t => {
      if (!t || !t.examName) return;
      (t.slots || []).forEach(s => {
        if (s && s.date && (!bestDate || s.date > bestDate)) {
          bestDate = s.date;
          bestName = t.examName;
        }
      });
    });
    if (bestName && names.includes(bestName)) return bestName;
    return names[names.length - 1] || '';
  };
  const latestExam = getLatestExamName(exData);

  fillSelect('exExamName', exData.examNames, 'Select Exam', latestExam);
  fillSelect('exClassName', exData.classes, 'Select Class', '');
  fillSelect('exSubject', exData.subjects, 'Select Subject', '');
  fillSelect('exTeacher', exData.teachers, 'Select Teacher', exData.teacherName || '');
  const teacherEl = document.getElementById('exTeacher');
  if (teacherEl) {
    teacherEl.disabled = !exData.isAdmin && !!exData.teacherName;
  }

  fillSelect('exFilterExam', exData.examNames, 'All Exams', '');
  fillSelect('exFilterClass', exData.classes, 'All Classes', '');
  fillSelect('exTtFilterExam', exData.examNames, 'All Exams', latestExam);
  const ttClassList = exData.isAdmin
    ? (exData.classes || [])
    : ((exData.isClassTeacher && exData.classTeacherOf && exData.classTeacherOf.length > 0) ? exData.classTeacherOf : (exData.classes || []));
  if (!exData.isAdmin && exData.isClassTeacher && ttClassList.length > 0) {
    fillSelect('exTtFilterClass', ttClassList, ttClassList.length > 1 ? 'All My Classes' : '', ttClassList[0] || '');
  } else {
    fillSelect('exTtFilterClass', ttClassList, 'All Classes', '');
  }
  const ttClsEl = document.getElementById('exTtFilterClass');
  if (ttClsEl) {
    ttClsEl.disabled = !exData.isAdmin && exData.isClassTeacher && ttClassList.length === 1;
  }
  const ttAddBtn = document.getElementById('exTtAddBtn');
  if (ttAddBtn) {
    ttAddBtn.style.display = (exData.isAdmin || (exData.isClassTeacher && exData.classTeacherOf && exData.classTeacherOf.length > 0)) ? '' : 'none';
  }
  fillSelect('exPaperFilterExam', exData.examNames, 'All Exams', latestExam);
  fillSelect('exPaperFilterClass', exData.classes, 'All Classes', '');

  const ctBtn = document.getElementById('exClassTeacherNavBtn');
  if (ctBtn) {
    ctBtn.style.display = (exData.isClassTeacher || exData.isAdmin) ? '' : 'none';
  }
  fillSelect('exSendExam', exData.examNames, 'Select Exam', latestExam);
  const sendClassList = exData.isAdmin
    ? (exData.classes || [])
    : ((exData.classTeacherOf && exData.classTeacherOf.length > 0) ? exData.classTeacherOf : (exData.classes || []));
  fillSelect('exSendClass', sendClassList, 'Select Class', sendClassList[0] || '');
  const sendClsEl = document.getElementById('exSendClass');
  if (sendClsEl) {
    sendClsEl.disabled = !exData.isAdmin && sendClassList.length === 1;
  }

  onExamTeacherChanged();
}

function onExamTeacherChanged() {
  if (!exData) {
    updateExamSummaryCard();
    return;
  }
  const teacher = (document.getElementById('exTeacher') || {}).value || '';
  const assign = teacher && exData.teacherAssignments ? exData.teacherAssignments[teacher] : null;

  const classSel = document.getElementById('exClassName');
  if (classSel) {
    const prevCls = classSel.value;
    const clsList = (assign && assign.classes && assign.classes.length > 0)
      ? assign.classes
      : (exData.classes || []);
    classSel.innerHTML = '<option value="">Select Class</option>' +
      clsList.map(c => `<option value="${escapeExHtml(c)}">${escapeExHtml(c)}</option>`).join('');
    if (prevCls && clsList.includes(prevCls)) {
      classSel.value = prevCls;
    } else if (clsList.length === 1) {
      classSel.value = clsList[0];
    }
  }

  onExamSelectionChanged();
}

const EX_DURATION_TO_MARKS = {
  '15 Minutes': '10',
  '30 Minutes': '15',
  '45 Minutes': '20',
  '1 Hour': '25',
  '1 Hour 30 Minutes': '30',
  '2 Hours': '40',
  '2 Hours 30 Minutes': '50',
  '3 Hours': '60'
};

const EX_MARKS_TO_DURATION = {
  '10': '15 Minutes',
  '15': '30 Minutes',
  '20': '45 Minutes',
  '25': '1 Hour',
  '30': '1 Hour 30 Minutes',
  '40': '2 Hours',
  '50': '2 Hours 30 Minutes',
  '60': '3 Hours'
};

function isPrePrimaryClass(cls) {
  const c = String(cls || '').toLowerCase();
  return c.includes('nursery') || c.includes('lkg') || c.includes('ukg');
}

function onExamDurationChanged() {
  const dur = (document.getElementById('exDuration') || {}).value || '';
  const marksEl = document.getElementById('exMaxMarks');
  if (dur && EX_DURATION_TO_MARKS[dur] && marksEl) {
    marksEl.value = EX_DURATION_TO_MARKS[dur];
  }
  updateExamMarksSplitHint();
  updateExamSummaryCard();
}

function onExamMaxMarksChanged() {
  const marks = (document.getElementById('exMaxMarks') || {}).value || '';
  const durEl = document.getElementById('exDuration');
  if (marks && EX_MARKS_TO_DURATION[marks] && durEl) {
    durEl.value = EX_MARKS_TO_DURATION[marks];
  }
  updateExamMarksSplitHint();
  updateExamSummaryCard();
}

function updateExamMarksSplitHint() {
  const hint = document.getElementById('exMarksSplitHint');
  if (!hint) return;
  const examName = ((document.getElementById('exExamName') || {}).value || '').toLowerCase();
  const className = (document.getElementById('exClassName') || {}).value || '';
  const marks = (document.getElementById('exMaxMarks') || {}).value || '';
  const isFA = examName.includes('formative') || /\bfa\b/.test(examName);

  if (isFA && marks === '25') {
    const pre = isPrePrimaryClass(className);
    hint.textContent = pre
      ? 'Pre-Primary FA Split: 15 Written + 10 Oral = 25 Marks'
      : 'Primary FA Split: 20 Written + 5 Oral = 25 Marks';
    hint.style.display = 'block';
  } else {
    hint.style.display = 'none';
  }
}

function applyFaExamDefaultsIfNeeded() {
  const examName = ((document.getElementById('exExamName') || {}).value || '').toLowerCase();
  const className = (document.getElementById('exClassName') || {}).value || '';
  const editId = (document.getElementById('exEditId') || {}).value || '';
  const isFA = examName.includes('formative') || /\bfa\b/.test(examName);
  if (!isFA || editId) {
    updateExamMarksSplitHint();
    return;
  }

  const durEl = document.getElementById('exDuration');
  const marksEl = document.getElementById('exMaxMarks');
  if (durEl) durEl.value = '1 Hour';
  if (marksEl) marksEl.value = '25';
  updateExamMarksSplitHint();

  const isPristine = exQuestionStructure.length === 1 &&
    exQuestionStructure[0].type === 'MCQ' &&
    Number(exQuestionStructure[0].count) === 5 &&
    Number(exQuestionStructure[0].marksEach) === 1;
  if (isPristine || exQuestionStructure.every(r => r.autoFa)) {
    const pre = isPrePrimaryClass(className);
    if (pre) {
      exQuestionStructure = [
        { type: 'MCQ', count: 15, marksEach: 1, autoFa: true },
        { type: 'Oral Questions', count: 10, marksEach: 1, autoFa: true }
      ];
    } else {
      exQuestionStructure = [
        { type: 'MCQ', count: 20, marksEach: 1, autoFa: true },
        { type: 'Oral Questions', count: 5, marksEach: 1, autoFa: true }
      ];
    }
    renderExamQuestionRows();
  }
}

function normalizeExClassKey(cls) {
  return String(cls || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\bstd\b/gi, 'Standard')
    .replace(/\s+[A-Z]$/i, '')
    .trim()
    .toLowerCase();
}

function normalizeExSubjectKey(sub) {
  const s = String(sub || '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (s === 'maths' || s === 'math') return 'mathematics';
  return s;
}

function onExamSelectionChanged() {
  if (!exData) {
    updateExamSummaryCard();
    return;
  }
  const examName = (document.getElementById('exExamName') || {}).value || '';
  const className = (document.getElementById('exClassName') || {}).value || '';
  const teacher = (document.getElementById('exTeacher') || {}).value || '';
  const assign = teacher && exData.teacherAssignments ? exData.teacherAssignments[teacher] : null;
  const clsKey = normalizeExClassKey(className);
  const ttSubjects = (className && exData.classSubjectsMap && exData.classSubjectsMap[clsKey]) ? exData.classSubjectsMap[clsKey] : [];

  let subjectList = [];
  if (!exData.isAdmin && assign && className && assign.subjectsByClass && assign.subjectsByClass[className] && assign.subjectsByClass[className].length > 0) {
    subjectList = assign.subjectsByClass[className];
  } else if (ttSubjects.length > 0) {
    subjectList = ttSubjects;
  } else if (examName && className) {
    const match = (exData.examTimetable || []).find(
      t => t.examName.toLowerCase() === examName.toLowerCase() && normalizeExClassKey(t.className) === clsKey
    );
    if (match && match.slots && match.slots.length > 0) {
      subjectList = Array.from(new Set(match.slots.map(s => s.subject).filter(Boolean)));
    }
  } else if (assign && assign.subjects && assign.subjects.length > 0) {
    subjectList = assign.subjects;
  }
  if (subjectList.length === 0) {
    subjectList = exData.subjects || [];
  }

  const subSel = document.getElementById('exSubject');
  if (subSel) {
    const prevSub = subSel.value;
    subSel.innerHTML = '<option value="">Select Subject</option>' +
      subjectList.map(s => `<option value="${escapeExHtml(s)}">${escapeExHtml(s)}</option>`).join('');
    if (prevSub && subjectList.includes(prevSub)) {
      subSel.value = prevSub;
    } else if (subjectList.length === 1) {
      subSel.value = subjectList[0];
    }
  }
  applyFaExamDefaultsIfNeeded();
  onExamSubjectChanged();
}

function onExamSubjectChanged() {
  if (exData) {
    const examName = (document.getElementById('exExamName') || {}).value || '';
    const className = (document.getElementById('exClassName') || {}).value || '';
    const subject = (document.getElementById('exSubject') || {}).value || '';
    const clsKey = normalizeExClassKey(className);
    const subjKey = normalizeExSubjectKey(subject);

    // Auto-fill Exam Date from Examination Timetable
    if (examName && className && subject) {
      const match = (exData.examTimetable || []).find(
        t => t.examName.toLowerCase() === examName.toLowerCase() && normalizeExClassKey(t.className) === clsKey
      );
      const slot = match && (match.slots || []).find(s => normalizeExSubjectKey(s.subject) === subjKey);
      if (slot && slot.date) {
        const dateEl = document.getElementById('exExamDate');
        if (dateEl) dateEl.value = slot.date;
      }
    }

    // Auto-fill Teacher from TimeTable for this Class + Subject
    if (className && subject && exData.classSubjectTeachers) {
      const ttTeacher = exData.classSubjectTeachers[`${clsKey}|${subjKey}`];
      const teacherEl = document.getElementById('exTeacher');
      if (ttTeacher && teacherEl && !teacherEl.disabled) {
        const opts = Array.from(teacherEl.options || []);
        const normTt = ttTeacher.toLowerCase().replace(/[^a-z0-9]/g, '');
        const foundOpt = opts.find(o => o.value && o.value.toLowerCase().replace(/[^a-z0-9]/g, '') === normTt)
          || opts.find(o => o.value && normTt && (o.value.toLowerCase().includes(ttTeacher.toLowerCase()) || ttTeacher.toLowerCase().includes(o.value.toLowerCase())));
        if (foundOpt) {
          teacherEl.value = foundOpt.value;
        }
      }
    }
  }
  renderExamQuestionRows();
  updateExamSummaryCard();
}

function formatExMarks(val) {
  const num = Number(val) || 0;
  return Number((Math.round(num * 100) / 100).toFixed(2));
}

function renderExamQuestionRows() {
  const container = document.getElementById('exQuestionRows');
  if (!container) return;
  const selectedSubject = (document.getElementById('exSubject') || {}).value || '';
  const baseTypes = getQuestionTypesForSubject(selectedSubject);

  const datalistHtml = `
    <datalist id="exMarksPresets">
      <option value="0.25"></option>
      <option value="0.5"></option>
      <option value="0.75"></option>
      <option value="1"></option>
      <option value="1.25"></option>
      <option value="1.5"></option>
      <option value="1.75"></option>
      <option value="2"></option>
      <option value="2.5"></option>
      <option value="3"></option>
      <option value="4"></option>
      <option value="5"></option>
      <option value="10"></option>
    </datalist>
  `;

  container.innerHTML = datalistHtml + exQuestionStructure.map((row, idx) => {
    const rowTotal = formatExMarks((Number(row.count) || 0) * (Number(row.marksEach) || 0));
    const rowTypes = (row.type && !baseTypes.includes(row.type)) ? [row.type, ...baseTypes] : baseTypes;
    return `
      <div style="display:grid;grid-template-columns:1.5fr 0.7fr 0.8fr 0.6fr 28px;gap:6px;align-items:center;margin-bottom:6px;">
        <select onchange="updateExamQuestionField(${idx}, 'type', this.value)" style="padding:6px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.78rem;">
          ${rowTypes.map(qt => `<option value="${escapeExHtml(qt)}" ${row.type === qt ? 'selected' : ''}>${escapeExHtml(qt)}</option>`).join('')}
          <option value="__add_custom__">+ Add Custom Question...</option>
        </select>
        <input type="number" min="0" step="1" inputmode="numeric" value="${row.count || ''}" placeholder="Qs" onfocus="this.select()" oninput="updateExamQuestionField(${idx}, 'count', this.value)" style="padding:6px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.78rem;text-align:center;">
        <input type="number" min="0" step="0.25" inputmode="decimal" list="exMarksPresets" value="${row.marksEach || ''}" placeholder="Marks" onfocus="this.select()" oninput="updateExamQuestionField(${idx}, 'marksEach', this.value)" style="padding:6px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.78rem;text-align:center;">
        <div id="exRowTotal_${idx}" style="text-align:center;font-weight:700;font-size:0.82rem;color:#0f172a;">${rowTotal}</div>
        <button type="button" class="lc-inline-btn" onclick="removeExamQuestionRow(${idx})" style="width:26px!important;height:26px;border-radius:6px;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;cursor:pointer;padding:0;"><i class="fas fa-times"></i></button>
      </div>
    `;
  }).join('');

  updateExamSummaryCard();
}

function addExamQuestionRow() {
  exQuestionStructure.push({ type: 'Short Answer', count: 2, marksEach: 2 });
  renderExamQuestionRows();
}

function removeExamQuestionRow(idx) {
  exQuestionStructure.splice(idx, 1);
  renderExamQuestionRows();
}

let exPendingCustomQRowIdx = null;

function openCustomQuestionBox(rowIdx = null) {
  exPendingCustomQRowIdx = rowIdx;
  const box = document.getElementById('exCustomQuestionBox');
  const badge = document.getElementById('exCustomQSubjectBadge');
  const input = document.getElementById('exCustomQInput');
  const subject = ((document.getElementById('exSubject') || {}).value || '').trim();
  if (badge) badge.textContent = subject || 'All Subjects';
  if (box) box.style.display = 'block';
  if (input) {
    input.value = '';
    setTimeout(() => input.focus(), 40);
  }
}

function closeCustomQuestionBox() {
  const box = document.getElementById('exCustomQuestionBox');
  if (box) box.style.display = 'none';
  if (exPendingCustomQRowIdx !== null) {
    exPendingCustomQRowIdx = null;
    renderExamQuestionRows();
  }
}

async function saveCustomQuestionType() {
  const input = document.getElementById('exCustomQInput');
  const saveBtn = document.getElementById('exCustomQSaveBtn');
  const questionType = ((input && input.value) || '').replace(/\s+/g, ' ').trim();
  if (!questionType) {
    showStatus('Please enter a custom question type name.', 'error');
    if (input) input.focus();
    return;
  }
  const subject = ((document.getElementById('exSubject') || {}).value || '').trim() || 'All';
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';
  }
  try {
    const res = await apiCall('/api/examination/custom-question-type', 'POST', { subject, questionType });
    if (res && res.status === 'success') {
      if (exData) {
        if (!Array.isArray(exData.customQuestionTypes)) exData.customQuestionTypes = [];
        const exists = exData.customQuestionTypes.some(c =>
          String(c.subject || '').toLowerCase() === subject.toLowerCase() &&
          String(c.questionType || '').toLowerCase() === questionType.toLowerCase()
        );
        if (!exists) {
          exData.customQuestionTypes.push({ subject, questionType });
        }
      }
      if (exPendingCustomQRowIdx !== null && exQuestionStructure[exPendingCustomQRowIdx]) {
        exQuestionStructure[exPendingCustomQRowIdx].type = questionType;
      } else {
        exQuestionStructure.push({ type: questionType, count: 2, marksEach: 1 });
      }
      exPendingCustomQRowIdx = null;
      const box = document.getElementById('exCustomQuestionBox');
      if (box) box.style.display = 'none';
      renderExamQuestionRows();
      showStatus(`Saved "${questionType}" for ${subject} (available in future exams too)!`, 'success');
    } else {
      showStatus((res && res.message) || 'Could not save custom question type.', 'error');
    }
  } catch (err) {
    showStatus('Error saving custom question type.', 'error');
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save & Use';
    }
  }
}

function updateExamQuestionField(idx, field, val) {
  if (!exQuestionStructure[idx]) return;
  if (field === 'type') {
    if (val === '__add_custom__') {
      openCustomQuestionBox(idx);
      return;
    }
    exQuestionStructure[idx].type = val;
  } else {
    exQuestionStructure[idx][field] = parseFloat(val) || 0;
    const row = exQuestionStructure[idx];
    const rowTotalEl = document.getElementById(`exRowTotal_${idx}`);
    if (rowTotalEl) {
      rowTotalEl.textContent = formatExMarks((Number(row.count) || 0) * (Number(row.marksEach) || 0));
    }
  }
  updateExamSummaryCard();
}

function updateExamSummaryCard() {
  const examName = (document.getElementById('exExamName') || {}).value || '-';
  const className = (document.getElementById('exClassName') || {}).value || '-';
  const subject = (document.getElementById('exSubject') || {}).value || '-';
  const maxMarks = formatExMarks(parseFloat((document.getElementById('exMaxMarks') || {}).value) || 0);

  const totalQs = exQuestionStructure.reduce((s, r) => s + (Number(r.count) || 0), 0);
  const totalMarks = formatExMarks(exQuestionStructure.reduce((s, r) => s + ((Number(r.count) || 0) * (Number(r.marksEach) || 0)), 0));
  const remaining = formatExMarks(maxMarks - totalMarks);

  const setText = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.textContent = v;
  };

  setText('exStructTotalQs', totalQs);
  setText('exStructTotalMarks', totalMarks);
  setText('exSumName', examName || '-');
  setText('exSumClass', className || '-');
  setText('exSumSubject', subject || '-');
  setText('exSumMaxMarks', maxMarks);
  setText('exSumQuestions', totalQs);
  setText('exSumTotalMarks', totalMarks);

  const remEl = document.getElementById('exSumRemaining');
  if (remEl) {
    remEl.textContent = remaining;
    remEl.style.color = remaining === 0 && maxMarks > 0 ? '#4ade80' : '#f87171';
  }

  const examDateVal = (document.getElementById('exExamDate') || {}).value || '';
  const saveBtn = document.getElementById('exSaveBtn');
  if (saveBtn) {
    const locked = isExamDateLocked(examDateVal);
    saveBtn.disabled = locked;
    saveBtn.innerHTML = locked
      ? '<i class="fas fa-lock"></i> Exam Date Passed (Locked)'
      : '<i class="fas fa-check-square"></i> Save / Update';
    saveBtn.style.background = locked ? '#64748b' : '#1b5e3f';
  }
}

function formatExamSyllabus(mode) {
  const ta = document.getElementById('exSyllabus');
  if (!ta) return;
  const start = ta.selectionStart || 0;
  const end = ta.selectionEnd || 0;
  const val = ta.value;
  const selected = val.substring(start, end) || 'Topic';

  let replacement = selected;
  if (mode === 'bold') replacement = `*${selected}*`;
  else if (mode === 'italic') replacement = `_${selected}_`;
  else if (mode === 'ol') replacement = selected.split('\n').map((l, i) => `${i + 1}. ${l}`).join('\n');
  else if (mode === 'ul') replacement = selected.split('\n').map(l => `• ${l}`).join('\n');

  ta.value = val.substring(0, start) + replacement + val.substring(end);
  ta.focus();
}

function clearExamPatternForm() {
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  setVal('exEditId', '');
  setVal('exAcademicYear', '2026-27');
  setVal('exExamName', '');
  setVal('exClassName', '');
  setVal('exSection', '');
  setVal('exSubject', '');
  setVal('exExamDate', '');
  setVal('exDuration', '');
  setVal('exMaxMarks', '');
  setVal('exInstructions', '');
  setVal('exSyllabus', '');
  exQuestionStructure = [{ type: 'MCQ', count: 5, marksEach: 1 }];
  renderExamQuestionRows();
}

async function saveExamPatternForm() {
  const payload = {
    id: (document.getElementById('exEditId') || {}).value || '',
    academicYear: (document.getElementById('exAcademicYear') || {}).value || '2026-27',
    examName: (document.getElementById('exExamName') || {}).value || '',
    className: (document.getElementById('exClassName') || {}).value || '',
    section: (document.getElementById('exSection') || {}).value || '',
    subject: (document.getElementById('exSubject') || {}).value || '',
    teacher: (document.getElementById('exTeacher') || {}).value || '',
    examDate: (document.getElementById('exExamDate') || {}).value || '',
    duration: (document.getElementById('exDuration') || {}).value || '',
    maxMarks: parseFloat((document.getElementById('exMaxMarks') || {}).value) || 0,
    instructions: (document.getElementById('exInstructions') || {}).value || '',
    syllabus: (document.getElementById('exSyllabus') || {}).value || '',
    questionStructure: exQuestionStructure
  };

  if (!payload.examName || !payload.className || !payload.subject || payload.maxMarks <= 0) {
    showStatus('Please fill Exam Name, Class, Subject, and Maximum Marks.', 'error');
    return;
  }

  const btn = document.getElementById('exSaveBtn');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';
  }

  try {
    const res = await apiCall('/api/examination/pattern', 'POST', payload);
    if (res && res.status === 'success') {
      showStatus(res.message || 'Examination pattern saved!', 'success');
      clearExamPatternForm();
      await loadExaminationData();
      switchExaminationView('existing');
    } else {
      showStatus((res && res.message) || 'Failed to save examination pattern.', 'error');
    }
  } catch (err) {
    showStatus('Error saving examination pattern.', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-check-square"></i> Save / Update';
    }
  }
}

function buildExamPatternWhatsAppText(p, pdfUrl) {
  const lines = [
    '*SUCCESS SCHOOL INDI*',
    '_Education for Excellence_',
    '▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬',
    `*📝 ${p.examName}*`,
    `*🏫 Class:* ${p.className}${p.section ? ' (' + p.section + ')' : ''}`,
    `*📘 Subject:* ${p.subject}`,
    p.examDate ? `*📅 Date:* ${formatExDateDMY(p.examDate)}` : '',
    p.duration ? `*⏱️ Duration:* ${p.duration}` : '',
    `*🎯 Maximum Marks:* ${p.maxMarks}`,
    '▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬',
    '*📋 Question Paper Pattern:*'
  ].filter(Boolean);

  (p.questionStructure || []).forEach((q, idx) => {
    const tot = formatExMarks((Number(q.count) || 0) * (Number(q.marksEach) || 0));
    lines.push(`${idx + 1}. ${q.type}: ${q.count} × ${formatExMarks(q.marksEach)} = *${tot} Marks*`);
  });

  if (p.syllabus) {
    lines.push('');
    lines.push('*📚 Syllabus:*');
    lines.push(p.syllabus);
  }
  if (p.instructions) {
    lines.push('');
    lines.push('*ℹ️ Instructions:*');
    lines.push(p.instructions);
  }
  if (pdfUrl) {
    lines.push('');
    lines.push(`📎 *Pattern PDF:* ${pdfUrl}`);
  }
  return lines.join('\n');
}

function renderExamPatternCards(list, targetId) {
  const el = document.getElementById(targetId);
  if (!el) return;
  if (!list || list.length === 0) {
    el.innerHTML = '<p style="color:#64748b;">No examination patterns found.</p>';
    return;
  }

  el.innerHTML = list.map(p => {
    const locked = isExamDateLocked(p.examDate);
    return `
    <div class="ex-pattern-card">
      <div class="ex-pattern-head">
        <div>
          <span class="assigned-class-badge" style="background:#fef2f2;color:#7f1d1d;">${escapeExHtml(p.examName)}</span>
          <strong style="margin-left:6px;color:#0f172a;">${escapeExHtml(p.className)}${p.section ? ' (' + escapeExHtml(p.section) + ')' : ''} &bull; ${escapeExHtml(p.subject)}</strong>
          ${locked ? '<span style="margin-left:6px;background:#f1f5f9;color:#475569;padding:2px 8px;border-radius:999px;font-size:0.72rem;font-weight:700;"><i class="fas fa-lock"></i> Locked</span>' : ''}
        </div>
        <span style="font-size:0.8rem;font-weight:700;color:#15803d;">Max Marks: ${p.maxMarks}</span>
      </div>
      <div style="font-size:0.8rem;color:#475569;margin-bottom:8px;">
        👤 ${escapeExHtml(p.teacher || '-')} &bull; 📅 ${escapeExHtml(formatExDateDMY(p.examDate) || '-')} &bull; ⏱️ ${escapeExHtml(p.duration || '-')} &bull; ❓ ${p.totalQuestions || 0} Qs (${p.totalMarks || 0} Marks)
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        ${!locked ? `
          <button type="button" class="btn-secondary lc-inline-btn" style="padding:5px 10px;font-size:0.78rem;" onclick="editExamPattern('${escapeExHtml(p.id)}')">
            <i class="fas fa-edit"></i> Edit
          </button>
        ` : ''}
        <button type="button" class="btn-secondary lc-inline-btn" style="padding:5px 10px;font-size:0.78rem;color:#dc2626;border-color:#fecaca;" onclick="generateAndOpenExamPdf('${escapeExHtml(p.id)}')">
          <i class="fas fa-file-pdf"></i> PDF
        </button>
        <button type="button" class="btn-primary lc-inline-btn" style="padding:5px 10px;font-size:0.78rem;background:#16a34a;" onclick="sendExamPatternWhatsApp('${escapeExHtml(p.id)}')">
          <i class="fab fa-whatsapp"></i> Send WhatsApp
        </button>
        ${!locked ? `
          <button type="button" class="btn-secondary lc-inline-btn" style="padding:5px 10px;font-size:0.78rem;color:#dc2626;" onclick="deleteExamPatternEntry('${escapeExHtml(p.id)}')">
            <i class="fas fa-trash-alt"></i>
          </button>
        ` : ''}
      </div>
    </div>
  `;
  }).join('');
}

function renderExistingExamPatterns() {
  if (!exData) return;
  const fExam = (document.getElementById('exFilterExam') || {}).value || '';
  const fClass = (document.getElementById('exFilterClass') || {}).value || '';
  const filtered = (exData.examPatterns || []).filter(p =>
    (!fExam || p.examName === fExam) &&
    (!fClass || p.className === fClass)
  );
  renderExamPatternCards(filtered, 'exExistingList');
}

function renderExamHistory() {
  if (!exData) return;
  const q = ((document.getElementById('exHistorySearch') || {}).value || '').trim().toLowerCase();
  const filtered = (exData.examPatterns || []).filter(p => {
    if (!q) return true;
    return `${p.examName} ${p.className} ${p.subject} ${p.teacher} ${p.syllabus}`.toLowerCase().includes(q);
  });
  renderExamPatternCards(filtered, 'exHistoryList');
}

function editExamPattern(id) {
  if (!exData) return;
  const p = (exData.examPatterns || []).find(x => x.id === id);
  if (!p) return;

  const setVal = (elId, v) => { const el = document.getElementById(elId); if (el) el.value = v || ''; };
  setVal('exEditId', p.id);
  setVal('exAcademicYear', p.academicYear || '2026-27');
  setVal('exExamName', p.examName);
  setVal('exClassName', p.className);
  setVal('exSection', p.section);
  setVal('exSubject', p.subject);
  setVal('exTeacher', p.teacher);
  setVal('exExamDate', p.examDate);
  setVal('exDuration', p.duration);
  setVal('exMaxMarks', p.maxMarks);
  setVal('exInstructions', p.instructions);
  setVal('exSyllabus', p.syllabus);

  exQuestionStructure = Array.isArray(p.questionStructure) && p.questionStructure.length > 0
    ? p.questionStructure.map(q => ({ ...q }))
    : [{ type: 'MCQ', count: 5, marksEach: 1 }];
  renderExamQuestionRows();
  switchExaminationView('create');
}

async function deleteExamPatternEntry(id) {
  if (!id) return;
  try {
    const res = await apiCall(`/api/examination/pattern/${encodeURIComponent(id)}`, 'DELETE');
    if (res && res.status === 'success') {
      showStatus('Examination pattern deleted.', 'success');
      await loadExaminationData();
    } else {
      showStatus((res && res.message) || 'Failed to delete pattern.', 'error');
    }
  } catch (err) {
    showStatus('Error deleting pattern.', 'error');
  }
}

async function generateAndOpenExamPdf(id) {
  if (!exData) return;
  const p = (exData.examPatterns || []).find(x => x.id === id);
  if (!p) return;
  showStatus('Generating Examination Pattern PDF...', 'info');
  try {
    const res = await apiCall('/api/examination/pdf', 'POST', p);
    if (res && res.status === 'success' && res.pdfUrl) {
      window.open(res.pdfUrl, '_blank', 'noopener');
      showStatus('PDF generated!', 'success');
    } else {
      showStatus((res && res.message) || 'Failed to generate PDF.', 'error');
    }
  } catch (err) {
    showStatus('Error generating PDF.', 'error');
  }
}

async function sendExamPatternWhatsApp(id) {
  if (!exData) return;
  const p = (exData.examPatterns || []).find(x => x.id === id);
  if (!p) return;
  let pdfUrl = '';
  try {
    const res = await apiCall('/api/examination/pdf', 'POST', p);
    if (res && res.status === 'success' && res.pdfUrl) pdfUrl = res.pdfUrl;
  } catch (e) {}
  const msg = buildExamPatternWhatsAppText(p, pdfUrl);
  window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
}

function getExClassAssignedSubjects(cls) {
  if (!exData || !cls) return [];
  const clsKey = String(cls || '').trim().toLowerCase();
  const normKey = normalizeExClassKey(cls);
  const map = exData.classSubjectsMap || {};
  const direct = map[cls] || map[clsKey] || map[normKey];
  if (Array.isArray(direct) && direct.length > 0) {
    return direct.filter(s => s && !/\(\s*p\s*\)/i.test(String(s)));
  }
  const collected = [];
  Object.keys(map).forEach(k => {
    if (normalizeExClassKey(k) === normKey && Array.isArray(map[k])) {
      map[k].forEach(s => {
        if (s && !/\(\s*p\s*\)/i.test(String(s)) && !collected.some(x => x.toLowerCase() === String(s).toLowerCase())) {
          collected.push(s);
        }
      });
    }
  });
  return collected;
}

function renderExamTimetable() {
  const el = document.getElementById('exTimetableContainer');
  if (!el || !exData) return;
  const fExam = (document.getElementById('exTtFilterExam') || {}).value || '';
  const fClass = (document.getElementById('exTtFilterClass') || {}).value || '';
  const isCtOnly = !exData.isAdmin && exData.isClassTeacher && Array.isArray(exData.classTeacherOf) && exData.classTeacherOf.length > 0;
  const ctSet = new Set((exData.classTeacherOf || []).map(c => String(c || '').trim().toLowerCase()));

  const rows = (exData.examTimetable || []).filter(t => {
    if (fExam && t.examName !== fExam) return false;
    if (fClass && t.className !== fClass) return false;
    if (isCtOnly && !ctSet.has(String(t.className || '').trim().toLowerCase())) return false;
    return true;
  });

  if (rows.length === 0) {
    el.innerHTML = '<p style="color:#64748b;">No examination timetable rows found for your class.</p>';
    return;
  }

  el.innerHTML = rows.map(r => {
    const canEditRow = exData.isAdmin || ctSet.has(String(r.className || '').trim().toLowerCase());
    const assignedSubs = getExClassAssignedSubjects(r.className);
    const assignedCount = assignedSubs.length || (r.slots || []).length;
    const marksInfo = [
      assignedCount ? `Subjects: <strong>${assignedCount}</strong>` : '',
      r.maxMarks ? `Mx.Marks: <strong>${escapeExHtml(r.maxMarks)}</strong>` : '',
      r.writingMarks ? `Writing: <strong>${escapeExHtml(r.writingMarks)}</strong>` : '',
      r.oralMarks ? `Oral: <strong>${escapeExHtml(r.oralMarks)}</strong>` : ''
    ].filter(Boolean).join(' &bull; ');
    return `
    <div style="border:1px solid #e2e8f0;border-radius:10px;padding:12px;margin-bottom:10px;background:#fff;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
        <div>
          <span style="font-weight:800;color:#7f1d1d;">
            🏫 ${escapeExHtml(r.className)} &mdash; ${escapeExHtml(r.examName)}
          </span>
          ${marksInfo ? `<div style="font-size:0.76rem;color:#475569;margin-top:2px;">${marksInfo}</div>` : ''}
        </div>
        ${canEditRow ? `
          <button type="button" class="btn-secondary lc-inline-btn" style="padding:4px 9px;font-size:0.75rem;"
            onclick="editExamTimetableEntry('${escapeExHtml(r.className)}','${escapeExHtml(r.examName)}')">
            <i class="fas fa-edit"></i> Edit
          </button>
        ` : ''}
      </div>
      <div style="overflow-x:auto;">
        <table style="width:100%;border-collapse:collapse;font-size:0.82rem;">
          <thead>
            <tr style="background:#f8fafc;color:#334155;">
              <th style="text-align:left;padding:6px 8px;border-bottom:1px solid #e2e8f0;">Subject</th>
              <th style="text-align:left;padding:6px 8px;border-bottom:1px solid #e2e8f0;">Date</th>
              <th style="text-align:left;padding:6px 8px;border-bottom:1px solid #e2e8f0;">Day</th>
              <th style="text-align:left;padding:6px 8px;border-bottom:1px solid #e2e8f0;">Timings</th>
            </tr>
          </thead>
          <tbody>
            ${(r.slots || []).map(s => `
              <tr>
                <td style="padding:6px 8px;border-bottom:1px solid #f1f5f9;font-weight:700;color:#0f172a;">${escapeExHtml(s.subject)}</td>
                <td style="padding:6px 8px;border-bottom:1px solid #f1f5f9;white-space:nowrap;">${escapeExHtml(formatExDateDMY(s.date))}</td>
                <td style="padding:6px 8px;border-bottom:1px solid #f1f5f9;">${escapeExHtml(s.day)}</td>
                <td style="padding:6px 8px;border-bottom:1px solid #f1f5f9;">${escapeExHtml(s.timings)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `; }).join('');
}

function openExamTimetableEditor(prefillEntry = null) {
  if (!exData) return;
  const allowedClasses = exData.isAdmin
    ? (exData.classes || [])
    : ((exData.isClassTeacher && exData.classTeacherOf && exData.classTeacherOf.length > 0) ? exData.classTeacherOf : []);
  if (allowedClasses.length === 0) {
    showStatus('Only Class Teachers (or Admin) can add/edit their class timetable.', 'warning');
    return;
  }

  const box = document.getElementById('exTtEditorBox');
  const clsSel = document.getElementById('exTtEditClass');
  const exInp = document.getElementById('exTtEditExam');
  const dl = document.getElementById('exTtExamSuggestions');
  if (!box) return;

  if (clsSel) {
    clsSel.innerHTML = allowedClasses.map(c => `<option value="${escapeExHtml(c)}">${escapeExHtml(c)}</option>`).join('');
    const targetCls = (prefillEntry && prefillEntry.className && allowedClasses.includes(prefillEntry.className))
      ? prefillEntry.className
      : ((document.getElementById('exTtFilterClass') || {}).value || allowedClasses[0] || '');
    clsSel.value = allowedClasses.includes(targetCls) ? targetCls : (allowedClasses[0] || '');
    clsSel.disabled = !exData.isAdmin && allowedClasses.length === 1;
  }
  if (dl) {
    dl.innerHTML = (exData.examNames || []).map(e => `<option value="${escapeExHtml(e)}">`).join('');
  }
  if (exInp) {
    exInp.value = (prefillEntry && prefillEntry.examName) || (document.getElementById('exTtFilterExam') || {}).value || (exData.examNames && exData.examNames[exData.examNames.length - 1]) || '';
  }

  const curCls = clsSel ? clsSel.value : '';
  const curEx = exInp ? exInp.value : '';
  const existingMatch = prefillEntry || (exData.examTimetable || []).find(t =>
    String(t.className || '').toLowerCase() === curCls.toLowerCase() &&
    String(t.examName || '').toLowerCase() === curEx.toLowerCase()
  );

  document.getElementById('exTtEditMaxMarks').value = existingMatch && existingMatch.maxMarks != null ? existingMatch.maxMarks : '';
  document.getElementById('exTtEditWriting').value = existingMatch && existingMatch.writingMarks != null ? existingMatch.writingMarks : '';
  document.getElementById('exTtEditOral').value = existingMatch && existingMatch.oralMarks != null ? existingMatch.oralMarks : '';

  renderExTtSlotInputs(existingMatch ? (existingMatch.slots || []) : []);
  box.style.display = 'block';
}

function closeExamTimetableEditor() {
  const box = document.getElementById('exTtEditorBox');
  if (box) box.style.display = 'none';
}

function onExTtEditClassChange() {
  const cls = (document.getElementById('exTtEditClass') || {}).value || '';
  const ex = (document.getElementById('exTtEditExam') || {}).value || '';
  const match = (exData && exData.examTimetable || []).find(t =>
    String(t.className || '').toLowerCase() === cls.toLowerCase() &&
    String(t.examName || '').toLowerCase() === ex.toLowerCase()
  );
  document.getElementById('exTtEditMaxMarks').value = match && match.maxMarks != null ? match.maxMarks : '';
  document.getElementById('exTtEditWriting').value = match && match.writingMarks != null ? match.writingMarks : '';
  document.getElementById('exTtEditOral').value = match && match.oralMarks != null ? match.oralMarks : '';
  renderExTtSlotInputs(match ? (match.slots || []) : []);
}

let exTtVisibleSlotCount = 0;

function getExTtTimingOptions(examName, className, dayStr) {
  const exLow = String(examName || '').trim().toLowerCase();
  const isSA = exLow.includes('summative') || /\bsa\b/i.test(exLow);
  if (isSA) {
    return {
      mandatory: true,
      options: [{ value: '10:30 AM - 12:30 PM', label: '10:30 AM - 12:30 PM (Mandatory)' }]
    };
  }
  if (typeof isPrePrimaryClass === 'function' && isPrePrimaryClass(className)) {
    return {
      mandatory: true,
      options: [{ value: '10:30 AM - 11:30 AM', label: '10:30 AM - 11:30 AM (Mandatory)' }]
    };
  }
  const isSat = String(dayStr || '').trim().toLowerCase().startsWith('sat');
  const noonVal = isSat ? '12:30 PM - 01:30 PM' : '02:30 PM - 03:30 PM';
  const noonLabel = isSat ? 'Noon (Sat): 12:30 PM - 01:30 PM' : 'Noon: 02:30 PM - 03:30 PM';
  return {
    mandatory: false,
    options: [
      { value: '10:30 AM - 11:30 AM', label: 'Morning: 10:30 AM - 11:30 AM' },
      { value: noonVal, label: noonLabel }
    ]
  };
}

function buildExTtTimingSelectHtml(idx, examName, className, dayStr, currentVal) {
  const cfg = getExTtTimingOptions(examName, className, dayStr);
  const opts = [...cfg.options];
  const cur = String(currentVal || '').trim();
  const isSat = String(dayStr || '').trim().toLowerCase().startsWith('sat');
  let selectedVal = cur;

  if (cfg.mandatory) {
    selectedVal = opts[0].value;
  } else {
    // Auto-adapt Noon timing when Day switches to/from Saturday
    if (isSat && cur === '02:30 PM - 03:30 PM') selectedVal = '12:30 PM - 01:30 PM';
    else if (!isSat && cur === '12:30 PM - 01:30 PM') selectedVal = '02:30 PM - 03:30 PM';
    if (!selectedVal || !opts.some(o => o.value.toLowerCase() === selectedVal.toLowerCase())) {
      selectedVal = cur || opts[0].value;
      if (cur && !opts.some(o => o.value.toLowerCase() === cur.toLowerCase())) {
        opts.push({ value: cur, label: cur });
      }
    }
  }

  return opts.map(o =>
    `<option value="${escapeExHtml(o.value)}" ${o.value.toLowerCase() === String(selectedVal).toLowerCase() ? 'selected' : ''}>${escapeExHtml(o.label)}</option>`
  ).join('');
}

function updateExTtSlotTimingSelect(idx) {
  const timeEl = document.getElementById(`exTtSlotTime${idx}`);
  if (!timeEl) return;
  const examName = (document.getElementById('exTtEditExam') || {}).value || '';
  const className = (document.getElementById('exTtEditClass') || {}).value || '';
  const dayStr = (document.getElementById(`exTtSlotDay${idx}`) || {}).value || '';
  const cfg = getExTtTimingOptions(examName, className, dayStr);
  const prevVal = timeEl.value || '';
  timeEl.innerHTML = buildExTtTimingSelectHtml(idx, examName, className, dayStr, prevVal);
  timeEl.disabled = cfg.mandatory;
}

function refreshAllExTtTimingSelects() {
  for (let i = 0; i < 8; i++) {
    updateExTtSlotTimingSelect(i);
  }
}

function renderExTtSlotInputs(existingSlots = []) {
  const grid = document.getElementById('exTtSlotsGrid');
  if (!grid) return;
  const cls = (document.getElementById('exTtEditClass') || {}).value || '';
  const examName = (document.getElementById('exTtEditExam') || {}).value || '';
  const assignedSubs = getExClassAssignedSubjects(cls);
  const badge = document.getElementById('exTtAssignedBadge');
  if (badge) {
    badge.textContent = `${assignedSubs.length} Subject${assignedSubs.length === 1 ? '' : 's'} Assigned${cls ? ' to ' + cls : ''}`;
  }

  // Merge existing saved slots with assigned subjects for this class (up to 8)
  const mergedSlots = [];
  const usedSubLow = new Set();
  (existingSlots || []).forEach(sl => {
    if (!sl || !sl.subject) return;
    mergedSlots.push({ ...sl });
    usedSubLow.add(String(sl.subject).trim().toLowerCase());
  });
  assignedSubs.forEach(sub => {
    if (!usedSubLow.has(String(sub).trim().toLowerCase()) && mergedSlots.length < 8) {
      mergedSlots.push({ subject: sub, date: '', day: '', timings: '' });
      usedSubLow.add(String(sub).trim().toLowerCase());
    }
  });

  exTtVisibleSlotCount = Math.min(8, Math.max(mergedSlots.length, assignedSubs.length > 0 ? assignedSubs.length : 1));
  let html = '';

  for (let i = 0; i < 8; i++) {
    const sl = mergedSlots[i] || {};
    const hiddenStyle = i >= exTtVisibleSlotCount ? 'display:none;' : 'display:grid;';
    let subControl = '';
    if (assignedSubs.length > 0) {
      const opts = [...assignedSubs];
      if (sl.subject && !opts.some(s => s.toLowerCase() === String(sl.subject).trim().toLowerCase())) {
        opts.push(sl.subject);
      }
      subControl = `<select id="exTtSlotSub${i}" style="padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.8rem;background:#fff;">
        <option value="">Select Subject</option>
        ${opts.map(s => `<option value="${escapeExHtml(s)}" ${sl.subject && s.toLowerCase() === String(sl.subject).trim().toLowerCase() ? 'selected' : ''}>${escapeExHtml(s)}</option>`).join('')}
      </select>`;
    } else {
      subControl = `<input type="text" id="exTtSlotSub${i}" value="${escapeExHtml(sl.subject || '')}" placeholder="Subject${i + 1}" style="padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.8rem;">`;
    }
    const timingCfg = getExTtTimingOptions(examName, cls, sl.day || '');
    const timingOptsHtml = buildExTtTimingSelectHtml(i, examName, cls, sl.day || '', sl.timings || '');
    html += `
      <div id="exTtSlotRow${i}" style="${hiddenStyle}grid-template-columns:28px 1.15fr 1fr 0.75fr 1.25fr;gap:6px;align-items:center;">
        <span style="font-weight:700;font-size:0.78rem;color:#475569;text-align:center;">${i + 1}.</span>
        ${subControl}
        <input type="date" id="exTtSlotDate${i}" value="${escapeExHtml(sl.date || '')}" onchange="onExTtDateChange(${i})" style="padding:5px 6px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.8rem;">
        <input type="text" id="exTtSlotDay${i}" value="${escapeExHtml(sl.day || '')}" placeholder="Day${i + 1}" oninput="updateExTtSlotTimingSelect(${i})" style="padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.8rem;">
        <select id="exTtSlotTime${i}" ${timingCfg.mandatory ? 'disabled' : ''} style="padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.8rem;background:${timingCfg.mandatory ? '#f1f5f9' : '#fff'};">
          ${timingOptsHtml}
        </select>
      </div>
    `;
  }
  grid.innerHTML = html;
  const addBtn = document.getElementById('exTtAddExtraSlotBtn');
  if (addBtn) addBtn.style.display = exTtVisibleSlotCount < 8 ? '' : 'none';
}

function addExTtExtraSlot() {
  if (exTtVisibleSlotCount >= 8) return;
  const row = document.getElementById(`exTtSlotRow${exTtVisibleSlotCount}`);
  if (row) row.style.display = 'grid';
  exTtVisibleSlotCount++;
  const addBtn = document.getElementById('exTtAddExtraSlotBtn');
  if (addBtn && exTtVisibleSlotCount >= 8) addBtn.style.display = 'none';
}

function onExTtDateChange(idx) {
  const dVal = (document.getElementById(`exTtSlotDate${idx}`) || {}).value || '';
  const dayEl = document.getElementById(`exTtSlotDay${idx}`);
  if (dVal && dayEl) {
    const d = new Date(dVal + 'T00:00:00');
    if (!isNaN(d.getTime())) {
      dayEl.value = d.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'Asia/Kolkata' });
    }
  }
  updateExTtSlotTimingSelect(idx);
}

function editExamTimetableEntry(className, examName) {
  const match = (exData && exData.examTimetable || []).find(t =>
    String(t.className || '') === String(className || '') &&
    String(t.examName || '') === String(examName || '')
  );
  openExamTimetableEditor(match || { className, examName, slots: [] });
}

async function saveExamTimetableForm() {
  const className = (document.getElementById('exTtEditClass') || {}).value || '';
  const examName = ((document.getElementById('exTtEditExam') || {}).value || '').trim();
  const maxMarks = (document.getElementById('exTtEditMaxMarks') || {}).value || '';
  const writingMarks = (document.getElementById('exTtEditWriting') || {}).value || '';
  const oralMarks = (document.getElementById('exTtEditOral') || {}).value || '';
  if (!className || !examName) {
    showStatus('Please select Class and enter Exam Name.', 'warning');
    return;
  }
  const slots = [];
  for (let i = 0; i < 8; i++) {
    const subject = ((document.getElementById(`exTtSlotSub${i}`) || {}).value || '').trim();
    const date = ((document.getElementById(`exTtSlotDate${i}`) || {}).value || '').trim();
    const day = ((document.getElementById(`exTtSlotDay${i}`) || {}).value || '').trim();
    const timings = ((document.getElementById(`exTtSlotTime${i}`) || {}).value || '').trim();
    if (subject) slots.push({ subject, date, day, timings });
  }
  if (slots.length === 0) {
    showStatus('Please enter at least one Subject slot.', 'warning');
    return;
  }
  const btn = document.getElementById('exTtSaveBtn');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...'; }
  try {
    const res = await apiCall('/api/examination/timetable', 'POST', {
      className, examName, slots, maxMarks, writingMarks, oralMarks
    });
    if (res && res.status === 'success') {
      showStatus(`Saved ${className} — ${examName} timetable to Examination sheet!`, 'success');
      closeExamTimetableEditor();
      await loadExaminationData(true);
    } else {
      showStatus((res && res.message) || 'Failed to save timetable.', 'error');
    }
  } catch (err) {
    showStatus('Error saving timetable: ' + (err.message || 'Unknown error'), 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-save"></i> Save to Examination Sheet'; }
  }
}

function buildExamTimetableText() {
  if (!exData) return '';
  const fExam = (document.getElementById('exTtFilterExam') || {}).value || '';
  const fClass = (document.getElementById('exTtFilterClass') || {}).value || '';
  const rows = (exData.examTimetable || []).filter(t =>
    (!fExam || t.examName === fExam) &&
    (!fClass || t.className === fClass)
  );
  if (rows.length === 0) return '';
  const lines = ['*SUCCESS SCHOOL INDI*', '_Examination Timetable_', '▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬'];
  rows.forEach(r => {
    lines.push(`*🏫 ${r.className} — ${r.examName}*`);
    (r.slots || []).forEach(s => {
      lines.push(`• *${s.subject}*: ${formatExDateDMY(s.date)} (${s.day}) | ${s.timings}`);
    });
    lines.push('');
  });
  return lines.join('\n');
}

function copyExamTimetableWhatsApp() {
  const txt = buildExamTimetableText();
  if (!txt) return;
  navigator.clipboard.writeText(txt).then(() => showStatus('Examination timetable copied!', 'success'));
}

function sendExamTimetableWhatsApp() {
  const txt = buildExamTimetableText();
  if (!txt) return;
  window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, '_blank', 'noopener');
}

let exConsolidatedData = null;

async function loadConsolidatedExamination() {
  const examName = (document.getElementById('exSendExam') || {}).value || '';
  const className = (document.getElementById('exSendClass') || {}).value || '';
  const statusBox = document.getElementById('exSendStatusBox');
  const ta = document.getElementById('exConsolidatedText');
  if (!className) {
    if (statusBox) statusBox.innerHTML = '<p style="color:#64748b;">Select a class.</p>';
    return;
  }

  if (statusBox) statusBox.innerHTML = '<div class="loading-recent"><div class="spinner"></div><p>Loading class examination patterns...</p></div>';

  try {
    const res = await apiCall(`/api/examination/consolidated?examName=${encodeURIComponent(examName)}&className=${encodeURIComponent(className)}`);
    if (!res || res.status !== 'success') {
      if (statusBox) statusBox.innerHTML = `<p style="color:#ef4444;">${escapeExHtml((res && res.message) || 'Failed to load consolidated examination.')}</p>`;
      return;
    }

    exConsolidatedData = res;
    const subCount = (res.submitted || []).length;
    const pend = res.pendingSubjects || [];
    if (statusBox) {
      statusBox.innerHTML = `
        <div style="padding:10px;border-radius:8px;border:1px solid ${pend.length === 0 && subCount > 0 ? '#86efac' : '#fde68a'};background:${pend.length === 0 && subCount > 0 ? '#f0fdf4' : '#fffbeb'};font-size:0.84rem;">
          <div><strong>Submitted Subjects (${subCount}):</strong> ${subCount > 0 ? res.submitted.map(s => `<span class="assigned-class-badge" style="margin:2px;">${escapeExHtml(s.subject)}</span>`).join('') : '<span style="color:#64748b;">None yet</span>'}</div>
          ${pend.length > 0 ? `<div style="margin-top:6px;color:#b45309;"><strong>Pending Subjects (${pend.length}):</strong> ${pend.map(s => escapeExHtml(s)).join(', ')}</div>` : ''}
        </div>
      `;
    }
    if (ta) ta.value = res.whatsappText || '';
  } catch (err) {
    if (statusBox) statusBox.innerHTML = '<p style="color:#ef4444;">Error loading consolidated examination.</p>';
  }
}

async function generateAndAttachConsolidatedExamPdf() {
  if (!exConsolidatedData || !exConsolidatedData.submitted || exConsolidatedData.submitted.length === 0) {
    showStatus('No submitted subject patterns found for this class.', 'error');
    return;
  }
  const btn = document.getElementById('exConsPdfBtn');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Generating PDF...'; }
  try {
    const res = await apiCall('/api/examination/consolidated-pdf', 'POST', {
      examName: exConsolidatedData.examName,
      className: exConsolidatedData.className,
      items: exConsolidatedData.submitted
    });
    if (res && res.status === 'success' && res.pdfUrl) {
      const ta = document.getElementById('exConsolidatedText');
      if (ta && !ta.value.includes(res.pdfUrl)) {
        ta.value = `${ta.value.trim()}\n\n📎 *Class Exam Blueprint PDF:* ${res.pdfUrl}`;
      }
      showStatus('Consolidated Exam PDF generated & attached!', 'success');
    } else {
      showStatus((res && res.message) || 'Failed to generate PDF.', 'error');
    }
  } catch (err) {
    showStatus('Error generating consolidated PDF.', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-file-pdf" style="color:#dc2626;"></i> Generate &amp; Attach PDF'; }
  }
}

function copyConsolidatedExamMessage() {
  const ta = document.getElementById('exConsolidatedText');
  if (!ta || !ta.value) return;
  navigator.clipboard.writeText(ta.value).then(() => showStatus('Consolidated examination message copied!', 'success'));
}

function sendConsolidatedExamToWhatsApp() {
  const ta = document.getElementById('exConsolidatedText');
  if (!ta || !ta.value) {
    showStatus('No consolidated examination message to send.', 'error');
    return;
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(ta.value)}`, '_blank', 'noopener');
}

/* ==========================================================================
   QUESTION PAPERS (UPLOAD PDF & PRINT)
   ========================================================================== */

let exPendingPaperTarget = null;
let exShowPrintedPapers = false;

function toggleShowPrintedPapers() {
  exShowPrintedPapers = !exShowPrintedPapers;
  renderExamQuestionPapers();
}

function getGenPaperPrintKey(examName, className, subject) {
  const normEx = String(examName || '').replace(/,\s*\d{4}(-\d{2,4})?$/i, '').trim().toLowerCase();
  const normCl = normalizeExClassKey(className || '');
  const normSb = normalizeExSubjectKey(subject || '');
  return `qpg_printed_${normEx}__${normCl}__${normSb}`;
}

function isGenPaperPrinted(gp) {
  if (!gp) return false;
  if (gp.printedAt) return true;
  try {
    return Boolean(localStorage.getItem(getGenPaperPrintKey(gp.examName, gp.className, gp.subject)));
  } catch (e) { return false; }
}

function markSubmittedGenPaperPrinted(examName, className, subject) {
  const nowStr = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST';
  try {
    localStorage.setItem(getGenPaperPrintKey(examName, className, subject), nowStr);
  } catch (e) {}
  if (exData && Array.isArray(exData.savedQuestionPapers)) {
    const normEx = String(examName || '').replace(/,\s*\d{4}(-\d{2,4})?$/i, '').trim().toLowerCase();
    const normCl = normalizeExClassKey(className || '');
    const normSb = normalizeExSubjectKey(subject || '');
    exData.savedQuestionPapers.forEach(gp => {
      const gpEx = String(gp.examName || '').replace(/,\s*\d{4}(-\d{2,4})?$/i, '').trim().toLowerCase();
      if (gpEx === normEx && normalizeExClassKey(gp.className) === normCl && normalizeExSubjectKey(gp.subject) === normSb) {
        gp.printedAt = nowStr;
      }
    });
  }
  if (typeof renderExamQuestionPapers === 'function') renderExamQuestionPapers();
}

function renderExamQuestionPapers() {
  const el = document.getElementById('exPapersContainer');
  if (!el || !exData) return;

  const fExam = (document.getElementById('exPaperFilterExam') || {}).value || '';
  const fClass = (document.getElementById('exPaperFilterClass') || {}).value || '';
  const papers = exData.examQuestionPapers || [];
  const genPapers = exData.savedQuestionPapers || [];
  const normExName = (s) => String(s || '').replace(/,\s*\d{4}(-\d{2,4})?$/i, '').trim().toLowerCase();
  const ttRows = (exData.examTimetable || []).filter(t =>
    (!fExam || t.examName === fExam) &&
    (!fClass || t.className === fClass)
  );

  // Group all timetable slots by Date + ExamName (deduping class+subject across sections)
  const groupsMap = new Map();
  const seenRow = new Set();
  ttRows.forEach(t => {
    (t.slots || []).forEach(s => {
      const key = `${s.date || 'TBD'}||${t.examName}`;
      const uniq = `${key}||${t.className}||${s.subject}`.toLowerCase();
      if (seenRow.has(uniq)) return;
      seenRow.add(uniq);
      if (!groupsMap.has(key)) {
        groupsMap.set(key, { date: s.date || '', day: s.day || '', examName: t.examName, rows: [] });
      }
      groupsMap.get(key).rows.push({
        examName: t.examName,
        className: t.className,
        subject: s.subject,
        date: s.date || ''
      });
    });
  });

  if (groupsMap.size === 0) {
    const toggleBtn = document.getElementById('exTogglePrintedBtn');
    if (toggleBtn) {
      toggleBtn.classList.toggle('is-active', exShowPrintedPapers);
      toggleBtn.innerHTML = exShowPrintedPapers
        ? '<i class="fas fa-eye-slash"></i> Hide Printed (0)'
        : '<i class="fas fa-eye"></i> Show Printed (0)';
    }
    el.innerHTML = '<p style="color:#64748b;">No examination subjects found for the selected filter.</p>';
    return;
  }

  let printedCount = 0;
  const preparedGroups = Array.from(groupsMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(grp => {
      const enrichedRows = grp.rows.map(r => {
        const uploaded = papers.find(p =>
          p.examName.toLowerCase() === r.examName.toLowerCase() &&
          p.className.toLowerCase() === r.className.toLowerCase() &&
          p.subject.toLowerCase() === r.subject.toLowerCase()
        );
        const submittedGen = genPapers.find(gp =>
          gp.paperStatus !== 'draft' &&
          (String(gp.examName || '').trim().toLowerCase() === r.examName.toLowerCase() ||
           normExName(gp.examName) === normExName(r.examName)) &&
          normalizeExClassKey(gp.className) === normalizeExClassKey(r.className) &&
          normalizeExSubjectKey(gp.subject) === normalizeExSubjectKey(r.subject)
        );
        const isPrinted = Boolean((uploaded && uploaded.printedAt) || (submittedGen && isGenPaperPrinted(submittedGen)));
        if (isPrinted) printedCount++;
        return { r, uploaded, submittedGen, isPrinted };
      });
      const visibleRows = exShowPrintedPapers
        ? enrichedRows
        : enrichedRows.filter(item => !item.isPrinted);
      return { grp, visibleRows };
    })
    .filter(g => g.visibleRows.length > 0);

  const toggleBtn = document.getElementById('exTogglePrintedBtn');
  if (toggleBtn) {
    toggleBtn.classList.toggle('is-active', exShowPrintedPapers);
    toggleBtn.innerHTML = exShowPrintedPapers
      ? `<i class="fas fa-eye-slash"></i> Hide Printed (${printedCount})`
      : `<i class="fas fa-eye"></i> Show Printed (${printedCount})`;
  }

  if (preparedGroups.length === 0) {
    el.innerHTML = printedCount > 0 && !exShowPrintedPapers
      ? `<div style="padding:18px;border:1px dashed #cbd5e1;border-radius:10px;background:#f8fafc;color:#475569;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
           <span><i class="fas fa-check-circle" style="color:#16a34a;"></i> All ${printedCount} question paper(s) for this filter are printed and hidden.</span>
           <button type="button" class="ex-toggle-printed-btn" onclick="toggleShowPrintedPapers()"><i class="fas fa-eye"></i> Show Printed (${printedCount})</button>
         </div>`
      : '<p style="color:#64748b;">No examination subjects found for the selected filter.</p>';
    return;
  }

  let html = '';
  preparedGroups.forEach(({ grp, visibleRows }) => {
    const displayDate = formatExDateDMY(grp.date) || 'Date TBD';
    html += `
      <div class="ex-paper-card">
        <div class="ex-paper-header">
          📅 ${escapeExHtml(displayDate)}${grp.day ? ' &mdash; ' + escapeExHtml(grp.day) : ''} - ${escapeExHtml(grp.examName)}
        </div>
        <div style="overflow-x:auto;">
          <table class="ex-paper-table">
            <thead>
              <tr>
                <th>Class</th>
                <th>Subject / Exam</th>
                <th>Question Paper</th>
                <th>Print Type</th>
                <th style="text-align:right;">Print</th>
              </tr>
            </thead>
            <tbody>
              ${visibleRows.map(({ r, uploaded, submittedGen }) => {
                const locked = isExamDateLocked(r.date);
                return `
                  <tr>
                    <td><span class="ex-class-pill">${escapeExHtml(r.className)}</span></td>
                    <td style="font-weight:700;color:#0f172a;">${escapeExHtml(r.subject)}</td>
                    <td>
                      ${submittedGen ? `
                        <div style="margin-bottom:5px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                          <span style="background:#dcfce7;color:#166534;border:1px solid #86efac;padding:3px 9px;border-radius:999px;font-size:0.74rem;font-weight:800;display:inline-flex;align-items:center;gap:5px;">
                            <i class="fas fa-check-circle"></i> Submitted Paper
                          </span>
                          ${submittedGen.updatedBy ? `<span style="font-size:0.72rem;color:#475569;">by ${escapeExHtml(submittedGen.updatedBy)}</span>` : ''}
                        </div>
                      ` : ''}
                      ${uploaded ? `
                        <div style="margin-bottom:5px;">
                          <a href="${escapeExHtml(uploaded.fileUrl)}" target="_blank" rel="noopener" class="ex-file-link">
                            <i class="fas fa-file-pdf" style="color:#dc2626;"></i> ${escapeExHtml(uploaded.fileName)}
                          </a>
                        </div>
                        ${locked
                          ? '<span style="font-size:0.74rem;color:#64748b;font-weight:600;"><i class="fas fa-lock"></i> Locked</span>'
                          : `<button type="button" class="ex-replace-btn lc-inline-btn" onclick="triggerExamPaperUpload('${escapeExHtml(r.examName)}','${escapeExHtml(r.className)}','${escapeExHtml(r.subject)}','${escapeExHtml(r.date)}', this)">
                              <i class="fas fa-sync-alt"></i> Replace
                            </button>`}
                      ` : (!submittedGen ? (locked
                        ? '<span style="font-size:0.74rem;color:#64748b;font-weight:600;"><i class="fas fa-lock"></i> Exam Passed (Locked)</span>'
                        : `<button type="button" class="ex-upload-btn lc-inline-btn" onclick="triggerExamPaperUpload('${escapeExHtml(r.examName)}','${escapeExHtml(r.className)}','${escapeExHtml(r.subject)}','${escapeExHtml(r.date)}', this)">
                            <i class="fas fa-upload"></i> Upload PDF
                          </button>`) : '')}
                    </td>
                    <td>
                      ${uploaded ? `
                        <button type="button" class="ex-print-type-btn ${uploaded.printType === 'Both Sides' ? 'is-both' : 'is-single'}" data-print-type="${uploaded.printType === 'Both Sides' ? 'Both Sides' : 'Single Side'}" onclick="flipExamPaperPrintType('${escapeExHtml(uploaded.id)}','${escapeExHtml(uploaded.examName)}','${escapeExHtml(uploaded.className)}','${escapeExHtml(uploaded.subject)}', this)" title="Click to flip Single Side / Both Sides">
                          <i class="fas ${uploaded.printType === 'Both Sides' ? 'fa-copy' : 'fa-file'}"></i> ${uploaded.printType === 'Both Sides' ? 'Both Sides' : 'Single Side'}
                        </button>
                      ` : (submittedGen ? `<span style="display:inline-block;white-space:nowrap;background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;padding:3px 8px;border-radius:999px;font-size:0.72rem;font-weight:700;">Auto (1p / Duplex)</span>` : `<span style="color:#94a3b8;font-size:0.78rem;">-</span>`)}
                    </td>
                    <td style="text-align:right;white-space:nowrap;">
                      ${uploaded ? `
                        <div style="display:inline-flex;align-items:center;gap:5px;flex-wrap:nowrap;justify-content:flex-end;">
                          ${uploaded.printedAt ? `<span title="Printed by ${escapeExHtml(uploaded.printedBy || '')} at ${escapeExHtml(uploaded.printedAt)}" style="background:#dcfce7;color:#15803d;border:1px solid #86efac;padding:3px 8px;border-radius:999px;font-size:0.72rem;font-weight:700;white-space:nowrap;"><i class="fas fa-check-circle"></i> Printed</span>` : ''}
                          <button type="button" class="ex-print-btn lc-inline-btn" style="padding:4px 9px;font-size:0.74rem;white-space:nowrap;" onclick="printExamQuestionPaper('${escapeExHtml(uploaded.id)}','${escapeExHtml(uploaded.examName)}','${escapeExHtml(uploaded.className)}','${escapeExHtml(uploaded.subject)}','${escapeExHtml(uploaded.fileUrl)}')">
                            <i class="fas fa-print"></i> Print
                          </button>
                        </div>
                      ` : (submittedGen ? `
                        <div style="display:inline-flex;align-items:center;gap:5px;flex-wrap:nowrap;justify-content:flex-end;">
                          ${isGenPaperPrinted(submittedGen) ? `<span style="background:#dcfce7;color:#15803d;border:1px solid #86efac;padding:3px 7px;border-radius:999px;font-size:0.7rem;font-weight:700;white-space:nowrap;"><i class="fas fa-check-circle"></i> Printed</span>` : ''}
                          <button type="button" class="ex-print-btn lc-inline-btn" style="padding:4px 9px;font-size:0.74rem;white-space:nowrap;" onclick="printSubmittedGeneratedPaper('${escapeExHtml(submittedGen.examName)}','${escapeExHtml(submittedGen.className)}','${escapeExHtml(submittedGen.subject)}','${escapeExHtml(submittedGen.fileId || '')}','${escapeExHtml(submittedGen.paperId || '')}', this)">
                            <i class="fas fa-print"></i> Print
                          </button>
                          <button type="button" class="btn-secondary lc-inline-btn" style="padding:4px 9px;font-size:0.74rem;white-space:nowrap;background:#eff6ff;border-color:#bfdbfe;color:#1d4ed8;font-weight:700;" onclick="openQpgStudentsModal('${escapeExHtml(submittedGen.examName)}','${escapeExHtml(submittedGen.className)}','${escapeExHtml(submittedGen.subject)}')">
                            <i class="fas fa-user-graduate"></i> Print Students
                          </button>
                        </div>
                      ` : `<span style="color:#94a3b8;font-size:0.78rem;">-</span>`)}
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  });

  el.innerHTML = html;
}

let exPendingPaperBtn = null;

function showExPaperUploadToast(title, subtitle) {
  let toast = document.getElementById('exPaperUploadToast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'exPaperUploadToast';
    toast.className = 'ex-upload-toast';
    document.body.appendChild(toast);
  }
  toast.innerHTML = `
    <div class="ex-upload-toast-row">
      <div class="ex-upload-toast-icon"><i class="fas fa-file-pdf"></i></div>
      <div class="ex-upload-toast-body">
        <div class="ex-upload-toast-title">${escapeExHtml(title)}</div>
        <div class="ex-upload-toast-sub">${escapeExHtml(subtitle)}</div>
      </div>
      <i class="fas fa-spinner fa-spin" style="color:#b91c1c;font-size:1.05rem;"></i>
    </div>
    <div class="ex-upload-toast-track"><div class="ex-upload-toast-bar"></div></div>
  `;
  toast.style.display = 'block';
}

function hideExPaperUploadToast() {
  const toast = document.getElementById('exPaperUploadToast');
  if (toast) toast.style.display = 'none';
}

function triggerExamPaperUpload(examName, className, subject, examDate, btnEl) {
  exPendingPaperTarget = { examName, className, subject, examDate };
  exPendingPaperBtn = btnEl || null;
  const input = document.getElementById('exPaperFileInput');
  if (input) {
    input.value = '';
    input.click();
  }
}

function handleExamPaperFileSelected(event) {
  const file = event && event.target && event.target.files ? event.target.files[0] : null;
  if (!file || !exPendingPaperTarget) return;
  if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
    showStatus('Please select a PDF file (.pdf).', 'error');
    return;
  }

  const targetBtn = exPendingPaperBtn;
  const origBtnHtml = targetBtn ? targetBtn.innerHTML : '';
  if (targetBtn) {
    targetBtn.disabled = true;
    targetBtn.classList.add('is-uploading');
    targetBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Uploading...';
  }
  showExPaperUploadToast(
    `Uploading ${exPendingPaperTarget.className} • ${exPendingPaperTarget.subject}`,
    file.name
  );

  const reader = new FileReader();
  reader.onload = async () => {
    showStatus(`Uploading ${file.name}...`, 'info');
    try {
      const res = await apiCall('/api/examination/question-paper', 'POST', {
        ...exPendingPaperTarget,
        fileName: file.name,
        base64Data: reader.result
      });
      if (res && res.status === 'success') {
        showStatus(res.message || 'Question paper PDF uploaded!', 'success');
        await loadExaminationData();
        renderExamQuestionPapers();
      } else {
        showStatus((res && res.message) || 'Failed to upload question paper.', 'error');
        if (targetBtn && document.body.contains(targetBtn)) {
          targetBtn.disabled = false;
          targetBtn.classList.remove('is-uploading');
          targetBtn.innerHTML = origBtnHtml;
        }
      }
    } catch (err) {
      showStatus('Error uploading question paper PDF.', 'error');
      if (targetBtn && document.body.contains(targetBtn)) {
        targetBtn.disabled = false;
        targetBtn.classList.remove('is-uploading');
        targetBtn.innerHTML = origBtnHtml;
      }
    } finally {
      hideExPaperUploadToast();
      exPendingPaperTarget = null;
      exPendingPaperBtn = null;
    }
  };
  reader.onerror = () => {
    hideExPaperUploadToast();
    if (targetBtn && document.body.contains(targetBtn)) {
      targetBtn.disabled = false;
      targetBtn.classList.remove('is-uploading');
      targetBtn.innerHTML = origBtnHtml;
    }
    showStatus('Could not read selected PDF file.', 'error');
  };
  reader.readAsDataURL(file);
}

function applyPrintTypeBtnState(btnEl, printType) {
  if (!btnEl) return;
  const isBoth = printType === 'Both Sides';
  btnEl.dataset.printType = isBoth ? 'Both Sides' : 'Single Side';
  btnEl.classList.toggle('is-both', isBoth);
  btnEl.classList.toggle('is-single', !isBoth);
  btnEl.innerHTML = `<i class="fas ${isBoth ? 'fa-copy' : 'fa-file'}"></i> ${isBoth ? 'Both Sides' : 'Single Side'}`;
}

async function flipExamPaperPrintType(id, examName, className, subject, btnEl) {
  const prevType = (btnEl && btnEl.dataset.printType === 'Both Sides') ? 'Both Sides' : 'Single Side';
  const printType = prevType === 'Both Sides' ? 'Single Side' : 'Both Sides';
  applyPrintTypeBtnState(btnEl, printType);
  if (btnEl) btnEl.disabled = true;
  try {
    const res = await apiCall('/api/examination/question-paper/print-type', 'POST', { id, examName, className, subject, printType });
    if (res && res.status === 'success') {
      if (exData && Array.isArray(exData.examQuestionPapers)) {
        const match = exData.examQuestionPapers.find(p =>
          (id && p.id === id) ||
          (p.examName === examName && p.className === className && p.subject === subject)
        );
        if (match) match.printType = printType;
      }
      showStatus(`Print type flipped to ${printType} for ${className} ${subject}.`, 'success');
    } else {
      applyPrintTypeBtnState(btnEl, prevType);
      showStatus((res && res.message) || 'Could not save print type.', 'error');
    }
  } catch (err) {
    applyPrintTypeBtnState(btnEl, prevType);
    showStatus('Error saving print type.', 'error');
  } finally {
    if (btnEl) btnEl.disabled = false;
  }
}

async function printExamQuestionPaper(id, examName, className, subject, fileUrl) {
  if (!fileUrl) return;
  const proxyUrl = `/api/examination/question-paper/pdf?url=${encodeURIComponent(fileUrl)}`;
  if (typeof showStatus === 'function') {
    showStatus(`Preparing ${className} ${subject} PDF for print...`, 'info');
  }

  let iframe = document.getElementById('exPrintIframe');
  if (!iframe) {
    iframe = document.createElement('iframe');
    iframe.id = 'exPrintIframe';
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
    document.body.appendChild(iframe);
  }

  iframe.onload = () => {
    try {
      setTimeout(() => {
        try {
          iframe.contentWindow.focus();
          iframe.contentWindow.print();
        } catch (e1) {
          window.open(proxyUrl, '_blank', 'noopener');
        }
      }, 250);
    } catch (e) {
      window.open(proxyUrl, '_blank', 'noopener');
    }
  };
  iframe.src = proxyUrl;

  try {
    const res = await apiCall('/api/examination/question-paper/printed', 'POST', { id, examName, className, subject });
    if (res && res.status === 'success' && exData && Array.isArray(exData.examQuestionPapers)) {
      const match = exData.examQuestionPapers.find(p =>
        (id && p.id === id) ||
        (p.examName === examName && p.className === className && p.subject === subject)
      );
      if (match) {
        match.printedBy = res.printedBy || 'User';
        match.printedAt = res.printedAt || 'Printed';
      }
      renderExamQuestionPapers();
    }
  } catch (e) {}
}
