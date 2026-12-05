const fs = require('fs');
const path = require('path');
let createCanvas = null;
try {
  ({ createCanvas } = require('canvas'));
} catch (e) {}
const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  AlignmentType,
  ImageRun,
  VerticalAlign,
  UnderlineType,
  Footer,
  PageNumber,
  ShadingType,
  TabStopType
} = require('docx');

function parseDataUrlToBuffer(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const m = dataUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!m) return null;
  const ext = m[1].toLowerCase().includes('png') ? 'png' : 'jpg';
  return { buffer: Buffer.from(m[2], 'base64'), type: ext };
}

function getPhotoLogoBuffer() {
  const candidates = [
    path.join(__dirname, '..', 'public', 'custom-exam-logo.png'),
    path.join(__dirname, '..', 'public', 'custom-photo-logo.png'),
    path.join(__dirname, '..', 'public', 'custom-logo.png'),
    path.join(__dirname, '..', 'public', 'icon-192.png')
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      try {
        return fs.readFileSync(p);
      } catch (e) {}
    }
  }
  return null;
}

function formatMarkFrac(val) {
  const n = Math.round((Number(val) || 0) * 100) / 100;
  if (Math.abs(n - 0.5) < 0.01) return '½';
  if (Math.abs(n - 0.25) < 0.01) return '¼';
  if (Math.abs(n - 0.75) < 0.01) return '¾';
  if (Math.abs(n - 1.5) < 0.01) return '1½';
  return String(n);
}

function formatDateDMY(iso) {
  const s = String(iso || '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
}

function makeImageParagraph(imgObj, indentLeft = 240) {
  if (!imgObj || !imgObj.dataUrl) return null;
  const parsed = parseDataUrlToBuffer(imgObj.dataUrl);
  if (!parsed) return null;
  const wPx = Math.max(24, Math.min(500, Math.round((Number(imgObj.widthCm || 2)) * 37.8)));
  const hPx = Math.max(24, Math.min(500, Math.round((Number(imgObj.heightCm || 2)) * 37.8)));
  return new Paragraph({
    indent: { left: indentLeft },
    spacing: { before: 60, after: 60 },
    children: [
      new ImageRun({
        data: parsed.buffer,
        transformation: { width: wPx, height: hPx },
        type: parsed.type
      })
    ]
  });
}

const thinBorder = { style: BorderStyle.SINGLE, size: 6, color: '0F172A' };
const doublePageBorder = { style: BorderStyle.THICK_THIN_SMALL_GAP, size: 12, space: 4, color: '000000' };
const dottedBorder = { style: BorderStyle.DOTTED, size: 4, color: '94A3B8' };
const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };

