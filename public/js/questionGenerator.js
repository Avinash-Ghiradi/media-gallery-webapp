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
  instructions: 'Answer all questions. Neatness carries marks.',
  sections: []
};

let qpgCropTarget = null; // { secIdx, qIdx, subIdx, optIdx, matchSide }
let qpgCropImageObj = null;
let qpgCropRect = { x: 0, y: 0, w: 0, h: 0 };
let qpgCropDragMode = null; // 'new' | 'move'
let qpgCropDragStart = { x: 0, y: 0, rectX: 0, rectY: 0 };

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
  return 'standard';
}

function qpgDefaultHeading(qType) {
  const t = String(qType || '').trim();
  const l = t.toLowerCase();
  if (l === 'mcq') return 'Choose the correct answer:';
  if (l.includes('fill in the blank')) return 'Fill in the blanks:';
  if (l.includes('true / false') || l.includes('true/false')) return 'Write True or False:';
  if (l.includes('match')) return 'Match the following:';
  if (l.includes('one word')) return 'Answer in one word / sentence:';
  if (l.includes('short answer')) return 'Answer the following in short:';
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

  const exams = exData.examNames || [];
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

  if (qpgPaper.sections.length === 0) {
    onQpgContextChanged(true);
  } else {
    renderQpgSections();
  }
}

function populateQpgSubjects(keepVal = '') {
  const clsSel = document.getElementById('qpgClassName');
  const subSel = document.getElementById('qpgSubject');
  if (!subSel || !exData) return;

  const selectedClass = clsSel ? clsSel.value : '';
  const classSubs = (exData.classSubjectsMap && selectedClass && exData.classSubjectsMap[selectedClass])
    ? exData.classSubjectsMap[selectedClass]
    : (exData.subjects || []);

  const current = keepVal || subSel.value;
  subSel.innerHTML = '<option value="">Select Subject</option>' +
    classSubs.map(s => `<option value="${qpgEscape(s)}">${qpgEscape(s)}</option>`).join('');
  if (current && classSubs.includes(current)) subSel.value = current;
  else if (classSubs.length > 0) subSel.value = classSubs[0];
}

