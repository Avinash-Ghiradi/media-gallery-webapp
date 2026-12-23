/* ==========================================================================
   QUESTION PAPER GENERATOR (SECTIONS, SUB-QUESTIONS, MCQ, MATCH, CAMERA CROP, 2CM DRAG RESIZE)
   ========================================================================== */

let qpgPaper = {
  examName: '',
  className: '',
  subject: '',
  examDate: '',
  duration: '1 Hour',
  maxMarks: 25,
  writtenMarks: '',
  oralMarks: '',
  fontSizePt: 10,
  fontStyle: 'auto',
  numPages: 0,
  instructions: 'Answer all questions. Neatness carries marks.',
  sections: []
};

let qpgCropTarget = null; // { secIdx, qIdx, subIdx, optIdx, matchSide }
let qpgCropImageObj = null;
let qpgCropRect = { x: 0, y: 0, w: 0, h: 0 };
let qpgCropDragMode = null; // 'new' | 'move'
let qpgCropDragStart = { x: 0, y: 0, rectX: 0, rectY: 0 };
let qpgEditingPaperMeta = null; // { paperId, fileId, examName, className, subject }
let qpgSelectedImgTarget = null;
let qpgImageClipboard = null;
let qpgUndoStack = [];

function qpgPushUndoState() {
  try {
    const snap = JSON.stringify(qpgPaper);
    if (qpgUndoStack.length > 0 && qpgUndoStack[qpgUndoStack.length - 1] === snap) return;
    qpgUndoStack.push(snap);
    if (qpgUndoStack.length > 30) qpgUndoStack.shift();
  } catch (e) {}
}

function qpgUndoLastAction() {
  if (!qpgUndoStack.length) {
    if (typeof showCopyNotification === 'function') showCopyNotification('Nothing to undo');
    return;
  }
  try {
    const prev = JSON.parse(qpgUndoStack.pop());
    qpgPaper = prev;
    qpgSelectedImgTarget = null;
    if (typeof renderQpgSections === 'function') renderQpgSections();
    if (typeof updateQpgTotalBadge === 'function') updateQpgTotalBadge();
    if (typeof scheduleQpgPreviewRefresh === 'function') scheduleQpgPreviewRefresh();
    if (typeof showCopyNotification === 'function') showCopyNotification('Undone! (Ctrl+Z)');
  } catch (e) {}
}

function qpgSelectImageBox(ev, target) {
  if (ev && ev.stopPropagation) ev.stopPropagation();
  qpgSelectedImgTarget = target || null;
  document.querySelectorAll('.qpg-img-box.qpg-img-selected').forEach(el => el.classList.remove('qpg-img-selected'));
  const box = ev && ev.currentTarget && ev.currentTarget.classList
    ? (ev.currentTarget.classList.contains('qpg-img-box') ? ev.currentTarget : ev.currentTarget.closest('.qpg-img-box'))
    : null;
  if (box) {
    box.classList.add('qpg-img-selected');
    try { box.focus({ preventScroll: true }); } catch (e) {}
  }
}

function qpgEscape(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function qpgDetectSectionMode(qType) {
  const t = String(qType || '').toLowerCase();
  if (t.includes('mcq') || t.includes('multiple choice')) return 'mcq';
  if (t.includes('match')) return 'match';
  if (t.includes('number line') || t.includes('numberline')) return 'mathnumberline';
  if (t.includes('division table') || t.includes('operation table')) return 'mathdivtable';
  if (t.includes('missing number')) return 'mathmissing';
  if (t.includes('greater') || t.includes('less than') || t.includes('compare')) return 'mathcompare';
  if (t.includes('between') || t.includes('before number') || t.includes('after number') || t.includes('before / after')) return 'mathbetween';
  if (t.includes('ascending') || t.includes('descending')) return 'mathorder';
  if (t.includes('expand')) return 'mathexpand';
  if (t.includes('abacus')) return 'mathabacus';
  if (t.includes('long division')) return 'mathlongdiv';
  if (t.includes('horizontal')) return 'mathhorizontal';
  if (t.includes('addition') || t.includes('subtraction') || t.includes('multiplication') || t.includes('vertical')) return 'mathvertical';
  if (t.includes('draw and label') || t.includes('draw diagram')) return 'drawdiagram';
  if (t.includes('full page image') || t.includes('worksheet')) return 'fullpageimage';
  if (t.includes('letter writing')) return 'letterwriting';
  if (t.includes('poem')) return 'poem';
  if (t.includes('complete the table') || t.includes('multiplication table')) return 'mathtables';
  if (t.includes('alphabet') || t.includes('varnamala') || t.includes('letter grid')) return 'lettergrid';
  if (t.includes('before / after letter') || t.includes('before and after letter')) return 'letterbeforeafter';
  if (t.includes('odd one')) return 'oddoneout';
  if (t.includes('re-arrange sentence') || t.includes('rearrange sentence')) return 'standard';
  if (t.includes('number name') || t.includes('given name') || t.includes('opposite') || t.includes('plural') || t.includes('re-arrange') || t.includes('rearrange') || t.includes('jumbled') || t.includes('own sentence') || t.includes('make sentence') || t.includes('word grid')) return 'wordgrid';
  if (t.includes('picture')) return 'pictures';
  return 'standard';
}

function qpgDefaultHeading(qType) {
  const t = String(qType || '').trim();
  const l = t.toLowerCase();
  if (l.includes('statement mcq')) return 'Read the statements and choose the correct option:';
  if (l.includes('draw and label') || l.includes('draw diagram')) return 'Draw and label the following:';
  if (l.includes('full page image') || l.includes('worksheet')) return 'Observe the picture and answer the following:';
  if (l === 'mcq') return 'Choose the correct answer:';
  if (l.includes('fill in the blank')) return 'Fill in the blanks:';
  if (l.includes('true / false') || l.includes('true/false')) return 'Write True or False:';
  if (l.includes('match')) return 'Match the following:';
  if (l.includes('number line') || l.includes('numberline')) return 'Add using a number line:';
  if (l.includes('division table') || l.includes('operation table')) return 'Complete the division tables:';
  if (l.includes('missing number')) return 'Write the missing numbers:';
  if (l.includes('before') && l.includes('after')) return 'Write the before or after numbers:';
  if (l.includes('after number')) return 'Write the after numbers:';
  if (l.includes('before number')) return 'Write the before numbers:';
  if (l.includes('greater') || l.includes('less than') || l.includes('compare')) return 'Put the greater than (>), less than (<), or equal (=) sign:';
  if (l.includes('number name') || l.includes('given name')) return 'Write the number names for the given numbers:';
  if (l.includes('between')) return 'Write the between numbers:';
  if (l.includes('ascending')) return 'Write the numbers in ascending order:';
  if (l.includes('descending')) return 'Write the numbers in descending order:';
  if (l.includes('expand')) return 'Expand as shown in the example below:';
  if (l.includes('square root') || l.includes('squares and square')) return 'Find the square / square root of the following:';
  if (l.includes('abacus')) return 'Count the abacus beads:';
  if (l.includes('long division') || l.includes('division') || l.includes('divide')) return 'Divide the following:';
  if (l.includes('addition') || l.includes('add')) return 'Add the following:';
  if (l.includes('subtraction') || l.includes('subtract')) return 'Subtract the following:';
  if (l.includes('horizontal') || l.includes('multiplication') || l.includes('multiply')) return 'Multiply the following:';
  if (l.includes('opposite')) return 'Write the opposite words:';
  if (l.includes('plural')) return 'Write the plurals:';
  const subLow = String((typeof qpgPaper !== 'undefined' && qpgPaper.subject) || (typeof document !== 'undefined' && (document.getElementById('qpgSubject') || {}).value) || '').toLowerCase();
  if (l.includes('letter writing')) {
    if (subLow.includes('kannada')) return 'ಕೆಳಗಿನ ವಿಷಯದ ಕುರಿತು ಪತ್ರ ಬರೆಯಿರಿ:';
    if (subLow.includes('hindi')) return 'निम्नलिखित विषय पर पत्र लिखिए:';
    return 'Write a letter on the following:';
  }
  if (l.includes('2 or 3 sentence')) return 'Answer the following in 2 or 3 sentences:';
  if (l.includes('essay')) return 'Write an essay on the following:';
  if (l.includes('poem')) {
    if (subLow.includes('kannada')) return 'ಪದ್ಯ ಭಾಗವನ್ನು ಪೂರ್ಣಗೊಳಿಸಿ:';
    if (subLow.includes('hindi')) return 'कविता की पंक्तियाँ पूरी कीजिए:';
    return 'Complete the poem:';
  }
  if (l.includes('complete the table') || l.includes('multiplication table')) return 'Complete the tables:';
  if (l.includes('alphabet') || l.includes('varnamala') || l.includes('letter grid')) {
    if (subLow.includes('kannada')) return 'ಕನ್ನಡ ವರ್ಣಮಾಲೆಯನ್ನು ಬರೆಯಿರಿ:';
    if (subLow.includes('hindi')) return 'हिन्दी वर्णमाला लिखिए:';
    return 'Write the A – Z capital letters:';
  }
  if (l.includes('before / after letter') || l.includes('before and after letter')) {
    if (subLow.includes('kannada')) return 'ಹಿಂದಿನ ಮತ್ತು ಮುಂದಿನ ಅಕ್ಷರಗಳನ್ನು ಬರೆಯಿರಿ:';
    if (subLow.includes('hindi')) return 'पहले और बाद के अक्षर लिखिए:';
    return 'Write the correct letters before and after:';
  }
  if (l.includes('odd one')) return 'Circle the odd one out:';
  if (l.includes('re-arrange sentence') || l.includes('rearrange sentence')) return 'Rearrange the words to make meaningful sentences:';
  if (l.includes('re-arrange') || l.includes('rearrange') || l.includes('jumbled')) return 'Rearrange the letters to make meaningful words:';
  if (l.includes('own sentence') || l.includes('make sentence')) return 'Make your own sentences:';
  if (l.includes('picture')) return 'Name the given pictures:';
  if (l.includes('one word')) return 'Answer in one word or a sentence:';
  if (l.includes('short answer')) return 'Answer the following in brief:';
  if (l.includes('long answer')) return 'Answer the following in detail:';
  if (l.includes('oral')) return 'Oral / Practical Questions:';
  return t ? `${t}:` : 'Answer the following:';
}

function initQuestionPaperGenerator() {
  if (!exData) return;
  const examSel = document.getElementById('qpgExamName');
  const clsSel = document.getElementById('qpgClassName');
  const subSel = document.getElementById('qpgSubject');
  if (!examSel || !clsSel || !subSel) return;

  const prevExam = examSel.value;
  const prevCls = clsSel.value;
  const prevSub = subSel.value;

  const exams = [...(exData.examNames || [])];
  if (!exams.some(e => String(e).trim().toLowerCase() === 'worksheet')) {
    exams.push('Worksheet');
  }
  examSel.innerHTML = '<option value="">Select Exam</option>' +
    exams.map(e => `<option value="${qpgEscape(e)}">${qpgEscape(e)}</option>`).join('');
  if (prevExam && exams.includes(prevExam)) examSel.value = prevExam;
  else if (exams.length > 0) examSel.value = exams[exams.length - 1];

  const classes = exData.classes || [];
  clsSel.innerHTML = '<option value="">Select Class</option>' +
    classes.map(c => `<option value="${qpgEscape(c)}">${qpgEscape(c)}</option>`).join('');
  if (prevCls && classes.includes(prevCls)) clsSel.value = prevCls;
  else if (classes.length > 0) clsSel.value = classes[0];

  populateQpgSubjects(prevSub);
  populateQpgSectionTypePicker();
  renderQpgSavedList();
  initQpgSavedExamLogo();

  if (qpgPaper.sections.length === 0) {
    onQpgContextChanged(true);
  } else {
    renderQpgSections();
  }
}

function qpgNormSubjAlias(s) {
  const v = String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  return (v === 'maths' || v === 'math') ? 'mathematics' : v;
}

function qpgCanEditClassSubject(className, subject) {
  if (!exData || exData.isAdmin) return true;
  const clsKey = String(className || '').trim().toLowerCase();
  const subNorm = qpgNormSubjAlias(subject);
  if (!clsKey || !subNorm) return false;
  const map = exData.mySubjectsByClass || {};
  const list = map[clsKey];
  if (!Array.isArray(list)) return false;
  return list.some(s => qpgNormSubjAlias(s) === subNorm);
}

function qpgIsReadOnly() {
  const cls = qpgPaper.className || (document.getElementById('qpgClassName') || {}).value || '';
  const sub = qpgPaper.subject || (document.getElementById('qpgSubject') || {}).value || '';
  if (!cls || !sub) return false;
  return !qpgCanEditClassSubject(cls, sub);
}

function applyQpgPermissionState() {
  const ro = qpgIsReadOnly();
  const banner = document.getElementById('qpgReadOnlyBanner');
  if (banner) {
    if (ro) {
      banner.style.display = 'block';
      banner.innerHTML = '<i class="fas fa-eye"></i> <strong>Class Teacher View-Only Mode:</strong> You can view, print, and download this question paper, but only the assigned subject teacher can generate, edit, update, or delete it.';
    } else {
      banner.style.display = 'none';
      banner.innerHTML = '';
    }
  }
  const isSubmittedLocked = Boolean(qpgEditingPaperMeta && qpgEditingPaperMeta.paperStatus === 'submitted' && !(exData && exData.isAdmin));
  const effRo = ro || isSubmittedLocked;
  const container = document.getElementById('qpgSectionsContainer');
  if (container) container.classList.toggle('qpg-readonly', effRo);
  const addBar = document.getElementById('qpgAddSectionBar');
  if (addBar) addBar.style.display = effRo ? 'none' : '';
  const saveBtn = document.getElementById('qpgSaveBtn');
  if (saveBtn) {
    saveBtn.style.display = effRo ? 'none' : '';
    saveBtn.disabled = effRo;
  }
  const submitBtn = document.getElementById('qpgSubmitBtn');
  if (submitBtn) {
    const alreadySubmitted = Boolean(qpgEditingPaperMeta && qpgEditingPaperMeta.paperStatus === 'submitted');
    submitBtn.style.display = ro ? 'none' : '';
    submitBtn.disabled = ro || alreadySubmitted;
  }
  const scanBtn = document.getElementById('qpgAiScanBtn');
  if (scanBtn) {
    scanBtn.style.display = effRo ? 'none' : '';
    scanBtn.disabled = effRo;
  }
  const mathsBtn = document.getElementById('qpgMathsAiBtn');
  if (mathsBtn) {
    mathsBtn.style.display = effRo ? 'none' : '';
    mathsBtn.disabled = effRo;
  }
  const grammarBtn = document.getElementById('qpgGrammarBtn');
  if (grammarBtn) {
    grammarBtn.style.display = effRo ? 'none' : '';
    grammarBtn.disabled = effRo;
  }
  const resetBtn = document.getElementById('qpgResetBtn');
  if (resetBtn) {
    resetBtn.style.display = ro ? 'none' : '';
    resetBtn.disabled = ro;
  }
  updateQpgSaveButtonLabel();
}

function populateQpgSubjects(keepVal = '') {
  const clsSel = document.getElementById('qpgClassName');
  const subSel = document.getElementById('qpgSubject');
  if (!subSel || !exData) return;

  const selectedClass = clsSel ? clsSel.value : '';
  const clsKey = String(selectedClass || '').trim().toLowerCase();
  const mapSubs = (exData.classSubjectsMap && clsKey)
    ? (exData.classSubjectsMap[selectedClass] || exData.classSubjectsMap[clsKey] || null)
    : null;
  let classSubs = (Array.isArray(mapSubs) && mapSubs.length > 0)
    ? [...mapSubs]
    : [...(exData.subjects || [])];

  if (!exData.isAdmin && clsKey) {
    const isCtClass = (exData.classTeacherOf || []).some(c => String(c || '').trim().toLowerCase() === clsKey);
    const myClsSubs = (exData.mySubjectsByClass && exData.mySubjectsByClass[clsKey]) || [];
    if (isCtClass) {
      myClsSubs.forEach(ms => {
        if (!classSubs.some(s => qpgNormSubjAlias(s) === qpgNormSubjAlias(ms))) {
          classSubs.push(ms);
        }
      });
    } else {
      const editableOnly = classSubs.filter(s => qpgCanEditClassSubject(selectedClass, s));
      classSubs = editableOnly.length > 0 ? editableOnly : [...myClsSubs];
    }
  }

  const current = keepVal || subSel.value;
  subSel.innerHTML = '<option value="">Select Subject</option>' +
    classSubs.map(s => {
      const canEdit = qpgCanEditClassSubject(selectedClass, s);
      const label = (!exData.isAdmin && !canEdit) ? `${s} (View Only)` : s;
      return `<option value="${qpgEscape(s)}">${qpgEscape(label)}</option>`;
    }).join('');
  if (current && classSubs.includes(current)) {
    subSel.value = current;
  } else {
    const firstEditable = classSubs.find(s => qpgCanEditClassSubject(selectedClass, s));
    if (firstEditable) subSel.value = firstEditable;
    else if (classSubs.length > 0) subSel.value = classSubs[0];
  }
}

function populateQpgSectionTypePicker() {
  const picker = document.getElementById('qpgAddSectionType');
  if (!picker) return;
  const subject = (document.getElementById('qpgSubject') || {}).value || '';
  const baseTypes = (typeof getQuestionTypesForSubject === 'function')
    ? getQuestionTypesForSubject(subject)
    : ['MCQ', 'Fill in the Blanks', 'True / False', 'Match the Following', 'Short Answer', 'Long Answer'];
  const extraTypes = [
    'Opposite Words', 'Plurals', 'Re-arrange Letters', 'Make Own Sentence', 'Name the Pictures',
    'Between Numbers', 'Ascending / Descending Order', 'Addition (Vertical)', 'Subtraction (Vertical)', 'Multiplication (Vertical)',
    'Addition (Horizontal)', 'Subtraction (Horizontal)', 'Squares and Square Roots',
    'Expand Numbers', 'Count the Abacus Beads', 'Multiply (Horizontal)', 'Number Line (Add / Sub / Mul / Div)', 'Division / Operation Table',
    'Missing Numbers', 'Greater / Less / Equal (<, >, =)', 'Number Names',
    'Division (Horizontal)', 'Long Division', 'Odd One Out', 'Re-arrange Sentences',
    'Alphabet / Varnamala Grid', 'Before / After Letters', 'Complete the Tables', 'Before / After Numbers',
    'Poem Writing (Complete the Poem)', 'Very Short / One Word', '2 or 3 Sentence Answer', 'Essay', 'Letter Writing',
    'Statement MCQ', 'Draw and Label', 'Full Page Image / Worksheet'
  ];
  const aliasToSkip = new Set([
    'addition', 'subtraction', 'multiplication', 'division',
    'complete the table', 'write the tables', 'expand the number',
    'fill in the boxes with correct symbol (<, =, >)', 'write the number name',
    'one word answer', 'one word / sentence', 'very short answer',
    'oral questions', 'essay / paragraph', 'after number', 'picture identification'
  ]);
  const seen = new Set();
  const types = [];
  [...baseTypes, ...extraTypes].forEach(raw => {
    const t = String(raw || '').trim();
    const low = t.toLowerCase();
    if (!t || aliasToSkip.has(low) || seen.has(low)) return;
    seen.add(low);
    types.push(t);
  });
  types.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  picker.innerHTML = types.map(t => `<option value="${qpgEscape(t)}">${qpgEscape(t)}</option>`).join('');
}

function openGeneratorFromPattern(patternId) {
  if (!exData || !Array.isArray(exData.examPatterns)) return;
  const p = exData.examPatterns.find(x => x.id === patternId);
  if (!p) return;

  switchExaminationView('generator');
  setTimeout(() => {
    const examSel = document.getElementById('qpgExamName');
    const clsSel = document.getElementById('qpgClassName');
    const subSel = document.getElementById('qpgSubject');
    if (examSel) examSel.value = p.examName || '';
    if (clsSel) clsSel.value = p.className || '';
    populateQpgSubjects(p.subject || '');
    if (subSel) subSel.value = p.subject || '';
    populateQpgSectionTypePicker();
    onQpgContextChanged(false);
  }, 50);
}

async function onQpgContextChanged(silent = false) {
  const examName = (document.getElementById('qpgExamName') || {}).value || '';
  const className = (document.getElementById('qpgClassName') || {}).value || '';
  const subject = (document.getElementById('qpgSubject') || {}).value || '';

  qpgPaper.examName = examName;
  qpgPaper.className = className;
  qpgPaper.subject = subject;
  populateQpgSectionTypePicker();
  renderQpgSavedList();

  if (!examName || !className || !subject) return;

  // Auto-fill timetable date, duration, marks & split metadata from Examination data
  const clsKey = (typeof normalizeExClassKey === 'function') ? normalizeExClassKey(className) : className.trim().toLowerCase();
  const subjKey = (typeof normalizeExSubjectKey === 'function') ? normalizeExSubjectKey(subject) : subject.trim().toLowerCase();

  const ttMatch = (exData && Array.isArray(exData.examTimetable))
    ? exData.examTimetable.find(t =>
        String(t.examName || '').toLowerCase() === examName.toLowerCase() &&
        ((typeof normalizeExClassKey === 'function' ? normalizeExClassKey(t.className) : String(t.className || '').trim().toLowerCase()) === clsKey)
      )
    : null;
  const ttSlot = ttMatch && Array.isArray(ttMatch.slots)
    ? ttMatch.slots.find(s => (typeof normalizeExSubjectKey === 'function' ? normalizeExSubjectKey(s.subject) : String(s.subject || '').trim().toLowerCase()) === subjKey)
    : null;

  const matchingPattern = (exData && Array.isArray(exData.examPatterns))
    ? exData.examPatterns.find(p =>
        p.examName.toLowerCase() === examName.toLowerCase() &&
        ((typeof normalizeExClassKey === 'function' ? normalizeExClassKey(p.className) : p.className.toLowerCase()) === clsKey) &&
        ((typeof normalizeExSubjectKey === 'function' ? normalizeExSubjectKey(p.subject) : p.subject.toLowerCase()) === subjKey)
      )
    : null;

  const isFA = examName.toLowerCase().includes('formative') || /\bfa\b/i.test(examName);
  const isSA = examName.toLowerCase().includes('summative') || /\bsa\b/i.test(examName);
  const isPre = (typeof isPrePrimaryClass === 'function')
    ? isPrePrimaryClass(className)
    : /nursery|lkg|ukg|pre/i.test(className);

  qpgPaper.examDate = (ttSlot && ttSlot.date) || (matchingPattern && matchingPattern.examDate) || '';
  qpgPaper.duration = (matchingPattern && matchingPattern.duration) || (ttSlot && (ttSlot.time || ttSlot.timing)) || (isSA ? '2 Hours' : '1 Hour');
  qpgPaper.maxMarks = Number((matchingPattern && matchingPattern.maxMarks) || (ttSlot && (ttSlot.maxMarks || ttSlot.marks)) || (isFA ? 25 : (isSA ? 50 : 25)));
  if (matchingPattern && matchingPattern.writtenMarks != null && matchingPattern.writtenMarks !== '') {
    qpgPaper.writtenMarks = String(matchingPattern.writtenMarks);
    qpgPaper.oralMarks = String(matchingPattern.oralMarks ?? '');
  } else if (isFA && Number(qpgPaper.maxMarks) === 25) {
    qpgPaper.writtenMarks = isPre ? '15' : '20';
    qpgPaper.oralMarks = isPre ? '10' : '5';
  } else {
    qpgPaper.writtenMarks = '';
    qpgPaper.oralMarks = '';
  }
  qpgPaper.instructions = (matchingPattern && matchingPattern.instructions) || 'Answer all questions. Neatness carries marks.';

  // Check if a saved question paper already exists for this Exam + Class + Subject
  const savedIdx = (exData && Array.isArray(exData.savedQuestionPapers))
    ? exData.savedQuestionPapers.find(s =>
        s.examName.toLowerCase() === examName.toLowerCase() &&
        s.className.toLowerCase() === className.toLowerCase() &&
        s.subject.toLowerCase() === subject.toLowerCase()
      )
    : null;

  if (savedIdx) {
    const autoDate = qpgPaper.examDate;
    const autoDur = qpgPaper.duration;
    const autoMax = qpgPaper.maxMarks;
    const autoWrit = qpgPaper.writtenMarks;
    const autoOral = qpgPaper.oralMarks;
    const autoInst = qpgPaper.instructions;
    await loadSavedQuestionPaperByMeta(examName, className, subject, savedIdx.fileId, silent, savedIdx.paperId || '');
    let changed = false;
    if (!qpgPaper.examDate && autoDate) { qpgPaper.examDate = autoDate; changed = true; }
    if ((!qpgPaper.duration || qpgPaper.duration === '1 Hour') && autoDur) { qpgPaper.duration = autoDur; changed = true; }
    if (!qpgPaper.maxMarks && autoMax) { qpgPaper.maxMarks = autoMax; changed = true; }
    if ((qpgPaper.writtenMarks === '' || qpgPaper.writtenMarks == null) && autoWrit !== '') { qpgPaper.writtenMarks = autoWrit; changed = true; }
    if ((qpgPaper.oralMarks === '' || qpgPaper.oralMarks == null) && autoOral !== '') { qpgPaper.oralMarks = autoOral; changed = true; }
    if (!qpgPaper.instructions && autoInst) { qpgPaper.instructions = autoInst; changed = true; }
    if (changed) {
      syncQpgMetaInputs();
      renderQpgLivePreview();
    }
    return;
  }

  qpgEditingPaperMeta = null;
  updateQpgSaveButtonLabel();
  renderQpgSavedList();

  // Otherwise build starter sections from matching exam pattern (if any)
  if (matchingPattern && Array.isArray(matchingPattern.questionStructure) && matchingPattern.questionStructure.length > 0) {
    qpgPaper.sections = matchingPattern.questionStructure.map(st => qpgCreateSectionFromBlueprint(st.type, st.count, st.marksEach));
  } else {
    qpgPaper.sections = [];
  }
  syncQpgMetaInputs();
  renderQpgSections();
}

function qpgCreateSectionFromBlueprint(qType, count, marksEach) {
  const mode = qpgDetectSectionMode(qType);
  const cnt = Math.max(1, Math.min(30, parseInt(count, 10) || 1));
  const mEach = Number(marksEach) || 1;

  if (mode === 'match') {
    const pairs = [];
    for (let i = 0; i < cnt; i++) {
      pairs.push({ leftText: '', leftImage: null, rightText: '', rightImage: null });
    }
    return {
      questionType: qType,
      heading: qpgDefaultHeading(qType),
      mode: 'match',
      marksEach: mEach,
      questions: [{ text: 'Match Column A with Column B:', marks: mEach * cnt, image: null, pairs, subQuestions: [], options: [] }]
    };
  }

  const isStmtMcq = String(qType || '').toLowerCase().includes('statement');
  const questions = [];
  for (let i = 0; i < cnt; i++) {
    questions.push({
      text: isStmtMcq ? 'Statement 1: \nStatement 2: ' : '',
      marks: mEach,
      image: null,
      subQuestions: [],
      options: mode === 'mcq'
        ? [
            { label: 'A', text: '', image: null },
            { label: 'B', text: '', image: null },
            { label: 'C', text: '', image: null },
            { label: 'D', text: '', image: null }
          ]
        : [],
      pairs: []
    });
  }
  const qTypeLow = String(qType || '').toLowerCase();
  const isOpposite = qTypeLow.includes('opposite');
  const isSentence = qTypeLow.includes('own sentence') || qTypeLow.includes('make sentence');
  const isAfterNum = qTypeLow.includes('after number');
  const isNumName = qTypeLow.includes('number name') || qTypeLow.includes('given name');
  const isAdd = qTypeLow.includes('addition') || qTypeLow.includes('add');
  const isSub = qTypeLow.includes('subtraction') || qTypeLow.includes('subtract');
  const isMul = qTypeLow.includes('multiplication') || qTypeLow.includes('multiply');
  const isRearrSent = qTypeLow.includes('re-arrange sentence') || qTypeLow.includes('rearrange sentence');
  const isVeryShort = qTypeLow.includes('very short') || qTypeLow.includes('one word');
  const isFillBlank = qTypeLow.includes('fill in the blank') || qTypeLow.includes('fill in blank');
  const isTwoThree = qTypeLow.includes('2 or 3 sentence');
  const isLongAns = qTypeLow.includes('long answer');
  const isEssay = qTypeLow.includes('essay');
  return {
    questionType: qType,
    heading: qpgDefaultHeading(qType),
    passage: '',
    answerStyle: 'none',
    ansLines: isEssay ? 8 : (isLongAns ? 5 : (isTwoThree ? 3 : (mode === 'letterwriting' ? 6 : 1))),
    showLetterFormat: mode === 'letterwriting' ? true : undefined,
    gridCols: mode === 'pictures' || mode === 'mathvertical' || mode === 'mathcompare' || mode === 'mathlongdiv' || mode === 'letterbeforeafter' || mode === 'mathtables' ? 3 : (mode === 'lettergrid' ? 13 : (isAfterNum || (qTypeLow.includes('before') && qTypeLow.includes('after')) ? 4 : ((isSentence || isFillBlank) ? 1 : 2))),
    gridRows: mode === 'lettergrid' ? 2 : undefined,
    showFirstRow: mode === 'mathtables' ? true : undefined,
    gridSymbol: isOpposite ? '×' : ((isSentence || isAfterNum || isNumName) ? ':' : '–'),
    mathOp: isSub ? '–' : (isMul ? '×' : '+'),
    mathCarryBox: isAdd,
    mathPlaceValue: isSub,
    expandBoxes: 3,
    nlMax: 17,
    mcqLayout: isStmtMcq ? 'vertical' : 'inline',
    mode,
    marksEach: mEach,
    questions
  };
}

function syncQpgMetaInputs() {
  const dateEl = document.getElementById('qpgExamDate');
  const durEl = document.getElementById('qpgDuration');
  const maxEl = document.getElementById('qpgMaxMarks');
  const writEl = document.getElementById('qpgWrittenMarks');
  const oralEl = document.getElementById('qpgOralMarks');
  const instEl = document.getElementById('qpgInstructions');
  if (dateEl) dateEl.value = qpgPaper.examDate || '';
  if (durEl) durEl.value = qpgPaper.duration || '1 Hour';
  if (maxEl) maxEl.value = qpgPaper.maxMarks || 25;
  if (writEl) writEl.value = qpgPaper.writtenMarks || '';
  if (oralEl) oralEl.value = qpgPaper.oralMarks || '';
  if (instEl) instEl.value = qpgPaper.instructions || '';
  const fSel = document.getElementById('qpgFontStyle');
  if (fSel) fSel.value = qpgPaper.fontStyle || 'auto';
  const pSel = document.getElementById('qpgNumPages');
  if (pSel) pSel.value = String(Number(qpgPaper.numPages || 0));
  const fLabel = document.getElementById('qpgFontSizeLabel');
  if (fLabel) fLabel.textContent = `${Number(qpgPaper.fontSizePt || 10)}pt`;
}

function changeQpgNumPages(val) {
  qpgPaper.numPages = Math.max(0, parseInt(val, 10) || 0);
  scheduleQpgPreviewRefresh();
}

function changeQpgFontStyle(val) {
  qpgPaper.fontStyle = val || 'auto';
  scheduleQpgPreviewRefresh();
}

let qpgSavedExamLogoUrl = '';

async function initQpgSavedExamLogo() {
  try {
    const res = await fetch('/api/branding');
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.examLogoUrl) {
      qpgSavedExamLogoUrl = data.examLogoUrl;
      const clr = document.getElementById('qpgLogoClearBtn');
      if (clr && data.hasCustomExamLogo) clr.style.display = 'inline-flex';
      scheduleQpgPreviewRefresh();
    }
  } catch (e) {}
}

function handleQpgLogoUpload(input) {
  const file = input && input.files && input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async (e) => {
    const dataUrl = e.target.result;
    qpgPaper.logoDataUrl = dataUrl;
    const clr = document.getElementById('qpgLogoClearBtn');
    if (clr) clr.style.display = 'inline-flex';
    scheduleQpgPreviewRefresh();
    try {
      const res = await apiCall('/api/examination/generator/logo', 'POST', { logoDataUrl: dataUrl });
      if (res && res.status === 'success' && res.examLogoUrl) {
        qpgSavedExamLogoUrl = res.examLogoUrl;
        delete qpgPaper.logoDataUrl;
        scheduleQpgPreviewRefresh();
        if (typeof showStatus === 'function') showStatus('Examination logo uploaded & saved in branding sheet!', 'success');
        return;
      }
      if (typeof showStatus === 'function') showStatus((res && res.message) || 'Could not save examination logo to server.', 'warning');
    } catch (err) {
      if (typeof showStatus === 'function') showStatus('Logo applied locally, but failed to save to server: ' + err.message, 'warning');
    }
  };
  reader.readAsDataURL(file);
  input.value = '';
}

async function clearQpgLogo() {
  delete qpgPaper.logoDataUrl;
  qpgSavedExamLogoUrl = '';
  const clr = document.getElementById('qpgLogoClearBtn');
  if (clr) clr.style.display = 'none';
  try {
    await apiCall('/api/examination/generator/logo', 'POST', { clear: true });
  } catch (e) {}
  scheduleQpgPreviewRefresh();
  if (typeof showStatus === 'function') showStatus('Examination logo reset to default.', 'info');
}

function getQpgResolvedFontFamily() {
  const style = qpgPaper.fontStyle || 'auto';
  const subLower = String(qpgPaper.subject || '').toLowerCase();
  if (style === 'anek-kannada' || (style === 'auto' && subLower.includes('kannada'))) {
    return "'Anek Kannada', 'Noto Sans Kannada', sans-serif";
  }
  if (style === 'poppins' || (style === 'auto' && subLower.includes('hindi'))) {
    return "'Poppins', 'Noto Sans Devanagari', sans-serif";
  }
  return "'Cambria', Georgia, 'Times New Roman', serif";
}

function changeQpgFontSize(delta) {
  const curr = Number(qpgPaper.fontSizePt || 10);
  const next = Math.max(8, Math.min(18, Math.round((curr + delta) * 2) / 2));
  qpgPaper.fontSizePt = next;
  const fLabel = document.getElementById('qpgFontSizeLabel');
  if (fLabel) fLabel.textContent = `${next}pt`;
  renderQpgLivePreview();
}

function toggleQpgSectionCollapse(secIdx) {
  if (!qpgPaper.sections[secIdx]) return;
  qpgPaper.sections[secIdx].collapsed = !qpgPaper.sections[secIdx].collapsed;
  renderQpgSections();
}

function toggleQpgQuestionCollapse(secIdx, qIdx) {
  const q = qpgPaper.sections[secIdx] && qpgPaper.sections[secIdx].questions[qIdx];
  if (!q) return;
  q.collapsed = !q.collapsed;
  renderQpgSections();
}

function qpgToggleAllSections(collapse) {
  (qpgPaper.sections || []).forEach(sec => {
    sec.collapsed = !!collapse;
    (sec.questions || []).forEach(q => {
      q.collapsed = !!collapse;
    });
  });
  renderQpgSections();
}

function readQpgMetaInputs() {
  qpgPaper.examName = (document.getElementById('qpgExamName') || {}).value || '';
  qpgPaper.className = (document.getElementById('qpgClassName') || {}).value || '';
  qpgPaper.subject = (document.getElementById('qpgSubject') || {}).value || '';
  qpgPaper.examDate = (document.getElementById('qpgExamDate') || {}).value || '';
  qpgPaper.duration = (document.getElementById('qpgDuration') || {}).value || '1 Hour';
  qpgPaper.maxMarks = Number((document.getElementById('qpgMaxMarks') || {}).value || 25);
  qpgPaper.writtenMarks = (document.getElementById('qpgWrittenMarks') || {}).value || '';
  qpgPaper.oralMarks = (document.getElementById('qpgOralMarks') || {}).value || '';
  qpgPaper.instructions = (document.getElementById('qpgInstructions') || {}).value || '';
}

function qpgImportFromBlueprint() {
  readQpgMetaInputs();
  if (!exData || !Array.isArray(exData.examPatterns)) return;
  const p = exData.examPatterns.find(x =>
    x.examName.toLowerCase() === qpgPaper.examName.toLowerCase() &&
    x.className.toLowerCase() === qpgPaper.className.toLowerCase() &&
    x.subject.toLowerCase() === qpgPaper.subject.toLowerCase()
  );
  if (!p || !Array.isArray(p.questionStructure) || p.questionStructure.length === 0) {
    showStatus('No saved Exam Pattern blueprint found for this Exam, Class & Subject.', 'warning');
    return;
  }
  if (qpgPaper.sections.length > 0 && !confirm('Replace current sections with the Exam Pattern blueprint?')) {
    return;
  }
  qpgPaper.examDate = p.examDate || qpgPaper.examDate;
  qpgPaper.duration = p.duration || qpgPaper.duration;
  qpgPaper.maxMarks = Number(p.maxMarks || qpgPaper.maxMarks);
  if (p.instructions) qpgPaper.instructions = p.instructions;
  qpgPaper.sections = p.questionStructure.map(st => qpgCreateSectionFromBlueprint(st.type, st.count, st.marksEach));
  syncQpgMetaInputs();
  renderQpgSections();
  showStatus('Imported sections from Exam Pattern!', 'success');
}

function qpgAddSection() {
  const picker = document.getElementById('qpgAddSectionType');
  const qType = (picker && picker.value) || 'Short Answer';
  (qpgPaper.sections || []).forEach(s => { s.collapsed = true; });
  const sec = qpgCreateSectionFromBlueprint(qType, qpgDetectSectionMode(qType) === 'match' ? 4 : 1, 1);
  sec.collapsed = false;
  qpgPaper.sections.push(sec);
  renderQpgSections();
}

let qpgDragSecIdx = null;
let qpgDragQ = null;

function qpgOnSecDragStart(e, secIdx) {
  qpgDragSecIdx = secIdx;
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
}

function qpgOnSecDrop(e, targetSecIdx) {
  e.preventDefault();
  if (qpgDragSecIdx === null || qpgDragSecIdx === targetSecIdx) {
    qpgDragSecIdx = null;
    return;
  }
  qpgMoveSection(qpgDragSecIdx, targetSecIdx);
  qpgDragSecIdx = null;
}

function qpgMoveSection(fromIdx, toIdx) {
  const list = qpgPaper.sections || [];
  if (fromIdx < 0 || toIdx < 0 || fromIdx >= list.length || toIdx >= list.length || fromIdx === toIdx) return;
  const [moved] = list.splice(fromIdx, 1);
  list.splice(toIdx, 0, moved);
  renderQpgSections();
  scheduleQpgPreviewRefresh();
}

function qpgBuildTypeSelectOptions(currentType) {
  const picker = document.getElementById('qpgAddSectionType');
  const opts = picker
    ? Array.from(picker.options).map(o => o.value).filter(Boolean)
    : ['MCQ', 'Fill in the Blanks', 'True / False', 'Match the Following', 'Short Answer', 'Long Answer'];
  const cur = String(currentType || '').trim();
  if (cur && !opts.some(o => o.toLowerCase() === cur.toLowerCase())) {
    opts.unshift(cur);
  }
  return opts.map(o => `<option value="${qpgEscape(o)}" ${o.toLowerCase() === cur.toLowerCase() ? 'selected' : ''}>${qpgEscape(o)}</option>`).join('');
}

function qpgChangeSectionType(secIdx, newType) {
  const sec = qpgPaper.sections && qpgPaper.sections[secIdx];
  if (!sec || !newType) return;
  const oldType = sec.questionType;
  const oldDefHeading = qpgDefaultHeading(oldType);
  const newMode = qpgDetectSectionMode(newType);
  sec.questionType = newType;
  sec.mode = newMode;
  if (!sec.heading || sec.heading.trim() === oldDefHeading) {
    sec.heading = qpgDefaultHeading(newType);
  }
  const qtLow = String(newType).toLowerCase();
  if (newMode === 'mcq') {
    (sec.questions || []).forEach(q => {
      if (!Array.isArray(q.options) || q.options.length === 0) {
        q.options = [
          { label: 'A', text: '', image: null },
          { label: 'B', text: '', image: null },
          { label: 'C', text: '', image: null },
          { label: 'D', text: '', image: null }
        ];
      }
    });
  } else if (newMode === 'match') {
    (sec.questions || []).forEach(q => {
      if (!Array.isArray(q.pairs) || q.pairs.length === 0) {
        q.pairs = [{ leftText: q.text || '', leftImage: null, rightText: '', rightImage: null }];
      }
    });
  } else if (newMode === 'mathvertical') {
    sec.mathOp = qtLow.includes('sub') ? '–' : (qtLow.includes('mul') ? '×' : '+');
  }
  renderQpgSections();
  scheduleQpgPreviewRefresh();
}

function qpgOnQDragStart(e, secIdx, qIdx) {
  qpgDragQ = { secIdx, qIdx };
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
}

function qpgOnQDrop(e, targetSecIdx, targetQIdx) {
  e.preventDefault();
  if (!qpgDragQ || qpgDragQ.secIdx !== targetSecIdx || qpgDragQ.qIdx === targetQIdx) {
    qpgDragQ = null;
    return;
  }
  qpgMoveQuestion(targetSecIdx, qpgDragQ.qIdx, targetQIdx);
  qpgDragQ = null;
}

let qpgLastFocusedInput = null;
if (typeof document !== 'undefined' && !window.__qpgFocusTrackBound) {
  window.__qpgFocusTrackBound = true;
  document.addEventListener('focusin', (e) => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && t.closest('#qpgSectionsContainer')) {
      if (t.type !== 'number' && t.type !== 'checkbox' && t.type !== 'file') {
        qpgLastFocusedInput = t;
      }
    }
  });
}

function qpgInsertMathSymbol(sym) {
  const el = qpgLastFocusedInput;
  if (!el || !document.body.contains(el)) {
    if (typeof showStatus === 'function') showStatus('Tap a question box first, then tap a math symbol.', 'info');
    return;
  }
  const start = typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length;
  const end = typeof el.selectionEnd === 'number' ? el.selectionEnd : el.value.length;
  const val = el.value || '';
  el.value = val.slice(0, start) + sym + val.slice(end);
  const newPos = sym === '√()' ? start + 2 : start + sym.length;
  el.focus();
  if (typeof el.setSelectionRange === 'function') el.setSelectionRange(newPos, newPos);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function qpgMoveQuestion(secIdx, fromIdx, toIdx) {
  const sec = qpgPaper.sections && qpgPaper.sections[secIdx];
  if (!sec || !Array.isArray(sec.questions)) return;
  const list = sec.questions;
  if (fromIdx < 0 || toIdx < 0 || fromIdx >= list.length || toIdx >= list.length || fromIdx === toIdx) return;
  const [moved] = list.splice(fromIdx, 1);
  list.splice(toIdx, 0, moved);
  renderQpgSections();
  scheduleQpgPreviewRefresh();
}

let qpgTouchDragState = null;

function qpgStartSecTouchDrag(e, secIdx) {
  if (qpgIsReadOnly()) return;
  if (!e.touches || !e.touches[0]) return;
  e.preventDefault();
  e.stopPropagation();
  const card = e.currentTarget.closest('.qpg-section-card');
  if (card) card.classList.add('qpg-dragging');
  qpgTouchDragState = {
    type: 'section',
    fromSecIdx: secIdx,
    targetSecIdx: secIdx,
    sourceEl: card,
    overEl: null
  };
}

function qpgStartQTouchDrag(e, secIdx, qIdx) {
  if (qpgIsReadOnly()) return;
  if (!e.touches || !e.touches[0]) return;
  e.preventDefault();
  e.stopPropagation();
  const wrap = e.currentTarget.closest('.qpg-q-drag-wrap');
  if (wrap) wrap.classList.add('qpg-dragging');
  qpgTouchDragState = {
    type: 'question',
    secIdx,
    fromQIdx: qIdx,
    targetQIdx: qIdx,
    sourceEl: wrap,
    overEl: null
  };
}

if (typeof document !== 'undefined' && !window.__qpgTouchDragBound) {
  window.__qpgTouchDragBound = true;
  document.addEventListener('touchmove', (e) => {
    if (!qpgTouchDragState || !e.touches || !e.touches[0]) return;
    e.preventDefault();
    const t = e.touches[0];
    if (t.clientY < 80) window.scrollBy(0, -12);
    else if (t.clientY > window.innerHeight - 80) window.scrollBy(0, 12);

    const el = document.elementFromPoint(t.clientX, t.clientY);
    if (!el) return;
    if (qpgTouchDragState.type === 'question') {
      const targetWrap = el.closest('.qpg-q-drag-wrap');
      if (targetWrap && Number(targetWrap.dataset.secIdx) === qpgTouchDragState.secIdx) {
        if (qpgTouchDragState.overEl && qpgTouchDragState.overEl !== targetWrap) {
          qpgTouchDragState.overEl.classList.remove('qpg-drag-over');
        }
        if (targetWrap !== qpgTouchDragState.sourceEl) {
          targetWrap.classList.add('qpg-drag-over');
          qpgTouchDragState.overEl = targetWrap;
        } else {
          qpgTouchDragState.overEl = null;
        }
        qpgTouchDragState.targetQIdx = Number(targetWrap.dataset.qIdx);
      }
    } else if (qpgTouchDragState.type === 'section') {
      const targetCard = el.closest('.qpg-section-card');
      if (targetCard && targetCard.dataset.secIdx !== undefined) {
        if (qpgTouchDragState.overEl && qpgTouchDragState.overEl !== targetCard) {
          qpgTouchDragState.overEl.classList.remove('qpg-drag-over');
        }
        if (targetCard !== qpgTouchDragState.sourceEl) {
          targetCard.classList.add('qpg-drag-over');
          qpgTouchDragState.overEl = targetCard;
        } else {
          qpgTouchDragState.overEl = null;
        }
        qpgTouchDragState.targetSecIdx = Number(targetCard.dataset.secIdx);
      }
    }
  }, { passive: false });

  const finishTouchDrag = () => {
    if (!qpgTouchDragState) return;
    const st = qpgTouchDragState;
    qpgTouchDragState = null;
    if (st.sourceEl) st.sourceEl.classList.remove('qpg-dragging');
    if (st.overEl) st.overEl.classList.remove('qpg-drag-over');
    if (st.type === 'question' && st.targetQIdx !== st.fromQIdx) {
      qpgMoveQuestion(st.secIdx, st.fromQIdx, st.targetQIdx);
    } else if (st.type === 'section' && st.targetSecIdx !== st.fromSecIdx) {
      qpgMoveSection(st.fromSecIdx, st.targetSecIdx);
    }
  };
  document.addEventListener('touchend', finishTouchDrag);
  document.addEventListener('touchcancel', finishTouchDrag);
}

function downloadQpgSampleExcel() {
  const rows = [
    ['Section_Type', 'Heading', 'Question_Text', 'Left_or_Divisor', 'Right_or_Dividend', 'Options_or_Parts', 'Marks', 'Extra_Config'],
    ['# GUIDE: Leave Heading blank to auto-fill. Group rows with same Section_Type + Heading into one section. Delete # rows or keep them (ignored on upload).', '', '', '', '', '', '', ''],
    ['MCQ', 'Choose the correct answer:', 'Which planet is known as the Red Planet?', '', '', 'Venus|Mars|Jupiter|Saturn', '1', 'grid'],
    ['Fill in the Blanks', 'Fill in the blanks:', 'The sun rises in the ____.', '', '', '', '1', 'inline-blank'],
    ['True / False', 'Write True or False:', 'Water boils at 100 degrees Celsius.', '', '', '', '1', 'right-box'],
    ['Match the Following', 'Match the following:', '', 'Dog', 'Bark', '', '0.5', ''],
    ['Match the Following', 'Match the following:', '', 'Cat', 'Meow', '', '0.5', ''],
    ['Very Short / One Word', 'Answer in one word or a sentence:', 'What is the capital of India?', '', '', '', '1', 'inline-ans'],
    ['Short Answer', 'Answer the following in brief:', 'Why do plants need sunlight?', '', '', '', '2', 'lines=1'],
    ['2 or 3 Sentence Answer', 'Answer the following in 2 or 3 sentences:', 'Describe the water cycle.', '', '', '', '3', 'lines=3'],
    ['Long Answer', 'Answer the following in detail:', 'Explain photosynthesis with an example.', '', '', '', '5', 'lines=5'],
    ['Essay', 'Write an essay on the following:', 'My School', '', '', '', '5', 'lines=8'],
    ['Letter Writing', 'Write a letter on the following:', 'Write a letter to your class teacher requesting two days leave.', '', '', '', '5', 'lines=6'],
    ['Poem Writing (Complete the Poem)', 'Complete the poem:', '', 'Twinkle twinkle', 'in the sky.', '', '2', 'lines=4'],
    ['Alphabet / Varnamala Grid', 'Write the A - Z capital letters:', '', '', '', '', '2', 'rows=2,cols=13'],
    ['Before / After Letters', 'Write the correct letters before and after:', 'B', '', '', '', '0.5', 'pos=before,cols=3'],
    ['Before / After Letters', 'Write the correct letters before and after:', 'C', '', '', '', '0.5', 'pos=after,cols=3'],
    ['Odd One Out', 'Circle the odd one out:', 'River, Canal, Hill, Lake, Pond', '', '', '', '1', ''],
    ['Re-arrange Sentences', 'Rearrange the words to make meaningful sentences:', 'Kites / Boys / flying / are', '', '', '', '1', ''],
    ['Re-arrange Letters', 'Rearrange the letters to make meaningful words:', 'LBLA', '', '', '', '1', 'cols=2'],
    ['Opposite Words', 'Write the opposite words:', 'Up', '', '', '', '1', 'cols=2'],
    ['Plurals', 'Write the plurals:', 'Mango', '', '', '', '1', 'cols=2'],
    ['Make Own Sentence', 'Make your own sentences:', 'Village', '', '', '', '1', 'cols=1'],
    ['Addition (Vertical)', 'Add the following:', '42, 36, 15', '', '', '', '1', 'cols=3,carry=1'],
    ['Subtraction (Vertical)', 'Subtract the following:', '285, 142', '', '', '', '1', 'cols=3,hto=1'],
    ['Multiplication (Vertical)', 'Multiply the following:', '22, 4', '', '', '', '1', 'cols=3'],
    ['Addition (Horizontal)', 'Add the following:', '24 + 15', '', '', '', '0.5', 'cols=2'],
    ['Subtraction (Horizontal)', 'Subtract the following:', '48 - 19', '', '', '', '0.5', 'cols=2'],
    ['Multiply (Horizontal)', 'Multiply the following:', '3 × 1', '', '', '', '0.5', 'cols=2'],
    ['Division (Horizontal)', 'Divide the following:', '9 ÷ 3', '', '', '', '0.5', 'cols=2'],
    ['Long Division', 'Divide the following:', '', '9', '864', '', '1', 'cols=3'],
    ['Complete the Tables', 'Complete the tables:', '3', '', '', '', '1', 'cols=3,first=1'],
    ['Division / Operation Table', 'Complete the division tables:', '6 0 8 10 14 4 2 12 16 18', '÷ 2', '', '', '1', ''],
    ['Between Numbers', 'Write the between numbers:', '', '281', '283', '', '0.5', 'cols=2'],
    ['Before / After Numbers', 'Write the after numbers:', '', '16', '', '', '1', 'cols=4'],
    ['Ascending / Descending Order', 'Write the numbers in ascending order (Small to Big):', '241 341 141 441 541', '', '', '', '1', ''],
    ['Expand Numbers', 'Expand as shown in the example below:', '125', '', '', '100|20|5', '1', 'boxes=3'],
    ['Expand Numbers', 'Expand as shown in the example below:', '235', '', '', '||', '1', 'boxes=3'],
    ['Count the Abacus Beads', 'Count the abacus beads:', '', '', '', 'H=6,T=3,O=7', '0.5', 'cols=2'],
    ['Number Line (Add / Sub / Mul / Div)', 'Add using a number line:', '5 + 4', '', '', '', '1', 'op=+,max=17'],
    ['Missing Numbers', 'Write the missing numbers:', '51 _ _ 54 _ _ 57 _ _ 60', '', '', '', '0.5', ''],
    ['Greater / Less / Equal (<, >, =)', 'Put the greater than (>), less than (<), or equal (=) sign:', '', '3', '9', '', '0.5', 'cols=3'],
    ['Number Names', 'Write the number names for the given numbers:', '1', '', '', '', '0.5', 'cols=2']
  ];
  if (typeof XLSX === 'undefined') {
    if (typeof showStatus === 'function') showStatus('Excel library is still loading. Please try again in a moment.', 'error');
    return;
  }
  const guideRows = [
    ['Column Name', 'What to Enter', 'Example'],
    ['Section_Type', 'Exact Question Type name from the dropdown (e.g., MCQ, Short Answer, Long Division)', 'MCQ'],
    ['Heading', 'Section heading (leave blank to auto-fill in English/Kannada/Hindi)', 'Choose the correct answer:'],
    ['Question_Text', 'Main question text, comma-separated numbers (Vertical/Order), or space-separated (Missing/DivTable)', 'Which planet is known as the Red Planet?'],
    ['Left_or_Divisor', 'Match Left, Long Division Divisor, Division Table Op (÷ 2), Poem Start, Between/Compare Left', 'Dog / 9 / ÷ 2 / 281'],
    ['Right_or_Dividend', 'Match Right, Long Division Dividend, Poem End, Between/Compare Right', 'Bark / 864 / 283'],
    ['Options_or_Parts', 'MCQ options separated by | (A|B|C|D), Expand parts (100|20|5), or Abacus (H=6,T=3,O=7)', 'Venus|Mars|Jupiter|Saturn'],
    ['Marks', 'Marks per question (supports decimals like 0.5, 1, 2, 5)', '1'],
    ['Extra_Config', 'Optional: cols=2/3/4, rows=2, lines=3/5/8, boxes=3, op=+/-/×/÷, max=17, carry=1, hto=1, first=1, pos=before/after', 'cols=3,carry=1']
  ];
  const wb = XLSX.utils.book_new();
  const wsQ = XLSX.utils.aoa_to_sheet(rows);
  wsQ['!cols'] = [{ wch: 30 }, { wch: 42 }, { wch: 44 }, { wch: 18 }, { wch: 18 }, { wch: 26 }, { wch: 8 }, { wch: 20 }];
  const wsG = XLSX.utils.aoa_to_sheet(guideRows);
  wsG['!cols'] = [{ wch: 22 }, { wch: 68 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, wsQ, 'Questions');
  XLSX.utils.book_append_sheet(wb, wsG, 'How_To_Guide');
  XLSX.writeFile(wb, 'Question_Paper_Sample_Guide.xlsx');
  if (typeof showStatus === 'function') showStatus('Downloaded Question_Paper_Sample_Guide.xlsx!', 'success');
}

function qpgParseCsvLines(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cur);
      cur = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cur);
      if (row.some(c => c.trim() !== '')) rows.push(row);
      row = [];
      cur = '';
    } else {
      cur += ch;
    }
  }
  row.push(cur);
  if (row.some(c => c.trim() !== '')) rows.push(row);
  return rows;
}

function handleQpgExcelUpload(input) {
  const file = input && input.files && input.files[0];
  if (!file) return;
  if (typeof XLSX === 'undefined') {
    if (typeof showStatus === 'function') showStatus('Excel library is still loading. Please try again in a moment.', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
      const sheetName = wb.SheetNames.includes('Questions') ? 'Questions' : wb.SheetNames[0];
      const ws = wb.Sheets[sheetName];
      const parsed = ws ? XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }) : [];
      if (parsed.length < 2) {
        if (typeof showStatus === 'function') showStatus('Excel (.xlsx) file has no question rows.', 'warning');
        return;
      }
      const header = parsed[0].map(h => String(h || '').trim().toLowerCase());
      const idxOf = (names) => header.findIndex(h => names.some(n => h.includes(n)));
      const cType = idxOf(['section_type', 'type']);
      const cHead = idxOf(['heading']);
      const cText = idxOf(['question_text', 'question', 'text']);
      const cLeft = idxOf(['left_or_divisor', 'left', 'divisor']);
      const cRight = idxOf(['right_or_dividend', 'right', 'dividend']);
      const cOpts = idxOf(['options_or_parts', 'options', 'parts']);
      const cMarks = idxOf(['marks']);
      const cExtra = idxOf(['extra_config', 'extra', 'config']);

      const newSections = [];
      let totalQ = 0;
      for (let r = 1; r < parsed.length; r++) {
        const cols = parsed[r];
        const qType = String(cols[cType >= 0 ? cType : 0] || '').trim();
        if (!qType || qType.startsWith('#')) continue;

        const heading = String(cols[cHead >= 0 ? cHead : 1] || '').trim() || qpgDefaultHeading(qType);
        const qText = String(cols[cText >= 0 ? cText : 2] || '').trim();
        const leftVal = String(cols[cLeft >= 0 ? cLeft : 3] || '').trim();
        const rightVal = String(cols[cRight >= 0 ? cRight : 4] || '').trim();
        const optsVal = String(cols[cOpts >= 0 ? cOpts : 5] || '').trim();
        const marksVal = parseFloat(cols[cMarks >= 0 ? cMarks : 6]);
        const marks = isNaN(marksVal) ? 1 : marksVal;
        const extra = String(cols[cExtra >= 0 ? cExtra : 7] || '').trim();

        const cfg = {};
        extra.split(',').forEach(kv => {
          const p = kv.split('=').map(x => x.trim());
          if (p[0]) cfg[p[0].toLowerCase()] = p[1] !== undefined ? p[1] : '1';
        });

        let sec = newSections.length > 0 ? newSections[newSections.length - 1] : null;
        if (!sec || sec.questionType.toLowerCase() !== qType.toLowerCase() || sec.heading.toLowerCase() !== heading.toLowerCase()) {
          sec = qpgCreateSectionFromBlueprint(qType, 1, marks);
          sec.heading = heading;
          sec.questions = [];
          if (cfg.cols) sec.gridCols = Number(cfg.cols) || sec.gridCols;
          if (cfg.rows) sec.gridRows = Number(cfg.rows) || sec.gridRows;
          if (cfg.lines) sec.ansLines = Number(cfg.lines) || sec.ansLines;
          if (cfg.boxes) sec.expandBoxes = Number(cfg.boxes) || sec.expandBoxes;
          if (cfg.op) sec.mathOp = cfg.op;
          if (cfg.max) sec.nlMax = Number(cfg.max) || sec.nlMax;
          if (cfg.carry) sec.mathCarryBox = cfg.carry === '1' || cfg.carry === 'true';
          if (cfg.hto) sec.mathPlaceValue = cfg.hto === '1' || cfg.hto === 'true';
          if (cfg.first) sec.showFirstRow = cfg.first !== '0' && cfg.first !== 'false';
          if (extra && !extra.includes('=')) {
            if (sec.mode === 'mcq') sec.mcqLayout = extra.toLowerCase();
            else if (sec.mode === 'standard') sec.answerStyle = extra.toLowerCase();
          }
          newSections.push(sec);
        }

        if (sec.mode === 'match') {
          if (!sec.questions[0]) {
            sec.questions.push({ text: 'Match Column A with Column B:', marks: 0, image: null, pairs: [], subQuestions: [], options: [] });
          }
          sec.questions[0].pairs.push({ leftText: leftVal, leftImage: null, rightText: rightVal, rightImage: null });
          sec.questions[0].marks = Math.round(((sec.questions[0].marks || 0) + marks) * 100) / 100;
          totalQ++;
        } else {
          const qObj = { text: qText, marks, image: null, subQuestions: [], options: [], pairs: [] };
          if (leftVal) qObj.leftText = leftVal;
          if (rightVal) qObj.rightText = rightVal;
          if (cfg.pos) qObj.pos = cfg.pos.toLowerCase();
          if (cfg.lines && (sec.mode === 'poem' || sec.mode === 'letterwriting')) qObj.lines = Number(cfg.lines) || 4;
          if (cfg.max && sec.mode === 'mathnumberline') qObj.maxNum = Number(cfg.max) || '';
          if (sec.mode === 'mcq') {
            const optParts = optsVal ? optsVal.split('|') : ['', '', '', ''];
            qObj.options = optParts.slice(0, 4).map((t, idx) => ({ label: String.fromCharCode(65 + idx), text: t.trim(), image: null }));
          } else if (sec.mode === 'mathexpand') {
            qObj.parts = optsVal ? optsVal.split('|').map(s => s.trim()) : [];
          } else if (sec.mode === 'mathabacus') {
            const hm = optsVal.match(/h\s*=\s*(\d)/i);
            const tm = optsVal.match(/t\s*=\s*(\d)/i);
            const om = optsVal.match(/o\s*=\s*(\d)/i);
            qObj.h = hm ? Number(hm[1]) : 0;
            qObj.t = tm ? Number(tm[1]) : 0;
            qObj.o = om ? Number(om[1]) : 0;
          }
          sec.questions.push(qObj);
          totalQ++;
        }
      }

      if (newSections.length === 0) {
        if (typeof showStatus === 'function') showStatus('No valid question rows found in the uploaded file.', 'warning');
        return;
      }
      qpgPaper.sections = newSections;
      renderQpgSections();
      if (typeof showStatus === 'function') showStatus(`Imported ${newSections.length} sections (${totalQ} questions) from Excel (.xlsx)!`, 'success');
    } catch (err) {
      if (typeof showStatus === 'function') showStatus('Error reading Excel (.xlsx): ' + err.message, 'error');
    }
  };
  reader.readAsArrayBuffer(file);
  input.value = '';
}

function qpgRemoveSection(secIdx) {
  qpgPaper.sections.splice(secIdx, 1);
  renderQpgSections();
}

function qpgAddQuestion(secIdx) {
  const sec = qpgPaper.sections[secIdx];
  if (!sec) return;
  if (sec.mode === 'match') {
    sec.questions.push({
      text: 'Match Column A with Column B:',
      marks: sec.marksEach || 4,
      image: null,
      pairs: [
        { leftText: '', leftImage: null, rightText: '', rightImage: null },
        { leftText: '', leftImage: null, rightText: '', rightImage: null }
      ],
      subQuestions: [],
      options: []
    });
  } else {
    sec.questions.push({
      text: '',
      marks: sec.marksEach || 1,
      image: null,
      subQuestions: [],
      options: sec.mode === 'mcq'
        ? [
            { label: 'A', text: '', image: null },
            { label: 'B', text: '', image: null },
            { label: 'C', text: '', image: null },
            { label: 'D', text: '', image: null }
          ]
        : [],
      pairs: []
    });
  }
  renderQpgSections();
}

function qpgRemoveQuestion(secIdx, qIdx) {
  const sec = qpgPaper.sections[secIdx];
  if (!sec) return;
  sec.questions.splice(qIdx, 1);
  renderQpgSections();
}

function qpgAddSubQuestion(secIdx, qIdx) {
  const q = qpgPaper.sections[secIdx] && qpgPaper.sections[secIdx].questions[qIdx];
  if (!q) return;
  if (!Array.isArray(q.subQuestions)) q.subQuestions = [];
  q.subQuestions.push({ text: '', image: null });
  renderQpgSections();
}

function qpgRemoveSubQuestion(secIdx, qIdx, subIdx) {
  const q = qpgPaper.sections[secIdx] && qpgPaper.sections[secIdx].questions[qIdx];
  if (!q || !Array.isArray(q.subQuestions)) return;
  q.subQuestions.splice(subIdx, 1);
  renderQpgSections();
}

function qpgAddMatchPair(secIdx, qIdx) {
  const q = qpgPaper.sections[secIdx] && qpgPaper.sections[secIdx].questions[qIdx];
  if (!q) return;
  if (!Array.isArray(q.pairs)) q.pairs = [];
  q.pairs.push({ leftText: '', leftImage: null, rightText: '', rightImage: null });
  renderQpgSections();
}

function qpgRemoveMatchPair(secIdx, qIdx, pairIdx) {
  const q = qpgPaper.sections[secIdx] && qpgPaper.sections[secIdx].questions[qIdx];
  if (!q || !Array.isArray(q.pairs)) return;
  q.pairs.splice(pairIdx, 1);
  renderQpgSections();
}

function qpgGetImageObjRef(target) {
  if (!target) return null;
  const sec = qpgPaper.sections[target.secIdx];
  if (!sec) return null;
  if (target.qIdx == null) {
    return { parent: sec, key: 'image' };
  }
  const q = sec.questions[target.qIdx];
  if (!q) return null;
  if (target.subIdx != null && q.subQuestions && q.subQuestions[target.subIdx]) {
    return { parent: q.subQuestions[target.subIdx], key: 'image' };
  }
  if (target.optIdx != null && q.options && q.options[target.optIdx]) {
    return { parent: q.options[target.optIdx], key: 'image' };
  }
  if (target.pairIdx != null && q.pairs && q.pairs[target.pairIdx]) {
    return { parent: q.pairs[target.pairIdx], key: target.matchSide === 'right' ? 'rightImage' : 'leftImage' };
  }
  return { parent: q, key: 'image' };
}

function qpgRender8Handles(targetExpr) {
  const resizeCircles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(dir =>
    `<div class="qpg-img-h ${dir}" title="Drag circle to resize" onmousedown="startQpgImageResize(event, ${targetExpr}, '${dir}')" ontouchstart="startQpgImageResize(event, ${targetExpr}, '${dir}')"></div>`
  ).join('');
  const rotateHandle = `<div class="qpg-img-rot-stem"></div><div class="qpg-img-rot" title="Drag to rotate" onmousedown="startQpgImageRotate(event, ${targetExpr})" ontouchstart="startQpgImageRotate(event, ${targetExpr})"><i class="fas fa-redo-alt"></i></div>`;
  return rotateHandle + resizeCircles;
}

function qpgRenderImageWidget(imgObj, targetExpr) {
  if (!imgObj || !imgObj.dataUrl) {
    return `
      <span style="display:inline-flex;gap:4px;align-items:center;flex-wrap:wrap;">
        <button type="button" class="qpg-img-add-btn" onclick="openQpgImageModal(${targetExpr})">
          <i class="fas fa-camera"></i> + Image (2×2 cm)
        </button>
        <button type="button" class="qpg-img-add-btn" style="background:#f0fdf4;border-color:#86efac;color:#15803d;" title="Insert resizable WhatsApp Emoji (drag corners to resize)" onclick="openQpgSharedEmojiModal('direct-image', ${targetExpr})">
          <i class="far fa-smile"></i> Emoji
        </button>
      </span>
    `;
  }
  const w = Number(imgObj.widthCm || 2).toFixed(2).replace(/\.00$/, '');
  const h = Number(imgObj.heightCm || 2).toFixed(2).replace(/\.00$/, '');
  const rot = Number(imgObj.rotateDeg || 0);
  const rotStyle = rot ? `transform:rotate(${rot}deg);` : '';
  return `
    <div class="qpg-img-box" tabindex="0" onclick="qpgSelectImageBox(event, ${targetExpr})" style="width:${w}cm;height:${h}cm;${rotStyle}" data-target='${targetExpr}'>
      <img src="${imgObj.dataUrl}" alt="Question diagram" draggable="false">
      <span class="qpg-img-size-badge">${w}×${h} cm${rot ? ` • ${rot}°` : ''}</span>
      <div class="qpg-img-actions">
        <button type="button" title="Reset 2×2 cm" onclick="qpgResetImageSize(${targetExpr})">2×2</button>
        <button type="button" title="Change / Crop" onclick="openQpgImageModal(${targetExpr})"><i class="fas fa-crop-alt"></i></button>
        <button type="button" title="Remove Image" onclick="qpgRemoveImage(${targetExpr})">×</button>
      </div>
      ${qpgRender8Handles(targetExpr)}
    </div>
  `;
}

function qpgResetImageSize(target) {
  const ref = qpgGetImageObjRef(target);
  if (!ref || !ref.parent[ref.key]) return;
  qpgPushUndoState();
  ref.parent[ref.key].widthCm = 2;
  ref.parent[ref.key].heightCm = 2;
  ref.parent[ref.key].rotateDeg = 0;
  renderQpgSections();
}

function qpgRemoveImage(target) {
  const ref = qpgGetImageObjRef(target);
  if (!ref) return;
  qpgPushUndoState();
  ref.parent[ref.key] = null;
  qpgSelectedImgTarget = null;
  renderQpgSections();
}

function startQpgFreeImgDrag(ev, secIdx, qIdx) {
  ev.preventDefault();
  ev.stopPropagation();
  qpgSelectImageBox({ currentTarget: ev.currentTarget }, { secIdx, qIdx });
  qpgPushUndoState();
  const imgWrap = ev.currentTarget;
  const box = imgWrap.closest('.qpg-free-drag-box');
  const q = qpgPaper.sections[secIdx] && qpgPaper.sections[secIdx].questions[qIdx];
  if (!box || !q) return;
  const pt = ev.touches ? ev.touches[0] : ev;
  const startX = pt.clientX;
  const startY = pt.clientY;
  const boxRect = box.getBoundingClientRect();
  const initX = Number(q.imgX ?? 10);
  const initY = Number(q.imgY ?? 15);
  const onMove = (mEv) => {
    const mPt = mEv.touches ? mEv.touches[0] : mEv;
    const dxPct = ((mPt.clientX - startX) / Math.max(100, boxRect.width)) * 100;
    const dyPct = ((mPt.clientY - startY) / Math.max(80, boxRect.height)) * 100;
    q.imgX = Math.max(0, Math.min(85, Math.round((initX + dxPct) * 10) / 10));
    q.imgY = Math.max(0, Math.min(85, Math.round((initY + dyPct) * 10) / 10));
    imgWrap.style.left = `${q.imgX}%`;
    imgWrap.style.top = `${q.imgY}%`;
  };
  const onEnd = () => {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onEnd);
    document.removeEventListener('touchmove', onMove);
    document.removeEventListener('touchend', onEnd);
    scheduleQpgPreviewRefresh();
  };
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onEnd);
  document.addEventListener('touchmove', onMove, { passive: false });
  document.addEventListener('touchend', onEnd);
}

function handleQpgDirectImgUpload(input, secIdx, qIdx, defW = 5, defH = 4) {
  const file = input && input.files && input.files[0];
  const sec = qpgPaper.sections[secIdx];
  const q = sec && sec.questions[qIdx];
  if (!file || !q) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    const dataUrl = e.target.result;
    const probe = new Image();
    probe.onload = () => {
      let wCm = defW;
      let hCm = defH;
      if (probe.naturalWidth > 0 && probe.naturalHeight > 0) {
        const aspect = probe.naturalWidth / probe.naturalHeight;
        if (sec.mode === 'fullpageimage') {
          hCm = Math.min(16, Math.max(6, defH));
          wCm = Math.round(Math.min(18, Math.max(4, hCm * aspect)) * 10) / 10;
          if (wCm > 16) {
            wCm = 16;
            hCm = Math.round((wCm / aspect) * 10) / 10;
          }
        } else {
          hCm = defH;
          wCm = Math.round(Math.min(14, Math.max(2, hCm * aspect)) * 10) / 10;
        }
      }
      q.image = { dataUrl, widthCm: wCm, heightCm: hCm, rotateDeg: 0 };
      if (sec.mode === 'fullpageimage') {
        if (q.imgX == null) q.imgX = 0;
        if (q.imgY == null) q.imgY = 0;
      } else {
        if (q.imgX == null) q.imgX = 10;
        if (q.imgY == null) q.imgY = 18;
      }
      renderQpgSections();
    };
    probe.onerror = () => {
      q.image = { dataUrl, widthCm: defW, heightCm: defH, rotateDeg: 0 };
      if (q.imgX == null) q.imgX = 10;
      if (q.imgY == null) q.imgY = 12;
      renderQpgSections();
    };
    probe.src = dataUrl;
  };
  reader.readAsDataURL(file);
  input.value = '';
}

function startQpgImageResize(ev, target, dir = 'se') {
  ev.preventDefault();
  ev.stopPropagation();
  const handle = ev.currentTarget;
  const box = handle.closest('.qpg-img-box');
  if (!box) return;
  const ref = qpgGetImageObjRef(target);
  if (!ref || !ref.parent[ref.key]) return;
  qpgSelectImageBox({ currentTarget: box }, target);
  qpgPushUndoState();

  const pt = ev.touches ? ev.touches[0] : ev;
  const startX = pt.clientX;
  const startY = pt.clientY;
  const startW = box.getBoundingClientRect().width;
  const startH = box.getBoundingClientRect().height;
  const PX_PER_CM = 37.795;

  const dragStage = box.closest('.qpg-free-drag-box');
  const stageRect = dragStage ? dragStage.getBoundingClientRect() : null;
  const qObj = (target && target.secIdx !== undefined && target.qIdx !== undefined)
    ? (qpgPaper.sections[target.secIdx] && qpgPaper.sections[target.secIdx].questions[target.qIdx])
    : null;
  const initLeftPct = qObj ? Number(qObj.imgX ?? 10) : 0;
  const initTopPct = qObj ? Number(qObj.imgY ?? 10) : 0;

  const badge = box.querySelector('.qpg-img-size-badge');
  const chgW = dir.includes('e') || dir.includes('w');
  const chgH = dir.includes('n') || dir.includes('s');
  const isCorner = chgW && chgH;
  const signW = dir.includes('w') ? -1 : 1;
  const signH = dir.includes('n') ? -1 : 1;
  const aspect = startH > 0 ? startW / startH : 1;

  const onMove = (moveEv) => {
    if (moveEv.cancelable) moveEv.preventDefault();
    const mPt = moveEv.touches ? moveEv.touches[0] : moveEv;
    const dx = mPt.clientX - startX;
    const dy = mPt.clientY - startY;

    let newWpx = chgW ? Math.max(38, Math.min(720, startW + signW * dx)) : startW;
    let newHpx = chgH ? Math.max(38, Math.min(920, startH + signH * dy)) : startH;
    if (isCorner) {
      if (Math.abs(dx) >= Math.abs(dy)) {
        newHpx = Math.max(38, Math.min(920, newWpx / aspect));
      } else {
        newWpx = Math.max(38, Math.min(720, newHpx * aspect));
      }
    }

    const wCm = Math.round((newWpx / PX_PER_CM) * 10) / 10;
    const hCm = Math.round((newHpx / PX_PER_CM) * 10) / 10;
    box.style.width = `${wCm}cm`;
    box.style.height = `${hCm}cm`;
    ref.parent[ref.key].widthCm = wCm;
    ref.parent[ref.key].heightCm = hCm;

    // Anchor opposite side when dragging left ('w') or top ('n') handles like MS Word
    if (dragStage && stageRect && qObj) {
      if (dir.includes('w') && stageRect.width > 0) {
        const deltaW = newWpx - startW;
        const nextLeft = Math.max(0, Math.min(90, initLeftPct - (deltaW / stageRect.width) * 100));
        qObj.imgX = Math.round(nextLeft * 10) / 10;
        box.style.left = `${qObj.imgX}%`;
      }
      if (dir.includes('n') && stageRect.height > 0) {
        const deltaH = newHpx - startH;
        const nextTop = Math.max(2, Math.min(90, initTopPct - (deltaH / stageRect.height) * 100));
        qObj.imgY = Math.round(nextTop * 10) / 10;
        box.style.top = `${qObj.imgY}%`;
      }
    }

    const rot = Number(ref.parent[ref.key].rotateDeg || 0);
    if (badge) badge.textContent = `${wCm}×${hCm} cm${rot ? ` • ${rot}°` : ''}`;
    const qBox = box.closest('.qpg-question-box');
    if (qBox) {
      const wInp = qBox.querySelector('.qpg-fp-w-input');
      const hInp = qBox.querySelector('.qpg-fp-h-input');
      if (wInp) wInp.value = wCm;
      if (hInp) hInp.value = hCm;
    }
  };

  const onEnd = () => {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onEnd);
    document.removeEventListener('touchmove', onMove);
    document.removeEventListener('touchend', onEnd);
    scheduleQpgPreviewRefresh();
  };

  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onEnd);
  document.addEventListener('touchmove', onMove, { passive: false });
  document.addEventListener('touchend', onEnd);
}

function startQpgImageRotate(ev, target) {
  ev.preventDefault();
  ev.stopPropagation();
  const handle = ev.currentTarget;
  const box = handle.closest('.qpg-img-box');
  if (!box) return;
  const ref = qpgGetImageObjRef(target);
  if (!ref || !ref.parent[ref.key]) return;
  qpgSelectImageBox({ currentTarget: box }, target);
  qpgPushUndoState();

  const rect = box.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const badge = box.querySelector('.qpg-img-size-badge');

  const onMove = (moveEv) => {
    if (moveEv.cancelable) moveEv.preventDefault();
    const mPt = moveEv.touches ? moveEv.touches[0] : moveEv;
    let deg = Math.round((Math.atan2(mPt.clientY - cy, mPt.clientX - cx) * 180) / Math.PI + 90);
    if (deg > 180) deg -= 360;
    if (deg < -180) deg += 360;
    for (const snap of [0, 90, -90, 180, -180]) {
      if (Math.abs(deg - snap) <= 4) {
        deg = snap === -180 ? 180 : snap;
        break;
      }
    }
    ref.parent[ref.key].rotateDeg = deg;
    box.style.transform = `rotate(${deg}deg)`;
    if (badge) {
      const wCm = Number(ref.parent[ref.key].widthCm || 2);
      const hCm = Number(ref.parent[ref.key].heightCm || 2);
      badge.textContent = `${wCm}×${hCm} cm${deg ? ` • ${deg}°` : ''}`;
    }
  };

  const onEnd = () => {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onEnd);
    document.removeEventListener('touchmove', onMove);
    document.removeEventListener('touchend', onEnd);
    scheduleQpgPreviewRefresh();
  };

  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onEnd);
  document.addEventListener('touchmove', onMove, { passive: false });
  document.addEventListener('touchend', onEnd);
}

function renderQpgSections() {
  const container = document.getElementById('qpgSectionsContainer');
  if (!container) return;

  const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  const subLetters = 'abcdefghijklmnopqrstuvwxyz';

  if (!qpgPaper.sections || qpgPaper.sections.length === 0) {
    container.innerHTML = `
      <div style="padding:20px;border:1px dashed #cbd5e1;border-radius:10px;background:#f8fafc;text-align:center;color:#64748b;">
        No sections yet. Select a Question Type above and click <strong>+ Add Section</strong>, or click <strong>Maths AI Worksheet</strong>.
      </div>
    `;
    updateQpgTotalBadge();
    applyQpgPermissionState();
    return;
  }

  container.innerHTML = qpgPaper.sections.map((sec, secIdx) => {
    const secMarks = (sec.questions || []).reduce((s, q) => s + (Number(q.marks) || 0), 0);
    const qCount = (sec.questions || []).length;
    return `
      <div class="qpg-section-card ${sec.collapsed ? 'is-collapsed' : ''}" data-sec-idx="${secIdx}" ondragstart="qpgOnSecDragStart(event, ${secIdx})" ondragover="event.preventDefault()" ondrop="qpgOnSecDrop(event, ${secIdx})" ondragend="this.draggable=false">
        <div class="qpg-section-head" ${sec.collapsed ? `onclick="toggleQpgSectionCollapse(${secIdx})" style="cursor:pointer;"` : ''}>
          <div style="display:flex;align-items:center;gap:6px;flex:1;flex-wrap:wrap;min-width:0;">
            <span class="qpg-sec-grip" onmousedown="this.closest('.qpg-section-card').draggable=true" ontouchstart="qpgStartSecTouchDrag(event, ${secIdx})" onclick="event.stopPropagation()" title="Drag to reorder section" style="color:#94a3b8;font-size:0.85rem;"><i class="fas fa-grip-vertical"></i></span>
            <button type="button" class="qpg-mini-btn" onclick="event.stopPropagation(); qpgMoveSection(${secIdx}, ${secIdx - 1})" ${secIdx === 0 ? 'disabled' : ''} title="Move section up" style="padding:3px 7px;font-size:0.75rem;">↑</button>
            <button type="button" class="qpg-mini-btn" onclick="event.stopPropagation(); qpgMoveSection(${secIdx}, ${secIdx + 1})" ${secIdx === qpgPaper.sections.length - 1 ? 'disabled' : ''} title="Move section down" style="padding:3px 7px;font-size:0.75rem;">↓</button>
            <button type="button" class="qpg-mini-btn" onclick="event.stopPropagation(); toggleQpgSectionCollapse(${secIdx})" title="${sec.collapsed ? 'Expand section' : 'Hide section'}" style="padding:2px 6px;font-size:0.7rem;">
              <i class="fas ${sec.collapsed ? 'fa-chevron-right' : 'fa-chevron-down'}"></i>
            </button>
            <span class="qpg-roman-badge" style="${sec.collapsed ? 'padding:2px 7px;font-size:0.72rem;' : ''}">${roman[secIdx] || (secIdx + 1)}.</span>
            ${sec.collapsed ? `
              <span style="font-weight:700;font-size:0.8rem;color:#1e293b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${qpgEscape(sec.heading || sec.questionType)}</span>
            ` : `
              <input type="text" value="${qpgEscape(sec.heading)}" placeholder="Section heading..."
                oninput="qpgPaper.sections[${secIdx}].heading = this.value; scheduleQpgPreviewRefresh();"
                style="flex:1;min-width:140px;padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font-weight:700;font-size:0.84rem;">
            `}
            ${!sec.collapsed && (sec.mode === 'standard' || sec.mode === 'mathmissing' || sec.mode === 'mathbetween' || sec.mode === 'mathcompare' || sec.mode === 'mathhorizontal' || sec.mode === 'wordgrid' || (sec.questions || []).some(q => /_/.test(String((q && q.text) || '')))) ? `
              <label title="Width of dash / blank lines (_) in this section (e.g. 2 for __)" style="display:inline-flex;align-items:center;gap:4px;font-size:0.72rem;font-weight:700;color:#334155;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:3px 7px;">
                Dash Width:
                <input type="number" min="1" max="14" value="${sec.blankUnderscores || ''}" placeholder="Auto"
                  oninput="const v=parseInt(this.value,10); qpgPaper.sections[${secIdx}].blankUnderscores=(v>=1&&v<=14)?v:''; scheduleQpgPreviewRefresh();"
                  style="width:46px;padding:1px 4px;border:1px solid #cbd5e1;border-radius:4px;text-align:center;font-weight:700;font-size:0.74rem;">
              </label>
            ` : ''}
            ${!sec.collapsed && sec.mode === 'standard' ? `
              <select onchange="qpgPaper.sections[${secIdx}].answerStyle = this.value; renderQpgSections(); scheduleQpgPreviewRefresh();" title="Answer line / box style"
                style="padding:4px 7px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.74rem;font-weight:600;background:#f8fafc;">
                <option value="ans-line" ${(sec.answerStyle || 'none') === 'ans-line' ? 'selected' : ''}>Ans. : _____</option>
                <option value="inline-ans" ${sec.answerStyle === 'inline-ans' ? 'selected' : ''}>Inline Ans.: _____</option>
                <option value="right-box" ${sec.answerStyle === 'right-box' ? 'selected' : ''}>Right Box [  ]</option>
                <option value="right-2cm-line" ${sec.answerStyle === 'right-2cm-line' ? 'selected' : ''}>Right Line (2cm)</option>
                <option value="inline-blank" ${sec.answerStyle === 'inline-blank' ? 'selected' : ''}>Inline Blank [____]</option>
                <option value="none" ${(sec.answerStyle || 'none') === 'none' ? 'selected' : ''}>Question Only</option>
              </select>
              ${(sec.answerStyle || 'none') === 'ans-line' ? `
                <label style="display:inline-flex;align-items:center;gap:4px;font-size:0.72rem;font-weight:700;color:#334155;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:3px 7px;">
                  Lines:
                  <input type="number" min="1" max="20" value="${Number(sec.ansLines) || 1}"
                    oninput="qpgPaper.sections[${secIdx}].ansLines = Math.max(1, Math.min(20, parseInt(this.value,10)||1)); scheduleQpgPreviewRefresh();"
                    style="width:42px;padding:1px 4px;border:1px solid #cbd5e1;border-radius:4px;text-align:center;font-weight:700;font-size:0.74rem;">
                </label>
              ` : ''}
              ${/fill in/i.test(sec.questionType || '') ? `
                <select onchange="qpgPaper.sections[${secIdx}].gridCols = Number(this.value)||1; scheduleQpgPreviewRefresh();" title="Questions per row"
                  style="padding:4px 7px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.74rem;font-weight:700;background:#f8fafc;color:#1e293b;">
                  <option value="1" ${Number(sec.gridCols || 1) === 1 ? 'selected' : ''}>1 / row</option>
                  <option value="2" ${Number(sec.gridCols || 1) === 2 ? 'selected' : ''}>2 / row</option>
                  <option value="3" ${Number(sec.gridCols || 1) === 3 ? 'selected' : ''}>3 / row</option>
                  <option value="4" ${Number(sec.gridCols || 1) === 4 ? 'selected' : ''}>4 / row</option>
                </select>
              ` : ''}
            ` : ''}
            ${!sec.collapsed && sec.mode === 'letterwriting' ? `
              <label style="display:inline-flex;align-items:center;gap:4px;font-size:0.72rem;font-weight:700;color:#334155;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:3px 7px;">
                Body Lines:
                <input type="number" min="2" max="16" value="${Number(sec.ansLines) || 6}"
                  oninput="qpgPaper.sections[${secIdx}].ansLines = Math.max(2, Math.min(16, parseInt(this.value,10)||6)); scheduleQpgPreviewRefresh();"
                  style="width:42px;padding:1px 4px;border:1px solid #cbd5e1;border-radius:4px;text-align:center;font-weight:700;font-size:0.74rem;">
              </label>
              <label style="display:inline-flex;align-items:center;gap:4px;font-size:0.72rem;font-weight:700;color:#334155;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:3px 7px;cursor:pointer;">
                <input type="checkbox" ${sec.showLetterFormat !== false ? 'checked' : ''} onchange="qpgPaper.sections[${secIdx}].showLetterFormat = this.checked; scheduleQpgPreviewRefresh();">
                Letter Format
              </label>
            ` : ''}
            ${!sec.collapsed && sec.mode === 'mcq' ? `
              <select onchange="qpgPaper.sections[${secIdx}].mcqLayout = this.value; scheduleQpgPreviewRefresh();" title="MCQ Option Layout"
                style="padding:4px 7px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.74rem;font-weight:600;background:#f8fafc;">
                <option value="grid" ${(sec.mcqLayout || 'grid') === 'grid' ? 'selected' : ''}>(a) (b) / (c) (d) Grid</option>
                <option value="inline" ${sec.mcqLayout === 'inline' ? 'selected' : ''}>(a) (b) (c) (d) Continue</option>
                <option value="vertical" ${sec.mcqLayout === 'vertical' ? 'selected' : ''}>(a) / (b) / (c) / (d) List</option>
              </select>
              <label style="display:inline-flex;align-items:center;gap:4px;font-size:0.74rem;font-weight:700;color:#334155;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:3px 8px;cursor:pointer;">
                <input type="checkbox" ${sec.mcqTickBox ? 'checked' : ''} onchange="qpgPaper.sections[${secIdx}].mcqTickBox = this.checked; scheduleQpgPreviewRefresh();" style="width:auto!important;height:auto!important;margin:0!important;padding:0!important;">
                Tick Box &#9744;
              </label>
            ` : ''}
            ${!sec.collapsed && (sec.mode === 'wordgrid' || sec.mode === 'pictures' || sec.mode === 'mathbetween' || sec.mode === 'mathcompare' || sec.mode === 'mathvertical' || sec.mode === 'mathabacus' || sec.mode === 'mathhorizontal' || sec.mode === 'mathlongdiv' || sec.mode === 'letterbeforeafter' || sec.mode === 'mathtables') ? `
              <select onchange="qpgPaper.sections[${secIdx}].gridCols = Number(this.value) || 2; scheduleQpgPreviewRefresh();" title="Columns per row"
                style="padding:4px 7px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.74rem;font-weight:600;background:#f8fafc;">
                ${sec.mode === 'wordgrid' ? `<option value="1" ${Number(sec.gridCols || 2) === 1 ? 'selected' : ''}>1 Option / Row</option>` : ''}
                <option value="2" ${Number(sec.gridCols || (sec.mode === 'pictures' || sec.mode === 'mathvertical' || sec.mode === 'mathcompare' || sec.mode === 'mathlongdiv' || sec.mode === 'letterbeforeafter' || sec.mode === 'mathtables' ? 3 : 2)) === 2 ? 'selected' : ''}>2 Options / Row</option>
                <option value="3" ${Number(sec.gridCols || (sec.mode === 'pictures' || sec.mode === 'mathvertical' || sec.mode === 'mathcompare' || sec.mode === 'mathlongdiv' || sec.mode === 'letterbeforeafter' || sec.mode === 'mathtables' ? 3 : 2)) === 3 ? 'selected' : ''}>3 Options / Row</option>
                <option value="4" ${Number(sec.gridCols || (sec.mode === 'pictures' || sec.mode === 'mathvertical' || sec.mode === 'mathcompare' || sec.mode === 'mathlongdiv' || sec.mode === 'letterbeforeafter' || sec.mode === 'mathtables' ? 3 : 2)) === 4 ? 'selected' : ''}>4 Options / Row</option>
              </select>
              ${sec.mode === 'wordgrid' ? `
                <select onchange="qpgPaper.sections[${secIdx}].gridSymbol = this.value; scheduleQpgPreviewRefresh();" title="Separator symbol"
                  style="padding:4px 7px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.74rem;font-weight:600;background:#f8fafc;">
                  <option value=":" ${(sec.gridSymbol || '–') === ':' ? 'selected' : ''}>: (Colon)</option>
                  <option value="×" ${(sec.gridSymbol || '–') === '×' ? 'selected' : ''}>× (Opposite)</option>
                  <option value="–" ${(sec.gridSymbol || '–') === '–' ? 'selected' : ''}>– (Dash)</option>
                  <option value="=" ${sec.gridSymbol === '=' ? 'selected' : ''}>= (Equals)</option>
                </select>
              ` : ''}
              ${sec.mode === 'mathvertical' ? `
                <select onchange="qpgPaper.sections[${secIdx}].mathOp = this.value; scheduleQpgPreviewRefresh();" title="Operator"
                  style="padding:4px 7px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.74rem;font-weight:600;background:#f8fafc;">
                  <option value="+" ${(sec.mathOp || '+') === '+' ? 'selected' : ''}>+ Add</option>
                  <option value="–" ${sec.mathOp === '–' ? 'selected' : ''}>– Subtract</option>
                  <option value="×" ${sec.mathOp === '×' ? 'selected' : ''}>× Multiply</option>
                </select>
                <label style="display:inline-flex;align-items:center;gap:4px;font-size:0.72rem;font-weight:700;color:#334155;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:3px 7px;cursor:pointer;">
                  <input type="checkbox" ${sec.mathCarryBox ? 'checked' : ''} onchange="qpgPaper.sections[${secIdx}].mathCarryBox = this.checked; scheduleQpgPreviewRefresh();">
                  Carry Box
                </label>
                <label style="display:inline-flex;align-items:center;gap:4px;font-size:0.72rem;font-weight:700;color:#334155;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:3px 7px;cursor:pointer;">
                  <input type="checkbox" ${sec.mathPlaceValue ? 'checked' : ''} onchange="qpgPaper.sections[${secIdx}].mathPlaceValue = this.checked; scheduleQpgPreviewRefresh();">
                  H T O
                </label>
              ` : ''}
              ${sec.mode === 'mathtables' ? `
                <label style="display:inline-flex;align-items:center;gap:4px;font-size:0.72rem;font-weight:700;color:#334155;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:3px 7px;cursor:pointer;">
                  <input type="checkbox" ${sec.showFirstRow !== false ? 'checked' : ''} onchange="qpgPaper.sections[${secIdx}].showFirstRow = this.checked; scheduleQpgPreviewRefresh();">
                  Show 1st Row
                </label>
              ` : ''}
            ` : ''}
            ${!sec.collapsed && sec.mode === 'mathnumberline' ? `
              <select onchange="const s=qpgPaper.sections[${secIdx}]; const oldH=s.heading||''; s.mathOp=this.value; const map={'+':'Add using a number line.','–':'Subtract using a number line.','×':'Multiply using a number line.','÷':'Divide using a number line.'}; if(!oldH||Object.values(map).includes(oldH)||oldH.includes('number line')) s.heading=map[this.value]||s.heading; renderQpgSections(); scheduleQpgPreviewRefresh();" title="Operation"
                style="padding:4px 7px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.74rem;font-weight:600;background:#f8fafc;">
                <option value="+" ${(sec.mathOp || '+') === '+' ? 'selected' : ''}>+ Addition</option>
                <option value="–" ${sec.mathOp === '–' ? 'selected' : ''}>– Subtraction</option>
                <option value="×" ${sec.mathOp === '×' ? 'selected' : ''}>× Multiplication</option>
                <option value="÷" ${sec.mathOp === '÷' ? 'selected' : ''}>÷ Division</option>
              </select>
              <label style="display:inline-flex;align-items:center;gap:4px;font-size:0.72rem;font-weight:700;color:#334155;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:3px 7px;">
                0 to
                <input type="number" min="5" max="30" value="${Number(sec.nlMax) || 17}"
                  oninput="qpgPaper.sections[${secIdx}].nlMax = Math.max(5, Math.min(30, parseInt(this.value,10)||17)); scheduleQpgPreviewRefresh();"
                  style="width:44px;padding:2px 4px;border:1px solid #cbd5e1;border-radius:4px;text-align:center;font-weight:700;font-size:0.74rem;">
              </label>
            ` : ''}
            ${!sec.collapsed && sec.mode === 'mathorder' ? `
              <select onchange="const s=qpgPaper.sections[${secIdx}]; s.heading=this.value; renderQpgSections(); scheduleQpgPreviewRefresh();" title="Order type"
                style="padding:4px 7px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.74rem;font-weight:600;background:#f8fafc;">
                <option value="Write the numbers in ascending order (Small to Big):" ${(sec.heading || '').toLowerCase().includes('ascending') ? 'selected' : ''}>Ascending (Small → Big)</option>
                <option value="Write the numbers in descending order (Big to Small):" ${(sec.heading || '').toLowerCase().includes('descending') ? 'selected' : ''}>Descending (Big → Small)</option>
              </select>
            ` : ''}
            ${!sec.collapsed && sec.mode === 'lettergrid' ? `
              <select onchange="const v=this.value.split(','); const s=qpgPaper.sections[${secIdx}]; s.gridRows=Number(v[0]); s.gridCols=Number(v[1]); if(v[2]) s.heading=v[2]; renderQpgSections(); scheduleQpgPreviewRefresh();" title="Grid Preset"
                style="padding:4px 7px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.74rem;font-weight:600;background:#f8fafc;">
                <option value="">Preset...</option>
                <option value="2,13,Write the A – Z capital letters:">English A–Z (2×13)</option>
                <option value="2,13,Write the a – z small letters:">English a–z (2×13)</option>
                <option value="5,10,ಕನ್ನಡ ವರ್ಣಮಾಲೆಯನ್ನು ಬರೆಯಿರಿ:">Kannada ಅ–ಳ (5×10)</option>
                <option value="5,10,हिन्दी वर्णमाला लिखिए:">Hindi अ–ज्ञ (5×10)</option>
              </select>
              <label style="display:inline-flex;align-items:center;gap:3px;font-size:0.72rem;font-weight:700;color:#334155;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:3px 6px;">
                Rows: <input type="number" min="1" max="8" value="${Number(sec.gridRows) || 2}" oninput="qpgPaper.sections[${secIdx}].gridRows=Math.max(1,Math.min(8,parseInt(this.value,10)||2)); scheduleQpgPreviewRefresh();" style="width:38px;padding:1px 3px;border:1px solid #cbd5e1;border-radius:4px;text-align:center;font-weight:700;">
              </label>
              <label style="display:inline-flex;align-items:center;gap:3px;font-size:0.72rem;font-weight:700;color:#334155;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:3px 6px;">
                Cols: <input type="number" min="4" max="15" value="${Number(sec.gridCols) || 13}" oninput="qpgPaper.sections[${secIdx}].gridCols=Math.max(4,Math.min(15,parseInt(this.value,10)||13)); scheduleQpgPreviewRefresh();" style="width:42px;padding:1px 3px;border:1px solid #cbd5e1;border-radius:4px;text-align:center;font-weight:700;">
              </label>
            ` : ''}
            ${!sec.collapsed && sec.mode === 'mathexpand' ? `
              <select onchange="qpgPaper.sections[${secIdx}].expandBoxes = Number(this.value) || 3; renderQpgSections(); scheduleQpgPreviewRefresh();" title="Number of expand boxes"
                style="padding:4px 7px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.74rem;font-weight:600;background:#f8fafc;">
                <option value="2" ${Number(sec.expandBoxes || 3) === 2 ? 'selected' : ''}>2 Boxes (T + O)</option>
                <option value="3" ${Number(sec.expandBoxes || 3) === 3 ? 'selected' : ''}>3 Boxes (H + T + O)</option>
                <option value="4" ${Number(sec.expandBoxes || 3) === 4 ? 'selected' : ''}>4 Boxes (Th + H + T + O)</option>
              </select>
            ` : ''}
            ${sec.collapsed ? `
              <span class="qpg-type-tag" style="padding:2px 7px;font-size:0.68rem;">${qpgEscape(sec.questionType)} (${qCount})</span>
            ` : `
              <select onchange="qpgChangeSectionType(${secIdx}, this.value)" title="Change Section Type"
                style="padding:3px 8px;border:1px solid #ddd6fe;border-radius:999px;background:#ede9fe;color:#5b21b6;font-size:0.72rem;font-weight:700;cursor:pointer;max-width:190px;">
                ${qpgBuildTypeSelectOptions(sec.questionType)}
              </select>
            `}
            ${!sec.collapsed ? `
              <label style="display:inline-flex;align-items:center;gap:4px;font-size:0.72rem;font-weight:700;color:#475569;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:3px 7px;cursor:pointer;" title="Arrange questions / consecutive sections side-by-side when space allows">
                <input type="checkbox" ${sec.sideBySide ? 'checked' : ''} onchange="qpgPaper.sections[${secIdx}].sideBySide = this.checked; scheduleQpgPreviewRefresh();" style="width:auto!important;height:auto!important;margin:0!important;padding:0!important;">
                Side-by-Side
              </label>
            ` : ''}
            ${!sec.collapsed && secIdx > 0 ? `
              <label style="display:inline-flex;align-items:center;gap:4px;font-size:0.72rem;font-weight:700;color:#475569;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:3px 7px;cursor:pointer;" title="Start this section on a new page">
                <input type="checkbox" ${sec.pageBreakBefore ? 'checked' : ''} onchange="qpgPaper.sections[${secIdx}].pageBreakBefore = this.checked; scheduleQpgPreviewRefresh();" style="width:auto!important;height:auto!important;margin:0!important;padding:0!important;">
                New Page
              </label>
            ` : ''}
            ${!sec.collapsed ? `
              <button type="button" class="qpg-mini-btn" onclick="event.stopPropagation(); openQpgSectionEmojiModal(${secIdx})" title="Add resizable WhatsApp Emoji or Text Emoji to this section" style="padding:3px 8px;font-size:0.72rem;background:#f0fdf4;border-color:#86efac;color:#15803d;font-weight:700;">
                <i class="far fa-smile"></i> Emoji
              </button>
            ` : ''}
            <span class="qpg-marks-tag" style="${sec.collapsed ? 'padding:2px 7px;font-size:0.68rem;' : ''}">${secMarks}M</span>
          </div>
          <button type="button" class="lc-inline-btn" onclick="event.stopPropagation(); qpgRemoveSection(${secIdx})" style="padding:${sec.collapsed ? '2px 6px' : '4px 8px'};border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;font-size:0.72rem;font-weight:700;">
            <i class="fas fa-trash"></i>
          </button>
        </div>
        ${sec.collapsed ? '' : `
          ${(String(qpgPaper.subject || '').toLowerCase().includes('math') || String(sec.mode || '').startsWith('math')) ? `
            <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-bottom:8px;padding:5px 8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;">
              <span style="font-size:0.7rem;font-weight:700;color:#64748b;margin-right:2px;">Math:</span>
              ${[
                { lbl: 'x²', val: '^2', title: 'Square (^2)' },
                { lbl: 'x³', val: '^3', title: 'Cube (^3)' },
                { lbl: '√', val: '√', title: 'Square root (e.g. √25)' },
                { lbl: '√( )', val: '√()', title: 'Square root of expression (e.g. √(3/4))' },
                { lbl: '∛', val: '∛', title: 'Cube root (e.g. ∛27)' },
                { lbl: 'a/b', val: '/', title: 'Rational number / fraction (e.g. 3/4)' },
                { lbl: '×', val: '×', title: 'Multiply' },
                { lbl: '÷', val: '÷', title: 'Divide' },
                { lbl: '±', val: '±', title: 'Plus-minus' },
                { lbl: '≤', val: '≤', title: 'Less than or equal' },
                { lbl: '≥', val: '≥', title: 'Greater than or equal' },
                { lbl: '≠', val: '≠', title: 'Not equal' },
                { lbl: '∠', val: '∠', title: 'Angle (e.g. ∠ABC)' },
                { lbl: '△', val: '△', title: 'Triangle (e.g. △ABC)' },
                { lbl: '°', val: '°', title: 'Degree (e.g. 90°)' },
                { lbl: '⊥', val: '⊥', title: 'Perpendicular (AB ⊥ CD)' },
                { lbl: '∥', val: '∥', title: 'Parallel (AB ∥ CD)' },
                { lbl: '≅', val: '≅', title: 'Congruent (△ABC ≅ △DEF)' },
                { lbl: '∼', val: '∼', title: 'Similar (△ABC ∼ △DEF)' },
                { lbl: 'π', val: 'π', title: 'Pi (π)' }
              ].map(b => `<button type="button" onmousedown="event.preventDefault()" onclick="qpgInsertMathSymbol('${b.val}')" title="${b.title}" style="padding:2px 7px;border:1px solid #cbd5e1;background:#fff;color:#1e293b;border-radius:5px;font-size:0.74rem;font-weight:700;cursor:pointer;width:auto!important;">${b.lbl}</button>`).join('')}
            </div>
          ` : ''}
          ${sec.mode === 'standard' ? `
            <div style="margin-bottom:8px;">
              <textarea rows="2" placeholder="Optional passage / paragraph before questions..."
                oninput="qpgPaper.sections[${secIdx}].passage = this.value; scheduleQpgPreviewRefresh();"
                style="width:100%;padding:6px 10px;border:1px dashed #cbd5e1;border-radius:6px;font-size:0.8rem;background:#f8fafc;">${qpgEscape(sec.passage || '')}</textarea>
            </div>
          ` : ''}
          <div style="margin-bottom:8px;padding:6px 8px;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:8px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span style="font-size:0.72rem;font-weight:700;color:#475569;">Main Question Image:</span>
            ${qpgRenderImageWidget(sec.image, `{secIdx:${secIdx}}`)}
          </div>

          <div class="qpg-questions-list">
            ${(sec.questions || []).map((q, qIdx) => {
              const qTarget = `{secIdx:${secIdx},qIdx:${qIdx}}`;
              const qTotal = (sec.questions || []).length;
              const wrapQ = (innerHtml) => `
                <div class="qpg-q-drag-wrap" data-sec-idx="${secIdx}" data-q-idx="${qIdx}" ondragstart="event.stopPropagation(); qpgOnQDragStart(event, ${secIdx}, ${qIdx})" ondragover="event.preventDefault(); event.stopPropagation();" ondrop="event.stopPropagation(); qpgOnQDrop(event, ${secIdx}, ${qIdx})" ondragend="this.draggable=false" style="display:flex;align-items:stretch;gap:4px;">
                  <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:3px 2px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;flex-shrink:0;">
                    <span class="qpg-q-grip" onmousedown="this.closest('.qpg-q-drag-wrap').draggable=true" ontouchstart="qpgStartQTouchDrag(event, ${secIdx}, ${qIdx})" title="Drag to reorder question" style="color:#64748b;font-size:0.85rem;"><i class="fas fa-grip-vertical"></i></span>
                    <button type="button" onclick="event.stopPropagation(); qpgMoveQuestion(${secIdx}, ${qIdx}, ${qIdx - 1})" ${qIdx === 0 ? 'disabled' : ''} title="Move up" style="border:none;background:transparent;color:#475569;cursor:pointer;font-size:0.75rem;padding:2px 5px;line-height:1;min-width:24px;min-height:22px;">▲</button>
                    <button type="button" onclick="event.stopPropagation(); qpgMoveQuestion(${secIdx}, ${qIdx}, ${qIdx + 1})" ${qIdx === qTotal - 1 ? 'disabled' : ''} title="Move down" style="border:none;background:transparent;color:#475569;cursor:pointer;font-size:0.75rem;padding:2px 5px;line-height:1;min-width:24px;min-height:22px;">▼</button>
                  </div>
                  <div style="flex:1;min-width:0;">${innerHtml}</div>
                </div>
              `;
              const renderSingleQ = () => {
              if (q.collapsed) {
                const previewTxt = String(q.text || '').trim() || (sec.mode === 'match' ? `${(q.pairs || []).length} match pairs` : '(No text yet)');
                return `
                  <div class="qpg-collapsed-q" onclick="toggleQpgQuestionCollapse(${secIdx}, ${qIdx})">
                    <div style="display:flex;align-items:center;gap:6px;min-width:0;flex:1;">
                      <span style="font-weight:800;color:#1e293b;">${qIdx + 1}.</span>
                      <span style="font-size:0.82rem;color:#334155;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${qpgEscape(previewTxt)}</span>
                      ${q.image && q.image.dataUrl ? '<i class="fas fa-image" style="color:#0284c7;font-size:0.76rem;" title="Has image"></i>' : ''}
                    </div>
                    <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                      <span style="font-size:0.72rem;font-weight:700;color:#15803d;background:#dcfce7;padding:2px 7px;border-radius:999px;">${q.marks ?? 1}M</span>
                      <span style="font-size:0.72rem;font-weight:700;color:#2563eb;"><i class="fas fa-edit"></i> Edit</span>
                    </div>
                  </div>
                `;
              }
              if (sec.mode === 'pictures') {
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;">
                      <div style="display:flex;align-items:center;gap:8px;flex:1;min-width:180px;">
                        <span style="font-weight:800;color:#1e293b;">Picture ${qIdx + 1}.</span>
                        ${qpgRenderImageWidget(q.image, qTarget)}
                      </div>
                      <div style="display:flex;align-items:center;gap:6px;">
                        <input type="number" min="0" step="0.25" value="${q.marks ?? 1}" title="Marks"
                          oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                          style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                        <span style="font-size:0.7rem;color:#64748b;">M</span>
                        <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete Picture"
                          style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                      </div>
                    </div>
                  </div>
                `;
              }
              if (sec.mode === 'wordgrid') {
                const sym = sec.gridSymbol || '–';
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:8px;align-items:center;">
                      <span style="font-weight:800;color:#1e293b;">${qIdx + 1}.</span>
                      <input type="text" value="${qpgEscape(q.text)}" placeholder="Enter word / letters (e.g. Up, Boy, L B L A)..."
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].text = this.value; scheduleQpgPreviewRefresh();"
                        style="flex:1;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.83rem;">
                      <span style="font-weight:800;color:#475569;font-size:0.9rem;">${qpgEscape(sym)}</span>
                      <span style="color:#94a3b8;font-size:0.82rem;">________</span>
                      <input type="number" min="0" step="0.25" value="${q.marks ?? 1}" title="Marks"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                        style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                      <span style="font-size:0.7rem;color:#64748b;">M</span>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                  </div>
                `;
              }

              if (sec.mode === 'mathbetween') {
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:8px;align-items:center;">
                      <span style="font-weight:800;color:#1e293b;">${qIdx + 1}.</span>
                      <input type="text" value="${qpgEscape(q.leftText || '')}" placeholder="Left (e.g. 281)"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].leftText = this.value; scheduleQpgPreviewRefresh();"
                        style="width:110px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.83rem;text-align:center;">
                      <span style="display:inline-block;width:36px;height:24px;border:1.5px solid #334155;border-radius:4px;background:#f8fafc;"></span>
                      <input type="text" value="${qpgEscape(q.rightText || '')}" placeholder="Right (e.g. 283)"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].rightText = this.value; scheduleQpgPreviewRefresh();"
                        style="width:110px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.83rem;text-align:center;">
                      <span style="flex:1;"></span>
                      <input type="number" min="0" step="0.25" value="${q.marks ?? 1}" title="Marks"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                        style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                      <span style="font-size:0.7rem;color:#64748b;">M</span>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                  </div>
                `;
              }

              if (sec.mode === 'mathorder') {
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:8px;align-items:center;">
                      <span style="font-weight:800;color:#1e293b;">${qIdx + 1}.</span>
                      <input type="text" value="${qpgEscape(q.text)}" placeholder="Enter numbers separated by space (e.g. 241 341 141 441 541)"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].text = this.value; scheduleQpgPreviewRefresh();"
                        style="flex:1;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.83rem;">
                      <input type="number" min="0" step="0.25" value="${q.marks ?? 1}" title="Marks"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                        style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                      <span style="font-size:0.7rem;color:#64748b;">M</span>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                  </div>
                `;
              }

              if (sec.mode === 'mathvertical') {
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:8px;align-items:center;">
                      <span style="font-weight:800;color:#1e293b;">${String.fromCharCode(97 + qIdx)}.</span>
                      <input type="text" value="${qpgEscape(q.text)}" placeholder="Enter rows separated by comma (e.g. 42, 36, 15 or 285, 142)"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].text = this.value; scheduleQpgPreviewRefresh();"
                        style="flex:1;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.83rem;">
                      <input type="number" min="0" step="0.25" value="${q.marks ?? 1}" title="Marks"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                        style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                      <span style="font-size:0.7rem;color:#64748b;">M</span>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                  </div>
                `;
              }

              if (sec.mode === 'mathexpand') {
                const boxCnt = Math.min(4, Math.max(2, Number(sec.expandBoxes) || 3));
                if (!Array.isArray(q.parts)) q.parts = [];
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                      <span style="font-weight:800;color:#1e293b;">${String.fromCharCode(97 + (qIdx % 26))}.</span>
                      <input type="text" value="${qpgEscape(q.text)}" placeholder="Number (e.g. 125)"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].text = this.value; scheduleQpgPreviewRefresh();"
                        style="width:86px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.83rem;text-align:center;font-weight:700;">
                      <span style="font-weight:800;color:#475569;">=</span>
                      ${Array.from({ length: boxCnt }).map((_, bIdx) => `
                        ${bIdx > 0 ? '<span style="font-weight:800;color:#6d28d9;">+</span>' : ''}
                        <input type="text" value="${qpgEscape(q.parts[bIdx] || '')}" placeholder="blank"
                          oninput="if(!Array.isArray(qpgPaper.sections[${secIdx}].questions[${qIdx}].parts))qpgPaper.sections[${secIdx}].questions[${qIdx}].parts=[]; qpgPaper.sections[${secIdx}].questions[${qIdx}].parts[${bIdx}] = this.value; scheduleQpgPreviewRefresh();"
                          style="width:66px;padding:5px 6px;border:1.5px solid #94a3b8;border-radius:5px;font-size:0.8rem;text-align:center;background:#fff;">
                      `).join('')}
                      <span style="flex:1;"></span>
                      <input type="number" min="0" step="0.25" value="${q.marks ?? 1}" title="Marks"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                        style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                      <span style="font-size:0.7rem;color:#64748b;">M</span>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                  </div>
                `;
              }

              if (sec.mode === 'mathabacus') {
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                      <span style="font-weight:800;color:#1e293b;">${String.fromCharCode(97 + (qIdx % 26))}.</span>
                      <label style="display:inline-flex;align-items:center;gap:4px;font-size:0.78rem;font-weight:700;color:#334155;">H:
                        <input type="number" min="0" max="9" value="${q.h ?? ''}" placeholder="0-9"
                          oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].h = Math.max(0, Math.min(9, parseInt(this.value,10)||0)); scheduleQpgPreviewRefresh();"
                          style="width:52px;padding:5px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;">
                      </label>
                      <label style="display:inline-flex;align-items:center;gap:4px;font-size:0.78rem;font-weight:700;color:#334155;">T:
                        <input type="number" min="0" max="9" value="${q.t ?? ''}" placeholder="0-9"
                          oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].t = Math.max(0, Math.min(9, parseInt(this.value,10)||0)); scheduleQpgPreviewRefresh();"
                          style="width:52px;padding:5px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;">
                      </label>
                      <label style="display:inline-flex;align-items:center;gap:4px;font-size:0.78rem;font-weight:700;color:#334155;">O:
                        <input type="number" min="0" max="9" value="${q.o ?? ''}" placeholder="0-9"
                          oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].o = Math.max(0, Math.min(9, parseInt(this.value,10)||0)); scheduleQpgPreviewRefresh();"
                          style="width:52px;padding:5px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;">
                      </label>
                      <span style="flex:1;"></span>
                      <input type="number" min="0" step="0.25" value="${q.marks ?? 0.5}" title="Marks"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                        style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                      <span style="font-size:0.7rem;color:#64748b;">M</span>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                  </div>
                `;
              }

              if (sec.mode === 'mathhorizontal') {
                const qtLow = (sec.questionType || '').toLowerCase();
                const horizPh = qtLow.includes('division') || qtLow.includes('divide')
                  ? 'e.g. 9 ÷ 3'
                  : (qtLow.includes('addition') || qtLow.includes('add')
                    ? 'e.g. 24 + 15'
                    : (qtLow.includes('subtraction') || qtLow.includes('subtract')
                      ? 'e.g. 48 - 19'
                      : 'e.g. 3 × 1'));
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                      <span style="font-weight:800;color:#1e293b;">${qIdx + 1}.</span>
                      <input type="text" id="qpgHorizInp_${secIdx}_${qIdx}" value="${qpgEscape(q.text)}" placeholder="${horizPh}"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].text = this.value; scheduleQpgPreviewRefresh();"
                        style="flex:1;min-width:110px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.83rem;">
                      ${['÷', '×', '+', '–'].map(sym => `
                        <button type="button" title="Insert ${sym}"
                          onclick="const inp=document.getElementById('qpgHorizInp_${secIdx}_${qIdx}'); if(inp){ const v=inp.value; const sep=(v&&!v.endsWith(' '))?' ':''; inp.value=v+sep+'${sym} '; qpgPaper.sections[${secIdx}].questions[${qIdx}].text=inp.value; inp.focus(); scheduleQpgPreviewRefresh(); }"
                          style="padding:3px 7px;border:1px solid #cbd5e1;background:#f8fafc;color:#1e293b;border-radius:5px;font-weight:800;font-size:0.82rem;cursor:pointer;">${sym}</button>
                      `).join('')}
                      <span style="font-weight:800;color:#475569;">=</span>
                      <span style="color:#94a3b8;font-size:0.82rem;">________</span>
                      <input type="number" min="0" step="0.25" value="${q.marks ?? 0.5}" title="Marks"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                        style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                      <span style="font-size:0.7rem;color:#64748b;">M</span>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                  </div>
                `;
              }

              if (sec.mode === 'mathnumberline') {
                const opSym = sec.mathOp || '+';
                const ph = opSym === '+' ? 'e.g. 5 + 4' : (opSym === '–' ? 'e.g. 9 – 3' : (opSym === '×' ? 'e.g. 2 × 4' : 'e.g. 12 ÷ 3'));
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                      <span style="font-weight:800;color:#1e293b;">${String.fromCharCode(97 + (qIdx % 26))})</span>
                      <input type="text" value="${qpgEscape(q.text)}" placeholder="${ph}"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].text = this.value; scheduleQpgPreviewRefresh();"
                        style="flex:1;min-width:120px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.83rem;font-weight:700;">
                      <span style="font-weight:800;color:#475569;">=</span>
                      <span style="display:inline-block;width:44px;height:24px;border:1.5px solid #6d28d9;border-radius:5px;background:#fff;"></span>
                      <input type="number" min="5" max="30" value="${q.maxNum ?? ''}" placeholder="0-${Number(sec.nlMax) || 17}" title="Optional custom max number for this line"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].maxNum = this.value ? Math.max(5, Math.min(30, parseInt(this.value,10)||17)) : ''; scheduleQpgPreviewRefresh();"
                        style="width:68px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-size:0.76rem;">
                      <input type="number" min="0" step="0.25" value="${q.marks ?? 1}" title="Marks"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                        style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                      <span style="font-size:0.7rem;color:#64748b;">M</span>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                  </div>
                `;
              }

              if (sec.mode === 'mathdivtable') {
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                      <span style="font-weight:800;color:#1e293b;">${qIdx + 1}.</span>
                      <input type="text" value="${qpgEscape(q.leftText ?? '÷ 2')}" placeholder="e.g. ÷ 2"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].leftText = this.value; scheduleQpgPreviewRefresh();"
                        style="width:70px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.83rem;text-align:center;font-weight:800;">
                      <input type="text" value="${qpgEscape(q.text)}" placeholder="Enter numbers (e.g. 6 0 8 10 14 4 2 12 16 18)"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].text = this.value; scheduleQpgPreviewRefresh();"
                        style="flex:1;min-width:160px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.83rem;">
                      <input type="number" min="0" step="0.25" value="${q.marks ?? 1}" title="Marks"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                        style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                      <span style="font-size:0.7rem;color:#64748b;">M</span>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                  </div>
                `;
              }

              if (sec.mode === 'mathmissing') {
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:8px;align-items:center;">
                      <span style="font-weight:800;color:#1e293b;">${qIdx + 1}.</span>
                      <input type="text" value="${qpgEscape(q.text)}" placeholder="Use _ for blanks (e.g. 51 _ _ 54 _ _ 57 _ _ 60)"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].text = this.value; scheduleQpgPreviewRefresh();"
                        style="flex:1;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.83rem;">
                      <input type="number" min="0" step="0.25" value="${q.marks ?? 0.5}" title="Marks"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                        style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                      <span style="font-size:0.7rem;color:#64748b;">M</span>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                  </div>
                `;
              }

              if (sec.mode === 'mathcompare') {
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:8px;align-items:center;">
                      <span style="font-weight:800;color:#1e293b;">${String.fromCharCode(97 + (qIdx % 26))}.</span>
                      <input type="text" value="${qpgEscape(q.leftText || '')}" placeholder="Left (e.g. 3)"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].leftText = this.value; scheduleQpgPreviewRefresh();"
                        style="width:90px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.83rem;text-align:center;">
                      <span style="color:#64748b;font-weight:700;">________</span>
                      <input type="text" value="${qpgEscape(q.rightText || '')}" placeholder="Right (e.g. 9)"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].rightText = this.value; scheduleQpgPreviewRefresh();"
                        style="width:90px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.83rem;text-align:center;">
                      <span style="flex:1;"></span>
                      <input type="number" min="0" step="0.25" value="${q.marks ?? 0.5}" title="Marks"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                        style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                      <span style="font-size:0.7rem;color:#64748b;">M</span>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                  </div>
                `;
              }

              if (sec.mode === 'mathlongdiv') {
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:8px;align-items:center;">
                      <span style="font-weight:800;color:#1e293b;">${String.fromCharCode(97 + (qIdx % 26))}.</span>
                      <input type="text" value="${qpgEscape(q.leftText || '')}" placeholder="Divisor (e.g. 9)"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].leftText = this.value; scheduleQpgPreviewRefresh();"
                        style="width:90px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.83rem;text-align:center;">
                      <span style="font-weight:900;color:#334155;">)</span>
                      <input type="text" value="${qpgEscape(q.text || '')}" placeholder="Dividend (e.g. 864)"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].text = this.value; scheduleQpgPreviewRefresh();"
                        style="width:110px;padding:6px 8px;border:1px solid #cbd5e1;border-top:2px solid #0f172a;border-radius:4px;font-size:0.83rem;text-align:center;">
                      <span style="flex:1;"></span>
                      <input type="number" min="0" step="0.25" value="${q.marks ?? 1}" title="Marks"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                        style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                      <span style="font-size:0.7rem;color:#64748b;">M</span>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                  </div>
                `;
              }

              if (sec.mode === 'oddoneout') {
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:8px;align-items:center;">
                      <span style="font-weight:800;color:#1e293b;">${qIdx + 1}.</span>
                      <input type="text" value="${qpgEscape(q.text)}" placeholder="Enter words (e.g. River, Canal, Hill, Lake, Pond)"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].text = this.value; scheduleQpgPreviewRefresh();"
                        style="flex:1;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.83rem;">
                      <input type="number" min="0" step="0.25" value="${q.marks ?? 1}" title="Marks"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                        style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                      <span style="font-size:0.7rem;color:#64748b;">M</span>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                  </div>
                `;
              }

              if (sec.mode === 'lettergrid') {
                const r = Math.max(1, Math.min(8, Number(sec.gridRows) || 2));
                const c = Math.max(4, Math.min(15, Number(sec.gridCols) || 13));
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:8px;align-items:center;">
                      <span style="font-weight:800;color:#1e293b;">${qIdx + 1}.</span>
                      <span style="font-size:0.82rem;color:#475569;flex:1;">Blank Box Grid (${r} rows × ${c} columns = ${r * c} boxes)</span>
                      <input type="number" min="0" step="0.25" value="${q.marks ?? 2}" title="Marks"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                        style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                      <span style="font-size:0.7rem;color:#64748b;">M</span>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                  </div>
                `;
              }

              if (sec.mode === 'letterbeforeafter') {
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:8px;align-items:center;">
                      <span style="font-weight:800;color:#1e293b;">${qIdx + 1}.</span>
                      <select onchange="qpgPaper.sections[${secIdx}].questions[${qIdx}].pos = this.value; scheduleQpgPreviewRefresh();"
                        style="padding:5px 7px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.78rem;font-weight:600;background:#f8fafc;">
                        <option value="before" ${(q.pos || 'before') === 'before' ? 'selected' : ''}>Before (____ X)</option>
                        <option value="after" ${q.pos === 'after' ? 'selected' : ''}>After (X ____)</option>
                      </select>
                      <input type="text" value="${qpgEscape(q.text)}" placeholder="Letter (e.g. B, C, ಅ, क)"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].text = this.value; scheduleQpgPreviewRefresh();"
                        style="flex:1;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.86rem;font-weight:700;text-align:center;">
                      <input type="number" min="0" step="0.25" value="${q.marks ?? 0.5}" title="Marks"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                        style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                      <span style="font-size:0.7rem;color:#64748b;">M</span>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                  </div>
                `;
              }

              if (sec.mode === 'mathtables') {
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:8px;align-items:center;">
                      <span style="font-weight:800;color:#1e293b;">${qIdx + 1}.</span>
                      <span style="font-size:0.82rem;font-weight:700;color:#475569;">Table of</span>
                      <input type="number" min="1" max="30" value="${qpgEscape(q.text || '')}" placeholder="e.g. 3"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].text = this.value; scheduleQpgPreviewRefresh();"
                        style="width:86px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.86rem;font-weight:700;text-align:center;">
                      <span style="font-size:0.78rem;color:#64748b;flex:1;">(1 to 10)</span>
                      <input type="number" min="0" step="0.25" value="${q.marks ?? 1}" title="Marks"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                        style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                      <span style="font-size:0.7rem;color:#64748b;">M</span>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                  </div>
                `;
              }

              if (sec.mode === 'poem') {
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                      <span style="font-weight:800;color:#1e293b;">${qIdx + 1}.</span>
                      <input type="text" value="${qpgEscape(q.leftText || '')}" placeholder="Starting word(s)..."
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].leftText = this.value; scheduleQpgPreviewRefresh();"
                        style="flex:1;min-width:120px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.83rem;">
                      <label style="display:inline-flex;align-items:center;gap:4px;font-size:0.76rem;font-weight:700;color:#475569;">Lines:
                        <input type="number" min="2" max="10" value="${Number(q.lines) || 4}"
                          oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].lines = Math.max(2, Math.min(10, parseInt(this.value,10)||4)); scheduleQpgPreviewRefresh();"
                          style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;">
                      </label>
                      <input type="text" value="${qpgEscape(q.rightText || '')}" placeholder="Ending word(s)..."
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].rightText = this.value; scheduleQpgPreviewRefresh();"
                        style="flex:1;min-width:120px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.83rem;">
                      <input type="number" min="0" step="0.25" value="${q.marks ?? 2}" title="Marks"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                        style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                      <span style="font-size:0.7rem;color:#64748b;">M</span>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                  </div>
                `;
              }

              if (sec.mode === 'drawdiagram') {
                const boxH = Math.max(2, Math.min(22, Number(q.boxHeightCm) || 5));
                const hasImg = !!(q.image && q.image.dataUrl);
                const wCm = hasImg ? Number(q.image.widthCm || 5) : 5;
                const hCm = hasImg ? Number(q.image.heightCm || 4) : 4;
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px;">
                      <span style="font-weight:800;color:#1e293b;">${qIdx + 1}.</span>
                      <input type="text" value="${qpgEscape(q.text)}" placeholder="Prompt (e.g. Space for Water Cycle Diagram:)"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].text = this.value; scheduleQpgPreviewRefresh();"
                        style="flex:1;min-width:160px;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.83rem;">
                      <label style="display:inline-flex;align-items:center;gap:4px;font-size:0.75rem;font-weight:700;color:#334155;">Box Height (cm):
                        <input type="number" min="2" max="22" step="0.5" value="${boxH}"
                          oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].boxHeightCm = Math.max(2, Math.min(22, parseFloat(this.value)||5)); renderQpgSections();"
                          style="width:52px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;">
                      </label>
                      <label class="qpg-mini-btn" style="cursor:pointer;margin:0;background:#eff6ff;border-color:#bfdbfe;color:#1d4ed8;">
                        <i class="fas fa-upload"></i> ${hasImg ? 'Change Image' : 'Upload Image'}
                        <input type="file" accept="image/*" style="display:none;" onchange="handleQpgDirectImgUpload(this, ${secIdx}, ${qIdx}, 5, 3.8)">
                      </label>
                      ${hasImg ? `<button type="button" class="qpg-mini-btn" onclick="openQpgImageModal(${qTarget})"><i class="fas fa-crop-alt"></i> Crop</button><button type="button" class="qpg-mini-btn" style="color:#dc2626;" onclick="qpgPaper.sections[${secIdx}].questions[${qIdx}].image=null; renderQpgSections();">Remove Img</button>` : ''}
                      <input type="number" min="0" step="0.25" value="${q.marks ?? 2}" title="Marks"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                        style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                      <span style="font-size:0.7rem;color:#64748b;">M</span>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                    ${hasImg ? `
                      <div style="font-size:0.72rem;color:#475569;margin-bottom:4px;"><i class="fas fa-arrows-alt"></i> Drag the image anywhere inside the box to leave space for labeling, and drag ↘ corner to resize:</div>
                      <div class="qpg-free-drag-box" style="position:relative;width:100%;height:${boxH}cm;border:1.4px dashed #475569;background:#fff;overflow:hidden;border-radius:4px;">
                        <div class="qpg-img-box" tabindex="0" onclick="qpgSelectImageBox(event, ${qTarget})" onmousedown="startQpgFreeImgDrag(event, ${secIdx}, ${qIdx})" ontouchstart="startQpgFreeImgDrag(event, ${secIdx}, ${qIdx})"
                          style="position:absolute;left:${Number(q.imgX ?? 10)}%;top:${Number(q.imgY ?? 18)}%;width:${wCm}cm;height:${hCm}cm;cursor:move;">
                          <img src="${q.image.dataUrl}" draggable="false" style="width:100%;height:100%;object-fit:contain;">
                          <span class="qpg-img-size-badge">${wCm}×${hCm} cm</span>
                          ${qpgRender8Handles(qTarget)}
                        </div>
                      </div>
                    ` : ''}
                  </div>
                `;
              }
              if (sec.mode === 'fullpageimage') {
                const hasImg = !!(q.image && q.image.dataUrl);
                const wCm = hasImg ? Number(q.image.widthCm || 18) : 18;
                const hCm = hasImg ? Number(q.image.heightCm || 18.5) : 18.5;
                const rot = hasImg ? Number(q.image.rotateDeg || 0) : 0;
                const posX = Number(q.imgX ?? 0);
                const posY = Number(q.imgY ?? 0);
                return `
                  <div class="qpg-question-box">
                    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                      <span style="font-weight:800;color:#1e293b;">${qIdx + 1}.</span>
                      <label class="qpg-mini-btn" style="cursor:pointer;margin:0;background:#eff6ff;border-color:#bfdbfe;color:#1d4ed8;">
                        <i class="fas fa-upload"></i> ${hasImg ? 'Change Full-Page Image' : 'Upload Full-Page Image'}
                        <input type="file" accept="image/*" style="display:none;" onchange="handleQpgDirectImgUpload(this, ${secIdx}, ${qIdx}, 18, 18.5)">
                      </label>
                      ${hasImg ? `
                        <button type="button" class="qpg-mini-btn" onclick="openQpgImageModal(${qTarget})"><i class="fas fa-crop-alt"></i> Crop</button>
                        <button type="button" class="qpg-mini-btn" onclick="qpgPaper.sections[${secIdx}].questions[${qIdx}].imgX=0; qpgPaper.sections[${secIdx}].questions[${qIdx}].imgY=0; qpgPaper.sections[${secIdx}].questions[${qIdx}].image.rotateDeg=0; renderQpgSections();"><i class="fas fa-crosshairs"></i> Reset Pos</button>
                        <label style="display:inline-flex;align-items:center;gap:4px;font-size:0.74rem;font-weight:700;color:#334155;">W (cm):
                          <input type="number" class="qpg-fp-w-input" min="2" max="19" step="0.5" value="${wCm}"
                            oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].image.widthCm = Math.max(2, Math.min(19, parseFloat(this.value)||18)); renderQpgSections(); scheduleQpgPreviewRefresh();"
                            style="width:52px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;">
                        </label>
                        <label style="display:inline-flex;align-items:center;gap:4px;font-size:0.74rem;font-weight:700;color:#334155;">H (cm):
                          <input type="number" class="qpg-fp-h-input" min="2" max="24" step="0.5" value="${hCm}"
                            oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].image.heightCm = Math.max(2, Math.min(24, parseFloat(this.value)||18.5)); renderQpgSections(); scheduleQpgPreviewRefresh();"
                            style="width:52px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;">
                        </label>
                      ` : ''}
                      <span style="flex:1;"></span>
                      <input type="number" min="0" step="0.25" value="${q.marks ?? 5}" title="Marks"
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                        style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                      <span style="font-size:0.7rem;color:#64748b;">M</span>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                    ${hasImg ? `
                      <div style="font-size:0.72rem;color:#475569;margin:8px 0 4px;"><i class="fas fa-arrows-alt"></i> Drag image freely to move, drag circles to resize, or drag top <i class="fas fa-redo-alt"></i> handle to rotate:</div>
                      <div class="qpg-free-drag-box qpg-fullpage-stage" style="position:relative;width:100%;height:${Math.max(14, Math.min(22, hCm + 3.5))}cm;border:1.4px dashed #94a3b8;background:#ffffff;overflow:auto;border-radius:8px;padding:38px 8px 8px;">
                        <div class="qpg-fullpage-stage-inner" style="position:relative;width:100%;height:100%;">
                          <div class="qpg-img-box qpg-img-box-active" tabindex="0" data-target='${qTarget}' onclick="qpgSelectImageBox(event, ${qTarget})" onmousedown="startQpgFreeImgDrag(event, ${secIdx}, ${qIdx})" ontouchstart="startQpgFreeImgDrag(event, ${secIdx}, ${qIdx})"
                            style="position:absolute;left:${posX}%;top:${posY}%;width:${wCm}cm;height:${hCm}cm;cursor:move;${rot ? `transform:rotate(${rot}deg);` : ''}">
                            <img src="${q.image.dataUrl}" draggable="false" style="width:100%;height:100%;object-fit:fill;">
                            <span class="qpg-img-size-badge">${wCm}×${hCm} cm${rot ? ` • ${rot}°` : ''}</span>
                            ${qpgRender8Handles(qTarget)}
                          </div>
                        </div>
                      </div>
                    ` : ''}
                  </div>
                `;
              }

              return `
                <div class="qpg-question-box">
                  <div style="display:flex;gap:6px;align-items:flex-start;">
                    <span style="font-weight:800;color:#1e293b;padding-top:6px;">${qIdx + 1}.</span>
                    <div style="flex:1;min-width:0;">
                      <textarea rows="2" placeholder="Enter question ${qIdx + 1}..."
                        oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].text = this.value; scheduleQpgPreviewRefresh();"
                        style="width:100%;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.83rem;resize:vertical;">${qpgEscape(q.text)}</textarea>
                      <div style="margin-top:5px;display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                        ${qpgRenderImageWidget(q.image, qTarget)}
                        ${sec.mode !== 'match' ? `
                          <button type="button" class="qpg-mini-btn" onclick="qpgAddSubQuestion(${secIdx}, ${qIdx})">
                            <i class="fas fa-level-down-alt"></i> + Sub-Q
                          </button>
                        ` : ''}
                        <button type="button" class="qpg-mini-btn" style="background:#dcfce7;border-color:#86efac;color:#15803d;" onclick="toggleQpgQuestionCollapse(${secIdx}, ${qIdx})" title="Done / Hide this question">
                          <i class="fas fa-check"></i> Done / Hide
                        </button>
                      </div>
                    </div>
                    <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex-shrink:0;">
                      <div style="display:flex;align-items:center;gap:3px;">
                        <input type="number" min="0" step="0.25" value="${q.marks ?? 1}" title="Marks"
                          oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge(); scheduleQpgPreviewRefresh();"
                          style="width:46px;padding:4px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.76rem;">
                        <span style="font-size:0.7rem;color:#64748b;">M</span>
                      </div>
                      <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete Question"
                        style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;font-size:0.78rem;">×</button>
                    </div>
                  </div>

                ${sec.mode === 'mcq' && Array.isArray(q.options) ? `
                  <div class="qpg-mcq-grid">
                    ${q.options.map((opt, optIdx) => {
                      const hasOptImg = Boolean(opt.image && opt.image.dataUrl);
                      const targetExpr = `{secIdx:${secIdx},qIdx:${qIdx},optIdx:${optIdx}}`;
                      return `
                      <div class="qpg-mcq-opt">
                        <div class="qpg-mcq-opt-row">
                          <span class="qpg-opt-badge">${qpgEscape(opt.label || String.fromCharCode(65 + optIdx))}</span>
                          <input type="text" value="${qpgEscape(opt.text)}" placeholder="Option ${qpgEscape(opt.label || '')}..."
                            oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].options[${optIdx}].text = this.value; scheduleQpgPreviewRefresh();"
                            style="flex:1;min-width:0;padding:4px 6px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.78rem;margin:0;">
                          ${!hasOptImg ? `
                            <button type="button" class="qpg-img-add-btn" title="Add Image (2×2 cm)" onclick="openQpgImageModal(${targetExpr})">
                              <i class="fas fa-camera"></i>
                            </button>
                          ` : ''}
                        </div>
                        ${hasOptImg ? qpgRenderImageWidget(opt.image, targetExpr) : ''}
                      </div>
                    `; }).join('')}
                  </div>
                ` : ''}

                ${sec.mode === 'match' && Array.isArray(q.pairs) ? `
                  <div class="qpg-match-wrap">
                    <div style="display:grid;grid-template-columns:1fr 1fr 28px;gap:8px;font-size:0.72rem;font-weight:700;color:#475569;margin-bottom:4px;">
                      <div>Column A</div>
                      <div>Column B</div>
                      <div></div>
                    </div>
                    ${q.pairs.map((pair, pIdx) => `
                      <div class="qpg-match-row">
                        <div class="qpg-match-cell">
                          <input type="text" value="${qpgEscape(pair.leftText)}" placeholder="Item ${pIdx + 1}..."
                            oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].pairs[${pIdx}].leftText = this.value; scheduleQpgPreviewRefresh();"
                            style="width:100%;padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.78rem;margin-bottom:4px;">
                          ${qpgRenderImageWidget(pair.leftImage, `{secIdx:${secIdx},qIdx:${qIdx},pairIdx:${pIdx},matchSide:'left'}`)}
                        </div>
                        <div class="qpg-match-cell">
                          <input type="text" value="${qpgEscape(pair.rightText)}" placeholder="Match ${String.fromCharCode(97 + pIdx)}..."
                            oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].pairs[${pIdx}].rightText = this.value; scheduleQpgPreviewRefresh();"
                            style="width:100%;padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.78rem;margin-bottom:4px;">
                          ${qpgRenderImageWidget(pair.rightImage, `{secIdx:${secIdx},qIdx:${qIdx},pairIdx:${pIdx},matchSide:'right'}`)}
                        </div>
                        <button type="button" onclick="qpgRemoveMatchPair(${secIdx}, ${qIdx}, ${pIdx})"
                          style="width:26px!important;height:26px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;">×</button>
                      </div>
                    `).join('')}
                    <button type="button" class="qpg-mini-btn" style="margin-top:6px;" onclick="qpgAddMatchPair(${secIdx}, ${qIdx})">
                      <i class="fas fa-plus"></i> Add Match Pair
                    </button>
                  </div>
                ` : ''}

                ${Array.isArray(q.subQuestions) && q.subQuestions.length > 0 ? `
                  <div class="qpg-subq-list">
                    ${q.subQuestions.map((sq, subIdx) => `
                      <div class="qpg-subq-row">
                        <span style="font-weight:700;color:#475569;padding-top:5px;">${subLetters[subIdx] || (subIdx + 1)})</span>
                        <div style="flex:1;min-width:160px;">
                          <input type="text" value="${qpgEscape(sq.text)}" placeholder="Sub-question ${subLetters[subIdx] || (subIdx + 1)}..."
                            oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].subQuestions[${subIdx}].text = this.value; scheduleQpgPreviewRefresh();"
                            style="width:100%;padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.8rem;margin-bottom:4px;">
                          ${qpgRenderImageWidget(sq.image, `{secIdx:${secIdx},qIdx:${qIdx},subIdx:${subIdx}}`)}
                        </div>
                        <button type="button" onclick="qpgRemoveSubQuestion(${secIdx}, ${qIdx}, ${subIdx})"
                          style="width:24px!important;height:24px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;">×</button>
                      </div>
                    `).join('')}
                  </div>
                ` : ''}
              </div>
            `;
              };
              return wrapQ(renderSingleQ());
          }).join('')}
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px;">
          <button type="button" class="qpg-mini-btn" onclick="qpgAddQuestion(${secIdx})">
            <i class="fas fa-plus-circle"></i> Add Question to Section
          </button>
          <button type="button" class="qpg-mini-btn" onclick="openQpgMathsAiForSection(${secIdx})" style="background:#fffbeb;border-color:#fde68a;color:#92400e;">
            <i class="fas fa-magic"></i> Add AI Questions
          </button>
        </div>
        `}
      </div>
    `;
  }).join('');

  updateQpgTotalBadge();
  applyQpgPermissionState();
  renderQpgLivePreview();
}

function updateQpgTotalBadge() {
  const total = (qpgPaper.sections || []).reduce((acc, sec) =>
    acc + (sec.questions || []).reduce((s, q) => s + (Number(q.marks) || 0), 0), 0
  );
  const el = document.getElementById('qpgTotalMarksBadge');
  if (el) el.textContent = `Total Marks: ${Math.round(total * 100) / 100}`;
}

/* ==========================================================================
   MOBILE CAMERA + GALLERY + FOCUS/CROP MODAL
   ========================================================================== */

function qpgLoadImgToCropCanvas(dataUrl, defaultFull = false) {
  const img = new Image();
  img.onload = () => {
    qpgCropImageObj = img;
    const canvasWrap = document.getElementById('qpgCropCanvasWrap');
    const useCroppedBtn = document.getElementById('qpgUseCroppedBtn');
    const useFullBtn = document.getElementById('qpgUseFullBtn');
    if (canvasWrap) canvasWrap.style.display = 'block';
    if (useCroppedBtn) useCroppedBtn.disabled = false;
    if (useFullBtn) useFullBtn.disabled = false;

    const canvas = document.getElementById('qpgCropCanvas');
    if (!canvas) return;
    const maxW = Math.min(460, window.innerWidth - 64);
    const scale = Math.min(maxW / img.width, 360 / img.height, 1);
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);

    if (defaultFull) {
      qpgCropRect = { x: 6, y: 6, w: Math.max(20, canvas.width - 12), h: Math.max(20, canvas.height - 12) };
    } else {
      const side = Math.round(Math.min(canvas.width, canvas.height) * 0.75);
      qpgCropRect = {
        x: Math.round((canvas.width - side) / 2),
        y: Math.round((canvas.height - side) / 2),
        w: side,
        h: side
      };
    }
    drawQpgCropCanvas();
  };
  img.src = dataUrl;
}

function openQpgImageModal(target) {
  qpgCropTarget = target;
  qpgCropImageObj = null;
  qpgCropRect = { x: 0, y: 0, w: 0, h: 0 };

  const modal = document.getElementById('qpgCropModal');
  const canvasWrap = document.getElementById('qpgCropCanvasWrap');
  const useCroppedBtn = document.getElementById('qpgUseCroppedBtn');
  const useFullBtn = document.getElementById('qpgUseFullBtn');
  if (canvasWrap) canvasWrap.style.display = 'none';
  if (useCroppedBtn) useCroppedBtn.disabled = true;
  if (useFullBtn) useFullBtn.disabled = true;
  if (modal) modal.style.display = 'flex';

  const ref = qpgGetImageObjRef(target);
  if (ref && ref.parent[ref.key] && ref.parent[ref.key].dataUrl) {
    qpgLoadImgToCropCanvas(ref.parent[ref.key].dataUrl, true);
  }
}

function closeQpgImageModal() {
  const modal = document.getElementById('qpgCropModal');
  if (modal) modal.style.display = 'none';
  qpgCropTarget = null;
  qpgCropImageObj = null;
}

function handleQpgImageFileSelected(ev) {
  const file = ev.target && ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => qpgLoadImgToCropCanvas(reader.result, true);
  reader.readAsDataURL(file);
}

function drawQpgCropCanvas() {
  const canvas = document.getElementById('qpgCropCanvas');
  if (!canvas || !qpgCropImageObj) return;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(qpgCropImageObj, 0, 0, canvas.width, canvas.height);

  // Darken outside crop box
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const r = qpgCropRect;
  if (r.w > 4 && r.h > 4) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    ctx.drawImage(qpgCropImageObj, 0, 0, canvas.width, canvas.height);
    ctx.restore();

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(r.x, r.y, r.w, r.h);

    // Draw Word-style 8 black L-corner & side crop handles
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 3.5;
    const arm = 12;
    const x1 = r.x, y1 = r.y, x2 = r.x + r.w, y2 = r.y + r.h;
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    ctx.beginPath();
    // NW
    ctx.moveTo(x1, y1 + arm); ctx.lineTo(x1, y1); ctx.lineTo(x1 + arm, y1);
    // NE
    ctx.moveTo(x2 - arm, y1); ctx.lineTo(x2, y1); ctx.lineTo(x2, y1 + arm);
    // SW
    ctx.moveTo(x1, y2 - arm); ctx.lineTo(x1, y2); ctx.lineTo(x1 + arm, y2);
    // SE
    ctx.moveTo(x2 - arm, y2); ctx.lineTo(x2, y2); ctx.lineTo(x2, y2 - arm);
    // N, S, W, E center bars
    ctx.moveTo(mx - 8, y1); ctx.lineTo(mx + 8, y1);
    ctx.moveTo(mx - 8, y2); ctx.lineTo(mx + 8, y2);
    ctx.moveTo(x1, my - 8); ctx.lineTo(x1, my + 8);
    ctx.moveTo(x2, my - 8); ctx.lineTo(x2, my + 8);
    ctx.stroke();
  }
}

function getQpgCanvasCoords(ev, canvas) {
  const rect = canvas.getBoundingClientRect();
  const pt = ev.touches ? ev.touches[0] : ev;
  return {
    x: Math.max(0, Math.min(canvas.width, ((pt.clientX - rect.left) / rect.width) * canvas.width)),
    y: Math.max(0, Math.min(canvas.height, ((pt.clientY - rect.top) / rect.height) * canvas.height))
  };
}

function initQpgCropCanvasEvents() {
  const canvas = document.getElementById('qpgCropCanvas');
  if (!canvas || canvas.dataset.wired) return;
  canvas.dataset.wired = '1';

  const hitHandle = (pt, r) => {
    const T = 14;
    const x1 = r.x, y1 = r.y, x2 = r.x + r.w, y2 = r.y + r.h;
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    const pts = [
      ['nw', x1, y1], ['ne', x2, y1], ['sw', x1, y2], ['se', x2, y2],
      ['n', mx, y1], ['s', mx, y2], ['w', x1, my], ['e', x2, my]
    ];
    for (const [name, hx, hy] of pts) {
      if (Math.abs(pt.x - hx) <= T && Math.abs(pt.y - hy) <= T) return name;
    }
    return null;
  };

  const onStart = (ev) => {
    if (!qpgCropImageObj) return;
    ev.preventDefault();
    const pt = getQpgCanvasCoords(ev, canvas);
    const r = qpgCropRect;
    const h = hitHandle(pt, r);
    if (h) {
      qpgCropDragMode = 'h:' + h;
      qpgCropDragStart = { x: pt.x, y: pt.y, rect: { ...r } };
    } else if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
      qpgCropDragMode = 'move';
      qpgCropDragStart = { x: pt.x, y: pt.y, rectX: r.x, rectY: r.y };
    } else {
      qpgCropDragMode = 'new';
      qpgCropDragStart = { x: pt.x, y: pt.y, rectX: pt.x, rectY: pt.y };
      qpgCropRect = { x: pt.x, y: pt.y, w: 0, h: 0 };
    }
  };

  const onMove = (ev) => {
    if (!qpgCropDragMode || !qpgCropImageObj) return;
    ev.preventDefault();
    const pt = getQpgCanvasCoords(ev, canvas);
    if (qpgCropDragMode === 'move') {
      const dx = pt.x - qpgCropDragStart.x;
      const dy = pt.y - qpgCropDragStart.y;
      qpgCropRect.x = Math.max(0, Math.min(canvas.width - qpgCropRect.w, qpgCropDragStart.rectX + dx));
      qpgCropRect.y = Math.max(0, Math.min(canvas.height - qpgCropRect.h, qpgCropDragStart.rectY + dy));
    } else if (qpgCropDragMode.startsWith('h:')) {
      const dir = qpgCropDragMode.slice(2);
      const orig = qpgCropDragStart.rect;
      let x1 = orig.x, y1 = orig.y, x2 = orig.x + orig.w, y2 = orig.y + orig.h;
      const minSz = 16;
      if (dir.includes('w')) x1 = Math.max(0, Math.min(x2 - minSz, pt.x));
      if (dir.includes('e')) x2 = Math.min(canvas.width, Math.max(x1 + minSz, pt.x));
      if (dir.includes('n')) y1 = Math.max(0, Math.min(y2 - minSz, pt.y));
      if (dir.includes('s')) y2 = Math.min(canvas.height, Math.max(y1 + minSz, pt.y));
      qpgCropRect = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    } else {
      const x = Math.min(qpgCropDragStart.x, pt.x);
      const y = Math.min(qpgCropDragStart.y, pt.y);
      const w = Math.abs(pt.x - qpgCropDragStart.x);
      const h = Math.abs(pt.y - qpgCropDragStart.y);
      qpgCropRect = { x, y, w, h };
    }
    drawQpgCropCanvas();
  };

  const onEnd = () => {
    qpgCropDragMode = null;
  };

  canvas.addEventListener('mousedown', onStart);
  canvas.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onEnd);
  canvas.addEventListener('touchstart', onStart, { passive: false });
  canvas.addEventListener('touchmove', onMove, { passive: false });
  window.addEventListener('touchend', onEnd);
}

function applyQpgCroppedImage(useFull = false) {
  if (!qpgCropImageObj || !qpgCropTarget) return;
  const canvas = document.getElementById('qpgCropCanvas');
  const img = qpgCropImageObj;

  let sx = 0, sy = 0, sw = img.width, sh = img.height;
  if (!useFull && canvas && qpgCropRect.w > 10 && qpgCropRect.h > 10) {
    const scaleX = img.width / canvas.width;
    const scaleY = img.height / canvas.height;
    sx = Math.round(qpgCropRect.x * scaleX);
    sy = Math.round(qpgCropRect.y * scaleY);
    sw = Math.round(qpgCropRect.w * scaleX);
    sh = Math.round(qpgCropRect.h * scaleY);
  }

  // Export crisp compressed image (max 600px)
  const outCanvas = document.createElement('canvas');
  const maxDim = 600;
  const outScale = Math.min(maxDim / sw, maxDim / sh, 1);
  outCanvas.width = Math.max(1, Math.round(sw * outScale));
  outCanvas.height = Math.max(1, Math.round(sh * outScale));
  outCanvas.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, outCanvas.width, outCanvas.height);

  const dataUrl = outCanvas.toDataURL('image/jpeg', 0.85);
  const ref = qpgGetImageObjRef(qpgCropTarget);
  if (ref) {
    const prev = ref.parent[ref.key];
    const wCm = prev && prev.widthCm ? prev.widthCm : 2;
    const hCm = prev && prev.heightCm ? prev.heightCm : 2;
    ref.parent[ref.key] = { dataUrl, widthCm: wCm, heightCm: hCm };
  }
  closeQpgImageModal();
  renderQpgSections();
}

/* ==========================================================================
   SAVE, LOAD & PRINT GENERATED QUESTION PAPER
   ========================================================================== */

function updateQpgSaveButtonLabel() {
  const btn = document.getElementById('qpgSaveBtn');
  const subBtn = document.getElementById('qpgSubmitBtn');
  const isSubmitted = Boolean(qpgEditingPaperMeta && qpgEditingPaperMeta.paperStatus === 'submitted');
  if (btn) {
    if (isSubmitted) {
      btn.innerHTML = '<i class="fas fa-sync-alt"></i> Update Submitted Paper';
    } else if (qpgEditingPaperMeta) {
      btn.innerHTML = '<i class="fas fa-sync-alt"></i> Update Draft';
    } else {
      btn.innerHTML = '<i class="fas fa-save"></i> Save as Draft';
    }
  }
  if (subBtn) {
    if (isSubmitted) {
      subBtn.innerHTML = '<i class="fas fa-check-circle"></i> Submitted ✓';
      subBtn.style.background = '#16a34a';
    } else {
      subBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Finalize &amp; Submit';
      subBtn.style.background = '#7c3aed';
    }
  }
}

async function finalizeAndSubmitQuestionPaper() {
  readQpgMetaInputs();
  if (!qpgPaper.examName || !qpgPaper.className || !qpgPaper.subject) {
    showStatus('Please select Exam Name, Class, and Subject first.', 'error');
    return;
  }
  if (!qpgCanEditClassSubject(qpgPaper.className, qpgPaper.subject)) {
    showStatus('Permission denied: Only the assigned subject teacher or Admin can submit this paper.', 'error');
    return;
  }
  if (!qpgPaper.sections || qpgPaper.sections.length === 0) {
    showStatus('Please add at least one section with questions before submitting.', 'warning');
    return;
  }
  const typed = prompt('To finalize this question paper and send it to Class Teachers & Admin for printing, type SUBMIT in capital letters:');
  if (typed === null) return;
  if (typed.trim() !== 'SUBMIT') {
    showStatus('Submission cancelled. You must type SUBMIT (exact capital letters) to finalize.', 'warning');
    return;
  }
  await saveGeneratedQuestionPaper('submitted');
}

async function saveGeneratedQuestionPaper(targetStatus = 'draft', silent = false) {
  readQpgMetaInputs();
  if (!qpgPaper.examName || !qpgPaper.className || !qpgPaper.subject) {
    if (!silent) showStatus('Please select Exam Name, Class, and Subject first.', 'error');
    return;
  }
  if (!qpgCanEditClassSubject(qpgPaper.className, qpgPaper.subject)) {
    if (!silent) showStatus('Permission denied: You can only generate, edit, or update question papers for your assigned classes and subjects.', 'error');
    return;
  }
  const finalStatus = targetStatus === 'submitted'
    ? 'submitted'
    : ((qpgEditingPaperMeta && qpgEditingPaperMeta.paperStatus === 'submitted') ? 'submitted' : 'draft');
  const isUpdate = Boolean(qpgEditingPaperMeta && (qpgEditingPaperMeta.paperId || qpgEditingPaperMeta.fileId));
  const btn = finalStatus === 'submitted' ? document.getElementById('qpgSubmitBtn') : document.getElementById('qpgSaveBtn');
  if (!silent && btn) {
    btn.disabled = true;
    btn.innerHTML = finalStatus === 'submitted'
      ? '<i class="fas fa-spinner fa-spin"></i> Submitting...'
      : (isUpdate ? '<i class="fas fa-spinner fa-spin"></i> Updating Draft...' : '<i class="fas fa-spinner fa-spin"></i> Saving Draft...');
  }
  try {
    const res = await apiCall('/api/examination/generator/save', 'POST', {
      paperId: qpgEditingPaperMeta ? (qpgEditingPaperMeta.paperId || '') : '',
      fileId: qpgEditingPaperMeta ? (qpgEditingPaperMeta.fileId || '') : '',
      examName: qpgPaper.examName,
      className: qpgPaper.className,
      subject: qpgPaper.subject,
      title: `${qpgPaper.examName} - ${qpgPaper.className} ${qpgPaper.subject}`,
      paperStatus: finalStatus,
      paperData: { ...qpgPaper, paperStatus: finalStatus }
    });
    if (res && res.status === 'success') {
      if (exData) {
        if (!Array.isArray(exData.savedQuestionPapers)) exData.savedQuestionPapers = [];
        const idx = exData.savedQuestionPapers.findIndex(s =>
          (qpgEditingPaperMeta && qpgEditingPaperMeta.paperId && s.paperId === qpgEditingPaperMeta.paperId) ||
          (qpgEditingPaperMeta && qpgEditingPaperMeta.fileId && s.fileId === qpgEditingPaperMeta.fileId) ||
          (s.examName.toLowerCase() === qpgPaper.examName.toLowerCase() &&
           s.className.toLowerCase() === qpgPaper.className.toLowerCase() &&
           s.subject.toLowerCase() === qpgPaper.subject.toLowerCase())
        );
        const meta = {
          paperId: res.paperId,
          examName: qpgPaper.examName,
          className: qpgPaper.className,
          subject: qpgPaper.subject,
          title: `${qpgPaper.examName} - ${qpgPaper.className} ${qpgPaper.subject}`,
          fileId: res.fileId,
          updatedAt: res.updatedAt,
          paperStatus: finalStatus
        };
        if (idx >= 0) exData.savedQuestionPapers[idx] = meta;
        else exData.savedQuestionPapers.unshift(meta);
      }
      qpgEditingPaperMeta = {
        paperId: res.paperId || '',
        fileId: res.fileId || '',
        examName: qpgPaper.examName,
        className: qpgPaper.className,
        subject: qpgPaper.subject,
        paperStatus: finalStatus
      };
      renderQpgSavedList();
      updateQpgReadOnlyUI();
      if (!silent) {
        if (finalStatus === 'submitted') {
          showStatus(`Submitted & finalized ${qpgPaper.className} ${qpgPaper.subject} — ready for Class Teacher & Admin printing!`, 'success');
        } else if (res.cloudSynced === false) {
          showStatus(`Saved on server for ${qpgPaper.className} ${qpgPaper.subject} (${res.cloudError || 'redeploy Code.gs for Google Sheet sync'}).`, 'warning');
        } else {
          showStatus(`${isUpdate ? 'Updated draft' : 'Saved draft'} in Google Sheet for ${qpgPaper.className} ${qpgPaper.subject}.`, 'success');
        }
      }
    } else if (!silent) {
      showStatus((res && res.message) || 'Failed to save question paper.', 'error');
    }
  } catch (err) {
    if (!silent) showStatus('Error saving question paper: ' + err.message, 'error');
  } finally {
    if (!silent && btn) {
      btn.disabled = false;
    }
    updateQpgReadOnlyUI();
  }
}

async function loadSavedQuestionPaperByMeta(examName, className, subject, fileId = '', silent = false, paperId = '') {
  try {
    const q = new URLSearchParams({ examName, className, subject, fileId });
    const res = await apiCall(`/api/examination/generator/load?${q.toString()}`);
    if (res && res.status === 'success' && res.paperData) {
      qpgPaper = res.paperData;
      const metaList = (exData && Array.isArray(exData.savedQuestionPapers)) ? exData.savedQuestionPapers : [];
      const metaMatch = metaList.find(s =>
        (paperId && s.paperId === paperId) ||
        (fileId && s.fileId === fileId) ||
        (String(s.examName || '').toLowerCase() === String(qpgPaper.examName || examName).toLowerCase() &&
         String(s.className || '').toLowerCase() === String(qpgPaper.className || className).toLowerCase() &&
         String(s.subject || '').toLowerCase() === String(qpgPaper.subject || subject).toLowerCase())
      );
      const loadedStatus = (metaMatch && metaMatch.paperStatus) || res.paperData.paperStatus || 'submitted';
      qpgEditingPaperMeta = {
        paperId: paperId || (metaMatch && metaMatch.paperId) || '',
        fileId: res.fileId || fileId || '',
        examName: qpgPaper.examName || examName,
        className: qpgPaper.className || className,
        subject: qpgPaper.subject || subject,
        paperStatus: loadedStatus
      };
      const examSel = document.getElementById('qpgExamName');
      const clsSel = document.getElementById('qpgClassName');
      const subSel = document.getElementById('qpgSubject');
      if (examSel) examSel.value = qpgPaper.examName || examName;
      if (clsSel) clsSel.value = qpgPaper.className || className;
      populateQpgSubjects(qpgPaper.subject || subject);
      if (subSel) subSel.value = qpgPaper.subject || subject;
      syncQpgMetaInputs();
      renderQpgSections();
      updateQpgReadOnlyUI();
      renderQpgSavedList();
      if (!silent) showStatus(`Loaded saved paper for ${className} ${subject}.`, 'success');
    }
  } catch (err) {
    if (!silent) showStatus('Could not load saved question paper.', 'error');
  }
}

async function editSavedQuestionPaper(idx) {
  const list = (exData && Array.isArray(exData.savedQuestionPapers)) ? exData.savedQuestionPapers : [];
  const s = list[idx];
  if (!s) return;
  await loadSavedQuestionPaperByMeta(s.examName, s.className, s.subject, s.fileId || '', false, s.paperId || '');
  const container = document.getElementById('qpgSectionsContainer');
  if (container) container.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function deleteSavedQuestionPaper(idx) {
  const list = (exData && Array.isArray(exData.savedQuestionPapers)) ? exData.savedQuestionPapers : [];
  const s = list[idx];
  if (!s) return;
  if (!qpgCanEditClassSubject(s.className, s.subject)) {
    showStatus('Permission denied: You can only delete question papers for your assigned classes and subjects.', 'error');
    return;
  }
  if (!confirm(`Delete saved question paper "${s.className} • ${s.subject} (${s.examName})"?`)) return;
  try {
    const res = await apiCall('/api/examination/generator/delete', 'POST', {
      paperId: s.paperId || '',
      fileId: s.fileId || '',
      examName: s.examName || '',
      className: s.className || '',
      subject: s.subject || ''
    });
    if (res && res.status === 'success') {
      list.splice(idx, 1);
      if (qpgEditingPaperMeta && (
        (s.paperId && qpgEditingPaperMeta.paperId === s.paperId) ||
        (s.fileId && qpgEditingPaperMeta.fileId === s.fileId) ||
        (qpgEditingPaperMeta.examName === s.examName && qpgEditingPaperMeta.className === s.className && qpgEditingPaperMeta.subject === s.subject)
      )) {
        qpgEditingPaperMeta = null;
        updateQpgSaveButtonLabel();
      }
      renderQpgSavedList();
      showStatus('Saved question paper deleted.', 'success');
    } else {
      showStatus((res && res.message) || 'Failed to delete saved question paper.', 'error');
    }
  } catch (err) {
    showStatus('Error deleting saved question paper: ' + err.message, 'error');
  }
}

function renderQpgSavedList() {
  const el = document.getElementById('qpgSavedList');
  if (!el || !exData) return;
  const list = exData.savedQuestionPapers || [];
  if (list.length === 0) {
    el.innerHTML = '<span style="font-size:0.78rem;color:#64748b;">No saved question papers yet.</span>';
    return;
  }
  el.innerHTML = list.map((s, idx) => {
    const canEdit = (typeof s.canEdit === 'boolean') ? s.canEdit : qpgCanEditClassSubject(s.className, s.subject);
    const isActive = Boolean(qpgEditingPaperMeta && (
      (s.paperId && qpgEditingPaperMeta.paperId === s.paperId) ||
      (s.fileId && qpgEditingPaperMeta.fileId === s.fileId) ||
      (String(qpgEditingPaperMeta.examName || '').toLowerCase() === String(s.examName || '').toLowerCase() &&
       String(qpgEditingPaperMeta.className || '').toLowerCase() === String(s.className || '').toLowerCase() &&
       String(qpgEditingPaperMeta.subject || '').toLowerCase() === String(s.subject || '').toLowerCase())
    ));
    const statusBadge = s.paperStatus === 'draft'
      ? '<span style="background:#fef3c7;color:#92400e;border:1px solid #fcd34d;padding:1px 6px;border-radius:999px;font-size:0.65rem;font-weight:800;margin-left:4px;">DRAFT</span>'
      : '<span style="background:#dcfce7;color:#166534;border:1px solid #86efac;padding:1px 6px;border-radius:999px;font-size:0.65rem;font-weight:800;margin-left:4px;">SUBMITTED</span>';
    return `
      <div class="qpg-saved-item${isActive ? ' active' : ''}">
        <button type="button" class="qpg-saved-chip" onclick="loadSavedQuestionPaperByMeta('${qpgEscape(s.examName)}','${qpgEscape(s.className)}','${qpgEscape(s.subject)}','${qpgEscape(s.fileId || '')}', false, '${qpgEscape(s.paperId || '')}')">
          <i class="fas fa-file-alt"></i> ${qpgEscape(s.className)} • ${qpgEscape(s.subject)} <span style="opacity:0.7;">(${qpgEscape(s.examName)})</span> ${statusBadge}
        </button>
        ${canEdit ? `
          <button type="button" class="qpg-saved-action-btn edit" title="Load & Update" onclick="editSavedQuestionPaper(${idx})">
            <i class="fas fa-edit"></i>
          </button>
          <button type="button" class="qpg-saved-action-btn del" title="Delete Saved Paper" onclick="deleteSavedQuestionPaper(${idx})">
            <i class="fas fa-trash-alt"></i>
          </button>
        ` : `
          <span class="qpg-saved-badge-ro" title="Class Teacher View Only"><i class="fas fa-eye"></i> View Only</span>
        `}
      </div>
    `;
  }).join('');
}

function qpgFormatMarkFrac(val) {
  const n = Math.round((Number(val) || 0) * 100) / 100;
  if (Math.abs(n - 0.5) < 0.01) return '½';
  if (Math.abs(n - 0.25) < 0.01) return '¼';
  if (Math.abs(n - 0.75) < 0.01) return '¾';
  if (Math.abs(n - 1.5) < 0.01) return '1½';
  return String(n);
}

let qpgPreviewTimer = null;

function scheduleQpgPreviewRefresh() {
  if (qpgPreviewTimer) clearTimeout(qpgPreviewTimer);
  qpgPreviewTimer = setTimeout(() => {
    renderQpgLivePreview();
  }, 120);
}

function buildQpgPaperContentHtml(studentOverride = null) {
  if (!studentOverride) readQpgMetaInputs();
  const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  const subLetters = 'abcdefghijklmnopqrstuvwxyz';

  const imgHtml = (imgObj) => {
    if (!imgObj || !imgObj.dataUrl) return '';
    const w = Number(imgObj.widthCm || 2);
    const h = Number(imgObj.heightCm || 2);
    return `<div style="margin:4px 0;"><img src="${imgObj.dataUrl}" style="width:${w}cm;height:${h}cm;object-fit:contain;display:inline-block;"></div>`;
  };

  const isMathPaper = String(qpgPaper.subject || '').toLowerCase().includes('math');
  const qpgFormatRationalHtml = (escapedText) => {
    let s = String(escapedText || '');
    if (s.includes('/')) {
      s = s.replace(/(^|[\s(,=+\-×÷<>:\[])(-?\d+\s+)?(-?\d+)\s*\/\s*(\d+)(?=$|[\s).,;=+\-×÷<>?!:\]])/g, (full, prefix, whole, num, den, offset, str) => {
        const afterIdx = offset + full.length;
        if (str[afterIdx] === '/' || (prefix && prefix.endsWith('/'))) return full;
        const wholeClean = whole ? String(whole).trim() : '';
        let sign = '';
        let wholeDisp = wholeClean;
        let numDisp = String(num);
        if (wholeDisp && wholeDisp.startsWith('-')) {
          sign = '-';
          wholeDisp = wholeDisp.slice(1);
        } else if (!wholeDisp && numDisp.startsWith('-')) {
          sign = '-';
          numDisp = numDisp.slice(1);
        }
        return `${prefix}<span class="qpg-rfrac">${sign ? `<span class="qpg-rfrac-sign">${sign}</span>` : ''}${wholeDisp ? `<span class="qpg-rfrac-whole">${wholeDisp}</span>` : ''}<span class="qpg-rfrac-frac"><span class="qpg-rfrac-num">${numDisp}</span><span class="qpg-rfrac-den">${den}</span></span></span>`;
      });
    }
    if (s.includes('√') || s.includes('sqrt(') || s.includes('∛') || s.includes('cbrt(')) {
      s = s.replace(/(?:sqrt|√)\(([^()]+)\)/g, '<span class="qpg-sqrt"><span class="qpg-sqrt-rad">√</span><span class="qpg-sqrt-body">$1</span></span>');
      s = s.replace(/(?:cbrt|∛)\(([^()]+)\)/g, '<span class="qpg-sqrt"><sup class="qpg-root-idx">3</sup><span class="qpg-sqrt-rad">√</span><span class="qpg-sqrt-body">$1</span></span>');
      s = s.replace(/√(\d+(?:\.\d+)?|[A-Za-z])/g, '<span class="qpg-sqrt"><span class="qpg-sqrt-rad">√</span><span class="qpg-sqrt-body">$1</span></span>');
      s = s.replace(/∛(\d+(?:\.\d+)?|[A-Za-z])/g, '<span class="qpg-sqrt"><sup class="qpg-root-idx">3</sup><span class="qpg-sqrt-rad">√</span><span class="qpg-sqrt-body">$1</span></span>');
    }
    if (s.includes('^')) {
      s = s.replace(/\^\(([^()]+)\)/g, '<sup class="qpg-sup">$1</sup>');
      s = s.replace(/\^(-?[A-Za-z0-9]+)/g, '<sup class="qpg-sup">$1</sup>');
    }
    s = s.replace(/\b[Aa]ngle\s+([A-Z]{1,4}\d*)\b/g, '∠$1');
    s = s.replace(/\b[Tt]riangle\s+([A-Z]{1,4}\d*)\b/g, '△$1');
    return s;
  };

  const renderSectionBlock = (sec, sIdx, qStartOffset = 0, qsSlice = null) => {
    const qs = qsSlice || sec.questions || [];
    const allQs = sec.questions || [];
    const secMarks = Math.round(allQs.reduce((s, q) => s + (Number(q.marks) || 0), 0) * 100) / 100;
    let markFormula = `${secMarks}`;
    if (sec.mode === 'match' && allQs[0] && Array.isArray(allQs[0].pairs) && allQs[0].pairs.length > 0) {
      const pCount = allQs[0].pairs.length;
      const each = Math.round((secMarks / pCount) * 100) / 100;
      markFormula = `${pCount} × ${qpgFormatMarkFrac(each)} = ${secMarks}`;
    } else if (allQs.length > 0) {
      const each = Math.round((secMarks / allQs.length) * 100) / 100;
      markFormula = `${allQs.length} × ${qpgFormatMarkFrac(each)} = ${secMarks}`;
    }

    const ansStyle = sec.answerStyle || 'none';
    const useRational = isMathPaper || String(sec.mode || '').startsWith('math');
    const secBlankCount = Number(sec.blankUnderscores) || 0;
    const secBlankWidthCm = secBlankCount > 0
      ? (secBlankCount <= 2 ? (secBlankCount * 0.4) : (isMathPaper ? Math.min(8, secBlankCount * 0.45) : Math.min(12, secBlankCount * 0.65)))
      : 0;
    const formatMathEscaped = (raw) => {
      const esc = qpgEscape(raw || '');
      return useRational ? qpgFormatRationalHtml(esc) : esc;
    };
    const formatQText = (raw) => {
      const out = formatMathEscaped(raw);
      return out.replace(/(^|\s)((?:_[ ]?)+)(?=\s|$|[.,;:!?])/g, (m, lead, underscores) => {
        const cnt = secBlankCount > 0
          ? secBlankCount
          : Math.min(14, Math.max(1, (underscores.match(/_/g) || []).length));
        const wCm = cnt <= 2 ? (cnt * 0.4) : (isMathPaper ? Math.min(8, cnt * 0.45) : Math.min(12, cnt * 0.65));
        return `${lead}<span class="qpg-blank-cm" style="width:${wCm}cm;"></span>`;
      });
    };
    let qsHtml = '';
    if (sec.mode === 'wordgrid') {
      const cols = Math.min(4, Math.max(1, Number(sec.gridCols) || 2));
      const sym = sec.gridSymbol || '–';
      const isRearrange = /re-?arrange|jumbled/i.test(`${sec.questionType || ''} ${sec.heading || ''}`);
      const formatWord = (raw) => {
        const s = String(raw || '').trim();
        if (!isRearrange || !s) return s;
        return s.replace(/\s+/g, '').toUpperCase().split('').join(' ');
      };
      const txtStyle = cols === 1 ? 'min-width:105px;' : '';
      qsHtml = `<div class="qpg-word-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">` +
        qs.map((q, qIdx) => `
          <div class="qpg-word-item">
            <span class="q-num">${qStartOffset + qIdx + 1}.</span>
            <span class="qpg-word-txt" style="${txtStyle}">${qpgEscape(formatWord(q.text))}</span>
            <span class="qpg-word-sym">${qpgEscape(sym)}</span>
            <span class="qpg-word-line"></span>
          </div>
        `).join('') +
        `</div>`;
    } else if (sec.mode === 'pictures') {
      const cols = Math.min(4, Math.max(2, Number(sec.gridCols) || 3));
      const chunks = [];
      for (let i = 0; i < qs.length; i += cols) {
        chunks.push(qs.slice(i, i + cols));
      }
      const pct = (100 / cols).toFixed(2);
      qsHtml = `<table class="qpg-pic-table"><tbody>` +
        chunks.map((chunk, rowIdx) => {
          const padded = [...chunk];
          while (padded.length < cols) padded.push(null);
          const imgRow = `<tr>` + padded.map((q, cIdx) => {
            if (!q) return `<td style="width:${pct}%;border:none;"></td>`;
            const serial = qStartOffset + rowIdx * cols + cIdx + 1;
            const pic = (q.image && q.image.dataUrl)
              ? `<img src="${q.image.dataUrl}" class="qpg-pic-img" style="${q.image.widthCm ? `width:${q.image.widthCm}cm;` : ''}${q.image.heightCm ? `height:${q.image.heightCm}cm;` : ''}">`
              : `<div style="height:2.2cm;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:9pt;">No Image</div>`;
            return `<td class="qpg-pic-cell" style="width:${pct}%;position:relative;"><span class="qpg-pic-num">${serial}.</span>${pic}</td>`;
          }).join('') + `</tr>`;
          const ansRow = `<tr>` + padded.map(q => q ? `<td class="qpg-pic-ans"></td>` : `<td style="border:none;"></td>`).join('') + `</tr>`;
          return imgRow + ansRow;
        }).join('') +
        `</tbody></table>`;
    } else if (sec.mode === 'mathbetween') {
      const cols = Math.min(4, Math.max(2, Number(sec.gridCols) || 2));
      const romanNum = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii'];
      const isBeforeAfterOnly = qs.every(q => !(String(q.leftText || '').trim() && String(q.rightText || '').trim()));
      qsHtml = `<div class="qpg-between-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">` +
        qs.map((q, qIdx) => {
          const lbl = isBeforeAfterOnly ? (qStartOffset + qIdx + 1) : (romanNum[qStartOffset + qIdx] || (qStartOffset + qIdx + 1));
          const lTxt = String(q.leftText || '').trim();
          const rTxt = String(q.rightText || '').trim();
          const isAfter = lTxt && !rTxt;
          const isBefore = !lTxt && rTxt;
          return `
            <div class="qpg-between-item">
              <span class="q-num">${lbl}.</span>
              ${lTxt ? `<span class="qpg-between-num">${qpgFormatRationalHtml(qpgEscape(lTxt))}${isAfter ? ' =' : ''}</span>` : ''}
              <span class="qpg-between-box"></span>
              ${rTxt ? `<span class="qpg-between-num">${isBefore ? '= ' : ''}${qpgFormatRationalHtml(qpgEscape(rTxt))}</span>` : ''}
            </div>
          `;
        }).join('') +
        `</div>`;
    } else if (sec.mode === 'mathorder') {
      qsHtml = qs.map((q, qIdx) => {
        const nums = String(q.text || '').trim().split(/[\s,]+/).filter(Boolean);
        const boxCount = Math.max(2, nums.length || 5);
        const boxesHtml = Array.from({ length: boxCount }).map(() => `<span class="qpg-order-box"></span>`).join('<span class="qpg-order-comma">,</span>');
        return `
          <div class="qpg-order-row">
            <span class="q-num">${qStartOffset + qIdx + 1}.</span>
            <span class="qpg-order-nums">${nums.map(n => qpgFormatRationalHtml(qpgEscape(n))).join(', ')}</span>
            <div class="qpg-order-boxes-wrap">${boxesHtml}</div>
          </div>
        `;
      }).join('');
    } else if (sec.mode === 'mathvertical') {
      const cols = Math.min(4, Math.max(2, Number(sec.gridCols) || 3));
      const op = sec.mathOp || '+';
      const showCarry = !!sec.mathCarryBox;
      const showPv = !!sec.mathPlaceValue;
      const pvLabels = ['Th', 'H', 'T', 'O'];
      qsHtml = `<div class="qpg-vert-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">` +
        qs.map((q, qIdx) => {
          const letter = String.fromCharCode(97 + ((qStartOffset + qIdx) % 26));
          const rows = String(q.text || '').split(/[\n,;]+/).map(s => s.trim()).filter(Boolean);
          const cleanRows = rows.map(r => r.replace(/\s+/g, ''));
          const hasDecimal = cleanRows.some(r => r.includes('.'));
          const opRowIdx = rows.length >= 3 ? 1 : (rows.length === 2 ? 1 : 0);

          let colGridRows = [];
          let dotColIdx = -1;
          let totalCols = 2;

          if (hasDecimal) {
            const splitRows = cleanRows.map(r => {
              const dotPos = r.indexOf('.');
              return dotPos >= 0
                ? { intPart: r.slice(0, dotPos), decPart: r.slice(dotPos + 1) }
                : { intPart: r, decPart: '' };
            });
            const maxInt = Math.max(1, ...splitRows.map(sr => sr.intPart.length));
            const maxDec = Math.max(1, ...splitRows.map(sr => sr.decPart.length));
            dotColIdx = maxInt;
            totalCols = maxInt + 1 + maxDec;
            colGridRows = splitRows.map(sr => {
              const leftPad = Array(Math.max(0, maxInt - sr.intPart.length)).fill('').concat(sr.intPart.split(''));
              const rightPad = sr.decPart.split('').concat(Array(Math.max(0, maxDec - sr.decPart.length)).fill(''));
              return leftPad.concat(['.'], rightPad);
            });
          } else {
            totalCols = Math.max(2, ...cleanRows.map(r => r.length));
            colGridRows = cleanRows.map(r => {
              const digits = r.split('');
              return Array(Math.max(0, totalCols - digits.length)).fill('').concat(digits);
            });
          }

          const pvSlice = !hasDecimal ? pvLabels.slice(Math.max(0, pvLabels.length - totalCols)) : [];
          const carryRowHtml = showCarry ? `<div class="qpg-vert-row qpg-vert-carry-row"><span class="qpg-vert-op"></span>${Array.from({ length: totalCols }).map((_, cIdx) => {
            if (cIdx === dotColIdx) return `<span class="qpg-vert-d is-dot"></span>`;
            if (cIdx === totalCols - 1 && totalCols > 1) return `<span class="qpg-vert-d"></span>`;
            return `<span class="qpg-vert-d"><span class="qpg-vert-carry-box"></span></span>`;
          }).join('')}</div>` : '';

          return `
            <div class="qpg-vert-item">
              <span class="q-num" style="margin-top:2px;">${letter}.</span>
              <div class="qpg-vert-stack">
                ${carryRowHtml}
                ${showPv && pvSlice.length > 0 ? `<div class="qpg-vert-row qpg-vert-pv"><span class="qpg-vert-op"></span>${Array(Math.max(0, totalCols - pvSlice.length)).fill('<span class="qpg-vert-d"></span>').join('')}${pvSlice.map(l => `<span class="qpg-vert-d">${l}</span>`).join('')}</div>` : ''}
                ${colGridRows.map((colsArr, rIdx) => `
                  <div class="qpg-vert-row"><span class="qpg-vert-op">${rIdx === opRowIdx ? qpgEscape(op) : ''}</span>${colsArr.map((d, cIdx) => `<span class="qpg-vert-d${cIdx === dotColIdx ? ' is-dot' : ''}">${qpgEscape(d)}</span>`).join('')}</div>
                `).join('')}
                <div class="qpg-vert-row" style="width:100%;margin-top:2px;"><span class="qpg-vert-op"></span><div class="qpg-vert-ans"></div></div>
              </div>
            </div>
          `;
        }).join('') +
        `</div>`;
    } else if (sec.mode === 'mathexpand') {
      const boxCnt = Math.min(4, Math.max(2, Number(sec.expandBoxes) || 3));
      qsHtml = `<div class="qpg-expand-list">` +
        qs.map((q, qIdx) => {
          const letter = String.fromCharCode(97 + ((qStartOffset + qIdx) % 26));
          const parts = Array.isArray(q.parts) ? q.parts : [];
          return `
            <div class="qpg-expand-row">
              <span class="q-num">${letter}.</span>
              <span class="qpg-expand-num">${qpgEscape(q.text || '')}</span>
              <span class="qpg-expand-eq">=</span>
              ${Array.from({ length: boxCnt }).map((_, bIdx) => `
                ${bIdx > 0 ? '<span class="qpg-expand-plus">+</span>' : ''}
                <span class="qpg-expand-box">${qpgEscape(parts[bIdx] || '')}</span>
              `).join('')}
            </div>
          `;
        }).join('') +
        `</div>`;
    } else if (sec.mode === 'mathabacus') {
      const cols = Math.min(4, Math.max(2, Number(sec.gridCols) || 2));
      const rodXs = [24, 72, 120];
      const svgW = 144;
      const svgH = 100;
      const beadR = 5.6;
      const makeAbacusSvg = (h, t, o) => {
        const counts = [Math.min(9, Math.max(0, Number(h) || 0)), Math.min(9, Math.max(0, Number(t) || 0)), Math.min(9, Math.max(0, Number(o) || 0))];
        const rodsAndBeads = counts.map((cnt, idx) => {
          const x = rodXs[idx];
          const rod = `<line x1="${x}" y1="6" x2="${x}" y2="${svgH}" stroke="#0f172a" stroke-width="1.6"/>`;
          const beads = Array.from({ length: cnt }).map((_, bIdx) => {
            const cy = svgH - beadR - bIdx * (beadR * 2 - 0.5);
            return `<circle cx="${x}" cy="${cy}" r="${beadR}" fill="#5b84b1" stroke="#0f172a" stroke-width="1.1"/>`;
          }).join('');
          return rod + beads;
        }).join('');
        return `<svg width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}" style="display:block;">${rodsAndBeads}</svg>`;
      };
      qsHtml = `<div class="qpg-abacus-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">` +
        qs.map((q, qIdx) => {
          const letter = String.fromCharCode(97 + ((qStartOffset + qIdx) % 26));
          return `
            <div class="qpg-abacus-item">
              <span class="q-num" style="margin-top:4px;">${letter}.</span>
              <div class="qpg-abacus-unit">
                ${makeAbacusSvg(q.h, q.t, q.o)}
                <table class="qpg-abacus-tbl">
                  <tr><th>H</th><th>T</th><th>O</th></tr>
                  <tr><td></td><td></td><td></td></tr>
                </table>
              </div>
            </div>
          `;
        }).join('') +
        `</div>`;
    } else if (sec.mode === 'mathhorizontal') {
      const cols = Math.min(4, Math.max(2, Number(sec.gridCols) || 2));
      const rowsPerCol = Math.max(1, Math.ceil(qs.length / cols));
      qsHtml = `<div class="qpg-horiz-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr)); grid-template-rows: repeat(${rowsPerCol}, auto); grid-auto-flow: column;">` +
        qs.map((q, qIdx) => `
          <div class="qpg-horiz-item">
            <span class="q-num">${qStartOffset + qIdx + 1}.</span>
            <span class="qpg-horiz-expr">${qpgFormatRationalHtml(qpgEscape(q.text || ''))}</span>
            <span class="qpg-horiz-eq">=</span>
            <span class="qpg-horiz-line"${secBlankWidthCm > 0 ? ` style="width:${secBlankWidthCm}cm;max-width:${secBlankWidthCm}cm;flex:0 0 ${secBlankWidthCm}cm;"` : ''}></span>
          </div>
        `).join('') +
        `</div>`;
    } else if (sec.mode === 'mathnumberline') {
      const defMax = Math.max(5, Math.min(30, Number(sec.nlMax) || 17));
      const makeNumberLineSvg = (maxN) => {
        const w = 640;
        const h = 42;
        const padX = 24;
        const yLine = 16;
        const step = (w - padX * 2) / maxN;
        const ticks = Array.from({ length: maxN + 1 }).map((_, n) => {
          const x = (padX + n * step).toFixed(1);
          return `
            <line x1="${x}" y1="${yLine - 4}" x2="${x}" y2="${yLine + 4}" stroke="#0f172a" stroke-width="1.3"/>
            <text x="${x}" y="${yLine + 19}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0f172a">${n}</text>
          `;
        }).join('');
        return `
          <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;overflow:visible;">
            <line x1="8" y1="${yLine}" x2="${w - 8}" y2="${yLine}" stroke="#1e1b4b" stroke-width="1.6"/>
            <polygon points="4,${yLine} 12,${yLine - 4.5} 12,${yLine + 4.5}" fill="#1e1b4b"/>
            <polygon points="${w - 4},${yLine} ${w - 12},${yLine - 4.5} ${w - 12},${yLine + 4.5}" fill="#1e1b4b"/>
            ${ticks}
          </svg>
        `;
      };
      qsHtml = `<div class="qpg-nl-list">` +
        qs.map((q, qIdx) => {
          const letter = String.fromCharCode(97 + ((qStartOffset + qIdx) % 26));
          const maxN = Math.max(5, Math.min(30, Number(q.maxNum) || defMax));
          return `
            <div class="qpg-nl-item">
              <div class="qpg-nl-top">
                <span class="q-num">${letter})</span>
                <div class="qpg-nl-expr-pill">
                  <span>${qpgEscape(q.text || '')}</span>
                  <span>=</span>
                  <span class="qpg-nl-ans-box"></span>
                </div>
              </div>
              <div class="qpg-nl-line-wrap">${makeNumberLineSvg(maxN)}</div>
            </div>
          `;
        }).join('') +
        `</div>`;
    } else if (sec.mode === 'mathdivtable') {
      qsHtml = `<div class="qpg-divtable-list">` +
        qs.map((q) => {
          const opLbl = String(q.leftText ?? '÷ 2').trim() || '÷ 2';
          const nums = String(q.text || '').trim().split(/[\s,]+/).filter(Boolean);
          const colsList = nums.length > 0 ? nums : Array(10).fill('');
          return `
            <table class="qpg-divtable">
              <tr>
                <th rowspan="2" class="qpg-divtable-op">${qpgEscape(opLbl)}</th>
                ${colsList.map(n => `<th>${qpgEscape(n)}</th>`).join('')}
              </tr>
              <tr>
                ${colsList.map(() => '<td></td>').join('')}
              </tr>
            </table>
          `;
        }).join('') +
        `</div>`;
    } else if (sec.mode === 'mathmissing') {
      qsHtml = `<div class="qpg-missing-list">` +
        qs.map((q) => {
          const tokens = String(q.text || '').trim().split(/[\s,]+/).filter(Boolean);
          return `<div class="qpg-missing-row">` +
            tokens.map(tok => /^[_?]+$/.test(tok)
              ? `<span class="qpg-missing-blank"${secBlankWidthCm > 0 ? ` style="width:${secBlankWidthCm}cm;min-width:0;"` : ''}></span>`
              : `<span class="qpg-missing-num">${qpgEscape(tok)}</span>`
            ).join('') +
            `</div>`;
        }).join('') +
        `</div>`;
    } else if (sec.mode === 'mathcompare') {
      const cols = Math.min(4, Math.max(2, Number(sec.gridCols) || 3));
      qsHtml = `<div class="qpg-compare-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">` +
        qs.map((q, qIdx) => {
          const letter = String.fromCharCode(97 + ((qStartOffset + qIdx) % 26));
          return `
            <div class="qpg-compare-item">
              <span class="q-num">${letter}</span>
              <span class="qpg-compare-num">${qpgFormatRationalHtml(qpgEscape(q.leftText || ''))}</span>
              <span class="qpg-compare-line"${secBlankWidthCm > 0 ? ` style="width:${secBlankWidthCm}cm;min-width:0;"` : ''}></span>
              <span class="qpg-compare-num">${qpgFormatRationalHtml(qpgEscape(q.rightText || ''))}</span>
            </div>
          `;
        }).join('') +
        `</div>`;
    } else if (sec.mode === 'mathlongdiv') {
      const cols = Math.min(4, Math.max(2, Number(sec.gridCols) || 3));
      qsHtml = `<div class="qpg-longdiv-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">` +
        qs.map((q, qIdx) => {
          const letter = String.fromCharCode(97 + ((qStartOffset + qIdx) % 26));
          return `
            <div class="qpg-longdiv-item">
              <span class="q-num">${letter}.</span>
              <div class="qpg-longdiv-wrap">
                <span class="qpg-longdiv-div">${qpgEscape(q.leftText || '')}</span>
                <span class="qpg-longdiv-box">${qpgEscape(q.text || '')}</span>
              </div>
            </div>
          `;
        }).join('') +
        `</div>`;
    } else if (sec.mode === 'oddoneout') {
      qsHtml = `<div class="qpg-odd-list">` +
        qs.map((q, qIdx) => {
          const raw = String(q.text || '').trim();
          const words = raw.includes(',')
            ? raw.split(',').map(s => s.trim()).filter(Boolean)
            : raw.split(/\s+/).filter(Boolean);
          const colCount = Math.max(1, words.length);
          return `
            <div class="qpg-odd-row">
              <span class="q-num">${qStartOffset + qIdx + 1}.</span>
              <div class="qpg-odd-words" style="grid-template-columns: repeat(${colCount}, minmax(0, 1fr));">
                ${words.map(w => `<span><span class="qpg-odd-word-pill">${qpgEscape(w)}</span></span>`).join('')}
              </div>
            </div>
          `;
        }).join('') +
        `</div>`;
    } else if (sec.mode === 'lettergrid') {
      const rowsCnt = Math.max(1, Math.min(8, Number(sec.gridRows) || 2));
      const colsCnt = Math.max(4, Math.min(15, Number(sec.gridCols) || 13));
      qsHtml = qs.map(() =>
        `<table class="qpg-letter-grid"><tbody>` +
        Array.from({ length: rowsCnt }).map(() =>
          `<tr>${Array.from({ length: colsCnt }).map(() => '<td></td>').join('')}</tr>`
        ).join('') +
        `</tbody></table>`
      ).join('');
    } else if (sec.mode === 'letterbeforeafter') {
      const cols = Math.min(4, Math.max(2, Number(sec.gridCols) || 3));
      const rowsPerCol = Math.max(1, Math.ceil(qs.length / cols));
      qsHtml = `<div class="qpg-lba-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr)); grid-template-rows: repeat(${rowsPerCol}, auto); grid-auto-flow: column;">` +
        qs.map((q, qIdx) => {
          const isAfter = q.pos === 'after';
          const letterHtml = `<span class="qpg-lba-char">${qpgEscape(q.text || '')}</span>`;
          const lineHtml = `<span class="qpg-lba-line"></span>`;
          return `
            <div class="qpg-lba-item">
              <span class="q-num">${qStartOffset + qIdx + 1}.</span>
              ${isAfter ? letterHtml + lineHtml : lineHtml + letterHtml}
            </div>
          `;
        }).join('') +
        `</div>`;
    } else if (sec.mode === 'mathtables') {
      const cols = Math.min(4, Math.max(2, Number(sec.gridCols) || 3));
      const showFirst = sec.showFirstRow !== false;
      qsHtml = `<div class="qpg-tables-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">` +
        qs.map((q) => {
          const n = parseInt(q.text, 10) || 2;
          const rowsHtml = Array.from({ length: 10 }, (_, idx) => {
            const m = idx + 1;
            const ans = (m === 1 && showFirst) ? String(n) : '';
            return `<div class="qpg-table-row"><span>${n} &times; ${m} =</span><span class="qpg-table-box">${ans}</span></div>`;
          }).join('');
          return `
            <div class="qpg-table-card">
              <div class="qpg-table-hdr">${n} &times; 1 = ${n}</div>
              <div class="qpg-table-body">${rowsHtml}</div>
            </div>
          `;
        }).join('') +
        `</div>`;
    } else if (sec.mode === 'poem') {
      qsHtml = qs.map((q) => {
        const totalLines = Math.max(2, Math.min(10, Number(q.lines) || 4));
        const midCount = Math.max(0, totalLines - 2);
        const startTxt = String(q.leftText || '').trim();
        const endTxt = String(q.rightText || '').trim();
        const midHtml = Array.from({ length: midCount }).map(() => `<div class="qpg-poem-row"><span class="qpg-poem-line"></span></div>`).join('');
        return `
          <div class="qpg-poem-block">
            <div class="qpg-poem-row">${startTxt ? `<span class="qpg-poem-txt">${qpgEscape(startTxt)}</span>` : ''}<span class="qpg-poem-line"></span></div>
            ${midHtml}
            <div class="qpg-poem-row"><span class="qpg-poem-line"></span>${endTxt ? `<span class="qpg-poem-txt">${qpgEscape(endTxt)}</span>` : ''}</div>
          </div>
        `;
      }).join('');
    } else if (sec.mode === 'letterwriting') {
      const bodyLines = Math.max(2, Math.min(16, Number(sec.ansLines) || 6));
      const showFmt = sec.showLetterFormat !== false;
      const linesHtml = Array.from({ length: bodyLines }).map(() => `<div class="qpg-letter-line"></div>`).join('');
      qsHtml = qs.map((q, qIdx) => `
        <div class="q-row">
          <div class="q-text-line"><span class="q-num">${qStartOffset + qIdx + 1}.</span><span>${formatQText(q.text)}</span></div>
          ${showFmt ? `
            <div class="qpg-letter-box">
              <div style="display:flex;justify-content:space-between;"><span><strong>From,</strong></span><span><strong>Date :</strong> ______________</span></div>
              <div class="qpg-letter-short-line"></div>
              <div class="qpg-letter-short-line"></div>
              <div style="margin-top:4px;"><strong>To,</strong></div>
              <div class="qpg-letter-short-line"></div>
              <div class="qpg-letter-short-line"></div>
              <div style="margin-top:4px;display:flex;align-items:flex-end;gap:6px;"><strong>Subject :</strong><span class="qpg-letter-line" style="flex:1;"></span></div>
              <div style="margin-top:6px;"><strong>Respected Sir / Madam,</strong></div>
              ${linesHtml}
              <div style="display:flex;justify-content:space-between;margin-top:6px;"><span><strong>Thanking you,</strong></span><span><strong>Yours obediently,</strong></span></div>
              <div style="text-align:right;margin-top:12px;">______________________</div>
            </div>
          ` : `<div class="qpg-letter-box" style="border:none;padding-left:24px;">${linesHtml}</div>`}
        </div>
      `).join('');
    } else if (sec.mode === 'drawdiagram') {
      qsHtml = qs.map((q) => {
        const boxH = Math.max(2, Math.min(22, Number(q.boxHeightCm) || 5));
        const hasImg = !!(q.image && q.image.dataUrl);
        const rot = hasImg ? Number(q.image.rotateDeg || 0) : 0;
        const imgTag = hasImg
          ? `<img src="${q.image.dataUrl}" style="position:absolute;left:${Number(q.imgX ?? 10)}%;top:${Number(q.imgY ?? 18)}%;width:${Number(q.image.widthCm || 5)}cm;height:${Number(q.image.heightCm || 3.8)}cm;object-fit:contain;${rot ? `transform:rotate(${rot}deg);` : ''}">`
          : '';
        return `
          <div class="qpg-draw-box" style="height:${boxH}cm;">
            ${q.text ? `<div class="qpg-draw-prompt">${qpgEscape(q.text)}</div>` : ''}
            ${imgTag}
          </div>
        `;
      }).join('');
    } else if (sec.mode === 'fullpageimage') {
      qsHtml = qs.map((q) => {
        if (!q.image || !q.image.dataUrl) {
          return `<div style="height:18cm;border:1.4px dashed #94a3b8;display:flex;align-items:center;justify-content:center;color:#64748b;margin-left:34px;">Upload Full-Page Image</div>`;
        }
        const w = Math.min(19, Math.max(2, Number(q.image.widthCm || 18)));
        const h = Math.min(24, Math.max(2, Number(q.image.heightCm || 18.5)));
        const rot = Number(q.image.rotateDeg || 0);
        const xPct = Number(q.imgX ?? 0);
        const yPct = Number(q.imgY ?? 0);
        if (xPct > 0 || yPct > 0) {
          return `<div class="qpg-fullpage-wrap" style="position:relative;height:${h}cm;margin:2px 0;break-inside:avoid;page-break-inside:avoid;overflow:hidden;"><img class="qpg-fullpage-img" src="${q.image.dataUrl}" style="position:absolute;left:${xPct}%;top:${yPct}%;width:${w}cm;height:${h}cm;max-width:100%;object-fit:fill;${rot ? `transform:rotate(${rot}deg);` : ''}"></div>`;
        }
        return `<div class="qpg-fullpage-wrap" style="text-align:center;margin:2px 0;break-inside:avoid;page-break-inside:avoid;"><img class="qpg-fullpage-img" src="${q.image.dataUrl}" style="width:${w}cm;height:${h}cm;max-width:100%;object-fit:fill;display:block;margin:0 auto;${rot ? `transform:rotate(${rot}deg);` : ''}"></div>`;
      }).join('');
    } else {
      qsHtml = qs.map((q, qIdx) => {
      let bodyHtml = '';
      const qNumber = qStartOffset + qIdx + 1;
      if (sec.mode === 'standard' && ansStyle === 'right-box') {
        bodyHtml += `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:14px;">
          <div class="q-text-line"><span class="q-num">${qNumber}.</span><span>${formatQText(q.text)}</span></div>
          <div style="width:60px;height:25px;border:1.3px solid #0f172a;border-radius:3px;flex-shrink:0;margin-top:0;"></div>
        </div>`;
      } else if (sec.mode === 'standard' && ansStyle === 'right-2cm-line') {
        bodyHtml += `<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:14px;">
          <div class="q-text-line"><span class="q-num">${qNumber}.</span><span>${formatQText(q.text)}</span></div>
          <div style="width:${secBlankWidthCm > 0 ? secBlankWidthCm : 2}cm;border-bottom:1.4px solid #0f172a;height:19px;flex-shrink:0;"></div>
        </div>`;
      } else if (sec.mode === 'standard' && ansStyle === 'inline-blank') {
        bodyHtml += `<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;">
          <div class="q-text-line"><span class="q-num">${qNumber}.</span><span>${formatQText(q.text)}</span></div>
          <div style="${secBlankWidthCm > 0 ? `width:${secBlankWidthCm}cm;flex:0 0 ${secBlankWidthCm}cm;` : 'flex:1;max-width:46%;'}border-bottom:1.2px solid #0f172a;height:18px;"></div>
        </div>`;
      } else if (sec.mode === 'standard' && ansStyle === 'inline-ans') {
        bodyHtml += `<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:10px;">
          <div class="q-text-line"><span class="q-num">${qNumber}.</span><span>${formatQText(q.text)}</span></div>
          <div style="display:flex;align-items:flex-end;gap:6px;flex:1;max-width:44%;min-width:140px;">
            <span class="ans-lbl" style="white-space:nowrap;">Ans.:</span>
            <span class="ans-rule"></span>
          </div>
        </div>`;
      } else {
        bodyHtml += `<div class="q-text-line"><span class="q-num">${qNumber}.</span><span>${formatQText(q.text)}</span></div>`;
      }

      bodyHtml += imgHtml(q.image);

      if (sec.mode === 'mcq' && Array.isArray(q.options)) {
        const cls = sec.mcqLayout === 'inline' ? 'mcq-inline' : (sec.mcqLayout === 'vertical' ? 'mcq-vertical' : 'mcq-grid');
        const tickHtml = sec.mcqTickBox ? '<span class="mcq-tick-box"></span>' : '';
        bodyHtml += `<div class="${cls}">` +
          q.options.map((opt, oIdx) => `<div class="mcq-opt">${tickHtml}<strong style="flex-shrink:0;">(${qpgEscape((opt.label || String.fromCharCode(65 + oIdx)).toLowerCase())})</strong><span class="mcq-opt-text">${formatMathEscaped(opt.text || '')}${imgHtml(opt.image)}</span></div>`).join('') +
          `</div>`;
      }

      if (sec.mode === 'match' && Array.isArray(q.pairs)) {
        bodyHtml += `<table class="match-tbl"><tbody>` +
          q.pairs.map((p, pIdx) => `<tr>
            <td style="width:5%;font-weight:700;">${pIdx + 1}.</td>
            <td style="width:36%;">${formatMathEscaped(p.leftText || '')}${imgHtml(p.leftImage)}</td>
            <td style="width:18%;text-align:center;color:#475569;font-size:10pt;letter-spacing:14px;">• &nbsp; •</td>
            <td style="width:41%;">${formatMathEscaped(p.rightText || '')}${imgHtml(p.rightImage)}</td>
          </tr>`).join('') +
          `</tbody></table>`;
      }

      if (Array.isArray(q.subQuestions) && q.subQuestions.length > 0) {
        bodyHtml += `<div class="subq-wrap">` +
          q.subQuestions.map((sq, subIdx) => `<div class="subq-row"><strong>${subLetters[subIdx] || (subIdx + 1)})</strong> <span>${qpgEscape(sq.text || '')}</span>${imgHtml(sq.image)}</div>`).join('') +
          `</div>`;
      }

      if (sec.mode === 'standard' && ansStyle === 'ans-line') {
        const lineCnt = Math.max(1, Math.min(20, Number(sec.ansLines) || 1));
        bodyHtml += `<div class="ans-line-row">
          <span class="ans-lbl">Ans.:</span>
          <span class="ans-rule"></span>
        </div>`;
        for (let l = 1; l < lineCnt; l++) {
          bodyHtml += `<div class="ans-line-row" style="margin-top:8px;"><span class="ans-rule"></span></div>`;
        }
      }

      return `<div class="q-row">${bodyHtml}</div>`;
    }).join('');
      const isFillBlankSec = sec.mode === 'standard' && /fill in/i.test(sec.questionType || '');
      if (isFillBlankSec) {
        const fibCols = Math.min(4, Math.max(1, Number(sec.gridCols) || (sec.sideBySide ? 2 : 1)));
        if (fibCols >= 2) {
          qsHtml = `<div class="qpg-std-grid2" style="grid-template-columns: repeat(${fibCols}, minmax(0, 1fr));">${qsHtml}</div>`;
        }
      } else {
        const canAutoSideBySide = sec.mode === 'standard' && qs.length >= 2 && !sec.passage && ansStyle !== 'ans-line' &&
          qs.every(q => String(q.text || '').trim().length <= 36 && !(q.image && q.image.dataUrl) && !(q.subQuestions && q.subQuestions.length > 0));
        if ((sec.mode === 'standard' || sec.mode === 'mcq') && (sec.sideBySide || canAutoSideBySide)) {
          qsHtml = `<div class="qpg-std-grid2">${qsHtml}</div>`;
        }
      }
    }

    return `
      ${!qsSlice && sec.pageBreakBefore ? '<div class="qpg-page-break"><span>Page Break</span></div>' : ''}
      <div class="sec-block">
        ${qStartOffset === 0 ? `
          <div class="sec-hdr">
            <span class="sec-title"><span class="sec-roman">${roman[sIdx] || (sIdx + 1)}.</span><span>${qpgEscape(sec.heading || sec.questionType)}</span></span>
            <span class="sec-marks">${markFormula}</span>
          </div>
          ${sec.passage ? `<div class="sec-passage">${qpgEscape(sec.passage)}</div>` : ''}
          ${qStartOffset === 0 && sec.image && sec.image.dataUrl ? imgHtml(sec.image) : ''}
        ` : `<div style="font-size:${subPt}pt;font-weight:700;color:#475569;margin-bottom:6px;">${roman[sIdx] || (sIdx + 1)}. ${qpgEscape(sec.heading || sec.questionType)} (Contd.)</div>`}
        ${qsHtml}
      </div>
    `;
  };

  const renderSectionsFlow = (items) => {
    let out = '';
    for (let i = 0; i < items.length; i++) {
      const cur = items[i];
      const next = items[i + 1];
      if (cur.sec.sideBySide && next && next.sec.sideBySide && !next.sec.pageBreakBefore) {
        out += `<div class="qpg-sec-pair">${renderSectionBlock(cur.sec, cur.sIdx, cur.qStartOffset, cur.qsSlice)}${renderSectionBlock(next.sec, next.sIdx, next.qStartOffset, next.qsSlice)}</div>`;
        i++;
      } else {
        out += renderSectionBlock(cur.sec, cur.sIdx, cur.qStartOffset, cur.qsSlice);
      }
    }
    return out;
  };

  const sections = qpgPaper.sections || [];
  const requestedPages = Math.max(0, parseInt(qpgPaper.numPages, 10) || 0);
  const sectionsHtml = renderSectionsFlow(sections.map((sec, sIdx) => ({ sec, sIdx, qStartOffset: 0, qsSlice: null })));

  const dateText = qpgPaper.examDate && typeof formatExDateDMY === 'function' ? formatExDateDMY(qpgPaper.examDate) : (qpgPaper.examDate || '');
  const examLogoSrc = qpgSavedExamLogoUrl || `${window.location.origin}/custom-exam-logo.png`;
  const photoLogoSrc = `${window.location.origin}/custom-photo-logo.png`;
  const publicLogoSrc = `${window.location.origin}/custom-logo.png`;
  const fallbackLogo = `${window.location.origin}/icon-192.png`;

  const pt = Math.max(8, Math.min(18, Number(qpgPaper.fontSizePt || 10)));
  const boldPt = pt + 2;
  const subPt = Math.max(8, pt - 1);
  const wMarks = qpgPaper.writtenMarks ? Number(qpgPaper.writtenMarks) : '';
  const oMarks = qpgPaper.oralMarks ? Number(qpgPaper.oralMarks) : '';
  const marksHtml = (wMarks !== '' && oMarks !== '')
    ? `<span style="font-weight:700;font-size:${boldPt}pt;">Written :</span> <span class="qpg-frac"><span class="top"></span><span class="bot">${wMarks}</span></span> &nbsp;<span style="font-weight:700;">+</span>&nbsp; <span style="font-weight:700;font-size:${boldPt}pt;">Oral :</span> <span class="qpg-frac"><span class="top"></span><span class="bot">${oMarks}</span></span> &nbsp;<span style="font-weight:700;">=</span>&nbsp; <span style="font-weight:700;font-size:${boldPt}pt;">Total :</span> <span class="qpg-frac"><span class="top"></span><span class="bot">${qpgPaper.maxMarks || (wMarks + oMarks)}</span></span>`
    : `<span style="font-weight:700;font-size:${boldPt}pt;">Marks Obtained :</span> <span class="qpg-frac"><span class="top"></span><span class="bot">${qpgPaper.maxMarks || 25}</span></span>`;
  const fontFam = getQpgResolvedFontFamily();

  const css = `
    .qpg-paper-sheet { font-family: ${fontFam}; color: #000000; font-size: ${pt}pt; line-height: 1.44; text-align: left; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .qpg-paper-sheet *, .qpg-paper-sheet *::before, .qpg-paper-sheet *::after { box-sizing: border-box; }
    .qpg-paper-sheet strong, .qpg-paper-sheet b, .qpg-paper-sheet th { font-size: ${boldPt}pt; font-weight: 700; }
    .qpg-paper-sheet .page-frame { border: 2.6px solid #000000; outline: 1px solid #000000; outline-offset: -5px; padding: 6px; min-height: 274mm; display: flex; flex-direction: column; box-sizing: border-box; background: #fff; }
    .qpg-paper-sheet .qpg-page-break { page-break-before: always; break-before: page; border-top: 2px dashed #94a3b8; margin: 14px 0; text-align: center; position: relative; height: 10px; }
    .qpg-paper-sheet .qpg-page-break span { position: relative; top: -10px; background: #fff; padding: 0 10px; font-size: 8.5pt; color: #64748b; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; }
    @media print {
      .qpg-paper-sheet .page-frame { min-height: 274mm; margin-bottom: 0 !important; border: 2.6px solid #000000; outline: 1px solid #000000; outline-offset: -5px; padding: 6px; display: flex; flex-direction: column; box-sizing: border-box; }
      .qpg-paper-sheet .qpg-page-break { border: none; margin: 0; height: 0; }
      .qpg-paper-sheet .qpg-page-break span { display: none; }
    }
    .qpg-paper-sheet .school-hdr { position: relative; display: flex; align-items: center; justify-content: center; padding: 2px 4px 4px; border-bottom: none; background: #ffffff; }
    .qpg-paper-sheet .school-hdr img { width: 18.5cm; height: 2cm; max-width: 100%; object-fit: contain; display: block; margin: 0 auto; }
    .qpg-paper-sheet .qpg-hdr-barcode { position: absolute; top: 2px; right: 4px; background: #ffffff; padding: 1px 3px; text-align: center; line-height: 1; z-index: 2; }
    .qpg-paper-sheet .exam-grid { width: 100%; border-collapse: collapse; font-size: ${pt}pt; border: none; font-family: Cambria, 'Times New Roman', serif !important; }
    .qpg-paper-sheet .exam-grid td { padding: 2px 6px; border: none; vertical-align: middle; white-space: nowrap; font-family: Cambria, 'Times New Roman', serif !important; }
    .qpg-paper-sheet .exam-grid td.val-bold { font-size: ${boldPt}pt; font-weight: 700; }
    .qpg-paper-sheet .exam-grid .val-u { text-decoration: underline; }
    .qpg-paper-sheet .exam-banner { background: #f8fafc; font-weight: 700; font-size: ${boldPt}pt; text-align: left; text-decoration: underline; color: #0f172a; border: 1px solid #cbd5e1 !important; border-radius: 4px; padding: 4px 10px !important; font-family: Cambria, 'Times New Roman', serif !important; }
    .qpg-paper-sheet .qpg-frac { display: inline-flex; flex-direction: column; align-items: center; vertical-align: middle; line-height: 1.05; margin: 0 3px; font-weight: 700; }
    .qpg-paper-sheet .qpg-frac .top { display: block; width: 32px; border-bottom: 1.4px solid #000000; height: 18px; }
    .qpg-paper-sheet .qpg-frac .bot { display: block; font-size: inherit; padding-top: 1px; }
    .qpg-paper-sheet .sign-strip { display: flex; justify-content: space-between; gap: 10px; padding: 5px 10px; margin: 6px 0 6px; font-weight: 700; font-size: ${pt}pt; border: 1px solid #cbd5e1; border-radius: 4px; background: #f8fafc; white-space: nowrap; color: #0f172a; font-family: Cambria, 'Times New Roman', serif !important; }
    .qpg-paper-sheet .sign-line { display: inline-block; width: 2.8cm; border-bottom: 1.2px solid #0f172a; height: 0.9em; vertical-align: baseline; margin-left: 4px; }
    .qpg-paper-sheet .hdr-end-rule { border-bottom: 1.5px solid #000000; margin: 0 0 6px; }
    .qpg-paper-sheet .m-box { display: inline-block; width: 25px; height: 15px; border: 1.2px solid #0f172a; border-radius: 3px; vertical-align: middle; margin: 0 2px; background: #fff; }
    .qpg-paper-sheet .body-area { padding: 10px 14px; flex: 1; }
    .qpg-paper-sheet .note-bar { font-style: italic; font-size: ${pt}pt; margin-bottom: 10px; color: #0f172a; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 4px; padding: 4px 10px; }
    .qpg-paper-sheet .sec-block { margin-bottom: 14px; }
    .qpg-paper-sheet .sec-hdr { display: flex; justify-content: space-between; align-items: center; font-weight: 700; font-size: ${boldPt}pt; padding: 4px 10px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 4px; margin-bottom: 8px; page-break-after: avoid; break-after: avoid; }
    .qpg-paper-sheet .sec-title { display: inline-flex; align-items: center; gap: 8px; }
    .qpg-paper-sheet .sec-roman { background: #0f172a; color: #ffffff; padding: 1px 8px; border-radius: 3px; font-weight: 700; font-size: ${boldPt}pt; }
    .qpg-paper-sheet .sec-marks { background: #ffffff; border: 1.2px solid #475569; padding: 1px 9px; border-radius: 4px; font-weight: 700; font-size: ${boldPt}pt; white-space: nowrap; color: #0f172a; }
    .qpg-paper-sheet .sec-passage { padding: 6px 10px; margin: 4px 0 8px 34px; background: #f8fafc; border: 1px solid #cbd5e1; border-left: 3px solid #000000; font-size: ${pt}pt; white-space: pre-wrap; }
    .qpg-paper-sheet .q-row { padding: 3px 4px 7px 34px; page-break-inside: avoid; break-inside: avoid; font-size: ${pt}pt; }
    .qpg-paper-sheet .q-text-line { display: flex; align-items: flex-start; gap: 7px; font-weight: 400; font-size: ${pt}pt; white-space: pre-line; }
    .qpg-paper-sheet .q-num { font-weight: 700; font-size: ${boldPt}pt; min-width: 19px; color: #000000; }
    .qpg-paper-sheet .qpg-blank-6cm { display: inline-block; width: 6cm; max-width: 100%; border-bottom: 1.4px solid #0f172a; vertical-align: baseline; margin: 0 3px; height: 0.95em; }
    .qpg-paper-sheet .qpg-blank-cm { display: inline-block; max-width: 100%; border-bottom: 1.4px solid #0f172a; vertical-align: baseline; margin: 0 3px; height: 0.95em; }
    .qpg-paper-sheet .qpg-word-grid { display: grid; gap: 10px 26px; padding: 4px 6px 8px 34px; font-size: ${pt}pt; }
    .qpg-paper-sheet .qpg-word-item { display: flex; align-items: flex-end; gap: 8px; min-width: 0; }
    .qpg-paper-sheet .qpg-word-txt { font-weight: 600; white-space: nowrap; }
    .qpg-paper-sheet .qpg-word-sym { font-weight: 700; color: #0f172a; }
    .qpg-paper-sheet .qpg-word-line { flex: 1; min-width: 36px; border-bottom: 1.3px solid #0f172a; height: 15px; }
    .qpg-paper-sheet .qpg-pic-table { width: calc(100% - 14px); margin: 4px 0 8px 14px; border-collapse: collapse; table-layout: fixed; }
    .qpg-paper-sheet .qpg-pic-cell { border: 1.2px solid #0f172a; padding: 16px 6px 6px; text-align: center; vertical-align: middle; background: #fff; position: relative; }
    .qpg-paper-sheet .qpg-pic-num { position: absolute; top: 3px; left: 6px; font-weight: 800; font-size: ${subPt}pt; color: #0f172a; }
    .qpg-paper-sheet .qpg-pic-img { max-width: 100%; max-height: 2.8cm; width: auto; height: auto; object-fit: contain; display: block; margin: 0 auto; }
    .qpg-paper-sheet .qpg-pic-ans { border: 1.2px solid #0f172a; height: 28px; background: #fff; }
    .qpg-paper-sheet .qpg-between-grid { display: grid; gap: 10px 24px; padding: 4px 8px 8px 18px; font-size: ${pt}pt; }
    .qpg-paper-sheet .qpg-between-item { display: flex; align-items: center; gap: 10px; }
    .qpg-paper-sheet .qpg-between-num { font-weight: 600; min-width: 28px; text-align: center; }
    .qpg-paper-sheet .qpg-between-box { display: inline-block; flex: 1; min-width: 78px; max-width: 140px; height: 30px; border: 1.3px solid #0f172a; background: #fff; }
    .qpg-paper-sheet .qpg-order-row { display: flex; align-items: center; gap: 10px; padding: 5px 8px 8px 34px; flex-wrap: wrap; }
    .qpg-paper-sheet .qpg-order-nums { font-weight: 600; min-width: 140px; }
    .qpg-paper-sheet .qpg-order-boxes-wrap { display: inline-flex; align-items: flex-end; gap: 4px; margin-left: auto; }
    .qpg-paper-sheet .qpg-order-box { display: inline-block; width: 42px; height: 26px; border: 1.3px solid #0f172a; border-radius: 3px; background: #fff; }
    .qpg-paper-sheet .qpg-order-comma { font-weight: 700; padding: 0 2px; }
    .qpg-paper-sheet .qpg-vert-grid { display: grid; gap: 16px 20px; padding: 6px 8px 10px 18px; font-size: ${pt}pt; }
    .qpg-paper-sheet .qpg-vert-item { display: flex; align-items: flex-start; gap: 10px; break-inside: avoid; page-break-inside: avoid; }
    .qpg-paper-sheet .qpg-vert-stack { display: inline-flex; flex-direction: column; align-items: stretch; gap: 3px; }
    .qpg-paper-sheet .qpg-vert-carry-row { margin-bottom: 2px; }
    .qpg-paper-sheet .qpg-vert-carry-box { display: inline-block; width: 17px; height: 17px; border: 1.2px solid #0f172a; background: #fff; }
    .qpg-paper-sheet .qpg-vert-row { display: flex; align-items: center; gap: 5px; font-weight: 600; }
    .qpg-paper-sheet .qpg-vert-pv { font-weight: 700; color: #0f172a; }
    .qpg-paper-sheet .qpg-vert-op { width: 16px; text-align: center; font-weight: 900; color: #6d28d9; font-size: ${pt + 2}pt; flex-shrink: 0; }
    .qpg-paper-sheet .qpg-vert-d { width: 18px; text-align: center; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .qpg-paper-sheet .qpg-vert-d.is-dot { width: 8px; font-weight: 800; }
    .qpg-paper-sheet .qpg-vert-ans { flex: 1; min-width: 64px; height: 24px; border: 1.3px solid #0f172a; background: #fff; }
    .qpg-paper-sheet .qpg-rfrac { display: inline-flex; align-items: center; gap: 2px; vertical-align: middle; margin: 0 2px; }
    .qpg-paper-sheet .qpg-rfrac-sign { font-weight: 700; }
    .qpg-paper-sheet .qpg-rfrac-whole { font-weight: 600; }
    .qpg-paper-sheet .qpg-rfrac-frac { display: inline-flex; flex-direction: column; align-items: center; line-height: 1.05; font-size: 0.88em; }
    .qpg-paper-sheet .qpg-rfrac-num { display: block; padding: 0 3px 1px; border-bottom: 1.2px solid currentColor; text-align: center; }
    .qpg-paper-sheet .qpg-rfrac-den { display: block; padding: 1px 3px 0; text-align: center; }
    .qpg-paper-sheet .qpg-sqrt { display: inline-flex; align-items: stretch; vertical-align: middle; margin: 0 2px; }
    .qpg-paper-sheet .qpg-sqrt-rad { font-weight: 700; line-height: 1.05; padding-top: 1px; }
    .qpg-paper-sheet .qpg-sqrt-body { border-top: 1.2px solid currentColor; padding: 0 3px 0 1px; display: inline-flex; align-items: center; }
    .qpg-paper-sheet .qpg-root-idx { font-size: 0.65em; line-height: 1; margin-right: -2px; align-self: flex-start; }
    .qpg-paper-sheet .qpg-sup { font-size: 0.74em; line-height: 0; vertical-align: super; }
    .qpg-paper-sheet .qpg-expand-list { display: flex; flex-direction: column; gap: 10px; padding: 6px 8px 10px 18px; font-size: ${pt}pt; }
    .qpg-paper-sheet .qpg-expand-row { display: flex; align-items: center; gap: 12px; }
    .qpg-paper-sheet .qpg-expand-num { font-weight: 600; min-width: 48px; text-align: center; }
    .qpg-paper-sheet .qpg-expand-eq { font-weight: 700; }
    .qpg-paper-sheet .qpg-expand-box { display: inline-flex; align-items: center; justify-content: center; width: 78px; height: 25px; border: 1.3px solid #0f172a; background: #fff; font-weight: 600; }
    .qpg-paper-sheet .qpg-expand-plus { font-weight: 900; color: #6d28d9; font-size: ${pt + 2}pt; }
    .qpg-paper-sheet .qpg-abacus-grid { display: grid; gap: 18px 24px; padding: 6px 8px 12px 18px; font-size: ${pt}pt; }
    .qpg-paper-sheet .qpg-abacus-item { display: flex; align-items: flex-start; gap: 8px; break-inside: avoid; page-break-inside: avoid; }
    .qpg-paper-sheet .qpg-abacus-unit { display: inline-flex; flex-direction: column; align-items: center; }
    .qpg-paper-sheet .qpg-abacus-tbl { width: 144px; border-collapse: collapse; table-layout: fixed; }
    .qpg-paper-sheet .qpg-abacus-tbl th, .qpg-paper-sheet .qpg-abacus-tbl td { border: 1.3px solid #0f172a; text-align: center; height: 22px; background: #fff; }
    .qpg-paper-sheet .qpg-abacus-tbl th { font-weight: 800; font-size: ${pt}pt; }
    .qpg-paper-sheet .qpg-horiz-grid { display: grid; gap: 12px 32px; padding: 6px 8px 10px 18px; font-size: ${pt}pt; }
    .qpg-paper-sheet .qpg-horiz-item { display: flex; align-items: flex-end; gap: 10px; }
    .qpg-paper-sheet .qpg-horiz-expr { font-weight: 600; min-width: 48px; }
    .qpg-paper-sheet .qpg-horiz-eq { font-weight: 700; }
    .qpg-paper-sheet .qpg-horiz-line { flex: 1; max-width: 105px; border-bottom: 1.3px solid #0f172a; height: 15px; }
    .qpg-paper-sheet .qpg-nl-list { display: flex; flex-direction: column; gap: 10px; padding: 6px 8px 10px 16px; font-size: ${pt}pt; }
    .qpg-paper-sheet .qpg-nl-item { padding-bottom: 8px; border-bottom: 1px solid #e2e8f0; break-inside: avoid; page-break-inside: avoid; }
    .qpg-paper-sheet .qpg-nl-item:last-child { border-bottom: none; padding-bottom: 0; }
    .qpg-paper-sheet .qpg-nl-top { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
    .qpg-paper-sheet .qpg-nl-expr-pill { display: inline-flex; align-items: center; gap: 8px; padding: 3px 10px; border: 1.2px solid #7dd3fc; background: #f0f9ff; border-radius: 6px; font-weight: 700; }
    .qpg-paper-sheet .qpg-nl-ans-box { display: inline-block; width: 52px; height: 22px; border: 1.5px solid #6d28d9; border-radius: 5px; background: #fff; }
    .qpg-paper-sheet .qpg-nl-line-wrap { width: 100%; padding-left: 16px; box-sizing: border-box; }
    .qpg-paper-sheet .qpg-divtable-list { display: flex; flex-direction: column; gap: 12px; padding: 6px 8px 10px 16px; }
    .qpg-paper-sheet .qpg-divtable { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${pt}pt; }
    .qpg-paper-sheet .qpg-divtable th, .qpg-paper-sheet .qpg-divtable td { border: 1.3px solid #0f172a; text-align: center; vertical-align: middle; height: 26px; background: #fff; }
    .qpg-paper-sheet .qpg-divtable th { font-weight: 800; }
    .qpg-paper-sheet .qpg-divtable-op { width: 58px; background: #f1f5f9 !important; font-size: ${pt + 2}pt; font-weight: 900; }
    .qpg-paper-sheet .qpg-missing-list { display: flex; flex-direction: column; gap: 10px; padding: 4px 8px 8px 34px; font-size: ${pt}pt; }
    .qpg-paper-sheet .qpg-missing-row { display: flex; align-items: flex-end; justify-content: space-between; gap: 10px; }
    .qpg-paper-sheet .qpg-missing-num { font-weight: 600; min-width: 24px; text-align: center; }
    .qpg-paper-sheet .qpg-missing-blank { flex: 1; min-width: 34px; border-bottom: 1.3px solid #000000; height: 15px; }
    .qpg-paper-sheet .qpg-compare-grid { display: grid; gap: 12px 26px; padding: 6px 8px 10px 34px; font-size: ${pt}pt; }
    .qpg-paper-sheet .qpg-compare-item { display: flex; align-items: flex-end; gap: 8px; }
    .qpg-paper-sheet .qpg-compare-num { font-weight: 600; min-width: 20px; text-align: center; }
    .qpg-paper-sheet .qpg-compare-line { flex: 1; max-width: 72px; border-bottom: 1.3px solid #000000; height: 15px; }
    .qpg-paper-sheet .qpg-longdiv-grid { display: grid; gap: 18px 22px; padding: 16px 8px 18px 34px; font-size: ${pt}pt; }
    .qpg-paper-sheet .qpg-longdiv-item { display: flex; align-items: flex-start; gap: 6px; min-height: 3.6cm; padding-top: 16px; box-sizing: border-box; break-inside: avoid; page-break-inside: avoid; }
    .qpg-paper-sheet .qpg-longdiv-wrap { display: inline-flex; align-items: baseline; }
    .qpg-paper-sheet .qpg-longdiv-div { padding-right: 4px; font-weight: 600; }
    .qpg-paper-sheet .qpg-longdiv-box { border-top: 1.5px solid #000000; border-left: 1.5px solid #000000; border-top-left-radius: 6px; padding: 1px 12px 0 7px; font-weight: 600; letter-spacing: 1px; }
    .qpg-paper-sheet .qpg-std-grid2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 20px; }
    .qpg-paper-sheet .qpg-sec-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; align-items: start; }
    .qpg-paper-sheet .qpg-odd-list { display: flex; flex-direction: column; gap: 10px; padding: 4px 8px 8px 34px; font-size: ${pt}pt; }
    .qpg-paper-sheet .qpg-odd-row { display: flex; align-items: baseline; gap: 10px; }
    .qpg-paper-sheet .qpg-odd-words { flex: 1; display: grid; gap: 8px; }
    .qpg-paper-sheet .qpg-odd-word-pill { display: inline-block; border: 1.2px dashed #475569; border-radius: 999px; padding: 1px 10px; }
    .qpg-paper-sheet .qpg-letter-grid { width: calc(100% - 34px); margin: 4px 0 10px 34px; border-collapse: collapse; table-layout: fixed; }
    .qpg-paper-sheet .qpg-letter-grid td { border: 1.3px solid #000000; height: 28px; background: #fff; text-align: center; }
    .qpg-paper-sheet .qpg-lba-grid { display: grid; gap: 14px 26px; padding: 6px 8px 10px 34px; font-size: ${pt}pt; }
    .qpg-paper-sheet .qpg-lba-item { display: flex; align-items: flex-end; gap: 10px; }
    .qpg-paper-sheet .qpg-lba-char { font-weight: 700; font-size: ${pt + 4}pt; line-height: 1.1; min-width: 24px; text-align: center; }
    .qpg-paper-sheet .qpg-lba-line { flex: 1; max-width: 82px; border-bottom: 1.3px solid #000000; height: 15px; }
    .qpg-paper-sheet .qpg-tables-grid { display: grid; gap: 12px 14px; padding: 6px 8px 10px 34px; font-size: ${pt}pt; }
    .qpg-paper-sheet .qpg-table-card { border: 1.3px solid #0f172a; border-radius: 6px; overflow: hidden; background: #fff; break-inside: avoid; page-break-inside: avoid; }
    .qpg-paper-sheet .qpg-table-hdr { background: #f1f5f9; border-bottom: 1.2px solid #0f172a; text-align: center; font-weight: 700; padding: 3px 6px; font-size: ${boldPt}pt; }
    .qpg-paper-sheet .qpg-table-body { padding: 6px 10px; display: flex; flex-direction: column; gap: 5px; }
    .qpg-paper-sheet .qpg-table-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-weight: 600; }
    .qpg-paper-sheet .qpg-table-box { display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 20px; border: 1.1px solid #0f172a; border-radius: 3px; background: #fff; font-weight: 700; }
    .qpg-paper-sheet .qpg-poem-block { display: flex; flex-direction: column; gap: 14px; padding: 6px 8px 10px 34px; max-width: 72%; font-size: ${pt}pt; }
    .qpg-paper-sheet .qpg-poem-row { display: flex; align-items: flex-end; gap: 8px; }
    .qpg-paper-sheet .qpg-poem-txt { font-weight: 600; white-space: nowrap; }
    .qpg-paper-sheet .qpg-poem-line { flex: 1; border-bottom: 1.3px solid #000000; height: 16px; }
    .qpg-paper-sheet .qpg-letter-box { margin: 6px 0 4px 24px; padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 4px; font-size: ${pt}pt; }
    .qpg-paper-sheet .qpg-letter-short-line { width: 42%; border-bottom: 1.1px dotted #475569; height: 18px; margin-left: 16px; }
    .qpg-paper-sheet .qpg-letter-line { width: 100%; border-bottom: 1.1px dotted #475569; height: 20px; }
    .qpg-paper-sheet .qpg-draw-box { position: relative; margin: 6px 0 8px 34px; border: 1.4px dashed #475569; background: #fff; overflow: hidden; break-inside: avoid; page-break-inside: avoid; }
    .qpg-paper-sheet .qpg-draw-prompt { padding: 6px 10px; font-size: ${pt}pt; }
    .qpg-paper-sheet .mcq-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 24px; align-items: start; margin: 5px 0 4px 26px; font-size: ${pt}pt; }
    .qpg-paper-sheet .mcq-inline { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px 14px; align-items: start; margin: 5px 0 4px 26px; font-size: ${pt}pt; }
    .qpg-paper-sheet .mcq-vertical { display: flex; flex-direction: column; gap: 4px; margin: 5px 0 4px 26px; font-size: ${pt}pt; }
    .qpg-paper-sheet .mcq-opt { display: flex; align-items: flex-start; gap: 5px; line-height: 1.38; min-width: 0; }
    .qpg-paper-sheet .mcq-opt-text { flex: 1; min-width: 0; word-break: break-word; }
    .qpg-paper-sheet .mcq-tick-box { display: inline-block; width: 11px; height: 11px; border: 1.3px solid #0f172a; border-radius: 2px; margin-top: 2px; flex-shrink: 0; }
    .qpg-paper-sheet .subq-wrap { margin: 5px 0 2px 26px; }
    .qpg-paper-sheet .subq-row { margin-bottom: 4px; }
    .qpg-paper-sheet .ans-line-row { margin-top: 6px; display: flex; align-items: flex-end; gap: 6px; padding-left: 24px; }
    .qpg-paper-sheet .ans-lbl { font-weight: 700; font-size: ${subPt}pt; color: #1e293b; }
    .qpg-paper-sheet .ans-rule { flex: 1; border-bottom: 1.2px dotted #475569; height: 15px; }
    .qpg-paper-sheet .match-tbl { width: calc(100% - 22px); border-collapse: collapse; margin: 5px 0 4px 22px; font-size: ${pt}pt; }
    .qpg-paper-sheet .match-tbl td { border: 1px solid #e2e8f0; padding: 4px 8px; vertical-align: middle; }
    .qpg-paper-sheet .match-tbl td:nth-child(3) { border: none; }
    .qpg-paper-sheet .page-ftr { display: flex; justify-content: space-between; padding: 2px 12px; border-top: 1px solid #0f172a; font-size: 7.5pt; line-height: 1.15; font-weight: 700; background: #f8fafc; color: #1e293b; }
  `;

  const logoSrc = qpgPaper.logoDataUrl || examLogoSrc || photoLogoSrc;
  const stName = studentOverride && studentOverride.name ? String(studentOverride.name).trim() : '';
  const stRoll = studentOverride && studentOverride.rollNo ? String(studentOverride.rollNo).trim() : '';
  const stClass = (studentOverride && studentOverride.className) ? String(studentOverride.className).trim() : (qpgPaper.className || '');
  const effExamName = (studentOverride && studentOverride.examName) ? String(studentOverride.examName).trim() : (qpgPaper.examName || '');
  const effSubject = (studentOverride && studentOverride.subject) ? String(studentOverride.subject).trim() : (qpgPaper.subject || '');
  const barcodeCode = qpgBuildPaperBarcodeCode(effExamName, stClass, effSubject, stRoll);
  const barcodeHtml = qpgBuildBarcodeSvg(barcodeCode);
  const page1HeaderHtml = `
        <div class="school-hdr">
          <img src="${logoSrc}" onerror="if(this.src!=='${publicLogoSrc}'&&!this.dataset.triedPub){this.dataset.triedPub='1';this.src='${publicLogoSrc}';}else{this.onerror=null;this.src='${fallbackLogo}';}" alt="School Logo">
          <div class="qpg-hdr-barcode">${barcodeHtml}</div>
        </div>

        <table class="exam-grid">
          <tr>
            <td colspan="4" class="exam-banner">${qpgEscape(effExamName || 'Examination')}</td>
          </tr>
          <tr>
            <td style="width:12%;">Subject</td>
            <td class="val-bold" style="width:33%;">: ${effSubject ? `<span class="val-u">${qpgEscape(effSubject)}</span>` : ''}</td>
            <td style="width:13%;">Name</td>
            <td style="width:42%;" class="${stName ? 'val-bold' : ''}">: ${stName ? `<span class="val-u">${qpgEscape(stName)}</span>` : '___________________________'}</td>
          </tr>
          <tr>
            <td>Class</td>
            <td class="val-bold">: ${stClass ? `<span class="val-u">${qpgEscape(stClass)}</span>` : ''}</td>
            <td>Roll No</td>
            <td><div style="display:flex;justify-content:space-between;align-items:center;width:100%;gap:8px;"><span>: ${stRoll ? `<span class="val-u" style="font-weight:700;">${qpgEscape(stRoll)}</span>` : '_______'}</span><span>Invg. Sign :<span class="sign-line" style="width:3cm;"></span></span></div></td>
          </tr>
          <tr>
            <td>Date</td>
            <td class="val-bold">: ${dateText ? `<span class="val-u">${qpgEscape(dateText)}</span>` : ''}</td>
            <td colspan="2" rowspan="2" style="font-size:16pt;text-align:right;">${marksHtml}</td>
          </tr>
          <tr>
            <td>Timing</td>
            <td class="val-bold">: ${qpgPaper.duration ? `<span class="val-u">${qpgEscape(qpgPaper.duration)}</span>` : '<span class="val-u">1 Hour</span>'}</td>
          </tr>
        </table>

        <div class="sign-strip">
          <span>C.T. Sign :<span class="sign-line"></span></span>
          <span>Parent's Sign :<span class="sign-line"></span></span>
          <span>H.M. Sign :<span class="sign-line"></span></span>
        </div>
        <div class="hdr-end-rule"></div>

        <div class="body-area">
          ${qpgPaper.instructions ? `<div class="note-bar"><strong>Note:</strong> ${qpgEscape(qpgPaper.instructions)}</div>` : ''}
  `;

  let bodyHtml = '';
  if (requestedPages >= 2 && sections.length > 0) {
    const estimateSecMm = (sec) => {
      let mm = 14 + (sec.passage ? 16 : 0);
      const qs = sec.questions || [];
      if (sec.mode === 'match') {
        const pCnt = (qs[0] && Array.isArray(qs[0].pairs)) ? qs[0].pairs.length : 4;
        return mm + 10 + pCnt * 8;
      }
      if (sec.mode === 'mcq') {
        const cols = sec.mcqLayout === 'inline' ? 4 : (sec.mcqLayout === 'vertical' ? 1 : 2);
        return mm + qs.length * (cols === 1 ? 28 : (cols === 4 ? 14 : 20));
      }
      if (sec.mode === 'drawdiagram') {
        return mm + qs.reduce((s, q) => s + (Number(q.boxHeightCm || 5) * 10 + 6), 0);
      }
      if (sec.mode === 'fullpageimage') return 240;
      const cols = Math.max(1, Number(sec.gridCols) || (sec.sideBySide ? 2 : 1));
      const rows = Math.ceil(qs.length / cols);
      const hasAns = (sec.answerStyle || 'none') === 'ans-line';
      const lineExtra = hasAns ? (Number(sec.ansLines || 1) * 7) : 0;
      const subExtra = qs.reduce((s, q) => s + ((q.subQuestions && q.subQuestions.length) ? q.subQuestions.length * 7 : 0), 0);
      return mm + rows * (10 + lineExtra) + subExtra;
    };

    const pageBuckets = Array.from({ length: requestedPages }, () => []);
    if (sections.length >= requestedPages) {
      const pageHeights = Array.from({ length: requestedPages }, (_, i) => (i === 0 ? 82 : 14));
      const targetMaxMm = 266;
      let curPage = 0;
      sections.forEach((sec, sIdx) => {
        const est = estimateSecMm(sec);
        const remSecs = sections.length - sIdx;
        const remPages = requestedPages - curPage - 1;
        if (curPage < requestedPages - 1 && pageBuckets[curPage].length > 0 &&
            (pageHeights[curPage] + est > targetMaxMm || remSecs <= remPages)) {
          curPage++;
        }
        pageBuckets[curPage].push({ sec, sIdx, qStartOffset: 0, qsSlice: null });
        pageHeights[curPage] += est;
      });
    } else if (sections.length === 1) {
      const sec = sections[0];
      const allQs = sec.questions || [];
      const perPage = Math.max(1, Math.ceil(allQs.length / requestedPages));
      for (let pIdx = 0; pIdx < requestedPages; pIdx++) {
        const start = pIdx * perPage;
        const slice = allQs.slice(start, start + perPage);
        if (slice.length > 0 || pIdx === 0) {
          pageBuckets[pIdx].push({ sec, sIdx: 0, qStartOffset: start, qsSlice: slice });
        }
      }
    } else {
      sections.forEach((sec, sIdx) => {
        pageBuckets[Math.min(requestedPages - 1, sIdx)].push({ sec, sIdx, qStartOffset: 0, qsSlice: null });
      });
    }

    const pagesHtml = pageBuckets.map((items, pIdx) => {
      const isFirst = pIdx === 0;
      const isLast = pIdx === requestedPages - 1;
      const secHtml = renderSectionsFlow(items);
      const hdrHtml = isFirst
        ? page1HeaderHtml
        : `
          <div class="sign-strip" style="border-bottom:1.5px solid #0f172a;background:#f8fafc;">
            <span>${qpgEscape(qpgPaper.examName || 'Examination')} • ${qpgEscape(qpgPaper.className)} • ${qpgEscape(qpgPaper.subject)}</span>
            <span>Page ${pIdx + 1} of ${requestedPages}</span>
          </div>
          <div class="body-area">
        `;
      const breakStyle = !isLast ? 'page-break-after:always;break-after:page;margin-bottom:24px;' : '';
      return `
        <div class="page-frame" style="${breakStyle}">
          ${hdrHtml}
          ${secHtml}
          </div>
          <div class="page-ftr">
            <span>Page ${pIdx + 1} of ${requestedPages}</span>
            <span>${isLast ? '★ Best of Luck ★' : '★ Best of Luck ★ &nbsp;|&nbsp; P.T.O.'}</span>
            <span>Success School, Indi</span>
          </div>
        </div>
      `;
    }).join('');
    bodyHtml = `<div class="qpg-paper-sheet">${pagesHtml}</div>`;
  } else {
    bodyHtml = `
      <div class="qpg-paper-sheet">
        <div class="page-frame">
          ${page1HeaderHtml}
          ${sectionsHtml || '<p style="color:#64748b;text-align:center;padding:24px;">Add sections &amp; questions below to see the live Question Paper preview here.</p>'}
          </div>
          <div class="page-ftr">
            <span>Page 1</span>
            <span>★ Best of Luck ★ &nbsp;|&nbsp; P.T.O.</span>
            <span>Success School, Indi</span>
          </div>
        </div>
      </div>
    `;
  }

  return { css, bodyHtml };
}

function qpgBuildPaperBarcodeCode(examName, className, subject, rollNo) {
  const shortClass = (s) => {
    const t = String(s || '').trim().toUpperCase();
    if (!t) return 'CLS';
    if (t.includes('NUR')) return 'NUR';
    if (t.includes('LKG')) return 'LKG';
    if (t.includes('UKG')) return 'UKG';
    const num = t.match(/\d+/);
    if (num) return 'C' + num[0];
    return t.replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'CLS';
  };
  const shortExam = (s) => {
    const t = String(s || '').trim().toUpperCase();
    if (!t) return 'EXM';
    const fa = t.match(/FORMATIVE.*?(\d+)|FA[\s-]*(\d+)/);
    if (fa) return 'FA' + (fa[1] || fa[2]);
    const sa = t.match(/SUMMATIVE.*?(\d+)|SA[\s-]*(\d+)/);
    if (sa) return 'SA' + (sa[1] || sa[2]);
    return t.replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'EXM';
  };
  const shortSub = (s) => {
    const t = String(s || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    return (t || 'SUB').slice(0, 3);
  };
  const parts = [shortClass(className), shortExam(examName), shortSub(subject)];
  const r = String(rollNo || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (r) parts.push('R' + r);
  return parts.join('-');
}

function qpgBuildBarcodeSvg(codeText) {
  const CODE39 = {
    '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn',
    '4': 'nnnwwnnnw', '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw',
    '8': 'wnnwnnwnn', '9': 'nnwwnnwnn', 'A': 'wnnnnwnnw', 'B': 'nnwnnwnnw',
    'C': 'wnwnnwnnn', 'D': 'nnnnwwnnw', 'E': 'wnnnwwnnn', 'F': 'nnwnwwnnn',
    'G': 'nnnnnwwnw', 'H': 'wnnnnwwnn', 'I': 'nnwnnwwnn', 'J': 'nnnnwwwnn',
    'K': 'wnnnnnnww', 'L': 'nnwnnnnww', 'M': 'wnwnnnnwn', 'N': 'nnnnwnnww',
    'O': 'wnnnwnnwn', 'P': 'nnwnwnnwn', 'Q': 'nnnnnnwww', 'R': 'wnnnnnwwn',
    'S': 'nnwnnnwwn', 'T': 'nnnnwnwwn', 'U': 'wwnnnnnnw', 'V': 'nwwnnnnnw',
    'W': 'wwwnnnnnn', 'X': 'nwnnwnnnw', 'Y': 'wwnnwnnnn', 'Z': 'nwwnwnnnn',
    '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '$': 'nwnwnwnnn',
    '/': 'nwnwnnnwn', '+': 'nwnnnwnwn', '%': 'nnnwnwnwn', '*': 'nwnnwnwnn'
  };
  const clean = String(codeText || 'PAPER').toUpperCase().replace(/[^0-9A-Z\-. $/+%]/g, '') || 'PAPER';
  const full = `*${clean}*`;
  const narrow = 1;
  const wide = 2.6;
  const gap = 1;
  let x = 0;
  const rects = [];
  for (let i = 0; i < full.length; i++) {
    const pat = CODE39[full[i]] || CODE39['-'];
    for (let j = 0; j < pat.length; j++) {
      const w = pat[j] === 'w' ? wide : narrow;
      if (j % 2 === 0) {
        rects.push(`<rect x="${x.toFixed(1)}" y="0" width="${w.toFixed(1)}" height="22" fill="#000000"/>`);
      }
      x += w;
    }
    x += gap;
  }
  const totalW = Math.max(10, Math.ceil(x));
  return `<svg viewBox="0 0 ${totalW} 22" preserveAspectRatio="none" style="width:110px;height:22px;display:block;margin:0 auto;">${rects.join('')}</svg>` +
    `<div style="font-size:6.5pt;font-weight:700;letter-spacing:0.6px;font-family:monospace;color:#0f172a;margin-top:1px;">${qpgEscape(clean)}</div>`;
}

function qpgFitPagesToA4(rootEl, requestedPages) {
  if (!rootEl) return;
  const maxPx = Math.round(273 * (96 / 25.4)); // ~273mm in CSS px (fits inside A4 with 0.8cm top/bottom margins)
  const frames = rootEl.querySelectorAll('.page-frame');
  frames.forEach(pf => {
    pf.style.zoom = '';
    const fullImgs = pf.querySelectorAll('.qpg-fullpage-img');
    fullImgs.forEach(img => { img.style.maxHeight = ''; });

    if (fullImgs.length > 0 && pf.scrollHeight > maxPx) {
      const overflow = pf.scrollHeight - maxPx;
      fullImgs.forEach(img => {
        const curH = img.getBoundingClientRect().height || img.offsetHeight || 0;
        if (curH > 120) {
          const targetH = Math.max(120, Math.floor(curH - overflow - 8));
          img.style.maxHeight = targetH + 'px';
          img.style.height = 'auto';
        }
      });
    }

    if (requestedPages && requestedPages >= 1) {
      const h = pf.scrollHeight;
      if (h > maxPx) {
        const z = Math.max(0.72, Math.floor((maxPx / h) * 1000) / 1000);
        pf.style.zoom = String(z);
      }
    }
  });
}

function renderQpgLivePreview() {
  const el = document.getElementById('qpgLivePreview');
  if (!el) return;
  const { css, bodyHtml } = buildQpgPaperContentHtml();
  el.innerHTML = `
    <style>${css}</style>
    <div id="qpgA4Outer" style="margin:0 auto;overflow:hidden;">
      <div id="qpgA4Frame" style="width:210mm;min-height:297mm;padding:0.8cm 1.2cm;background:#ffffff;box-sizing:border-box;box-shadow:0 4px 16px rgba(15,23,42,0.18);transform-origin:top left;">
        ${bodyHtml}
      </div>
    </div>
  `;

  const reqPages = Math.max(0, parseInt(qpgPaper.numPages, 10) || 0);
  qpgFitPagesToA4(el, reqPages);

  const outer = document.getElementById('qpgA4Outer');
  const frame = document.getElementById('qpgA4Frame');
  if (outer && frame) {
    const availW = Math.max(220, el.clientWidth - 16);
    const sheetW = frame.offsetWidth || 794;
    const sheetH = frame.offsetHeight || 1123;
    const scale = Math.min(1, availW / sheetW);
    frame.style.transform = `scale(${scale})`;
    outer.style.width = `${Math.ceil(sheetW * scale)}px`;
    outer.style.height = `${Math.ceil(sheetH * scale)}px`;
  }
}

if (!window._qpgResizeWired) {
  window._qpgResizeWired = true;
  window.addEventListener('resize', scheduleQpgPreviewRefresh);
}

/* ==========================================================================
   AI HANDWRITING QUESTION SCANNER (MOBILE CAMERA + GEMINI / TESSERACT OCR)
   ========================================================================== */

let qpgAiScanImageDataUrl = '';
let qpgAiScannedQuestions = [];
let qpgAiScannedSections = [];
let qpgAiDetectedMeta = null;
let qpgAiInputMode = 'photo';
let qpgTesseractLoading = null;

function switchQpgAiMode(mode = 'photo') {
  qpgAiInputMode = mode === 'paste' ? 'paste' : 'photo';
  const photoPane = document.getElementById('qpgAiPhotoPane');
  const pastePane = document.getElementById('qpgAiPastePane');
  const tabPhoto = document.getElementById('qpgAiTabPhoto');
  const tabPaste = document.getElementById('qpgAiTabPaste');
  if (photoPane) photoPane.style.display = qpgAiInputMode === 'photo' ? 'block' : 'none';
  if (pastePane) pastePane.style.display = qpgAiInputMode === 'paste' ? 'block' : 'none';
  if (tabPhoto) {
    tabPhoto.style.background = qpgAiInputMode === 'photo' ? '#ffffff' : 'transparent';
    tabPhoto.style.color = qpgAiInputMode === 'photo' ? '#5b21b6' : '#475569';
    tabPhoto.style.boxShadow = qpgAiInputMode === 'photo' ? '0 1px 3px rgba(15,23,42,0.1)' : 'none';
  }
  if (tabPaste) {
    tabPaste.style.background = qpgAiInputMode === 'paste' ? '#ffffff' : 'transparent';
    tabPaste.style.color = qpgAiInputMode === 'paste' ? '#4338ca' : '#475569';
    tabPaste.style.boxShadow = qpgAiInputMode === 'paste' ? '0 1px 3px rgba(15,23,42,0.1)' : 'none';
  }
  const runBtn = document.getElementById('qpgAiRunScanBtn');
  const pasteTxt = ((document.getElementById('qpgAiPasteInput') || {}).value || '').trim();
  if (runBtn) {
    runBtn.disabled = qpgAiInputMode === 'paste' ? !pasteTxt : !qpgAiScanImageDataUrl;
    const span = runBtn.querySelector('span');
    if (span) span.textContent = qpgAiInputMode === 'paste' ? 'Extract Questions with AI' : 'Scan Handwriting with AI';
  }
}

function onQpgAiPasteInput() {
  if (qpgAiInputMode !== 'paste') return;
  const runBtn = document.getElementById('qpgAiRunScanBtn');
  const pasteTxt = ((document.getElementById('qpgAiPasteInput') || {}).value || '').trim();
  if (runBtn) runBtn.disabled = !pasteTxt;
}

function openQpgAiScanModal(mode = 'photo') {
  if (qpgIsReadOnly()) {
    showStatus('View-only mode: Only the assigned subject teacher can add questions.', 'error');
    return;
  }
  qpgAiScanImageDataUrl = '';
  qpgAiScannedQuestions = [];
  qpgAiScannedSections = [];
  qpgAiDetectedMeta = null;
  const pasteEl = document.getElementById('qpgAiPasteInput');
  if (pasteEl) pasteEl.value = '';
  const modal = document.getElementById('qpgAiScanModal');
  const prevWrap = document.getElementById('qpgAiPreviewWrap');
  const prevImg = document.getElementById('qpgAiPreviewImg');
  const statusEl = document.getElementById('qpgAiScanStatus');
  const resWrap = document.getElementById('qpgAiResultsWrap');
  const runBtn = document.getElementById('qpgAiRunScanBtn');
  const applyBtn = document.getElementById('qpgAiApplyBtn');
  if (prevWrap) prevWrap.style.display = 'none';
  if (prevImg) prevImg.src = '';
  if (statusEl) { statusEl.style.display = 'none'; statusEl.textContent = ''; }
  if (resWrap) resWrap.style.display = 'none';
  if (runBtn) runBtn.disabled = true;
  if (applyBtn) applyBtn.disabled = true;

  const targetSel = document.getElementById('qpgAiTargetSec');
  if (targetSel) {
    const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
    const secOpts = (qpgPaper.sections || []).map((s, idx) =>
      `<option value="${idx}">Append to ${roman[idx] || (idx + 1)}. ${qpgEscape(s.heading || s.questionType)}</option>`
    ).join('');
    targetSel.innerHTML = `<option value="new">+ Create New Section</option>${secOpts}`;
    targetSel.value = 'new';
  }
  const typeWrap = document.getElementById('qpgAiNewTypeWrap');
  if (typeWrap) typeWrap.style.display = 'block';

  const typeSel = document.getElementById('qpgAiSectionType');
  const mainPicker = document.getElementById('qpgAddSectionType');
  if (typeSel && mainPicker) {
    typeSel.innerHTML = mainPicker.innerHTML;
    if (mainPicker.value) typeSel.value = mainPicker.value;
  }

  switchQpgAiMode(mode);
  if (modal) modal.style.display = 'flex';
  if (mode === 'paste') {
    setTimeout(() => {
      const pEl = document.getElementById('qpgAiPasteInput');
      if (pEl) pEl.focus();
    }, 50);
  }
}

function closeQpgAiScanModal() {
  const modal = document.getElementById('qpgAiScanModal');
  if (modal) modal.style.display = 'none';
}

function handleQpgAiFileSelected(ev) {
  const file = ev && ev.target && ev.target.files && ev.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 2400;
      let w = img.width;
      let h = img.height;
      if (w > maxDim || h > maxDim) {
        const ratio = Math.min(maxDim / w, maxDim / h);
        w = Math.round(w * ratio);
        h = Math.round(h * ratio);
      }
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      qpgAiScanImageDataUrl = c.toDataURL('image/jpeg', 0.92);
      const prevImg = document.getElementById('qpgAiPreviewImg');
      const prevWrap = document.getElementById('qpgAiPreviewWrap');
      const runBtn = document.getElementById('qpgAiRunScanBtn');
      if (prevImg) prevImg.src = qpgAiScanImageDataUrl;
      if (prevWrap) prevWrap.style.display = 'block';
      if (runBtn) runBtn.disabled = false;
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
  ev.target.value = '';
}

function setQpgAiStatus(msg, isError = false) {
  const el = document.getElementById('qpgAiScanStatus');
  if (!el) return;
  if (!msg) {
    el.style.display = 'none';
    el.textContent = '';
    return;
  }
  el.style.display = 'block';
  el.style.background = isError ? '#fef2f2' : '#eff6ff';
  el.style.color = isError ? '#dc2626' : '#1d4ed8';
  el.style.borderColor = isError ? '#fecaca' : '#bfdbfe';
  el.textContent = msg;
}

function loadTesseractScript() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (qpgTesseractLoading) return qpgTesseractLoading;
  qpgTesseractLoading = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    s.onload = () => resolve(window.Tesseract);
    s.onerror = () => reject(new Error('Could not load OCR library.'));
    document.head.appendChild(s);
  });
  return qpgTesseractLoading;
}

function qpgDetectTypeFromText(heading, questions) {
  const h = String(heading || '').toLowerCase();
  if (h.includes('choose') || h.includes('mcq') || h.includes('correct option') || h.includes('multiple choice')) return 'MCQ';
  if (h.includes('fill in the blank')) return 'Fill in the Blanks';
  if (h.includes('true') && h.includes('false')) return 'True / False';
  if (h.includes('match')) return 'Match the Following';
  if (h.includes('opposite')) return 'Opposite Words';
  if (h.includes('plural')) return 'Plurals';
  if (h.includes('one word') || h.includes('very short')) return 'Very Short / One Word';
  if (h.includes('2 or 3 sentence')) return '2 or 3 Sentence Answer';
  if (h.includes('long answer') || h.includes('detail')) return 'Long Answer';
  if (h.includes('essay')) return 'Essay';
  if (h.includes('letter')) return 'Letter Writing';
  if (h.includes('poem')) return 'Poem Writing (Complete the Poem)';
  if (h.includes('ascending') || h.includes('descending')) return 'Ascending / Descending Order';
  if (h.includes('between')) return 'Between Numbers';
  if (h.includes('before') || h.includes('after')) return 'Before / After Numbers';
  if (h.includes('greater') || h.includes('less') || h.includes('compare') || h.includes('symbol')) return 'Greater / Less / Equal (<, >, =)';
  if (h.includes('expand')) return 'Expand Numbers';
  if (h.includes('number name')) return 'Number Names';
  if (h.includes('square root') || h.includes('square')) return 'Squares and Square Roots';
  if (h.includes('add')) return 'Addition (Horizontal)';
  if (h.includes('subtract')) return 'Subtraction (Horizontal)';
  if (h.includes('multiply')) return 'Multiply (Horizontal)';
  if (h.includes('divide') || h.includes('division')) return 'Division (Horizontal)';

  const qs = Array.isArray(questions) ? questions : [];
  if (qs.some(q => Array.isArray(q.options) && q.options.length >= 2)) return 'MCQ';
  if (qs.some(q => Array.isArray(q.pairs) && q.pairs.length >= 2)) return 'Match the Following';
  if (qs.some(q => /_{3,}/.test(q.text || ''))) return 'Fill in the Blanks';
  if (qs.some(q => /\(\s*t\s*\/\s*f\s*\)|true\s*\/\s*false/i.test(q.text || ''))) return 'True / False';
  return 'Short Answer';
}

function parseQpgOcrQuestions(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);

  let detectedHeading = '';
  let startIdx = 0;
  if (lines.length > 0) {
    const first = lines[0];
    const isSecHdr = /^(?:[IVX]+\.|Q\.?\s*[IVX]+|[A-Z]\.)\s+/i.test(first) ||
      /(?:choose|fill in|true\s*(?:or|\/)\s*false|match|answer the following|write\s+(?:the|any)|solve|simplify|find\s+the|add|subtract|multiply|divide)/i.test(first);
    if (isSecHdr && !/^\d+\s*[.):\-]/.test(first)) {
      detectedHeading = first.replace(/^(?:[IVX]+\.|Q\.?\s*[IVX]+)\s*/i, '').trim();
      startIdx = 1;
    }
  }

  const normalizeBlanks = (s) => String(s || '').replace(/\.{3,}|_{2,}|-{3,}/g, '_____').trim();

  const extractInlineMcqOpts = (str) => {
    const re = /(?:^|\s)\(?([a-dA-D])\)\s+([^()]+?)(?=(?:\s+\(?[a-dA-D]\)\s+)|$)/g;
    const opts = [];
    let m;
    while ((m = re.exec(str)) !== null) {
      opts.push({ label: m[1].toUpperCase(), text: m[2].trim() });
    }
    return opts;
  };

  const questions = [];
  let cur = null;

  const pushCur = () => {
    if (!cur) return;
    cur.text = normalizeBlanks(cur.text);
    if (cur.text || (cur.subQuestions && cur.subQuestions.length > 0)) {
      questions.push(cur);
    }
    cur = null;
  };

  for (let i = startIdx; i < lines.length; i++) {
    const line = lines[i];
    const numMatch = line.match(/^(?:Q\.?\s*)?(\d+)\s*[.):\-]\s*(.+)$/i);
    if (numMatch) {
      pushCur();
      let qBody = numMatch[2].trim();
      const inlineOpts = extractInlineMcqOpts(qBody);
      let opts = [];
      if (inlineOpts.length >= 2) {
        const firstOptPos = qBody.search(/(?:^|\s)\(?[a-dA-D]\)\s+/);
        if (firstOptPos > 0) {
          qBody = qBody.slice(0, firstOptPos).trim();
          opts = inlineOpts;
        }
      }
      cur = { text: qBody, subQuestions: [], options: opts, pairs: [], marks: 1 };
      continue;
    }

    const inlineOnlyOpts = extractInlineMcqOpts(line);
    if (inlineOnlyOpts.length >= 2 && cur) {
      cur.options.push(...inlineOnlyOpts);
      continue;
    }

    const optOrSubMatch = line.match(/^(?:\(([a-dA-D]|i{1,3}|iv|v)\)|([a-dA-D]|i{1,3}|iv|v)[.)])\s*(.+)$/);
    if (optOrSubMatch && cur) {
      const lbl = (optOrSubMatch[1] || optOrSubMatch[2]).trim();
      const body = normalizeBlanks(optOrSubMatch[3]);
      if (/^[a-dA-D]$/.test(lbl) && !['i', 'v'].includes(lbl.toLowerCase())) {
        cur._rawLetterItems = cur._rawLetterItems || [];
        cur._rawLetterItems.push({ label: lbl.toUpperCase(), text: body });
      } else {
        cur.subQuestions.push({ text: body });
      }
      continue;
    }

    if (cur) {
      cur.text += ' ' + line;
    } else {
      cur = { text: line, subQuestions: [], options: [], pairs: [], marks: 1 };
    }
  }
  pushCur();

  const isMcqHeading = /choose|mcq|correct option|multiple choice/i.test(detectedHeading);
  questions.forEach(q => {
    const items = q._rawLetterItems || [];
    delete q._rawLetterItems;
    if (items.length > 0) {
      const hasMcqLabels = isMcqHeading || (items.length >= 3 && items.every(x => ['A', 'B', 'C', 'D'].includes(x.label))) || q.options.length > 0;
      if (hasMcqLabels) {
        q.options.push(...items);
      } else {
        q.subQuestions.push(...items.map(x => ({ text: x.text })));
      }
    }
  });

  const sectionType = qpgDetectTypeFromText(detectedHeading, questions);
  if (sectionType === 'Match the Following') {
    const pairs = [];
    questions.forEach(q => {
      const parts = String(q.text || '').split(/\s+(?:—|–|-|:|\t)\s+/);
      if (parts.length >= 2) {
        pairs.push({ leftText: parts[0].trim(), rightText: parts.slice(1).join(' - ').trim() });
      }
    });
    if (pairs.length > 0) {
      return {
        sectionType,
        heading: detectedHeading,
        questions: [{ text: 'Match Column A with Column B:', subQuestions: [], options: [], pairs, marks: pairs.length }]
      };
    }
  }

  return { sectionType, heading: detectedHeading, questions };
}

let qpgAiDetectedHeading = '';

async function runQpgAiHandwritingScan() {
  const pastedText = ((document.getElementById('qpgAiPasteInput') || {}).value || '').trim();
  if (qpgAiInputMode === 'paste') {
    if (!pastedText) return;
  } else if (!qpgAiScanImageDataUrl) {
    return;
  }
  const runBtn = document.getElementById('qpgAiRunScanBtn');
  if (runBtn) runBtn.disabled = true;
  setQpgAiStatus(qpgAiInputMode === 'paste' ? 'Extracting sections & questions with AI...' : 'Scanning handwritten questions...');
  try {
    const typeSel = document.getElementById('qpgAiSectionType');
    const headInp = document.getElementById('qpgAiHeadingInp');
    const autoGrammarFix = Boolean((document.getElementById('qpgAiAutoGrammar') || {}).checked);
    const payload = qpgAiInputMode === 'paste'
      ? {
          rawText: pastedText,
          subject: qpgPaper.subject || (document.getElementById('qpgSubject') || {}).value || '',
          className: qpgPaper.className || (document.getElementById('qpgClassName') || {}).value || '',
          sectionTypeHint: '',
          autoGrammarFix
        }
      : {
          imageDataUrl: qpgAiScanImageDataUrl,
          subject: qpgPaper.subject || (document.getElementById('qpgSubject') || {}).value || '',
          className: qpgPaper.className || (document.getElementById('qpgClassName') || {}).value || '',
          sectionTypeHint: '',
          autoGrammarFix
        };
    const res = await apiCall('/api/examination/generator/scan', 'POST', payload);

    if (res && res.status === 'success') {
      const secs = Array.isArray(res.sections) && res.sections.length > 0
        ? res.sections
        : (Array.isArray(res.questions) && res.questions.length > 0
            ? [{ sectionType: res.sectionType || 'Short Answer', heading: res.heading || '', questions: res.questions }]
            : []);
      qpgAiScannedSections = secs;
      qpgAiScannedQuestions = secs.length > 0 ? secs[0].questions : [];
      qpgAiDetectedMeta = {
        examName: res.examName || '',
        className: res.className || '',
        subject: res.subject || '',
        maxMarks: res.maxMarks || null,
        duration: res.duration || '',
        instructions: res.instructions || ''
      };
      const detectedType = (secs[0] && secs[0].sectionType) || res.sectionType || 'Short Answer';
      if (detectedType && typeSel) {
        const matchOpt = Array.from(typeSel.options).find(o => o.value.toLowerCase() === detectedType.toLowerCase());
        if (matchOpt) typeSel.value = matchOpt.value;
      }
      qpgAiDetectedHeading = (secs[0] && secs[0].heading) || res.heading || '';
      if (headInp) headInp.value = qpgAiDetectedHeading;
      const totalQs = secs.reduce((sum, s) => sum + ((s.questions && s.questions.length) || 0), 0);
      const metaBits = [qpgAiDetectedMeta.examName, qpgAiDetectedMeta.className, qpgAiDetectedMeta.subject].filter(Boolean);
      const metaInfo = metaBits.length > 0 ? ` [${metaBits.join(' • ')}]` : '';
      setQpgAiStatus(
        secs.length > 1
          ? `Auto-detected ${secs.length} sections (${totalQs} questions)${metaInfo} using Gemini AI.`
          : `Auto-detected "${detectedType}" with ${totalQs} question(s)${metaInfo} using Gemini AI.`,
        totalQs === 0
      );
      renderQpgAiScannedResults();
      return;
    }

    if (res && res.status === 'no_api_key') {
      if (qpgAiInputMode === 'paste') {
        const parsedTxt = parseQpgOcrQuestions(pastedText);
        qpgAiScannedQuestions = parsedTxt.questions || [];
        qpgAiScannedSections = qpgAiScannedQuestions.length > 0
          ? [{ sectionType: parsedTxt.sectionType || 'Short Answer', heading: parsedTxt.heading || '', questions: qpgAiScannedQuestions }]
          : [];
        qpgAiDetectedHeading = parsedTxt.heading || '';
        if (headInp) headInp.value = qpgAiDetectedHeading;
        setQpgAiStatus(`Extracted ${qpgAiScannedQuestions.length} question(s) from pasted text.`, qpgAiScannedQuestions.length === 0);
        renderQpgAiScannedResults();
        return;
      }
      setQpgAiStatus('Loading offline OCR scanner...');
      const Tesseract = await loadTesseractScript();
      const subLow = String(qpgPaper.subject || (document.getElementById('qpgSubject') || {}).value || '').toLowerCase();
      const lang = subLow.includes('kannada') ? 'kan+eng' : (subLow.includes('hindi') ? 'hin+eng' : 'eng');
      const result = await Tesseract.recognize(qpgAiScanImageDataUrl, lang, {
        logger: (m) => {
          if (m && m.status === 'recognizing text') {
            setQpgAiStatus(`Scanning handwriting (OCR): ${Math.round((m.progress || 0) * 100)}%`);
          }
        }
      });
      const text = (result && result.data && result.data.text) || '';
      const parsedOcr = parseQpgOcrQuestions(text);
      qpgAiScannedQuestions = parsedOcr.questions || [];
      qpgAiScannedSections = qpgAiScannedQuestions.length > 0
        ? [{ sectionType: parsedOcr.sectionType || 'Short Answer', heading: parsedOcr.heading || '', questions: qpgAiScannedQuestions }]
        : [];
      qpgAiDetectedHeading = parsedOcr.heading || '';
      if (headInp) headInp.value = qpgAiDetectedHeading;
      if (parsedOcr.sectionType && typeSel) {
        const matchOpt = Array.from(typeSel.options).find(o => o.value.toLowerCase() === parsedOcr.sectionType.toLowerCase());
        if (matchOpt) typeSel.value = matchOpt.value;
      }
      setQpgAiStatus(
        qpgAiScannedQuestions.length > 0
          ? `Auto-detected "${parsedOcr.sectionType}" (${qpgAiScannedQuestions.length} question(s)). Review & edit below.`
          : 'No readable text detected. You can add a row manually or try a clearer photo.',
        qpgAiScannedQuestions.length === 0
      );
      renderQpgAiScannedResults();
      return;
    }

    setQpgAiStatus((res && res.message) || 'Failed to scan handwriting.', true);
  } catch (err) {
    setQpgAiStatus('Scan error: ' + err.message, true);
  } finally {
    if (runBtn) {
      runBtn.disabled = false;
      runBtn.innerHTML = '<i class="fas fa-magic"></i> Generate Maths Worksheet';
    }
  }
}

function qpgAiAddBlankRow() {
  if (qpgAiScannedSections.length === 0) {
    const typeVal = (document.getElementById('qpgAiSectionType') || {}).value || 'Short Answer';
    qpgAiScannedSections = [{ sectionType: typeVal, heading: '', questions: [] }];
  }
  qpgAiScannedSections[0].questions.push({ text: '', subQuestions: [], options: [], pairs: [], marks: 1 });
  qpgAiScannedQuestions = qpgAiScannedSections[0].questions;
  renderQpgAiScannedResults();
}

function qpgAiGetTargetQ(secIdx, qIdx) {
  if (qpgAiScannedSections[secIdx] && qpgAiScannedSections[secIdx].questions[qIdx]) {
    return qpgAiScannedSections[secIdx].questions[qIdx];
  }
  return null;
}

function qpgAiAddSubQ(secIdx, qIdx) {
  const q = qpgAiGetTargetQ(secIdx, qIdx);
  if (!q) return;
  if (!Array.isArray(q.subQuestions)) q.subQuestions = [];
  q.subQuestions.push({ text: '' });
  renderQpgAiScannedResults();
}

function qpgFlipSubQAndOpts(secIdx, qIdx) {
  const q = qpgAiGetTargetQ(secIdx, qIdx);
  if (!q) return;
  const hasOpts = Array.isArray(q.options) && q.options.length > 0;
  const hasSubs = Array.isArray(q.subQuestions) && q.subQuestions.length > 0;
  if (hasOpts && !hasSubs) {
    q.subQuestions = q.options.map(o => ({ text: o.text || '' }));
    q.options = [];
  } else if (hasSubs && !hasOpts) {
    q.options = q.subQuestions.map((sq, i) => ({ label: String.fromCharCode(65 + i), text: sq.text || '' }));
    q.subQuestions = [];
  }
  renderQpgAiScannedResults();
}

function qpgAiAddOpt(secIdx, qIdx) {
  const q = qpgAiGetTargetQ(secIdx, qIdx);
  if (!q) return;
  if (!Array.isArray(q.options)) q.options = [];
  const lbl = String.fromCharCode(65 + q.options.length);
  q.options.push({ label: lbl, text: '' });
  renderQpgAiScannedResults();
}

function renderQpgAiScannedResults() {
  const wrap = document.getElementById('qpgAiResultsWrap');
  const listEl = document.getElementById('qpgAiResultsList');
  const applyBtn = document.getElementById('qpgAiApplyBtn');
  if (!wrap || !listEl) return;
  wrap.style.display = 'block';
  const secs = qpgAiScannedSections;
  const totalQs = secs.reduce((sum, s) => sum + ((s.questions && s.questions.length) || 0), 0);
  if (applyBtn) applyBtn.disabled = totalQs === 0;
  if (totalQs === 0) {
    listEl.innerHTML = '<div style="font-size:0.8rem;color:#64748b;padding:8px;text-align:center;">No questions extracted yet.</div>';
    return;
  }
  const headWrap = document.getElementById('qpgAiHeadingInp');
  if (headWrap && headWrap.parentElement) {
    headWrap.parentElement.style.display = secs.length > 1 ? 'none' : 'block';
  }
  listEl.innerHTML = secs.map((sec, sIdx) => `
    <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;background:#f8fafc;">
      ${secs.length > 1 ? `
        <div style="display:flex;gap:6px;align-items:center;margin-bottom:6px;flex-wrap:wrap;">
          <span style="background:#6d28d9;color:#fff;padding:2px 7px;border-radius:5px;font-size:0.7rem;font-weight:800;">${qpgEscape(sec.sectionType)}</span>
          <input type="text" value="${qpgEscape(sec.heading || '')}" placeholder="Section heading..."
            oninput="qpgAiScannedSections[${sIdx}].heading=this.value;"
            style="flex:1;min-width:140px;padding:4px 7px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.78rem;font-weight:700;background:#fff;">
        </div>
      ` : ''}
      <div style="display:flex;flex-direction:column;gap:6px;">
        ${(sec.questions || []).map((q, idx) => `
          <div style="border:1px solid #e2e8f0;border-radius:8px;padding:8px;background:#fff;">
            <div style="display:flex;gap:6px;align-items:flex-start;">
              <span style="font-weight:800;color:#475569;padding-top:4px;">${idx + 1}.</span>
              <textarea rows="2" oninput="qpgAiScannedSections[${sIdx}].questions[${idx}].text=this.value;"
                style="flex:1;padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.82rem;">${qpgEscape(q.text || '')}</textarea>
              <input type="number" min="0" step="0.5" value="${q.marks ?? 1}" title="Marks"
                oninput="qpgAiScannedSections[${sIdx}].questions[${idx}].marks=parseFloat(this.value)||0;"
                style="width:52px;padding:5px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.8rem;">
              <button type="button" onclick="qpgAiScannedSections[${sIdx}].questions.splice(${idx},1);renderQpgAiScannedResults();" title="Remove"
                style="width:auto!important;flex-shrink:0;padding:5px 8px;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;">
                <i class="fas fa-trash"></i>
              </button>
            </div>
            <div style="display:flex;gap:6px;margin-top:5px;padding-left:20px;flex-wrap:wrap;">
              <button type="button" class="qpg-mini-btn" onclick="qpgAiAddSubQ(${sIdx},${idx})" style="font-size:0.68rem;padding:2px 6px;">+ Sub-Q</button>
              <button type="button" class="qpg-mini-btn" onclick="qpgAiAddOpt(${sIdx},${idx})" style="font-size:0.68rem;padding:2px 6px;">+ Option</button>
              ${((Array.isArray(q.options) && q.options.length > 0) || (Array.isArray(q.subQuestions) && q.subQuestions.length > 0)) ? `
                <button type="button" class="qpg-mini-btn" onclick="qpgFlipSubQAndOpts(${sIdx},${idx})" style="font-size:0.68rem;padding:2px 6px;color:#6d28d9;" title="Switch between MCQ Options and Sub-questions">
                  <i class="fas fa-exchange-alt"></i> ${Array.isArray(q.options) && q.options.length > 0 ? 'Make Sub-Q' : 'Make Options'}
                </button>
              ` : ''}
            </div>
            ${Array.isArray(q.subQuestions) && q.subQuestions.length > 0 ? `
              <div style="margin-top:6px;padding-left:20px;display:flex;flex-direction:column;gap:4px;">
                ${q.subQuestions.map((sq, sqIdx) => `
                  <div style="display:flex;gap:4px;align-items:center;">
                    <span style="font-size:0.74rem;font-weight:700;color:#64748b;">${String.fromCharCode(97 + sqIdx)})</span>
                    <input type="text" value="${qpgEscape(sq.text || '')}" placeholder="Sub-question..."
                      oninput="qpgAiScannedSections[${sIdx}].questions[${idx}].subQuestions[${sqIdx}].text=this.value;"
                      style="flex:1;padding:4px 6px;border:1px solid #e2e8f0;border-radius:5px;font-size:0.76rem;">
                    <button type="button" onclick="qpgAiScannedSections[${sIdx}].questions[${idx}].subQuestions.splice(${sqIdx},1);renderQpgAiScannedResults();"
                      style="border:none;background:transparent;color:#dc2626;cursor:pointer;font-size:0.74rem;"><i class="fas fa-times"></i></button>
                  </div>
                `).join('')}
              </div>
            ` : ''}
            ${Array.isArray(q.options) && q.options.length > 0 ? `
              <div style="margin-top:6px;padding-left:20px;display:grid;grid-template-columns:1fr 1fr;gap:4px;">
                ${q.options.map((o, oIdx) => `
                  <div style="display:flex;gap:3px;align-items:center;">
                    <span style="font-size:0.72rem;font-weight:700;color:#475569;">(${qpgEscape(o.label)})</span>
                    <input type="text" value="${qpgEscape(o.text || '')}" placeholder="Option ${qpgEscape(o.label)}"
                      oninput="qpgAiScannedSections[${sIdx}].questions[${idx}].options[${oIdx}].text=this.value;"
                      style="flex:1;padding:4px 6px;border:1px solid #e2e8f0;border-radius:5px;font-size:0.76rem;">
                    <button type="button" onclick="qpgAiScannedSections[${sIdx}].questions[${idx}].options.splice(${oIdx},1);renderQpgAiScannedResults();"
                      style="border:none;background:transparent;color:#dc2626;cursor:pointer;font-size:0.72rem;"><i class="fas fa-times"></i></button>
                  </div>
                `).join('')}
              </div>
            ` : ''}
            ${Array.isArray(q.pairs) && q.pairs.length > 0 ? `
              <div style="margin-top:6px;padding-left:20px;display:flex;flex-direction:column;gap:4px;">
                ${q.pairs.map((p, pIdx) => `
                  <div style="display:flex;gap:4px;align-items:center;">
                    <input type="text" value="${qpgEscape(p.leftText || '')}" placeholder="Left"
                      oninput="qpgAiScannedSections[${sIdx}].questions[${idx}].pairs[${pIdx}].leftText=this.value;"
                      style="flex:1;padding:4px 6px;border:1px solid #e2e8f0;border-radius:5px;font-size:0.76rem;">
                    <span style="font-size:0.74rem;color:#64748b;">↔</span>
                    <input type="text" value="${qpgEscape(p.rightText || '')}" placeholder="Right"
                      oninput="qpgAiScannedSections[${sIdx}].questions[${idx}].pairs[${pIdx}].rightText=this.value;"
                      style="flex:1;padding:4px 6px;border:1px solid #e2e8f0;border-radius:5px;font-size:0.76rem;">
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>
        `).join('')}
      </div>
    </div>
  `).join('');
}

function applyQpgAiScannedQuestions() {
  const targetVal = (document.getElementById('qpgAiTargetSec') || {}).value || 'new';
  const typeVal = (document.getElementById('qpgAiSectionType') || {}).value || 'Short Answer';
  const customHeading = String((document.getElementById('qpgAiHeadingInp') || {}).value || '').trim();

  const mapQ = (q, secMode) => ({
    text: String(q.text || '').trim(),
    marks: Number(q.marks) || 1,
    image: null,
    subQuestions: Array.isArray(q.subQuestions)
      ? q.subQuestions.map(sq => ({ text: String(sq.text || '').trim(), image: null })).filter(sq => sq.text)
      : [],
    options: (secMode === 'mcq')
      ? ((Array.isArray(q.options) && q.options.length > 0)
          ? q.options.map((o, i) => ({ label: o.label || String.fromCharCode(65 + i), text: String(o.text || '').trim(), image: null }))
          : [{ label: 'A', text: '', image: null }, { label: 'B', text: '', image: null }, { label: 'C', text: '', image: null }, { label: 'D', text: '', image: null }])
      : [],
    pairs: (secMode === 'match' && Array.isArray(q.pairs))
      ? q.pairs.map(p => ({ leftText: String(p.leftText || '').trim(), leftImage: null, rightText: String(p.rightText || '').trim(), rightImage: null }))
      : []
  });

  let addedCount = 0;
  if (targetVal === 'new') {
    qpgAiScannedSections.forEach((sc) => {
      const valid = (sc.questions || []).filter(q =>
        String(q.text || '').trim() ||
        (Array.isArray(q.subQuestions) && q.subQuestions.length > 0) ||
        (Array.isArray(q.pairs) && q.pairs.length > 0)
      );
      if (valid.length === 0) return;
      const baseType = qpgAiScannedSections.length === 1 ? typeVal : (sc.sectionType || 'Short Answer');
      const hasMcqOpts = valid.some(q => Array.isArray(q.options) && q.options.length >= 2);
      const hasPairs = valid.some(q => Array.isArray(q.pairs) && q.pairs.length >= 2);
      const chosenType = hasPairs ? 'Match the Following' : ((hasMcqOpts && !String(baseType).toLowerCase().includes('mcq')) ? 'MCQ' : baseType);
      const sec = qpgCreateSectionFromBlueprint(chosenType, valid.length, valid[0].marks || 1);
      const h = (qpgAiScannedSections.length === 1 && customHeading) ? customHeading : (sc.heading || '');
      if (h) sec.heading = h;
      if (sc.passage) sec.passage = sc.passage;
      sec.questions = valid.map(q => mapQ(q, sec.mode));
      qpgPaper.sections.push(sec);
      addedCount += valid.length;
    });
  } else {
    const secIdx = parseInt(targetVal, 10);
    const sec = qpgPaper.sections[secIdx];
    if (sec) {
      qpgAiScannedSections.forEach(sc => {
        (sc.questions || []).forEach(q => {
          if (String(q.text || '').trim() || (q.subQuestions && q.subQuestions.length) || (q.pairs && q.pairs.length)) {
            sec.questions.push(mapQ(q, sec.mode));
            addedCount++;
          }
        });
      });
    }
  }

  if (addedCount === 0) {
    showStatus('Please enter or scan at least one question.', 'warning');
    return;
  }

  if (qpgAiDetectedMeta) {
    const matchSelOpt = (sel, rawVal) => {
      if (!sel || !rawVal) return '';
      const v = String(rawVal).trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      const opts = Array.from(sel.options).map(o => o.value).filter(Boolean);
      const exact = opts.find(o => o.toLowerCase() === String(rawVal).trim().toLowerCase());
      if (exact) return exact;
      return opts.find(o => {
        const ov = o.toLowerCase().replace(/[^a-z0-9]/g, '');
        return ov === v || ov.includes(v) || v.includes(ov);
      }) || '';
    };
    const examSel = document.getElementById('qpgExamName');
    const clsSel = document.getElementById('qpgClassName');
    const subSel = document.getElementById('qpgSubject');
    const mExam = matchSelOpt(examSel, qpgAiDetectedMeta.examName);
    if (mExam && examSel) {
      examSel.value = mExam;
      qpgPaper.examName = mExam;
    }
    const mCls = matchSelOpt(clsSel, qpgAiDetectedMeta.className);
    if (mCls && clsSel) {
      clsSel.value = mCls;
      qpgPaper.className = mCls;
      populateQpgSubjects(qpgPaper.subject);
    }
    const mSub = matchSelOpt(subSel, qpgAiDetectedMeta.subject);
    if (mSub && subSel && qpgCanEditClassSubject(qpgPaper.className, mSub)) {
      subSel.value = mSub;
      qpgPaper.subject = mSub;
    }
    if (qpgAiDetectedMeta.maxMarks) qpgPaper.maxMarks = qpgAiDetectedMeta.maxMarks;
    if (qpgAiDetectedMeta.duration) qpgPaper.duration = qpgAiDetectedMeta.duration;
    if (qpgAiDetectedMeta.instructions) qpgPaper.instructions = qpgAiDetectedMeta.instructions;
    syncQpgMetaInputs();
  }

  closeQpgAiScanModal();
  renderQpgSections();
  scheduleQpgPreviewRefresh();
  showStatus(`Added ${addedCount} scanned question(s) to the paper!`, 'success');
}

function resetQpgPaper() {
  if (qpgIsReadOnly()) {
    showStatus('View-only mode: Only the assigned subject teacher can reset this paper.', 'error');
    return;
  }
  if (!confirm('Reset all sections and questions on screen? (Saved papers will not be deleted.)')) return;
  qpgPaper.sections = [];
  qpgPaper.numPages = 0;
  qpgEditingPaperMeta = null;
  updateQpgSaveButtonLabel();
  syncQpgMetaInputs();
  renderQpgSavedList();
  renderQpgSections();
  scheduleQpgPreviewRefresh();
  showStatus('Question paper reset. Ready to prepare a fresh paper.', 'info');
}

/* ==========================================================================
   CLASS STUDENTS LIST & PER-STUDENT PERSONALIZED QUESTION PAPER PRINTING
   ========================================================================== */

let qpgModalStudents = [];

function getQpgStudentsForClass(className) {
  const clsKey = String(className || '').trim().toLowerCase();
  if (!clsKey) return [];
  if (exData && exData.classStudentsMap && typeof exData.classStudentsMap === 'object') {
    const serverList = exData.classStudentsMap[clsKey];
    if (Array.isArray(serverList)) {
      return serverList.map((s, i) => ({
        ...s,
        rollNo: String(s.rollNo != null ? s.rollNo : (i + 1)),
        name: String(s.name || '').trim(),
        selected: s.selected !== false
      })).filter(s => s.name);
    }
    return [];
  }
  return [];
}

let qpgStudentsPrevTabId = 'examinationTab';

function openQpgStudentsModal(presetExam = '', presetClass = '', presetSubject = '') {
  const activeTab = document.querySelector('.tab-content.active');
  if (activeTab && activeTab.id && activeTab.id !== 'qpgStudentsModal') {
    qpgStudentsPrevTabId = activeTab.id;
  }
  const modal = document.getElementById('qpgStudentsModal');
  const examSel = document.getElementById('qpgStudentsExamSel');
  const clsSel = document.getElementById('qpgStudentsClassSel');

  if (examSel && exData) {
    const exams = [...(exData.examNames || [])];
    (exData.savedQuestionPapers || []).forEach(p => {
      if (p.examName && !exams.some(e => e.toLowerCase() === String(p.examName).toLowerCase())) {
        exams.push(p.examName);
      }
    });
    examSel.innerHTML = '<option value="">Select Exam</option>' +
      exams.map(e => `<option value="${qpgEscape(e)}">${qpgEscape(e)}</option>`).join('');
    const curExam = presetExam || qpgPaper.examName || (document.getElementById('qpgExamName') || {}).value || exams[exams.length - 1] || '';
    if (curExam) {
      const exactEx = exams.find(e => e.toLowerCase() === curExam.toLowerCase());
      examSel.value = exactEx || curExam;
    }
  }

  if (clsSel && exData) {
    const classes = exData.classes || [];
    clsSel.innerHTML = classes.map(c => `<option value="${qpgEscape(c)}">${qpgEscape(c)}</option>`).join('');
    const curCls = presetClass || qpgPaper.className || (document.getElementById('qpgClassName') || {}).value || classes[0] || '';
    if (curCls) {
      const exactCls = classes.find(c => c.toLowerCase() === curCls.toLowerCase());
      if (exactCls) clsSel.value = exactCls;
    }
  }

  onQpgStudentsClassChange(presetSubject);
  switchQpgModalTab('list');
  populateStuRegClassSelect();
  updateStuRegPreview();
  document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
  if (modal) {
    modal.style.display = 'block';
    modal.classList.add('active');
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function switchQpgModalTab(tab) {
  const isForm = tab === 'form';
  const listPanel = document.getElementById('qpgModalListPanel');
  const formPanel = document.getElementById('qpgModalRegPanel');
  const listFooter = document.getElementById('qpgModalListFooter');
  const tabListBtn = document.getElementById('qpgModalTabListBtn');
  const tabFormBtn = document.getElementById('qpgModalTabFormBtn');
  if (listPanel) listPanel.style.display = isForm ? 'none' : 'block';
  if (formPanel) formPanel.style.display = isForm ? 'block' : 'none';
  if (listFooter) listFooter.style.display = isForm ? 'none' : 'flex';
  if (tabListBtn) {
    tabListBtn.style.background = isForm ? '#f1f5f9' : '#1d4ed8';
    tabListBtn.style.color = isForm ? '#334155' : '#ffffff';
  }
  if (tabFormBtn) {
    tabFormBtn.style.background = isForm ? '#15803d' : '#f1f5f9';
    tabFormBtn.style.color = isForm ? '#ffffff' : '#334155';
  }
  if (isForm) {
    populateStuRegClassSelect();
    updateStuRegPreview();
  }
}

function populateStuRegClassSelect() {
  const sel = document.getElementById('stuRegClass');
  if (!sel) return;
  const classes = (typeof exData !== 'undefined' && exData && Array.isArray(exData.classes) && exData.classes.length > 0)
    ? exData.classes
    : ((typeof compData !== 'undefined' && compData && Array.isArray(compData.classes)) ? compData.classes : ['Nursery', 'LKG', 'UKG', '1st Standard', '2nd Standard', '3rd Standard', '4th Standard', '5th Standard', '6th Standard', '7th Standard', '8th Standard', '9th Standard', '10th Standard']);
  const cur = sel.value || (document.getElementById('qpgStudentsClassSel')?.value) || classes[0] || '';
  sel.innerHTML = classes.map(c => `<option value="${qpgEscape(c)}">${qpgEscape(c)}</option>`).join('');
  if (cur && classes.includes(cur)) sel.value = cur;
}

function getStuRegClassCode(cls) {
  const s = String(cls || '').trim().toLowerCase();
  if (s.includes('nursery')) return 'NR';
  if (s.includes('lkg')) return 'LK';
  if (s.includes('ukg')) return 'UK';
  const m = s.match(/(\d+)/);
  if (m) return `${m[1]}ND`.slice(0, 3);
  return 'ST';
}

function updateStuRegPreview() {
  const first = (document.getElementById('stuRegFirstName')?.value || '').trim();
  const father = (document.getElementById('stuRegFatherName')?.value || '').trim();
  const last = (document.getElementById('stuRegLastName')?.value || '').trim();
  const formatted = [first, father ? father.charAt(0).toUpperCase() : '', last].filter(Boolean).join(' ') || '—';
  const namePrev = document.getElementById('stuRegNamePreview');
  if (namePrev) namePrev.textContent = formatted;

  const cls = document.getElementById('stuRegClass')?.value || 'Nursery';
  const sec = (document.getElementById('stuRegSection')?.value || 'A').charAt(0).toUpperCase();
  const clsKey = cls.trim().toLowerCase();
  const existing = (typeof exData !== 'undefined' && exData && exData.classStudentsMap && Array.isArray(exData.classStudentsMap[clsKey]))
    ? exData.classStudentsMap[clsKey].length : 0;
  const yy = String(new Date().getFullYear()).slice(-2);
  const seq = String(existing + 1).padStart(4, '0');
  const idPrev = document.getElementById('stuRegIdPreview');
  if (idPrev) idPrev.textContent = `${yy}${getStuRegClassCode(cls)}${sec}${seq}`;
}

function onStuRegPhotoSelected(input) {
  const file = input && input.files && input.files[0];
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    showStatus('Photo must be under 5MB.', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const dataUrl = String(reader.result || '');
    const img = document.getElementById('stuRegPhotoImg');
    const urlInput = document.getElementById('stuRegPhotoUrl');
    if (img) img.src = dataUrl;
    if (urlInput) urlInput.value = dataUrl;
  };
  reader.readAsDataURL(file);
}

let stuRegEditId = '';
let qpgBulkEditMode = false;

function toggleQpgBulkEditMode() {
  qpgBulkEditMode = !qpgBulkEditMode;
  const btn = document.getElementById('qpgBulkEditBtn');
  if (btn) {
    btn.style.background = qpgBulkEditMode ? '#1d4ed8' : '#eff6ff';
    btn.style.color = qpgBulkEditMode ? '#ffffff' : '#1d4ed8';
    btn.innerHTML = qpgBulkEditMode
      ? '<i class="fas fa-list"></i> Simple List'
      : '<i class="fas fa-table"></i> Bulk Edit Details';
  }
  renderQpgStudentsList();
}

function toInputDateIso(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}

function editQpgStudent(idx) {
  const st = qpgModalStudents[idx];
  if (!st) return;
  stuRegEditId = String(st.id || st.studentId || st.admissionNumber || '').trim();
  switchQpgModalTab('form');

  const cls = (document.getElementById('qpgStudentsClassSel') || {}).value || '';
  const nameParts = String(st.name || '').trim().split(/\s+/);
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };

  setVal('stuRegFirstName', st.firstName || nameParts[0] || '');
  setVal('stuRegFatherName', st.fatherName || (nameParts.length >= 3 ? nameParts[1] : ''));
  setVal('stuRegLastName', st.lastName || (nameParts.length >= 2 ? nameParts[nameParts.length - 1] : ''));
  setVal('stuRegClass', cls);
  setVal('stuRegSection', (st.section || 'A').replace(/^Section\s+/i, '').trim() || 'A');
  setVal('stuRegRollNo', st.rollNo || '');
  setVal('stuRegDob', toInputDateIso(st.dob));
  setVal('stuRegGender', st.gender || 'Boy');
  setVal('stuRegBloodGroup', st.bloodGroup || '');
  setVal('stuRegMotherName', st.motherName || '');
  setVal('stuRegPhone', st.phone || st.fatherPhone || '');
  setVal('stuRegEmail', st.email || '');
  setVal('stuRegAddress', st.address || '');
  setVal('stuRegAdmissionType', st.admissionType || 'Regular');
  setVal('stuRegSats', st.satsNumber || '');
  setVal('stuRegPen', st.penNumber || '');
  setVal('stuRegPhotoUrl', st.photoUrl || '');

  const img = document.getElementById('stuRegPhotoImg');
  if (img && st.photoUrl) img.src = st.photoUrl;
  updateStuRegPreview();
  const idPrev = document.getElementById('stuRegIdPreview');
  if (idPrev && (st.studentId || st.admissionNumber || st.id)) {
    idPrev.textContent = st.studentId || st.admissionNumber || st.id;
  }
  const btn = document.getElementById('stuRegSaveBtn');
  if (btn) btn.innerHTML = '<i class="fas fa-save"></i> Update Student';
}

function clearStuRegForm() {
  stuRegEditId = '';
  ['stuRegFirstName', 'stuRegFatherName', 'stuRegLastName', 'stuRegRollNo', 'stuRegDob',
   'stuRegMotherName', 'stuRegPhone', 'stuRegEmail', 'stuRegAddress', 'stuRegSats', 'stuRegPen', 'stuRegPhotoUrl'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const img = document.getElementById('stuRegPhotoImg');
  if (img) img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="90" height="105" viewBox="0 0 90 105"><rect width="90" height="105" rx="8" fill="#f1f5f9"/><circle cx="45" cy="38" r="18" fill="#cbd5e1"/><path d="M18 92c0-15 12-25 27-25s27 10 27 25" fill="#cbd5e1"/></svg>');
  const btn = document.getElementById('stuRegSaveBtn');
  if (btn) btn.innerHTML = '<i class="fas fa-save"></i> Save Student';
  updateStuRegPreview();
}

async function saveStuRegForm() {
  const firstName = (document.getElementById('stuRegFirstName')?.value || '').trim();
  const fatherName = (document.getElementById('stuRegFatherName')?.value || '').trim();
  const lastName = (document.getElementById('stuRegLastName')?.value || '').trim();
  const className = document.getElementById('stuRegClass')?.value || '';
  const section = document.getElementById('stuRegSection')?.value || 'A';
  const rollNo = (document.getElementById('stuRegRollNo')?.value || '').trim();
  const dob = document.getElementById('stuRegDob')?.value || '';
  const gender = document.getElementById('stuRegGender')?.value || 'Boy';
  const bloodGroup = document.getElementById('stuRegBloodGroup')?.value || '';
  const motherName = (document.getElementById('stuRegMotherName')?.value || '').trim();
  const phone = (document.getElementById('stuRegPhone')?.value || '').trim();
  const email = (document.getElementById('stuRegEmail')?.value || '').trim();
  const address = (document.getElementById('stuRegAddress')?.value || '').trim();
  const admissionType = document.getElementById('stuRegAdmissionType')?.value || 'Regular';
  const satsNumber = (document.getElementById('stuRegSats')?.value || '').trim();
  const penNumber = (document.getElementById('stuRegPen')?.value || '').trim();
  const photoUrl = (document.getElementById('stuRegPhotoUrl')?.value || '').trim();
  const studentId = document.getElementById('stuRegIdPreview')?.textContent || '';

  if (!firstName || !lastName) {
    showStatus('First Name and Last Name are required.', 'error');
    return;
  }
  if (!className || !rollNo) {
    showStatus('Class and Roll Number are required.', 'error');
    return;
  }

  const wasEdit = !!stuRegEditId;
  const btn = document.getElementById('stuRegSaveBtn');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...'; }
  try {
    const res = await apiCall('/api/students/register', 'POST', {
      editId: stuRegEditId,
      studentId, className, section, rollNo, firstName, fatherName, lastName,
      motherName, gender, bloodGroup, dob, phone, email, address, admissionType, satsNumber, penNumber, photoUrl
    });
    if (res && res.status === 'success') {
      const clsKey = className.trim().toLowerCase();
      if (typeof exData !== 'undefined' && exData) {
        if (!exData.classStudentsMap) exData.classStudentsMap = {};
        exData.classStudentsMap[clsKey] = res.students || [];
      }
      if (typeof compData !== 'undefined' && compData) {
        if (!compData.classStudents) compData.classStudents = {};
        compData.classStudents[className] = res.students || [];
        if (typeof renderCompEntryStudentsTable === 'function') renderCompEntryStudentsTable();
      }
      const listClsSel = document.getElementById('qpgStudentsClassSel');
      if (listClsSel && listClsSel.value === className) {
        onQpgStudentsClassChange();
      }
      clearStuRegForm();
      if (wasEdit) switchQpgModalTab('list');
      showStatus(res.message || 'Student saved in Supabase!', 'success');
    } else {
      showStatus((res && res.message) || 'Failed to save student.', 'error');
    }
  } catch (err) {
    showStatus('Error saving student.', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = stuRegEditId ? '<i class="fas fa-save"></i> Update Student' : '<i class="fas fa-save"></i> Save Student'; }
  }
}

async function printSubmittedGeneratedPaper(examName, className, subject, fileId = '', paperId = '', btnEl = null) {
  const prevHtml = btnEl ? btnEl.innerHTML : '';
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Loading...';
  }
  try {
    await loadSavedQuestionPaperByMeta(examName, className, subject, fileId, true, paperId);
    if (!qpgPaper.examName && examName) qpgPaper.examName = examName;
    if (!qpgPaper.className && className) qpgPaper.className = className;
    if (!qpgPaper.subject && subject) qpgPaper.subject = subject;
    printGeneratedQuestionPaper(true);
    if (typeof markSubmittedGenPaperPrinted === 'function') {
      markSubmittedGenPaperPrinted(examName, className, subject);
    }
  } catch (err) {
    showStatus('Failed to load submitted paper for printing.', 'error');
  } finally {
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.innerHTML = prevHtml;
    }
  }
}

function closeQpgStudentsModal() {
  const modal = document.getElementById('qpgStudentsModal');
  if (modal) {
    modal.style.display = 'none';
    modal.classList.remove('active');
  }
  const prev = document.getElementById(qpgStudentsPrevTabId || 'examinationTab');
  if (prev) prev.classList.add('active');
}

function populateQpgStudentsSubjects(presetSubject = '') {
  const cls = (document.getElementById('qpgStudentsClassSel') || {}).value || '';
  const subSel = document.getElementById('qpgStudentsSubjectSel');
  if (!subSel || !exData) return;

  const clsKey = cls.trim().toLowerCase();
  const mapSubs = (exData.classSubjectsMap && clsKey)
    ? (exData.classSubjectsMap[cls] || exData.classSubjectsMap[clsKey] || null)
    : null;
  const subs = (Array.isArray(mapSubs) && mapSubs.length > 0)
    ? [...mapSubs]
    : [...(exData.subjects || [])];

  (exData.savedQuestionPapers || []).forEach(p => {
    if (String(p.className || '').trim().toLowerCase() === clsKey && p.subject) {
      if (!subs.some(s => String(s).trim().toLowerCase() === String(p.subject).trim().toLowerCase())) {
        subs.push(p.subject);
      }
    }
  });

  const prev = presetSubject || subSel.value || qpgPaper.subject || (document.getElementById('qpgSubject') || {}).value || '';
  subSel.innerHTML = '<option value="">Select Subject</option>' +
    subs.map(s => `<option value="${qpgEscape(s)}">${qpgEscape(s)}</option>`).join('');
  if (prev && subs.some(s => s.toLowerCase() === prev.toLowerCase())) {
    const exact = subs.find(s => s.toLowerCase() === prev.toLowerCase());
    subSel.value = exact;
  } else if (subs.length > 0) {
    subSel.value = subs[0];
  }
}

function findMatchingSavedPaperForModal(examName, className, subject) {
  if (!exData || !Array.isArray(exData.savedQuestionPapers)) return null;
  const exLow = String(examName || '').trim().toLowerCase();
  const clLow = String(className || '').trim().toLowerCase();
  const sbLow = String(subject || '').trim().toLowerCase();
  if (!exLow || !clLow || !sbLow) return null;
  const exact = exData.savedQuestionPapers.find(s =>
    String(s.examName || '').trim().toLowerCase() === exLow &&
    String(s.className || '').trim().toLowerCase() === clLow &&
    String(s.subject || '').trim().toLowerCase() === sbLow
  );
  if (exact) return exact;
  const clNorm = (typeof normalizeExClassKey === 'function') ? normalizeExClassKey(className) : clLow;
  const sbNorm = (typeof qpgNormSubjAlias === 'function') ? qpgNormSubjAlias(subject) : sbLow;
  return exData.savedQuestionPapers.find(s =>
    String(s.examName || '').trim().toLowerCase() === exLow &&
    ((typeof normalizeExClassKey === 'function' ? normalizeExClassKey(s.className) : String(s.className || '').trim().toLowerCase()) === clNorm) &&
    ((typeof qpgNormSubjAlias === 'function' ? qpgNormSubjAlias(s.subject) : String(s.subject || '').trim().toLowerCase()) === sbNorm)
  ) || null;
}

function updateQpgStudentsPaperStatus() {
  const statusEl = document.getElementById('qpgStudentsPaperStatus');
  if (!statusEl) return;
  const examName = (document.getElementById('qpgStudentsExamSel') || {}).value || '';
  const className = (document.getElementById('qpgStudentsClassSel') || {}).value || '';
  const subject = (document.getElementById('qpgStudentsSubjectSel') || {}).value || '';

  if (!examName || !className || !subject) {
    statusEl.innerHTML = '<span style="color:#b45309;"><i class="fas fa-info-circle"></i> Select Exam, Class &amp; Subject to print paper</span>';
    return;
  }
  const savedMatch = findMatchingSavedPaperForModal(examName, className, subject);
  if (savedMatch) {
    if (savedMatch.paperStatus === 'draft') {
      statusEl.innerHTML = '<span style="color:#b45309;"><i class="fas fa-edit"></i> Paper is in DRAFT — Subject Teacher must type SUBMIT to finalize before Class Teacher prints</span>';
    } else {
      statusEl.innerHTML = '<span style="color:#047857;"><i class="fas fa-check-circle"></i> Submitted &amp; ready to print</span>';
    }
    return;
  }
  const curMatches = qpgPaper.sections && qpgPaper.sections.length > 0 &&
    String(qpgPaper.examName || '').trim().toLowerCase() === examName.trim().toLowerCase() &&
    String(qpgPaper.className || '').trim().toLowerCase() === className.trim().toLowerCase() &&
    String(qpgPaper.subject || '').trim().toLowerCase() === subject.trim().toLowerCase();
  if (curMatches) {
    statusEl.innerHTML = '<span style="color:#0284c7;"><i class="fas fa-check-circle"></i> Using open draft question paper</span>';
  } else {
    statusEl.innerHTML = '<span style="color:#b45309;"><i class="fas fa-exclamation-triangle"></i> No saved paper found for this Exam / Class / Subject</span>';
  }
}

function onQpgStudentsClassChange(presetSubject = '') {
  const cls = (document.getElementById('qpgStudentsClassSel') || {}).value || '';
  qpgModalStudents = getQpgStudentsForClass(cls);
  populateQpgStudentsSubjects(presetSubject);
  updateQpgStudentsPaperStatus();
  renderQpgStudentsList();
}

function renderQpgStudentsList() {
  const container = document.getElementById('qpgStudentsListContainer');
  const badge = document.getElementById('qpgStudentsCountBadge');
  if (badge) badge.textContent = `${qpgModalStudents.length} Student${qpgModalStudents.length === 1 ? '' : 's'}`;
  if (!container) return;
  if (qpgModalStudents.length === 0) {
    container.innerHTML = '<div style="text-align:center;padding:16px;color:#64748b;font-size:0.82rem;border:1px dashed #cbd5e1;border-radius:8px;">No students added for this class yet. Paste names above or click Add 1 Student.</div>';
    return;
  }
  if (qpgBulkEditMode) {
    container.innerHTML = `
      <div style="overflow-x:auto;border:1px solid #cbd5e1;border-radius:8px;">
        <table style="width:100%;border-collapse:collapse;font-size:0.8rem;min-width:1060px;">
          <thead>
            <tr style="background:#f1f5f9;text-align:left;border-bottom:1px solid #cbd5e1;">
              <th style="padding:7px;width:58px;">Roll</th>
              <th style="padding:7px;width:58px;text-align:center;">Photo</th>
              <th style="padding:7px;min-width:180px;">Full Name</th>
              <th style="padding:7px;width:56px;">Sec</th>
              <th style="padding:7px;width:90px;">Gender</th>
              <th style="padding:7px;width:115px;">DOB</th>
              <th style="padding:7px;min-width:130px;">Father Name</th>
              <th style="padding:7px;width:125px;">Phone</th>
              <th style="padding:7px;width:120px;">SATS</th>
              <th style="padding:7px;width:120px;">PEN</th>
            </tr>
          </thead>
          <tbody>
            ${qpgModalStudents.map((st, idx) => `
              <tr style="border-bottom:1px solid #f1f5f9;">
                <td style="padding:4px;"><input type="text" value="${qpgEscape(st.rollNo || '')}" oninput="qpgModalStudents[${idx}].rollNo=this.value;" style="width:100%;padding:4px;border:1px solid #cbd5e1;border-radius:5px;text-align:center;"></td>
                <td style="padding:4px;text-align:center;">
                  <input type="file" id="qpgRowPhotoInput_${idx}" accept="image/*" style="display:none;" onchange="uploadQpgRowPhoto(${idx}, this)">
                  <button type="button" onclick="document.getElementById('qpgRowPhotoInput_${idx}').click()" title="Upload student photo"
                    style="padding:2px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;width:36px;height:40px;overflow:hidden;">
                    ${st.photoUrl
                      ? `<img src="${qpgEscape(st.photoUrl)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:4px;">`
                      : `<i class="fas fa-camera" style="color:#2563eb;font-size:0.9rem;"></i>`}
                  </button>
                </td>
                <td style="padding:4px;"><input type="text" value="${qpgEscape(st.name || '')}" oninput="qpgModalStudents[${idx}].name=this.value;" style="width:100%;padding:4px;border:1px solid #cbd5e1;border-radius:5px;font-weight:600;"></td>
                <td style="padding:4px;"><input type="text" value="${qpgEscape(st.section || 'A')}" oninput="qpgModalStudents[${idx}].section=this.value;" style="width:100%;padding:4px;border:1px solid #cbd5e1;border-radius:5px;text-align:center;"></td>
                <td style="padding:4px;"><input type="text" value="${qpgEscape(st.gender || '')}" oninput="qpgModalStudents[${idx}].gender=this.value;" style="width:100%;padding:4px;border:1px solid #cbd5e1;border-radius:5px;"></td>
                <td style="padding:4px;"><input type="text" value="${qpgEscape(st.dob || '')}" placeholder="dd/mm/yyyy" oninput="qpgModalStudents[${idx}].dob=this.value;" style="width:100%;padding:4px;border:1px solid #cbd5e1;border-radius:5px;"></td>
                <td style="padding:4px;"><input type="text" value="${qpgEscape(st.fatherName || '')}" oninput="qpgModalStudents[${idx}].fatherName=this.value;" style="width:100%;padding:4px;border:1px solid #cbd5e1;border-radius:5px;"></td>
                <td style="padding:4px;"><input type="text" value="${qpgEscape(st.phone || st.fatherPhone || '')}" oninput="qpgModalStudents[${idx}].phone=this.value;qpgModalStudents[${idx}].fatherPhone=this.value;" style="width:100%;padding:4px;border:1px solid #cbd5e1;border-radius:5px;"></td>
                <td style="padding:4px;"><input type="text" value="${qpgEscape(st.satsNumber || '')}" oninput="qpgModalStudents[${idx}].satsNumber=this.value;" style="width:100%;padding:4px;border:1px solid #cbd5e1;border-radius:5px;"></td>
                <td style="padding:4px;"><input type="text" value="${qpgEscape(st.penNumber || '')}" oninput="qpgModalStudents[${idx}].penNumber=this.value;" style="width:100%;padding:4px;border:1px solid #cbd5e1;border-radius:5px;"></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
    return;
  }
  container.innerHTML = qpgModalStudents.map((st, idx) => `
    <div style="display:flex;gap:6px;align-items:center;padding:5px 8px;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc;">
      <input type="checkbox" ${st.selected !== false ? 'checked' : ''} onchange="qpgModalStudents[${idx}].selected=this.checked;"
        style="width:auto!important;height:auto!important;margin:0!important;">
      ${st.photoUrl ? `<img src="${qpgEscape(st.photoUrl)}" alt="" style="width:28px;height:32px;object-fit:cover;border-radius:5px;border:1px solid #cbd5e1;flex-shrink:0;">` : ''}
      <input type="text" value="${qpgEscape(st.rollNo)}" placeholder="Roll"
        oninput="qpgModalStudents[${idx}].rollNo=this.value;"
        style="width:56px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.8rem;text-align:center;font-weight:700;background:#fff;">
      <input type="text" value="${qpgEscape(st.name)}" placeholder="Student Name"
        oninput="qpgModalStudents[${idx}].name=this.value;"
        style="flex:1;padding:4px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.82rem;background:#fff;">
      <button type="button" onclick="editQpgStudent(${idx})" title="Edit full student details"
        style="width:auto!important;flex-shrink:0;padding:4px 8px;border:1px solid #bfdbfe;background:#eff6ff;color:#1d4ed8;border-radius:6px;cursor:pointer;">
        <i class="fas fa-pen"></i>
      </button>
      <button type="button" onclick="qpgModalStudents.splice(${idx},1);renderQpgStudentsList();" title="Remove"
        style="width:auto!important;flex-shrink:0;padding:4px 7px;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;">
        <i class="fas fa-times"></i>
      </button>
    </div>
  `).join('');
}

function addQpgStudentsFromBulk() {
  const inp = document.getElementById('qpgStudentsBulkInput');
  const raw = (inp && inp.value) || '';
  const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length === 0) {
    showStatus('Please paste at least one student name.', 'warning');
    return;
  }
  lines.forEach(line => {
    const m = line.match(/^(\d+)\s*[.):,\-\t]\s*(.+)$/);
    if (m) {
      qpgModalStudents.push({ rollNo: m[1].trim(), name: m[2].trim(), selected: true });
    } else {
      qpgModalStudents.push({ rollNo: String(qpgModalStudents.length + 1), name: line, selected: true });
    }
  });
  if (inp) inp.value = '';
  renderQpgStudentsList();
}

function addQpgSingleStudentRow() {
  qpgModalStudents.push({ rollNo: String(qpgModalStudents.length + 1), name: '', selected: true });
  renderQpgStudentsList();
}

function toggleAllQpgStudents(checked) {
  qpgModalStudents.forEach(s => { s.selected = checked; });
  renderQpgStudentsList();
}

function deleteSelectedQpgStudents() {
  const selectedCount = qpgModalStudents.filter(s => s.selected !== false).length;
  if (selectedCount === 0) {
    showStatus('No students selected to delete.', 'warning');
    return;
  }
  qpgModalStudents = qpgModalStudents.filter(s => s.selected === false);
  renderQpgStudentsList();
  showStatus(`Removed ${selectedCount} selected student(s). Click Save List to save changes.`, 'info');
}

function clearAllQpgStudents() {
  if (qpgModalStudents.length === 0) {
    showStatus('Student list is already empty.', 'info');
    return;
  }
  const cls = (document.getElementById('qpgStudentsClassSel') || {}).value || 'this class';
  if (!confirm(`Clear all ${qpgModalStudents.length} student(s) from ${cls}?`)) return;
  qpgModalStudents = [];
  renderQpgStudentsList();
  showStatus('Cleared all students. Click Save List to save changes.', 'info');
}

async function saveQpgClassStudents() {
  const cls = (document.getElementById('qpgStudentsClassSel') || {}).value || '';
  if (!cls) return;
  const clean = qpgModalStudents
    .map((s, i) => ({ ...s, rollNo: String(s.rollNo || (i + 1)).trim(), name: String(s.name || '').trim() }))
    .filter(s => s.name);
  const clsKey = cls.trim().toLowerCase();
  try { localStorage.setItem(`qpg_students_${clsKey}`, JSON.stringify(clean)); } catch (e) {}
  if (exData) {
    if (!exData.classStudentsMap) exData.classStudentsMap = {};
    exData.classStudentsMap[clsKey] = clean;
  }
  const btn = document.getElementById('qpgSaveStudentsBtn');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...'; }
  try {
    const res = await apiCall('/api/examination/generator/students', 'POST', { className: cls, students: clean });
    if (res && res.status === 'success') {
      showStatus(`Saved ${clean.length} student(s) for ${cls}!`, 'success');
    } else {
      showStatus(`Saved ${clean.length} student(s) locally for ${cls}.`, 'info');
    }
  } catch (err) {
    showStatus(`Saved ${clean.length} student(s) locally for ${cls}.`, 'info');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-save"></i> Save List'; }
  }
}

async function printQpgForSelectedStudents() {
  const statusEl = document.getElementById('qpgStudentsPaperStatus');
  const setModalErr = (msg) => {
    if (statusEl) statusEl.innerHTML = `<span style="color:#dc2626;"><i class="fas fa-exclamation-circle"></i> ${qpgEscape(msg)}</span>`;
    showStatus(msg, 'warning');
  };

  const examName = (document.getElementById('qpgStudentsExamSel') || {}).value || '';
  const cls = (document.getElementById('qpgStudentsClassSel') || {}).value || qpgPaper.className || '';
  const subject = (document.getElementById('qpgStudentsSubjectSel') || {}).value || '';
  const selected = qpgModalStudents.filter(s => s.selected !== false && String(s.name || '').trim());
  if (selected.length === 0) {
    setModalErr('Please add and select at least one student.');
    return;
  }
  if (!examName || !cls || !subject) {
    setModalErr('Please select Exam, Class, and Subject.');
    return;
  }

  const printBtn = document.getElementById('qpgPrintStudentsBtn');
  if (printBtn) {
    printBtn.disabled = true;
    printBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Preparing...';
  }

  try {
    const savedMatch = findMatchingSavedPaperForModal(examName, cls, subject);
    if (savedMatch) {
      if (savedMatch.paperStatus === 'draft' && !(exData && exData.isAdmin)) {
        setModalErr(`This paper is still in DRAFT. The Subject Teacher must finalize it by typing SUBMIT before printing.`);
        return;
      }
      const alreadyLoaded = qpgPaper.sections && qpgPaper.sections.length > 0 &&
        String(qpgPaper.examName || '').trim().toLowerCase() === examName.trim().toLowerCase() &&
        String(qpgPaper.className || '').trim().toLowerCase() === cls.trim().toLowerCase() &&
        String(qpgPaper.subject || '').trim().toLowerCase() === subject.trim().toLowerCase();
      if (!alreadyLoaded) {
        await loadSavedQuestionPaperByMeta(examName, cls, subject, savedMatch.fileId || '', true, savedMatch.paperId || '');
      }
    } else {
      readQpgMetaInputs();
      const curMatches = qpgPaper.sections && qpgPaper.sections.length > 0 &&
        String(qpgPaper.examName || '').trim().toLowerCase() === examName.trim().toLowerCase() &&
        String(qpgPaper.className || '').trim().toLowerCase() === cls.trim().toLowerCase() &&
        String(qpgPaper.subject || '').trim().toLowerCase() === subject.trim().toLowerCase();
      if (!curMatches) {
        setModalErr(`No saved paper found for ${examName} - ${cls} - ${subject}. Please save the paper first.`);
        return;
      }
    }

    if (!qpgPaper.sections || qpgPaper.sections.length === 0) {
      setModalErr('Selected question paper has no questions yet.');
      return;
    }

    let sharedCss = '';
    const allCopiesHtml = selected.map((st, idx) => {
      const { css, bodyHtml } = buildQpgPaperContentHtml({
        name: st.name,
        rollNo: st.rollNo,
        className: cls,
        examName,
        subject
      });
      if (!sharedCss) sharedCss = css;
      const brk = idx < selected.length - 1 ? 'page-break-after:always;break-after:page;' : '';
      return `<div class="qpg-student-copy" style="${brk}">${bodyHtml}</div>`;
    }).join('');

    const printHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${qpgEscape(cls)} - ${qpgEscape(subject)} (${selected.length} Students)</title>
      <link href="https://fonts.googleapis.com/css2?family=Anek+Kannada:wght@400;500;600;700;800&family=Poppins:wght@400;500;600;700;800&display=swap" rel="stylesheet">
      <style>
        @page { size: A4; margin: 0.8cm 1.2cm; }
        html, body { margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        ${sharedCss}
      </style>
    </head><body>${allCopiesHtml}</body></html>`;

    closeQpgStudentsModal();
    const oldFrame = document.getElementById('qpgHiddenPrintFrame');
    if (oldFrame) oldFrame.remove();
    const iframe = document.createElement('iframe');
    iframe.id = 'qpgHiddenPrintFrame';
    iframe.style.cssText = 'position:fixed;left:-9999px;top:0;width:210mm;height:297mm;border:0;opacity:0;pointer-events:none;';
    document.body.appendChild(iframe);

    let printTriggered = false;
    const doBatchPrint = () => {
      if (printTriggered) return;
      printTriggered = true;
      const iDoc = iframe.contentWindow && iframe.contentWindow.document;
      if (!iDoc) return;
      const reqPages = Math.max(0, parseInt(qpgPaper.numPages, 10) || 0);
      setTimeout(() => {
        qpgFitPagesToA4(iDoc, reqPages);
        const A4_PRINT_PX = Math.round(281 * (96 / 25.4));
        const copies = Array.from(iDoc.querySelectorAll('.qpg-student-copy'));
        let maxPagesPerStudent = 1;
        copies.forEach((copyEl, idx) => {
          let pCount = 1;
          if (reqPages >= 1) {
            pCount = Math.max(1, copyEl.querySelectorAll('.page-frame').length || reqPages);
          } else {
            pCount = Math.max(1, Math.ceil((copyEl.scrollHeight - 6) / A4_PRINT_PX));
          }
          if (pCount > maxPagesPerStudent) maxPagesPerStudent = pCount;
          if (pCount >= 2 && pCount % 2 === 1 && idx < copies.length - 1) {
            const pad = iDoc.createElement('div');
            pad.className = 'qpg-duplex-blank';
            pad.style.cssText = 'page-break-before:always;break-before:page;height:1px;visibility:hidden;';
            pad.innerHTML = '&nbsp;';
            copyEl.appendChild(pad);
          }
        });

        const sheetsPerStudent = maxPagesPerStudent === 1 ? 1 : Math.ceil(maxPagesPerStudent / 2);
        const totalSheets = sheetsPerStudent * copies.length;
        if (maxPagesPerStudent === 1) {
          showStatus(`Print Mode: Single-Sided (1 page/student, ${totalSheets} sheet${totalSheets === 1 ? '' : 's'} total).`, 'info');
        } else {
          showStatus(`Print Mode: Back-to-Back Duplex (${maxPagesPerStudent} pages/student = ${sheetsPerStudent} sheet${sheetsPerStudent === 1 ? '' : 's'}/student, ${totalSheets} sheets total).`, 'info');
        }

        setTimeout(() => {
          iframe.contentWindow.focus();
          iframe.contentWindow.print();
          if (typeof markSubmittedGenPaperPrinted === 'function') {
            markSubmittedGenPaperPrinted(examName, cls, subject);
          }
        }, 150);
      }, 150);
    };

    iframe.onload = doBatchPrint;
    const iDoc = iframe.contentWindow.document;
    iDoc.open();
    iDoc.write(printHtml);
    iDoc.close();
    setTimeout(doBatchPrint, 700);
  } catch (err) {
    setModalErr('Print error: ' + (err && err.message ? err.message : 'Failed to prepare papers.'));
  } finally {
    if (printBtn) {
      printBtn.disabled = false;
      printBtn.innerHTML = '<i class="fas fa-print"></i> Print Papers for Selected';
    }
  }
}

function exportQpgStudentsExcel() {
  const cls = (document.getElementById('qpgStudentsClassSel') || {}).value || 'Class';
  const clean = qpgModalStudents
    .map((s, i) => ({ ...s, rollNo: String(s.rollNo || (i + 1)).trim(), name: String(s.name || '').trim() }))
    .filter(s => s.name);
  if (clean.length === 0) {
    showStatus('No students to export for this class.', 'warning');
    return;
  }
  const safeCls = cls.replace(/[^a-z0-9_-]+/gi, '_');
  if (typeof XLSX !== 'undefined') {
    const rows = clean.map(s => ({
      admission_number: s.admissionNumber || s.studentId || '',
      full_name: s.name || '',
      first_name: s.firstName || '',
      last_name: s.lastName || '',
      class_name: cls,
      section_name: s.section || 'A',
      roll_number: s.rollNo || '',
      academic_year: s.academicYear || '',
      admission_date: s.admissionDate || '',
      admission_type: s.admissionType || 'Regular',
      gender: s.gender || '',
      dob: s.dob || '',
      blood_group: s.bloodGroup || '',
      father_name: s.fatherName || '',
      father_phone: s.fatherPhone || s.phone || '',
      mother_name: s.motherName || '',
      mother_phone: s.motherPhone || '',
      emergency_contact: s.emergencyContact || '',
      address: s.address || '',
      city: s.city || '',
      state: s.state || '',
      pin_code: s.pinCode || '',
      transport_mode: s.transportMode || '',
      sats_number: s.satsNumber || '',
      pen_number: s.penNumber || '',
      udise_number: s.udiseNumber || '',
      apaar_id: s.apaarId || '',
      status: s.status || 'active'
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, safeCls.slice(0, 31) || 'Students');
    XLSX.writeFile(wb, `Students_${safeCls}.xlsx`);
    showStatus(`Saved ${clean.length} student(s) to Students_${safeCls}.xlsx`, 'success');
  } else {
    const csvLines = ['roll_number,full_name,class_name', ...clean.map(s => `"${s.rollNo.replace(/"/g, '""')}","${s.name.replace(/"/g, '""')}","${cls.replace(/"/g, '""')}"`)];
    const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Students_${safeCls}.csv`;
    a.click();
    showStatus(`Saved ${clean.length} student(s) to Students_${safeCls}.csv`, 'success');
  }
}

function resizeStudentPhotoFile(file, maxW = 240, maxH = 280) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Read failed'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(String(reader.result || ''));
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width, maxH / img.height);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

async function uploadQpgRowPhoto(idx, input) {
  const file = input && input.files && input.files[0];
  if (!file || !qpgModalStudents[idx]) return;
  try {
    qpgModalStudents[idx].photoUrl = await resizeStudentPhotoFile(file);
    renderQpgStudentsList();
    showStatus(`Photo added for ${qpgModalStudents[idx].name || 'student'}. Click Save List to save.`, 'info');
  } catch (_) {
    showStatus('Failed to load photo.', 'error');
  } finally {
    input.value = '';
  }
}

async function bulkUploadQpgStudentPhotos(input) {
  const files = input && input.files ? Array.from(input.files) : [];
  if (files.length === 0) return;
  if (!qpgModalStudents || qpgModalStudents.length === 0) {
    showStatus('Load or add students in this class first before uploading photos.', 'warning');
    input.value = '';
    return;
  }

  let matched = 0;
  let unmatched = 0;
  const norm = (s) => String(s || '').trim().toLowerCase().replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ');

  showStatus(`Processing ${files.length} photo(s)...`, 'info');
  for (const file of files) {
    const rawBase = file.name.replace(/\.[^.]+$/, '').trim();
    const cleanBase = norm(rawBase);
    const numBase = /^\d+$/.test(rawBase) ? String(parseInt(rawBase, 10)) : '';

    const idx = qpgModalStudents.findIndex(st => {
      const adm = norm(st.admissionNumber || st.studentId || st.id || '');
      const roll = String(st.rollNo || '').trim();
      const rollNum = /^\d+$/.test(roll) ? String(parseInt(roll, 10)) : '';
      const name = norm(st.name || '');
      if (adm && adm === cleanBase) return true;
      if (roll && (norm(roll) === cleanBase || (numBase && rollNum === numBase))) return true;
      if (name && (name === cleanBase || name.includes(cleanBase))) return true;
      return false;
    });

    if (idx >= 0) {
      try {
        qpgModalStudents[idx].photoUrl = await resizeStudentPhotoFile(file);
        matched++;
      } catch (_) {
        unmatched++;
      }
    } else {
      unmatched++;
    }
  }

  input.value = '';
  renderQpgStudentsList();
  if (matched > 0) {
    await saveQpgClassStudents();
    showStatus(`Uploaded ${matched} student photo(s) to Supabase${unmatched > 0 ? ` (${unmatched} filename(s) did not match Roll/Admission/Name)` : ''}!`, 'success');
  } else {
    showStatus(`No filenames matched students in this class. Name files by Roll No (e.g. 01.jpg), Admission No, or Student Name.`, 'warning');
  }
}

function addQpgQuickStudent() {
  const rollInp = document.getElementById('qpgNewStudentRoll');
  const nameInp = document.getElementById('qpgNewStudentName');
  const name = String(nameInp?.value || '').trim();
  if (!name) {
    showStatus('Please enter the student name.', 'warning');
    if (nameInp) nameInp.focus();
    return;
  }
  const roll = String(rollInp?.value || '').trim() || String(qpgModalStudents.length + 1);
  qpgModalStudents.push({ rollNo: roll, name, selected: true });
  if (rollInp) rollInp.value = '';
  if (nameInp) { nameInp.value = ''; nameInp.focus(); }
  renderQpgStudentsList();
  saveQpgClassStudents();
}

function resolveQpgExcelClassName(rawClass, rawSection, availableClasses) {
  const cls = String(rawClass || '').trim();
  const sec = String(rawSection || '').trim();
  const list = Array.isArray(availableClasses) ? availableClasses : [];
  if (!cls) return '';
  if (sec) {
    const combo = `${cls} ${sec}`.toLowerCase();
    const mCombo = list.find(c => c.toLowerCase() === combo);
    if (mCombo) return mCombo;
  }
  const mExact = list.find(c => c.toLowerCase() === cls.toLowerCase());
  if (mExact) return mExact;
  if (sec && /^[a-z]$/i.test(sec)) {
    const partial = list.find(c => c.toLowerCase().includes(cls.toLowerCase()) && c.toLowerCase().endsWith(` ${sec.toLowerCase()}`));
    if (partial) return partial;
  }
  return sec && list.some(c => c.toLowerCase().startsWith(cls.toLowerCase() + ' ')) ? `${cls} ${sec}` : cls;
}

function importQpgStudentsExcel(input) {
  const file = input && input.files && input.files[0];
  if (!file) return;
  if (typeof XLSX === 'undefined') {
    showStatus('Excel library is still loading. Please try again.', 'error');
    return;
  }
  const replaceOld = document.getElementById('qpgStudentsReplaceOld')?.checked !== false;
  const reader = new FileReader();
  reader.onload = async (ev) => {
    try {
      const wb = XLSX.read(new Uint8Array(ev.target.result), { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });
      if (!rows || rows.length === 0) {
        showStatus('Excel file is empty.', 'warning');
        return;
      }

      const hdr = rows[0].map(c => String(c || '').trim().toLowerCase().replace(/\s+/g, '_'));
      const col = (names) => hdr.findIndex(h => names.includes(h));
      const fullNameIdx = col(['full_name', 'student_name', 'name']);
      const firstNameIdx = col(['first_name']);
      const lastNameIdx = col(['last_name']);
      const classIdx = col(['class_name', 'class', 'grade', 'standard']);
      const sectionIdx = col(['section_name', 'section', 'sec']);
      const rollIdx = hdr.findIndex(h => h === 'roll_number' || h === 'roll_no' || h === 'rollno' || h.includes('roll') || h === 'no' || h === 'sl' || h === 'sr');
      const statusIdx = col(['status']);
      const admNoIdx = col(['admission_number', 'admission_no', 'student_id']);
      const acadYrIdx = col(['academic_year']);
      const admDateIdx = col(['admission_date']);
      const admTypeIdx = col(['admission_type']);
      const genderIdx = col(['gender']);
      const dobIdx = col(['dob', 'date_of_birth']);
      const bloodIdx = col(['blood_group']);
      const fatherNameIdx = col(['father_name']);
      const fatherPhoneIdx = col(['father_phone', 'phone']);
      const motherNameIdx = col(['mother_name']);
      const motherPhoneIdx = col(['mother_phone']);
      const emergIdx = col(['emergency_contact']);
      const addrIdx = col(['address']);
      const cityIdx = col(['city']);
      const stateIdx = col(['state']);
      const pinIdx = col(['pin_code', 'pincode']);
      const transpIdx = col(['transport_mode']);
      const satsIdx = col(['sats_number']);
      const penIdx = col(['pen_number']);
      const udiseIdx = col(['udise_number']);
      const apaarIdx = col(['apaar_id']);

      const hasHeader = fullNameIdx >= 0 || firstNameIdx >= 0 || classIdx >= 0 || rollIdx >= 0;
      const startIdx = hasHeader ? 1 : 0;
      const fallbackNameCol = fullNameIdx >= 0 ? fullNameIdx : (rollIdx === 0 ? 1 : 0);

      const availableClasses = (exData && Array.isArray(exData.classes)) ? exData.classes : [];
      const activeCls = (document.getElementById('qpgStudentsClassSel') || {}).value || availableClasses[0] || 'Nursery';
      const byClass = {};
      let totalAdded = 0;

      const cell = (r, idx) => (idx >= 0 && r[idx] != null ? String(r[idx]).trim() : '');
      const formatExcelDateDdMmYyyy = (raw) => {
        const s = String(raw || '').trim();
        if (!s) return '';
        if (/^\d{4,5}(\.\d+)?$/.test(s)) {
          const num = Math.floor(Number(s));
          if (num >= 1000 && num <= 90000) {
            const dt = new Date(Date.UTC(1899, 11, 30) + num * 86400000);
            const dd = String(dt.getUTCDate()).padStart(2, '0');
            const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
            const yyyy = dt.getUTCFullYear();
            return `${dd}/${mm}/${yyyy}`;
          }
        }
        const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
        if (iso) return `${iso[3].padStart(2, '0')}/${iso[2].padStart(2, '0')}/${iso[1]}`;
        const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
        if (dmy) {
          const yr = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
          return `${dmy[1].padStart(2, '0')}/${dmy[2].padStart(2, '0')}/${yr}`;
        }
        return s;
      };

      for (let i = startIdx; i < rows.length; i++) {
        const r = rows[i] || [];
        if (statusIdx >= 0) {
          const stVal = cell(r, statusIdx).toLowerCase();
          if (stVal && !['active', '1', 'true', 'yes'].includes(stVal)) continue;
        }
        let name = '';
        if (fullNameIdx >= 0) name = cell(r, fullNameIdx);
        else if (firstNameIdx >= 0) name = [cell(r, firstNameIdx), cell(r, lastNameIdx)].filter(Boolean).join(' ');
        else name = cell(r, fallbackNameCol);
        if (!name) continue;

        const rawCls = cell(r, classIdx);
        const rawSec = cell(r, sectionIdx);
        const targetCls = rawCls ? resolveQpgExcelClassName(rawCls, rawSec, availableClasses) : activeCls;
        if (!byClass[targetCls]) byClass[targetCls] = [];
        const rawRoll = cell(r, rollIdx);
        const admNo = cell(r, admNoIdx);
        byClass[targetCls].push({
          id: admNo || undefined,
          studentId: admNo,
          admissionNumber: admNo,
          rollNo: rawRoll || String(byClass[targetCls].length + 1),
          name,
          firstName: cell(r, firstNameIdx),
          lastName: cell(r, lastNameIdx),
          section: rawSec || 'A',
          academicYear: cell(r, acadYrIdx),
          admissionDate: formatExcelDateDdMmYyyy(cell(r, admDateIdx)),
          admissionType: cell(r, admTypeIdx) || 'Regular',
          gender: cell(r, genderIdx),
          dob: formatExcelDateDdMmYyyy(cell(r, dobIdx)),
          bloodGroup: cell(r, bloodIdx),
          fatherName: cell(r, fatherNameIdx),
          fatherPhone: cell(r, fatherPhoneIdx),
          phone: cell(r, fatherPhoneIdx) || cell(r, emergIdx),
          motherName: cell(r, motherNameIdx),
          motherPhone: cell(r, motherPhoneIdx),
          emergencyContact: cell(r, emergIdx),
          address: cell(r, addrIdx),
          city: cell(r, cityIdx),
          state: cell(r, stateIdx),
          pinCode: cell(r, pinIdx),
          transportMode: cell(r, transpIdx),
          satsNumber: cell(r, satsIdx),
          penNumber: cell(r, penIdx),
          udiseNumber: cell(r, udiseIdx),
          apaarId: cell(r, apaarIdx),
          status: cell(r, statusIdx) || 'active',
          selected: true
        });
        totalAdded++;
      }

      if (totalAdded === 0) {
        showStatus('No active student names found in the Excel file.', 'warning');
        return;
      }

      if (replaceOld) {
        // Remove all old stored students across classes
        Object.keys(localStorage).forEach(k => {
          if (k.startsWith('qpg_students_')) localStorage.removeItem(k);
        });
        if (exData) exData.classStudentsMap = {};
        if (typeof compData !== 'undefined' && compData) compData.classStudents = {};
      }

      const classEntries = Object.entries(byClass);
      for (const [clsName, list] of classEntries) {
        const clsKey = clsName.trim().toLowerCase();
        const existingList = (!replaceOld && exData && exData.classStudentsMap && Array.isArray(exData.classStudentsMap[clsKey]))
          ? [...exData.classStudentsMap[clsKey]]
          : [];
        const mergedMap = [...existingList];
        list.forEach(item => {
          const matchIdx = mergedMap.findIndex(ex =>
            (item.admissionNumber && (ex.admissionNumber === item.admissionNumber || ex.studentId === item.admissionNumber)) ||
            (item.rollNo && ex.rollNo === item.rollNo)
          );
          if (matchIdx >= 0) mergedMap[matchIdx] = { ...mergedMap[matchIdx], ...item };
          else mergedMap.push(item);
        });
        const merged = mergedMap.map((s, idx) => ({
          ...s,
          rollNo: String(s.rollNo || (idx + 1)).trim(),
          name: String(s.name || '').trim()
        })).filter(s => s.name);

        try { localStorage.setItem(`qpg_students_${clsKey}`, JSON.stringify(merged)); } catch (e) {}
        if (exData) {
          if (!exData.classStudentsMap) exData.classStudentsMap = {};
          exData.classStudentsMap[clsKey] = merged;
        }
        if (typeof compData !== 'undefined' && compData) {
          if (!compData.classStudents) compData.classStudents = {};
          compData.classStudents[clsName] = merged;
        }
        await apiCall('/api/examination/generator/students', 'POST', { className: clsName, students: merged }).catch(() => {});
      }

      onQpgStudentsClassChange();
      if (typeof renderCompEntryStudentsTable === 'function') renderCompEntryStudentsTable();
      showStatus(`Imported ${totalAdded} student(s) across ${classEntries.length} class(es)!`, 'success');
    } catch (err) {
      showStatus('Failed to read Excel file: ' + (err.message || 'Invalid file'), 'error');
    } finally {
      input.value = '';
    }
  };
  reader.readAsArrayBuffer(file);
}

async function runQpgAiGrammarCheck() {
  if (qpgIsReadOnly()) {
    showStatus('View-only mode: Only the assigned subject teacher can edit this paper.', 'error');
    return;
  }
  readQpgMetaInputs();
  if (!qpgPaper.sections || qpgPaper.sections.length === 0) {
    showStatus('Please add at least one section with questions first.', 'warning');
    return;
  }
  const btn = document.getElementById('qpgGrammarBtn');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Checking Grammar...';
  }
  try {
    const res = await apiCall('/api/examination/generator/grammar', 'POST', {
      instructions: qpgPaper.instructions || '',
      subject: qpgPaper.subject || '',
      className: qpgPaper.className || '',
      sections: qpgPaper.sections
    });
    if (res && res.status === 'success') {
      if (res.instructions) qpgPaper.instructions = res.instructions;
      (res.sections || []).forEach(fixSec => {
        const targetSec = qpgPaper.sections[fixSec.sIdx];
        if (!targetSec) return;
        if (fixSec.heading) targetSec.heading = fixSec.heading;
        if (fixSec.passage !== undefined && targetSec.passage) targetSec.passage = fixSec.passage;
        (fixSec.questions || []).forEach(fixQ => {
          const targetQ = targetSec.questions && targetSec.questions[fixQ.qIdx];
          if (!targetQ) return;
          if (fixQ.text !== undefined) targetQ.text = fixQ.text;
          if (Array.isArray(fixQ.subQuestions) && Array.isArray(targetQ.subQuestions)) {
            fixQ.subQuestions.forEach((sqTxt, i) => {
              if (targetQ.subQuestions[i] && sqTxt) targetQ.subQuestions[i].text = sqTxt;
            });
          }
          if (Array.isArray(fixQ.options) && Array.isArray(targetQ.options)) {
            fixQ.options.forEach((optTxt, i) => {
              if (targetQ.options[i] && optTxt !== undefined) targetQ.options[i].text = optTxt;
            });
          }
          if (Array.isArray(fixQ.pairs) && Array.isArray(targetQ.pairs)) {
            fixQ.pairs.forEach((p, i) => {
              if (targetQ.pairs[i]) {
                if (p.leftText !== undefined) targetQ.pairs[i].leftText = p.leftText;
                if (p.rightText !== undefined) targetQ.pairs[i].rightText = p.rightText;
              }
            });
          }
        });
      });
      syncQpgMetaInputs();
      renderQpgSections();
      scheduleQpgPreviewRefresh();
      const cnt = Number(res.changesCount || 0);
      showStatus(cnt > 0 ? `AI Grammar Check fixed ${cnt} item(s)!` : 'AI Grammar Check complete — no issues found!', 'success');
    } else {
      showStatus((res && res.message) || 'AI grammar check failed.', 'error');
    }
  } catch (err) {
    showStatus('Grammar check error: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-spell-check"></i> AI Fix Grammar';
    }
  }
}

function printGeneratedQuestionPaper(skipMetaRead = false) {
  const { css, bodyHtml } = skipMetaRead
    ? buildQpgPaperContentHtml({ examName: qpgPaper.examName, className: qpgPaper.className, subject: qpgPaper.subject })
    : buildQpgPaperContentHtml();
  const printHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${qpgEscape(qpgPaper.className)} - ${qpgEscape(qpgPaper.subject)}</title>
    <link href="https://fonts.googleapis.com/css2?family=Anek+Kannada:wght@400;500;600;700;800&family=Poppins:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <style>
      @page { size: A4; margin: 0.8cm 1.2cm; }
      html, body { margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      ${css}
    </style>
  </head><body>${bodyHtml}</body></html>`;

  const oldFrame = document.getElementById('qpgHiddenPrintFrame');
  if (oldFrame) oldFrame.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'qpgHiddenPrintFrame';
  iframe.style.cssText = 'position:fixed;left:-9999px;top:0;width:210mm;height:297mm;border:0;opacity:0;pointer-events:none;';
  document.body.appendChild(iframe);

  let singlePrintDone = false;
  const doPrint = () => {
    if (singlePrintDone) return;
    singlePrintDone = true;
    const reqPages = Math.max(0, parseInt(qpgPaper.numPages, 10) || 0);
    setTimeout(() => {
      qpgFitPagesToA4(iDoc, reqPages);
      setTimeout(() => {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      }, 150);
    }, 150);
  };

  iframe.onload = doPrint;
  const iDoc = iframe.contentWindow.document;
  iDoc.open();
  iDoc.write(printHtml);
  iDoc.close();
  setTimeout(doPrint, 700);
}

function printQpgBlankWriteSheet() {
  const defPages = Math.max(1, parseInt(qpgPaper.numPages, 10) || 2);
  const rawPages = prompt('How many pages do you need for the Question Paper Format? (1 - 10)', String(defPages));
  if (rawPages === null) return;
  const pageCount = Math.min(10, Math.max(1, parseInt(rawPages, 10) || defPages));

  const examLogoSrc = qpgSavedExamLogoUrl || `${window.location.origin}/custom-exam-logo.png`;
  const photoLogoSrc = `${window.location.origin}/custom-photo-logo.png`;
  const publicLogoSrc = `${window.location.origin}/custom-logo.png`;
  const fallbackLogo = `${window.location.origin}/icon-192.png`;
  const logoSrc = qpgPaper.logoDataUrl || examLogoSrc || photoLogoSrc;

  const buildRowsHtml = (count) => Array.from({ length: count }).map(() => `
    <tr>
      <td class="col-mq"></td>
      <td class="col-sq"></td>
      <td class="col-q"></td>
    </tr>
  `).join('');

  const pagesHtml = Array.from({ length: pageCount }).map((_, pIdx) => {
    const isFirst = pIdx === 0;
    const isLast = pIdx === pageCount - 1;
    const rowCount = isFirst ? 22 : 36;
    return `
      <div class="page-frame" style="${!isLast ? 'page-break-after:always;break-after:page;' : ''}">
        ${isFirst ? `
          <div class="school-hdr">
            <img src="${logoSrc}" onerror="if(this.src!=='${publicLogoSrc}'&&!this.dataset.triedPub){this.dataset.triedPub='1';this.src='${publicLogoSrc}';}else{this.onerror=null;this.src='${fallbackLogo}';}" alt="School Logo">
          </div>
          <div class="meta-block">
            <div class="meta-exam">
              <strong>Exam Name:</strong>
              <span class="meta-line"></span>
            </div>
            <table class="meta-tbl">
              <tr>
                <td style="width:14%;">Subject</td>
                <td style="width:30%;">: <span class="meta-val"></span></td>
                <td style="width:20%;">Sbj. Teacher name</td>
                <td style="width:36%;">: <span class="meta-val"></span></td>
              </tr>
              <tr>
                <td>Class</td>
                <td>: <span class="meta-val"></span></td>
                <td>Cls. Teacher name</td>
                <td>: <span class="meta-val"></span></td>
              </tr>
              <tr>
                <td>Submitted Date</td>
                <td>: <span class="meta-val"></span></td>
                <td colspan="2" class="signs-cell">
                  <div class="signs-row">
                    <span>ST Sign.</span>
                    <span>Cl. Sign</span>
                    <span>Dept. of Examination</span>
                  </div>
                </td>
              </tr>
            </table>
          </div>
          <div class="guide-bar">
            <div class="guide-title">Guidelines for Teachers (How to Write for Best AI Scan):</div>
            <div><strong>1. Header:</strong> Write Exam Name, Subject, Class, Teacher Names &amp; Submitted Date clearly in the blank lines above.</div>
            <div><strong>2. MQ (Main Question):</strong> Write <strong>I., II., III.</strong> in MQ and the section heading in Questions (e.g. <em>Choose the correct answer</em>, <em>Fill in the blanks</em>, <em>Match the following</em>, <em>Answer the following</em>).</div>
            <div><strong>3. SQ (Sub-Question):</strong> Write <strong>1., 2., 3.</strong> in SQ for each question. For sub-parts under a question, write <strong>a), b)</strong> or <strong>i), ii)</strong>.</div>
            <div><strong>4. Options &amp; Blanks:</strong> For MCQ write <strong>(a) ... (b) ... (c) ... (d) ...</strong> &nbsp;|&nbsp; For Blanks use <strong>_</strong> (1cm), <strong>__</strong> (2cm), <strong>___</strong> (3cm) &nbsp;|&nbsp; For Match write <strong>Left - Right</strong>.</div>
            <div><strong>5. Maths &amp; Scan:</strong> Write fractions as <strong>3/4</strong>, squares as <strong>5^2</strong>, roots as <strong>&radic;25</strong>, geometry as <strong>&ang;ABC, &triangle;ABC</strong>. Take a clear photo and upload in <strong>AI Scan Handwriting</strong>.</div>
          </div>
        ` : ''}
        <div class="tbl-wrap">
          <table class="write-tbl">
            <thead>
              <tr>
                <th class="col-mq">MQ</th>
                <th class="col-sq">SQ</th>
                <th class="col-q">Questions.</th>
              </tr>
            </thead>
            <tbody>
              ${buildRowsHtml(rowCount)}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }).join('');

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
    <title>Blank Question Paper Format</title>
    <style>
      @page { size: A4; margin: 0.7cm 1cm; }
      * { box-sizing: border-box; }
      body { margin: 0; font-family: Cambria, 'Times New Roman', serif; color: #000; font-size: 10.5pt; }
      .page-frame { border: 2px solid #000; outline: 1px solid #000; outline-offset: -4px; padding: 6px 8px; height: 277mm; display: flex; flex-direction: column; overflow: hidden; }
      .school-hdr { text-align: center; padding-bottom: 2px; }
      .school-hdr img { width: 18.5cm; height: 1.8cm; max-width: 100%; object-fit: contain; display: block; margin: 0 auto; }
      .meta-block { padding: 2px 6px 4px; border-bottom: 1.4px solid #000; }
      .meta-exam { display: flex; align-items: flex-end; gap: 6px; font-size: 11pt; margin-bottom: 4px; }
      .meta-line { flex: 1; border-bottom: 1px solid #334155; min-height: 17px; padding-left: 4px; }
      .meta-tbl { width: 100%; border-collapse: collapse; font-size: 10pt; }
      .meta-tbl td { padding: 2px 3px; vertical-align: bottom; white-space: nowrap; }
      .meta-val { display: inline-block; min-width: 85%; border-bottom: 1px solid #475569; font-weight: 700; min-height: 15px; padding-left: 3px; }
      .signs-cell { padding-top: 12px !important; }
      .signs-row { display: flex; justify-content: space-between; padding: 0 6px; font-size: 8.5pt; font-weight: 700; }
      .signs-row span { border-top: 1px solid #000; padding-top: 2px; min-width: 72px; text-align: center; }
      .guide-bar { background: #f8fafc; border-bottom: 1.2px solid #000; padding: 4px 8px; font-size: 7.8pt; line-height: 1.32; color: #0f172a; }
      .guide-title { font-weight: 700; text-decoration: underline; margin-bottom: 2px; font-size: 8.2pt; }
      .tbl-wrap { flex: 1; display: flex; flex-direction: column; min-height: 0; }
      .write-tbl { width: 100%; height: 100%; border-collapse: collapse; table-layout: fixed; }
      .write-tbl th { border-bottom: 1.4px solid #000; border-right: 1.2px solid #000; padding: 3px 4px; font-size: 10.5pt; font-weight: 700; text-align: center; height: 24px; }
      .write-tbl th:last-child { border-right: none; }
      .write-tbl td { border-bottom: 1px solid #94a3b8; border-right: 1.2px solid #000; padding: 0; }
      .write-tbl td:last-child { border-right: none; }
      .write-tbl tr:last-child td { border-bottom: none; }
      .col-mq { width: 34px; }
      .col-sq { width: 34px; }
      .col-q { width: auto; }
    </style>
  </head><body>${pagesHtml}</body></html>`;

  const oldFrame = document.getElementById('qpgHiddenPrintFrame');
  if (oldFrame) oldFrame.remove();
  const iframe = document.createElement('iframe');
  iframe.id = 'qpgHiddenPrintFrame';
  iframe.style.cssText = 'position:fixed;left:-9999px;top:0;width:210mm;height:297mm;border:0;opacity:0;pointer-events:none;';
  document.body.appendChild(iframe);
  const iDoc = iframe.contentWindow.document;
  iDoc.open();
  iDoc.write(html);
  iDoc.close();
  iframe.onload = () => {
    setTimeout(() => {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    }, 250);
  };
}

async function downloadGeneratedQuestionPaperDocx() {
  readQpgMetaInputs();
  const btn = document.getElementById('qpgDocxBtn');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Building .docx...';
  }
  try {
    const res = await fetch('/api/examination/generator/docx', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(qpgPaper)
    });
    if (!res.ok) {
      throw new Error('Server returned ' + res.status);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = `${qpgPaper.className || 'Class'}_${qpgPaper.subject || 'Subject'}_${qpgPaper.examName || 'Exam'}`
      .replace(/[^a-zA-Z0-9_-]/g, '_');
    a.href = url;
    a.download = `${safeName}.docx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    showStatus('Downloaded Word (.docx) Question Paper!', 'success');
  } catch (err) {
    showStatus('Could not download .docx: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-file-word"></i> Download .docx';
    }
  }
}

function qpgIsGeneratorVisible() {
  const exTab = document.getElementById('examinationTab');
  const genView = document.getElementById('exViewGenerator');
  return !!(exTab && exTab.classList.contains('active') && genView && genView.style.display !== 'none');
}

function qpgIsTypingElement(el) {
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

function qpgFindPasteTarget() {
  if (qpgSelectedImgTarget) return qpgSelectedImgTarget;
  const secs = qpgPaper.sections || [];
  for (let s = 0; s < secs.length; s++) {
    const qs = secs[s].questions || [];
    for (let q = 0; q < qs.length; q++) {
      if ((secs[s].mode === 'fullpageimage' || secs[s].mode === 'drawdiagram') && (!qs[q].image || !qs[q].image.dataUrl)) {
        return { secIdx: s, qIdx: q };
      }
    }
  }
  for (let s = 0; s < secs.length; s++) {
    const qs = secs[s].questions || [];
    for (let q = 0; q < qs.length; q++) {
      if (!qs[q].image || !qs[q].image.dataUrl) {
        return { secIdx: s, qIdx: q };
      }
    }
  }
  if (secs.length > 0 && secs[0].questions && secs[0].questions.length > 0) {
    return { secIdx: 0, qIdx: 0 };
  }
  return null;
}

function qpgApplyPastedImageDataUrl(dataUrl, preset = null) {
  let target = qpgFindPasteTarget();
  if (!target) {
    if (!qpgPaper.sections || qpgPaper.sections.length === 0) {
      qpgPaper.sections = [{
        heading: 'Observe the picture and answer the following:',
        qType: 'Full Page Image / Worksheet',
        mode: 'fullpageimage',
        questions: [{ text: '', marks: 5, image: null, subQuestions: [], options: [], pairs: [] }]
      }];
    }
    target = { secIdx: 0, qIdx: 0 };
  }
  const ref = qpgGetImageObjRef(target);
  if (!ref) return;
  const sec = qpgPaper.sections[target.secIdx];
  const q = sec && sec.questions[target.qIdx];

  const probe = new Image();
  probe.onload = () => {
    qpgPushUndoState();
    let wCm = preset && preset.widthCm ? Number(preset.widthCm) : (sec && sec.mode === 'fullpageimage' ? 14 : 5);
    let hCm = preset && preset.heightCm ? Number(preset.heightCm) : (sec && sec.mode === 'fullpageimage' ? 16 : 4);
    if (!preset && probe.naturalWidth > 0 && probe.naturalHeight > 0) {
      const aspect = probe.naturalWidth / probe.naturalHeight;
      if (sec && sec.mode === 'fullpageimage') {
        hCm = 14;
        wCm = Math.round(Math.min(16, Math.max(4, hCm * aspect)) * 10) / 10;
      } else {
        hCm = 4;
        wCm = Math.round(Math.min(14, Math.max(2, hCm * aspect)) * 10) / 10;
      }
    }
    ref.parent[ref.key] = {
      dataUrl,
      widthCm: wCm,
      heightCm: hCm,
      rotateDeg: preset && preset.rotateDeg ? Number(preset.rotateDeg) : 0
    };
    if (q && sec && (sec.mode === 'fullpageimage' || sec.mode === 'drawdiagram')) {
      if (q.imgX == null) q.imgX = 0;
      if (q.imgY == null) q.imgY = 0;
    }
    qpgSelectedImgTarget = target;
    renderQpgSections();
    scheduleQpgPreviewRefresh();
    if (typeof showCopyNotification === 'function') showCopyNotification('Image pasted! (Ctrl+Z to undo)');
  };
  probe.src = dataUrl;
}

if (!window._qpgShortcutsWired) {
  window._qpgShortcutsWired = true;

  document.addEventListener('keydown', (e) => {
    if (!qpgIsGeneratorVisible()) return;
    const isCtrl = e.ctrlKey || e.metaKey;
    const typing = qpgIsTypingElement(document.activeElement);

    // Ctrl+Z -> Undo
    if (isCtrl && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing) {
      e.preventDefault();
      qpgUndoLastAction();
      return;
    }

    // Delete / Backspace -> Delete selected image
    if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && qpgSelectedImgTarget) {
      e.preventDefault();
      qpgRemoveImage(qpgSelectedImgTarget);
      if (typeof showCopyNotification === 'function') showCopyNotification('Image deleted (Ctrl+Z to undo)');
      return;
    }

    // Ctrl+C -> Copy selected image
    if (isCtrl && e.key.toLowerCase() === 'c' && !typing && qpgSelectedImgTarget) {
      const ref = qpgGetImageObjRef(qpgSelectedImgTarget);
      const imgObj = ref && ref.parent[ref.key];
      if (imgObj && imgObj.dataUrl) {
        e.preventDefault();
        qpgImageClipboard = {
          dataUrl: imgObj.dataUrl,
          widthCm: imgObj.widthCm,
          heightCm: imgObj.heightCm,
          rotateDeg: imgObj.rotateDeg || 0
        };
        if (navigator.clipboard && window.ClipboardItem) {
          fetch(imgObj.dataUrl)
            .then(r => r.blob())
            .then(blob => navigator.clipboard.write([new ClipboardItem({ [blob.type || 'image/png']: blob })]))
            .catch(() => {});
        }
        if (typeof showCopyNotification === 'function') showCopyNotification('Image copied! Press Ctrl+V to paste');
      }
      return;
    }

    // Ctrl+V -> Fallback paste from internal clipboard if browser paste event doesn't carry OS image
    if (isCtrl && e.key.toLowerCase() === 'v' && !typing && qpgImageClipboard) {
      // Allow native paste event to check OS clipboard first; if none handled, paste internal clipboard
      window._qpgPendingInternalPasteTimer = setTimeout(() => {
        if (qpgImageClipboard) {
          qpgApplyPastedImageDataUrl(qpgImageClipboard.dataUrl, qpgImageClipboard);
        }
      }, 60);
    }
  });

  document.addEventListener('paste', (e) => {
    if (!qpgIsGeneratorVisible()) return;
    const items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
    const imgItem = items.find(it => it.type && it.type.startsWith('image/'));
    if (imgItem) {
      e.preventDefault();
      if (window._qpgPendingInternalPasteTimer) {
        clearTimeout(window._qpgPendingInternalPasteTimer);
        window._qpgPendingInternalPasteTimer = null;
      }
      const file = imgItem.getAsFile();
      if (file) {
        const reader = new FileReader();
        reader.onload = (ev) => {
          if (ev.target && ev.target.result) {
            qpgApplyPastedImageDataUrl(ev.target.result, null);
          }
        };
        reader.readAsDataURL(file);
      }
      return;
    }
    if (!qpgIsTypingElement(document.activeElement) && qpgImageClipboard) {
      e.preventDefault();
      if (window._qpgPendingInternalPasteTimer) {
        clearTimeout(window._qpgPendingInternalPasteTimer);
        window._qpgPendingInternalPasteTimer = null;
      }
      qpgApplyPastedImageDataUrl(qpgImageClipboard.dataUrl, qpgImageClipboard);
    }
  });
}

/* ==========================================================================
   MATHS AI WORKSHEET GENERATOR
   ========================================================================== */
let qpgMathsAiGeneratedData = null;

function populateQpgMathsTargetSelect(preselectVal = 'new') {
  const sel = document.getElementById('qpgMathsTargetSec');
  if (!sel) return;
  let opts = '<option value="new">Add as New Section(s)</option>';
  (qpgPaper.sections || []).forEach((sec, idx) => {
    const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][idx] || `${idx + 1}`;
    const label = String(sec.heading || sec.questionType || 'Section').slice(0, 38);
    opts += `<option value="${idx}">Add into Section ${roman}: ${qpgEscape(label)}</option>`;
  });
  opts += '<option value="replace">Replace Current Paper</option>';
  sel.innerHTML = opts;
  sel.value = String(preselectVal ?? 'new');
}

function openQpgMathsAiModal(preselectTarget = 'new') {
  if (qpgIsReadOnly()) return;
  qpgMathsAiGeneratedData = null;
  const modal = document.getElementById('qpgMathsAiModal');
  if (!modal) return;
  const clsInp = document.getElementById('qpgMathsClass');
  const dl = document.getElementById('qpgMathsClassList');
  if (dl && exData && Array.isArray(exData.classes)) {
    dl.innerHTML = exData.classes.map(c => `<option value="${qpgEscape(c)}"></option>`).join('');
  }
  const activeCls = (document.getElementById('qpgClassName') || {}).value || qpgPaper.className || '';
  if (clsInp && activeCls) clsInp.value = activeCls;
  populateQpgMathsTargetSelect(preselectTarget);
  const statusEl = document.getElementById('qpgMathsStatus');
  if (statusEl) statusEl.style.display = 'none';
  const prevWrap = document.getElementById('qpgMathsPreviewWrap');
  if (prevWrap) prevWrap.style.display = 'none';
  const applyBtn = document.getElementById('qpgMathsApplyBtn');
  if (applyBtn) applyBtn.disabled = true;
  if (typeof updateQpgMathsFullPageCount === 'function') updateQpgMathsFullPageCount();
  modal.style.display = 'flex';
}

function openQpgMathsAiForSection(secIdx) {
  openQpgMathsAiModal(String(secIdx));
  const sec = (qpgPaper.sections || [])[secIdx];
  if (!sec) return;
  const allChk = document.querySelectorAll('#qpgMathsFormatsGrid input[type=checkbox]');
  allChk.forEach(c => { c.checked = false; });
  const m = sec.mode;
  const qt = String(sec.questionType || '').toLowerCase();
  const check = (id) => { const el = document.getElementById(id); if (el) el.checked = true; };
  if (m === 'pictures') check('qpgMathsFmtPictures');
  else if (m === 'mcq') check('qpgMathsFmtMcq');
  else if (m === 'mathcompare') check('qpgMathsFmtCompare');
  else if (m === 'mathorder') check('qpgMathsFmtOrder');
  else if (m === 'mathnumberline') check('qpgMathsFmtNumberLine');
  else if (m === 'mathabacus') check('qpgMathsFmtAbacus');
  else if (m === 'mathbetween') check('qpgMathsFmtBetween');
  else if (m === 'mathmissing') check('qpgMathsFmtMissing');
  else if (m === 'mathexpand') check('qpgMathsFmtExpand');
  else if (m === 'mathtables') check('qpgMathsFmtTables');
  else if (m === 'wordgrid' && qt.includes('number name')) check('qpgMathsFmtNumNames');
  else if (m === 'mathlongdiv' || qt.includes('div')) check('qpgMathsFmtDiv');
  else if (qt.includes('sub')) check('qpgMathsFmtSub');
  else if (qt.includes('mul')) check('qpgMathsFmtMul');
  else if (m === 'mathvertical' || m === 'mathhorizontal' || qt.includes('add')) check('qpgMathsFmtAdd');
  else if (qt.includes('fill')) check('qpgMathsFmtFill');
  else check('qpgMathsFmtWord');
}

function closeQpgMathsAiModal() {
  const modal = document.getElementById('qpgMathsAiModal');
  if (modal) modal.style.display = 'none';
}

function setQpgMathsTopic(topicText) {
  const el = document.getElementById('qpgMathsTopic');
  if (el) el.value = topicText;
  const tl = String(topicText || '').toLowerCase();
  const setChk = (id, val) => { const c = document.getElementById(id); if (c) c.checked = !!val; };
  document.querySelectorAll('#qpgMathsFormatsGrid input[type=checkbox]').forEach(c => { c.checked = false; });
  if (tl.includes('addition')) {
    setChk('qpgMathsFmtAdd', true);
    setChk('qpgMathsFmtFill', true);
    setChk('qpgMathsFmtWord', true);
    setChk('qpgMathsFmtPictures', true);
  } else if (tl.includes('subtraction')) {
    setChk('qpgMathsFmtSub', true);
    setChk('qpgMathsFmtFill', true);
    setChk('qpgMathsFmtWord', true);
    setChk('qpgMathsFmtPictures', true);
  } else if (tl.includes('multiplication')) {
    setChk('qpgMathsFmtMul', true);
    setChk('qpgMathsFmtTables', true);
    setChk('qpgMathsFmtFill', true);
    setChk('qpgMathsFmtWord', true);
  } else if (tl.includes('division')) {
    setChk('qpgMathsFmtDiv', true);
    setChk('qpgMathsFmtFill', true);
    setChk('qpgMathsFmtMcq', true);
    setChk('qpgMathsFmtWord', true);
  } else if (tl.includes('fraction')) {
    setChk('qpgMathsFmtPictures', true);
    setChk('qpgMathsFmtFill', true);
    setChk('qpgMathsFmtMcq', true);
    setChk('qpgMathsFmtWord', true);
  } else if (tl.includes('time') || tl.includes('money')) {
    setChk('qpgMathsFmtPictures', true);
    setChk('qpgMathsFmtFill', true);
    setChk('qpgMathsFmtMcq', true);
    setChk('qpgMathsFmtWord', true);
  } else if (tl.includes('place value')) {
    setChk('qpgMathsFmtCompare', true);
    setChk('qpgMathsFmtOrder', true);
    setChk('qpgMathsFmtAbacus', true);
    setChk('qpgMathsFmtExpand', true);
    setChk('qpgMathsFmtNumNames', true);
    setChk('qpgMathsFmtPictures', true);
  } else {
    setChk('qpgMathsFmtAdd', true);
    setChk('qpgMathsFmtSub', true);
    setChk('qpgMathsFmtCompare', true);
    setChk('qpgMathsFmtPictures', true);
    setChk('qpgMathsFmtFill', true);
    setChk('qpgMathsFmtMcq', true);
    setChk('qpgMathsFmtWord', true);
  }
  updateQpgMathsFullPageCount();
}

function updateQpgMathsFullPageCount() {
  const pageSel = document.getElementById('qpgMathsPageMode');
  const countInp = document.getElementById('qpgMathsCount');
  if (!pageSel || !countInp) return;
  const pages = parseInt(pageSel.value, 10) || 0;
  if (pages <= 0) return;

  const isVert = !!document.getElementById('qpgMathsStyleVertical')?.checked;
  const weights = [
    ['qpgMathsFmtAdd', isVert ? 18 : 22],
    ['qpgMathsFmtSub', isVert ? 18 : 22],
    ['qpgMathsFmtMul', isVert ? 18 : 22],
    ['qpgMathsFmtDiv', 16],
    ['qpgMathsFmtCompare', 24],
    ['qpgMathsFmtCircle', 20],
    ['qpgMathsFmtOrder', 16],
    ['qpgMathsFmtNumberLine', 14],
    ['qpgMathsFmtAbacus', 16],
    ['qpgMathsFmtBetween', 24],
    ['qpgMathsFmtMissing', 22],
    ['qpgMathsFmtExpand', 20],
    ['qpgMathsFmtNumNames', 20],
    ['qpgMathsFmtNumWords', 16],
    ['qpgMathsFmtTables', 8],
    ['qpgMathsFmtPictures', 14],
    ['qpgMathsFmtFill', 12],
    ['qpgMathsFmtMcq', 12],
    ['qpgMathsFmtWord', 10]
  ];
  const selectedCaps = weights
    .filter(([id]) => document.getElementById(id)?.checked)
    .map(([, cap]) => cap);
  const basePage1Cap = selectedCaps.length > 0
    ? Math.round(selectedCaps.reduce((s, c) => s + c, 0) / selectedCaps.length)
    : 18;
  const extraPagesCap = Math.round(basePage1Cap * 1.25) * Math.max(0, pages - 1);
  countInp.value = Math.max(4, Math.min(500, basePage1Cap + extraPagesCap));
}

function applyQpgMathsPreset(preset) {
  const tlEl = document.getElementById('qpgMathsThinkingLevel');
  const diffEl = document.getElementById('qpgMathsDifficulty');
  const hotsEl = document.getElementById('qpgMathsIncludeHots');
  const vertEl = document.getElementById('qpgMathsStyleVertical');
  const horizEl = document.getElementById('qpgMathsStyleHorizontal');
  const setChk = (id, val) => { const c = document.getElementById(id); if (c) c.checked = !!val; };
  document.querySelectorAll('#qpgMathsFormatsGrid input[type=checkbox]').forEach(c => { c.checked = false; });

  if (preset === 'foundational') {
    if (tlEl) tlEl.value = 'Foundational (Remember & Understand)';
    if (diffEl) diffEl.value = 'Easy';
    if (hotsEl) hotsEl.checked = false;
    if (vertEl) vertEl.checked = true;
    if (horizEl) horizEl.checked = false;
    ['qpgMathsFmtAdd', 'qpgMathsFmtSub', 'qpgMathsFmtCompare', 'qpgMathsFmtBetween', 'qpgMathsFmtMissing', 'qpgMathsFmtPictures'].forEach(id => setChk(id, true));
  } else if (preset === 'mental') {
    if (tlEl) tlEl.value = 'Application (Apply & Solve)';
    if (diffEl) diffEl.value = 'Medium';
    if (hotsEl) hotsEl.checked = false;
    if (vertEl) vertEl.checked = false;
    if (horizEl) horizEl.checked = true;
    ['qpgMathsFmtAdd', 'qpgMathsFmtSub', 'qpgMathsFmtMul', 'qpgMathsFmtDiv', 'qpgMathsFmtCompare', 'qpgMathsFmtMissing', 'qpgMathsFmtFill'].forEach(id => setChk(id, true));
  } else if (preset === 'visual') {
    if (tlEl) tlEl.value = 'Foundational (Remember & Understand)';
    if (diffEl) diffEl.value = 'Medium';
    if (hotsEl) hotsEl.checked = false;
    ['qpgMathsFmtPictures', 'qpgMathsFmtNumberLine', 'qpgMathsFmtAbacus', 'qpgMathsFmtCompare'].forEach(id => setChk(id, true));
  } else if (preset === 'hots') {
    if (tlEl) tlEl.value = 'Analytical / HOTS (Think & Reason)';
    if (diffEl) diffEl.value = 'Challenging';
    if (hotsEl) hotsEl.checked = true;
    if (vertEl) vertEl.checked = true;
    if (horizEl) horizEl.checked = true;
    ['qpgMathsFmtMul', 'qpgMathsFmtDiv', 'qpgMathsFmtOrder', 'qpgMathsFmtExpand', 'qpgMathsFmtFill', 'qpgMathsFmtMcq', 'qpgMathsFmtWord', 'qpgMathsFmtPictures'].forEach(id => setChk(id, true));
  } else {
    // exam mix
    if (tlEl) tlEl.value = 'Application (Apply & Solve)';
    if (diffEl) diffEl.value = 'Medium';
    if (hotsEl) hotsEl.checked = false;
    if (vertEl) vertEl.checked = true;
    if (horizEl) horizEl.checked = true;
    ['qpgMathsFmtAdd', 'qpgMathsFmtSub', 'qpgMathsFmtMul', 'qpgMathsFmtCompare', 'qpgMathsFmtOrder', 'qpgMathsFmtFill', 'qpgMathsFmtMcq', 'qpgMathsFmtWord'].forEach(id => setChk(id, true));
  }
  updateQpgMathsFullPageCount();
}

function copyQpgMathsAnswerKey() {
  if (!qpgMathsAiGeneratedData || !Array.isArray(qpgMathsAiGeneratedData.answerKey) || qpgMathsAiGeneratedData.answerKey.length === 0) return;
  const text = qpgMathsAiGeneratedData.answerKey.join('\n');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => {
      if (typeof showCopyNotification === 'function') showCopyNotification('Answer Key copied to clipboard!');
    }).catch(() => {});
  }
}

async function runQpgMathsAiGenerate() {
  const runBtn = document.getElementById('qpgMathsRunBtn');
  const applyBtn = document.getElementById('qpgMathsApplyBtn');
  const statusEl = document.getElementById('qpgMathsStatus');
  const prevWrap = document.getElementById('qpgMathsPreviewWrap');
  const summaryEl = document.getElementById('qpgMathsPreviewSummary');
  const keyEl = document.getElementById('qpgMathsAnswerKeyBox');

  const className = (document.getElementById('qpgMathsClass') || {}).value || '';
  const thinkingLevel = (document.getElementById('qpgMathsThinkingLevel') || {}).value || 'Application';
  const difficulty = (document.getElementById('qpgMathsDifficulty') || {}).value || 'Medium';
  const count = Number((document.getElementById('qpgMathsCount') || {}).value || 12);
  const topic = (document.getElementById('qpgMathsTopic') || {}).value || 'Mixed Practice';

  const formats = [];
  if (document.getElementById('qpgMathsFmtAdd')?.checked) formats.push('add');
  if (document.getElementById('qpgMathsFmtSub')?.checked) formats.push('sub');
  if (document.getElementById('qpgMathsFmtMul')?.checked) formats.push('mul');
  if (document.getElementById('qpgMathsFmtDiv')?.checked) formats.push('div');
  const sumStyles = [];
  if (document.getElementById('qpgMathsStyleVertical')?.checked) sumStyles.push('vertical');
  if (document.getElementById('qpgMathsStyleHorizontal')?.checked) sumStyles.push('horizontal');
  if (sumStyles.length === 0) sumStyles.push('vertical');
  if (document.getElementById('qpgMathsFmtCompare')?.checked) formats.push('compare');
  if (document.getElementById('qpgMathsFmtCircle')?.checked) formats.push('circle');
  if (document.getElementById('qpgMathsFmtOrder')?.checked) formats.push('order');
  if (document.getElementById('qpgMathsFmtNumberLine')?.checked) formats.push('numberline');
  if (document.getElementById('qpgMathsFmtAbacus')?.checked) formats.push('abacus');
  if (document.getElementById('qpgMathsFmtBetween')?.checked) formats.push('between');
  if (document.getElementById('qpgMathsFmtMissing')?.checked) formats.push('missing');
  if (document.getElementById('qpgMathsFmtExpand')?.checked) formats.push('expand');
  if (document.getElementById('qpgMathsFmtNumNames')?.checked) formats.push('numnames');
  if (document.getElementById('qpgMathsFmtNumWords')?.checked) formats.push('numwords');
  if (document.getElementById('qpgMathsFmtTables')?.checked) formats.push('tables');
  if (document.getElementById('qpgMathsFmtPictures')?.checked) formats.push('pictures');
  if (document.getElementById('qpgMathsFmtFill')?.checked) formats.push('fill');
  if (document.getElementById('qpgMathsFmtMcq')?.checked) formats.push('mcq');
  if (document.getElementById('qpgMathsFmtWord')?.checked) formats.push('word');

  const customPrompt = (document.getElementById('qpgMathsCustomPrompt') || {}).value || '';
  const includeHots = !!document.getElementById('qpgMathsIncludeHots')?.checked;

  if (runBtn) {
    runBtn.disabled = true;
    runBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Generating Maths worksheet...';
  }
  if (applyBtn) applyBtn.disabled = true;
  if (statusEl) statusEl.style.display = 'none';

  try {
    const res = await apiCall('/api/examination/generator/maths-worksheet', 'POST', {
      className,
      topic,
      difficulty,
      thinkingLevel,
      count,
      formats,
      sumStyles,
      customPrompt,
      includeHots
    });
    if (!res || res.status !== 'success' || !Array.isArray(res.sections) || res.sections.length === 0) {
      throw new Error((res && res.message) || 'Could not generate worksheet.');
    }
    qpgMathsAiGeneratedData = res;
    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.style.background = '#ecfdf5';
      statusEl.style.color = '#065f46';
      statusEl.textContent = `Generated ${res.sections.length} section(s) (${res.source === 'gemini' ? 'Gemini AI' : 'Smart Maths Engine'}). Review below and click "Add to Worksheet".`;
    }
    if (prevWrap && summaryEl) {
      let html = `<strong>${qpgEscape(res.title || 'Maths Worksheet')}</strong>`;
      res.sections.forEach((sec, idx) => {
        const qs = Array.isArray(sec.questions) ? sec.questions : [];
        html += `<div style="margin-top:8px;"><strong>${idx + 1}. ${qpgEscape(sec.heading || sec.sectionType)}</strong> (${qs.length} Qs)</div><ul style="margin:4px 0 0 18px;">`;
        qs.slice(0, 6).forEach(q => {
          const thumb = (q.image && q.image.dataUrl)
            ? `<img src="${q.image.dataUrl}" alt="Picture" style="height:44px;vertical-align:middle;border-radius:4px;border:1px solid #cbd5e1;margin-right:6px;">`
            : '';
          html += `<li style="margin-bottom:4px;">${thumb}${qpgEscape(String(q.text || '').replace(/\n/g, ' '))}</li>`;
        });
        if (qs.length > 6) html += `<li><em>...and ${qs.length - 6} more</em></li>`;
        html += '</ul>';
      });
      summaryEl.innerHTML = html;
      if (keyEl && Array.isArray(res.answerKey) && res.answerKey.length > 0) {
        keyEl.style.display = 'block';
        keyEl.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;"><strong>Answer Key (Teacher Reference):</strong><button type="button" onclick="copyQpgMathsAnswerKey()" style="padding:3px 9px;border-radius:6px;border:1px solid #cbd5e1;background:#ffffff;color:#1e293b;font-size:0.72rem;font-weight:700;cursor:pointer;"><i class="fas fa-copy"></i> Copy Key</button></div><div>${res.answerKey.map(k => qpgEscape(k)).join(' &nbsp;|&nbsp; ')}</div>`;
      } else if (keyEl) {
        keyEl.style.display = 'none';
      }
      prevWrap.style.display = 'block';
    }
    if (applyBtn) applyBtn.disabled = false;
  } catch (err) {
    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.style.background = '#fef2f2';
      statusEl.style.color = '#991b1b';
      statusEl.textContent = err.message || 'Generation failed.';
    }
  } finally {
    if (runBtn) {
      runBtn.disabled = false;
      runBtn.innerHTML = '<i class="fas fa-magic"></i> Generate Maths Worksheet';
    }
  }
}

function qpgMapWorksheetQuestion(q, sec) {
  const mode = sec.mode;
  let leftText = String(q.leftText || '').trim();
  let rightText = String(q.rightText || '').trim();
  let text = String(q.text || '').trim();

  if (mode === 'mathcompare' && (!leftText || !rightText)) {
    const parts = text.split(/(?:\[\s*\]|_{2,}|[?<>=\u25a1]+)/).map(s => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      leftText = leftText || parts[0];
      rightText = rightText || parts[1];
    }
  } else if (mode === 'mathlongdiv' && !leftText && text.includes('÷')) {
    const parts = text.split('÷').map(s => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      text = parts[0];
      leftText = parts[1];
    }
  } else if (mode === 'mathvertical' && !text.includes('\n')) {
    const parts = text.split(/[+\-–×*]/).map(s => s.trim()).filter(Boolean);
    if (parts.length >= 2) text = parts.slice(0, 3).join('\n');
  } else if (mode === 'mathbetween' && (!leftText || !rightText)) {
    const parts = text.split(/[,_\s]+/).filter(Boolean);
    if (parts.length >= 2) {
      leftText = leftText || parts[0];
      rightText = rightText || parts[parts.length - 1];
    }
  }

  return {
    text,
    leftText,
    rightText,
    h: q.h !== undefined ? q.h : undefined,
    t: q.t !== undefined ? q.t : undefined,
    o: q.o !== undefined ? q.o : undefined,
    maxNum: q.maxNum !== undefined ? q.maxNum : undefined,
    marks: Number(q.marks) || Number(sec.marksEach) || 1,
    image: (q.image && q.image.dataUrl) ? q.image : null,
    subQuestions: [],
    options: mode === 'mcq'
      ? ((Array.isArray(q.options) && q.options.length > 0)
          ? q.options.map((o, i) => ({ label: o.label || String.fromCharCode(65 + i), text: String(o.text || '').trim(), image: null }))
          : [{ label: 'A', text: '', image: null }, { label: 'B', text: '', image: null }, { label: 'C', text: '', image: null }, { label: 'D', text: '', image: null }])
      : [],
    pairs: []
  };
}

function applyQpgMathsAiWorksheet() {
  if (!qpgMathsAiGeneratedData || !Array.isArray(qpgMathsAiGeneratedData.sections)) return;
  qpgPushUndoState();

  const targetSel = document.getElementById('qpgMathsTargetSec');
  const applyMode = targetSel ? targetSel.value : 'new';
  const targetSecIdx = /^\d+$/.test(applyMode) ? parseInt(applyMode, 10) : -1;

  if (applyMode === 'replace') {
    qpgPaper.sections = [];
  }
  if (qpgMathsAiGeneratedData.instructions && applyMode === 'replace') {
    qpgPaper.instructions = qpgMathsAiGeneratedData.instructions;
    const instEl = document.getElementById('qpgInstructions');
    if (instEl) instEl.value = qpgPaper.instructions;
  }

  let added = 0;
  qpgMathsAiGeneratedData.sections.forEach(sc => {
    const valid = (Array.isArray(sc.questions) ? sc.questions : []).filter(q =>
      String(q.text || '').trim() ||
      (String(q.leftText || '').trim() && String(q.rightText || '').trim()) ||
      q.h !== undefined || q.t !== undefined || q.o !== undefined ||
      (q.image && q.image.dataUrl)
    );
    if (valid.length === 0) return;

    if (targetSecIdx >= 0 && qpgPaper.sections[targetSecIdx]) {
      const targetSec = qpgPaper.sections[targetSecIdx];
      const hasContent = (item) => {
        if (!item) return false;
        if (String(item.text || '').trim() || String(item.leftText || '').trim() || String(item.rightText || '').trim()) return true;
        if (item.image && item.image.dataUrl) return true;
        if (item.h !== undefined || item.t !== undefined || item.o !== undefined) return true;
        if (Array.isArray(item.subQuestions) && item.subQuestions.some(sq => String((sq && sq.text) || '').trim())) return true;
        if (Array.isArray(item.options) && item.options.some(o => String((o && o.text) || '').trim())) return true;
        if (Array.isArray(item.pairs) && item.pairs.some(p => String((p && p.leftText) || '').trim() || String((p && p.rightText) || '').trim())) return true;
        return false;
      };
      targetSec.questions = (targetSec.questions || []).filter(hasContent);
      valid.forEach(q => {
        targetSec.questions.push(qpgMapWorksheetQuestion(q, targetSec));
        added++;
      });
    } else {
      const secType = sc.sectionType || 'Short Answer';
      const sec = qpgCreateSectionFromBlueprint(secType, valid.length, sc.marksEach || valid[0].marks || 1);
      if (sc.heading) sec.heading = sc.heading;
      if (sc.mathOp) sec.mathOp = sc.mathOp;
      sec.gridCols = Number(sc.gridCols) || ((sec.mode === 'inline-blank' || secType === 'Fill in the Blanks') ? 1 : 4);
      sec.questions = valid.map(q => qpgMapWorksheetQuestion(q, sec));
      qpgPaper.sections.push(sec);
      added += valid.length;
    }
  });

  const appendKey = !!document.getElementById('qpgMathsAppendAnswerKey')?.checked;
  if (appendKey && targetSecIdx < 0 && Array.isArray(qpgMathsAiGeneratedData.answerKey) && qpgMathsAiGeneratedData.answerKey.length > 0) {
    const keySec = qpgCreateSectionFromBlueprint('Short Answer', qpgMathsAiGeneratedData.answerKey.length, 0);
    keySec.heading = 'Answer Key (Teacher Reference):';
    keySec.gridCols = 2;
    keySec.marksEach = 0;
    keySec.questions = qpgMathsAiGeneratedData.answerKey.map(k => qpgMapWorksheetQuestion({ text: String(k), marks: 0 }, keySec));
    qpgPaper.sections.push(keySec);
  }

  if (added > 0) {
    const pageMode = parseInt((document.getElementById('qpgMathsPageMode') || {}).value || '0', 10) || 0;
    if (pageMode > 0 && targetSecIdx < 0) {
      const pSel = document.getElementById('qpgNumPages');
      if (pSel) pSel.value = String(pageMode);
      if (typeof changeQpgNumPages === 'function') {
        qpgPaper.numPages = pageMode;
      }
    }
    renderQpgSections();
    updateQpgTotalBadge();
    scheduleQpgPreviewRefresh();
    if (typeof showCopyNotification === 'function') {
      showCopyNotification(`Added ${added} Maths worksheet question(s)!`);
    }
  }
  closeQpgMathsAiModal();
}

/* ==========================================================================
   SEPARATE WORKSHEETS TAB (CLASS -> SUBJECT -> CREATE WORKSHEET)
   ========================================================================== */
let wsLastGeneratedData = null;

function initWorksheetsTab() {
  if (!exData) return;
  const clsSel = document.getElementById('wsClassName');
  if (!clsSel) return;
  const prevCls = clsSel.value;
  const classes = exData.classes || [];
  clsSel.innerHTML = '<option value="">Select Class</option>' +
    classes.map(c => `<option value="${qpgEscape(c)}">${qpgEscape(c)}</option>`).join('');
  if (prevCls && classes.includes(prevCls)) clsSel.value = prevCls;
  else if (classes.length > 0) clsSel.value = classes[0];
  populateWsSubjects();
}

function populateWsSubjects() {
  const clsSel = document.getElementById('wsClassName');
  const subSel = document.getElementById('wsSubject');
  if (!subSel || !exData) return;
  const selectedClass = clsSel ? clsSel.value : '';
  const clsKey = String(selectedClass || '').trim().toLowerCase();
  const mapSubs = (exData.classSubjectsMap && clsKey)
    ? (exData.classSubjectsMap[selectedClass] || exData.classSubjectsMap[clsKey] || null)
    : null;
  let classSubs = (Array.isArray(mapSubs) && mapSubs.length > 0)
    ? [...mapSubs]
    : [...(exData.subjects || [])];

  if (!exData.isAdmin && clsKey) {
    const editableOnly = classSubs.filter(s => qpgCanEditClassSubject(selectedClass, s));
    if (editableOnly.length > 0) classSubs = editableOnly;
  }

  const prev = subSel.value;
  subSel.innerHTML = '<option value="">Select Subject</option>' +
    classSubs.map(s => `<option value="${qpgEscape(s)}">${qpgEscape(s)}</option>`).join('');
  if (prev && classSubs.includes(prev)) subSel.value = prev;
  else if (classSubs.length > 0) subSel.value = classSubs[0];
  onWsSubjectChanged();
}

function onWsSubjectChanged() {
  const sub = ((document.getElementById('wsSubject') || {}).value || '').toLowerCase();
  const isMaths = sub.includes('math') || sub === 'arithmetic';
  const fmtWrap = document.getElementById('wsMathsFormatsWrap');
  const chipsWrap = document.getElementById('wsQuickTopicChips');
  if (fmtWrap) fmtWrap.style.display = isMaths ? 'block' : 'none';
  if (chipsWrap) chipsWrap.style.display = isMaths ? 'flex' : 'none';
}

async function createAiWorksheetFromTab() {
  const className = (document.getElementById('wsClassName') || {}).value || '';
  const subject = (document.getElementById('wsSubject') || {}).value || '';
  const difficulty = (document.getElementById('wsDifficulty') || {}).value || 'Medium';
  const count = Number((document.getElementById('wsCount') || {}).value || 12);
  const topic = (document.getElementById('wsTopic') || {}).value || 'Mixed Practice';
  const btn = document.getElementById('wsCreateBtn');
  const statusEl = document.getElementById('wsStatusText');
  const cardEl = document.getElementById('wsResultCard');
  const prevEl = document.getElementById('wsResultPreview');
  const keyEl = document.getElementById('wsResultAnswerKey');

  if (!className || !subject) {
    if (statusEl) { statusEl.style.color = '#dc2626'; statusEl.textContent = 'Please select Class and Subject first.'; }
    return;
  }

  const formats = [];
  if (document.getElementById('wsFmtVertical')?.checked) formats.push('vertical');
  if (document.getElementById('wsFmtDivision')?.checked) formats.push('division');
  if (document.getElementById('wsFmtCompare')?.checked) formats.push('compare');
  if (document.getElementById('wsFmtFill')?.checked) formats.push('fill');
  if (document.getElementById('wsFmtMcq')?.checked) formats.push('mcq');
  if (document.getElementById('wsFmtWord')?.checked) formats.push('word');

  const customPrompt = (document.getElementById('wsCustomPrompt') || {}).value || '';
  const includeHots = !!document.getElementById('wsIncludeHots')?.checked;

  if (btn) btn.disabled = true;
  if (statusEl) { statusEl.style.color = '#92400e'; statusEl.textContent = 'Creating worksheet...'; }

  try {
    const res = await apiCall('/api/examination/generator/worksheet', 'POST', {
      className,
      subject,
      topic,
      difficulty,
      count,
      formats,
      sumStyles,
      customPrompt,
      includeHots
    });
    if (!res || res.status !== 'success' || !Array.isArray(res.sections)) {
      throw new Error((res && res.message) || 'Could not create worksheet.');
    }
    wsLastGeneratedData = { ...res, className, subject };
    if (statusEl) { statusEl.style.color = '#166534'; statusEl.textContent = `Worksheet ready (${res.sections.length} section(s))!`; }
    if (cardEl && prevEl) {
      let html = `<div style="font-weight:800;font-size:0.95rem;margin-bottom:8px;">${qpgEscape(res.title || `${className} ${subject} Worksheet`)}</div>`;
      res.sections.forEach((sec, idx) => {
        const qs = Array.isArray(sec.questions) ? sec.questions : [];
        html += `<div style="margin-top:8px;"><strong>${idx + 1}. ${qpgEscape(sec.heading || sec.sectionType)}</strong> (${qs.length} Qs)</div><ol style="margin:4px 0 0 20px;">`;
        qs.slice(0, 8).forEach(q => {
          const line = (q.leftText && q.rightText)
            ? `${q.leftText} [ ] ${q.rightText}`
            : (q.leftText && sec.sectionType === 'Long Division'
                ? `${q.text} ÷ ${q.leftText}`
                : String(q.text || '').replace(/\n/g, ' '));
          html += `<li>${qpgEscape(line)}</li>`;
        });
        if (qs.length > 8) html += `<li><em>...and ${qs.length - 8} more</em></li>`;
        html += '</ol>';
      });
      prevEl.innerHTML = html;
      if (keyEl && Array.isArray(res.answerKey) && res.answerKey.length > 0) {
        keyEl.style.display = 'block';
        keyEl.innerHTML = `<strong>Answer Key:</strong> ${res.answerKey.map(k => qpgEscape(k)).join(' &nbsp;|&nbsp; ')}`;
      } else if (keyEl) {
        keyEl.style.display = 'none';
      }
      cardEl.style.display = 'block';
    }
  } catch (err) {
    if (statusEl) { statusEl.style.color = '#dc2626'; statusEl.textContent = err.message || 'Worksheet generation failed.'; }
  } finally {
    if (btn) btn.disabled = false;
  }
}

function openCreatedWorksheetInEditor() {
  if (!wsLastGeneratedData) return;
  const data = wsLastGeneratedData;
  if (typeof switchExaminationView === 'function') switchExaminationView('generator');

  const examSel = document.getElementById('qpgExamName');
  const clsSel = document.getElementById('qpgClassName');
  const subSel = document.getElementById('qpgSubject');
  if (examSel) examSel.value = 'Worksheet';
  if (clsSel && data.className) {
    clsSel.value = data.className;
    populateQpgSubjects(data.subject);
  }
  if (subSel && data.subject) subSel.value = data.subject;

  qpgPushUndoState();
  qpgPaper.examName = 'Worksheet';
  qpgPaper.className = data.className || '';
  qpgPaper.subject = data.subject || '';
  if (data.instructions) {
    qpgPaper.instructions = data.instructions;
    const instEl = document.getElementById('qpgInstructions');
    if (instEl) instEl.value = data.instructions;
  }
  qpgPaper.sections = [];
  (data.sections || []).forEach(sc => {
    const valid = (Array.isArray(sc.questions) ? sc.questions : []).filter(q =>
      String(q.text || '').trim() || (String(q.leftText || '').trim() && String(q.rightText || '').trim())
    );
    if (valid.length === 0) return;
    const sec = qpgCreateSectionFromBlueprint(sc.sectionType || 'Short Answer', valid.length, sc.marksEach || valid[0].marks || 1);
    if (sc.heading) sec.heading = sc.heading;
    if (sc.mathOp) sec.mathOp = sc.mathOp;
    sec.questions = valid.map(q => qpgMapWorksheetQuestion(q, sec));
    qpgPaper.sections.push(sec);
  });

  renderQpgSections();
  updateQpgTotalBadge();
  scheduleQpgPreviewRefresh();
}


/* ==========================================================================
   KIDS VISUAL PICTURE WORKSHEET BUILDER (TICK & CIRCLE A4 COLOR PDF)
   ========================================================================== */
function qpgTwemojiUrl(hex) {
  return `https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/${hex}.svg`;
}

const QPG_PIC_WS_PRESETS = {
  food: {
    title: 'FOOD WORKSHEET',
    sec1Heading: 'I. Tick the healthy food.',
    sec1Rows: [
      { items: [{ label: 'Apple', emoji: '🍎', hex: '1f34e' }, { label: 'Burger', emoji: '🍔', hex: '1f354' }, { label: 'Pizza', emoji: '🍕', hex: '1f355' }] },
      { items: [{ label: 'Chocolate', emoji: '🍫', hex: '1f36b' }, { label: 'Carrot', emoji: '🥕', hex: '1f955' }, { label: 'Chips', emoji: '🍟', hex: '1f35f' }] },
      { items: [{ label: 'French Fries', emoji: '🍟', hex: '1f35f' }, { label: 'Donut', emoji: '🍩', hex: '1f369' }, { label: 'Tomato', emoji: '🍅', hex: '1f345' }] }
    ],
    sec2Heading: 'II. Circle the following.',
    sec2Rows: [
      { prompt: 'Circle the fruit.', items: [{ label: 'Apple', emoji: '🍎', hex: '1f34e' }, { label: 'Eggs', emoji: '🥚', hex: '1f95a' }, { label: 'Cookies', emoji: '🍪', hex: '1f36a' }, { label: 'Peas', emoji: '🫛', hex: '1fadb' }] },
      { prompt: 'Circle the milk product.', items: [{ label: 'Orange', emoji: '🍊', hex: '1f34a' }, { label: 'Carrot', emoji: '🥕', hex: '1f955' }, { label: 'Milk', emoji: '🥛', hex: '1f95b' }, { label: 'Rice', emoji: '🍚', hex: '1f35a' }] },
      { prompt: 'Circle the meat product.', items: [{ label: 'Banana', emoji: '🍌', hex: '1f34c' }, { label: 'Fish', emoji: '🐟', hex: '1f41f' }, { label: 'Bread', emoji: '🍞', hex: '1f35e' }, { label: 'Potato', emoji: '🥔', hex: '1f954' }] }
    ]
  },
  animals: {
    title: 'ANIMALS & BIRDS WORKSHEET',
    sec1Heading: 'I. Tick the wild animals.',
    sec1Rows: [
      { items: [{ label: 'Lion', emoji: '🦁', hex: '1f981' }, { label: 'Cow', emoji: '🐄', hex: '1f404' }, { label: 'Dog', emoji: '🐕', hex: '1f415' }] },
      { items: [{ label: 'Cat', emoji: '🐈', hex: '1f408' }, { label: 'Elephant', emoji: '🐘', hex: '1f418' }, { label: 'Goat', emoji: '🐐', hex: '1f410' }] },
      { items: [{ label: 'Sheep', emoji: '🐑', hex: '1f411' }, { label: 'Rabbit', emoji: '🐇', hex: '1f407' }, { label: 'Tiger', emoji: '🐯', hex: '1f42f' }] }
    ],
    sec2Heading: 'II. Circle the following.',
    sec2Rows: [
      { prompt: 'Circle the bird.', items: [{ label: 'Parrot', emoji: '🦜', hex: '1f99c' }, { label: 'Horse', emoji: '🐎', hex: '1f40e' }, { label: 'Frog', emoji: '🐸', hex: '1f438' }, { label: 'Ant', emoji: '🐜', hex: '1f41c' }] },
      { prompt: 'Circle the water animal.', items: [{ label: 'Camel', emoji: '🐪', hex: '1f42a' }, { label: 'Monkey', emoji: '🐒', hex: '1f412' }, { label: 'Whale', emoji: '🐋', hex: '1f40b' }, { label: 'Hen', emoji: '🐓', hex: '1f413' }] },
      { prompt: 'Circle the farm animal.', items: [{ label: 'Bear', emoji: '🐻', hex: '1f43b' }, { label: 'Cow', emoji: '🐄', hex: '1f404' }, { label: 'Eagle', emoji: '🦅', hex: '1f985' }, { label: 'Snake', emoji: '🐍', hex: '1f40d' }] }
    ]
  },
  transport: {
    title: 'TRANSPORT WORKSHEET',
    sec1Heading: 'I. Tick the land transport.',
    sec1Rows: [
      { items: [{ label: 'Bus', emoji: '🚌', hex: '1f68c' }, { label: 'Ship', emoji: '🚢', hex: '1f6a2' }, { label: 'Airplane', emoji: '✈️', hex: '2708' }] },
      { items: [{ label: 'Boat', emoji: '⛵', hex: '26f5' }, { label: 'Car', emoji: '🚗', hex: '1f697' }, { label: 'Helicopter', emoji: '🚁', hex: '1f681' }] },
      { items: [{ label: 'Rocket', emoji: '🚀', hex: '1f680' }, { label: 'Yacht', emoji: '🛥️', hex: '1f6e5' }, { label: 'Train', emoji: '🚆', hex: '1f686' }] }
    ],
    sec2Heading: 'II. Circle the following.',
    sec2Rows: [
      { prompt: 'Circle the air transport.', items: [{ label: 'Airplane', emoji: '✈️', hex: '2708' }, { label: 'Truck', emoji: '🚚', hex: '1f69a' }, { label: 'Bicycle', emoji: '🚲', hex: '1f6b2' }, { label: 'Boat', emoji: '⛵', hex: '26f5' }] },
      { prompt: 'Circle the water transport.', items: [{ label: 'Scooter', emoji: '🛵', hex: '1f6f5' }, { label: 'Car', emoji: '🚗', hex: '1f697' }, { label: 'Ship', emoji: '🚢', hex: '1f6a2' }, { label: 'Train', emoji: '🚆', hex: '1f686' }] },
      { prompt: 'Circle the two-wheeler.', items: [{ label: 'Bus', emoji: '🚌', hex: '1f68c' }, { label: 'Bicycle', emoji: '🚲', hex: '1f6b2' }, { label: 'Auto', emoji: '🛺', hex: '1f6fa' }, { label: 'Van', emoji: '🚐', hex: '1f690' }] }
    ]
  },
  shapes: {
    title: 'SHAPES & COLOURS WORKSHEET',
    sec1Heading: 'I. Tick the round objects.',
    sec1Rows: [
      { items: [{ label: 'Ball', emoji: '⚽', hex: '26bd' }, { label: 'Book', emoji: '📕', hex: '1f4d5' }, { label: 'Gift Box', emoji: '🎁', hex: '1f381' }] },
      { items: [{ label: 'Scale', emoji: '📏', hex: '1f4cf' }, { label: 'Clock', emoji: '🕒', hex: '1f552' }, { label: 'Envelope', emoji: '✉️', hex: '2709' }] },
      { items: [{ label: 'TV', emoji: '📺', hex: '1f4fa' }, { label: 'Door', emoji: '🚪', hex: '1f6aa' }, { label: 'Wheel', emoji: '🛞', hex: '1f6de' }] }
    ],
    sec2Heading: 'II. Circle the following.',
    sec2Rows: [
      { prompt: 'Circle the red fruit.', items: [{ label: 'Strawberry', emoji: '🍓', hex: '1f353' }, { label: 'Banana', emoji: '🍌', hex: '1f34c' }, { label: 'Grapes', emoji: '🍇', hex: '1f347' }, { label: 'Kiwi', emoji: '🥝', hex: '1f95d' }] },
      { prompt: 'Circle the yellow item.', items: [{ label: 'Eggplant', emoji: '🍆', hex: '1f346' }, { label: 'Carrot', emoji: '🥕', hex: '1f955' }, { label: 'Lemon', emoji: '🍋', hex: '1f34b' }, { label: 'Broccoli', emoji: '🥦', hex: '1f966' }] },
      { prompt: 'Circle the green vegetable.', items: [{ label: 'Tomato', emoji: '🍅', hex: '1f345' }, { label: 'Peas', emoji: '🫛', hex: '1fadb' }, { label: 'Corn', emoji: '🌽', hex: '1f33d' }, { label: 'Potato', emoji: '🥔', hex: '1f954' }] }
    ]
  },
  nature: {
    title: 'NATURE & WEATHER WORKSHEET',
    sec1Heading: 'I. Tick the living things.',
    sec1Rows: [
      { items: [{ label: 'Tree', emoji: '🌳', hex: '1f333' }, { label: 'Chair', emoji: '🪑', hex: '1fa91' }, { label: 'Rock', emoji: '🪨', hex: '1faa8' }] },
      { items: [{ label: 'Pencil', emoji: '✏️', hex: '270f' }, { label: 'Bird', emoji: '🐦', hex: '1f426' }, { label: 'Bag', emoji: '🎒', hex: '1f392' }] },
      { items: [{ label: 'Cup', emoji: '☕', hex: '2615' }, { label: 'Ball', emoji: '⚽', hex: '26bd' }, { label: 'Butterfly', emoji: '🦋', hex: '1f98b' }] }
    ],
    sec2Heading: 'II. Circle the following.',
    sec2Rows: [
      { prompt: 'Circle the flower.', items: [{ label: 'Sunflower', emoji: '🌻', hex: '1f33b' }, { label: 'Cloud', emoji: '☁️', hex: '2601' }, { label: 'Moon', emoji: '🌙', hex: '1f319' }, { label: 'Rock', emoji: '🪨', hex: '1faa8' }] },
      { prompt: 'Circle the sunny-day item.', items: [{ label: 'Umbrella', emoji: '☂️', hex: '2602' }, { label: 'Snowman', emoji: '☃️', hex: '2603' }, { label: 'Sunglasses', emoji: '🕶️', hex: '1f576' }, { label: 'Gloves', emoji: '🧤', hex: '1f9e4' }] },
      { prompt: 'Circle the rainy-day item.', items: [{ label: 'Sun', emoji: '☀️', hex: '2600' }, { label: 'Umbrella', emoji: '☂️', hex: '2602' }, { label: 'Ice Cream', emoji: '🍦', hex: '1f366' }, { label: 'Cap', emoji: '🧢', hex: '1f9e2' }] }
    ]
  }
};

let qpgPicWsState = null;

function openQpgPictureWsModal() {
  const modal = document.getElementById('qpgPictureWsModal');
  if (!modal) return;
  if (!qpgPicWsState) {
    loadQpgPicWsPreset('food');
  } else {
    renderQpgPicWsEditor();
    renderQpgPicWsPreview();
  }
  modal.style.display = 'flex';
}

function closeQpgPictureWsModal() {
  const modal = document.getElementById('qpgPictureWsModal');
  if (modal) modal.style.display = 'none';
}

function loadQpgPicWsPreset(key) {
  const src = QPG_PIC_WS_PRESETS[key] || QPG_PIC_WS_PRESETS.food;
  qpgPicWsState = JSON.parse(JSON.stringify(src));
  const titleInp = document.getElementById('qpgPicWsTitle');
  if (titleInp) titleInp.value = qpgPicWsState.title;
  renderQpgPicWsEditor();
  renderQpgPicWsPreview();
}

function uploadQpgPicWsItemImg(secNum, rowIdx, itemIdx, inputEl) {
  const file = inputEl && inputEl.files && inputEl.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const rows = secNum === 1 ? qpgPicWsState.sec1Rows : qpgPicWsState.sec2Rows;
    if (rows[rowIdx] && rows[rowIdx].items[itemIdx]) {
      rows[rowIdx].items[itemIdx].customImg = reader.result;
      renderQpgPicWsEditor();
      renderQpgPicWsPreview();
    }
  };
  reader.readAsDataURL(file);
}

function renderQpgPicWsEditor() {
  const wrap = document.getElementById('qpgPicWsEditorWrap');
  if (!wrap || !qpgPicWsState) return;
  let html = `
    <div style="border:1px solid #bfdbfe;border-radius:10px;padding:9px;background:#eff6ff;">
      <div style="font-size:0.74rem;font-weight:800;color:#1e40af;margin-bottom:5px;">Section I Heading (Tick Box) — Click Emoji to Change or 📷 to Upload</div>
      <input type="text" value="${qpgEscape(qpgPicWsState.sec1Heading)}" oninput="qpgPicWsState.sec1Heading=this.value; renderQpgPicWsPreview();"
        style="width:100%;padding:6px 8px;border:1px solid #93c5fd;border-radius:7px;font-size:0.8rem;font-weight:700;margin-bottom:7px;">
      ${qpgPicWsState.sec1Rows.map((r, rIdx) => `
        <div style="display:flex;gap:5px;align-items:center;margin-bottom:5px;">
          <span style="font-weight:800;font-size:0.76rem;color:#db2777;width:18px;">${rIdx + 1}.</span>
          ${r.items.map((it, iIdx) => `
            <div style="display:flex;align-items:center;gap:3px;flex:1;background:#ffffff;border:1px solid #cbd5e1;border-radius:7px;padding:3px 5px;">
              <button type="button" title="Pick WhatsApp Emoji" onclick="openQpgPicWsEmojiPicker(1, ${rIdx}, ${iIdx})"
                style="border:1px solid #e2e8f0;background:#f8fafc;border-radius:5px;padding:1px 4px;font-size:1rem;cursor:pointer;line-height:1.1;">${it.emoji}</button>
              <input type="text" value="${qpgEscape(it.label)}" oninput="qpgPicWsState.sec1Rows[${rIdx}].items[${iIdx}].label=this.value; renderQpgPicWsPreview();"
                style="width:100%;min-width:0;border:none;outline:none;font-size:0.75rem;font-weight:600;background:transparent;">
              <label title="Upload custom photo" style="cursor:pointer;color:#64748b;font-size:0.75rem;margin:0;flex-shrink:0;">
                <i class="fas fa-camera"></i>
                <input type="file" accept="image/*" style="display:none;" onchange="uploadQpgPicWsItemImg(1, ${rIdx}, ${iIdx}, this)">
              </label>
            </div>
          `).join('')}
        </div>
      `).join('')}
    </div>
    <div style="border:1px solid #ddd6fe;border-radius:10px;padding:9px;background:#f5f3ff;">
      <div style="font-size:0.74rem;font-weight:800;color:#5b21b6;margin-bottom:5px;">Section II Heading (Circle) — Click Emoji to Change or 📷 to Upload</div>
      <input type="text" value="${qpgEscape(qpgPicWsState.sec2Heading)}" oninput="qpgPicWsState.sec2Heading=this.value; renderQpgPicWsPreview();"
        style="width:100%;padding:6px 8px;border:1px solid #c4b5fd;border-radius:7px;font-size:0.8rem;font-weight:700;margin-bottom:7px;">
      ${qpgPicWsState.sec2Rows.map((r, rIdx) => `
        <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:6px;margin-bottom:6px;">
          <div style="display:flex;gap:5px;align-items:center;margin-bottom:5px;">
            <span style="font-weight:800;font-size:0.76rem;color:#db2777;width:18px;">${rIdx + 1}.</span>
            <input type="text" value="${qpgEscape(r.prompt)}" oninput="qpgPicWsState.sec2Rows[${rIdx}].prompt=this.value; renderQpgPicWsPreview();"
              style="flex:1;padding:4px 7px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.76rem;font-weight:700;">
          </div>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px;">
            ${r.items.map((it, iIdx) => `
              <div style="display:flex;align-items:center;gap:2px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:2px 4px;">
                <button type="button" title="Pick WhatsApp Emoji" onclick="openQpgPicWsEmojiPicker(2, ${rIdx}, ${iIdx})"
                  style="border:1px solid #e2e8f0;background:#ffffff;border-radius:4px;padding:1px 3px;font-size:0.9rem;cursor:pointer;line-height:1.1;">${it.emoji}</button>
                <input type="text" value="${qpgEscape(it.label)}" oninput="qpgPicWsState.sec2Rows[${rIdx}].items[${iIdx}].label=this.value; renderQpgPicWsPreview();"
                  style="width:100%;min-width:0;border:none;outline:none;font-size:0.72rem;font-weight:600;background:transparent;">
                <label title="Upload custom photo" style="cursor:pointer;color:#64748b;font-size:0.7rem;margin:0;flex-shrink:0;">
                  <i class="fas fa-camera"></i>
                  <input type="file" accept="image/*" style="display:none;" onchange="uploadQpgPicWsItemImg(2, ${rIdx}, ${iIdx}, this)">
                </label>
              </div>
            `).join('')}
          </div>
        </div>
      `).join('')}
    </div>
  `;
  wrap.innerHTML = html;
}

const QPG_WHATSAPP_EMOJI_CATEGORIES = [
  {
    key: 'smileys',
    label: '😀 Smileys & People',
    items: [
      ['😀', 'Grinning'], ['😃', 'Smiley'], ['😄', 'Smile'], ['😁', 'Grin'], ['😆', 'Laughing'],
      ['🥹', 'Holding Tears'], ['😅', 'Sweat Smile'], ['😂', 'Joy'], ['🤣', 'ROFL'], ['🥲', 'Tear Smile'],
      ['😊', 'Blush'], ['😇', 'Innocent'], ['🙂', 'Slightly Smiling'], ['🙃', 'Upside Down'], ['😉', 'Wink'],
      ['😌', 'Relieved'], ['😍', 'Heart Eyes'], ['🥰', 'Smiling Hearts'], ['😘', 'Kissing Heart'], ['😗', 'Kissing'],
      ['😙', 'Kissing Smiling'], ['😚', 'Kissing Closed'], ['😋', 'Yum'], ['😛', 'Stuck Out Tongue'], ['😝', 'Squinting Tongue'],
      ['😜', 'Winking Tongue'], ['🤪', 'Zany'], ['🤨', 'Raised Eyebrow'], ['🧐', 'Monocle'], ['🤓', 'Nerd'],
      ['😎', 'Sunglasses'], ['🥸', 'Disguised'], ['🤩', 'Star Struck'], ['🥳', 'Partying'], ['😏', 'Smirk'],
      ['😒', 'Unamused'], ['😞', 'Disappointed'], ['😔', 'Pensive'], ['😟', 'Worried'], ['😕', 'Confused'],
      ['🙁', 'Slightly Frowning'], ['☹️', 'Frowning'], ['😣', 'Persevere'], ['😖', 'Confounded'], ['😫', 'Tired'],
      ['😩', 'Weary'], ['🥺', 'Pleading'], ['😢', 'Cry'], ['😭', 'Sob'], ['😤', 'Triumph'],
      ['😠', 'Angry'], ['😡', 'Rage'], ['🤬', 'Cursing'], ['🤯', 'Exploding Head'], ['😳', 'Flushed'],
      ['🥵', 'Hot'], ['🥶', 'Cold'], ['😱', 'Scream'], ['😨', 'Fearful'], ['😰', 'Cold Sweat'],
      ['😥', 'Sad Relieved'], ['😓', 'Sweat'], ['🤗', 'Hugging'], ['🤔', 'Thinking'], ['🫣', 'Peeking Eye'],
      ['🤭', 'Hand Over Mouth'], ['🤫', 'Shushing'], ['🫡', 'Saluting'], ['🫠', 'Melting'], ['🤥', 'Lying'],
      ['😶', 'No Mouth'], ['🫥', 'Dotted Line'], ['😐', 'Neutral'], ['😑', 'Expressionless'], ['🫨', 'Shaking'],
      ['😬', 'Grimacing'], ['🙄', 'Rolling Eyes'], ['😯', 'Hushed'], ['😦', 'Frowning Open'], ['😧', 'Anguished'],
      ['😮', 'Open Mouth'], ['😲', 'Astonished'], ['🥱', 'Yawning'], ['😴', 'Sleeping'], ['🤤', 'Drooling'],
      ['😪', 'Sleepy'], ['😮‍💨', 'Exhaling'], ['😵', 'Dizzy'], ['🤐', 'Zipper Mouth'], ['🥴', 'Woozy'],
      ['🤢', 'Nauseated'], ['🤮', 'Vomiting'], ['🤧', 'Sneezing'], ['😷', 'Mask'], ['🤒', 'Thermometer'],
      ['🤕', 'Bandage'], ['🤑', 'Money Mouth'], ['🤠', 'Cowboy'], ['😈', 'Smiling Devil'], ['👿', 'Angry Devil'],
      ['👹', 'Ogre'], ['👺', 'Goblin'], ['🤡', 'Clown'], ['💩', 'Poop'], ['👻', 'Ghost'],
      ['💀', 'Skull'], ['☠️', 'Skull Crossbones'], ['👽', 'Alien'], ['👾', 'Space Invader'], ['🤖', 'Robot'],
      ['🎃', 'Pumpkin'], ['😺', 'Smiley Cat'], ['😸', 'Grin Cat'], ['😹', 'Joy Cat'], ['😻', 'Heart Cat'],
      ['😼', 'Smirk Cat'], ['😽', 'Kiss Cat'], ['🙀', 'Scream Cat'], ['😿', 'Cry Cat'], ['😾', 'Pout Cat'],
      ['🫶', 'Heart Hands'], ['🤲', 'Palms Up'], ['👐', 'Open Hands'], ['🙌', 'Raising Hands'], ['👏', 'Clap'],
      ['🤝', 'Handshake'], ['👍', 'Thumbs Up'], ['👎', 'Thumbs Down'], ['👊', 'Fist'], ['✊', 'Raised Fist'],
      ['✌️', 'Victory'], ['🤞', 'Crossed Fingers'], ['🤟', 'Love You'], ['🤘', 'Rock'], ['👌', 'OK Hand'],
      ['🤌', 'Pinched Fingers'], ['🤏', 'Pinching'], ['👈', 'Point Left'], ['👉', 'Point Right'], ['👆', 'Point Up'],
      ['👇', 'Point Down'], ['☝️', 'Index Up'], ['✋', 'Raised Hand'], ['🖐️', 'Splayed Hand'], ['👋', 'Wave'],
      ['🤙', 'Call Me'], ['💪', 'Muscle'], ['✍️', 'Writing Hand'], ['🙏', 'Folded Hands'], ['🦶', 'Foot'],
      ['🦵', 'Leg'], ['🦷', 'Tooth'], ['👅', 'Tongue'], ['👂', 'Ear'], ['👃', 'Nose'],
      ['👣', 'Footprints'], ['👁️', 'Eye'], ['👀', 'Eyes'], ['🫀', 'Heart Organ'], ['🫁', 'Lungs'], ['🧠', 'Brain'],
      ['👶', 'Baby'], ['👧', 'Girl'], ['🧒', 'Child'], ['👦', 'Boy'], ['👩', 'Woman'], ['👨', 'Man'],
      ['👵', 'Grandma'], ['👴', 'Grandpa'], ['👮', 'Police'], ['👷', 'Worker'], ['🕵️', 'Detective'],
      ['👩‍⚕️', 'Doctor'], ['👩‍🌾', 'Farmer'], ['👩‍🍳', 'Chef'], ['👩‍🎓', 'Student'], ['👩‍🏫', 'Teacher'],
      ['👩‍🏭', 'Welder'], ['👩‍💻', 'Technologist'], ['👩‍🔬', 'Scientist'], ['👩‍🎨', 'Artist'], ['👩‍🚒', 'Firefighter'],
      ['👩‍✈️', 'Pilot'], ['👩‍🚀', 'Astronaut'], ['👩‍⚖️', 'Judge'], ['🤴', 'Prince'], ['👸', 'Princess'],
      ['🦸', 'Superhero'], ['🎅', 'Santa'], ['🧙', 'Wizard'], ['🧚', 'Fairy'], ['👼', 'Angel'],
      ['🏃', 'Runner'], ['🚶', 'Walker'], ['💃', 'Dancer'], ['🕺', 'Dancing Man'], ['🧘', 'Yoga'],
      ['🧥', 'Coat'], ['🥼', 'Lab Coat'], ['🦺', 'Safety Vest'], ['👚', 'Blouse'], ['👕', 'T-Shirt'],
      ['👖', 'Jeans'], ['👔', 'Shirt Tie'], ['👗', 'Dress'], ['👘', 'Kimono'], ['🥻', 'Sari'],
      ['👟', 'Sneaker'], ['👞', 'Shoe'], ['🥾', 'Boot'], ['🧦', 'Socks'], ['🧤', 'Gloves'],
      ['🧣', 'Scarf'], ['🎩', 'Top Hat'], ['🧢', 'Cap'], ['👒', 'Sun Hat'], ['🎓', 'Graduation Cap'],
      ['👑', 'Crown'], ['💍', 'Ring'], ['👜', 'Handbag'], ['💼', 'Briefcase'], ['🎒', 'Backpack'],
      ['🧳', 'Luggage'], ['👓', 'Glasses'], ['🕶️', 'Sunglasses'], ['🥽', 'Goggles'], ['☂️', 'Umbrella']
    ]
  },
  {
    key: 'animals',
    label: '🐻 Animals & Nature',
    items: [
      ['🐶', 'Dog Face'], ['🐱', 'Cat Face'], ['🐭', 'Mouse Face'], ['🐹', 'Hamster'], ['🐰', 'Rabbit Face'],
      ['🦊', 'Fox'], ['🐻', 'Bear'], ['🐼', 'Panda'], ['🐻‍❄️', 'Polar Bear'], ['🐨', 'Koala'],
      ['🐯', 'Tiger Face'], ['🦁', 'Lion'], ['🐮', 'Cow Face'], ['🐷', 'Pig Face'], ['🐽', 'Pig Nose'],
      ['🐸', 'Frog'], ['🐵', 'Monkey Face'], ['🙈', 'See No Evil'], ['🙉', 'Hear No Evil'], ['🙊', 'Speak No Evil'],
      ['🐒', 'Monkey'], ['🐔', 'Chicken'], ['🐧', 'Penguin'], ['🐦', 'Bird'], ['🐤', 'Baby Chick'],
      ['🐣', 'Hatching Chick'], ['🐥', 'Chick'], ['🦆', 'Duck'], ['🦅', 'Eagle'], ['🦉', 'Owl'],
      ['🦇', 'Bat'], ['🐺', 'Wolf'], ['🐗', 'Boar'], ['🐴', 'Horse Face'], ['🦄', 'Unicorn'],
      ['🐝', 'Bee'], ['🪱', 'Worm'], ['🐛', 'Caterpillar'], ['🦋', 'Butterfly'], ['🐌', 'Snail'],
      ['🐞', 'Ladybug'], ['🐜', 'Ant'], ['🪰', 'Fly'], ['🪲', 'Beetle'], ['🪳', 'Cockroach'],
      ['🦟', 'Mosquito'], ['🦗', 'Cricket Insect'], ['🕷️', 'Spider'], ['🕸️', 'Spider Web'], ['🦂', 'Scorpion'],
      ['🐢', 'Turtle'], ['🐍', 'Snake'], ['🦎', 'Lizard'], ['🦖', 'T-Rex'], ['🦕', 'Dinosaur'],
      ['🐙', 'Octopus'], ['🦑', 'Squid'], ['🪼', 'Jellyfish'], ['🦐', 'Shrimp'], ['🦞', 'Lobster'],
      ['🦀', 'Crab'], ['🐡', 'Blowfish'], ['🐠', 'Tropical Fish'], ['🐟', 'Fish'], ['🐬', 'Dolphin'],
      ['🐳', 'Spouting Whale'], ['🐋', 'Whale'], ['🦈', 'Shark'], ['🦭', 'Seal'], ['🐊', 'Crocodile'],
      ['🐅', 'Tiger'], ['🐆', 'Leopard'], ['🦓', 'Zebra'], ['🦍', 'Gorilla'], ['🦧', 'Orangutan'],
      ['🐘', 'Elephant'], ['🦛', 'Hippo'], ['🦏', 'Rhino'], ['🐪', 'Camel'], ['🐫', 'Two-Hump Camel'],
      ['🦒', 'Giraffe'], ['🦘', 'Kangaroo'], ['🦬', 'Bison'], ['🐃', 'Water Buffalo'], ['🐂', 'Ox'],
      ['🐄', 'Cow'], ['🫏', 'Donkey'], ['🐎', 'Horse'], ['🐖', 'Pig'], ['🐏', 'Ram'],
      ['🐑', 'Sheep'], ['🦙', 'Llama'], ['🐐', 'Goat'], ['🦌', 'Deer'], ['🐕', 'Dog'],
      ['🐩', 'Poodle'], ['🐈', 'Cat'], ['🪶', 'Feather'], ['🪽', 'Wing'], ['🐓', 'Rooster'],
      ['🦃', 'Turkey'], ['🦚', 'Peacock'], ['🦜', 'Parrot'], ['🦢', 'Swan'], ['🦩', 'Flamingo'],
      ['🕊️', 'Dove'], ['🐇', 'Rabbit'], ['🦝', 'Raccoon'], ['🦨', 'Skunk'], ['🦡', 'Badger'],
      ['🦫', 'Beaver'], ['🦦', 'Otter'], ['🦥', 'Sloth'], ['🐁', 'Mouse'], ['🐀', 'Rat'],
      ['🐿️', 'Chipmunk'], ['🦔', 'Hedgehog'], ['🐾', 'Paw Prints'], ['🐉', 'Dragon'], ['🌵', 'Cactus'],
      ['🎄', 'Christmas Tree'], ['🌲', 'Pine Tree'], ['🌳', 'Tree'], ['🌴', 'Palm Tree'], ['🪵', 'Wood Log'],
      ['🌱', 'Seedling'], ['🌿', 'Herb'], ['☘️', 'Shamrock'], ['🍀', 'Four Leaf Clover'], ['🪴', 'Potted Plant'],
      ['🎋', 'Bamboo'], ['🍃', 'Leaves'], ['🍂', 'Fallen Leaf'], ['🍁', 'Maple Leaf'], ['🪺', 'Nest Eggs'],
      ['🍄', 'Mushroom'], ['🐚', 'Seashell'], ['🪸', 'Coral'], ['🪨', 'Rock'], ['🌾', 'Rice Plant'],
      ['💐', 'Bouquet'], ['🌷', 'Tulip'], ['🌹', 'Rose'], ['🪷', 'Lotus'], ['🌺', 'Hibiscus'],
      ['🌸', 'Cherry Blossom'], ['🌼', 'Daisy'], ['🌻', 'Sunflower'], ['🌞', 'Sun Face'], ['🌝', 'Full Moon Face'],
      ['🌛', 'First Quarter Moon'], ['🌜', 'Last Quarter Moon'], ['🌚', 'New Moon Face'], ['🌕', 'Full Moon'], ['🌓', 'Half Moon'],
      ['🌙', 'Crescent Moon'], ['🌍', 'Earth Africa'], ['🌎', 'Earth Americas'], ['🌏', 'Earth Asia'], ['🪐', 'Saturn'],
      ['💫', 'Dizzy Star'], ['⭐', 'Star'], ['🌟', 'Glowing Star'], ['✨', 'Sparkles'], ['⚡', 'Lightning'],
      ['☄️', 'Comet'], ['💥', 'Collision'], ['🔥', 'Fire'], ['🌪️', 'Tornado'], ['🌈', 'Rainbow'],
      ['☀️', 'Sun'], ['🌤️', 'Sun Behind Small Cloud'], ['⛅', 'Sun Behind Cloud'], ['☁️', 'Cloud'], ['🌦️', 'Sun Behind Rain'],
      ['🌧️', 'Rain Cloud'], ['⛈️', 'Thunderstorm'], ['🌨️', 'Snow Cloud'], ['❄️', 'Snowflake'], ['☃️', 'Snowman'],
      ['⛄', 'Snowman Without Snow'], ['🌬️', 'Wind Face'], ['💧', 'Droplet'], ['💦', 'Sweat Droplets'], ['🫧', 'Bubbles'],
      ['☔', 'Umbrella Rain'], ['🌊', 'Ocean Wave']
    ]
  },
  {
    key: 'food',
    label: '🍔 Food & Drink',
    items: [
      ['🍏', 'Green Apple'], ['🍎', 'Apple'], ['🍐', 'Pear'], ['🍊', 'Orange'], ['🍋', 'Lemon'],
      ['🍋‍🟩', 'Lime'], ['🍌', 'Banana'], ['🍉', 'Watermelon'], ['🍇', 'Grapes'], ['🍓', 'Strawberry'],
      ['🫐', 'Blueberries'], ['🍈', 'Melon'], ['🍒', 'Cherries'], ['🍑', 'Peach'], ['🥭', 'Mango'],
      ['🍍', 'Pineapple'], ['🥥', 'Coconut'], ['🥝', 'Kiwi'], ['🍅', 'Tomato'], ['🍆', 'Eggplant'],
      ['🥑', 'Avocado'], ['🫛', 'Peas'], ['🥦', 'Broccoli'], ['🥬', 'Leafy Green'], ['🥒', 'Cucumber'],
      ['🌶️', 'Hot Pepper'], ['🫑', 'Bell Pepper'], ['🌽', 'Corn'], ['🥕', 'Carrot'], ['🫒', 'Olive'],
      ['🧄', 'Garlic'], ['🧅', 'Onion'], ['🥔', 'Potato'], ['🍠', 'Sweet Potato'], ['🫚', 'Ginger'],
      ['🥐', 'Croissant'], ['🥯', 'Bagel'], ['🍞', 'Bread'], ['🥖', 'Baguette'], ['🥨', 'Pretzel'],
      ['🧀', 'Cheese'], ['🥚', 'Egg'], ['🍳', 'Cooking Egg'], ['🧈', 'Butter'], ['🥞', 'Pancakes'],
      ['🧇', 'Waffle'], ['🥓', 'Bacon'], ['🥩', 'Meat'], ['🍗', 'Poultry Leg'], ['🍖', 'Meat on Bone'],
      ['🦴', 'Bone'], ['🌭', 'Hot Dog'], ['🍔', 'Burger'], ['🍟', 'French Fries'], ['🍕', 'Pizza'],
      ['🫓', 'Flatbread'], ['🥪', 'Sandwich'], ['🥙', 'Stuffed Flatbread'], ['🧆', 'Falafel'], ['🌮', 'Taco'],
      ['🌯', 'Burrito'], ['🥗', 'Green Salad'], ['🥘', 'Pan of Food'], ['🥫', 'Canned Food'], ['🫙', 'Jar'],
      ['🍝', 'Spaghetti'], ['🍜', 'Noodles'], ['🍲', 'Pot of Food'], ['🍛', 'Curry Rice'], ['🍣', 'Sushi'],
      ['🍱', 'Bento Box'], ['🥟', 'Dumpling'], ['🍤', 'Shrimp'], ['🍙', 'Rice Ball'], ['🍚', 'Cooked Rice'],
      ['🍿', 'Popcorn'], ['🍩', 'Donut'], ['🍪', 'Cookies'], ['🌰', 'Chestnut'], ['🥜', 'Peanuts'],
      ['🫘', 'Beans'], ['🍯', 'Honey Pot'], ['🥛', 'Milk'], ['🍼', 'Baby Bottle'], ['🫖', 'Teapot'],
      ['☕', 'Hot Beverage'], ['🍵', 'Teacup'], ['🧃', 'Juice Box'], ['🥤', 'Cup with Straw'], ['🧋', 'Bubble Tea'],
      ['🍦', 'Ice Cream'], ['🍧', 'Shaved Ice'], ['🍨', 'Ice Cream Bowl'], ['🥧', 'Pie'], ['🧁', 'Cupcake'],
      ['🍰', 'Cake Slice'], ['🎂', 'Birthday Cake'], ['🍮', 'Custard'], ['🍭', 'Lollipop'], ['🍬', 'Candy'],
      ['🍫', 'Chocolate'], ['🧊', 'Ice'], ['🥄', 'Spoon'], ['🍴', 'Fork and Knife'], ['🍽️', 'Plate Cutlery']
    ]
  },
  {
    key: 'activity',
    label: '⚽ Activity',
    items: [
      ['⚽', 'Soccer Ball'], ['🏀', 'Basketball'], ['🏈', 'American Football'], ['⚾', 'Baseball'], ['🥎', 'Softball'],
      ['🎾', 'Tennis'], ['🏐', 'Volleyball'], ['🏉', 'Rugby'], ['🥏', 'Flying Disc'], ['🎱', 'Pool 8 Ball'],
      ['🪀', 'Yo-Yo'], ['🏓', 'Ping Pong'], ['🏸', 'Badminton'], ['🏒', 'Ice Hockey'], ['🏑', 'Field Hockey'],
      ['🏏', 'Cricket'], ['🪃', 'Boomerang'], ['🥅', 'Goal Net'], ['⛳', 'Golf'], ['🪁', 'Kite'],
      ['🛝', 'Playground Slide'], ['🏹', 'Bow and Arrow'], ['🎣', 'Fishing'], ['🤿', 'Diving Mask'], ['🥊', 'Boxing Glove'],
      ['🥋', 'Martial Arts'], ['🛹', 'Skateboard'], ['🛼', 'Roller Skate'], ['🛷', 'Sled'], ['⛸️', 'Ice Skate'],
      ['🎿', 'Skis'], ['🏂', 'Snowboarder'], ['🏋️', 'Weight Lifter'], ['🤸', 'Cartwheel'], ['🏊', 'Swimmer'],
      ['🚴', 'Cyclist'], ['🏆', 'Trophy'], ['🥇', '1st Medal'], ['🥈', '2nd Medal'], ['🥉', '3rd Medal'],
      ['🏅', 'Sports Medal'], ['🎖️', 'Military Medal'], ['🎗️', 'Ribbon'], ['🎟️', 'Tickets'], ['🎪', 'Circus Tent'],
      ['🎭', 'Performing Arts'], ['🩰', 'Ballet Shoes'], ['🎨', 'Artist Palette'], ['🎬', 'Clapper Board'], ['🎤', 'Microphone'],
      ['🎧', 'Headphones'], ['🎼', 'Musical Score'], ['🎹', 'Piano'], ['🥁', 'Drum'], ['🎷', 'Saxophone'],
      ['🎺', 'Trumpet'], ['🎸', 'Guitar'], ['🪕', 'Banjo'], ['🎻', 'Violin'], ['🪈', 'Flute'],
      ['🎲', 'Game Die'], ['♟️', 'Chess Pawn'], ['🎯', 'Bullseye'], ['🎳', 'Bowling'], ['🎮', 'Video Game'], ['🧩', 'Puzzle Piece']
    ]
  },
  {
    key: 'travel',
    label: '🚗 Travel & Places',
    items: [
      ['🚗', 'Car'], ['🚕', 'Taxi'], ['🚙', 'SUV'], ['🚌', 'Bus'], ['🚎', 'Trolleybus'],
      ['🏎️', 'Racing Car'], ['🚓', 'Police Car'], ['🚑', 'Ambulance'], ['🚒', 'Fire Engine'], ['🚐', 'Minibus'],
      ['🛻', 'Pickup Truck'], ['🚚', 'Delivery Truck'], ['🚛', 'Articulated Lorry'], ['🚜', 'Tractor'], ['🦯', 'White Cane'],
      ['🦽', 'Manual Wheelchair'], ['🦼', 'Motorized Wheelchair'], ['🛴', 'Kick Scooter'], ['🚲', 'Bicycle'], ['🛵', 'Motor Scooter'],
      ['🏍️', 'Motorcycle'], ['🛺', 'Auto Rickshaw'], ['🛞', 'Wheel'], ['🚨', 'Police Light'], ['🚔', 'Oncoming Police'],
      ['🚍', 'Oncoming Bus'], ['🚘', 'Oncoming Car'], ['🚖', 'Oncoming Taxi'], ['🚡', 'Aerial Tramway'], ['🚠', 'Mountain Cableway'],
      ['🚟', 'Suspension Railway'], ['🚃', 'Railway Car'], ['🚋', 'Tram Car'], ['🚞', 'Mountain Railway'], ['🚝', 'Monorail'],
      ['🚄', 'High-Speed Train'], ['🚅', 'Bullet Train'], ['🚈', 'Light Rail'], ['🚂', 'Locomotive'], ['🚆', 'Train'],
      ['🚇', 'Metro'], ['🚊', 'Tram'], ['🚉', 'Station'], ['✈️', 'Airplane'], ['🛫', 'Airplane Departure'],
      ['🛬', 'Airplane Arrival'], ['🛩️', 'Small Airplane'], ['💺', 'Seat'], ['🛰️', 'Satellite'], ['🚀', 'Rocket'],
      ['🛸', 'Flying Saucer'], ['🚁', 'Helicopter'], ['🛶', 'Canoe'], ['⛵', 'Sailboat'], ['🚤', 'Speedboat'],
      ['🛥️', 'Motor Boat'], ['🛳️', 'Passenger Ship'], ['⛴️', 'Ferry'], ['🚢', 'Ship'], ['🛟', 'Ring Buoy'],
      ['⚓', 'Anchor'], ['🪝', 'Hook'], ['⛽', 'Fuel Pump'], ['🚧', 'Construction'], ['🚦', 'Vertical Traffic Light'],
      ['🚥', 'Horizontal Traffic Light'], ['🚏', 'Bus Stop'], ['🗺️', 'World Map'], ['🗽', 'Statue of Liberty'], ['🗼', 'Tokyo Tower'],
      ['🏰', 'Castle'], ['🏯', 'Japanese Castle'], ['🏟️', 'Stadium'], ['🎡', 'Ferris Wheel'], ['🎢', 'Roller Coaster'],
      ['⛲', 'Fountain'], ['⛱️', 'Beach Umbrella'], ['🏖️', 'Beach'], ['🏝️', 'Desert Island'], ['🏜️', 'Desert'],
      ['🌋', 'Volcano'], ['⛰️', 'Mountain'], ['🏔️', 'Snow Mountain'], ['🗻', 'Mount Fuji'], ['🏕️', 'Camping'],
      ['⛺', 'Tent'], ['🛖', 'Hut'], ['🏠', 'House'], ['🏡', 'House Garden'], ['🏘️', 'Houses'],
      ['🏢', 'Office Building'], ['🏣', 'Post Office'], ['🏥', 'Hospital'], ['🏦', 'Bank'], ['🏨', 'Hotel'],
      ['🏪', 'Convenience Store'], ['🏫', 'School'], ['🏬', 'Department Store'], ['🏭', 'Factory'], ['🏯', 'Castle'],
      ['💒', 'Wedding'], ['⛪', 'Church'], ['🕌', 'Mosque'], ['🛕', 'Hindu Temple'], ['🕍', 'Synagogue'],
      ['⛩️', 'Shinto Shrine'], ['🛤️', 'Railway Track'], ['🛣️', 'Motorway'], ['🌅', 'Sunrise'], ['🌇', 'Sunset'], ['🌉', 'Bridge at Night']
    ]
  },
  {
    key: 'objects',
    label: '💡 Objects',
    items: [
      ['⌚', 'Watch'], ['📱', 'Mobile Phone'], ['📲', 'Phone Arrow'], ['💻', 'Laptop'], ['⌨️', 'Keyboard'],
      ['🖥️', 'Desktop Computer'], ['🖨️', 'Printer'], ['🖱️', 'Computer Mouse'], ['🕹️', 'Joystick'], ['💿', 'Optical Disk'],
      ['💾', 'Floppy Disk'], ['📀', 'DVD'], ['📷', 'Camera'], ['📸', 'Camera Flash'], ['📹', 'Video Camera'],
      ['🎥', 'Movie Camera'], ['📞', 'Telephone Receiver'], ['☎️', 'Telephone'], ['📺', 'Television'], ['📻', 'Radio'],
      ['🎙️', 'Studio Microphone'], ['🧭', 'Compass'], ['⏱️', 'Stopwatch'], ['⏲️', 'Timer Clock'], ['⏰', 'Alarm Clock'],
      ['🕰️', 'Mantelpiece Clock'], ['⌛', 'Hourglass'], ['⏳', 'Hourglass Flowing'], ['📡', 'Satellite Antenna'], ['🔋', 'Battery'],
      ['🪫', 'Low Battery'], ['🔌', 'Electric Plug'], ['💡', 'Light Bulb'], ['🔦', 'Flashlight'], ['🕯️', 'Candle'],
      ['🪔', 'Diya Lamp'], ['🧯', 'Fire Extinguisher'], ['💵', 'Dollar Bill'], ['🪙', 'Coin'], ['💰', 'Money Bag'],
      ['💳', 'Credit Card'], ['🪪', 'ID Card'], ['💎', 'Gem Stone'], ['⚖️', 'Balance Scale'], ['🪜', 'Ladder'],
      ['🧰', 'Toolbox'], ['🪛', 'Screwdriver'], ['🔧', 'Wrench'], ['🔨', 'Hammer'], ['🛠️', 'Hammer and Wrench'],
      ['⛏️', 'Pick'], ['🪓', 'Axe'], ['🪚', 'Carpentry Saw'], ['🔩', 'Nut and Bolt'], ['⚙️', 'Gear'],
      ['🧱', 'Brick'], ['⛓️', 'Chains'], ['🧲', 'Magnet'], ['🔫', 'Water Pistol'], ['💣', 'Bomb'],
      ['🔪', 'Kitchen Knife'], ['🛡️', 'Shield'], ['🏺', 'Amphora'], ['🔮', 'Crystal Ball'], ['🧿', 'Nazar Amulet'],
      ['🔭', 'Telescope'], ['🔬', 'Microscope'], ['🩻', 'X-Ray'], ['🩹', 'Bandage'], ['🩺', 'Stethoscope'],
      ['💊', 'Pill'], ['💉', 'Syringe'], ['🩸', 'Drop of Blood'], ['🧬', 'DNA'], ['🦠', 'Microbe'],
      ['🧫', 'Petri Dish'], ['🧪', 'Test Tube'], ['🌡️', 'Thermometer'], ['🧹', 'Broom'], ['🧺', 'Basket'],
      ['🧻', 'Roll of Paper'], ['🚽', 'Toilet'], ['🚰', 'Potable Water'], ['🚿', 'Shower'], ['🛁', 'Bathtub'],
      ['🧼', 'Soap'], ['🪥', 'Toothbrush'], ['🧽', 'Sponge'], ['🪣', 'Bucket'], ['🧴', 'Lotion Bottle'],
      ['🛎️', 'Bellhop Bell'], ['🔑', 'Key'], ['🗝️', 'Old Key'], ['🚪', 'Door'], ['🪑', 'Chair'],
      ['🛋️', 'Couch and Lamp'], ['🛏️', 'Bed'], ['🧸', 'Teddy Bear'], ['🖼️', 'Framed Picture'], ['🪞', 'Mirror'],
      ['🪟', 'Window'], ['🛍️', 'Shopping Bags'], ['🛒', 'Shopping Cart'], ['🎁', 'Wrapped Gift'], ['🎈', 'Balloon'],
      ['🎀', 'Ribbon Bow'], ['🪄', 'Magic Wand'], ['🎊', 'Confetti Ball'], ['🎉', 'Party Popper'], ['🏮', 'Lantern'],
      ['🪩', 'Mirror Ball'], ['✉️', 'Envelope'], ['📩', 'Envelope Arrow'], ['📧', 'E-Mail'], ['💌', 'Love Letter'],
      ['📦', 'Package'], ['🏷️', 'Label'], ['📫', 'Mailbox'], ['📯', 'Postal Horn'], ['📜', 'Scroll'],
      ['📄', 'Page'], ['📃', 'Page with Curl'], ['🧾', 'Receipt'], ['📊', 'Bar Chart'], ['📈', 'Chart Increasing'],
      ['📉', 'Chart Decreasing'], ['🗒️', 'Spiral Notepad'], ['🗓️', 'Spiral Calendar'], ['📅', 'Calendar'], ['📆', 'Tear-Off Calendar'],
      ['🗑️', 'Wastebasket'], ['📋', 'Clipboard'], ['📁', 'File Folder'], ['📂', 'Open File Folder'], ['📰', 'Newspaper'],
      ['📓', 'Notebook'], ['📔', 'Notebook Decorative'], ['📒', 'Ledger'], ['📕', 'Closed Book'], ['📗', 'Green Book'],
      ['📘', 'Blue Book'], ['📙', 'Orange Book'], ['📚', 'Books'], ['📖', 'Open Book'], ['🔖', 'Bookmark'],
      ['🧷', 'Safety Pin'], ['🔗', 'Link'], ['📎', 'Paperclip'], ['🖇️', 'Linked Paperclips'], ['📐', 'Triangular Ruler'],
      ['📏', 'Straight Ruler'], ['🧮', 'Abacus'], ['📌', 'Pushpin'], ['📍', 'Round Pushpin'], ['✂️', 'Scissors'],
      ['🖊️', 'Pen'], ['🖋️', 'Fountain Pen'], ['🖌️', 'Paintbrush'], ['🖍️', 'Crayon'], ['📝', 'Memo'],
      ['✏️', 'Pencil'], ['🔍', 'Magnifying Glass Left'], ['🔎', 'Magnifying Glass Right'], ['🔏', 'Locked with Pen'], ['🔐', 'Locked with Key'],
      ['🔒', 'Locked'], ['🔓', 'Unlocked']
    ]
  },
  {
    key: 'symbols',
    label: '❤️ Symbols',
    items: [
      ['🩷', 'Pink Heart'], ['❤️', 'Red Heart'], ['🧡', 'Orange Heart'], ['💛', 'Yellow Heart'], ['💚', 'Green Heart'],
      ['🩵', 'Light Blue Heart'], ['💙', 'Blue Heart'], ['💜', 'Purple Heart'], ['🖤', 'Black Heart'], ['🩶', 'Grey Heart'],
      ['🤍', 'White Heart'], ['🤎', 'Brown Heart'], ['💔', 'Broken Heart'], ['❤️‍🔥', 'Heart on Fire'], ['❤️‍🩹', 'Mending Heart'],
      ['❣️', 'Heart Exclamation'], ['💕', 'Two Hearts'], ['💞', 'Revolving Hearts'], ['💓', 'Beating Heart'], ['💗', 'Growing Heart'],
      ['💖', 'Sparkling Heart'], ['💘', 'Heart with Arrow'], ['💝', 'Heart with Ribbon'], ['💟', 'Heart Decoration'],
      ['☮️', 'Peace'], ['✝️', 'Latin Cross'], ['☪️', 'Star and Crescent'], ['🕉️', 'Om'], ['☸️', 'Wheel of Dharma'],
      ['🪯', 'Khanda'], ['✡️', 'Star of David'], ['🕎', 'Menorah'], ['☯️', 'Yin Yang'], ['🛐', 'Place of Worship'],
      ['♈', 'Aries'], ['♉', 'Taurus'], ['♊', 'Gemini'], ['♋', 'Cancer'], ['♌', 'Leo'], ['♍', 'Virgo'],
      ['♎', 'Libra'], ['♏', 'Scorpio'], ['♐', 'Sagittarius'], ['♑', 'Capricorn'], ['♒', 'Aquarius'], ['♓', 'Pisces'],
      ['🆔', 'ID'], ['⚛️', 'Atom'], ['☢️', 'Radioactive'], ['☣️', 'Biohazard'], ['📳', 'Vibration'], ['📴', 'Phone Off'],
      ['🆚', 'VS'], ['🅰️', 'A Blood'], ['🅱️', 'B Blood'], ['🆎', 'AB Blood'], ['🆑', 'CL'], ['🅾️', 'O Blood'],
      ['🆘', 'SOS'], ['❌', 'Cross Mark'], ['⭕', 'Hollow Red Circle'], ['🛑', 'Stop Sign'], ['⛔', 'No Entry'],
      ['🚫', 'Prohibited'], ['💯', '100'], ['💢', 'Anger'], ['♨️', 'Hot Springs'], ['🚷', 'No Pedestrians'],
      ['🚯', 'No Littering'], ['🚳', 'No Bicycles'], ['🚱', 'Non-Potable Water'], ['🔞', '18+'], ['📵', 'No Mobile'],
      ['🚭', 'No Smoking'], ['❗', 'Exclamation'], ['❕', 'White Exclamation'], ['❓', 'Question'], ['❔', 'White Question'],
      ['‼️', 'Double Exclamation'], ['⁉️', 'Exclamation Question'], ['⚠️', 'Warning'], ['🚸', 'Children Crossing'], ['🔱', 'Trident'],
      ['⚜️', 'Fleur-de-lis'], ['♻️', 'Recycling'], ['✅', 'Check Mark'], ['❇️', 'Sparkle'], ['✳️', 'Eight-Spoked Asterisk'],
      ['❎', 'Cross Button'], ['🌐', 'Globe Meridians'], ['💠', 'Diamond Dot'], ['Ⓜ️', 'Metro M'], ['🌀', 'Cyclone'],
      ['💤', 'Zzz'], ['🏧', 'ATM'], ['🚾', 'WC'], ['♿', 'Wheelchair'], ['🅿️', 'Parking'], ['🛜', 'Wi-Fi'],
      ['🚮', 'Litter in Bin'], ['🎦', 'Cinema'], ['📶', 'Signal Bars'], ['ℹ️', 'Info'], ['🔤', 'abc'],
      ['🔡', 'abcd'], ['🔠', 'ABCD'], ['🆖', 'NG'], ['🆗', 'OK'], ['🆙', 'UP!'], ['🆒', 'COOL'], ['🆕', 'NEW'], ['🆓', 'FREE'],
      ['0️⃣', 'Zero'], ['1️⃣', 'One'], ['2️⃣', 'Two'], ['3️⃣', 'Three'], ['4️⃣', 'Four'], ['5️⃣', 'Five'],
      ['6️⃣', 'Six'], ['7️⃣', 'Seven'], ['8️⃣', 'Eight'], ['9️⃣', 'Nine'], ['🔟', 'Ten'], ['🔢', '1234'], ['#️⃣', 'Hash'], ['*️⃣', 'Asterisk'],
      ['▶️', 'Play'], ['⏸️', 'Pause'], ['⏯️', 'Play Pause'], ['⏹️', 'Stop'], ['⏺️', 'Record'], ['⏭️', 'Next'], ['⏮️', 'Previous'],
      ['⏩', 'Fast Forward'], ['⏪', 'Rewind'], ['🔼', 'Up Button'], ['🔽', 'Down Button'], ['◀️', 'Back'],
      ['⬆️', 'Up Arrow'], ['⬇️', 'Down Arrow'], ['➡️', 'Right Arrow'], ['⬅️', 'Left Arrow'], ['↗️', 'Up-Right Arrow'],
      ['↘️', 'Down-Right Arrow'], ['↙️', 'Down-Left Arrow'], ['↖️', 'Up-Left Arrow'], ['↕️', 'Up-Down Arrow'], ['↔️', 'Left-Right Arrow'],
      ['🔄', 'Refresh'], ['🔁', 'Repeat'], ['🔀', 'Shuffle'], ['🎵', 'Musical Note'], ['🎶', 'Musical Notes'],
      ['➕', 'Plus'], ['➖', 'Minus'], ['➗', 'Divide'], ['✖️', 'Multiply'], ['🟰', 'Equals'], ['♾️', 'Infinity'], ['💲', 'Dollar'], ['💱', 'Currency Exchange'],
      ['✔️', 'Check'], ['☑️', 'Check Box'], ['🔘', 'Radio Button'],
      ['🔴', 'Red Circle'], ['🟠', 'Orange Circle'], ['🟡', 'Yellow Circle'], ['🟢', 'Green Circle'], ['🔵', 'Blue Circle'],
      ['🟣', 'Purple Circle'], ['⚫', 'Black Circle'], ['⚪', 'White Circle'], ['🟤', 'Brown Circle'],
      ['🔺', 'Red Triangle Up'], ['🔻', 'Red Triangle Down'], ['🔶', 'Large Orange Diamond'], ['🔷', 'Large Blue Diamond'],
      ['🔸', 'Small Orange Diamond'], ['🔹', 'Small Blue Diamond'], ['▪️', 'Small Black Square'], ['▫️', 'Small White Square'],
      ['🟥', 'Red Square'], ['🟧', 'Orange Square'], ['🟨', 'Yellow Square'], ['🟩', 'Green Square'], ['🟦', 'Blue Square'],
      ['🟪', 'Purple Square'], ['⬛', 'Black Square'], ['⬜', 'White Square'], ['🟫', 'Brown Square'],
      ['🔈', 'Speaker Low'], ['🔇', 'Muted'], ['🔉', 'Speaker Medium'], ['🔊', 'Speaker Loud'], ['🔔', 'Bell'], ['🔕', 'Bell Slash'],
      ['📣', 'Megaphone'], ['📢', 'Loudspeaker'], ['💬', 'Speech Bubble'], ['💭', 'Thought Bubble'], ['♠️', 'Spade'], ['♣️', 'Club'], ['♥️', 'Heart Suit'], ['♦️', 'Diamond Suit'],
      ['🕐', '1:00'], ['🕜', '1:30'], ['🕑', '2:00'], ['🕝', '2:30'], ['🕒', '3:00'], ['🕞', '3:30'],
      ['🕓', '4:00'], ['🕟', '4:30'], ['🕔', '5:00'], ['🕠', '5:30'], ['🕕', '6:00'], ['🕡', '6:30'],
      ['🕖', '7:00'], ['🕢', '7:30'], ['🕗', '8:00'], ['🕣', '8:30'], ['🕘', '9:00'], ['🕤', '9:30'],
      ['🕙', '10:00'], ['🕥', '10:30'], ['🕚', '11:00'], ['🕦', '11:30'], ['🕛', '12:00'], ['🕧', '12:30']
    ]
  },
  {
    key: 'flags',
    label: '🏳️ Flags',
    items: [
      ['🏳️', 'White Flag'], ['🏴', 'Black Flag'], ['🏴‍☠️', 'Pirate Flag'], ['🏁', 'Checkered Flag'], ['🚩', 'Triangular Flag'],
      ['🏳️‍🌈', 'Rainbow Flag'], ['🇺🇳', 'United Nations'], ['🇮🇳', 'India'], ['🇺🇸', 'United States'], ['🇬🇧', 'United Kingdom'],
      ['🇨🇦', 'Canada'], ['🇦🇺', 'Australia'], ['🇳🇿', 'New Zealand'], ['🇯🇵', 'Japan'], ['🇰🇷', 'South Korea'],
      ['🇨🇳', 'China'], ['🇫🇷', 'France'], ['🇩🇪', 'Germany'], ['🇮🇹', 'Italy'], ['🇪🇸', 'Spain'],
      ['🇵🇹', 'Portugal'], ['🇧🇷', 'Brazil'], ['🇦🇷', 'Argentina'], ['🇲🇽', 'Mexico'], ['🇷🇺', 'Russia'],
      ['🇿🇦', 'South Africa'], ['🇪🇬', 'Egypt'], ['🇳🇬', 'Nigeria'], ['🇰🇪', 'Kenya'], ['🇦🇪', 'UAE'],
      ['🇸🇦', 'Saudi Arabia'], ['🇶🇦', 'Qatar'], ['🇴🇲', 'Oman'], ['🇰🇼', 'Kuwait'], ['🇧🇭', 'Bahrain'],
      ['🇱🇰', 'Sri Lanka'], ['🇳🇵', 'Nepal'], ['🇧🇹', 'Bhutan'], ['🇧🇩', 'Bangladesh'], ['🇵🇰', 'Pakistan'],
      ['🇲🇻', 'Maldives'], ['🇦🇫', 'Afghanistan'], ['🇮🇩', 'Indonesia'], ['🇲🇾', 'Malaysia'], ['🇸🇬', 'Singapore'],
      ['🇹🇭', 'Thailand'], ['🇻🇳', 'Vietnam'], ['🇵🇭', 'Philippines'], ['🇹🇷', 'Turkey'], ['🇬🇷', 'Greece'],
      ['🇨🇭', 'Switzerland'], ['🇸🇪', 'Sweden'], ['🇳🇴', 'Norway'], ['🇩🇰', 'Denmark'], ['🇫🇮', 'Finland'],
      ['🇳🇱', 'Netherlands'], ['🇧🇪', 'Belgium'], ['🇦🇹', 'Austria'], ['🇵🇱', 'Poland'], ['🇺🇦', 'Ukraine'],
      ['🇮🇪', 'Ireland'], ['🇮🇱', 'Israel'], ['🇮🇷', 'Iran'], ['🇮🇶', 'Iraq'], ['🇪🇺', 'European Union']
    ]
  }
];

let qpgPicWsEmojiTarget = null;
let qpgPicWsEmojiCat = 'all';

function qpgEmojiToTwemojiHex(emoji) {
  const cps = [];
  for (const ch of String(emoji || '')) {
    const cp = ch.codePointAt(0);
    if (cp && cp !== 0xfe0f) cps.push(cp.toString(16));
  }
  return cps.join('-');
}

function openQpgPicWsEmojiPicker(secNum, rowIdx, itemIdx) {
  qpgPicWsEmojiTarget = { secNum, rowIdx, itemIdx };
  const drawer = document.getElementById('qpgPicWsEmojiDrawer');
  const searchInp = document.getElementById('qpgPicWsEmojiSearch');
  if (searchInp) searchInp.value = '';
  if (drawer) drawer.style.display = 'block';
  renderQpgPicWsEmojiCats();
  renderQpgPicWsEmojiGrid();
}

function closeQpgPicWsEmojiPicker() {
  const drawer = document.getElementById('qpgPicWsEmojiDrawer');
  if (drawer) drawer.style.display = 'none';
  qpgPicWsEmojiTarget = null;
}

function selectQpgPicWsEmojiCat(catKey) {
  qpgPicWsEmojiCat = catKey;
  renderQpgPicWsEmojiCats();
  renderQpgPicWsEmojiGrid();
}

function renderQpgPicWsEmojiCats() {
  const wrap = document.getElementById('qpgPicWsEmojiCats');
  if (!wrap) return;
  const tabs = [{ key: 'all', label: '✨ All' }, ...QPG_WHATSAPP_EMOJI_CATEGORIES];
  wrap.innerHTML = tabs.map(t => {
    const active = qpgPicWsEmojiCat === t.key;
    return `<button type="button" onclick="selectQpgPicWsEmojiCat('${t.key}')" style="padding:4px 9px;border-radius:8px;border:1px solid ${active ? '#22c55e' : '#374151'};background:${active ? '#16a34a' : '#111827'};color:${active ? '#ffffff' : '#cbd5e1'};font-size:0.72rem;font-weight:700;cursor:pointer;">${t.label}</button>`;
  }).join('');
}

function renderQpgPicWsEmojiGrid() {
  const grid = document.getElementById('qpgPicWsEmojiGrid');
  if (!grid) return;
  const q = String(document.getElementById('qpgPicWsEmojiSearch')?.value || '').trim().toLowerCase();
  let html = '';
  QPG_WHATSAPP_EMOJI_CATEGORIES.forEach(cat => {
    if (qpgPicWsEmojiCat !== 'all' && cat.key !== qpgPicWsEmojiCat) return;
    const filtered = cat.items.filter(([emoji, name]) => !q || name.toLowerCase().includes(q) || emoji.includes(q));
    if (filtered.length === 0) return;
    html += `<div style="font-size:0.74rem;font-weight:800;color:#94a3b8;margin:6px 0 4px;">${cat.label}</div>`;
    html += `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(36px,1fr));gap:4px;margin-bottom:8px;">`;
    html += filtered.map(([emoji, name]) => `
      <button type="button" title="${qpgEscape(name)}" onclick="pickQpgPicWsEmoji('${emoji}', '${qpgEscape(name)}')"
        style="border:none;background:transparent;border-radius:7px;padding:4px 0;font-size:1.4rem;cursor:pointer;line-height:1.15;"
        onmouseenter="this.style.background='#334155'" onmouseleave="this.style.background='transparent'">${emoji}</button>
    `).join('');
    html += `</div>`;
  });
  grid.innerHTML = html || '<div style="text-align:center;color:#94a3b8;font-size:0.78rem;padding:14px;">No matching emoji found.</div>';
}

function pickQpgPicWsEmoji(emoji, labelName) {
  if (!qpgPicWsEmojiTarget || !qpgPicWsState) return;
  const { secNum, rowIdx, itemIdx } = qpgPicWsEmojiTarget;
  const rows = secNum === 1 ? qpgPicWsState.sec1Rows : qpgPicWsState.sec2Rows;
  const item = rows[rowIdx] && rows[rowIdx].items[itemIdx];
  if (!item) return;
  item.emoji = emoji;
  item.hex = qpgEmojiToTwemojiHex(emoji);
  item.label = labelName || item.label;
  delete item.customImg;
  closeQpgPicWsEmojiPicker();
  renderQpgPicWsEditor();
  renderQpgPicWsPreview();
}

function buildQpgPicWsSheetHtml() {
  if (!qpgPicWsState) return '';
  const schoolName = (document.getElementById('qpgPicWsSchool') || {}).value || 'SUCCESS ENGLISH MEDIUM SCHOOL, INDI';
  const ribbonTitle = (document.getElementById('qpgPicWsTitle') || {}).value || qpgPicWsState.title || 'WORKSHEET';
  const photoLogoEl = document.getElementById('appLogoAdminImg') || document.getElementById('school-logo');
  const logoSrc = (typeof qpgPaper !== 'undefined' && qpgPaper.logoDataUrl)
    ? qpgPaper.logoDataUrl
    : (typeof qpgSavedExamLogoUrl !== 'undefined' && qpgSavedExamLogoUrl ? qpgSavedExamLogoUrl : ((photoLogoEl && photoLogoEl.src) || ''));

  const renderImg = (it, sizePx = 56) => {
    const src = it.customImg || qpgTwemojiUrl(it.hex);
    return `
      <div style="width:${sizePx}px;height:${sizePx}px;display:flex;align-items:center;justify-content:center;margin:0 auto;">
        <img src="${src}" alt="${qpgEscape(it.label)}" style="max-width:100%;max-height:100%;object-fit:contain;"
          onerror="this.style.display='none';this.nextElementSibling.style.display='flex';">
        <span style="display:none;font-size:${Math.round(sizePx * 0.72)}px;line-height:1;align-items:center;justify-content:center;">${it.emoji}</span>
      </div>
    `;
  };

  const sec1Html = qpgPicWsState.sec1Rows.map((row, idx) => `
    <div class="pws-row1">
      <div class="pws-num">${idx + 1}</div>
      <div class="pws-items3">
        ${row.items.map(it => `
          <div class="pws-item3">
            <div class="pws-pic-row">
              ${renderImg(it, 54)}
              <div class="pws-tickbox"></div>
            </div>
            <div class="pws-lbl-pill">${qpgEscape(it.label)}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `).join('');

  const sec2Html = qpgPicWsState.sec2Rows.map((row, idx) => `
    <div class="pws-row2">
      <div class="pws-num">${idx + 1}</div>
      <div class="pws-prompt-pill">${qpgEscape(row.prompt)}</div>
      <div class="pws-items4">
        ${row.items.map(it => `
          <div class="pws-item4">
            <div class="pws-circle-ring">${renderImg(it, 44)}</div>
            <div class="pws-lbl-plain">${qpgEscape(it.label)}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `).join('');

  return `
    <div class="pws-page">
      <div class="pws-hdr">
        ${logoSrc ? `<img class="pws-logo" src="${qpgEscape(logoSrc)}" alt="Logo">` : ''}
        <div class="pws-hdr-main">
          <div class="pws-school">${qpgEscape(schoolName)}</div>
          <div class="pws-ribbon-wrap">
            <span class="pws-ribbon-accent"></span>
            <span class="pws-ribbon">${qpgEscape(ribbonTitle)}</span>
            <span class="pws-ribbon-accent"></span>
          </div>
        </div>
      </div>

      <div class="pws-meta-bar">
        <span>Class : <span class="pws-line" style="width:65px;"></span></span>
        <span>Name : <span class="pws-line" style="width:130px;"></span></span>
        <span>Roll No. : <span class="pws-line" style="width:45px;"></span></span>
        <span>Date : <span class="pws-line" style="width:72px;"></span></span>
      </div>

      <div class="pws-sec-hdr">
        <div class="pws-sec-pill">${qpgEscape(qpgPicWsState.sec1Heading)}</div>
        <div class="pws-marks-pill">${qpgPicWsState.sec1Rows.length} &times; 1 = ${qpgPicWsState.sec1Rows.length}</div>
      </div>
      <div class="pws-box">${sec1Html}</div>

      <div class="pws-sec-hdr" style="margin-top:10px;">
        <div class="pws-sec-pill">${qpgEscape(qpgPicWsState.sec2Heading)}</div>
        <div class="pws-marks-pill">${qpgPicWsState.sec2Rows.length} &times; 1 = ${qpgPicWsState.sec2Rows.length}</div>
      </div>
      <div class="pws-box">${sec2Html}</div>
    </div>
  `;
}

function getQpgPicWsStyles() {
  return `
    .pws-page {
      background: #ffffff;
      border: 2.2px solid #16a34a;
      border-radius: 14px;
      padding: 12px 14px;
      font-family: 'Segoe UI', Arial, sans-serif;
      color: #0f172a;
      box-sizing: border-box;
    }
    .pws-hdr {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 8px;
    }
    .pws-logo {
      width: 58px;
      height: 58px;
      object-fit: contain;
      flex-shrink: 0;
    }
    .pws-hdr-main {
      flex: 1;
      text-align: center;
    }
    .pws-school {
      font-size: 17px;
      font-weight: 900;
      color: #1e3a8a;
      letter-spacing: 0.4px;
      line-height: 1.15;
    }
    .pws-ribbon-wrap {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      margin-top: 4px;
    }
    .pws-ribbon {
      background: linear-gradient(135deg, #15803d, #16a34a);
      color: #ffffff;
      font-size: 13px;
      font-weight: 900;
      letter-spacing: 0.8px;
      padding: 3px 22px;
      border-radius: 4px;
    }
    .pws-ribbon-accent {
      display: inline-block;
      width: 6px;
      height: 22px;
      background: #eab308;
      transform: skewX(-16deg);
      border-radius: 2px;
    }
    .pws-meta-bar {
      border: 1.5px solid #2563eb;
      border-radius: 9px;
      padding: 6px 10px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 11px;
      font-weight: 700;
      margin-bottom: 10px;
      background: #f8fafc;
    }
    .pws-line {
      display: inline-block;
      border-bottom: 1.2px solid #334155;
      height: 11px;
    }
    .pws-sec-hdr {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 6px;
    }
    .pws-sec-pill {
      background: linear-gradient(135deg, #1e3a8a, #1d4ed8);
      color: #ffffff;
      font-weight: 800;
      font-size: 12.5px;
      padding: 4px 16px;
      border-radius: 999px;
    }
    .pws-marks-pill {
      background: #dcfce7;
      border: 1.2px solid #86efac;
      color: #14532d;
      font-weight: 800;
      font-size: 11.5px;
      padding: 3px 11px;
      border-radius: 8px;
    }
    .pws-box {
      border: 1.5px solid #86efac;
      border-radius: 12px;
      padding: 4px 10px;
      background: #ffffff;
    }
    .pws-row1 {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 7px 0;
      border-bottom: 1px solid #bbf7d0;
    }
    .pws-row1:last-child { border-bottom: none; }
    .pws-num {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      border: 1.8px solid #ec4899;
      color: #1e3a8a;
      font-weight: 900;
      font-size: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .pws-items3 {
      flex: 1;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }
    .pws-item3 {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
    }
    .pws-pic-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .pws-tickbox {
      width: 22px;
      height: 22px;
      border: 1.8px solid #1e3a8a;
      border-radius: 6px;
      background: #ffffff;
      flex-shrink: 0;
    }
    .pws-lbl-pill {
      background: #fef9c3;
      border: 1px solid #fde047;
      color: #0f172a;
      font-weight: 800;
      font-size: 10.5px;
      padding: 2px 12px;
      border-radius: 999px;
      text-align: center;
    }
    .pws-row2 {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 7px 0;
      border-bottom: 1px solid #bbf7d0;
    }
    .pws-row2:last-child { border-bottom: none; }
    .pws-prompt-pill {
      width: 102px;
      background: #f3e8ff;
      border: 1px solid #d8b4fe;
      color: #1e293b;
      font-weight: 800;
      font-size: 10.5px;
      padding: 7px 8px;
      border-radius: 10px;
      line-height: 1.25;
      flex-shrink: 0;
    }
    .pws-items4 {
      flex: 1;
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px;
    }
    .pws-item4 {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
    }
    .pws-circle-ring {
      width: 60px;
      height: 60px;
      border-radius: 50%;
      border: 1.6px dashed #1d4ed8;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #ffffff;
    }
    .pws-lbl-plain {
      font-weight: 800;
      font-size: 10.5px;
      color: #0f172a;
      text-align: center;
    }
  `;
}

function renderQpgPicWsPreview() {
  const host = document.getElementById('qpgPicWsPreviewHost');
  if (!host) return;
  host.innerHTML = `<style>${getQpgPicWsStyles()}</style>${buildQpgPicWsSheetHtml()}`;
}

function printQpgPictureWsPdf() {
  const sheetHtml = buildQpgPicWsSheetHtml();
  if (!sheetHtml) return;
  const fullHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Kids Picture Worksheet</title>
<style>
  @page { size: A4 portrait; margin: 10mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: #ffffff;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  ${getQpgPicWsStyles()}
</style>
</head>
<body>${sheetHtml}</body>
</html>`;

  const oldFrame = document.getElementById('qpgPicWsPrintFrame');
  if (oldFrame) oldFrame.remove();
  const iframe = document.createElement('iframe');
  iframe.id = 'qpgPicWsPrintFrame';
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow ? iframe.contentWindow.document : iframe.contentDocument;
  doc.open();
  doc.write(fullHtml);
  doc.close();

  const imgs = Array.from(doc.querySelectorAll('img'));
  let done = false;
  const doPrint = () => {
    if (done) return;
    done = true;
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } catch (_) {}
  };
  let remaining = imgs.filter(img => !img.complete).length;
  if (remaining === 0) {
    setTimeout(doPrint, 120);
  } else {
    const onOne = () => {
      remaining--;
      if (remaining <= 0) setTimeout(doPrint, 100);
    };
    imgs.forEach(img => {
      if (!img.complete) {
        img.onload = onOne;
        img.onerror = onOne;
      }
    });
    setTimeout(doPrint, 2500);
  }
}


/* ==========================================================================
   SHARED WHATSAPP EMOJI PICKER FOR PREPARE QUESTION PAPER (TEXT & IMAGE)
   ========================================================================== */
let qpgSharedEmojiMode = 'text';
let qpgSharedEmojiCat = 'all';
let qpgSharedEmojiTarget = null;
let qpgSharedEmojiSecIdx = null;
let qpgEmojiTargetInput = null;

document.addEventListener('focusin', (ev) => {
  const t = ev.target;
  if (!t || (t.tagName !== 'INPUT' && t.tagName !== 'TEXTAREA')) return;
  if (t.tagName === 'INPUT' && !['text', 'search', ''].includes((t.type || 'text').toLowerCase())) return;
  if (t.closest('#qpgSectionsList') || t.closest('#qpgSectionsContainer')) {
    qpgEmojiTargetInput = t;
  }
});

function qpgSetSharedEmojiMode(mode) {
  qpgSharedEmojiMode = mode;
  const imgBtn = document.getElementById('qpgEmojiModeImgBtn');
  const txtBtn = document.getElementById('qpgEmojiModeTextBtn');
  if (imgBtn) {
    const active = mode === 'direct-image';
    imgBtn.style.background = active ? '#16a34a' : '#1f2937';
    imgBtn.style.borderColor = active ? '#22c55e' : '#374151';
    imgBtn.style.color = active ? '#ffffff' : '#cbd5e1';
  }
  if (txtBtn) {
    const active = mode === 'text';
    txtBtn.style.background = active ? '#16a34a' : '#1f2937';
    txtBtn.style.borderColor = active ? '#22c55e' : '#374151';
    txtBtn.style.color = active ? '#ffffff' : '#cbd5e1';
  }
}

function openQpgSectionEmojiModal(secIdx) {
  qpgSharedEmojiSecIdx = secIdx;
  qpgSharedEmojiTarget = null;
  openQpgSharedEmojiModal('direct-image', null);
}

function openQpgSharedEmojiModal(mode = 'text', targetObj = null) {
  qpgSharedEmojiMode = mode;
  if (targetObj) qpgSharedEmojiTarget = targetObj;
  else if (mode !== 'direct-image') qpgSharedEmojiTarget = null;
  const modal = document.getElementById('qpgSharedEmojiModal');
  const searchInp = document.getElementById('qpgSharedEmojiSearch');
  const modeBar = document.getElementById('qpgSharedEmojiModeBar');
  if (modeBar) modeBar.style.display = mode === 'image' ? 'none' : 'flex';
  if (mode !== 'image') qpgSetSharedEmojiMode(mode);
  if (searchInp) searchInp.value = '';
  if (modal) modal.style.display = 'flex';
  renderQpgSharedEmojiCats();
  renderQpgSharedEmojiGrid();
}

function closeQpgSharedEmojiModal() {
  const modal = document.getElementById('qpgSharedEmojiModal');
  if (modal) modal.style.display = 'none';
}

function selectQpgSharedEmojiCat(catKey) {
  qpgSharedEmojiCat = catKey;
  renderQpgSharedEmojiCats();
  renderQpgSharedEmojiGrid();
}

function renderQpgSharedEmojiCats() {
  const wrap = document.getElementById('qpgSharedEmojiCats');
  if (!wrap) return;
  const tabs = [{ key: 'all', label: '✨ All' }, ...QPG_WHATSAPP_EMOJI_CATEGORIES];
  wrap.innerHTML = tabs.map(t => {
    const active = qpgSharedEmojiCat === t.key;
    return `<button type="button" onclick="selectQpgSharedEmojiCat('${t.key}')" style="padding:4px 9px;border-radius:8px;border:1px solid ${active ? '#22c55e' : '#374151'};background:${active ? '#16a34a' : '#111827'};color:${active ? '#ffffff' : '#cbd5e1'};font-size:0.72rem;font-weight:700;cursor:pointer;">${t.label}</button>`;
  }).join('');
}

function renderQpgSharedEmojiGrid() {
  const grid = document.getElementById('qpgSharedEmojiGrid');
  if (!grid) return;
  const q = String(document.getElementById('qpgSharedEmojiSearch')?.value || '').trim().toLowerCase();
  let html = '';
  QPG_WHATSAPP_EMOJI_CATEGORIES.forEach(cat => {
    if (qpgSharedEmojiCat !== 'all' && cat.key !== qpgSharedEmojiCat) return;
    const filtered = cat.items.filter(([emoji, name]) => !q || name.toLowerCase().includes(q) || emoji.includes(q));
    if (filtered.length === 0) return;
    html += `<div style="font-size:0.74rem;font-weight:800;color:#94a3b8;margin:6px 0 4px;">${cat.label}</div>`;
    html += `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(38px,1fr));gap:4px;margin-bottom:8px;">`;
    html += filtered.map(([emoji, name]) => `
      <button type="button" title="${qpgEscape(name)}" onclick="pickQpgSharedEmoji('${emoji}')"
        style="border:none;background:transparent;border-radius:7px;padding:4px 0;font-size:1.45rem;cursor:pointer;line-height:1.15;"
        onmouseenter="this.style.background='#334155'" onmouseleave="this.style.background='transparent'">${emoji}</button>
    `).join('');
    html += `</div>`;
  });
  grid.innerHTML = html || '<div style="text-align:center;color:#94a3b8;font-size:0.78rem;padding:14px;">No matching emoji found.</div>';
}

async function qpgBuildEmojiDataUrl(emoji) {
  const hex = qpgEmojiToTwemojiHex(emoji);
  try {
    const resp = await fetch(qpgTwemojiUrl(hex));
    if (resp.ok) {
      let svgText = await resp.text();
      if (!/\bwidth\s*=/.test(svgText)) {
        svgText = svgText.replace(/<svg/i, '<svg width="360" height="360"');
      }
      const b64 = btoa(unescape(encodeURIComponent(svgText)));
      return `data:image/svg+xml;base64,${b64}`;
    }
  } catch (_) {}
  const c = document.createElement('canvas');
  c.width = 360;
  c.height = 360;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 360, 360);
  ctx.font = '240px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, 180, 195);
  return c.toDataURL('image/png');
}

let qpgEmojiStripTokens = [];

function renderQpgEmojiStripBar() {
  const bar = document.getElementById('qpgEmojiStripBar');
  const toksEl = document.getElementById('qpgEmojiStripTokens');
  const chk = document.getElementById('qpgEmojiBuildStripChk');
  const show = (chk && chk.checked) || qpgEmojiStripTokens.length > 0;
  if (bar) bar.style.display = show ? 'flex' : 'none';
  if (toksEl) {
    toksEl.textContent = qpgEmojiStripTokens.length > 0
      ? qpgEmojiStripTokens.join(' ')
      : 'Click emojis or + / − / = to build strip...';
  }
}

function qpgAddEmojiStripOp(op) {
  const chk = document.getElementById('qpgEmojiBuildStripChk');
  if (chk) chk.checked = true;
  qpgEmojiStripTokens.push(op);
  renderQpgEmojiStripBar();
}

function qpgClearEmojiStrip() {
  qpgEmojiStripTokens = [];
  renderQpgEmojiStripBar();
}

async function qpgBuildEmojiStripDataUrl(tokens) {
  const list = Array.isArray(tokens) && tokens.length > 0 ? tokens : ['😀'];
  const cellW = 74;
  const h = 84;
  const w = Math.max(84, list.length * cellW + 16);
  const ops = new Set(['+', '−', '-', '×', '÷', '=', '☐', '?']);

  const cache = {};
  const uniqueEmojis = [...new Set(list.filter(t => !ops.has(t)))];
  await Promise.all(uniqueEmojis.map(async (em) => {
    const hex = qpgEmojiToTwemojiHex(em);
    try {
      const resp = await fetch(qpgTwemojiUrl(hex));
      if (resp.ok) {
        let svg = await resp.text();
        const m = svg.match(/<svg[^>]*>([\s\S]*?)<\/svg>/i);
        const vb = (svg.match(/viewBox=["']([^"']+)["']/i) || [])[1] || '0 0 36 36';
        if (m) cache[em] = { vb, inner: m[1] };
      }
    } catch (_) {}
  }));

  let body = '';
  list.forEach((tok, idx) => {
    const x = 8 + idx * cellW;
    if (tok === '☐') {
      body += `<rect x="${x + 14}" y="18" width="46" height="46" rx="7" fill="#ffffff" stroke="#0f172a" stroke-width="3"/>`;
    } else if (ops.has(tok)) {
      body += `<text x="${x + cellW / 2}" y="54" text-anchor="middle" font-family="Arial, sans-serif" font-size="42" font-weight="900" fill="#0f172a">${qpgEscape(tok)}</text>`;
    } else if (cache[tok]) {
      body += `<svg x="${x + 7}" y="12" width="60" height="60" viewBox="${cache[tok].vb}">${cache[tok].inner}</svg>`;
    } else {
      body += `<text x="${x + cellW / 2}" y="58" text-anchor="middle" font-family="Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, sans-serif" font-size="50">${tok}</text>`;
    }
  });

  const fullSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#ffffff" fill-opacity="0"/>${body}</svg>`;
  const b64 = btoa(unescape(encodeURIComponent(fullSvg)));
  return {
    dataUrl: `data:image/svg+xml;base64,${b64}`,
    widthCm: Number(Math.min(15, Math.max(2, list.length * 1.15)).toFixed(2)),
    heightCm: 1.5
  };
}

async function qpgApplyEmojiImageResult(tokens) {
  const list = Array.isArray(tokens) && tokens.length > 0 ? tokens : ['😀'];
  closeQpgSharedEmojiModal();
  const built = list.length === 1 && !['+', '−', '-', '×', '÷', '=', '☐', '?'].includes(list[0])
    ? { dataUrl: await qpgBuildEmojiDataUrl(list[0]), widthCm: 2, heightCm: 2 }
    : await qpgBuildEmojiStripDataUrl(list);

  if (qpgSharedEmojiMode === 'image') {
    qpgLoadImgToCropCanvas(built.dataUrl, true);
    return;
  }

  let target = qpgSharedEmojiTarget;
  if (!target && typeof qpgSharedEmojiSecIdx === 'number' && qpgPaper.sections[qpgSharedEmojiSecIdx]) {
    const sec = qpgPaper.sections[qpgSharedEmojiSecIdx];
    sec.questions = sec.questions || [];
    let qIdx = sec.questions.findIndex(q => !q || !q.image || !q.image.dataUrl);
    if (qIdx < 0) {
      if (sec.mode === 'pictures') {
        sec.questions.push({ text: '', marks: sec.marksEach || 1, image: null, options: [], pairs: [], subQuestions: [] });
        qIdx = sec.questions.length - 1;
      } else {
        qIdx = Math.max(0, sec.questions.length - 1);
        if (sec.questions.length === 0) {
          sec.questions.push({ text: '', marks: sec.marksEach || 1, image: null, options: [], pairs: [], subQuestions: [] });
        }
      }
    }
    target = { secIdx: qpgSharedEmojiSecIdx, qIdx };
  }
  const ref = target ? qpgGetImageObjRef(target) : null;
  if (ref && ref.parent) {
    qpgPushUndoState();
    ref.parent[ref.key] = { dataUrl: built.dataUrl, widthCm: built.widthCm, heightCm: built.heightCm, rotateDeg: 0 };
    qpgSelectedImgTarget = target;
    renderQpgSections();
    scheduleQpgPreviewRefresh();
    if (typeof showCopyNotification === 'function') {
      showCopyNotification(`Added ${list.join(' ')} as resizable image! Drag any corner/side circle to resize.`);
    }
  }
}

async function qpgCommitEmojiStrip() {
  if (qpgEmojiStripTokens.length === 0) return;
  const tokens = [...qpgEmojiStripTokens];
  qpgEmojiStripTokens = [];
  const chk = document.getElementById('qpgEmojiBuildStripChk');
  if (chk) chk.checked = false;
  renderQpgEmojiStripBar();
  if (qpgSharedEmojiMode === 'text') {
    await qpgInsertTextIntoTarget(tokens.join(' '));
    return;
  }
  await qpgApplyEmojiImageResult(tokens);
}

async function qpgInsertTextIntoTarget(str) {
  const target = (qpgEmojiTargetInput && document.body.contains(qpgEmojiTargetInput))
    ? qpgEmojiTargetInput
    : document.querySelector('#qpgSectionsList input[type="text"], #qpgSectionsList textarea, #qpgSectionsContainer input[type="text"], #qpgSectionsContainer textarea');

  if (!target) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(str).catch(() => {});
    }
    if (typeof showCopyNotification === 'function') showCopyNotification(`Copied ${str} — paste into any question!`);
    closeQpgSharedEmojiModal();
    return;
  }

  const start = typeof target.selectionStart === 'number' ? target.selectionStart : target.value.length;
  const end = typeof target.selectionEnd === 'number' ? target.selectionEnd : target.value.length;
  target.value = target.value.slice(0, start) + str + target.value.slice(end);
  target.dispatchEvent(new Event('input', { bubbles: true }));
  closeQpgSharedEmojiModal();
  target.focus();
  if (typeof target.setSelectionRange === 'function') {
    const pos = start + str.length;
    target.setSelectionRange(pos, pos);
  }
}

async function pickQpgSharedEmoji(emoji) {
  const repeat = Math.max(1, Math.min(15, parseInt(document.getElementById('qpgEmojiRepeatCount')?.value || '1', 10) || 1));
  const repeated = Array.from({ length: repeat }, () => emoji);
  const buildStrip = !!document.getElementById('qpgEmojiBuildStripChk')?.checked;

  if (buildStrip) {
    qpgEmojiStripTokens.push(...repeated);
    renderQpgEmojiStripBar();
    return;
  }

  if (qpgSharedEmojiMode === 'image' || qpgSharedEmojiMode === 'direct-image') {
    await qpgApplyEmojiImageResult(repeated);
    return;
  }

  await qpgInsertTextIntoTarget(repeated.join(' '));
}
