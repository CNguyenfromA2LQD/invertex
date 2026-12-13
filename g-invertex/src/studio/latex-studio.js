import { state } from '../app/state.js';
import { showToast } from '../tools/interaction.js';
import { buildSvgString, buildTikzCode, copyText } from '../export/exporters.js';
import { markProjectDirty, scheduleSettingsSync } from '../storage/autosave.js';

// =========================================================================
// 13. OLYMPIAD LATEX COMPILER & PDF STUDIO (HÌNH HỌC · SỐ HỌC · GIẢI TÍCH)
// =========================================================================
export function expandOlympiadMacros(text) {
  return text
    .replace(/\/tg(?![A-Za-z])/gi, '\\triangle')
    .replace(/\/dd(?![A-Za-z])/gi, '\\sim')
    .replace(/\/ss(?![A-Za-z])/gi, '\\parallel')
    .replace(/\/vg(?![A-Za-z])/gi, '\\perp')
    .replace(/\/pt(?![A-Za-z])/gi, '\\mathcal{P}')
    .replace(/\/goc(?![A-Za-z])/gi, '\\widehat')
    .replace(/\/ch(?![A-Za-z])/gi, '\\mid')
    .replace(/\/kch(?![A-Za-z])/gi, '\\nmid')
    .replace(/\/mod(?![A-Za-z])/gi, '\\equiv \\pmod{m}')
    .replace(/\/lim(?![A-Za-z])/gi, '\\lim_{x \\to \\infty}')
    .replace(/\/tp(?![A-Za-z])/gi, '\\int_{a}^{b} f(x)\\,dx')
    .replace(/\/sum(?![A-Za-z])/gi, '\\sum_{i=1}^{n}')
    .replace(/\/prod(?![A-Za-z])/gi, '\\prod_{i=1}^{n}')
    .replace(/\/can(?![A-Za-z])/gi, '\\sqrt')
    // Toán tử gõ tự nhiên -> lệnh LaTeX chuẩn
    .replace(/<=>/g, '\\Leftrightarrow ')
    .replace(/=>/g, '\\Rightarrow ')
    .replace(/->/g, '\\to ')
    .replace(/>=/g, '\\ge ')
    .replace(/<=/g, '\\le ')
    .replace(/!=/g, '\\neq ')
    .replace(/~=/g, '\\approx ')
    .replace(/\+-/g, '\\pm ')
    // Ký hiệu Unicode đã tự đổi live -> lệnh LaTeX chuẩn khi xuất .tex / render
    .replace(/△/g, '\\triangle ')
    .replace(/∼/g, '\\sim ')
    .replace(/∥/g, '\\parallel ')
    .replace(/⊥/g, '\\perp ')
    .replace(/∣/g, '\\mid ')
    .replace(/∤/g, '\\nmid ')
    .replace(/⇔/g, '\\Leftrightarrow ')
    .replace(/⇒/g, '\\Rightarrow ')
    .replace(/→/g, '\\to ')
    .replace(/≥/g, '\\ge ')
    .replace(/≤/g, '\\le ')
    .replace(/≠/g, '\\neq ')
    .replace(/≈/g, '\\approx ')
    .replace(/±/g, '\\pm ')
    .replace(/∞/g, '\\infty ');
}

// Đổi live các ký tự gõ tự nhiên ngay tại con trỏ trong ô nhập
export function applyLiveNaturalTyping(ta) {
  if (!state.naturalTypeEnabled) return;
  const pos = ta.selectionStart;
  if (pos !== ta.selectionEnd || pos === 0) return;
  const before = ta.value.slice(0, pos);

  const rules = [
    { suf: '<=>', rep: '⇔' },
    { suf: '=>', rep: '⇒' },
    { suf: '->', rep: '→' },
    { suf: '>=', rep: '≥' },
    { suf: '<=', rep: '≤' },
    { suf: '!=', rep: '≠' },
    { suf: '~=', rep: '≈' },
    { suf: '+-', rep: '±' },
    { suf: '/tg ', rep: '△ ' },
    { suf: '/dd ', rep: '∼ ' },
    { suf: '/ss ', rep: '∥ ' },
    { suf: '/vg ', rep: '⊥ ' },
    { suf: '/ch ', rep: '∣ ' },
    { suf: '/kch ', rep: '∤ ' },
    { suf: ' oo ', rep: ' ∞ ' },
  ];

  for (const r of rules) {
    if (before.endsWith(r.suf)) {
      const start = pos - r.suf.length;
      ta.setRangeText(r.rep, start, pos, 'end');
      return;
    }
  }
}