function getPngDimensions(buf) {
  if (buf && buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) {
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  return { w: 420, h: 90 };
}

async function buildQuestionPaperDocxBuffer(paper = {}) {
  const children = [];
  const basePt = Math.max(8, Math.min(18, Number(paper.fontSizePt || 10)));
  const normSz = Math.round(basePt * 2); // 12pt -> 24 half-pt
  const boldSz = Math.round((basePt + 2) * 2); // 14pt -> 28 half-pt
  const customLogo = parseDataUrlToBuffer(paper.logoDataUrl);
  const logoBuf = customLogo ? customLogo.buffer : getPhotoLogoBuffer();
  const logoType = customLogo ? customLogo.type : 'png';

  // 1. Centered Header Photo Logo (exact 2 cm x 18.5 cm = 76 x 699 px at 96 DPI)
  if (logoBuf) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 10, after: 40 },
        children: [new ImageRun({ data: logoBuf, transformation: { width: 699, height: 76 }, type: logoType })]
      })
    );
  }

  // 2. Exam & Student Details Table (borderless rows + boxed Sign Strip matching reference screenshot)
  const wMarks = paper.writtenMarks ? Number(paper.writtenMarks) : '';
  const oMarks = paper.oralMarks ? Number(paper.oralMarks) : '';
  const marksRuns = (wMarks !== '' && oMarks !== '')
    ? [
        new TextRun({ text: 'Written : ', bold: true, size: boldSz, font: 'Cambria' }),
        new TextRun({ text: `____/${wMarks}   +   `, size: 32, font: 'Cambria' }),
        new TextRun({ text: 'Oral : ', bold: true, size: boldSz, font: 'Cambria' }),
        new TextRun({ text: `____/${oMarks}   =   `, size: 32, font: 'Cambria' }),
        new TextRun({ text: 'Total : ', bold: true, size: boldSz, font: 'Cambria' }),
        new TextRun({ text: `____/${paper.maxMarks || (wMarks + oMarks)}`, size: 32, font: 'Cambria' })
      ]
    : [
        new TextRun({ text: 'Marks Obtained : ', bold: true, size: boldSz, font: 'Cambria' }),
        new TextRun({ text: `____ / ${paper.maxMarks || 25}`, size: 32, font: 'Cambria' })
      ];

  const gridBorder = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
  const cellBorders = { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder };

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 4,
              shading: { fill: 'F8FAFC' },
              borders: { top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' }, bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' }, left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' }, right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' } },
              children: [
                new Paragraph({
                  alignment: AlignmentType.LEFT,
                  spacing: { before: 40, after: 40 },
                  children: [
                    new TextRun({
                      text: String(paper.examName || 'Examination'),
                      bold: true,
                      size: boldSz,
                      font: 'Cambria',
                      underline: { type: UnderlineType.SINGLE },
                      color: '0F172A'
                    })
                  ]
                })
              ]
            })
          ]
        }),
        new TableRow({
          children: [
            new TableCell({ width: { size: 12, type: WidthType.PERCENTAGE }, borders: cellBorders, children: [new Paragraph({ spacing: { before: 20, after: 20 }, children: [new TextRun({ text: 'Subject', size: normSz, font: 'Cambria' })] })] }),
            new TableCell({ width: { size: 33, type: WidthType.PERCENTAGE }, borders: cellBorders, children: [new Paragraph({ spacing: { before: 20, after: 20 }, children: [new TextRun({ text: ': ', size: boldSz, bold: true, font: 'Cambria' }), new TextRun({ text: String(paper.subject || ''), bold: true, size: boldSz, font: 'Cambria', underline: { type: UnderlineType.SINGLE } })] })] }),
            new TableCell({ width: { size: 13, type: WidthType.PERCENTAGE }, borders: cellBorders, children: [new Paragraph({ spacing: { before: 20, after: 20 }, children: [new TextRun({ text: 'Name', size: normSz, font: 'Cambria' })] })] }),
            new TableCell({ width: { size: 42, type: WidthType.PERCENTAGE }, borders: cellBorders, children: [new Paragraph({ spacing: { before: 20, after: 20 }, children: [new TextRun({ text: ': _______________________', bold: true, size: boldSz, font: 'Cambria' })] })] })
          ]
        }),
        new TableRow({
          children: [
            new TableCell({ borders: cellBorders, children: [new Paragraph({ spacing: { before: 20, after: 20 }, children: [new TextRun({ text: 'Class', size: normSz, font: 'Cambria' })] })] }),
            new TableCell({ borders: cellBorders, children: [new Paragraph({ spacing: { before: 20, after: 20 }, children: [new TextRun({ text: ': ', size: boldSz, bold: true, font: 'Cambria' }), new TextRun({ text: String(paper.className || ''), bold: true, size: boldSz, font: 'Cambria', underline: { type: UnderlineType.SINGLE } })] })] }),
            new TableCell({ borders: cellBorders, children: [new Paragraph({ spacing: { before: 20, after: 20 }, children: [new TextRun({ text: 'Roll No', size: normSz, font: 'Cambria' })] })] }),
            new TableCell({ borders: cellBorders, children: [new Paragraph({ spacing: { before: 20, after: 20 }, tabStops: [{ type: TabStopType.RIGHT, position: 4350 }], children: [new TextRun({ text: ': _____', bold: true, size: boldSz, font: 'Cambria' }), new TextRun({ text: '\tInvg. Sign : ', size: normSz, font: 'Cambria' }), new TextRun({ text: '_________', bold: true, size: boldSz, font: 'Cambria' })] })] })
          ]
        }),
        new TableRow({
          children: [
            new TableCell({ borders: cellBorders, children: [new Paragraph({ spacing: { before: 20, after: 20 }, children: [new TextRun({ text: 'Date', size: normSz, font: 'Cambria' })] })] }),
            new TableCell({ borders: cellBorders, children: [new Paragraph({ spacing: { before: 20, after: 20 }, children: [new TextRun({ text: ': ', size: boldSz, bold: true, font: 'Cambria' }), new TextRun({ text: formatDateDMY(paper.examDate) || '__________', bold: true, size: boldSz, font: 'Cambria', underline: { type: UnderlineType.SINGLE } })] })] }),
            new TableCell({
              columnSpan: 2,
              rowSpan: 2,
              verticalAlign: VerticalAlign.CENTER,
              borders: cellBorders,
              children: [new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { before: 20, after: 20 }, children: marksRuns })]
            })
          ]
        }),
        new TableRow({
          children: [
            new TableCell({ borders: cellBorders, children: [new Paragraph({ spacing: { before: 20, after: 20 }, children: [new TextRun({ text: 'Timing', size: normSz, font: 'Cambria' })] })] }),
            new TableCell({ borders: cellBorders, children: [new Paragraph({ spacing: { before: 20, after: 20 }, children: [new TextRun({ text: ': ', size: boldSz, bold: true, font: 'Cambria' }), new TextRun({ text: String(paper.duration || '1 Hour'), bold: true, size: boldSz, font: 'Cambria', underline: { type: UnderlineType.SINGLE } })] })] })
          ]
        }),
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 4,
              shading: { fill: 'F8FAFC' },
              borders: { top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' }, bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' }, left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' }, right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' } },
              children: [
                new Paragraph({
                  spacing: { before: 40, after: 40 },
                  children: [
                    new TextRun({
                      text: "C.T. Sign   :                    Parent's Sign   :                    H.M. Sign   :",
                      bold: true,
                      size: normSz,
                      font: 'Cambria',
                      color: '0F172A'
                    })
                  ]
                })
              ]
            })
          ]
        })
      ]
    })
  );
  children.push(new Paragraph({ border: { bottom: thinBorder }, spacing: { before: 30, after: 60 }, children: [] }));

  if (paper.instructions) {
    children.push(new Paragraph({ spacing: { before: 80, after: 20 }, children: [] }));
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                shading: { fill: 'F8FAFC' },
                borders: { top: gridBorder, bottom: gridBorder, left: gridBorder, right: gridBorder },
                children: [
                  new Paragraph({
                    spacing: { before: 50, after: 50 },
                    children: [
                      new TextRun({ text: 'Note: ', bold: true, italics: true, size: 19, color: '334155' }),
                      new TextRun({ text: String(paper.instructions), italics: true, size: 19, color: '334155' })
                    ]
                  })
                ]
              })
            ]
          })
        ]
      })
    );
    children.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
  }

  // 3. Sections & Questions
  const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  const subLetters = 'abcdefghijklmnopqrstuvwxyz';

  (paper.sections || []).forEach((sec, sIdx) => {
    const qs = sec.questions || [];
    const secMarks = Math.round(qs.reduce((s, q) => s + (Number(q.marks) || 0), 0) * 100) / 100;
    let formula = `${secMarks}`;
    if (sec.mode === 'match' && qs[0] && Array.isArray(qs[0].pairs) && qs[0].pairs.length > 0) {
      const pCount = qs[0].pairs.length;
      formula = `${pCount} × ${formatMarkFrac(secMarks / pCount)} = ${secMarks}`;
    } else if (qs.length > 0) {
      formula = `${qs.length} × ${formatMarkFrac(secMarks / qs.length)} = ${secMarks}`;
    }

    const secCardBorder = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
    if (sec.pageBreakBefore && secIdx > 0) {
      children.push(new Paragraph({ pageBreakBefore: true, children: [] }));
    }

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 78, type: WidthType.PERCENTAGE },
                shading: { fill: 'F8FAFC' },
                borders: { top: secCardBorder, bottom: secCardBorder, left: secCardBorder, right: noBorder },
                children: [
                  new Paragraph({
                    spacing: { before: 50, after: 50 },
                    children: [
                      new TextRun({ text: ` ${roman[sIdx] || (sIdx + 1)}. `, bold: true, size: boldSz, color: 'FFFFFF', shading: { type: ShadingType.CLEAR, fill: '0F172A' } }),
                      new TextRun({
                        text: `  ${String(sec.heading || sec.questionType || '')}`,
                        bold: true,
                        size: boldSz,
                        color: '0F172A'
                      })
                    ]
                  })
                ]
              }),
              new TableCell({
                width: { size: 22, type: WidthType.PERCENTAGE },
                shading: { fill: 'F8FAFC' },
                borders: { top: secCardBorder, bottom: secCardBorder, left: noBorder, right: secCardBorder },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    spacing: { before: 50, after: 50 },
                    children: [new TextRun({ text: formula, bold: true, size: boldSz, color: '0F172A' })]
                  })
                ]
              })
            ]
          })
        ]
      })
    );

    if (sec.passage) {
      children.push(
        new Paragraph({
          indent: { left: 180, right: 120 },
          spacing: { before: 80, after: 80 },
          children: [new TextRun({ text: String(sec.passage), size: 20 })]
        })
      );
    }

    const ansStyle = sec.answerStyle || 'ans-line';

    const buildQuestionTextRuns = (rawText, suffixText) => {
      const runs = [];
      const s = String(rawText || '');
      const re = /(^|\s)(_+)(?=\s|$|[.,;:!?])/g;
      let lastIdx = 0;
      let m;
      while ((m = re.exec(s)) !== null) {
        if (m.index > lastIdx) {
          runs.push(new TextRun({ text: s.slice(lastIdx, m.index), bold: true, size: 21 }));
        }
        if (m[1]) {
          runs.push(new TextRun({ text: m[1], bold: true, size: 21 }));
        }
        runs.push(new TextRun({ text: ' \u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0\u00A0 ', underline: { type: 'single' }, bold: true, size: 21 }));
        lastIdx = m.index + m[0].length;
      }
      if (lastIdx < s.length) {
        runs.push(new TextRun({ text: s.slice(lastIdx), bold: true, size: 21 }));
      }
      if (suffixText) {
        runs.push(new TextRun({ text: suffixText, bold: true, size: 21 }));
      }
      if (runs.length === 0) runs.push(new TextRun({ text: '', bold: true, size: 21 }));
      return runs;
    };

    if (sec.mode === 'wordgrid') {
      const cols = Math.min(4, Math.max(1, Number(sec.gridCols) || 2));
      const sym = sec.gridSymbol || '–';
      const isRearrange = /re-?arrange|jumbled/i.test(`${sec.questionType || ''} ${sec.heading || ''}`);
      const formatWord = (raw) => {
        const s = String(raw || '').trim();
        if (!isRearrange || !s) return s;
        return s.replace(/\s+/g, '').toUpperCase().split('').join(' ');
      };
      const pct = Math.floor(100 / cols);
      const blankLen = cols === 1 ? '                                                               ' : '                    ';
      const gridRows = [];
      for (let i = 0; i < qs.length; i += cols) {
        const cells = [];
        for (let c = 0; c < cols; c++) {
          const qIdx = i + c;
          const q = qs[qIdx];
          if (!q) {
            cells.push(new TableCell({ width: { size: pct, type: WidthType.PERCENTAGE }, borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder }, children: [new Paragraph('')] }));
          } else {
            cells.push(new TableCell({
              width: { size: pct, type: WidthType.PERCENTAGE },
              borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
              children: [
                new Paragraph({
                  spacing: { before: 70, after: 70 },
                  children: [
                    new TextRun({ text: `${qIdx + 1}. `, bold: true, size: 21 }),
                    new TextRun({ text: `${formatWord(q.text)}   ${sym}   `, size: 21 }),
                    new TextRun({ text: blankLen, underline: { type: 'single' }, size: 21 })
                  ]
                })
              ]
            }));
          }
        }
        gridRows.push(new TableRow({ children: cells }));
      }
      if (gridRows.length > 0) {
        children.push(new Table({ width: { size: 96, type: WidthType.PERCENTAGE }, indent: { size: 160, type: WidthType.DXA }, rows: gridRows }));
      }
    } else if (sec.mode === 'pictures') {
      const cols = Math.min(4, Math.max(2, Number(sec.gridCols) || 3));
      const pct = Math.floor(100 / cols);
      const picBorder = { style: BorderStyle.SINGLE, size: 6, color: '0F172A' };
      const picBorders = { top: picBorder, bottom: picBorder, left: picBorder, right: picBorder };
      const picRows = [];
      for (let i = 0; i < qs.length; i += cols) {
        const imgCells = [];
        const ansCells = [];
        for (let c = 0; c < cols; c++) {
          const qIdx = i + c;
          const q = qs[qIdx];
          if (!q) {
            imgCells.push(new TableCell({ width: { size: pct, type: WidthType.PERCENTAGE }, borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder }, children: [new Paragraph('')] }));
            ansCells.push(new TableCell({ width: { size: pct, type: WidthType.PERCENTAGE }, borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder }, children: [new Paragraph('')] }));
          } else {
            const imgP = makeImageParagraph(q.image, 0);
            const cellKids = [
              new Paragraph({ spacing: { before: 20, after: 20 }, children: [new TextRun({ text: `${qIdx + 1}.`, bold: true, size: 19 })] })
            ];
            if (imgP) cellKids.push(imgP);
            imgCells.push(new TableCell({
              width: { size: pct, type: WidthType.PERCENTAGE },
              borders: picBorders,
              children: cellKids
            }));
            ansCells.push(new TableCell({
              width: { size: pct, type: WidthType.PERCENTAGE },
              borders: picBorders,
              children: [new Paragraph({ spacing: { before: 120, after: 120 }, children: [new TextRun({ text: ' ', size: 20 })] })]
            }));
          }
        }
        picRows.push(new TableRow({ children: imgCells }));
        picRows.push(new TableRow({ children: ansCells }));
      }
      if (picRows.length > 0) {
        children.push(new Table({ width: { size: 96, type: WidthType.PERCENTAGE }, indent: { size: 160, type: WidthType.DXA }, rows: picRows }));
      }
    } else if (sec.mode === 'mathbetween') {
      const cols = Math.min(4, Math.max(2, Number(sec.gridCols) || 2));
      const pct = Math.floor(100 / cols);
      const romanNum = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii'];
      const bRows = [];
      for (let i = 0; i < qs.length; i += cols) {
        const cells = [];
        for (let c = 0; c < cols; c++) {
          const qIdx = i + c;
          const q = qs[qIdx];
          if (!q) {
            cells.push(new TableCell({ width: { size: pct, type: WidthType.PERCENTAGE }, borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder }, children: [new Paragraph('')] }));
          } else {
            const isBeforeAfterOnly = qs.every(qq => !(String(qq.leftText || '').trim() && String(qq.rightText || '').trim()));
            const lbl = isBeforeAfterOnly ? (qIdx + 1) : (romanNum[qIdx] || (qIdx + 1));
            const lTxt = String(q.leftText || '').trim();
            const rTxt = String(q.rightText || '').trim();
            const isAfter = lTxt && !rTxt;
            const isBefore = !lTxt && rTxt;
            cells.push(new TableCell({
              width: { size: pct, type: WidthType.PERCENTAGE },
              borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
              children: [
                new Paragraph({
                  spacing: { before: 70, after: 70 },
                  children: [
                    new TextRun({ text: `${lbl}.   `, bold: true, size: boldSz }),
                    new TextRun({ text: `${lTxt ? lTxt + (isAfter ? ' = ' : '  ') : ''}[       ]${rTxt ? (isBefore ? ' = ' : '  ') + rTxt : ''}`, size: normSz })
                  ]
                })
              ]
            }));
          }
        }
        bRows.push(new TableRow({ children: cells }));
      }
      if (bRows.length > 0) {
        children.push(new Table({ width: { size: 96, type: WidthType.PERCENTAGE }, indent: { size: 160, type: WidthType.DXA }, rows: bRows }));
      }
    } else if (sec.mode === 'mathorder') {
      qs.forEach((q, qIdx) => {
        const nums = String(q.text || '').trim().split(/[\s,]+/).filter(Boolean);
        const boxStr = Array.from({ length: Math.max(2, nums.length || 5) }).map(() => '[     ]').join(' , ');
        children.push(new Paragraph({
          indent: { left: 420 },
          spacing: { before: 70, after: 70 },
          children: [
            new TextRun({ text: `${qIdx + 1}.   `, bold: true, size: boldSz }),
            new TextRun({ text: `${nums.join(', ')}     ${boxStr}`, size: normSz })
          ]
        }));
      });
    } else if (sec.mode === 'mathvertical') {
      const cols = Math.min(4, Math.max(2, Number(sec.gridCols) || 3));
      const pct = Math.floor(100 / cols);
      const op = sec.mathOp || '+';
      const showCarry = !!sec.mathCarryBox;
      const showPv = !!sec.mathPlaceValue;
      const pvLabels = ['Th', 'H', 'T', 'O'];
      const vRows = [];
      for (let i = 0; i < qs.length; i += cols) {
        const cells = [];
        for (let c = 0; c < cols; c++) {
          const qIdx = i + c;
          const q = qs[qIdx];
          if (!q) {
            cells.push(new TableCell({ width: { size: pct, type: WidthType.PERCENTAGE }, borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder }, children: [new Paragraph('')] }));
          } else {
            const letter = String.fromCharCode(97 + (qIdx % 26));
            const rows = String(q.text || '').split(/[\n,;]+/).map(s => s.trim()).filter(Boolean);
            const cleanRows = rows.map(r => r.replace(/\s+/g, ''));
            const hasDecimal = cleanRows.some(r => r.includes('.'));
            let colGridRows = [];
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
              totalCols = maxInt + 1 + maxDec;
              colGridRows = splitRows.map(sr => {
                const leftPad = Array(Math.max(0, maxInt - sr.intPart.length)).fill(' ').concat(sr.intPart.split(''));
                const rightPad = sr.decPart.split('').concat(Array(Math.max(0, maxDec - sr.decPart.length)).fill(' '));
                return leftPad.concat(['.'], rightPad);
              });
            } else {
              totalCols = Math.max(2, ...cleanRows.map(r => r.length));
              colGridRows = cleanRows.map(r => {
                const digits = r.split('');
                return Array(Math.max(0, totalCols - digits.length)).fill(' ').concat(digits);
              });
            }
            const opRowIdx = rows.length >= 3 ? 1 : (rows.length === 2 ? 1 : 0);
            const kids = [];
            if (showCarry) {
              const carryBoxes = Array.from({ length: totalCols }).map((_, cIdx) => {
                if (hasDecimal && colGridRows[0] && colGridRows[0][cIdx] === '.') return ' ';
                if (cIdx === totalCols - 1 && totalCols > 1) return '  ';
                return '[ ]';
              }).join(' ');
              kids.push(new Paragraph({ children: [new TextRun({ text: `${letter}.   ${carryBoxes}`, bold: true, size: 18 })] }));
            }
            if (showPv && !hasDecimal) {
              const pvSlice = pvLabels.slice(Math.max(0, pvLabels.length - totalCols)).join('  ');
              kids.push(new Paragraph({ children: [new TextRun({ text: `${showCarry ? '      ' : letter + '.   '}${pvSlice}`, bold: true, size: 20 })] }));
            }
            colGridRows.forEach((colsArr, rIdx) => {
              const prefix = (!showCarry && (!showPv || hasDecimal) && rIdx === 0) ? `${letter}.  ` : '     ';
              const opStr = rIdx === opRowIdx ? `${op} ` : '  ';
              const spaced = colsArr.join('  ');
              kids.push(new Paragraph({ children: [new TextRun({ text: `${prefix}${opStr}${spaced}`, size: 21 })] }));
            });
            const ansDashes = ' '.repeat(Math.max(6, totalCols * 3 - 2));
            kids.push(new Paragraph({ spacing: { after: 80 }, children: [new TextRun({ text: `     [${ansDashes}]`, size: 21 })] }));
            cells.push(new TableCell({
              width: { size: pct, type: WidthType.PERCENTAGE },
              borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
              children: kids
            }));
          }
        }
        vRows.push(new TableRow({ children: cells }));
      }
      if (vRows.length > 0) {
        children.push(new Table({ width: { size: 96, type: WidthType.PERCENTAGE }, indent: { size: 160, type: WidthType.DXA }, rows: vRows }));
      }
    } else if (sec.mode === 'mathexpand') {
      const boxCnt = Math.min(4, Math.max(2, Number(sec.expandBoxes) || 3));
      qs.forEach((q, qIdx) => {
        const letter = String.fromCharCode(97 + (qIdx % 26));
        const parts = Array.isArray(q.parts) ? q.parts : [];
        const boxesStr = Array.from({ length: boxCnt })
          .map((_, bIdx) => {
            const val = String(parts[bIdx] || '').trim();
            return val ? `[  ${val}  ]` : '[       ]';
          })
          .join('  +  ');
        children.push(new Paragraph({
          indent: { left: 160 },
          spacing: { before: 70, after: 70 },
          children: [
            new TextRun({ text: `${letter}.   `, bold: true, size: 21 }),
            new TextRun({ text: `${String(q.text || '').trim()}   =   ${boxesStr}`, size: 21 })
          ]
        }));
      });
    } else if (sec.mode === 'mathabacus') {
      const cols = Math.min(4, Math.max(2, Number(sec.gridCols) || 2));
      const pct = Math.floor(100 / cols);
      const abacusPngBuffer = (hVal, tVal, oVal) => {
        if (!createCanvas) return null;
        const w = 160;
        const h = 110;
        const c = createCanvas(w, h);
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        const rodXs = [28, 80, 132];
        const counts = [Math.min(9, Math.max(0, Number(hVal) || 0)), Math.min(9, Math.max(0, Number(tVal) || 0)), Math.min(9, Math.max(0, Number(oVal) || 0))];
        const r = 5.5;
        counts.forEach((cnt, idx) => {
          const x = rodXs[idx];
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(x, 6);
          ctx.lineTo(x, h);
          ctx.stroke();
          for (let b = 0; b < cnt; b++) {
            const cy = h - r - b * (r * 2 - 0.4);
            ctx.fillStyle = '#5b84b1';
            ctx.beginPath();
            ctx.arc(x, cy, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 1.1;
            ctx.stroke();
          }
        });
        return c.toBuffer('image/png');
      };
      const cellBorder = { style: BorderStyle.SINGLE, size: 6, color: '0F172A' };
      const abRows = [];
      for (let i = 0; i < qs.length; i += cols) {
        const cells = [];
        for (let c = 0; c < cols; c++) {
          const qIdx = i + c;
          const q = qs[qIdx];
          if (!q) {
            cells.push(new TableCell({ width: { size: pct, type: WidthType.PERCENTAGE }, borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder }, children: [new Paragraph('')] }));
          } else {
            const letter = String.fromCharCode(97 + (qIdx % 26));
            const kids = [new Paragraph({ children: [new TextRun({ text: `${letter}.`, bold: true, size: 21 })] })];
            const png = abacusPngBuffer(q.h, q.t, q.o);
            if (png) {
              kids.push(new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new ImageRun({ data: png, transformation: { width: 130, height: 90 }, type: 'png' })]
              }));
            }
            kids.push(new Table({
              width: { size: 75, type: WidthType.PERCENTAGE },
              alignment: AlignmentType.CENTER,
              rows: [
                new TableRow({
                  children: ['H', 'T', 'O'].map(lbl => new TableCell({
                    width: { size: 33, type: WidthType.PERCENTAGE },
                    borders: { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder },
                    children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: lbl, bold: true, size: 20 })] })]
                  }))
                }),
                new TableRow({
                  children: [0, 1, 2].map(() => new TableCell({
                    width: { size: 33, type: WidthType.PERCENTAGE },
                    borders: { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder },
                    children: [new Paragraph({ children: [new TextRun({ text: ' ', size: 20 })] })]
                  }))
                })
              ]
            }));
            cells.push(new TableCell({
              width: { size: pct, type: WidthType.PERCENTAGE },
              borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
              children: kids
            }));
          }
        }
        abRows.push(new TableRow({ children: cells }));
      }
      if (abRows.length > 0) {
        children.push(new Table({ width: { size: 96, type: WidthType.PERCENTAGE }, indent: { size: 160, type: WidthType.DXA }, rows: abRows }));
      }
    } else if (sec.mode === 'mathhorizontal') {
      const cols = Math.min(4, Math.max(2, Number(sec.gridCols) || 2));
      const pct = Math.floor(100 / cols);
      const rowsPerCol = Math.max(1, Math.ceil(qs.length / cols));
      const hRows = [];
      for (let r = 0; r < rowsPerCol; r++) {
        const cells = [];
        for (let c = 0; c < cols; c++) {
          const qIdx = c * rowsPerCol + r;
          const q = qs[qIdx];
          if (!q) {
            cells.push(new TableCell({ width: { size: pct, type: WidthType.PERCENTAGE }, borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder }, children: [new Paragraph('')] }));
          } else {
            cells.push(new TableCell({
              width: { size: pct, type: WidthType.PERCENTAGE },
              borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
              children: [
                new Paragraph({
                  spacing: { before: 70, after: 70 },
                  children: [
                    new TextRun({ text: `${qIdx + 1}.   `, bold: true, size: 21 }),
                    new TextRun({ text: `${String(q.text || '').trim()}   =   `, size: 21 }),
                    new TextRun({ text: '                ', underline: { type: 'single' }, size: 21 })
                  ]
                })
              ]
            }));
          }
        }
        hRows.push(new TableRow({ children: cells }));
      }
      if (hRows.length > 0) {
        children.push(new Table({ width: { size: 96, type: WidthType.PERCENTAGE }, indent: { size: 160, type: WidthType.DXA }, rows: hRows }));
      }
    } else if (sec.mode === 'mathnumberline') {
      const defMax = Math.max(5, Math.min(30, Number(sec.nlMax) || 17));
      const nlPngBuffer = (maxN) => {
        if (!createCanvas) return null;
        const w = 640;
        const h = 48;
        const c = createCanvas(w, h);
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        const padX = 24;
        const yLine = 16;
        ctx.strokeStyle = '#1e1b4b';
        ctx.fillStyle = '#1e1b4b';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(8, yLine);
        ctx.lineTo(w - 8, yLine);
        ctx.stroke();
        // Left arrow
        ctx.beginPath();
        ctx.moveTo(4, yLine);
        ctx.lineTo(12, yLine - 4.5);
        ctx.lineTo(12, yLine + 4.5);
        ctx.closePath();
        ctx.fill();
        // Right arrow
        ctx.beginPath();
        ctx.moveTo(w - 4, yLine);
        ctx.lineTo(w - 12, yLine - 4.5);
        ctx.lineTo(w - 12, yLine + 4.5);
        ctx.closePath();
        ctx.fill();
        const step = (w - padX * 2) / maxN;
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.4;
        for (let n = 0; n <= maxN; n++) {
          const x = padX + n * step;
          ctx.beginPath();
          ctx.moveTo(x, yLine - 4);
          ctx.lineTo(x, yLine + 4);
          ctx.stroke();
          ctx.fillText(String(n), x, yLine + 20);
        }
        return c.toBuffer('image/png');
      };
      qs.forEach((q, qIdx) => {
        const letter = String.fromCharCode(97 + (qIdx % 26));
        const maxN = Math.max(5, Math.min(30, Number(q.maxNum) || defMax));
        children.push(new Paragraph({
          indent: { left: 160 },
          spacing: { before: 80, after: 40 },
          children: [
            new TextRun({ text: `${letter})   `, bold: true, size: 21 }),
            new TextRun({ text: `${String(q.text || '').trim()}   =   [          ]`, bold: true, size: 21 })
          ]
        }));
        const png = nlPngBuffer(maxN);
        if (png) {
          children.push(new Paragraph({
            indent: { left: 260 },
            spacing: { after: 80 },
            children: [new ImageRun({ data: png, transformation: { width: 520, height: 39 }, type: 'png' })]
          }));
        } else {
          const nums = Array.from({ length: maxN + 1 }, (_, n) => String(n)).join('   ');
          children.push(new Paragraph({
            indent: { left: 260 },
            spacing: { after: 80 },
            children: [new TextRun({ text: `<— ${nums} —>`, size: 18 })]
          }));
        }
      });
    } else if (sec.mode === 'mathdivtable') {
      const cellBorder = { style: BorderStyle.SINGLE, size: 6, color: '0F172A' };
      qs.forEach((q) => {
        const opLbl = String(q.leftText ?? '÷ 2').trim() || '÷ 2';
        const nums = String(q.text || '').trim().split(/[\s,]+/).filter(Boolean);
        const colsList = nums.length > 0 ? nums : Array(10).fill('');
        const opPct = 12;
        const numPct = Math.floor((100 - opPct) / colsList.length);
        const row1 = [
          new TableCell({
            rowSpan: 2,
            verticalAlign: VerticalAlign.CENTER,
            width: { size: opPct, type: WidthType.PERCENTAGE },
            shading: { fill: 'F1F5F9' },
            borders: { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder },
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: opLbl, bold: true, size: 22 })] })]
          }),
          ...colsList.map(n => new TableCell({
            verticalAlign: VerticalAlign.CENTER,
            width: { size: numPct, type: WidthType.PERCENTAGE },
            borders: { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder },
            children: [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 40, after: 40 }, children: [new TextRun({ text: String(n), bold: true, size: 20 })] })]
          }))
        ];
        const row2 = colsList.map(() => new TableCell({
          width: { size: numPct, type: WidthType.PERCENTAGE },
          borders: { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder },
          children: [new Paragraph({ spacing: { before: 80, after: 80 }, children: [new TextRun({ text: ' ', size: 20 })] })]
        }));
        children.push(new Table({
          width: { size: 96, type: WidthType.PERCENTAGE },
          indent: { size: 160, type: WidthType.DXA },
          rows: [new TableRow({ children: row1 }), new TableRow({ children: row2 })]
        }));
        children.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
      });
    } else if (sec.mode === 'mathmissing') {
      qs.forEach((q) => {
        const tokens = String(q.text || '').trim().split(/[\s,]+/).filter(Boolean);
        const runs = [];
        tokens.forEach((tok, idx) => {
          if (idx > 0) runs.push(new TextRun({ text: '   ', size: normSz }));
          if (/^[_?]+$/.test(tok)) {
            runs.push(new TextRun({ text: '          ', underline: { type: UnderlineType.SINGLE }, size: normSz }));
          } else {
            runs.push(new TextRun({ text: tok, size: normSz }));
          }
        });
        children.push(new Paragraph({
          indent: { left: 420 },
          spacing: { before: 70, after: 70 },
          children: runs
        }));
      });
    } else if (sec.mode === 'mathcompare') {
      const cols = Math.min(4, Math.max(2, Number(sec.gridCols) || 3));
      const pct = Math.floor(100 / cols);
      const cRows = [];
      for (let i = 0; i < qs.length; i += cols) {
        const cells = [];
        for (let c = 0; c < cols; c++) {
          const qIdx = i + c;
          const q = qs[qIdx];
          if (!q) {
            cells.push(new TableCell({ width: { size: pct, type: WidthType.PERCENTAGE }, borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder }, children: [new Paragraph('')] }));
          } else {
            const letter = String.fromCharCode(97 + (qIdx % 26));
            cells.push(new TableCell({
              width: { size: pct, type: WidthType.PERCENTAGE },
              borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
              children: [
                new Paragraph({
                  spacing: { before: 70, after: 70 },
                  children: [
                    new TextRun({ text: `${letter}   `, bold: true, size: boldSz }),
                    new TextRun({ text: `${String(q.leftText || '').trim()}   `, size: normSz }),
                    new TextRun({ text: '            ', underline: { type: UnderlineType.SINGLE }, size: normSz }),
                    new TextRun({ text: `   ${String(q.rightText || '').trim()}`, size: normSz })
                  ]
                })
              ]
            }));
          }
        }
        cRows.push(new TableRow({ children: cells }));
      }
      if (cRows.length > 0) {
        children.push(new Table({ width: { size: 94, type: WidthType.PERCENTAGE }, indent: { size: 420, type: WidthType.DXA }, rows: cRows }));
      }
    } else if (sec.mode === 'mathlongdiv') {
      const cols = Math.min(4, Math.max(2, Number(sec.gridCols) || 3));
      const pct = Math.floor(100 / cols);
      const lRows = [];
      for (let i = 0; i < qs.length; i += cols) {
        const cells = [];
        for (let c = 0; c < cols; c++) {
          const qIdx = i + c;
          const q = qs[qIdx];
          if (!q) {
            cells.push(new TableCell({ width: { size: pct, type: WidthType.PERCENTAGE }, borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder }, children: [new Paragraph('')] }));
          } else {
            const letter = String.fromCharCode(97 + (qIdx % 26));
            const innerTbl = new Table({
              width: { size: 70, type: WidthType.PERCENTAGE },
              rows: [
                new TableRow({
                  children: [
                    new TableCell({
                      width: { size: 32, type: WidthType.PERCENTAGE },
                      borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
                      children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `${letter}.  ${String(q.leftText || '').trim()}`, size: normSz })] })]
                    }),
                    new TableCell({
                      width: { size: 68, type: WidthType.PERCENTAGE },
                      borders: { top: thinBorder, bottom: noBorder, left: thinBorder, right: noBorder },
                      children: [new Paragraph({ children: [new TextRun({ text: ` ${String(q.text || '').trim()} `, size: normSz })] })]
                    })
                  ]
                })
              ]
            });
            cells.push(new TableCell({
              width: { size: pct, type: WidthType.PERCENTAGE },
              borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
              children: [
                new Paragraph({ spacing: { before: 120, after: 40 }, children: [] }),
                innerTbl,
                new Paragraph({ spacing: { before: 720, after: 720 }, children: [] })
              ]
            }));
          }
        }
        lRows.push(new TableRow({ children: cells }));
      }
      if (lRows.length > 0) {
        children.push(new Table({ width: { size: 94, type: WidthType.PERCENTAGE }, indent: { size: 420, type: WidthType.DXA }, rows: lRows }));
      }
    } else if (sec.mode === 'oddoneout') {
      const oddDashBorder = { style: BorderStyle.DASHED, size: 4, color: '475569' };
      const oRows = qs.map((q, qIdx) => {
        const raw = String(q.text || '').trim();
        const words = raw.includes(',')
          ? raw.split(',').map(s => s.trim()).filter(Boolean)
          : raw.split(/\s+/).filter(Boolean);
        const wordPct = Math.floor(94 / Math.max(1, words.length));
        const cells = [
          new TableCell({
            width: { size: 6, type: WidthType.PERCENTAGE },
            borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
            children: [new Paragraph({ spacing: { before: 60, after: 60 }, children: [new TextRun({ text: `${qIdx + 1}.`, bold: true, size: boldSz })] })]
          }),
          ...words.map(w => new TableCell({
            width: { size: wordPct, type: WidthType.PERCENTAGE },
            borders: { top: oddDashBorder, bottom: oddDashBorder, left: oddDashBorder, right: oddDashBorder },
            children: [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 50, after: 50 }, children: [new TextRun({ text: w, size: normSz })] })]
          }))
        ];
        return new TableRow({ children: cells });
      });
      if (oRows.length > 0) {
        children.push(new Table({ width: { size: 94, type: WidthType.PERCENTAGE }, indent: { size: 420, type: WidthType.DXA }, rows: oRows }));
      }
    } else if (sec.mode === 'lettergrid') {
      const rowsCnt = Math.max(1, Math.min(8, Number(sec.gridRows) || 2));
      const colsCnt = Math.max(4, Math.min(15, Number(sec.gridCols) || 13));
      const pct = Math.floor(100 / colsCnt);
      const cellBorder = { style: BorderStyle.SINGLE, size: 6, color: '000000' };
      qs.forEach(() => {
        const gRows = Array.from({ length: rowsCnt }).map(() =>
          new TableRow({
            children: Array.from({ length: colsCnt }).map(() => new TableCell({
              width: { size: pct, type: WidthType.PERCENTAGE },
              borders: { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder },
              children: [new Paragraph({ spacing: { before: 80, after: 80 }, children: [new TextRun({ text: ' ', size: normSz })] })]
            }))
          })
        );
        children.push(new Table({ width: { size: 94, type: WidthType.PERCENTAGE }, indent: { size: 420, type: WidthType.DXA }, rows: gRows }));
        children.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
      });
    } else if (sec.mode === 'letterbeforeafter') {
      const cols = Math.min(4, Math.max(2, Number(sec.gridCols) || 3));
      const pct = Math.floor(100 / cols);
      const rowsPerCol = Math.max(1, Math.ceil(qs.length / cols));
      const lbaRows = [];
      for (let r = 0; r < rowsPerCol; r++) {
        const cells = [];
        for (let c = 0; c < cols; c++) {
          const qIdx = c * rowsPerCol + r;
          const q = qs[qIdx];
          if (!q) {
            cells.push(new TableCell({ width: { size: pct, type: WidthType.PERCENTAGE }, borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder }, children: [new Paragraph('')] }));
          } else {
            const isAfter = q.pos === 'after';
            const runs = [new TextRun({ text: `${qIdx + 1}.   `, bold: true, size: boldSz })];
            if (isAfter) {
              runs.push(new TextRun({ text: `${String(q.text || '').trim()}   `, bold: true, size: boldSz + 4 }));
              runs.push(new TextRun({ text: '            ', underline: { type: UnderlineType.SINGLE }, size: normSz }));
            } else {
              runs.push(new TextRun({ text: '            ', underline: { type: UnderlineType.SINGLE }, size: normSz }));
              runs.push(new TextRun({ text: `   ${String(q.text || '').trim()}`, bold: true, size: boldSz + 4 }));
            }
            cells.push(new TableCell({
              width: { size: pct, type: WidthType.PERCENTAGE },
              borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
              children: [new Paragraph({ spacing: { before: 70, after: 70 }, children: runs })]
            }));
          }
        }
        lbaRows.push(new TableRow({ children: cells }));
      }
      if (lbaRows.length > 0) {
        children.push(new Table({ width: { size: 94, type: WidthType.PERCENTAGE }, indent: { size: 420, type: WidthType.DXA }, rows: lbaRows }));
      }
    } else if (sec.mode === 'mathtables') {
      const cols = Math.min(4, Math.max(2, Number(sec.gridCols) || 3));
      const showFirst = sec.showFirstRow !== false;
      const pct = Math.floor(100 / cols);
      const cardBorder = { style: BorderStyle.SINGLE, size: 6, color: '0F172A' };
      const tRows = [];
      for (let i = 0; i < qs.length; i += cols) {
        const cells = [];
        for (let c = 0; c < cols; c++) {
          const q = qs[i + c];
          if (!q) {
            cells.push(new TableCell({ width: { size: pct, type: WidthType.PERCENTAGE }, borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder }, children: [new Paragraph('')] }));
          } else {
            const n = parseInt(q.text, 10) || 2;
            const innerRows = [
              new TableRow({
                children: [
                  new TableCell({
                    shading: { fill: 'F1F5F9' },
                    borders: { top: cardBorder, bottom: cardBorder, left: cardBorder, right: cardBorder },
                    children: [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 40, after: 40 }, children: [new TextRun({ text: `${n} × 1 = ${n}`, bold: true, size: boldSz })] })]
                  })
                ]
              }),
              ...Array.from({ length: 10 }, (_, idx) => {
                const m = idx + 1;
                const ans = (m === 1 && showFirst) ? `  ${n}  ` : '      ';
                return new TableRow({
                  children: [
                    new TableCell({
                      borders: { top: noBorder, bottom: m === 10 ? cardBorder : noBorder, left: cardBorder, right: cardBorder },
                      children: [
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          spacing: { before: 25, after: 25 },
                          children: [
                            new TextRun({ text: `${n} × ${m} =  `, size: normSz }),
                            new TextRun({ text: `[${ans}]`, bold: m === 1 && showFirst, size: normSz })
                          ]
                        })
                      ]
                    })
                  ]
                });
              })
            ];
            cells.push(new TableCell({
              width: { size: pct, type: WidthType.PERCENTAGE },
              borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
              children: [new Table({ width: { size: 92, type: WidthType.PERCENTAGE }, alignment: AlignmentType.CENTER, rows: innerRows })]
            }));
          }
        }
        tRows.push(new TableRow({ children: cells }));
      }
      if (tRows.length > 0) {
        children.push(new Table({ width: { size: 94, type: WidthType.PERCENTAGE }, indent: { size: 420, type: WidthType.DXA }, rows: tRows }));
      }
    } else if (sec.mode === 'poem') {
      qs.forEach((q) => {
        const totalLines = Math.max(2, Math.min(10, Number(q.lines) || 4));
        const midCount = Math.max(0, totalLines - 2);
        const startTxt = String(q.leftText || '').trim();
        const endTxt = String(q.rightText || '').trim();
        children.push(new Paragraph({
          indent: { left: 420 },
          spacing: { before: 80, after: 100 },
          children: [
            ...(startTxt ? [new TextRun({ text: `${startTxt}   `, size: normSz })] : []),
            new TextRun({ text: '                                                       ', underline: { type: UnderlineType.SINGLE }, size: normSz })
          ]
        }));
        for (let m = 0; m < midCount; m++) {
          children.push(new Paragraph({
            indent: { left: 420 },
            spacing: { before: 80, after: 100 },
            children: [new TextRun({ text: '                                                                    ', underline: { type: UnderlineType.SINGLE }, size: normSz })]
          }));
        }
        children.push(new Paragraph({
          indent: { left: 420 },
          spacing: { before: 80, after: 120 },
          children: [
            new TextRun({ text: '                                                       ', underline: { type: UnderlineType.SINGLE }, size: normSz }),
            ...(endTxt ? [new TextRun({ text: `   ${endTxt}`, size: normSz })] : [])
          ]
        }));
      });
    } else if (sec.mode === 'letterwriting') {
      const bodyLines = Math.max(2, Math.min(16, Number(sec.ansLines) || 6));
      const showFmt = sec.showLetterFormat !== false;
      qs.forEach((q, qIdx) => {
        children.push(
          new Paragraph({
            indent: { left: 420 },
            spacing: { before: 60, after: 60 },
            children: [
              new TextRun({ text: `${qIdx + 1}. `, bold: true, size: boldSz }),
              ...buildQuestionTextRuns(q.text || '', '')
            ]
          })
        );
        if (showFmt) {
          children.push(new Paragraph({ indent: { left: 540 }, tabStops: [{ type: TabStopType.RIGHT, position: 9500 }], children: [new TextRun({ text: 'From,', bold: true, size: normSz }), new TextRun({ text: '\tDate : ____________', bold: true, size: normSz })] }));
          children.push(new Paragraph({ indent: { left: 680 }, spacing: { before: 40, after: 40 }, children: [new TextRun({ text: '____________________________', size: normSz, color: '475569' })] }));
          children.push(new Paragraph({ indent: { left: 680 }, spacing: { before: 40, after: 60 }, children: [new TextRun({ text: '____________________________', size: normSz, color: '475569' })] }));
          children.push(new Paragraph({ indent: { left: 540 }, children: [new TextRun({ text: 'To,', bold: true, size: normSz })] }));
          children.push(new Paragraph({ indent: { left: 680 }, spacing: { before: 40, after: 40 }, children: [new TextRun({ text: '____________________________', size: normSz, color: '475569' })] }));
          children.push(new Paragraph({ indent: { left: 680 }, spacing: { before: 40, after: 60 }, children: [new TextRun({ text: '____________________________', size: normSz, color: '475569' })] }));
          children.push(new Paragraph({ indent: { left: 540 }, spacing: { before: 40, after: 60 }, children: [new TextRun({ text: 'Subject : ', bold: true, size: normSz }), new TextRun({ text: '_________________________________________________________', size: normSz, color: '475569' })] }));
          children.push(new Paragraph({ indent: { left: 540 }, spacing: { before: 40, after: 60 }, children: [new TextRun({ text: 'Respected Sir / Madam,', bold: true, size: normSz })] }));
        }
        for (let m = 0; m < bodyLines; m++) {
          children.push(new Paragraph({ indent: { left: 540 }, spacing: { before: 60, after: 60 }, children: [new TextRun({ text: '_______________________________________________________________________', size: normSz, color: '475569' })] }));
        }
        if (showFmt) {
          children.push(new Paragraph({ indent: { left: 540 }, spacing: { before: 60, after: 80 }, tabStops: [{ type: TabStopType.RIGHT, position: 9500 }], children: [new TextRun({ text: 'Thanking you,', bold: true, size: normSz }), new TextRun({ text: '\tYours obediently,', bold: true, size: normSz })] }));
          children.push(new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { before: 80, after: 80 }, children: [new TextRun({ text: '______________________', size: normSz })] }));
        }
      });
    } else if (sec.mode === 'drawdiagram') {
      const dashB = { style: BorderStyle.DASHED, size: 6, color: '475569' };
      qs.forEach((q) => {
        const boxH = Math.max(2, Math.min(22, Number(q.boxHeightCm) || 5));
        const kids = [];
        if (q.text) kids.push(new Paragraph({ spacing: { before: 40, after: 40 }, children: [new TextRun({ text: String(q.text), size: normSz })] }));
        const imgP = makeImageParagraph(q.image, 120);
        if (imgP) kids.push(imgP);
        const padAfter = Math.max(300, Math.round(boxH * 280));
        kids.push(new Paragraph({ spacing: { after: padAfter }, children: [] }));
        children.push(new Table({
          width: { size: 94, type: WidthType.PERCENTAGE },
          indent: { size: 420, type: WidthType.DXA },
          rows: [new TableRow({ children: [new TableCell({ borders: { top: dashB, bottom: dashB, left: dashB, right: dashB }, children: kids })] })]
        }));
      });
    } else if (sec.mode === 'fullpageimage') {
      qs.forEach((q) => {
        const imgP = makeImageParagraph(q.image, 0);
        if (imgP) children.push(imgP);
      });
    } else if (sec.mode === 'standard' && (sec.sideBySide || (qs.length >= 2 && !sec.passage && ansStyle !== 'ans-line' && qs.every(q => String(q.text || '').trim().length <= 36 && !(q.image && q.image.dataUrl) && !(q.subQuestions && q.subQuestions.length > 0))))) {
      const sRows = [];
      for (let i = 0; i < qs.length; i += 2) {
        const cells = [0, 1].map(c => {
          const qIdx = i + c;
          const q = qs[qIdx];
          if (!q) {
            return new TableCell({ width: { size: 50, type: WidthType.PERCENTAGE }, borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder }, children: [new Paragraph('')] });
          }
          let suffix = '';
          if (ansStyle === 'right-box') suffix = '     [       ]';
          else if (ansStyle === 'right-2cm-line') suffix = '     __________';
          else if (ansStyle === 'inline-blank') suffix = '   ____________';
          else if (ansStyle === 'inline-ans') suffix = '   Ans.: ____________';
          return new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
            children: [
              new Paragraph({
                spacing: { before: 60, after: 60 },
                children: [
                  new TextRun({ text: `${qIdx + 1}. `, bold: true, size: boldSz }),
                  ...buildQuestionTextRuns(q.text || '', suffix)
                ]
              })
            ]
          });
        });
        sRows.push(new TableRow({ children: cells }));
      }
      if (sRows.length > 0) {
        children.push(new Table({ width: { size: 94, type: WidthType.PERCENTAGE }, indent: { size: 420, type: WidthType.DXA }, rows: sRows }));
      }
    } else {
      qs.forEach((q, qIdx) => {
      let suffix = '';
      if (sec.mode === 'standard' && ansStyle === 'right-box') suffix = '          [          ]';
      else if (sec.mode === 'standard' && ansStyle === 'right-2cm-line') suffix = '          ____________';
      else if (sec.mode === 'standard' && ansStyle === 'inline-blank') suffix = '   ____________________';
      else if (sec.mode === 'standard' && ansStyle === 'inline-ans') suffix = '   Ans.: ___________________';

      children.push(
        new Paragraph({
          indent: { left: 420 },
          spacing: { before: 60, after: 40 },
          children: [
            new TextRun({ text: `${qIdx + 1}. `, bold: true, size: boldSz }),
            ...buildQuestionTextRuns(q.text || '', suffix)
          ]
        })
      );

      const qImgP = makeImageParagraph(q.image, 320);
      if (qImgP) children.push(qImgP);

      if (sec.mode === 'mcq' && Array.isArray(q.options)) {
        const tickPrefix = sec.mcqTickBox ? '☐ ' : '';
        const makeOptCell = (opt, idx, pctWidth) => {
          if (!opt) {
            return new TableCell({ width: { size: pctWidth, type: WidthType.PERCENTAGE }, borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder }, children: [new Paragraph('')] });
          }
          const lbl = (opt.label || String.fromCharCode(65 + idx)).toLowerCase();
          const cellKids = [
            new Paragraph({
              children: [
                new TextRun({ text: `${tickPrefix}(${lbl}) `, bold: true, size: 20 }),
                new TextRun({ text: String(opt.text || ''), size: 20 })
              ]
            })
          ];
          const imgP = makeImageParagraph(opt.image, 0);
          if (imgP) cellKids.push(imgP);
          return new TableCell({
            width: { size: pctWidth, type: WidthType.PERCENTAGE },
            borders: { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder },
            children: cellKids
          });
        };
        if (sec.mcqLayout === 'inline') {
          const cells = [0, 1, 2, 3].map(idx => makeOptCell(q.options[idx], idx, 25));
          children.push(new Table({ width: { size: 95, type: WidthType.PERCENTAGE }, indent: { size: 300, type: WidthType.DXA }, rows: [new TableRow({ children: cells })] }));
        } else if (sec.mcqLayout === 'vertical') {
          const optRows = q.options.map((opt, idx) => new TableRow({ children: [makeOptCell(opt, idx, 100)] }));
          children.push(new Table({ width: { size: 95, type: WidthType.PERCENTAGE }, indent: { size: 300, type: WidthType.DXA }, rows: optRows }));
        } else {
          const optRows = [];
          for (let i = 0; i < q.options.length; i += 2) {
            optRows.push(new TableRow({ children: [makeOptCell(q.options[i], i, 50), makeOptCell(q.options[i + 1], i + 1, 50)] }));
          }
          children.push(new Table({ width: { size: 95, type: WidthType.PERCENTAGE }, indent: { size: 300, type: WidthType.DXA }, rows: optRows }));
        }
      }

      if (sec.mode === 'match' && Array.isArray(q.pairs) && q.pairs.length > 0) {
        const matchRows = q.pairs.map((pair, pIdx) => {
          const leftKids = [new Paragraph({ children: [new TextRun({ text: `${pIdx + 1}. ${pair.leftText || ''}`, size: 20 })] })];
          const lImg = makeImageParagraph(pair.leftImage, 0);
          if (lImg) leftKids.push(lImg);

          const rightKids = [new Paragraph({ children: [new TextRun({ text: `${pair.rightText || ''}`, size: 20 })] })];
          const rImg = makeImageParagraph(pair.rightImage, 0);
          if (rImg) rightKids.push(rImg);

          return new TableRow({
            children: [
              new TableCell({ width: { size: 38, type: WidthType.PERCENTAGE }, borders: { top: dottedBorder, bottom: dottedBorder, left: dottedBorder, right: dottedBorder }, children: leftKids }),
              new TableCell({ width: { size: 24, type: WidthType.PERCENTAGE }, borders: { top: dottedBorder, bottom: dottedBorder, left: dottedBorder, right: dottedBorder }, children: [new Paragraph('')] }),
              new TableCell({ width: { size: 38, type: WidthType.PERCENTAGE }, borders: { top: dottedBorder, bottom: dottedBorder, left: dottedBorder, right: dottedBorder }, children: rightKids })
            ]
          });
        });
        children.push(new Table({ width: { size: 96, type: WidthType.PERCENTAGE }, indent: { size: 200, type: WidthType.DXA }, rows: matchRows }));
      }

      if (Array.isArray(q.subQuestions) && q.subQuestions.length > 0) {
        q.subQuestions.forEach((sq, subIdx) => {
          children.push(
            new Paragraph({
              indent: { left: 420 },
              spacing: { before: 40, after: 30 },
              children: [
                new TextRun({ text: `${subLetters[subIdx] || (subIdx + 1)}) `, bold: true, size: 20 }),
                new TextRun({ text: String(sq.text || ''), size: 20 })
              ]
            })
          );
          const sqImg = makeImageParagraph(sq.image, 520);
          if (sqImg) children.push(sqImg);
        });
      }

      if (sec.mode === 'standard' && ansStyle === 'ans-line') {
        const lineCnt = Math.max(1, Math.min(20, Number(sec.ansLines) || 1));
        children.push(
          new Paragraph({
            indent: { left: 420 },
            spacing: { before: 40, after: lineCnt > 1 ? 60 : 80 },
            children: [
              new TextRun({ text: 'Ans.:  ', bold: true, color: '1E293B', size: normSz }),
              new TextRun({ text: '_____________________________________________________________________', size: normSz, color: '475569' })
            ]
          })
        );
        for (let l = 1; l < lineCnt; l++) {
          children.push(
            new Paragraph({
              indent: { left: 420 },
              spacing: { before: 40, after: l === lineCnt - 1 ? 80 : 60 },
              children: [
                new TextRun({ text: '___________________________________________________________________________', size: normSz, color: '475569' })
              ]
            })
          );
        }
      }
    });
    }

    children.push(new Paragraph({ spacing: { after: 100 }, children: [] }));
  });

  const baseHalfPt = Math.round(basePt * 2);
  const subLower = String(paper.subject || '').toLowerCase();
  const fStyle = String(paper.fontStyle || 'auto');
  let docxFont = 'Cambria';
  if (fStyle === 'anek-kannada' || (fStyle === 'auto' && subLower.includes('kannada'))) {
    docxFont = 'Anek Kannada';
  } else if (fStyle === 'poppins' || (fStyle === 'auto' && subLower.includes('hindi'))) {
    docxFont = 'Poppins';
  }

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: docxFont,
            size: baseHalfPt
          }
        }
      }
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 454, right: 680, bottom: 454, left: 680, footer: 227 },
            borders: {
              pageBorderTop: doublePageBorder,
              pageBorderBottom: doublePageBorder,
              pageBorderLeft: doublePageBorder,
              pageBorderRight: doublePageBorder
            }
          }
        },
        footers: {
          default: new Footer({
            children: [
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                rows: [
                  new TableRow({
                    children: [
                      new TableCell({
                        width: { size: 28, type: WidthType.PERCENTAGE },
                        shading: { fill: 'F8FAFC' },
                        borders: { top: thinBorder, bottom: noBorder, left: noBorder, right: noBorder },
                        children: [
                          new Paragraph({
                            spacing: { before: 15, after: 10 },
                            children: [
                              new TextRun({ text: 'Page ', bold: true, size: 15, color: '1E293B' }),
                              new TextRun({ children: [PageNumber.CURRENT], bold: true, size: 15, color: '1E293B' })
                            ]
                          })
                        ]
                      }),
                      new TableCell({
                        width: { size: 44, type: WidthType.PERCENTAGE },
                        shading: { fill: 'F8FAFC' },
                        borders: { top: thinBorder, bottom: noBorder, left: noBorder, right: noBorder },
                        children: [
                          new Paragraph({
                            alignment: AlignmentType.CENTER,
                            spacing: { before: 15, after: 10 },
                            children: [new TextRun({ text: '★ Best of Luck ★   |   P.T.O.', bold: true, size: 15, color: '1E293B' })]
                          })
                        ]
                      }),
                      new TableCell({
                        width: { size: 28, type: WidthType.PERCENTAGE },
                        shading: { fill: 'F8FAFC' },
                        borders: { top: thinBorder, bottom: noBorder, left: noBorder, right: noBorder },
                        children: [
                          new Paragraph({
                            alignment: AlignmentType.RIGHT,
                            spacing: { before: 15, after: 10 },
                            children: [new TextRun({ text: 'Success School, Indi', bold: true, size: 15, color: '1E293B' })]
                          })
                        ]
                      })
                    ]
                  })
                ]
              })
            ]
          })
        },
        children
      }
    ]
  });

  return Packer.toBuffer(doc);
}

module.exports = { buildQuestionPaperDocxBuffer };