function populateQpgSectionTypePicker() {
  const picker = document.getElementById('qpgAddSectionType');
  if (!picker) return;
  const subject = (document.getElementById('qpgSubject') || {}).value || '';
  const types = (typeof getQuestionTypesForSubject === 'function')
    ? getQuestionTypesForSubject(subject)
    : ['MCQ', 'Fill in the Blanks', 'True / False', 'Match the Following', 'Short Answer', 'Long Answer'];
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

  // Auto-fill timetable date & blueprint metadata if available
  const matchingPattern = (exData && Array.isArray(exData.examPatterns))
    ? exData.examPatterns.find(p =>
        p.examName.toLowerCase() === examName.toLowerCase() &&
        p.className.toLowerCase() === className.toLowerCase() &&
        p.subject.toLowerCase() === subject.toLowerCase()
      )
    : null;

  if (matchingPattern) {
    qpgPaper.examDate = matchingPattern.examDate || '';
    qpgPaper.duration = matchingPattern.duration || '1 Hour';
    qpgPaper.maxMarks = Number(matchingPattern.maxMarks || 25);
    if (matchingPattern.instructions) qpgPaper.instructions = matchingPattern.instructions;
  }

  // Check if a saved question paper already exists for this Exam + Class + Subject
  const savedIdx = (exData && Array.isArray(exData.savedQuestionPapers))
    ? exData.savedQuestionPapers.find(s =>
        s.examName.toLowerCase() === examName.toLowerCase() &&
        s.className.toLowerCase() === className.toLowerCase() &&
        s.subject.toLowerCase() === subject.toLowerCase()
      )
    : null;

  if (savedIdx) {
    await loadSavedQuestionPaperByMeta(examName, className, subject, savedIdx.fileId, silent);
    return;
  }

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

  const questions = [];
  for (let i = 0; i < cnt; i++) {
    questions.push({
      text: '',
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
  return {
    questionType: qType,
    heading: qpgDefaultHeading(qType),
    mode,
    marksEach: mEach,
    questions
  };
}

function syncQpgMetaInputs() {
  const dateEl = document.getElementById('qpgExamDate');
  const durEl = document.getElementById('qpgDuration');
  const maxEl = document.getElementById('qpgMaxMarks');
  const instEl = document.getElementById('qpgInstructions');
  if (dateEl) dateEl.value = qpgPaper.examDate || '';
  if (durEl) durEl.value = qpgPaper.duration || '1 Hour';
  if (maxEl) maxEl.value = qpgPaper.maxMarks || 25;
  if (instEl) instEl.value = qpgPaper.instructions || '';
}

function readQpgMetaInputs() {
  qpgPaper.examName = (document.getElementById('qpgExamName') || {}).value || '';
  qpgPaper.className = (document.getElementById('qpgClassName') || {}).value || '';
  qpgPaper.subject = (document.getElementById('qpgSubject') || {}).value || '';
  qpgPaper.examDate = (document.getElementById('qpgExamDate') || {}).value || '';
  qpgPaper.duration = (document.getElementById('qpgDuration') || {}).value || '1 Hour';
  qpgPaper.maxMarks = Number((document.getElementById('qpgMaxMarks') || {}).value || 25);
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
  const sec = qpgCreateSectionFromBlueprint(qType, qpgDetectSectionMode(qType) === 'match' ? 4 : 1, 1);
  qpgPaper.sections.push(sec);
  renderQpgSections();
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
  const q = sec && sec.questions[target.qIdx];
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

function qpgRenderImageWidget(imgObj, targetExpr) {
  if (!imgObj || !imgObj.dataUrl) {
    return `
      <button type="button" class="qpg-img-add-btn" onclick="openQpgImageModal(${targetExpr})">
        <i class="fas fa-camera"></i> + Image (2×2 cm)
      </button>
    `;
  }
  const w = Number(imgObj.widthCm || 2).toFixed(2).replace(/\.00$/, '');
  const h = Number(imgObj.heightCm || 2).toFixed(2).replace(/\.00$/, '');
  return `
    <div class="qpg-img-box" style="width:${w}cm;height:${h}cm;" data-target='${targetExpr}'>
      <img src="${imgObj.dataUrl}" alt="Question diagram" draggable="false">
      <span class="qpg-img-size-badge">${w}×${h} cm</span>
      <div class="qpg-img-actions">
        <button type="button" title="Reset 2×2 cm" onclick="qpgResetImageSize(${targetExpr})">2×2</button>
        <button type="button" title="Change / Crop" onclick="openQpgImageModal(${targetExpr})"><i class="fas fa-crop-alt"></i></button>
        <button type="button" title="Remove Image" onclick="qpgRemoveImage(${targetExpr})">×</button>
      </div>
      <div class="qpg-img-resize-handle" title="Drag to resize"
           onmousedown="startQpgImageResize(event, ${targetExpr})"
           ontouchstart="startQpgImageResize(event, ${targetExpr})">↘</div>
    </div>
  `;
}

function qpgResetImageSize(target) {
  const ref = qpgGetImageObjRef(target);
  if (!ref || !ref.parent[ref.key]) return;
  ref.parent[ref.key].widthCm = 2;
  ref.parent[ref.key].heightCm = 2;
  renderQpgSections();
}

function qpgRemoveImage(target) {
  const ref = qpgGetImageObjRef(target);
  if (!ref) return;
  ref.parent[ref.key] = null;
  renderQpgSections();
}

function startQpgImageResize(ev, target) {
  ev.preventDefault();
  ev.stopPropagation();
  const handle = ev.currentTarget;
  const box = handle.closest('.qpg-img-box');
  if (!box) return;
  const ref = qpgGetImageObjRef(target);
  if (!ref || !ref.parent[ref.key]) return;

  const pt = ev.touches ? ev.touches[0] : ev;
  const startX = pt.clientX;
  const startY = pt.clientY;
  const startW = box.getBoundingClientRect().width;
  const startH = box.getBoundingClientRect().height;
  const PX_PER_CM = 37.795;

  const badge = box.querySelector('.qpg-img-size-badge');

  const onMove = (moveEv) => {
    const mPt = moveEv.touches ? moveEv.touches[0] : moveEv;
    const newWpx = Math.max(38, Math.min(560, startW + (mPt.clientX - startX)));
    const newHpx = Math.max(38, Math.min(560, startH + (mPt.clientY - startY)));
    const wCm = Math.round((newWpx / PX_PER_CM) * 10) / 10;
    const hCm = Math.round((newHpx / PX_PER_CM) * 10) / 10;
    box.style.width = `${wCm}cm`;
    box.style.height = `${hCm}cm`;
    ref.parent[ref.key].widthCm = wCm;
    ref.parent[ref.key].heightCm = hCm;
    if (badge) badge.textContent = `${wCm}×${hCm} cm`;
  };

  const onEnd = () => {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onEnd);
    document.removeEventListener('touchmove', onMove);
    document.removeEventListener('touchend', onEnd);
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
        No sections yet. Select a Question Type above and click <strong>+ Add Section</strong>, or click <strong>Import Blueprint</strong>.
      </div>
    `;
    updateQpgTotalBadge();
    return;
  }

  container.innerHTML = qpgPaper.sections.map((sec, secIdx) => {
    const secMarks = (sec.questions || []).reduce((s, q) => s + (Number(q.marks) || 0), 0);
    return `
      <div class="qpg-section-card">
        <div class="qpg-section-head">
          <div style="display:flex;align-items:center;gap:8px;flex:1;flex-wrap:wrap;">
            <span class="qpg-roman-badge">${roman[secIdx] || (secIdx + 1)}.</span>
            <input type="text" value="${qpgEscape(sec.heading)}" placeholder="Section heading..."
              oninput="qpgPaper.sections[${secIdx}].heading = this.value"
              style="flex:1;min-width:180px;padding:6px 10px;border:1px solid #cbd5e1;border-radius:6px;font-weight:700;font-size:0.86rem;">
            <span class="qpg-type-tag">${qpgEscape(sec.questionType)}</span>
            <span class="qpg-marks-tag">${secMarks} Marks</span>
          </div>
          <button type="button" class="lc-inline-btn" onclick="qpgRemoveSection(${secIdx})" style="padding:4px 8px;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;font-size:0.74rem;font-weight:700;">
            <i class="fas fa-trash"></i>
          </button>
        </div>

        <div class="qpg-questions-list">
          ${(sec.questions || []).map((q, qIdx) => {
            const qTarget = `{secIdx:${secIdx},qIdx:${qIdx}}`;
            return `
              <div class="qpg-question-box">
                <div style="display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap;">
                  <span style="font-weight:800;color:#1e293b;padding-top:6px;">${qIdx + 1}.</span>
                  <div style="flex:1;min-width:200px;">
                    <textarea rows="2" placeholder="Enter question ${qIdx + 1}..."
                      oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].text = this.value"
                      style="width:100%;padding:7px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.84rem;resize:vertical;">${qpgEscape(q.text)}</textarea>
                    <div style="margin-top:6px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                      ${qpgRenderImageWidget(q.image, qTarget)}
                      ${sec.mode !== 'match' ? `
                        <button type="button" class="qpg-mini-btn" onclick="qpgAddSubQuestion(${secIdx}, ${qIdx})">
                          <i class="fas fa-level-down-alt"></i> + Sub-Question
                        </button>
                      ` : ''}
                    </div>
                  </div>
                  <div style="display:flex;align-items:center;gap:4px;">
                    <input type="number" min="0" step="0.25" value="${q.marks ?? 1}" title="Marks"
                      oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].marks = parseFloat(this.value)||0; updateQpgTotalBadge();"
                      style="width:54px;padding:5px;border:1px solid #cbd5e1;border-radius:6px;text-align:center;font-weight:700;font-size:0.78rem;">
                    <span style="font-size:0.72rem;color:#64748b;">M</span>
                    <button type="button" onclick="qpgRemoveQuestion(${secIdx}, ${qIdx})" title="Delete Question"
                      style="width:26px!important;height:26px;padding:0;border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:6px;cursor:pointer;">×</button>
                  </div>
                </div>

                ${sec.mode === 'mcq' && Array.isArray(q.options) ? `
                  <div class="qpg-mcq-grid">
                    ${q.options.map((opt, optIdx) => `
                      <div class="qpg-mcq-opt">
                        <span class="qpg-opt-badge">${qpgEscape(opt.label || String.fromCharCode(65 + optIdx))}</span>
                        <div style="flex:1;min-width:0;">
                          <input type="text" value="${qpgEscape(opt.text)}" placeholder="Option ${qpgEscape(opt.label || '')}..."
                            oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].options[${optIdx}].text = this.value"
                            style="width:100%;padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.78rem;margin-bottom:4px;">
                          ${qpgRenderImageWidget(opt.image, `{secIdx:${secIdx},qIdx:${qIdx},optIdx:${optIdx}}`)}
                        </div>
                      </div>
                    `).join('')}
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
                            oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].pairs[${pIdx}].leftText = this.value"
                            style="width:100%;padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.78rem;margin-bottom:4px;">
                          ${qpgRenderImageWidget(pair.leftImage, `{secIdx:${secIdx},qIdx:${qIdx},pairIdx:${pIdx},matchSide:'left'}`)}
                        </div>
                        <div class="qpg-match-cell">
                          <input type="text" value="${qpgEscape(pair.rightText)}" placeholder="Match ${String.fromCharCode(97 + pIdx)}..."
                            oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].pairs[${pIdx}].rightText = this.value"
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
                            oninput="qpgPaper.sections[${secIdx}].questions[${qIdx}].subQuestions[${subIdx}].text = this.value"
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
          }).join('')}
        </div>

        <button type="button" class="qpg-mini-btn" style="margin-top:8px;" onclick="qpgAddQuestion(${secIdx})">
          <i class="fas fa-plus-circle"></i> Add Question to Section
        </button>
      </div>
    `;
  }).join('');

  updateQpgTotalBadge();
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
  reader.onload = () => {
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
      const scale = Math.min(maxW / img.width, 340 / img.height, 1);
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);

      // Default centered square focus box (70% of shortest side)
      const side = Math.round(Math.min(canvas.width, canvas.height) * 0.7);
      qpgCropRect = {
        x: Math.round((canvas.width - side) / 2),
        y: Math.round((canvas.height - side) / 2),
        w: side,
        h: side
      };
      drawQpgCropCanvas();
    };
    img.src = reader.result;
  };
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
    ctx.lineWidth = 2;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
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

  const onStart = (ev) => {
    if (!qpgCropImageObj) return;
    ev.preventDefault();
    const pt = getQpgCanvasCoords(ev, canvas);
    const r = qpgCropRect;
    if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) {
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
    ref.parent[ref.key] = { dataUrl, widthCm: 2, heightCm: 2 };
  }
  closeQpgImageModal();
  renderQpgSections();
}

/* ==========================================================================
   SAVE, LOAD & PRINT GENERATED QUESTION PAPER
   ========================================================================== */

async function saveGeneratedQuestionPaper() {
  readQpgMetaInputs();
  if (!qpgPaper.examName || !qpgPaper.className || !qpgPaper.subject) {
    showStatus('Please select Exam Name, Class, and Subject first.', 'error');
    return;
  }
  const btn = document.getElementById('qpgSaveBtn');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';
  }
  try {
    const res = await apiCall('/api/examination/generator/save', 'POST', {
      examName: qpgPaper.examName,
      className: qpgPaper.className,
      subject: qpgPaper.subject,
      title: `${qpgPaper.examName} - ${qpgPaper.className} ${qpgPaper.subject}`,
      paperData: qpgPaper
    });
    if (res && res.status === 'success') {
      if (exData) {
        if (!Array.isArray(exData.savedQuestionPapers)) exData.savedQuestionPapers = [];
        const idx = exData.savedQuestionPapers.findIndex(s =>
          s.examName.toLowerCase() === qpgPaper.examName.toLowerCase() &&
          s.className.toLowerCase() === qpgPaper.className.toLowerCase() &&
          s.subject.toLowerCase() === qpgPaper.subject.toLowerCase()
        );
        const meta = {
          paperId: res.paperId,
          examName: qpgPaper.examName,
          className: qpgPaper.className,
          subject: qpgPaper.subject,
          title: `${qpgPaper.examName} - ${qpgPaper.className} ${qpgPaper.subject}`,
          fileId: res.fileId,
          updatedAt: res.updatedAt
        };
        if (idx >= 0) exData.savedQuestionPapers[idx] = meta;
        else exData.savedQuestionPapers.unshift(meta);
      }
      renderQpgSavedList();
      showStatus(`Saved all questions for ${qpgPaper.className} ${qpgPaper.subject}!`, 'success');
    } else {
      showStatus((res && res.message) || 'Failed to save question paper.', 'error');
    }
  } catch (err) {
    showStatus('Error saving question paper: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-save"></i> Save All Questions';
    }
  }
}

async function loadSavedQuestionPaperByMeta(examName, className, subject, fileId = '', silent = false) {
  try {
    const q = new URLSearchParams({ examName, className, subject, fileId });
    const res = await apiCall(`/api/examination/generator/load?${q.toString()}`);
    if (res && res.status === 'success' && res.paperData) {
      qpgPaper = res.paperData;
      const examSel = document.getElementById('qpgExamName');
      const clsSel = document.getElementById('qpgClassName');
      const subSel = document.getElementById('qpgSubject');
      if (examSel) examSel.value = qpgPaper.examName || examName;
      if (clsSel) clsSel.value = qpgPaper.className || className;
      populateQpgSubjects(qpgPaper.subject || subject);
      if (subSel) subSel.value = qpgPaper.subject || subject;
      syncQpgMetaInputs();
      renderQpgSections();
      if (!silent) showStatus(`Loaded saved paper for ${className} ${subject}.`, 'success');
    }
  } catch (err) {
    if (!silent) showStatus('Could not load saved question paper.', 'error');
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
  el.innerHTML = list.map(s => `
    <button type="button" class="qpg-saved-chip" onclick="loadSavedQuestionPaperByMeta('${qpgEscape(s.examName)}','${qpgEscape(s.className)}','${qpgEscape(s.subject)}','${qpgEscape(s.fileId)}', false)">
      <i class="fas fa-file-alt"></i> ${qpgEscape(s.className)} • ${qpgEscape(s.subject)} <span style="opacity:0.7;">(${qpgEscape(s.examName)})</span>
    </button>
  `).join('');
}

function printGeneratedQuestionPaper() {
  readQpgMetaInputs();
  const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  const subLetters = 'abcdefghijklmnopqrstuvwxyz';

  const imgHtml = (imgObj) => {
    if (!imgObj || !imgObj.dataUrl) return '';
    const w = Number(imgObj.widthCm || 2);
    const h = Number(imgObj.heightCm || 2);
    return `<div style="margin:4px 0;"><img src="${imgObj.dataUrl}" style="width:${w}cm;height:${h}cm;object-fit:contain;display:inline-block;"></div>`;
  };

  const sectionsHtml = (qpgPaper.sections || []).map((sec, sIdx) => {
    const secMarks = (sec.questions || []).reduce((s, q) => s + (Number(q.marks) || 0), 0);
    const qsHtml = (sec.questions || []).map((q, qIdx) => {
      let bodyHtml = `<div><strong>${qIdx + 1}.</strong> ${qpgEscape(q.text || '')}${q.marks ? ` <span style="float:right;font-size:11px;font-weight:700;">[${q.marks}]</span>` : ''}</div>`;
      bodyHtml += imgHtml(q.image);

      if (sec.mode === 'mcq' && Array.isArray(q.options)) {
        bodyHtml += `<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px 18px;margin:6px 0 8px 18px;">` +
          q.options.map((opt, oIdx) => `<div><strong>${qpgEscape(opt.label || String.fromCharCode(65 + oIdx))})</strong> ${qpgEscape(opt.text || '')}${imgHtml(opt.image)}</div>`).join('') +
          `</div>`;
      }

      if (sec.mode === 'match' && Array.isArray(q.pairs)) {
        bodyHtml += `<table style="width:100%;border-collapse:collapse;margin:6px 0 8px 0;font-size:13px;">` +
          `<thead><tr><th style="text-align:left;border:1px solid #334155;padding:5px 8px;width:50%;">Column A</th><th style="text-align:left;border:1px solid #334155;padding:5px 8px;width:50%;">Column B</th></tr></thead><tbody>` +
          q.pairs.map((p, pIdx) => `<tr>
            <td style="border:1px solid #cbd5e1;padding:5px 8px;vertical-align:top;">${pIdx + 1}. ${qpgEscape(p.leftText || '')}${imgHtml(p.leftImage)}</td>
            <td style="border:1px solid #cbd5e1;padding:5px 8px;vertical-align:top;">${String.fromCharCode(97 + pIdx)}) ${qpgEscape(p.rightText || '')}${imgHtml(p.rightImage)}</td>
          </tr>`).join('') +
          `</tbody></table>`;
      }

      if (Array.isArray(q.subQuestions) && q.subQuestions.length > 0) {
        bodyHtml += `<div style="margin:4px 0 6px 20px;">` +
          q.subQuestions.map((sq, subIdx) => `<div style="margin-bottom:4px;"><strong>${subLetters[subIdx] || (subIdx + 1)})</strong> ${qpgEscape(sq.text || '')}${imgHtml(sq.image)}</div>`).join('') +
          `</div>`;
      }

      return `<div style="margin-bottom:10px;page-break-inside:avoid;">${bodyHtml}</div>`;
    }).join('');

    return `
      <div style="margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;font-weight:800;font-size:14px;border-bottom:1px solid #94a3b8;padding-bottom:3px;margin-bottom:8px;">
          <span>${roman[sIdx] || (sIdx + 1)}. ${qpgEscape(sec.heading || sec.questionType)}</span>
          <span>(${secMarks} Marks)</span>
        </div>
        ${qsHtml}
      </div>
    `;
  }).join('');

  const dateText = qpgPaper.examDate && typeof formatExDateDMY === 'function' ? formatExDateDMY(qpgPaper.examDate) : (qpgPaper.examDate || '');
  const printHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${qpgEscape(qpgPaper.className)} - ${qpgEscape(qpgPaper.subject)}</title>
    <style>
      @page { size: A4; margin: 14mm; }
      body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; font-size: 13px; line-height: 1.45; margin: 0; }
      .hdr { text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 10px; }
      .hdr h1 { margin: 0; font-size: 19px; letter-spacing: 0.5px; }
      .hdr h2 { margin: 3px 0 0; font-size: 14px; font-weight: 700; }
      .meta { display: flex; justify-content: space-between; font-weight: 700; font-size: 12.5px; margin-bottom: 8px; flex-wrap: wrap; gap: 6px; }
      .inst { font-style: italic; font-size: 12px; margin-bottom: 12px; color: #334155; }
    </style>
  </head><body>
    <div class="hdr">
      <h1>SUCCESS SCHOOL, INDI</h1>
      <h2>${qpgEscape(qpgPaper.examName || 'Examination')}</h2>
    </div>
    <div class="meta">
      <span>Class: ${qpgEscape(qpgPaper.className)}</span>
      <span>Subject: ${qpgEscape(qpgPaper.subject)}</span>
      ${dateText ? `<span>Date: ${qpgEscape(dateText)}</span>` : ''}
      <span>Time: ${qpgEscape(qpgPaper.duration || '1 Hour')}</span>
      <span>Max Marks: ${qpgPaper.maxMarks || 25}</span>
    </div>
    ${qpgPaper.instructions ? `<div class="inst"><strong>Instructions:</strong> ${qpgEscape(qpgPaper.instructions)}</div>` : ''}
    ${sectionsHtml}
  </body></html>`;

  const w = window.open('', '_blank', 'width=900,height=700');
  if (!w) {
    showStatus('Please allow popups to print/save PDF.', 'warning');
    return;
  }
  w.document.open();
  w.document.write(printHtml);
  w.document.close();
  w.onload = () => {
    setTimeout(() => w.print(), 250);
  };
}