// Chuyển tỉ số AB/AC, \overline{AB}/\overline{AC} sang \dfrac{...}{...}
// Bảo vệ các cụm trong chỉ số dưới _{...} (vd: \mathcal{P}_{P/(O)}) không bị biến thành phân số đứng
export function convertRatiosToFrac(mathSrc) {
  const placeholders = [];
  let protectedSrc = mathSrc.replace(/_\{[^{}]+\}/g, (m) => {
    const idx = placeholders.length;
    placeholders.push(m);
    return `@@SUB${idx}@@`;
  });
  const atom = '(?:\\\\(?:overline|overrightarrow|widehat|sqrt)\\{[^{}]+\\}|\\([^()]+\\)|[A-Za-z0-9]+(?:@@SUB\\d+@@|_[A-Za-z0-9])?(?:\\^[A-Za-z0-9{}]+)?[\'\\*]*)';
  const re = new RegExp(`(${atom})\\s*\\/\\s*(${atom})`, 'g');
  for (let pass = 0; pass < 3; pass++) {
    const next = protectedSrc.replace(re, '\\dfrac{$1}{$2}');
    if (next === protectedSrc) break;
    protectedSrc = next;
  }
  return protectedSrc.replace(/@@SUB(\d+)@@/g, (_, idx) => placeholders[Number(idx)]);
}

export function normalizeLatexSource(rawText) {
  const parts = rawText.split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+?\$)/g);
  return parts.map((seg) => {
    if (seg.startsWith('$$') && seg.endsWith('$$')) {
      const inner = convertRatiosToFrac(expandOlympiadMacros(seg.slice(2, -2)));
      return `$$${inner}$$`;
    }
    if (seg.startsWith('$') && seg.endsWith('$')) {
      const inner = convertRatiosToFrac(expandOlympiadMacros(seg.slice(1, -1)));
      return `$${inner}$`;
    }
    return expandOlympiadMacros(seg);
  }).join('');
}

export function renderMathInlineToHtml(rawMath) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  let s = convertRatiosToFrac(expandOlympiadMacros(rawMath));

  function readBraced(str, startIdx) {
    let idx = startIdx;
    while (idx < str.length && str[idx] === ' ') idx++;
    if (str[idx] !== '{') return null;
    let depth = 0, i = idx;
    while (i < str.length) {
      if (str[i] === '{') depth++;
      else if (str[i] === '}') {
        depth--;
        if (depth === 0) return { content: str.slice(idx + 1, i), end: i + 1 };
      }
      i++;
    }
    return null;
  }

  function readBracketed(str, startIdx) {
    let idx = startIdx;
    while (idx < str.length && str[idx] === ' ') idx++;
    if (str[idx] !== '[') return null;
    let depth = 0, i = idx;
    while (i < str.length) {
      if (str[i] === '[') depth++;
      else if (str[i] === ']') {
        depth--;
        if (depth === 0) return { content: str.slice(idx + 1, i), end: i + 1 };
      }
      i++;
    }
    return null;
  }

  // Đọc tùy chọn _{sub} và ^{sup} theo thứ tự bất kỳ sau toán tử lớn (\sum, \prod, \int, \lim)
  function readSubSup(str, startIdx) {
    let sub = null, sup = null, i = startIdx;
    for (let k = 0; k < 2; k++) {
      while (i < str.length && str[i] === ' ') i++;
      if (str[i] === '_' && sub === null) {
        const b = readBraced(str, i + 1);
        if (b) { sub = b.content; i = b.end; continue; }
        if (i + 1 < str.length) { sub = str[i + 1]; i += 2; continue; }
      }
      if (str[i] === '^' && sup === null) {
        const b = readBraced(str, i + 1);
        if (b) { sup = b.content; i = b.end; continue; }
        if (i + 1 < str.length) { sup = str[i + 1]; i += 2; continue; }
      }
      break;
    }
    return { sub, sup, end: i };
  }

  const SYMBOLS = {
    '\\triangle': '△', '\\sim': '∼', '\\parallel': '∥', '\\perp': '⊥',
    '\\mid': '∣', '\\nmid': '∤', '\\forall': '∀', '\\exists': '∃',
    '\\subset': '⊂', '\\subseteq': '⊆', '\\supset': '⊃',
    '\\lfloor': '⌊', '\\rfloor': '⌋', '\\lceil': '⌈', '\\rceil': '⌉',
    '\\partial': '∂', '\\approx': '≈',
    '\\Rightarrow': '⇒', '\\Leftrightarrow': '⇔', '\\to': '→', '\\rightarrow': '→',
    '\\in': '∈', '\\notin': '∉', '\\cap': '∩', '\\cup': '∪',
    '\\cdot': '·', '\\times': '×', '\\circ': '°', '\\angle': '∠',
    '\\equiv': '≡', '\\neq': '≠', '\\ne': '≠', '\\le': '≤', '\\ge': '≥',
    '\\pm': '±', '\\infty': '∞', '\\alpha': 'α', '\\beta': 'β', '\\gamma': 'γ',
    '\\delta': 'δ', '\\theta': 'θ', '\\omega': 'ω', '\\Omega': 'Ω', '\\pi': 'π', '\\Phi': 'Φ',
  };

  const UPRIGHT_FNS = new Set(['\\gcd', '\\sin', '\\cos', '\\tan', '\\cot', '\\ln', '\\log', '\\max', '\\min', '\\det', '\\deg', '\\mod']);
  const BLACKBOARD = { N: 'ℕ', Z: 'ℤ', Q: 'ℚ', R: 'ℝ', C: 'ℂ', P: 'ℙ' };

  function compile(str) {
    let out = '';
    let i = 0;
    while (i < str.length) {
      const ch = str[i];

      // Môi trường hệ phương trình \begin{cases} ... \end{cases}
      if (str.startsWith('\\begin{cases}', i)) {
        const endTag = '\\end{cases}';
        const endPos = str.indexOf(endTag, i + 13);
        if (endPos !== -1) {
          const inner = str.slice(i + 13, endPos).trim();
          const rows = inner.split(/\\\\/).map((r) => r.trim()).filter(Boolean);
          const rowsHtml = rows.map((r) => {
            const cols = r.split('&').map((c) => `<span>${compile(c.trim())}</span>`).join('');
            return `<div class="math-cases-row">${cols}</div>`;
          }).join('');
          out += `<span class="math-cases"><svg class="math-cases-brace" viewBox="0 0 14 48" preserveAspectRatio="none"><path d="M 12 2 C 6 2 6 8 6 14 L 6 19 C 6 22 4 24 1 24 C 4 24 6 26 6 29 L 6 34 C 6 40 6 46 12 46" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/></svg><span class="math-cases-rows">${rowsHtml}</span></span>`;
          i = endPos + endTag.length;
          continue;
        }
      }

      if (ch === '\\') {
        if (str[i + 1] === ',' || str[i + 1] === ';' || str[i + 1] === ' ') {
          out += '<span style="display:inline-block;width:0.2em;"></span>';
          i += 2; continue;
        }
        const cmdMatch = str.slice(i).match(/^\\[A-Za-z]+/);
        if (cmdMatch) {
          const cmd = cmdMatch[0];
          const after = i + cmd.length;

          if (cmd === '\\quad') { out += '<span style="display:inline-block;width:0.85em;"></span>'; i = after; continue; }
          if (cmd === '\\qquad') { out += '<span style="display:inline-block;width:1.5em;"></span>'; i = after; continue; }

          if (cmd === '\\dfrac' || cmd === '\\frac') {
            const a1 = readBraced(str, after);
            const a2 = a1 ? readBraced(str, a1.end) : null;
            if (a1 && a2) {
              out += `<span class="math-frac"><span class="math-num">${compile(a1.content)}</span><span class="math-den">${compile(a2.content)}</span></span>`;
              i = a2.end; continue;
            }
          }
          if (cmd === '\\binom') {
            const a1 = readBraced(str, after);
            const a2 = a1 ? readBraced(str, a1.end) : null;
            if (a1 && a2) {
              out += `<span class="math-binom"><span class="math-binom-paren">(</span><span class="math-binom-stack"><span>${compile(a1.content)}</span><span>${compile(a2.content)}</span></span><span class="math-binom-paren">)</span></span>`;
              i = a2.end; continue;
            }
          }
          if (cmd === '\\sqrt') {
            const idxBr = readBracketed(str, after);
            const bodyBr = readBraced(str, idxBr ? idxBr.end : after);
            if (bodyBr) {
              const idxHtml = idxBr ? `<span class="math-sqrt-idx">${compile(idxBr.content)}</span>` : '';
              out += `<span class="math-sqrt">${idxHtml}<svg class="math-sqrt-rad" viewBox="0 0 12 22" preserveAspectRatio="none"><polyline points="1,12 4,11 6.5,20 11.5,1" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/></svg><span class="math-sqrt-body">${compile(bodyBr.content)}</span></span>`;
              i = bodyBr.end; continue;
            }
          }
          if (cmd === '\\sum' || cmd === '\\prod') {
            const lims = readSubSup(str, after);
            const sym = cmd === '\\sum' ? '∑' : '∏';
            out += `<span class="math-bigop">${lims.sup !== null ? `<span class="math-bigop-lim">${compile(lims.sup)}</span>` : ''}<span class="math-bigop-sym">${sym}</span>${lims.sub !== null ? `<span class="math-bigop-lim">${compile(lims.sub)}</span>` : ''}</span>`;
            i = lims.end; continue;
          }
          if (cmd === '\\lim') {
            const lims = readSubSup(str, after);
            out += `<span class="math-lim"><span class="math-lim-word">lim</span>${lims.sub !== null ? `<span class="math-lim-sub">${compile(lims.sub)}</span>` : ''}</span>`;
            i = lims.end; continue;
          }
          if (cmd === '\\int') {
            const lims = readSubSup(str, after);
            const boundsHtml = (lims.sup !== null || lims.sub !== null)
              ? `<span class="math-int-bounds"><span>${lims.sup !== null ? compile(lims.sup) : ''}</span><span>${lims.sub !== null ? compile(lims.sub) : ''}</span></span>`
              : '';
            out += `<span class="math-int"><span class="math-int-sym">∫</span>${boundsHtml}</span>`;
            i = lims.end; continue;
          }
          if (cmd === '\\overline') {
            const a1 = readBraced(str, after);
            if (a1) { out += `<span class="math-overline">${compile(a1.content)}</span>`; i = a1.end; continue; }
          }
          if (cmd === '\\overrightarrow' || cmd === '\\vec') {
            const a1 = readBraced(str, after);
            if (a1) {
              out += `<span class="math-vec"><svg class="math-vec-arrow" viewBox="0 0 40 6" preserveAspectRatio="none"><line x1="1" y1="3.5" x2="36" y2="3.5" stroke="currentColor" stroke-width="1.2"/><polyline points="32,1 37,3.5 32,5.5" fill="none" stroke="currentColor" stroke-width="1.2"/></svg><span>${compile(a1.content)}</span></span>`;
              i = a1.end; continue;
            }
          }
          if (cmd === '\\widehat') {
            const a1 = readBraced(str, after);
            if (a1) {
              out += `<span class="math-hat"><svg class="math-hat-mark" viewBox="0 0 36 6" preserveAspectRatio="none"><polyline points="2,5.5 18,1 34,5.5" fill="none" stroke="currentColor" stroke-width="1.2"/></svg><span>${compile(a1.content)}</span></span>`;
              i = a1.end; continue;
            }
          }
          if (cmd === '\\pmod') {
            const a1 = readBraced(str, after);
            if (a1) { out += `<span class="math-pmod">(mod ${compile(a1.content)})</span>`; i = a1.end; continue; }
          }
          if (cmd === '\\mathbb') {
            const a1 = readBraced(str, after);
            if (a1) {
              const mapped = a1.content.split('').map((c) => BLACKBOARD[c] || esc(c)).join('');
              out += `<span class="math-bb">${mapped}</span>`;
              i = a1.end; continue;
            }
          }
          if (cmd === '\\operatorname') {
            const a1 = readBraced(str, after);
            if (a1) { out += `<span class="math-fn">${esc(a1.content)}</span>`; i = a1.end; continue; }
          }
          if (cmd === '\\mathcal') {
            const a1 = readBraced(str, after);
            if (a1) {
              const txt = a1.content === 'P' ? '𝒫' : a1.content === 'I' ? 'ℐ' : esc(a1.content);
              out += `<span>${txt}</span>`;
              i = a1.end; continue;
            }
          }
          if (cmd === '\\text') {
            const a1 = readBraced(str, after);
            if (a1) { out += `<span style="font-style:normal;">${esc(a1.content)}</span>`; i = a1.end; continue; }
          }
          if (UPRIGHT_FNS.has(cmd)) {
            out += `<span class="math-fn">${cmd.slice(1)}</span>`;
            i = after; continue;
          }
          if (SYMBOLS[cmd]) {
            const isPrefix = cmd === '\\triangle' || cmd === '\\angle' || cmd === '\\forall' || cmd === '\\exists';
            const isBinOp = ['\\sim', '\\parallel', '\\perp', '\\mid', '\\nmid', '\\subset', '\\subseteq', '\\supset', '\\approx', '\\Rightarrow', '\\Leftrightarrow', '\\to', '\\rightarrow', '\\in', '\\notin', '\\cap', '\\cup', '\\cdot', '\\times', '\\equiv', '\\neq', '\\ne', '\\le', '\\ge', '\\pm'].includes(cmd);
            const cls = isPrefix ? 'math-prefix' : isBinOp ? 'math-op' : '';
            out += cls ? `<span class="${cls}">${SYMBOLS[cmd]}</span>` : `<span>${SYMBOLS[cmd]}</span>`;
            let nextI = after;
            if (isPrefix || isBinOp) {
              while (nextI < str.length && str[nextI] === ' ') nextI++;
            }
            i = nextI; continue;
          }
          out += esc(cmd);
          i = after; continue;
        }
      }

      if (ch === '_' || ch === '^') {
        const tag = ch === '_' ? 'sub' : 'sup';
        if (str[i + 1] === '{') {
          const b = readBraced(str, i + 1);
          if (b) { out += `<${tag}>${compile(b.content)}</${tag}>`; i = b.end; continue; }
        } else if (i + 1 < str.length) {
          out += `<${tag}>${compile(str[i + 1])}</${tag}>`;
          i += 2; continue;
        }
      }

      if (/[A-Za-z]/.test(ch)) {
        out += `<span class="math-var">${ch}</span>`;
        i++; continue;
      }
      if (ch === '=' || ch === '+' || ch === '-' || ch === '<' || ch === '>') {
        out += `<span class="math-op">${ch === '-' ? '−' : esc(ch)}</span>`;
        i++; continue;
      }
      if (ch === ' ') {
        i++; continue;
      }
      out += esc(ch);
      i++;
    }
    return out;
  }

  return compile(s);
}

export function renderLatexDocumentHtml(rawText) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const paragraphs = rawText.split(/\n{2,}/);
  return paragraphs.map((para) => {
    const segs = para.split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+?\$)/g);
    const html = segs.map((seg) => {
      if (seg.startsWith('$$') && seg.endsWith('$$')) {
        return `<span class="math-display">${renderMathInlineToHtml(seg.slice(2, -2))}</span>`;
      }
      if (seg.startsWith('$') && seg.endsWith('$')) {
        return `<span class="math-inline">${renderMathInlineToHtml(seg.slice(1, -1))}</span>`;
      }
      let plain = esc(seg)
        .replace(/\/tg(?![A-Za-z])/gi, '△')
        .replace(/\/dd(?![A-Za-z])/gi, '∼')
        .replace(/\/ss(?![A-Za-z])/gi, '∥')
        .replace(/\/vg(?![A-Za-z])/gi, '⊥')
        .replace(/\/ch(?![A-Za-z])/gi, '∣')
        .replace(/\/kch(?![A-Za-z])/gi, '∤')
        .replace(/\/pt(?![A-Za-z])/gi, '𝒫');
      if (typeof state.naturalTypeEnabled === 'undefined' || state.naturalTypeEnabled) {
        plain = plain
          .replace(/&lt;=&gt;/g, '<span class="math-op">⇔</span>')
          .replace(/=&gt;/g, '<span class="math-op">⇒</span>')
          .replace(/-&gt;/g, '<span class="math-op">→</span>')
          .replace(/&gt;=/g, '<span class="math-op">≥</span>')
          .replace(/&lt;=/g, '<span class="math-op">≤</span>')
          .replace(/!=/g, '<span class="math-op">≠</span>')
          .replace(/~=/g, '<span class="math-op">≈</span>')
          .replace(/\+-/g, '<span class="math-op">±</span>')
          // Tự động hiển thị phân số đứng cho tỉ số tự nhiên ngoài $...$ (tránh ngày tháng 20/11/2026)
          .replace(/(?<![0-9A-Za-z\/])([A-Za-z0-9]{1,4})\/([A-Za-z0-9]{1,4})(?![0-9A-Za-z\/])/g,
            '<span class="math-inline"><span class="math-frac"><span class="math-num">$1</span><span class="math-den">$2</span></span></span>');
      }
      return plain.replace(/\n/g, '<br/>');
    }).join('');
    return `<p>${html}</p>`;
  }).join('');
}

export function buildFullLatexTex() {
  const title = document.getElementById('latexTitleInput').value.trim() || 'Bài toán Olympiad';
  const bodyTex = normalizeLatexSource(document.getElementById('latexEditor').value);
  const layout = document.getElementById('latexLayoutSelect').value;

  let mainBlock = bodyTex;
  if (layout === 'right') {
    const tikzCode = buildTikzCode();
    mainBlock = `\\noindent\\begin{minipage}[t]{0.54\\textwidth}\n${bodyTex}\n\\end{minipage}\\hfill\n\\begin{minipage}[t]{0.42\\textwidth}\n\\centering\n${tikzCode}\n\\end{minipage}`;
  } else if (layout === 'top') {
    const tikzCode = buildTikzCode();
    mainBlock = `\\begin{center}\n${tikzCode}\n\\end{center}\n\\vspace{10pt}\n${bodyTex}`;
  }

  const pkgs = layout === 'text' ? 'amsmath,amssymb,geometry' : 'amsmath,amssymb,geometry,tikz';
  return [
    '\\documentclass[12pt,a4paper]{article}',
    '\\usepackage[utf8]{vietnam}',
    `\\usepackage{${pkgs}}`,
    '\\geometry{margin=18mm}',
    '\\begin{document}',
    `\\begin{center}\\Large\\textbf{${title}}\\end{center}`,
    '\\vspace{6pt}',
    mainBlock,
    '\\end{document}',
  ].join('\n');
}

// Studio Controller (3 Tabs + Wrap Modes + 3 Layouts + Print PDF + Download .tex)
export let activeWrapMode = null; // null | 'bar' | 'vec' | 'hat' | 'sqrt'
state.naturalTypeEnabled = true;

export const WRAP_CMDS = {
  bar: { cmd: '\\overline', label: 'độ dài đại số \\overline{...}', btnId: 'btnWrapBar' },
  vec: { cmd: '\\overrightarrow', label: 'vectơ \\overrightarrow{...}', btnId: 'btnWrapVec' },
  hat: { cmd: '\\widehat', label: 'mũ góc \\widehat{...}', btnId: 'btnWrapHat' },
  sqrt: { cmd: '\\sqrt', label: 'căn bậc hai \\sqrt{...}', btnId: 'btnWrapSqrt' },
};

export function wrapEditorSelection(mode) {
  const ta = document.getElementById('latexEditor');
  const start = ta.selectionStart, end = ta.selectionEnd;
  if (start === end) return false;
  const selected = ta.value.slice(start, end);
  const cfg = WRAP_CMDS[mode];
  if (!cfg) return false;
  ta.setRangeText(`${cfg.cmd}{${selected}}`, start, end, 'end');
  ta.focus();
  renderStudioPreview();
  return true;
}

export function insertAtEditorCursor(snippet) {
  const ta = document.getElementById('latexEditor');
  const start = ta.selectionStart, end = ta.selectionEnd;
  ta.setRangeText(snippet, start, end, 'end');
  ta.focus();
  renderStudioPreview();
}

export function renderStudioPreview() {
  const title = document.getElementById('latexTitleInput').value.trim();
  markProjectDirty('latex');
  const layout = document.getElementById('latexLayoutSelect').value;
  const figPct = document.getElementById('latexFigScale').value + '%';
  document.getElementById('latexFigScaleVal').textContent = figPct;
  document.getElementById('latexFigScaleWrap').style.display = layout === 'text' ? 'none' : 'flex';

  const bodyHtml = renderLatexDocumentHtml(document.getElementById('latexEditor').value);
  const sheet = document.getElementById('latexPreviewSheet');

  let contentHtml = '';
  if (layout === 'text') {
    contentHtml = `<div class="latex-text-box">${bodyHtml}</div>`;
  } else {
    const svgHtml = buildSvgString('#ffffff');
    const layoutClass = layout === 'right' ? 'latex-layout-right' : 'latex-layout-top';
    contentHtml = layout === 'right'
      ? `<div class="${layoutClass}" style="--fig-pct:${figPct};">
           <div class="latex-text-box">${bodyHtml}</div>
           <div class="latex-fig-box">${svgHtml}</div>
         </div>`
      : `<div class="${layoutClass}" style="--fig-pct:${figPct};">
           <div class="latex-fig-box">${svgHtml}</div>
           <div class="latex-text-box">${bodyHtml}</div>
         </div>`;
  }

  sheet.innerHTML = `${title ? `<div class="latex-sheet-title">${title.replace(/</g, '&lt;')}</div>` : ''}${contentHtml}`;
}

export function openLatexStudio() {
  const ta = document.getElementById('latexEditor');
  if (!ta.value.trim()) {
    ta.value = 'Cho $/tg ABC$ nội tiếp $(O)$. Xét tỉ số $AB/AC = \\overline{MB}/\\overline{MC}$ và $/tg ABM /dd /tg ACN$.\n\nTa có $MN /ss BC$, $AH /vg BC$ và $/pt_{P/(O)} = \\overrightarrow{PA} \\cdot \\overrightarrow{PB}$.';
  }
  renderStudioPreview();
  document.getElementById('studioBackdrop').classList.add('open');
}

export function closeLatexStudio() {
  document.getElementById('studioBackdrop').classList.remove('open');
}

export function toggleWrapBtn(mode) {
  if (wrapEditorSelection(mode)) {
    showToast(`Đã bọc ${WRAP_CMDS[mode].label}`);
    return;
  }
  activeWrapMode = activeWrapMode === mode ? null : mode;
  for (const [m, cfg] of Object.entries(WRAP_CMDS)) {
    document.getElementById(cfg.btnId).classList.toggle('wrap-active', activeWrapMode === m);
  }
  if (activeWrapMode) {
    showToast(`Hãy bôi đen đoạn chữ trong ô gõ để tự bọc ${WRAP_CMDS[activeWrapMode].label}`);
  }
}

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  document.getElementById('btnLatexStudio').addEventListener('click', openLatexStudio);
  document.getElementById('btnCloseStudio').addEventListener('click', closeLatexStudio);
  document.getElementById('studioBackdrop').addEventListener('click', (e) => {
    if (e.target.id === 'studioBackdrop') closeLatexStudio();
  });
  document.getElementById('latexTabs').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-ltab]');
    if (!btn) return;
    const tab = btn.dataset.ltab;
    document.querySelectorAll('#latexTabs .ltab-btn').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('#latexToolbar .latex-tab-panel').forEach((p) => {
      p.classList.toggle('active', p.dataset.ltabPanel === tab);
    });
  });
  document.getElementById('latexTitleInput').addEventListener('input', renderStudioPreview);
  document.getElementById('btnNaturalType').addEventListener('click', (e) => {
    state.naturalTypeEnabled = !state.naturalTypeEnabled;
    e.currentTarget.classList.toggle('active', state.naturalTypeEnabled);
    try { localStorage.setItem('olympiad_dgs_natural_type', state.naturalTypeEnabled ? '1' : '0'); } catch (_) {}
    scheduleSettingsSync();
    renderStudioPreview();
    showToast(state.naturalTypeEnabled ? 'Đã bật Gõ tự nhiên (>=, <=, =>, AB/AC tự đổi live)' : 'Đã tắt Gõ tự nhiên (chế độ LaTeX thuần)');
  });
  document.getElementById('latexEditor').addEventListener('input', (e) => {
    applyLiveNaturalTyping(e.target);
    renderStudioPreview();
  });
  document.getElementById('latexLayoutSelect').addEventListener('change', renderStudioPreview);
  document.getElementById('latexFigScale').addEventListener('input', renderStudioPreview);
  document.getElementById('btnWrapBar').addEventListener('click', () => toggleWrapBtn('bar'));
  document.getElementById('btnWrapVec').addEventListener('click', () => toggleWrapBtn('vec'));
  document.getElementById('btnWrapHat').addEventListener('click', () => toggleWrapBtn('hat'));
  document.getElementById('btnWrapSqrt').addEventListener('click', () => toggleWrapBtn('sqrt'));
  ['mouseup', 'touchend'].forEach((evt) => {
    document.getElementById('latexEditor').addEventListener(evt, () => {
      if (!activeWrapMode) return;
      setTimeout(() => {
        if (activeWrapMode && wrapEditorSelection(activeWrapMode)) {
          showToast(`Đã bọc ${WRAP_CMDS[activeWrapMode].label}`);
        }
      }, 15);
    });
  });
  document.getElementById('latexToolbar').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-ins]');
    if (b) insertAtEditorCursor(b.dataset.ins);
  });
  document.getElementById('btnCopyTex').addEventListener('click', () => copyText(buildFullLatexTex()));
  document.getElementById('btnDownloadTex').addEventListener('click', () => {
    const tex = buildFullLatexTex();
    const blob = new Blob([tex], { type: 'text/x-tex;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'olympiad_solution.tex'; a.click();
    URL.revokeObjectURL(url);
    showToast('Đã tải xuống file olympiad_solution.tex');
  });
  document.getElementById('btnExportPdf').addEventListener('click', () => {
    renderStudioPreview();
    const printArea = document.getElementById('printArea');
    printArea.innerHTML = '';
    const clone = document.getElementById('latexPreviewSheet').cloneNode(true);
    printArea.appendChild(clone);
    window.print();
  });
}
