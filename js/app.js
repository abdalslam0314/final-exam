(() => {
  'use strict';

  const Sec = window.PortalSecurity;
  const escapeHtml = Sec.escapeHtml;

  const STORAGE_KEY_DATA = 'fsp_sport_portal_data_v2';
  const STORAGE_KEY_USERS = 'fsp_sport_portal_users_v1';
  const STORAGE_KEY_IP_SESSIONS = 'fsp_sport_portal_ip_sessions_v1';
  const STORAGE_KEY_DEVICE = 'fsp_sport_portal_device_id_v1';
  const STORAGE_KEY_FB_URL = 'fsp_sport_portal_firebase_url_v1';
  const STORAGE_KEY_DATA_VER = 'fsp_sport_portal_data_ver_v1';
  const STORAGE_KEY_ACCOUNTS = 'fsp_sport_portal_accounts_v1';
  const STORAGE_KEY_SESSION = 'fsp_sport_portal_session_v1';
  const STORAGE_KEY_BROADCAST_DISMISSED = 'fsp_broadcast_dismissed_v1';
  const STORAGE_KEY_NEW_USER_TG_PENDING = 'fsp_new_user_tg_pending_v1';
  const STORAGE_KEY_LIVE_EXAM_CACHE = 'fsp_live_exam_cache_v1';
  const STORAGE_KEY_LIVE_EXAM_DONE = 'fsp_live_exam_done_v1';
  const STORAGE_KEY_LIVE_EXAM_DISMISSED = 'fsp_live_exam_dismissed_v1';
  const STORAGE_KEY_LIVE_EXAM_DRAFT = 'fsp_live_exam_draft_v1';
  const STORAGE_KEY_LIVE_EXAM_LOCKED = 'fsp_live_exam_locked_v1';
  const STORAGE_KEY_ERROR_REPORTS = 'fsp_error_reports_v1';
  const STORAGE_KEY_DELETED_ACCOUNTS = 'fsp_deleted_accounts_v1';
  function isLocallyDeletedAccount(accKey) {
    if (!accKey) return false;
    const map = storageGet(STORAGE_KEY_DELETED_ACCOUNTS, {});
    return !!(map && map[accKey] && map[accKey].deleted);
  }
  function markLocallyDeletedAccount(accKey, name) {
    if (!accKey) return;
    const map = storageGet(STORAGE_KEY_DELETED_ACCOUNTS, {}) || {};
    map[accKey] = { deleted: true, name: String(name || ''), at: new Date().toISOString() };
    storageSet(STORAGE_KEY_DELETED_ACCOUNTS, map);
  }
  async function isAccountDeletedAnywhere(accKey) {
    if (!accKey) return false;
    if (isLocallyDeletedAccount(accKey)) return true;
    if (getFirebaseUrl()) {
      const remoteDel = await cloudGet('deletedAccounts/' + accKey);
      if (remoteDel && remoteDel.deleted) {
        markLocallyDeletedAccount(accKey, remoteDel.name || '');
        return true;
      }
    }
    return false;
  }

  // Strict 3-word name validation: Arabic or English letters + spaces ONLY (no digits/symbols)
  function isValidThreePartName(name) {
    const clean = String(name || '').trim().replace(/\s+/g, ' ');
    if (!clean) return false;
    return /^[\u0600-\u06FFa-zA-Z]+(?:\s+[\u0600-\u06FFa-zA-Z]+){2,}$/.test(clean);
  }
  function normalizeSpaces(s) {
    return String(s || '').trim().replace(/\s+/g, ' ');
  }

  // Safe Firebase key from Arabic/English name
  function nameToKey(name) {
    const clean = String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    let hash = 2166136261;
    for (let i = 0; i < clean.length; i++) {
      hash ^= clean.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return 'acc_' + (hash >>> 0).toString(16);
  }

  // Smart line-by-line bulk parser for mixed batches (e.g., 50+ True/False + MCQ) pasted from AI or Word
  function parseBulkQuestions(rawText) {
    const text = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const rawLines = text.split('\n');

    const letterToIdx = {
      'أ': 0, 'ا': 0, 'إ': 0, 'آ': 0, 'a': 0, '1': 0,
      'ب': 1, 'b': 1, '2': 1,
      'ج': 2, 'c': 2, '3': 2,
      'د': 3, 'd': 3, '4': 3
    };

    const isSeparator = (line) => /^(?:-{3,}|={3,}|_{3,}|\*{3,}|\s*)$/.test(line);
    const explRe = /^(?:\*\*)?(?:التعليل|التفسير|السبب|الشرح|توضيح|ملاحظة|الاجابة لأن|Explanation)(?:\*\*)?\s*[:\-–—]\s*(.+)$/i;
    const matchHeaderRe = /^(?:\*\*)?(?:توصيل|وصل|المطابقة|طابق|أسئلة\s+التوصيل|اسئلة\s+التوصيل|Match(?:ing)?)(?:\*\*)?(?:\s*[:\-–—]\s*(.*))?$/i;
    const pairSepRe = /^(.+?)\s*(?:=>|->|←|↔|::|\|)\s*(.+)$/;
    const ansRe = /^(?:\*\*)?(?:الإجابة الصحيحة|الاجابة الصحيحة|إجابة السؤال|اجابة السؤال|الإجابة|الاجابة|الجواب|الحل|الاجابه|الإجابه|Answer)(?:\*\*)?\s*[:\-–—]\s*(.+)$/i;
    // Strict option prefix: أ) / ب) / ج) / د) or (أ) or أ- or أ. or A) / B) / C) / D)
    const optRe = /^(?:\(\s*([أاإآبجداa-dA-D])\s*\)|([أاإآبجدa-dA-D])[\)\.\-–—:])\s*(.+)$/;
    // Question start prefix: السؤال: / س1: / 1. / 1) / 1- / Q1:
    const qStartRe = /^(?:\*\*)?(?:السؤال\s*\d*|سؤال\s*\d*|س\s*\d*|Question\s*\d*|Q\s*\d*)(?:\*\*)?\s*[:\-–—\)\.]\s*(.+)$/i;
    const numberedQRe = /^(\d+)[\)\.\-–—:]\s+(.+)$/;
    const sectionHeaderRe = /^(?:أولاً|ثانياً|ثالثاً|القسم|الجزء|أسئلة\s+الصح|اسئلة\s+الصح|أسئلة\s+الاختيار|اسئلة\s+الاختيار|صح\s*(?:و|أو|\/)\s*خطأ|اختيار\s+من\s+متعدد)[:\s\-–—]*$/i;

    const cleanInline = (s) => String(s || '').replace(/^\*\*|\*\*$/g, '').trim();

    const isTfAnswerText = (ans) => {
      const a = cleanInline(ans).toLowerCase();
      return /^(?:صح|صواب|صحيح|✓|✔|true|t|خطأ|خطا|غلط|✗|✘|false|f)(?:\b|[\s\.,\(\)]|$)/i.test(a)
        || a.includes('العبارة صحيحة') || a.includes('العبارة خاطئة') || a.includes('إجابة صحيحة') || a.includes('إجابة خاطئة');
    };
    const tfAnswerBool = (ans) => {
      const a = cleanInline(ans).toLowerCase();
      if (a.includes('خطأ') || a.includes('خطا') || a.includes('غلط') || a.includes('خاطئة') || a.includes('✗') || a.includes('✘') || /^\s*(?:false|f)\b/i.test(a)) {
        return false;
      }
      return true;
    };

    const records = [];
    let cur = null;
    let lastField = null; // 'q' | 'opt' | 'ans' | 'expl'

    const flushCurrent = () => {
      if (!cur) { lastField = null; return; }
      if (cur.isMatch && cur.pairs && cur.pairs.length >= 2) {
        records.push({
          id: generateId('q'),
          type: 'match',
          text: cleanInline(cur.qText || 'وصّل كل عبارة من العمود (أ) بما يناسبها في العمود (ب)'),
          pairs: cur.pairs.slice(0, 8),
          explanation: cleanInline((cur.explanation || '').replace(/\s+/g, ' ').trim())
        });
        cur = null; lastField = null; return;
      }
      if (!cur.qText.trim()) { cur = null; lastField = null; return; }
      const qText = cleanInline(cur.qText.replace(/\s+/g, ' ').trim());
      const explanation = cleanInline(cur.explanation.replace(/\s+/g, ' ').trim());
      const ansRaw = cleanInline(cur.answerRaw);

      // Check if options are literally ["صح", "خطأ"]
      const optsClean = cur.options.map((o) => cleanInline(o));
      const areOptsTf = optsClean.length === 2 &&
        optsClean.some((o) => /^(?:صح|صواب|صحيح|true)$/i.test(o)) &&
        optsClean.some((o) => /^(?:خطأ|خطا|غلط|false)$/i.test(o));

      // Decide True/False vs MCQ accurately
      const treatAsTf = areOptsTf || (optsClean.length === 0 && isTfAnswerText(ansRaw)) || (optsClean.length === 0 && /(?:صح\s*(?:و|أو|\/)\s*خطأ|true\s*\/\s*false)/i.test(qText));

      if (treatAsTf) {
        let correctBool = true;
        if (areOptsTf) {
          const firstChar = (ansRaw[0] || '').toLowerCase();
          if (letterToIdx.hasOwnProperty(firstChar)) {
            const picked = optsClean[letterToIdx[firstChar]] || '';
            correctBool = !/خط|غلط|false/i.test(picked);
          } else {
            correctBool = tfAnswerBool(ansRaw);
          }
        } else {
          correctBool = tfAnswerBool(ansRaw);
        }
        records.push({ id: generateId('q'), type: 'tf', text: qText, correctBool, explanation });
      } else if (optsClean.length >= 2) {
        const finalOpts = optsClean.slice(0, 4);
        while (finalOpts.length < 4) finalOpts.push('—');
        let correctIndex = 0;
        const ansLetterMatch = ansRaw.match(/^(?:الاختيار\s*)?\(?([أاإآبجدa-dA-D1-4])\)?(?:[\)\.\-–—\s]|$)/);
        if (ansLetterMatch && letterToIdx.hasOwnProperty(ansLetterMatch[1].toLowerCase())) {
          correctIndex = letterToIdx[ansLetterMatch[1].toLowerCase()];
        } else {
          const foundIdx = finalOpts.findIndex((o) => o && ansRaw && (ansRaw.includes(o) || o.includes(ansRaw)));
          if (foundIdx >= 0) correctIndex = foundIdx;
        }
        records.push({ id: generateId('q'), type: 'mcq', text: qText, options: finalOpts, correctIndex, explanation });
      }
      cur = null;
      lastField = null;
    };

    const startNewQ = (textStr) => {
      flushCurrent();
      cur = { qText: cleanInline(textStr), options: [], pairs: [], isMatch: false, answerRaw: '', explanation: '' };
      lastField = 'q';
    };

    for (const raw of rawLines) {
      const line = raw.trim();
      if (!line) {
        if (cur && (cur.answerRaw || cur.explanation)) flushCurrent();
        continue;
      }
      if (isSeparator(line)) {
        flushCurrent();
        continue;
      }
      // Skip pure section titles like "أولاً: أسئلة الصح والخطأ"
      if (sectionHeaderRe.test(line)) {
        flushCurrent();
        continue;
      }

      // 0. Matching question header or pair line
      const mh = line.match(matchHeaderRe);
      if (mh) {
        flushCurrent();
        cur = { qText: cleanInline(mh[1] || 'وصّل كل عبارة من العمود (أ) بما يناسبها في العمود (ب)'), options: [], pairs: [], isMatch: true, answerRaw: '', explanation: '' };
        lastField = 'match';
        continue;
      }
      const pm = line.match(pairSepRe);
      if (pm && pm[1].trim() && pm[2].trim()) {
        if (!cur || (!cur.isMatch && cur.options.length === 0 && !cur.answerRaw)) {
          if (!cur) cur = { qText: 'وصّل كل عبارة من العمود (أ) بما يناسبها في العمود (ب)', options: [], pairs: [], isMatch: true, answerRaw: '', explanation: '' };
          else cur.isMatch = true;
        }
        if (cur && cur.isMatch) {
          cur.pairs.push({ left: cleanInline(pm[1]), right: cleanInline(pm[2]) });
          lastField = 'match';
          continue;
        }
      }

      // 1. Explanation line
      const explM = line.match(explRe);
      if (explM && cur) {
        cur.explanation = (cur.explanation ? cur.explanation + ' ' : '') + explM[1].trim();
        lastField = 'expl';
        continue;
      }

      // 2. Answer line
      const ansM = line.match(ansRe);
      if (ansM && cur) {
        cur.answerRaw = ansM[1].trim();
        // Check if explanation is inline on the same line (e.g. "الإجابة: صح - التعليل: ...")
        const inlineExpl = cur.answerRaw.match(/^(.+?)\s+(?:—|-|\||•)?\s*(?:التعليل|التفسير|السبب|الشرح)\s*[:\-]\s*(.+)$/i);
        if (inlineExpl) {
          cur.answerRaw = inlineExpl[1].trim();
          cur.explanation = inlineExpl[2].trim();
          lastField = 'expl';
        } else {
          lastField = 'ans';
        }
        continue;
      }

      // 3. Explicit question start ("السؤال: ..." or "س1: ...")
      const qStartM = line.match(qStartRe);
      if (qStartM) {
        startNewQ(qStartM[1]);
        continue;
      }

      // 4. Numbered question start ("1. ..." or "12) ...")
      const numM = line.match(numberedQRe);
      if (numM) {
        startNewQ(numM[2]);
        continue;
      }

      // 5. Strict MCQ option ("أ) ..." / "ب) ..." / "ج) ..." / "د) ...")
      const optM = line.match(optRe);
      if (optM && cur && cur.options.length < 4 && lastField !== 'ans' && lastField !== 'expl') {
        const optTxt = (optM[3] || '').trim();
        if (optTxt) {
          cur.options.push(optTxt);
          lastField = 'opt';
          continue;
        }
      }

      // 6. Continuation or unnumbered new question
      if (!cur) {
        startNewQ(line);
      } else if (lastField === 'ans' || lastField === 'expl') {
        // After an answer/explanation, a fresh line starts a brand new question!
        startNewQ(line);
      } else if (lastField === 'q') {
        cur.qText += ' ' + line;
      } else if (lastField === 'opt' && cur.options.length > 0) {
        cur.options[cur.options.length - 1] += ' ' + line;
      }
    }

    flushCurrent();
    return records;
  }

  // ضع رابط Firebase Realtime Database هنا ليتصل جميع الطلاب تلقائياً عبر GitHub Pages
  const DEFAULT_FIREBASE_URL = 'https://sportci-default-rtdb.firebaseio.com';

  function normalizeFbUrl(url) {
    const clean = String(url || '').trim().replace(/\/+$/, '');
    if (!clean) return '';
    if (!/^https:\/\//i.test(clean)) return '';
    return clean;
  }

  function getFirebaseUrl() {
    const saved = storageGet(STORAGE_KEY_FB_URL, '');
    return normalizeFbUrl(saved || DEFAULT_FIREBASE_URL);
  }

  let cloudConnected = false;
  let lastCloudError = '';

  async function cloudPut(path, payload) {
    const base = getFirebaseUrl();
    if (!base) return false;
    try {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 4500);
      const res = await fetch(`${base}/${path}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: ctrl.signal
      });
      clearTimeout(tid);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      cloudConnected = true;
      lastCloudError = '';
      return true;
    } catch (e) {
      cloudConnected = false;
      lastCloudError = String(e.message || 'فشل الاتصال');
      return false;
    }
  }

  async function cloudGet(path) {
    const base = getFirebaseUrl();
    if (!base) return null;
    try {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 4500);
      const res = await fetch(`${base}/${path}.json`, { cache: 'no-store', signal: ctrl.signal });
      clearTimeout(tid);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      cloudConnected = true;
      lastCloudError = '';
      return await res.json();
    } catch (e) {
      cloudConnected = false;
      lastCloudError = String(e.message || 'فشل الاتصال');
      return null;
    }
  }

  function sportLogoSvg(cls = 'w-7 h-7 stroke-current fill-none') {
    return `<svg viewBox="0 0 24 24" class="${cls}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 6.5l11 11"/><path d="M21 21l-1-1"/><path d="M3 3l1 1"/><path d="M18 22l4-4"/><path d="M2 6l4-4"/><path d="M3 10l7-7"/><path d="M14 21l7-7"/></svg>`;
  }

  // Safe allowlist sanitizer for Rich Text & Word (.docx) converted HTML
  function sanitizeRichHtml(dirtyHtml) {
    try {
      const tpl = document.createElement('template');
      tpl.innerHTML = String(dirtyHtml || '');
      const allowedTags = new Set([
        'P','DIV','SPAN','BR','HR','B','STRONG','I','EM','U','S','STRIKE',
        'H1','H2','H3','H4','H5','H6','UL','OL','LI','BLOCKQUOTE',
        'TABLE','THEAD','TBODY','TFOOT','TR','TH','TD','FONT','IMG','SUB','SUP','MARK','CODE','PRE'
      ]);
      const allowedStyles = new Set([
        'color','background-color','background','font-size','font-family',
        'text-align','font-weight','font-style','text-decoration','padding','margin',
        'border','border-right','border-radius'
      ]);
      const walk = (node) => {
        const children = Array.from(node.childNodes);
        for (const ch of children) {
          if (ch.nodeType === 8) { ch.remove(); continue; }
          if (ch.nodeType === 1) {
            const tag = ch.tagName.toUpperCase();
            if (tag === 'SCRIPT' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'EMBED' || tag === 'STYLE' || tag === 'LINK') {
              ch.remove();
              continue;
            }
            if (!allowedTags.has(tag)) {
              const frag = document.createDocumentFragment();
              while (ch.firstChild) frag.appendChild(ch.firstChild);
              ch.replaceWith(frag);
              continue;
            }
            // Strip dangerous attributes (on*, javascript:)
            for (const attr of Array.from(ch.attributes)) {
              const an = attr.name.toLowerCase();
              const av = attr.value || '';
              if (an.startsWith('on')) {
                ch.removeAttribute(attr.name);
              } else if (an === 'style') {
                const safePairs = av.split(';')
                  .map((p) => p.trim())
                  .filter(Boolean)
                  .filter((p) => {
                    const colIdx = p.indexOf(':');
                    if (colIdx === -1) return false;
                    const prop = p.slice(0, colIdx).trim().toLowerCase();
                    const val = p.slice(colIdx + 1).trim().toLowerCase();
                    if (!allowedStyles.has(prop)) return false;
                    if (val.includes('expression(') || val.includes('url(') || val.includes('javascript:')) return false;
                    return true;
                  });
                if (safePairs.length) ch.setAttribute('style', safePairs.join('; '));
                else ch.removeAttribute('style');
              } else if (tag === 'IMG' && an === 'src') {
                if (!/^(https?:\/\/|data:image\/)/i.test(av.trim())) ch.removeAttribute('src');
              } else if (tag === 'FONT' && (an === 'color' || an === 'face' || an === 'size')) {
                // Keep Word/execCommand font attributes
              } else if (an === 'colspan' || an === 'rowspan' || an === 'align' || an === 'class' || an === 'dir') {
                if (an === 'class' && !['callout-box'].includes(av)) ch.removeAttribute('class');
              } else {
                ch.removeAttribute(attr.name);
              }
            }
            walk(ch);
          }
        }
      };
      walk(tpl.content);
      // Remove redundant empty spans & compact whitespace to drastically reduce Firebase/data.json size
      let out = tpl.innerHTML;
      out = out.replace(/<span>\s*<\/span>/gi, '');
      out = out.replace(/font-family\s*:\s*(?:&quot;|"|')?(?:Times New Roman|DejaVu Sans|Symbol|Calibri|Cambria|Segoe UI|Arial|serif)(?:&quot;|"|')?(?:\s*,\s*(?:&quot;|"|')?(?:serif|sans-serif|monospace)(?:&quot;|"|')?)?\s*;?/gi, '');
      out = out.replace(/<p[^>]*>\s*(?:&nbsp;|\u00a0|<br\s*\/?>)*\s*<\/p>/gi, '');
      out = out.replace(/<span[^>]*>\s*<\/span>/gi, '');
      out = out.replace(/style="\s*"/gi, '');
      out = out.replace(/\r?\n\s*/g, ' ');
      return out.trim();
    } catch (e) {
      return escapeHtml(dirtyHtml);
    }
  }

  function looksLikeHtml(str) {
    return /<(?:p|div|h[1-6]|ul|ol|li|table|span|b|strong|i|em|u|font|blockquote|br|img)\b/i.test(String(str || ''));
  }

  // Safe chapter content formatter (supports BOTH WordPress-style Rich HTML / .docx AND legacy plain text)
  function formatChapterContent(rawText) {
    if (looksLikeHtml(rawText)) {
      return sanitizeRichHtml(rawText);
    }
    if (!rawText || !rawText.trim()) {
      return '<div class="callout-box">لا يوجد محتوى مضاف لهذا الفصل بعد. يمكن للمشرف إضافة الشرح من لوحة التحكم.</div>';
    }
    const lines = String(rawText).split(/\r?\n/);
    let html = '';
    let inList = false;

    const formatInline = (text) => {
      let safe = escapeHtml(text);
      safe = safe.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      safe = safe.replace(/(^|\s)\*([^*\n]+)\*(?=\s|$|[.,،؛:])/g, '$1<mark class="bg-amber-100 text-amber-900 px-1 rounded">$2</mark>');
      return safe;
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        if (inList) { html += '</ul>'; inList = false; }
        continue;
      }
      if (line === '---' || line === '***') {
        if (inList) { html += '</ul>'; inList = false; }
        html += '<hr />';
      } else if (line.startsWith('## ')) {
        if (inList) { html += '</ul>'; inList = false; }
        html += `<h2>${formatInline(line.slice(3))}</h2>`;
      } else if (line.startsWith('### ')) {
        if (inList) { html += '</ul>'; inList = false; }
        html += `<h3>${formatInline(line.slice(4))}</h3>`;
      } else if (line.startsWith('> ')) {
        if (inList) { html += '</ul>'; inList = false; }
        html += `<div class="callout-box">${formatInline(line.slice(2))}</div>`;
      } else if (line.startsWith('- ') || line.startsWith('• ')) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += `<li>${formatInline(line.slice(2))}</li>`;
      } else {
        if (inList) { html += '</ul>'; inList = false; }
        html += `<p>${formatInline(line)}</p>`;
      }
    }
    if (inList) html += '</ul>';
    return html;
  }

  function storageGet(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }
  function storageSet(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch (e) {
      return false;
    }
  }
  function generateId(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    const styles = {
      success: 'bg-emerald-600 text-white border-emerald-500',
      error: 'bg-rose-600 text-white border-rose-500',
      info: 'bg-slate-800 text-white border-slate-700',
      warning: 'bg-amber-500 text-slate-950 border-amber-400'
    };
    el.className = `pointer-events-auto w-full sm:w-auto px-4 py-3 rounded-xl shadow-xl border text-sm font-bold flex items-center gap-2 fade-in ${styles[type] || styles.info}`;
    el.innerHTML = `<span>${escapeHtml(message)}</span>`;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3200);
  }

  function openModal(html) {
    const backdrop = document.getElementById('modal-backdrop');
    document.getElementById('modal-box').innerHTML = html;
    backdrop.classList.remove('hidden');
    try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
  }
  let _modalLocked = false;
  function closeModal(force = false) {
    if (_modalLocked && !force) return;
    _modalLocked = false;
    document.getElementById('modal-backdrop').classList.add('hidden');
  }
  document.getElementById('modal-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop' && !_modalLocked) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && _modalLocked) { e.preventDefault(); e.stopPropagation(); }
  });

  function confirmDialog(title, message, confirmLabel = 'تأكيد', danger = true) {
    return new Promise((resolve) => {
      openModal(`
        <div class="space-y-4">
          <div class="flex items-start gap-3">
            <div class="w-10 h-10 rounded-xl ${danger ? 'bg-rose-100 text-rose-600' : 'bg-sky-100 text-sky-600'} flex items-center justify-center shrink-0">
              <i data-lucide="${danger ? 'alert-triangle' : 'help-circle'}" class="w-5 h-5"></i>
            </div>
            <div>
              <h3 class="text-lg font-extrabold text-slate-900">${escapeHtml(title)}</h3>
              <p class="text-sm text-slate-600 mt-1 leading-relaxed">${escapeHtml(message)}</p>
            </div>
          </div>
          <div class="flex items-center justify-end gap-2 pt-2">
            <button id="modal-cancel" class="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm transition">إلغاء</button>
            <button id="modal-confirm" class="px-4 py-2 rounded-xl ${danger ? 'bg-rose-600 hover:bg-rose-500 text-white' : 'bg-sky-600 hover:bg-sky-500 text-white'} font-bold text-sm transition">${escapeHtml(confirmLabel)}</button>
          </div>
        </div>
      `);
      document.getElementById('modal-cancel').addEventListener('click', () => { closeModal(); resolve(false); });
      document.getElementById('modal-confirm').addEventListener('click', () => { closeModal(); resolve(true); });
    });
  }

  function getEffectiveAccessCode(item) {
    if (!item) return '';
    const custom = String(item.accessCode || '').trim();
    if (custom) return custom;
    return '';
  }
  function isItemUnlockedByCode(item) {
    if (!item || isAdminUser()) return true;
    const code = getEffectiveAccessCode(item);
    if (!code) return true;
    const prog = getMyProgress();
    return !!(prog.unlocked && prog.unlocked[item.id]);
  }
  function showLockedCourseModal(title, extraSchedule = '') {
    const msg = String(appData.settings.msgBeforeOpen || 'هذا المقرر مغلق حالياً من قبل المشرف العام. لا يمكنك الاطلاع عليه حتى يتم فتحه مجدداً.').trim();
    const showTg = appData.settings.showTgOnBeforeOpen !== false;
    const tgUrl = getTelegramGroupUrl();
    openModal(`
      <div class="space-y-4 text-center py-2">
        <div class="w-14 h-14 mx-auto rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center">
          <i data-lucide="lock" class="w-7 h-7"></i>
        </div>
        <h3 class="text-xl font-extrabold text-slate-900">${escapeHtml(title)}</h3>
        ${extraSchedule ? `<p class="text-xs font-extrabold text-amber-800 bg-amber-100 border border-amber-300 rounded-xl px-3 py-2">${escapeHtml(extraSchedule)}</p>` : ''}
        <p class="text-sm text-slate-600 leading-relaxed whitespace-pre-line">${escapeHtml(msg)}</p>
        <div class="flex flex-col sm:flex-row gap-2.5 pt-1">
          ${showTg ? `<a href="${escapeHtml(tgUrl)}" target="_blank" rel="noopener noreferrer" class="flex-1 py-2.5 rounded-xl bg-[#229ED9] hover:bg-[#1b8ec4] text-white font-extrabold text-sm text-center shadow">انضمام لقناة تيليجرام</a>` : ''}
          <button id="modal-ok-locked" class="flex-1 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm">حسناً</button>
        </div>
      </div>
    `);
    document.getElementById('modal-ok-locked').addEventListener('click', closeModal);
  }
  function showExamFinishedModal(title) {
    openModal(`
      <div class="space-y-4 text-center py-2">
        <div class="w-14 h-14 mx-auto rounded-2xl bg-slate-800 text-amber-300 border border-amber-400/40 flex items-center justify-center">
          <i data-lucide="flag" class="w-7 h-7"></i>
        </div>
        <h3 class="text-xl font-extrabold text-slate-900">انتهى الامتحان</h3>
        <p class="text-sm text-slate-600 leading-relaxed">تم إغلاق مقرر <strong>${escapeHtml(title)}</strong> لانتهاء الامتحان من قِبل المشرف العام.</p>
        <button id="modal-ok-exdone" class="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm">حسناً</button>
      </div>
    `);
    document.getElementById('modal-ok-exdone').addEventListener('click', closeModal);
  }
  function showCodeUnlockModal(item, onUnlocked) {
    const requiredCode = getEffectiveAccessCode(item);
    const globalFallback = String(appData.settings.globalAccessCode || '').trim();
    const msg = String((item && item.customCodeMsg && item.customCodeMsg.trim()) || appData.settings.msgEnterCode || 'برجاء إدخال كود المقرر/الفصل. ملحوظة: ستجد الكود على جروب تيليجرام.').trim();
    const tgUrl = getTelegramGroupUrl();
    openModal(`
      <div class="space-y-4 text-center py-2">
        <div class="w-14 h-14 mx-auto rounded-2xl bg-sky-100 text-sky-600 flex items-center justify-center">
          <i data-lucide="key-round" class="w-7 h-7"></i>
        </div>
        <h3 class="text-xl font-extrabold text-slate-900">فتح: ${escapeHtml(item.title)}</h3>
        <p class="text-sm text-slate-600 leading-relaxed whitespace-pre-line">${escapeHtml(msg)}</p>
        <div class="text-right space-y-1.5">
          <input id="unlock-code-input" type="text" autocomplete="off" dir="ltr" placeholder="أدخل الكود هنا..." class="w-full px-4 py-3 rounded-xl border-2 border-slate-300 focus:border-sky-500 outline-none text-center font-extrabold tracking-widest text-slate-900 text-base" />
          <p id="unlock-code-error" class="hidden text-xs font-bold text-rose-600 text-center"></p>
        </div>
        <div class="flex flex-col sm:flex-row gap-2.5 pt-1">
          <a id="unlock-action-tg" href="${escapeHtml(tgUrl)}" target="_blank" rel="noopener noreferrer" class="flex-1 py-2.5 rounded-xl bg-[#229ED9] hover:bg-[#1b8ec4] text-white font-extrabold text-sm text-center shadow">احصل على الكود</a>
          <button id="unlock-action-enter" type="button" class="hidden flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm shadow">دخول</button>
          <button id="unlock-action-cancel" type="button" class="sm:w-28 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm">إلغاء</button>
        </div>
      </div>
    `);
    const inp = document.getElementById('unlock-code-input');
    const tgBtn = document.getElementById('unlock-action-tg');
    const enterBtn = document.getElementById('unlock-action-enter');
    const cancelBtn = document.getElementById('unlock-action-cancel');
    const errEl = document.getElementById('unlock-code-error');
    const toggleBtn = () => {
      const hasVal = inp.value.trim().length > 0;
      if (hasVal) {
        tgBtn.classList.add('hidden');
        enterBtn.classList.remove('hidden');
      } else {
        tgBtn.classList.remove('hidden');
        enterBtn.classList.add('hidden');
      }
      errEl.classList.add('hidden');
    };
    inp.addEventListener('input', toggleBtn);
    inp.addEventListener('paste', () => setTimeout(toggleBtn, 10));
    const tryUnlock = () => {
      const typed = inp.value.trim().toLowerCase();
      const matchCustom = requiredCode && typed === requiredCode.toLowerCase();
      const matchGlobal = !requiredCode && globalFallback && typed === globalFallback.toLowerCase();
      if (matchCustom || matchGlobal) {
        const prog = getMyProgress();
        if (!prog.unlocked) prog.unlocked = {};
        prog.unlocked[item.id] = 1;
        saveMyProgress(prog, true);
        closeModal();
        showToast(`تم فتح "${item.title}" بنجاح! لن يُطلب منك الكود مرة أخرى.`, 'success');
        if (typeof onUnlocked === 'function') onUnlocked();
      } else {
        errEl.textContent = 'الكود غير صحيح! تأكد من نسخه من جروب تيليجرام.';
        errEl.classList.remove('hidden');
      }
    };
    enterBtn.addEventListener('click', tryUnlock);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && inp.value.trim()) { e.preventDefault(); tryUnlock(); } });
    cancelBtn.addEventListener('click', closeModal);
  }

  let _lastBroadcastCheckedId = null;
  let _broadcastModalOpen = false;
  async function checkAndShowBroadcast(force = false) {
    if (!currentUser || checkBlockedState() || _broadcastModalOpen) return;
    if (!force && isAdminUser()) return;
    let bc = null;
    if (getFirebaseUrl()) {
      bc = await cloudGet('broadcast');
    } else if (appData.settings && appData.settings.broadcast) {
      bc = appData.settings.broadcast;
    }
    if (!bc || !bc.active || !bc.id || !String(bc.message || '').trim()) return;
    const mode = bc.mode || 'normal'; // 'normal' | 'telegram' | 'forced'
    if (!force && mode !== 'forced') {
      try { if (localStorage.getItem(STORAGE_KEY_BROADCAST_DISMISSED) === String(bc.id)) return; } catch (e) {}
    }
    if (!force && _lastBroadcastCheckedId === String(bc.id) && mode !== 'forced') return;
    _lastBroadcastCheckedId = String(bc.id);
    _broadcastModalOpen = true;
    const tgUrl = getTelegramGroupUrl();
    const title = String(bc.title || 'إشعار هام من المشرف العام').trim();
    const btnLabel = String(bc.btnLabel || (mode === 'normal' ? 'موافق' : 'الانضمام لقناة تيليجرام')).trim();
    const gCode = String(appData.settings.globalAccessCode || '').trim();
    const overlay = document.getElementById('modal-overlay');
    openModal(`
      <div class="space-y-4 text-center py-2">
        <div class="w-14 h-14 mx-auto rounded-2xl ${mode === 'normal' ? 'bg-sky-100 text-sky-600' : 'bg-[#229ED9] text-white'} flex items-center justify-center shadow-lg">
          <i data-lucide="${mode === 'normal' ? 'megaphone' : 'send'}" class="w-7 h-7"></i>
        </div>
        <h3 class="text-xl font-extrabold text-slate-900">${escapeHtml(title)}</h3>
        <p class="text-sm text-slate-600 leading-relaxed whitespace-pre-line">${escapeHtml(bc.message)}</p>
        ${mode === 'forced' && gCode ? `
          <div class="space-y-1.5 pt-1">
            <p class="text-xs font-bold text-slate-500">أدخل كود القناة للتأكد من انضمامك والمتابعة:</p>
            <input id="bc-verify-code" type="text" dir="ltr" placeholder="كود التحقق..." class="w-full px-4 py-2.5 rounded-xl border-2 border-slate-300 focus:border-sky-500 outline-none text-center font-extrabold tracking-widest text-sm" />
            <p id="bc-verify-err" class="hidden text-xs font-bold text-rose-600"></p>
          </div>
        ` : ''}
        <div class="flex flex-col sm:flex-row gap-2.5 pt-2">
          ${mode === 'normal' ? `
            <button id="bc-btn-ok" class="flex-1 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-sm shadow">${escapeHtml(btnLabel)}</button>
            <button id="bc-btn-dismiss" class="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm">تجاهل الرسالة</button>
          ` : mode === 'telegram' ? `
            <a id="bc-btn-tg" href="${escapeHtml(tgUrl)}" target="_blank" rel="noopener noreferrer" class="flex-1 py-2.5 rounded-xl bg-[#229ED9] hover:bg-[#1b8ec4] text-white font-extrabold text-sm text-center shadow">${escapeHtml(btnLabel)}</a>
            <button id="bc-btn-dismiss" class="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm">تجاهل الرسالة</button>
          ` : `
            <a id="bc-btn-tg-forced" href="${escapeHtml(tgUrl)}" target="_blank" rel="noopener noreferrer" class="flex-1 py-2.5 rounded-xl bg-[#229ED9] hover:bg-[#1b8ec4] text-white font-extrabold text-sm text-center shadow">${escapeHtml(btnLabel)}</a>
            ${gCode ? `<button id="bc-btn-verify" class="hidden flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm shadow">دخول وتأكيد</button>` : ''}
          `}
        </div>
      </div>
    `);
    const finishDismiss = () => {
      try { localStorage.setItem(STORAGE_KEY_BROADCAST_DISMISSED, String(bc.id)); } catch (e) {}
      _broadcastModalOpen = false;
      closeModal(true);
    };
    const okBtn = document.getElementById('bc-btn-ok');
    const disBtn = document.getElementById('bc-btn-dismiss');
    const tgBtn = document.getElementById('bc-btn-tg');
    const tgForced = document.getElementById('bc-btn-tg-forced');
    const vInput = document.getElementById('bc-verify-code');
    const vBtn = document.getElementById('bc-btn-verify');
    const vErr = document.getElementById('bc-verify-err');
    if (okBtn) okBtn.addEventListener('click', finishDismiss);
    if (disBtn) disBtn.addEventListener('click', finishDismiss);
    if (tgBtn) tgBtn.addEventListener('click', () => { setTimeout(finishDismiss, 150); });
    if (tgForced && !gCode) {
      tgForced.addEventListener('click', () => {
        setTimeout(() => { _broadcastModalOpen = false; closeModal(true); }, 400);
      });
    }
    if (vInput && vBtn && tgForced) {
      const syncV = () => {
        if (vInput.value.trim()) { tgForced.classList.add('hidden'); vBtn.classList.remove('hidden'); }
        else { tgForced.classList.remove('hidden'); vBtn.classList.add('hidden'); }
        if (vErr) vErr.classList.add('hidden');
      };
      vInput.addEventListener('input', syncV);
      vBtn.addEventListener('click', () => {
        if (vInput.value.trim().toLowerCase() === gCode.toLowerCase()) {
          finishDismiss();
          showToast('تم التحقق بنجاح! أهلاً بك في المنصة.', 'success');
        } else if (vErr) {
          vErr.textContent = 'الكود غير صحيح! انضم للقناة أولاً للحصول عليه.';
          vErr.classList.remove('hidden');
        }
      });
    }
    if (mode === 'forced') {
      _modalLocked = true;
    }
  }

  // Ensure every course/sport has locked, questionBank, finalExam arrays
  function normalizeTarget(obj) {
    if (!obj) return obj;
    if (typeof obj.locked !== 'boolean') obj.locked = false;
    if (typeof obj.examFinished !== 'boolean') obj.examFinished = false;
    if (!Array.isArray(obj.chapters)) obj.chapters = [];
    if (!Array.isArray(obj.questionBank)) obj.questionBank = [];
    if (!Array.isArray(obj.finalExam)) obj.finalExam = [];
    return obj;
  }

  // ============================================================
  // DEFAULT DATA (with sample Question Bank & Final Exam)
  // ============================================================
  function getDefaultData() {
    return {
      settings: {
        ownerName: 'Cap.AbdAlslam Mostafa',
        facultyTitle: 'كلية علوم الرياضة',
        subtitle: 'الفرقة الثالثة • قسم التدريب الرياضي',
        telegramUsername: 'abdalslammostafa',
        telegramGroupUrl: 'https://t.me/abdalslammostafa',
        telegramPopupMsg: 'انضم الآن لمجموعة تيليجرام لمتابعة أحدث الملخصات ومواعيد الامتحانات والإشعارات المهمة أولاً بأول!',
        newUserTgAlertTitle: 'تنبيه هام للمستخدم الجديد',
        newUserTgAlertMsg: 'مرحباً بك في المنصة! لمتابعة الملخصات ومواعيد الامتحانات والحصول على أكواد فتح المقررات، يجب الانضمام إلى جروب التيليجرام أولاً للمتابعة.',
        telegramMessage: 'واجهت خطأ أو مشكلة في الموقع؟ تواصل معنا مباشرة عبر تيليجرام وسنعمل على حلها فوراً.',
        msgBeforeOpen: 'هذا المقرر مغلق حالياً من قبل المشرف العام. تابع قناة تيليجرام لمعرفة موعد الفتح وكود الدخول.',
        showTgOnBeforeOpen: true,
        msgEnterCode: 'برجاء إدخال كود المقرر/الفصل. ملحوظة: ستجد الكود على جروب تيليجرام.',
        globalAccessCode: '',
        defaultBanMsg: 'تم حظر حسابك من الدخول للمنصة من قبل المشرف العام.',
        shuffleChapterExams: true,
        shuffleQuestionBank: true,
        shuffleFinalExam: true
      },
      courses: [
        {
          id: 'kinesiology',
          title: 'علم الحركة',
          subtitle: 'تحليل الحركات الرياضية والقوى الميكانيكية المؤثرة في الأداء',
          icon: 'activity',
          color: 'sky',
          isSpecialGroup: false,
          locked: false,
          chapters: [
            {
              id: 'kin_ch1',
              title: 'الفصل الأول: مقدمة في علم الحركة الرياضي',
              content: `## مفهوم علم الحركة الرياضي
يهتم **علم الحركة (Kinesiology)** بدراسة حركة الإنسان من النواحي التشريحية والفسيولوجية والميكانيكية بهدف تطوير الأداء الرياضي والوقاية من الإصابات.

### محاور الدراسة الأساسية
- التحليل التشريحي للمفاصل والعضلات العاملة.
- دراسة **الميكانيكا الحيوية** (Biomechanics) مثل السرعة، العجلة، والقوة.
- تحسين الاقتصاد في المجهود البدني أثناء الأداء المهاري.

> **ملاحظة مهمة:** فهم المحاور والمستويات الحركية هو حجر الأساس لأي مدرب رياضي ناجح في تصميم الوحدات التدريبية.`,
              questions: [
                { id: 'q_kin1_1', type: 'mcq', text: 'ما المستوى الذي يقسم جسم الإنسان إلى نصفين أيمن وأيسر؟', options: ['المستوى الجبهي', 'المستوى السهمي', 'المستوى العرضي', 'المستوى المائل'], correctIndex: 1, explanation: 'المستوى السهمي (Sagittal) يمر عمودياً من الأمام للخلف ليقسم الجسم إلى نصف أيمن وأيسر وتتم فيه حركات الثني والمد.' },
                { id: 'q_kin1_2', type: 'mcq', text: 'يهدف علم الحركة الرياضي بشكل رئيسي إلى:', options: ['تطوير الأداء والوقاية من الإصابات', 'دراسة التغذية فقط', 'تنظيم البطولات الدولية', 'تصميم الملابس الرياضية'], correctIndex: 0, explanation: 'لأن علم الحركة يحلل القوى والمفاصل والعضلات لرفع كفاءة الأداء وتقليل مخاطر الإصابات الرياضية.' }
              ]
            },
            {
              id: 'kin_ch2',
              title: 'الفصل الثاني: الروافع في جسم الإنسان',
              content: `## أنواع الروافع الحيوية
تعمل العظام كأذرع رافعة والمفاصل كنقاط ارتكاز والعضلات كمصادر للقوة.

### الأنواع الثلاثة للروافع
- **الرافعة من النوع الأول:** تقع نقطة الارتكاز بين القوة والمقاومة.
- **الرافعة من النوع الثاني:** تقع المقاومة بين القوة ونقطة الارتكاز.
- **الرافعة من النوع الثالث:** تقع القوة بين نقطة الارتكاز والمقاومة وهي الأكثر شيوعاً في جسم الإنسان.`,
              questions: [
                { id: 'q_kin2_1', type: 'mcq', text: 'أي نوع من الروافع هو الأكثر شيوعاً في جسم الإنسان؟', options: ['النوع الأول', 'النوع الثاني', 'النوع الثالث', 'النوع الرابع'], correctIndex: 2 }
              ]
            }
          ],
          questionBank: [
            { id: 'qb_kin_1', type: 'tf', text: 'يقسم المستوى السهمي جسم الإنسان إلى نصفين أيمن وأيسر.', correctBool: true, explanation: 'لأنه مستوى عمودي يمر من منتصف الجسم من الأمام إلى الخلف.' },
            { id: 'qb_kin_2', type: 'tf', text: 'تعد روافع النوع الثاني هي الأكثر شيوعاً في جسم الإنسان.', correctBool: false, explanation: 'الروافع الأكثر شيوعاً في جسم الإنسان هي روافع النوع الثالث لأنها توفر سرعة ومدى حركياً أكبر.' },
            { id: 'qb_kin_3', type: 'mcq', text: 'يمثل المفصل في الرافعة الحيوية دور:', options: ['المقاومة', 'القوة', 'نقطة الارتكاز', 'ذراع المقاومة'], correctIndex: 2 },
            { id: 'qb_kin_4', type: 'mcq', text: 'حركات الدوران تحدث غالباً حول محور يقع في:', options: ['المستوى السهمي', 'المستوى الجبهي', 'المستوى العرضي', 'لا يوجد مستوى محدد'], correctIndex: 2 }
          ],
          finalExam: [
            { id: 'fe_kin_1', type: 'mcq', text: 'أي مما يلي يهتم بدراسة حركة الإنسان من النواحي التشريحية والميكانيكية؟', options: ['علم النفس الرياضي', 'علم الحركة الرياضي', 'الإدارة الرياضية', 'التغذية'], correctIndex: 1 },
            { id: 'fe_kin_2', type: 'tf', text: 'روافع النوع الثالث توفر سرعة ومدى حركي أكبر رغم احتياجها لقوة عضلية أعلى.', correctBool: true, explanation: 'لقرب نقطة تأثير القوة العضلية من محور الارتكاز مما يزيد سرعة الطرف ومداه الحركي.' },
            { id: 'fe_kin_3', type: 'mcq', text: 'المستوى الذي يقسم الجسم إلى أمامي وخلفي هو:', options: ['المستوى الجبهي', 'المستوى السهمي', 'المستوى العرضي', 'المستوى الأفقي'], correctIndex: 0 }
          ]
        },
        {
          id: 'practical_edu',
          title: 'تربية عملي',
          subtitle: 'مهارات التدريس والتطبيق الميداني وإدارة الحصة التدريبية',
          icon: 'clipboard-check',
          color: 'emerald',
          isSpecialGroup: false,
          locked: false,
          chapters: [
            {
              id: 'pe_ch1',
              title: 'الفصل الأول: إعداد خطة الدرس الرياضي',
              content: `## مكونات الدرس الرياضي الناجح
ينقسم الدرس الرياضي إلى ثلاثة أجزاء: **الجزء التمهيدي (الإحماء)**، **الجزء الرئيسي**، و**الجزء الختامي (التهدئة)**.`,
              questions: [
                { id: 'q_pe1_1', type: 'mcq', text: 'ما الجزء الذي يهدف إلى تهيئة الأجهزة الحيوية؟', options: ['الجزء الختامي', 'الجزء التمهيدي', 'الجزء الإداري', 'الجزء النظري'], correctIndex: 1 }
              ]
            }
          ],
          questionBank: [
            { id: 'qb_pe_1', type: 'tf', text: 'يهدف الجزء الختامي (التهدئة) إلى إعادة الجسم تدريجياً لحالته الطبيعية.', correctBool: true },
            { id: 'qb_pe_2', type: 'mcq', text: 'يتم تنفيذ التدريبات المهارية والبدنية الأساسية في:', options: ['الجزء الرئيسي', 'الجزء التمهيدي', 'الجزء الختامي', 'وقت الراحة'], correctIndex: 0 }
          ],
          finalExam: [
            { id: 'fe_pe_1', type: 'tf', text: 'يجب مراعاة الفروق الفردية بين المتدربين أثناء تنفيذ الحصة التدريبية.', correctBool: true },
            { id: 'fe_pe_2', type: 'mcq', text: 'أول جزء في وحدة التدريب هو:', options: ['الإحماء', 'التهدئة', 'المباراة', 'الراحة'], correctIndex: 0 }
          ]
        },
        {
          id: 'physiology',
          title: 'فسيولوجي',
          subtitle: 'استجابات وتكيفات أجهزة الجسم الحيوية مع المجهود البدني',
          icon: 'heart-pulse',
          color: 'rose',
          isSpecialGroup: false,
          locked: false,
          chapters: [
            {
              id: 'phy_ch1',
              title: 'الفصل الأول: الجهاز الدوري التنفسي والجهد البدني',
              content: `## تكيف القلب مع التدريب الرياضي
يؤدي التدريب الرياضي المنتظم إلى انخفاض معدل ضربات القلب وقت الراحة وزيادة حجم الضربة وارتفاع **VO2 max**.`,
              questions: [
                { id: 'q_phy1_1', type: 'mcq', text: 'يشير الاختصار VO2 max إلى:', options: ['أقصى سرعة جري', 'أقصى قوة عضلية', 'الحد الأقصى لاستهلاك الأكسجين', 'ضغط الدم'], correctIndex: 2 }
              ]
            }
          ],
          questionBank: [
            { id: 'qb_phy_1', type: 'tf', text: 'يرتفع معدل ضربات القلب وقت الراحة نتيجة تدريب التحمل المنتظم.', correctBool: false },
            { id: 'qb_phy_2', type: 'mcq', text: 'يزداد مع التدريب الهوائي المنتظم:', options: ['حجم الضربة', 'معدل النبض وقت الراحة', 'نسبة الدهون', 'ضغط الدم الانقباضي وقت الراحة'], correctIndex: 0 }
          ],
          finalExam: [
            { id: 'fe_phy_1', type: 'mcq', text: 'أفضل مؤشر لقياس اللياقة القلبية التنفسية هو:', options: ['المرونة', 'VO2 max', 'الرشاقة', 'التوازن'], correctIndex: 1 }
          ]
        },
        {
          id: 'physical_fitness',
          title: 'اللياقة البدنية',
          subtitle: 'تنمية عناصر القوة والسرعة والتحمل والمرونة والرشاقة',
          icon: 'dumbbell',
          color: 'amber',
          isSpecialGroup: false,
          locked: false,
          chapters: [
            {
              id: 'fit_ch1',
              title: 'الفصل الأول: عناصر اللياقة البدنية الأساسية',
              content: `## مكونات اللياقة البدنية
تشمل **القوة العضلية**، **السرعة**، **التحمل**، **المرونة**، و**الرشاقة**.`,
              questions: [
                { id: 'q_fit1_1', type: 'mcq', text: 'القدرة على مقاومة التعب لأطول فترة ممكنة تسمى:', options: ['السرعة', 'المرونة', 'التحمل', 'الدقة'], correctIndex: 2 }
              ]
            }
          ],
          questionBank: [
            { id: 'qb_fit_1', type: 'tf', text: 'السرعة هي القدرة على أداء حركة معينة في أقل زمن ممكن.', correctBool: true }
          ],
          finalExam: [
            { id: 'fe_fit_1', type: 'mcq', text: 'أي عنصر يعبر عن المدى الحركي للمفصل؟', options: ['المرونة', 'القوة القصوى', 'التحمل', 'السرعة'], correctIndex: 0 }
          ]
        },
        {
          id: 'individual_specs',
          title: 'التخصصات الفردي',
          subtitle: 'المقررات الدراسية الخاصة بكل لعبة فردية وتفاصيلها',
          icon: 'award',
          color: 'indigo',
          isSpecialGroup: true,
          locked: false,
          chapters: [],
          questionBank: [],
          finalExam: []
        },
        {
          id: 'competition_mgmt',
          title: 'ادارة المسابقات',
          subtitle: 'تنظيم البطولات وطرق التصفيات والجداول والإدارة الرياضية',
          icon: 'trophy',
          color: 'teal',
          isSpecialGroup: false,
          locked: false,
          chapters: [
            {
              id: 'cm_ch1',
              title: 'الفصل الأول: طرق تنظيم البطولات الرياضية',
              content: `## نظم المسابقات الأكثر استخداماً
من أشهرها: **خروج المغلوب من مرة واحدة**، **خروج المغلوب من مرتين**، و**الدوري الكامل**.`,
              questions: [
                { id: 'q_cm1_1', type: 'mcq', text: 'عدد المباريات في خروج المغلوب من مرة واحدة لـ 16 فريقاً هو:', options: ['14 مباراة', '15 مباراة', '16 مباراة', '32 مباراة'], correctIndex: 1 }
              ]
            }
          ],
          questionBank: [
            { id: 'qb_cm_1', type: 'tf', text: 'يُعد نظام الدوري الكامل الأكثر عدالة لتحديد المستوى الحقيقي للفرق.', correctBool: true }
          ],
          finalExam: [
            { id: 'fe_cm_1', type: 'mcq', text: 'معادلة عدد المباريات في خروج المغلوب من مرة واحدة هي:', options: ['ن + 1', 'ن - 1', 'ن × 2', 'ن ÷ 2'], correctIndex: 1 }
          ]
        }
      ],
      individualSports: [
        {
          id: 'boxing',
          title: 'ملاكمة',
          subtitle: 'الأساسيات الفنية والخططية والبدنية لرياضة الملاكمة',
          icon: 'swords',
          color: 'rose',
          locked: false,
          chapters: [
            {
              id: 'box_ch1',
              title: 'الفصل الأول: الوقفة القتالية واللكمات الأساسية',
              content: `## الأساسيات الفنية في الملاكمة
تشمل اللكمات الأربع الأساسية: **Jab**، **Cross**، **Hook**، و**Uppercut**.`,
              questions: [
                { id: 'q_box1_1', type: 'mcq', text: 'ما اللكمة المستخدمة لقياس المسافة؟', options: ['Hook', 'Jab', 'Uppercut', 'الدائرية'], correctIndex: 1 }
              ]
            }
          ],
          questionBank: [
            { id: 'qb_box_1', type: 'tf', text: 'يجب إبقاء اليد غير الضاربة مرفوعة لحماية الذقن أثناء تسديد اللكمات.', correctBool: true }
          ],
          finalExam: [
            { id: 'fe_box_1', type: 'mcq', text: 'اللكمة الصاعدة تسمى بالإنجليزية:', options: ['Jab', 'Cross', 'Hook', 'Uppercut'], correctIndex: 3 }
          ]
        },
        {
          id: 'athletics',
          title: 'ألعاب قوى',
          subtitle: 'مسابقات الجري والوثب والرمي والتدريب التخصصي',
          icon: 'zap',
          color: 'amber',
          locked: false,
          chapters: [
            {
              id: 'ath_ch1',
              title: 'الفصل الأول: البدء المنخفض في سباقات السرعة',
              content: `## مراحل البدء المنخفض\nيُستخدم البدء المنخفض في سباقات 100م و200م و400م.`,
              questions: [
                { id: 'q_ath1_1', type: 'mcq', text: 'يُستخدم البدء المنخفض في سباقات:', options: ['الماراثون', 'المسافات القصيرة', 'المشي الرياضي', 'الضاحية'], correctIndex: 1 }
              ]
            }
          ],
          questionBank: [],
          finalExam: []
        },
        {
          id: 'swimming',
          title: 'سباحة',
          subtitle: 'طرق السباحة الحديثة والانطلاق والدوران والإنقاذ',
          icon: 'waves',
          color: 'sky',
          locked: false,
          chapters: [
            {
              id: 'swim_ch1',
              title: 'الفصل الأول: سباحة الزحف على البطن (الحرة)',
              content: `## أساسيات السباحة الحرة\nتُعد أسرع طرق السباحة التنافسية.`,
              questions: [
                { id: 'q_sw1_1', type: 'mcq', text: 'ما أسرع طرق السباحة التنافسية؟', options: ['سباحة الصدر', 'الزحف على البطن', 'سباحة الظهر', 'الإنقاذ'], correctIndex: 1 }
              ]
            }
          ],
          questionBank: [],
          finalExam: []
        }
      ]
    };
  }

  const COLOR_THEMES = {
    sky:     { bg: 'bg-sky-100',     text: 'text-sky-600',     badge: 'bg-sky-50 text-sky-700 border-sky-200',         grad: 'from-sky-500 to-blue-600' },
    emerald: { bg: 'bg-emerald-100', text: 'text-emerald-600', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', grad: 'from-emerald-500 to-teal-600' },
    rose:    { bg: 'bg-rose-100',    text: 'text-rose-600',    badge: 'bg-rose-50 text-rose-700 border-rose-200',       grad: 'from-rose-500 to-red-600' },
    amber:   { bg: 'bg-amber-100',   text: 'text-amber-600',   badge: 'bg-amber-50 text-amber-700 border-amber-200',     grad: 'from-amber-500 to-orange-600' },
    indigo:  { bg: 'bg-indigo-100',  text: 'text-indigo-600',  badge: 'bg-indigo-50 text-indigo-700 border-indigo-200', grad: 'from-indigo-500 to-violet-600' },
    teal:    { bg: 'bg-teal-100',    text: 'text-teal-600',    badge: 'bg-teal-50 text-teal-700 border-teal-200',       grad: 'from-teal-500 to-cyan-600' }
  };
  const ICON_OPTIONS = [
    { value: 'activity', label: 'نشاط وحركة' },
    { value: 'clipboard-check', label: 'تربية عملي' },
    { value: 'heart-pulse', label: 'نبض وصحة' },
    { value: 'dumbbell', label: 'لياقة بدنية' },
    { value: 'award', label: 'وسام تخصص' },
    { value: 'trophy', label: 'كأس بطولات' },
    { value: 'swords', label: 'منازلات' },
    { value: 'zap', label: 'طاقة وسرعة' },
    { value: 'waves', label: 'سباحة' },
    { value: 'book-open', label: 'مقرر دراسي' },
    { value: 'target', label: 'دقة وهدف' }
  ];

  // ============================================================
  // STATE
  // ============================================================
  let appData = storageGet(STORAGE_KEY_DATA, null) || getDefaultData();
  appData.courses.forEach(normalizeTarget);
  appData.individualSports.forEach(normalizeTarget);

  let usersList = storageGet(STORAGE_KEY_USERS, []);
  let accountsMap = storageGet(STORAGE_KEY_ACCOUNTS, {});
  let activeSessionToken = storageGet(STORAGE_KEY_SESSION, null);
  let usersSubTab = 'active'; // 'active' | 'accounts'
  let ipSessions = storageGet(STORAGE_KEY_IP_SESSIONS, {});
  let currentUser = null;
  let currentClientIp = 'local-device';

  let navState = {
    view: 'login', // login | home | specializations | course | sport_course | chapter | question_bank | admin
    courseId: null,
    sportId: null,
    chapterId: null,
    sourceType: 'course',
    adminTab: 'users'
  };
  let navHistory = [];

  let adminEditor = {
    targetType: 'course',
    targetId: 'kinesiology',
    chapterId: null,
    qTypeAdd: 'mcq', // 'mcq' | 'tf'
    bankEditId: null,
    finalEditId: null,
    chExamEditId: null,
    chExamSelected: [],
    liveEditId: null,
    liveQType: 'mcq',
    liveSelected: []
  };

  let examState = {
    active: false,
    title: '',
    isTimed: true,
    showInstantFeedback: true, // true = chapter & question bank exam; false = final exam (only show at end)
    questions: [],
    currentIndex: 0,
    answers: [],
    timeLeft: 30,
    timerInterval: null,
    finished: false
  };

  function saveData() {
    const newVer = Date.now();
    storageSet(STORAGE_KEY_DATA, appData);
    storageSet(STORAGE_KEY_DATA_VER, newVer);
    if (!getFirebaseUrl()) return;
    cloudPut('portalData', appData).then(async (ok) => {
      if (!ok) ok = await cloudPut('portalData', appData);
      if (ok) {
        const vOk = await cloudPut('dataVersion', newVer);
        if (!vOk) await cloudPut('dataVersion', newVer);
      } else if (isAdminUser()) {
        showToast('تعذّر رفع التعديل إلى Firebase — تحقق من الإنترنت وحاول الحفظ مرة أخرى.', 'warning');
      }
    });
  }
  function saveUsers() { storageSet(STORAGE_KEY_USERS, usersList); }
  function saveIpSessions() { storageSet(STORAGE_KEY_IP_SESSIONS, ipSessions); }

  function getDeviceId() {
    let id = storageGet(STORAGE_KEY_DEVICE, null);
    if (!id) {
      id = 'DEV-' + Math.random().toString(36).slice(2, 8).toUpperCase();
      storageSet(STORAGE_KEY_DEVICE, id);
    }
    return id;
  }

  async function detectClientIp() {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);
      const res = await fetch('https://api.ipify.org?format=json', { signal: controller.signal });
      clearTimeout(timeoutId);
      if (res.ok) {
        const json = await res.json();
        if (json && json.ip) { currentClientIp = json.ip; return currentClientIp; }
      }
    } catch (e) {}
    currentClientIp = getDeviceId();
    return currentClientIp;
  }

  function isAdminUser() {
    return currentUser && currentUser.isAdmin === true;
  }

  async function registerOrUpdateUser(name, spec) {
    const isAdmin = await Sec.verifyAdminCredentials(name, spec);
    const now = new Date().toISOString();
    let userObj;
    if (isAdmin) {
      // Remove any legacy admin records from activity log; admin is never logged
      const hadAdmin = usersList.some((u) => u && u.isAdmin);
      if (hadAdmin) {
        usersList = usersList.filter((u) => u && !u.isAdmin);
        saveUsers();
      }
      userObj = {
        id: 'admin_session',
        name: name.trim(),
        spec: spec.trim(),
        ip: currentClientIp,
        isAdmin: true,
        active: true,
        visits: 1,
        firstSeen: now,
        lastSeen: now
      };
    } else {
      const existingIdx = usersList.findIndex(
        (u) => !u.isAdmin && u.name.toLowerCase() === name.trim().toLowerCase() && u.ip === currentClientIp
      );
      if (existingIdx >= 0) {
        usersList[existingIdx].spec = spec.trim();
        usersList[existingIdx].lastSeen = now;
        usersList[existingIdx].active = true;
        usersList[existingIdx].isAdmin = false;
        usersList[existingIdx].visits = (usersList[existingIdx].visits || 1) + 1;
        userObj = usersList[existingIdx];
      } else {
        userObj = {
          id: generateId('usr'),
          name: name.trim(),
          spec: spec.trim(),
          ip: currentClientIp,
          isAdmin: false,
          active: true,
          visits: 1,
          firstSeen: now,
          lastSeen: now
        };
        usersList.unshift(userObj);
      }
      saveUsers();
    }

    ipSessions[currentClientIp] = {
      name: userObj.name,
      spec: userObj.spec,
      isAdmin: isAdmin,
      savedAt: now
    };
    saveIpSessions();

    currentUser = userObj;
    return userObj;
  }

  function updateHeartbeat(force = false) {
    if (!currentUser || currentUser.isAdmin || isAdminUser()) return;
    if (!force && document.hidden) return;
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    const idx = usersList.findIndex((u) => u.id === currentUser.id);
    if (idx >= 0) {
      usersList[idx].lastSeen = nowIso;
      usersList[idx].lastSeenMs = nowMs;
      usersList[idx].active = true;
      saveUsers();
    }
    const safeKey = String(currentUser.id || currentClientIp).replace(/[^a-zA-Z0-9_-]/g, '_');
    // Students only WRITE their own tiny presence record; they NEVER download the full presence list
    cloudPut('presence/' + safeKey, {
      id: currentUser.id,
      name: currentUser.name,
      spec: currentUser.spec,
      ip: currentClientIp,
      isAdmin: !!currentUser.isAdmin,
      lastSeenMs: nowMs,
      lastSeen: nowIso,
      active: true
    });
  }

  async function fetchAdminPresenceOnly() {
    if (!isAdminUser() || !getFirebaseUrl()) return false;
    const remotePresence = await cloudGet('presence');
    if (remotePresence && typeof remotePresence === 'object') {
      const nowMs = Date.now();
      const merged = Object.values(remotePresence)
        .filter((u) => u && u.name && !u.isAdmin)
        .map((u) => ({
          id: u.id || u.ip,
          name: u.name,
          spec: u.spec || '',
          ip: u.ip || 'unknown',
          isAdmin: !!u.isAdmin,
          lastSeen: u.lastSeen || new Date(u.lastSeenMs || nowMs).toISOString(),
          lastSeenMs: u.lastSeenMs || 0,
          active: (nowMs - (u.lastSeenMs || 0)) < 240000
        }))
        .sort((a, b) => (b.lastSeenMs || 0) - (a.lastSeenMs || 0));
      usersList = merged;
      saveUsers();
      return true;
    }
    return false;
  }

  async function fetchAdminAccountsOnly() {
    if (!isAdminUser() || !getFirebaseUrl()) return false;
    const remoteAcc = await cloudGet('accounts');
    if (remoteAcc && typeof remoteAcc === 'object') {
      accountsMap = remoteAcc;
      storageSet(STORAGE_KEY_ACCOUNTS, accountsMap);
      return true;
    }
    return false;
  }

  async function verifySingleDeviceSession() {
    // Multi-device login enabled per admin decision: never kick users on second device.
    return true;
  }

  let _staticDataChecked = false;
  async function loadStaticDataJsonIfAvailable() {
    if (_staticDataChecked) return false;
    _staticDataChecked = true;
    try {
      const bucket = Math.floor(Date.now() / 300000); // 5-min cache bucket on GitHub CDN (0 MB Firebase!)
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3500);
      const res = await fetch(`./data.json?v=${bucket}`, { signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) return false;
      const staticData = await res.json();
      if (!staticData || !Array.isArray(staticData.courses)) return false;
      const staticVer = Number(staticData._version) || 1;
      const localVer = Number(storageGet(STORAGE_KEY_DATA_VER, 0)) || 0;
      if (staticVer >= localVer) {
        staticData.courses.forEach(normalizeTarget);
        if (Array.isArray(staticData.individualSports)) staticData.individualSports.forEach(normalizeTarget);
        else staticData.individualSports = [];
        appData = staticData;
        storageSet(STORAGE_KEY_DATA, appData);
        storageSet(STORAGE_KEY_DATA_VER, staticVer);
        return true;
      }
    } catch (e) {
      // No data.json file on server yet — fall back smoothly to Firebase/local
    }
    return false;
  }

  let _syncInFlight = false;
  async function syncFromCloud(rerenderIfChanged = true, forceFull = false) {
    if (!getFirebaseUrl()) return;
    if (!forceFull && document.hidden) return;
    if (_syncInFlight && !forceFull) return;
    _syncInFlight = true;
    try {

    let changed = false;

    // 0. Try free GitHub Pages data.json first (0 MB Firebase download!)
    if (!forceFull && (await loadStaticDataJsonIfAvailable())) changed = true;

    // 1. Check tiny ~15-byte version number first before downloading full portalData from Firebase
    const localVer = Number(storageGet(STORAGE_KEY_DATA_VER, 0)) || 0;
    const remoteVer = await cloudGet('dataVersion');
    const needFullData = forceFull || (remoteVer !== null && Number(remoteVer) > localVer) || (remoteVer === null && localVer === 0);

    if (needFullData) {
      const remoteData = await cloudGet('portalData');
      if (remoteData && Array.isArray(remoteData.courses)) {
        remoteData.courses.forEach(normalizeTarget);
        if (Array.isArray(remoteData.individualSports)) remoteData.individualSports.forEach(normalizeTarget);
        else remoteData.individualSports = [];
        const oldJson = JSON.stringify(appData);
        if (oldJson !== JSON.stringify(remoteData)) {
          appData = remoteData;
          storageSet(STORAGE_KEY_DATA, appData);
          changed = true;
        }
        if (remoteVer !== null) storageSet(STORAGE_KEY_DATA_VER, Number(remoteVer));
      } else if (remoteData === null && isAdminUser()) {
        saveData();
      }
    }

    // 2. Instant IP-block & account-ban check + broadcast check for students
    if (!isAdminUser()) {
      const blockedNow = await checkMyBlockStatusFromCloud();
      if (blockedNow) return;
      if (currentUser) { checkAndShowBroadcast(false); checkAndNotifyLiveExam(); }
    }

    if (isAdminUser() && navState.view === 'admin' && navState.adminTab === 'security' && getFirebaseUrl()) {
      const rBlocked = await cloudGet('blockedIps');
      if (rBlocked && typeof rBlocked === 'object') {
        Object.values(rBlocked).forEach((b) => { if (b && b.ip) Sec.blockIp(b.ip, b.reason || 'محظور'); });
        changed = true;
      }
    }
    // 3. Only Admin viewing Users tab downloads presence & accounts
    if (isAdminUser() && navState.view === 'admin' && navState.adminTab === 'users') {
      const [okPres, okAcc] = await Promise.all([fetchAdminPresenceOnly(), fetchAdminAccountsOnly()]);
      if (okPres || okAcc) changed = true;
    }

    if (changed && rerenderIfChanged) {
      if (examState.active) return;
      const activeTag = document.activeElement ? document.activeElement.tagName : '';
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(activeTag)) return;
      render();
    }
    } finally {
      _syncInFlight = false;
    }
  }

  function navigateTo(newState, pushHistory = true) {
    if (pushHistory && navState.view !== 'login') {
      navHistory.push({ ...navState });
    }
    navState = { ...navState, ...newState };
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function goBack() {
    if (navHistory.length > 0) navState = navHistory.pop();
    else navState = { ...navState, view: 'home', courseId: null, sportId: null, chapterId: null };
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function getCourseById(id) { return normalizeTarget(appData.courses.find((c) => c.id === id)); }
  function getSportById(id) { return normalizeTarget(appData.individualSports.find((s) => s.id === id)); }
  function getCurrentTargetObj(type, id) { return type === 'sport' ? getSportById(id) : getCourseById(id); }

  function formatDate(iso) {
    if (!iso) return '-';
    try { return new Date(iso).toLocaleString('ar-EG', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return iso; }
  }


  // --- Dark/Light Theme ---
  const STORAGE_KEY_THEME = 'fsp_sport_portal_theme_v1';
  const STORAGE_KEY_PROG = 'fsp_sport_portal_progress_v1';
  const STORAGE_KEY_TG_DISMISSED = 'fsp_tg_popup_dismissed_v1';
  let _chapterCountdownInterval = null;
  let _tgPopupShownThisSession = false;

  function isDarkTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  }
  function updateThemeButtonsUI() {
    const dark = isDarkTheme();
    const btn = document.getElementById('btn-theme-toggle');
    if (btn) {
      btn.innerHTML = `<i data-lucide="${dark ? 'sun' : 'moon'}" class="w-4 h-4"></i>`;
      btn.setAttribute('title', dark ? 'التبديل للوضع الفاتح' : 'التبديل للوضع الداكن');
    }
    try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
  }
  function toggleTheme() {
    const nextDark = !isDarkTheme();
    if (nextDark) document.documentElement.setAttribute('data-theme', 'dark');
    else document.documentElement.removeAttribute('data-theme');
    try { localStorage.setItem(STORAGE_KEY_THEME, nextDark ? 'dark' : 'light'); } catch (e) {}
    updateThemeButtonsUI();
  }
  const _themeBtn = document.getElementById('btn-theme-toggle');
  if (_themeBtn) _themeBtn.addEventListener('click', toggleTheme);

  // --- Safe Telegram Group URL & Popup ---
  function getTelegramGroupUrl() {
    const raw = String(appData.settings.telegramGroupUrl || '').trim();
    if (/^https:\/\/t\.me\/[a-zA-Z0-9_+\/-]+$/i.test(raw)) return raw;
    const h = Sec.sanitizeTelegramHandle(appData.settings.telegramUsername || 'abdalslammostafa');
    return `https://t.me/${h}`;
  }
  function updateFloatingTelegramBtn() {
    const btn = document.getElementById('floating-tg-btn');
    if (!btn) return;
    btn.href = getTelegramGroupUrl();
    if (currentUser && navState.view === 'home' && !checkBlockedState()) btn.classList.remove('hidden');
    else btn.classList.add('hidden');
  }
  function simpleHashStr(str) {
    let h = 0; const s = String(str || '');
    for (let i = 0; i < s.length; i++) { h = ((h << 5) - h) + s.charCodeAt(i); h |= 0; }
    return String(h);
  }
  let _newUserTgModalActive = false;
  function maybeShowForcedNewUserTelegramPopup() {
    if (_newUserTgModalActive || !currentUser || isAdminUser() || navState.view !== 'home' || checkBlockedState()) return false;
    const accKey = nameToKey(currentUser.name);
    const localPending = (() => { try { return localStorage.getItem(STORAGE_KEY_NEW_USER_TG_PENDING) === accKey; } catch (e) { return false; } })();
    const accPending = !!(accountsMap[accKey] && accountsMap[accKey].isNewUserPendingTg);
    if (!localPending && !accPending) return false;
    _newUserTgModalActive = true;
    _modalLocked = true;
    const url = getTelegramGroupUrl();
    const title = String(appData.settings.newUserTgAlertTitle || 'تنبيه هام للمستخدم الجديد').trim();
    const msg = String(appData.settings.newUserTgAlertMsg || 'مرحباً بك في المنصة! يجب الانضمام إلى جروب التيليجرام أولاً للمتابعة والحصول على أكواد فتح المقررات ومواعيد الامتحانات.').trim();
    openModal(`
      <div class="text-center space-y-4 py-2">
        <div class="w-16 h-16 mx-auto rounded-2xl bg-amber-100 text-amber-600 border-2 border-amber-300 flex items-center justify-center shadow-lg">
          <i data-lucide="alert-triangle" class="w-8 h-8"></i>
        </div>
        <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-extrabold">تنبيه</div>
        <h3 class="text-xl font-extrabold text-slate-900">${escapeHtml(title)}</h3>
        <p class="text-sm text-slate-600 leading-relaxed whitespace-pre-line">${escapeHtml(msg)}</p>
        <div class="pt-2">
          <a id="newuser-tg-join-btn" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-[#229ED9] hover:bg-[#1b8ec4] text-white font-extrabold text-base text-center shadow-lg transition">
            <svg viewBox="0 0 24 24" class="w-5 h-5 fill-current"><path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z"/></svg>
            <span>الانضمام لجروب التيليجرام</span>
          </a>
        </div>
      </div>
    `);
    const btn = document.getElementById('newuser-tg-join-btn');
    if (btn) {
      btn.addEventListener('click', () => {
        try { localStorage.removeItem(STORAGE_KEY_NEW_USER_TG_PENDING); } catch (e) {}
        if (accountsMap[accKey]) {
          accountsMap[accKey].isNewUserPendingTg = false;
          storageSet(STORAGE_KEY_ACCOUNTS, accountsMap);
          if (getFirebaseUrl()) cloudPut('accounts/' + accKey + '/isNewUserPendingTg', false);
        }
        setTimeout(() => {
          _newUserTgModalActive = false;
          closeModal(true);
          showToast('أهلاً بك! نتمنى لك كل التوفيق.', 'success');
        }, 250);
      });
    }
    return true;
  }

  function maybeShowTelegramGroupPopup() {
    if (_tgPopupShownThisSession || !currentUser || navState.view !== 'home' || checkBlockedState()) return;
    const msg = String(appData.settings.telegramPopupMsg || '').trim();
    if (!msg) return;
    const msgKey = simpleHashStr(msg);
    try { if (localStorage.getItem(STORAGE_KEY_TG_DISMISSED) === '1') return; } catch (e) {}
    _tgPopupShownThisSession = true;
    const url = getTelegramGroupUrl();
    openModal(`
      <div class="text-center space-y-4">
        <div class="w-14 h-14 mx-auto rounded-2xl bg-[#229ED9] text-white flex items-center justify-center shadow-lg">
          <svg viewBox="0 0 24 24" class="w-8 h-8 fill-current"><path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z"/></svg>
        </div>
        <h3 class="text-lg font-extrabold text-slate-900">انضم لمجموعة تيليجرام</h3>
        <p class="text-sm text-slate-600 leading-relaxed">${escapeHtml(msg)}</p>
        <label class="inline-flex items-center justify-center gap-2 text-xs font-bold text-slate-500 cursor-pointer">
          <input id="tg-popup-dontshow" type="checkbox" class="w-4 h-4 rounded" />
          <span>لا تظهر مرة أخرى</span>
        </label>
        <div class="flex items-center gap-2.5 pt-1">
          <a id="tg-popup-join" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="flex-1 py-2.5 rounded-xl bg-[#229ED9] hover:bg-[#1b8ec4] text-white font-extrabold text-sm text-center shadow">انضمام</a>
          <button type="button" id="tg-popup-cancel" class="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm">إلغاء</button>
        </div>
      </div>
    `);
    const saveDismiss = () => {
      const cb = document.getElementById('tg-popup-dontshow');
      if (cb && cb.checked) { try { localStorage.setItem(STORAGE_KEY_TG_DISMISSED, '1'); } catch (e) {} }
    };
    const joinBtn = document.getElementById('tg-popup-join');
    const cancelBtn = document.getElementById('tg-popup-cancel');
    if (joinBtn) joinBtn.addEventListener('click', () => { saveDismiss(); setTimeout(closeModal, 120); });
    if (cancelBtn) cancelBtn.addEventListener('click', () => { saveDismiss(); closeModal(); });
  }

  // --- Fisher-Yates Shuffle (for questions) ---
  function shuffleArray(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  // --- Arabic Exam Schedule & Lightweight 120Hz Countdown Helpers ---
  function formatArabicExamSchedule(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    try {
      const day = d.toLocaleDateString('ar-EG', { weekday: 'long' });
      const dateStr = d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });
      const timeStr = d.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' });
      return `${day} ${dateStr} • ${timeStr}`;
    } catch (e) {
      return d.toLocaleString('ar-EG');
    }
  }
  function isScheduledLocked(item) {
    if (!item) return false;
    if (item.locked) return true;
    if (item.openAt) {
      const openTs = new Date(item.openAt).getTime();
      if (!isNaN(openTs) && Date.now() < openTs) return true;
    }
    return false;
  }
  function formatCountdownParts(ms) {
    if (ms <= 0) return null;
    const totalSec = Math.floor(ms / 1000);
    const days = Math.floor(totalSec / 86400);
    const hrs = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const pad = (n) => String(n).padStart(2, '0');
    const ar = days > 0 ? `${days} يوم ${pad(hrs)}س ${pad(mins)}د` : `${pad(hrs)}س ${pad(mins)}د ${pad(secs)}ث`;
    const en = days > 0 ? `${days}d ${pad(hrs)}h ${pad(mins)}m` : `${pad(hrs)}h ${pad(mins)}m ${pad(secs)}s`;
    return { ar, en };
  }
  function clearChapterCountdown() {
    if (_chapterCountdownInterval) { clearInterval(_chapterCountdownInterval); _chapterCountdownInterval = null; }
  }
  function startCourseCountdowns() {
    clearChapterCountdown();
    const nodes = document.querySelectorAll('[data-countdown-iso]');
    if (!nodes.length) return;
    const tick = () => {
      const liveNodes = document.querySelectorAll('[data-countdown-iso]');
      if (!liveNodes.length) { clearChapterCountdown(); return; }
      const now = Date.now();
      liveNodes.forEach((el) => {
        const ts = new Date(el.getAttribute('data-countdown-iso')).getTime();
        if (isNaN(ts)) return;
        const parts = formatCountdownParts(ts - now);
        if (!parts) {
          el.innerHTML = '<bdi dir="rtl">بدأ الموعد</bdi> <span class="opacity-60">•</span> <bdi dir="ltr">Started</bdi>';
        } else {
          el.innerHTML = `<bdi dir="rtl">${parts.ar}</bdi> <span class="opacity-50">|</span> <bdi dir="ltr" class="font-mono text-[11px]">${parts.en}</bdi>`;
        }
      });
    };
    tick();
    _chapterCountdownInterval = setInterval(tick, 1000);
  }

  // --- Per-User Progress Saving (localStorage + compact cloud sync ONLY on save) ---
  function getUserProgressKey() {
    return currentUser && !isAdminUser() ? nameToKey(currentUser.name) : null;
  }
  function loadAllProgress() { return storageGet(STORAGE_KEY_PROG, {}); }
  function getMyProgress() {
    const k = getUserProgressKey();
    if (!k) return { chRead: {}, chQuiz: {}, bankQuiz: {}, finalExam: {}, unlocked: {}, chLastAttempt: {} };
    const all = loadAllProgress();
    const p = all[k] || { chRead: {}, chQuiz: {}, bankQuiz: {}, finalExam: {}, unlocked: {}, chLastAttempt: {} };
    if (!p.unlocked) p.unlocked = {};
    if (!p.chLastAttempt) p.chLastAttempt = {};
    return p;
  }
  function saveMyProgress(prog, syncCloud = false) {
    const k = getUserProgressKey();
    if (!k) return;
    const all = loadAllProgress();
    all[k] = prog;
    storageSet(STORAGE_KEY_PROG, all);
    if (syncCloud && getFirebaseUrl()) {
      cloudPut('accounts/' + k + '/prog', prog);
    }
  }
  function markChapterRead(chapterId) {
    if (!chapterId || isAdminUser()) return;
    const prog = getMyProgress();
    if (!prog.chRead) prog.chRead = {};
    if (!prog.chRead[chapterId]) {
      prog.chRead[chapterId] = 1;
      saveMyProgress(prog, false);
    }
  }
  function recordProgressResult(meta, score, total, timeSec) {
    if (!meta || isAdminUser()) return;
    const prog = getMyProgress();
    const now = Date.now();
    if (meta.kind === 'chapter' && meta.chapterId) {
      if (!prog.chQuiz) prog.chQuiz = {};
      const prev = prog.chQuiz[meta.chapterId] || { best: -1 };
      prog.chQuiz[meta.chapterId] = { best: Math.max(prev.best, score), last: score, total, at: now };
      if (!prog.chLastAttempt) prog.chLastAttempt = {};
      // Store previous attempt answers (replaced on retake)
      prog.chLastAttempt[meta.chapterId] = {
        score, total, timeSec, at: now,
        answers: (examState.answers || []).map((a) => ({
          type: a.type || 'mcq',
          question: a.question,
          options: a.options,
          correctIndex: a.correctIndex,
          selectedIndex: a.selectedIndex,
          isCorrect: a.isCorrect,
          explanation: a.explanation || '',
          pairs: a.pairs || null
        }))
      };
      saveMyProgress(prog, true);
    } else if (meta.kind === 'qbank' && meta.targetId) {
      if (!prog.bankQuiz) prog.bankQuiz = {};
      const prev = prog.bankQuiz[meta.targetId] || { best: -1 };
      prog.bankQuiz[meta.targetId] = { best: Math.max(prev.best, score), last: score, total, at: now };
      saveMyProgress(prog, true);
    } else if (meta.kind === 'final' && meta.targetId) {
      if (!prog.finalExam) prog.finalExam = {};
      const prev = prog.finalExam[meta.targetId];
      const better = !prev || score > prev.best || (score === prev.best && timeSec < (prev.timeSec || 999999));
      prog.finalExam[meta.targetId] = better ? { best: score, total, timeSec, at: now } : prev;
      saveMyProgress(prog, true);
    }
  }

  // --- Final Exam Leaderboard (separate lightweight Firebase path, fetched ONLY on results/admin) ---
  async function submitAndFetchLeaderboard(targetId, score, total, timeSec) {
    if (!getFirebaseUrl() || !targetId || !currentUser || isAdminUser()) return null;
    const userKey = nameToKey(currentUser.name);
    try {
      const existing = await cloudGet(`leaderboards/${targetId}/${userKey}`);
      const shouldUpdate = !existing || score > existing.s || (score === existing.s && timeSec < (existing.sec || 999999));
      if (shouldUpdate) {
        await cloudPut(`leaderboards/${targetId}/${userKey}`, {
          n: currentUser.name,
          sp: currentUser.spec || '',
          s: score,
          t: total,
          sec: timeSec,
          at: Date.now()
        });
      }
      const all = await cloudGet(`leaderboards/${targetId}`);
      if (!all || typeof all !== 'object') return null;
      const list = Object.entries(all).map(([k, v]) => ({ key: k, ...v }));
      list.sort((a, b) => (b.s - a.s) || ((a.sec || 99999) - (b.sec || 99999)));
      const rank = list.findIndex((x) => x.key === userKey) + 1;
      return { rank, totalParticipants: list.length, top3: list.slice(0, 3) };
    } catch (e) { return null; }
  }

  // --- Admin Ban Protection + Account+IP Ban with Custom Reason ---
  const _adminProtectedKey = nameToKey('Eslaammostafa454107650');
  let _cachedAdminBlockedReason = '';
  function isProtectedAdminTarget(ip, accName) {
    if (accName && nameToKey(accName) === _adminProtectedKey) return true;
    if (ip && isAdminUser() && String(ip).trim() === String(currentClientIp || '').trim()) return true;
    return false;
  }
  async function promptAndBanTarget(ip, accName = '', defaultReason = 'تم حظر حسابك من قبل الإدارة') {
    if (isProtectedAdminTarget(ip, accName)) {
      showToast('لا يمكن حظر حساب المشرف العام أو جهازه نهائياً.', 'error');
      return false;
    }
    return new Promise((resolve) => {
      openModal(`
        <div class="space-y-4">
          <h3 class="text-lg font-extrabold text-rose-700 flex items-center gap-2"><i data-lucide="shield-ban" class="w-5 h-5"></i><span>تأكيد الحظر الفوري</span></h3>
          <p class="text-xs text-slate-600">سيتم حظر ${accName ? `الحساب <strong>${escapeHtml(accName)}</strong>` : ''}${ip ? ` والعنوان <strong dir="ltr">${escapeHtml(ip)}</strong>` : ''} وإظهار هذه الرسالة للمستخدم فوراً:</p>
          <textarea id="ban-reason-input" rows="3" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm">${escapeHtml(defaultReason)}</textarea>
          <div class="flex gap-2 justify-end">
            <button id="ban-cancel-btn" class="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold text-sm">إلغاء</button>
            <button id="ban-confirm-btn" class="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm">حظر الآن</button>
          </div>
        </div>
      `);
      document.getElementById('ban-cancel-btn').addEventListener('click', () => { closeModal(); resolve(false); });
      document.getElementById('ban-confirm-btn').addEventListener('click', async () => {
        const msg = document.getElementById('ban-reason-input').value.trim() || defaultReason;
        closeModal();
        if (ip) await cloudBlockIp(ip, msg);
        if (accName && nameToKey(accName) !== _adminProtectedKey && getFirebaseUrl()) {
          await cloudPut('accounts/' + nameToKey(accName) + '/banned', { active: true, reason: msg, at: new Date().toISOString() });
        }
        showToast('تم تنفيذ الحظر الفوري مع الرسالة المخصصة', 'warning');
        resolve(true);
      });
    });
  }

  // --- Smart Arabic Search Normalization ---
  function normalizeArabicSearch(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/\u0640/g, '') // tatweel
      .replace(/[\u064B-\u065F\u0670]/g, '') // tashkeel
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .replace(/[؟،.,!():;"'«»\-–—_\/\\[\]{}]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function stripArabicPrefix(w) {
    if (!w || w.length <= 3) return w;
    if (w.startsWith('وال') || w.startsWith('بال') || w.startsWith('كال') || w.startsWith('فال')) return w.slice(3);
    if (w.startsWith('لل') && w.length > 4) return w.slice(2);
    if (w.startsWith('ال') && w.length > 4) return w.slice(2);
    if ((w.startsWith('و') || w.startsWith('ب') || w.startsWith('ف') || w.startsWith('ك') || w.startsWith('ل')) && w.length > 4) return w.slice(1);
    return w;
  }
  function questionMatchesQuery(q, rawQuery) {
    const nq = normalizeArabicSearch(rawQuery);
    if (!nq) return true;
    const parts = [q.text || '', q.explanation || ''];
    if (Array.isArray(q.options)) parts.push(...q.options);
    if (Array.isArray(q.pairs)) q.pairs.forEach((p) => { parts.push(p.left || '', p.right || ''); });
    const hay = normalizeArabicSearch(parts.join(' '));
    // 1. Direct full/partial phrase match
    if (hay.includes(nq)) return true;
    // 2. Smart multi-word + Arabic stem/prefix match
    const qWords = nq.split(' ').filter(Boolean);
    const hayWords = hay.split(' ').filter(Boolean);
    const hayStems = hayWords.map(stripArabicPrefix);
    return qWords.every((w) => {
      if (hay.includes(w)) return true;
      const sw = stripArabicPrefix(w);
      if (sw.length >= 2 && hay.includes(sw)) return true;
      return hayStems.some((hs) => hs.length >= 2 && (hs.includes(sw) || sw.includes(hs)));
    });
  }

  // --- Dynamic Floating Back Button Controller ---
  let _backHideTimer = null;
  const _floatingBackBtn = document.getElementById('floating-back-btn');
  function canShowDynamicBack() {
    return currentUser && !checkBlockedState() && ['course', 'sport_course', 'chapter', 'question_bank', 'specializations', 'admin'].includes(navState.view);
  }
  function hideDynamicBack() {
    if (_floatingBackBtn) _floatingBackBtn.classList.remove('floating-back-visible');
  }
  function revealDynamicBackTemporarily() {
    if (!_floatingBackBtn || !canShowDynamicBack() || window.scrollY < 110) { hideDynamicBack(); return; }
    _floatingBackBtn.classList.add('floating-back-visible');
    if (_backHideTimer) clearTimeout(_backHideTimer);
    _backHideTimer = setTimeout(hideDynamicBack, 1600);
  }
  if (_floatingBackBtn) _floatingBackBtn.addEventListener('click', goBack);
  window.addEventListener('scroll', revealDynamicBackTemporarily, { passive: true });

  function ipToKey(ip) {
    return String(ip || 'unknown').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  }

  async function cloudBlockIp(ip, reason = 'حظر فوري من المشرف') {
    const cleanIp = String(ip || '').trim();
    if (!cleanIp || isProtectedAdminTarget(cleanIp, '')) {
      if (isProtectedAdminTarget(cleanIp, '')) showToast('حساب وجهاز المشرف العام محمي من الحظر.', 'error');
      return;
    }
    Sec.blockIp(cleanIp, reason);
    if (getFirebaseUrl()) {
      await cloudPut('blockedIps/' + ipToKey(cleanIp), {
        ip: cleanIp,
        reason: String(reason),
        blockedAt: new Date().toISOString()
      });
    }
  }

  async function cloudUnblockIp(ip) {
    const cleanIp = String(ip || '').trim();
    if (!cleanIp) return;
    Sec.unblockIp(cleanIp);
    if (getFirebaseUrl()) {
      await cloudPut('blockedIps/' + ipToKey(cleanIp), null);
    }
  }

  async function checkMyBlockStatusFromCloud() {
    if (isAdminUser()) return false;
    if (currentUser && currentUser.name) {
      const accKey = nameToKey(currentUser.name);
      const isDel = await isAccountDeletedAnywhere(accKey);
      if (isDel) {
        delete accountsMap[accKey];
        storageSet(STORAGE_KEY_ACCOUNTS, accountsMap);
        usersList = usersList.filter((u) => nameToKey(u.name || '') !== accKey);
        saveUsers();
        if (currentClientIp && ipSessions[currentClientIp]) {
          delete ipSessions[currentClientIp];
          saveIpSessions();
        }
        activeSessionToken = '';
        currentUser = null;
        try { localStorage.removeItem(STORAGE_KEY_SESSION); } catch (e) {}
        try { localStorage.removeItem(STORAGE_KEY_NEW_USER_TG_PENDING); } catch (e) {}
        navHistory = [];
        navState = { view: 'login', courseId: null, sportId: null, chapterId: null, adminTab: 'users' };
        render();
        showToast('تم حذف حسابك نهائياً من المنصة من قِبل المشرف العام.', 'error');
        return true;
      }
    }
    if (!getFirebaseUrl()) return false;
    if (currentUser && currentUser.name) {
      const accBan = await cloudGet('accounts/' + nameToKey(currentUser.name) + '/banned');
      if (accBan && accBan.active) {
        _cachedAdminBlockedReason = accBan.reason || 'تم حظر حسابك من قبل المشرف';
        if (currentClientIp) Sec.blockIp(currentClientIp, _cachedAdminBlockedReason);
        render();
        return true;
      }
    }
    if (currentClientIp) {
      const remote = await cloudGet('blockedIps/' + ipToKey(currentClientIp));
      if (remote && remote.ip) {
        _cachedAdminBlockedReason = remote.reason || 'تم حظرك من قبل المشرف';
        Sec.blockIp(currentClientIp, _cachedAdminBlockedReason);
        render();
        return true;
      } else if (remote === null && Sec.isIpBlocked(currentClientIp)) {
        _cachedAdminBlockedReason = '';
        Sec.unblockIp(currentClientIp);
        render();
      }
    }
    return false;
  }

  function checkBlockedState() {
    if (isAdminUser()) return false;
    return Sec.isIpBlocked(currentClientIp);
  }

  function renderBlockedView(root) {
    const blockedRecord = Sec.getBlockedIps().find((b) => b.ip === currentClientIp);
    const tg = Sec.sanitizeTelegramHandle(appData.settings.telegramUsername);
    root.innerHTML = `
      <div class="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-rose-950 via-slate-950 to-slate-900 text-white">
        <div class="max-w-md w-full bg-slate-900/95 border border-rose-500/50 rounded-3xl p-8 text-center shadow-2xl space-y-5 fade-in">
          <div class="w-16 h-16 mx-auto rounded-2xl bg-rose-500/20 text-rose-400 border border-rose-500/40 flex items-center justify-center">
            <i data-lucide="shield-ban" class="w-9 h-9"></i>
          </div>
          <h1 class="text-2xl font-extrabold text-white">تم حظر الوصول مؤقتاً</h1>
          <p class="text-sm text-slate-300 leading-relaxed">
            تم اكتشاف نشاط غير آمن أو محاولة اختراق من عنوان جهازك (<strong dir="ltr" class="text-rose-300">${escapeHtml(currentClientIp)}</strong>)، وتم إرسال تنبيه أمني إلى لوحة تحكم المشرف.
          </p>
          ${blockedRecord ? `<p class="text-xs text-rose-200 bg-rose-500/15 border border-rose-500/30 rounded-xl px-3 py-2">السبب: ${escapeHtml(blockedRecord.reason)}</p>` : ''}
          <a href="https://t.me/${encodeURIComponent(tg)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-[#229ED9] hover:bg-[#1b8ec4] text-white font-bold text-sm transition">
            <span>التواصل مع الإدارة لفك الحظر عبر تيليجرام</span>
          </a>
        </div>
      </div>
    `;
  }

  // ============================================================
  // HEADER
  // ============================================================
  function updateHeader() {
    const header = document.getElementById('app-header');
    if (!currentUser || navState.view === 'login' || checkBlockedState()) {
      header.classList.add('hidden');
      const lb = document.getElementById('btn-live-exam-header');
      if (lb) lb.classList.add('hidden');
      return;
    }
    header.classList.remove('hidden');
    if (typeof updateLiveExamHeaderBtn === 'function') updateLiveExamHeaderBtn();
    document.getElementById('header-owner').textContent = appData.settings.ownerName || 'Cap.AbdAlslam Mostafa';
    document.getElementById('header-site-title').textContent = `${appData.settings.facultyTitle} • ${appData.settings.subtitle}`;
    const adminBtn = document.getElementById('btn-open-admin');
    const roleBadge = document.getElementById('header-role-badge');
    const secBadge = document.getElementById('header-sec-badge');

    if (isAdminUser()) {
      adminBtn.classList.remove('hidden');
      const unread = Sec.getUnreadAlertCount();
      if (unread > 0) {
        secBadge.textContent = unread > 99 ? '99+' : String(unread);
        secBadge.classList.remove('hidden');
      } else {
        secBadge.classList.add('hidden');
      }
      roleBadge.textContent = 'المشرف العام';
      roleBadge.className = 'hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/40';
    } else {
      adminBtn.classList.add('hidden');
      secBadge.classList.add('hidden');
      roleBadge.textContent = currentUser.name;
      roleBadge.className = 'hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-500/20 text-sky-200 border border-sky-400/30 max-w-[140px] truncate';
    }
    updateThemeButtonsUI();
    updateFloatingTelegramBtn();
  }

  document.getElementById('btn-brand-home').addEventListener('click', () => {
    if (!currentUser) return;
    navHistory = [];
    navigateTo({ view: 'home', courseId: null, sportId: null, chapterId: null }, false);
  });
  document.getElementById('btn-header-home').addEventListener('click', () => {
    if (!currentUser) return;
    navHistory = [];
    navigateTo({ view: 'home', courseId: null, sportId: null, chapterId: null }, false);
  });
  document.getElementById('btn-open-admin').addEventListener('click', () => {
    if (!isAdminUser()) {
      Sec.logAlert({ ip: currentClientIp, type: 'محاولة وصول غير مصرح للوحة التحكم', payload: currentUser ? currentUser.name : 'unknown', source: 'زر لوحة التحكم', actionTaken: 'تم الرفض' });
      showToast('ليس لديك صلاحية للوصول إلى لوحة التحكم', 'error');
      return;
    }
    navigateTo({ view: 'admin' });
  });
  document.getElementById('btn-logout').addEventListener('click', async () => {
    const ok = await confirmDialog('تسجيل الخروج', 'هل تريد تسجيل الخروج؟ سيتم مسح تسجيل الدخول التلقائي لهذا الجهاز.', 'نعم، خروج', false);
    if (!ok) return;
    if (currentUser) {
      const idx = usersList.findIndex((u) => u.id === currentUser.id);
      if (idx >= 0) { usersList[idx].active = false; saveUsers(); }
    }
    delete ipSessions[currentClientIp];
    saveIpSessions();
    currentUser = null;
    navHistory = [];
    navigateTo({ view: 'login' }, false);
    showToast('تم تسجيل الخروج بنجاح', 'info');
  });

  // ============================================================
  // RENDER SWITCHER
  // ============================================================
  function render() {
    clearChapterCountdown();
    hideDynamicBack();
    updateHeader();
    const root = document.getElementById('app-root');
    if (checkBlockedState()) {
      renderBlockedView(root);
    } else if (!currentUser || navState.view === 'login') {
      renderLoginView(root);
    } else if (navState.view === 'home') {
      renderHomeView(root);
    } else if (navState.view === 'course') {
      renderCourseView(root, 'course', navState.courseId);
    } else if (navState.view === 'specializations') {
      renderSpecializationsView(root);
    } else if (navState.view === 'sport_course') {
      renderCourseView(root, 'sport', navState.sportId);
    } else if (navState.view === 'chapter') {
      renderChapterView(root);
    } else if (navState.view === 'question_bank') {
      renderQuestionBankView(root);
    } else if (navState.view === 'admin') {
      if (!isAdminUser()) { navState.view = 'home'; renderHomeView(root); }
      else renderAdminView(root);
    }
    try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
  }

  function backButtonHtml(label = 'الرجوع للصفحة السابقة') {
    return `
      <button data-action="go-back" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-sm font-bold text-sm transition hover:border-sky-300 hover:text-sky-700">
        <i data-lucide="arrow-right" class="w-4 h-4"></i>
        <span>${escapeHtml(label)}</span>
      </button>
    `;
  }
  function attachBackButton(root) {
    root.querySelectorAll('[data-action="go-back"]').forEach((btn) => btn.addEventListener('click', goBack));
  }

  // ============================================================
  // 1. LOGIN VIEW (Clean, Boxing Gloves icon, no SHA-256 text, no OS footer)
  // ============================================================
  let _authCardMode = 'login'; // 'login' | 'signup'
  let _authSpinDir = ''; // '' | 'fwd' | 'rev'
  let _authPrefill = { name: '', spec: '' };

  function renderLoginView(root) {
    const isSignup = _authCardMode === 'signup';
    const spinCls = _authSpinDir === 'fwd' ? 'flip-spin-fwd' : (_authSpinDir === 'rev' ? 'flip-spin-rev' : 'fade-in');
    _authSpinDir = '';

    root.innerHTML = `
      <div class="min-h-screen flex items-center justify-center p-4 sm:p-6 bg-gradient-to-br from-slate-900 via-sky-950 to-slate-900 relative overflow-hidden">
        <div class="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-sky-500/20 blur-3xl pointer-events-none"></div>
        <div class="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-emerald-500/20 blur-3xl pointer-events-none"></div>

        <div class="w-full max-w-md flip-scene relative z-10">
          <div id="auth-flip-card" class="flip-card w-full bg-white/95 backdrop-blur-xl rounded-3xl shadow-2xl border border-white/40 p-6 sm:p-9 ${spinCls}">
            <div class="text-center mb-6">
              <div class="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-sky-500 to-emerald-500 flex items-center justify-center shadow-lg mb-3.5">
                ${sportLogoSvg('w-9 h-9 stroke-white fill-none')}
              </div>
              <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 text-amber-300 text-xs font-extrabold tracking-wide mb-2" dir="ltr">
                <span>${escapeHtml(appData.settings.ownerName)}</span>
              </div>
              <h1 class="text-2xl font-extrabold text-slate-900">${isSignup ? 'إنشاء حساب طالب جديد' : escapeHtml(appData.settings.facultyTitle)}</h1>
              <p class="text-sm text-slate-600 font-medium mt-1">${isSignup ? 'سجّل بياناتك الحقيقية مرة واحدة وتابع تقدمك من أي جهاز' : escapeHtml(appData.settings.subtitle)}</p>
            </div>

            ${isSignup ? `
              <div class="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-bold leading-relaxed flex items-start gap-2">
                <i data-lucide="shield-alert" class="w-4 h-4 text-amber-600 shrink-0 mt-0.5"></i>
                <span>يجب كتابة الاسم ثلاثي حقيقي (حروف عربية أو إنجليزية فقط بدون أرقام أو رموز) لتجنب الحظر.</span>
              </div>
              <form id="signup-form" class="space-y-3.5">
                <div>
                  <label for="su-name" class="block text-sm font-bold text-slate-700 mb-1">الاسم ثلاثي حقيقي</label>
                  <div class="relative">
                    <i data-lucide="user-plus" class="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2"></i>
                    <input id="su-name" type="text" required maxlength="80" autocomplete="name" placeholder="مثال: أحمد محمد علي" class="w-full pr-10 pl-4 py-3 rounded-xl border border-slate-300 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15 outline-none transition text-slate-900 font-medium" />
                  </div>
                </div>
                <div>
                  <label for="su-spec" class="block text-sm font-bold text-slate-700 mb-1">التخصص الفردي</label>
                  <div class="relative">
                    <i data-lucide="medal" class="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2"></i>
                    <input id="su-spec" type="text" required maxlength="60" placeholder="مثال: ملاكمة / سباحة / ألعاب قوى..." class="w-full pr-10 pl-4 py-3 rounded-xl border border-slate-300 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15 outline-none transition text-slate-900 font-medium" />
                  </div>
                </div>
                <div>
                  <label for="su-pass" class="block text-sm font-bold text-slate-700 mb-1">إنشاء كلمة سر</label>
                  <div class="relative">
                    <i data-lucide="lock" class="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2"></i>
                    <input id="su-pass" type="password" required maxlength="64" placeholder="اختر كلمة سر قوية..." class="w-full pr-10 pl-4 py-3 rounded-xl border border-slate-300 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15 outline-none transition text-slate-900 font-medium" />
                  </div>
                </div>
                <p id="signup-error" class="hidden text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"></p>
                <button type="submit" id="btn-signup-submit" class="w-full py-3.5 rounded-xl bg-gradient-to-l from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-extrabold text-base shadow-lg shadow-emerald-600/25 transition flex items-center justify-center gap-2">
                  <span>تسجيل الحساب</span>
                  <i data-lucide="check-circle-2" class="w-5 h-5"></i>
                </button>
                <button type="button" id="btn-switch-login" class="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm transition">
                  لديك حساب بالفعل؟ العودة لتسجيل الدخول
                </button>
              </form>
            ` : `
              <form id="login-form" class="space-y-3.5">
                <div>
                  <label for="input-name" class="block text-sm font-bold text-slate-700 mb-1">الاسم</label>
                  <div class="relative">
                    <i data-lucide="user" class="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2"></i>
                    <input id="input-name" type="text" required maxlength="80" autocomplete="name" value="${escapeHtml(_authPrefill.name)}" placeholder="اكتب اسمك المسجل به..." class="w-full pr-10 pl-4 py-3 rounded-xl border border-slate-300 focus:border-sky-500 focus:ring-4 focus:ring-sky-500/15 outline-none transition text-slate-900 font-medium" />
                  </div>
                </div>
                <div>
                  <label for="input-spec" class="block text-sm font-bold text-slate-700 mb-1">التخصص الفردي</label>
                  <div class="relative">
                    <i data-lucide="medal" class="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2"></i>
                    <input id="input-spec" type="text" required maxlength="60" value="${escapeHtml(_authPrefill.spec)}" placeholder="مثال: ملاكمة / سباحة / ألعاب قوى..." class="w-full pr-10 pl-4 py-3 rounded-xl border border-slate-300 focus:border-sky-500 focus:ring-4 focus:ring-sky-500/15 outline-none transition text-slate-900 font-medium" />
                  </div>
                </div>
                <div>
                  <label for="input-pass" class="block text-sm font-bold text-slate-700 mb-1">كلمة السر</label>
                  <div class="relative">
                    <i data-lucide="lock" class="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2"></i>
                    <input id="input-pass" type="password" required maxlength="64" placeholder="أدخل كلمة السر الخاصة بك..." class="w-full pr-10 pl-4 py-3 rounded-xl border border-slate-300 focus:border-sky-500 focus:ring-4 focus:ring-sky-500/15 outline-none transition text-slate-900 font-medium" />
                  </div>
                  <p class="text-[11px] text-emerald-600 font-semibold mt-1">يمكنك الدخول بحسابك من أكثر من جهاز لمتابعة تقدمك.</p>
                </div>
                <p id="login-error" class="hidden text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"></p>
                <button type="submit" id="btn-login-submit" class="w-full py-3.5 rounded-xl bg-gradient-to-l from-sky-600 to-blue-700 hover:from-sky-500 hover:to-blue-600 text-white font-extrabold text-base shadow-lg shadow-sky-600/25 transition flex items-center justify-center gap-2 mt-1">
                  <span>دخول إلى المنصة</span>
                  <i data-lucide="arrow-left" class="w-5 h-5"></i>
                </button>
                <button type="button" id="btn-switch-signup" class="w-full py-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-extrabold text-sm transition flex items-center justify-center gap-2">
                  <i data-lucide="user-plus" class="w-4 h-4"></i>
                  <span>إنشاء حساب جديد</span>
                </button>
              </form>
            `}
          </div>
        </div>
      </div>
    `;

    try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}

    if (isSignup) {
      document.getElementById('btn-switch-login').addEventListener('click', () => {
        _authSpinDir = 'rev';
        _authCardMode = 'login';
        renderLoginView(root);
      });
      document.getElementById('signup-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = normalizeSpaces(document.getElementById('su-name').value);
        const spec = normalizeSpaces(document.getElementById('su-spec').value);
        const pass = document.getElementById('su-pass').value;
        const errEl = document.getElementById('signup-error');
        const showErr = (m) => { errEl.textContent = m; errEl.classList.remove('hidden'); };

        if (!isValidThreePartName(name)) {
          showErr('يرجى كتابة الاسم ثلاثي على الأقل بحروف عربية أو إنجليزية فقط (بدون أرقام أو رموز).');
          return;
        }
        if (spec.length < 2) { showErr('يرجى إدخال التخصص الفردي بشكل صحيح.'); return; }
        if (pass.length < 3) { showErr('كلمة السر يجب أن تكون 3 أحرف أو أرقام على الأقل.'); return; }
        errEl.classList.add('hidden');

        const btn = document.getElementById('btn-signup-submit');
        btn.disabled = true;
        const accKey = nameToKey(name);
        if (await isAccountDeletedAnywhere(accKey)) {
          btn.disabled = false;
          showErr('تم حذف هذا الحساب نهائياً من المنصة ولا يمكن إعادة التسجيل به مرة أخرى.');
          return;
        }
        let existingAcc = accountsMap[accKey] || null;
        if (getFirebaseUrl()) {
          const remoteAcc = await cloudGet('accounts/' + accKey);
          if (remoteAcc && remoteAcc.name) existingAcc = remoteAcc;
        }
        if (existingAcc) {
          btn.disabled = false;
          showErr('هذا الحساب مسجل بالفعل! اضغط العودة لتسجيل الدخول.');
          return;
        }
        const nowIso = new Date().toISOString();
        const newAcc = {
          key: accKey, name, spec, password: pass,
          ip: currentClientIp, createdAt: nowIso, lastLogin: nowIso,
          sessionToken: generateId('sess'),
          isNewUserPendingTg: true
        };
        accountsMap[accKey] = newAcc;
        storageSet(STORAGE_KEY_ACCOUNTS, accountsMap);
        if (getFirebaseUrl()) await cloudPut('accounts/' + accKey, newAcc);
        try { localStorage.setItem(STORAGE_KEY_NEW_USER_TG_PENDING, accKey); } catch (e) {}

        _authPrefill = { name, spec };
        showToast('تم إنشاء حسابك بنجاح! يمكنك تسجيل الدخول الآن.', 'success');
        _authSpinDir = 'rev';
        _authCardMode = 'login';
        renderLoginView(root);
      });
      return;
    }

    // Login Mode
    document.getElementById('btn-switch-signup').addEventListener('click', () => {
      _authSpinDir = 'fwd';
      _authCardMode = 'signup';
      renderLoginView(root);
    });

    document.getElementById('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = normalizeSpaces(document.getElementById('input-name').value);
      const spec = normalizeSpaces(document.getElementById('input-spec').value);
      const pass = document.getElementById('input-pass').value;
      const errEl = document.getElementById('login-error');
      const showErr = (m) => { errEl.textContent = m; errEl.classList.remove('hidden'); };

      const tName = Sec.detectThreat(name);
      const tSpec = Sec.detectThreat(spec);
      if (tName.detected || tSpec.detected) {
        const threat = tName.detected ? tName : tSpec;
        Sec.logAlert({ ip: currentClientIp, type: threat.type, payload: threat.sample, source: 'نموذج تسجيل الدخول', actionTaken: 'تم تسجيل تنبيه فقط' });
        showErr('يرجى إدخال بيانات نصية صالحة بدون رموز برمجية.');
        return;
      }

      const submitBtn = document.getElementById('btn-login-submit');
      submitBtn.disabled = true;

      // Admin SHA-256 credentials bypass 3-word validation
      const adminMatch = await Sec.verifyAdminCredentials(name, spec);
      if (adminMatch) {
        errEl.classList.add('hidden');
        await registerOrUpdateUser(name, spec);
        updateHeartbeat(true);
        navHistory = [];
        navigateTo({ view: 'home' }, false);
        const unread = Sec.getUnreadAlertCount();
        showToast(unread > 0 ? `مرحباً يا كابتن! لديك ${unread} تنبيهات أمنية جديدة.` : 'مرحباً يا كابتن! تم تفعيل صلاحيات المشرف العام.', unread > 0 ? 'warning' : 'success');
        return;
      }

      if (name.length < 2 || spec.length < 2 || pass.length < 2) {
        submitBtn.disabled = false;
        showErr('يرجى إدخال الاسم والتخصص الفردي وكلمة السر بشكل صحيح.');
        return;
      }
      errEl.classList.add('hidden');

      const accKey = nameToKey(name);
      if (await isAccountDeletedAnywhere(accKey)) {
        submitBtn.disabled = false;
        showErr('تم حذف هذا الحساب نهائياً من المنصة من قِبل المشرف العام ولا يمكنك الدخول إليه مرة أخرى.');
        return;
      }
      let existingAcc = accountsMap[accKey] || null;
      if (getFirebaseUrl()) {
        const remoteAcc = await cloudGet('accounts/' + accKey);
        if (remoteAcc && remoteAcc.name) existingAcc = remoteAcc;
      }

      if (!existingAcc) {
        submitBtn.disabled = false;
        if (!isValidThreePartName(name)) {
          showErr('الحساب غير موجود. لإنشاء حساب جديد اضغط «إنشاء حساب جديد» واكتب اسمك ثلاثي بدون أرقام أو رموز.');
        } else {
          showErr('الحساب غير موجود، يرجى الضغط على «إنشاء حساب جديد» أولاً.');
        }
        return;
      }
      if (existingAcc.banned) {
        submitBtn.disabled = false;
        showErr(existingAcc.banReason || appData.settings.defaultBanMsg || 'تم حظر هذا الحساب من الدخول للمنصة.');
        return;
      }
      if (String(existingAcc.password) !== String(pass)) {
        submitBtn.disabled = false;
        showErr('كلمة السر خاطئة! يرجى التأكد والمحاولة مرة أخرى.');
        return;
      }

      const nowIso = new Date().toISOString();
      const newToken = generateId('sess');
      existingAcc.spec = spec;
      existingAcc.ip = currentClientIp;
      existingAcc.lastLogin = nowIso;
      existingAcc.sessionToken = newToken;
      accountsMap[accKey] = existingAcc;
      storageSet(STORAGE_KEY_ACCOUNTS, accountsMap);
      if (getFirebaseUrl()) await cloudPut('accounts/' + accKey, existingAcc);

      if (existingAcc.isNewUserPendingTg) {
        try { localStorage.setItem(STORAGE_KEY_NEW_USER_TG_PENDING, accKey); } catch (e) {}
      }
      // Pull student cloud progress (including unlocked codes!)
      if (existingAcc.prog) {
        const allP = loadAllProgress();
        allP[accKey] = Object.assign({ chRead: {}, chQuiz: {}, bankQuiz: {}, finalExam: {}, unlocked: {}, chLastAttempt: {} }, allP[accKey] || {}, existingAcc.prog);
        storageSet(STORAGE_KEY_PROG, allP);
      }

      activeSessionToken = newToken;
      storageSet(STORAGE_KEY_SESSION, newToken);

      const user = await registerOrUpdateUser(name, spec);
      updateHeartbeat(true);
      navHistory = [];
      navigateTo({ view: 'home' }, false);
      showToast(`أهلاً بعودتك ${user.name}!`, 'success');
    });
  }

  // ============================================================
  // LIVE INTERACTIVE EXAM BROADCAST (Admin -> All Students)
  // ============================================================
  let _cachedLiveExam = storageGet(STORAGE_KEY_LIVE_EXAM_CACHE, null);
  let _liveExamPopupShownId = null;

  function isLiveExamWindowActive(le) {
    if (!le || !le.active || !le.id || !Array.isArray(le.questions) || le.questions.length === 0) return false;
    const now = Date.now();
    if (le.startAt) {
      const sTs = new Date(le.startAt).getTime();
      if (!isNaN(sTs) && now < sTs) return false;
    }
    if (le.endAt) {
      const eTs = new Date(le.endAt).getTime();
      if (!isNaN(eTs) && now > eTs) return false;
    }
    return true;
  }

  function hasStudentFinishedLiveExam(examId) {
    const done = storageGet(STORAGE_KEY_LIVE_EXAM_DONE, {});
    return !!(examId && done[examId]);
  }

  function updateLiveExamHeaderBtn() {
    const btn = document.getElementById('btn-live-exam-header');
    if (!btn) return;
    if (!currentUser || isAdminUser() || checkBlockedState() || !isLiveExamWindowActive(_cachedLiveExam) || hasStudentFinishedLiveExam(_cachedLiveExam.id)) {
      btn.classList.add('hidden');
      return;
    }
    btn.classList.remove('hidden');
  }

  async function tryEnterLiveExam(le) {
    if (!le || !isLiveExamWindowActive(le)) {
      showToast('هذا الامتحان غير متاح حالياً أو انتهى وقته.', 'warning');
      updateLiveExamHeaderBtn();
      return;
    }
    if (hasStudentFinishedLiveExam(le.id)) {
      showToast('لقد أديت هذا الامتحان الفوري بالفعل.', 'info');
      return;
    }
    const userKey = nameToKey(currentUser.name);
    let lockedOut = false;
    if (getFirebaseUrl()) {
      const lockObj = await cloudGet(`liveExamLocks/${le.id}/${userKey}`);
      lockedOut = !!(lockObj && lockObj.locked);
      if (!lockedOut) {
        const lMap = storageGet(STORAGE_KEY_LIVE_EXAM_LOCKED, {});
        if (lMap[le.id]) { delete lMap[le.id]; storageSet(STORAGE_KEY_LIVE_EXAM_LOCKED, lMap); }
      }
    } else {
      const lMap = storageGet(STORAGE_KEY_LIVE_EXAM_LOCKED, {});
      lockedOut = !!lMap[le.id];
    }
    if (lockedOut) {
      openModal(`
        <div class="space-y-4 text-center py-2">
          <div class="w-14 h-14 mx-auto rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center"><i data-lucide="lock" class="w-7 h-7"></i></div>
          <h3 class="text-lg font-extrabold text-slate-900">تم إزالتك من الامتحان</h3>
          <p class="text-sm text-slate-600 leading-relaxed">لقد خرجت من الامتحان مسبقاً. لا يمكنك الدخول مجدداً إلا بعد موافقة المشرف العام من لوحة «بث الامتحان».</p>
          <button id="le-locked-ok" class="w-full py-2.5 rounded-xl bg-slate-900 text-white font-bold text-sm">حسناً</button>
        </div>
      `);
      const okb = document.getElementById('le-locked-ok');
      if (okb) okb.addEventListener('click', closeModal);
      return;
    }
    const perQ = Math.max(5, Math.min(300, Number(le.timePerQ) || 30));
    if (getFirebaseUrl() && currentUser && !isAdminUser()) {
      cloudPut(`liveExamActive/${le.id}/${userKey}`, {
        n: currentUser.name, sp: currentUser.spec || '', at: new Date().toISOString()
      });
    }
    startExamSession(`امتحان فوري: ${le.title}`, le.questions, true, true, {
      kind: 'live',
      examId: le.id,
      timePerQ: perQ,
      shuffleOverride: true
    });
  }

  function showLiveExamNotificationModal(le) {
    if (!le || !isLiveExamWindowActive(le) || examState.active || _modalLocked) return;
    const perQ = Math.max(5, Math.min(300, Number(le.timePerQ) || 30));
    const endTxt = le.endAt ? formatArabicExamSchedule(le.endAt) : '';
    openModal(`
      <div class="space-y-4 text-center py-2">
        <div class="w-16 h-16 mx-auto rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shadow-lg animate-pulse">
          <i data-lucide="radio" class="w-8 h-8"></i>
        </div>
        <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-100 text-rose-800 text-xs font-extrabold">امتحان تفاعلي مباشر</div>
        <h3 class="text-xl font-extrabold text-slate-900">بدأ الآن: ${escapeHtml(le.title)}</h3>
        <p class="text-sm text-slate-600 leading-relaxed">
          عدد الأسئلة: <strong>${le.questions.length}</strong> سؤال • الزمن لكل سؤال: <strong>${perQ}</strong> ثانية
          ${endTxt ? `<br /><span class="text-xs text-rose-600 font-bold">ينتهي في: ${escapeHtml(endTxt)}</span>` : ''}
        </p>
        <p class="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 font-bold">تنبيه: الخروج من وضع ملء الشاشة أثناء الامتحان يُزيلك منه ولا يمكنك العودة إلا بموافقة المشرف.</p>
        <div class="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button id="le-popup-enter" class="flex-1 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-sm shadow">دخول الامتحان الآن</button>
          <button id="le-popup-cancel" class="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm">إلغاء</button>
        </div>
      </div>
    `);
    const enBtn = document.getElementById('le-popup-enter');
    const caBtn = document.getElementById('le-popup-cancel');
    if (enBtn) enBtn.addEventListener('click', () => { closeModal(); tryEnterLiveExam(le); });
    if (caBtn) caBtn.addEventListener('click', () => {
      try { localStorage.setItem(STORAGE_KEY_LIVE_EXAM_DISMISSED, String(le.id)); } catch (e) {}
      closeModal();
      updateLiveExamHeaderBtn();
      showToast('يمكنك الدخول للامتحان في أي وقت من زر «الامتحان» أعلى الصفحة بجانب تبديل الوضع.', 'info');
    });
  }

  async function checkAndNotifyLiveExam() {
    if (!currentUser || isAdminUser() || checkBlockedState()) { updateLiveExamHeaderBtn(); return; }
    let le = _cachedLiveExam;
    if (getFirebaseUrl()) {
      const remote = await cloudGet('liveExam');
      if (remote && remote.id) {
        le = remote;
        _cachedLiveExam = remote;
        storageSet(STORAGE_KEY_LIVE_EXAM_CACHE, remote);
      } else if (remote === null) {
        le = null;
        _cachedLiveExam = null;
        storageSet(STORAGE_KEY_LIVE_EXAM_CACHE, null);
      }
    }
    updateLiveExamHeaderBtn();
    if (!isLiveExamWindowActive(le)) return;
    if (hasStudentFinishedLiveExam(le.id)) return;
    const dismissedId = (() => { try { return localStorage.getItem(STORAGE_KEY_LIVE_EXAM_DISMISSED); } catch (e) { return ''; } })();
    if (dismissedId === String(le.id) || _liveExamPopupShownId === String(le.id)) return;
    if (!_newUserTgModalActive && !_broadcastModalOpen && !examState.active) {
      _liveExamPopupShownId = String(le.id);
      showLiveExamNotificationModal(le);
    }
  }

  const _leHdrBtn = document.getElementById('btn-live-exam-header');
  if (_leHdrBtn) {
    _leHdrBtn.addEventListener('click', () => {
      if (_cachedLiveExam) tryEnterLiveExam(_cachedLiveExam);
      else checkAndNotifyLiveExam();
    });
  }

  // ============================================================
  // 2. HOME VIEW (6 Floating Cards with Lock Indicators + Telegram)
  // ============================================================
  function renderHomeView(root) {
    const cardsHtml = appData.courses.map((course, idx) => {
      normalizeTarget(course);
      const theme = COLOR_THEMES[course.color] || COLOR_THEMES.sky;
      const isExamDone = !!course.examFinished;
      const isLocked = isExamDone || isScheduledLocked(course);
      const schedLabel = formatArabicExamSchedule(course.examDate);
      const openLabel = course.openAt && new Date(course.openAt).getTime() > Date.now() ? formatArabicExamSchedule(course.openAt) : '';
      const count = course.isSpecialGroup ? `${appData.individualSports.length} ألعاب فردية` : `${course.chapters.length} فصول دراسية`;
      return `
        <button data-open-course="${escapeHtml(course.id)}" class="floating-card perf-card rounded-3xl p-5 sm:p-6 text-right flex flex-col justify-between min-h-[195px] group fade-in relative ${isLocked && !isAdminUser() ? 'opacity-85' : ''}" style="animation-delay: ${idx * 25}ms">
          <div class="flex items-start justify-between gap-3">
            <div class="w-14 h-14 rounded-2xl ${isLocked ? 'bg-slate-200 text-slate-500' : `${theme.bg} ${theme.text}`} flex items-center justify-center shadow-inner group-hover:scale-110 transition-transform">
              <i data-lucide="${isLocked ? 'lock' : escapeHtml(course.icon || 'book-open')}" class="w-7 h-7"></i>
            </div>
            <div class="flex flex-col items-end gap-1.5">
              ${isExamDone ? `
                <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-extrabold bg-slate-900 text-amber-300 border border-amber-400/50">
                  <i data-lucide="flag" class="w-3 h-3"></i>
                  <span>انتهى الامتحان</span>
                </span>
              ` : isLocked ? `
                <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-extrabold bg-rose-100 text-rose-700 border border-rose-200">
                  <i data-lucide="lock" class="w-3 h-3"></i>
                  <span>مغلق</span>
                </span>
              ` : `
                <span class="px-2.5 py-1 rounded-full text-xs font-bold border ${theme.badge}">${escapeHtml(count)}</span>
              `}
            </div>
          </div>
          <div class="mt-5">
            <h3 class="text-xl font-extrabold text-slate-900 group-hover:text-sky-700 transition-colors flex items-center gap-2">
              <span>${escapeHtml(course.title)}</span>
              ${isLocked ? '<i data-lucide="lock" class="w-4 h-4 text-rose-500 shrink-0"></i>' : ''}
            </h3>
            <p class="text-sm text-slate-500 mt-1.5 leading-relaxed">${escapeHtml(course.subtitle || '')}</p>
            ${schedLabel ? `
              <div class="mt-2.5 space-y-1.5">
                <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm font-extrabold"><i data-lucide="calendar-clock" class="w-4 h-4 text-amber-600 shrink-0"></i><span dir="auto">${escapeHtml(schedLabel)}</span></div>
                <div class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs font-extrabold w-fit max-w-full flex-wrap">
                  <i data-lucide="timer" class="w-3.5 h-3.5 text-sky-600 shrink-0"></i>
                  <span data-countdown-iso="${escapeHtml(course.examDate)}" dir="auto">...</span>
                </div>
              </div>
            ` : ''}
            ${openLabel ? `<div class="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold"><i data-lucide="clock" class="w-3.5 h-3.5 shrink-0"></i><span>يُفتح: ${escapeHtml(openLabel)}</span></div>` : ''}
          </div>
          <div class="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold ${isLocked ? 'text-rose-600' : 'text-sky-600'}">
            <span>${isExamDone ? (isAdminUser() ? 'انتهى الامتحان (معاينة المشرف)' : 'انتهى الامتحان') : isLocked ? (isAdminUser() ? 'مغلق للطلاب (معاينة المشرف)' : 'مغلق من قبل المشرف') : (course.isSpecialGroup ? 'استعراض الألعاب الفردية' : 'دخول إلى المقرر')}</span>
            <i data-lucide="${isLocked && !isAdminUser() ? 'lock' : 'chevron-left'}" class="w-4 h-4"></i>
          </div>
        </button>
      `;
    }).join('');

    const telegramClean = Sec.sanitizeTelegramHandle(appData.settings.telegramUsername);

    root.innerHTML = `
      <div class="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-8 sm:space-y-10">
        <section class="relative overflow-hidden rounded-3xl bg-gradient-to-l from-slate-900 via-sky-900 to-slate-900 text-white p-6 sm:p-10 shadow-xl fade-in">
          <div class="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div class="space-y-2 max-w-2xl">
              <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-amber-300 text-xs font-bold" dir="ltr">
                ${sportLogoSvg('w-4 h-4 stroke-amber-300 fill-none')}
                <span>${escapeHtml(appData.settings.ownerName)}</span>
              </div>
              <h1 class="text-2xl sm:text-4xl font-extrabold leading-tight">
                مرحباً، ${escapeHtml(isAdminUser() ? 'كابتن إسلام (المشرف العام)' : currentUser.name)}
              </h1>
              <p class="text-slate-300 text-sm sm:text-base leading-relaxed">
                منصة <strong class="text-white">${escapeHtml(appData.settings.facultyTitle)}</strong> — ${escapeHtml(appData.settings.subtitle)}.
              </p>
            </div>
            <div class="flex flex-wrap gap-3 shrink-0">
              <div class="bg-white/10 backdrop-blur rounded-2xl px-4 py-3 border border-white/15 text-center min-w-[110px]">
                <p class="text-2xl font-extrabold text-amber-300">${appData.courses.length}</p>
                <p class="text-xs text-slate-300 font-semibold">مقررات رئيسية</p>
              </div>
              <div class="bg-white/10 backdrop-blur rounded-2xl px-4 py-3 border border-white/15 text-center min-w-[110px]">
                <p class="text-xl font-extrabold text-emerald-300">${escapeHtml(currentUser.spec)}</p>
                <p class="text-xs text-slate-300 font-semibold">تخصصك الفردي</p>
              </div>
            </div>
          </div>
        </section>

        <section>
          <div class="flex items-center justify-between mb-5 gap-2">
            <div>
              <h2 class="text-xl sm:text-2xl font-extrabold text-slate-900">المقررات الدراسية</h2>
              <p class="text-sm text-slate-500 mt-0.5">اضغط على أي مقرر للانتقال إلى الفصول وبنك الأسئلة والامتحان النهائي</p>
            </div>
            ${isAdminUser() ? `
              <button id="btn-home-quick-admin" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-xs sm:text-sm transition shrink-0">
                <i data-lucide="edit-3" class="w-4 h-4"></i>
                <span>إدارة وقفل المقررات</span>
              </button>
            ` : ''}
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
            ${cardsHtml}
          </div>
        </section>

        <section class="floating-card rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-5 border border-sky-200/80 bg-gradient-to-l from-sky-50/90 to-white">
          <div class="flex items-start gap-4">
            <div class="w-14 h-14 rounded-2xl bg-[#229ED9] text-white flex items-center justify-center shadow-lg shadow-sky-500/25 shrink-0">
              <svg viewBox="0 0 24 24" class="w-8 h-8 fill-current" aria-hidden="true">
                <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/>
              </svg>
            </div>
            <div>
              <h3 class="text-lg sm:text-xl font-extrabold text-slate-900">التواصل والإبلاغ عن الأخطاء عبر تيليجرام</h3>
              <p class="text-sm text-slate-600 mt-1 leading-relaxed max-w-xl">${escapeHtml(appData.settings.telegramMessage)}</p>
              <p class="text-xs font-bold text-[#229ED9] mt-2" dir="ltr">@${escapeHtml(telegramClean)}</p>
            </div>
          </div>
          <a href="https://t.me/${encodeURIComponent(telegramClean)}" target="_blank" rel="noopener noreferrer" class="w-full md:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-2xl bg-[#229ED9] hover:bg-[#1b8ec4] text-white font-extrabold text-sm shadow-lg shadow-sky-500/25 transition shrink-0">
            <span>مراسلة عبر تيليجرام</span>
          </a>
        </section>
      </div>
    `;

    root.querySelectorAll('[data-open-course]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-open-course');
        const course = getCourseById(id);
        if (!course) return;
        const openCourseNow = () => {
          if (course.isSpecialGroup) navigateTo({ view: 'specializations', courseId: id });
          else navigateTo({ view: 'course', courseId: id, sourceType: 'course' });
        };
        if (course.examFinished && !isAdminUser()) {
          showExamFinishedModal(course.title);
          return;
        }
        if (isScheduledLocked(course) && !isAdminUser()) {
          const op = course.openAt && new Date(course.openAt).getTime() > Date.now() ? `موعد الفتح: ${formatArabicExamSchedule(course.openAt)}` : '';
          showLockedCourseModal(course.title, op);
          return;
        }
        if (!isItemUnlockedByCode(course)) {
          showCodeUnlockModal(course, openCourseNow);
          return;
        }
        openCourseNow();
      });
    });

    const quickAdminBtn = document.getElementById('btn-home-quick-admin');
    if (quickAdminBtn) quickAdminBtn.addEventListener('click', () => navigateTo({ view: 'admin', adminTab: 'courses' }));
    startCourseCountdowns();
    updateFloatingTelegramBtn();
    updateLiveExamHeaderBtn();
    setTimeout(() => { if (!maybeShowForcedNewUserTelegramPopup()) { checkAndNotifyLiveExam(); checkAndShowBroadcast(false); maybeShowTelegramGroupPopup(); } }, 80);
  }

  // ============================================================
  // 3. INDIVIDUAL SPECIALIZATIONS (with lock indicator)
  // ============================================================
  function renderSpecializationsView(root) {
    const groupCourse = getCourseById(navState.courseId) || appData.courses.find((c) => c.isSpecialGroup);
    const sportsHtml = appData.individualSports.map((sport, idx) => {
      normalizeTarget(sport);
      const theme = COLOR_THEMES[sport.color] || COLOR_THEMES.indigo;
      const isLocked = !!sport.locked;
      return `
        <button data-open-sport="${escapeHtml(sport.id)}" class="floating-card rounded-3xl p-6 text-right flex flex-col justify-between min-h-[175px] group fade-in ${isLocked && !isAdminUser() ? 'opacity-80' : ''}" style="animation-delay: ${idx * 45}ms">
          <div class="flex items-start justify-between">
            <div class="w-12 h-12 rounded-2xl ${isLocked ? 'bg-slate-200 text-slate-500' : `${theme.bg} ${theme.text}`} flex items-center justify-center"><i data-lucide="${isLocked ? 'lock' : escapeHtml(sport.icon || 'medal')}" class="w-6 h-6"></i></div>
            ${isLocked
              ? '<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-extrabold bg-rose-100 text-rose-700 border border-rose-200"><i data-lucide="lock" class="w-3 h-3"></i><span>مغلق</span></span>'
              : `<span class="px-2.5 py-1 rounded-full text-xs font-bold border ${theme.badge}">${sport.chapters.length} فصول</span>`}
          </div>
          <div class="mt-4">
            <h3 class="text-xl font-extrabold text-slate-900 flex items-center gap-2"><span>${escapeHtml(sport.title)}</span>${isLocked ? '<i data-lucide="lock" class="w-4 h-4 text-rose-500"></i>' : ''}</h3>
            <p class="text-sm text-slate-500 mt-1">${escapeHtml(sport.subtitle || 'المقرر الدراسي الخاص باللعبة الفردية')}</p>
          </div>
          <div class="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold ${isLocked ? 'text-rose-600' : 'text-indigo-600'}">
            <span>${isLocked ? (isAdminUser() ? 'مغلق للطلاب (معاينة)' : 'مغلق حالياً') : 'فتح مقرر اللعبة'}</span>
            <i data-lucide="${isLocked && !isAdminUser() ? 'lock' : 'chevron-left'}" class="w-4 h-4"></i>
          </div>
        </button>
      `;
    }).join('');

    root.innerHTML = `
      <div class="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6 fade-in">
        <div class="flex flex-wrap items-center justify-between gap-3">
          ${backButtonHtml('الرجوع للرئيسية')}
          ${isAdminUser() ? `<button id="btn-manage-specs" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition shadow"><i data-lucide="plus-circle" class="w-4 h-4"></i><span>إدارة التخصصات الفردية</span></button>` : ''}
        </div>
        <div class="rounded-3xl bg-gradient-to-l from-indigo-900 via-slate-900 to-indigo-950 text-white p-7 shadow-lg">
          <h1 class="text-2xl sm:text-3xl font-extrabold">${escapeHtml(groupCourse ? groupCourse.title : 'التخصصات الفردي')}</h1>
          <p class="text-indigo-200 text-sm sm:text-base mt-1.5">${escapeHtml(groupCourse ? groupCourse.subtitle : 'اختر اللعبة الفردية لعرض فصولها وشرحها الدراسي')}</p>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">${sportsHtml || '<div class="floating-card rounded-3xl p-10 text-center text-slate-500 col-span-full">لا توجد تخصصات مضافة حالياً.</div>'}</div>
      </div>
    `;
    attachBackButton(root);
    root.querySelectorAll('[data-open-sport]').forEach((btn) => btn.addEventListener('click', () => {
      const s = getSportById(btn.getAttribute('data-open-sport'));
      if (!s) return;
      if (s.locked && !isAdminUser()) { showLockedCourseModal(s.title); return; }
      navigateTo({ view: 'sport_course', sportId: s.id, sourceType: 'sport' });
    }));
    const manageBtn = document.getElementById('btn-manage-specs');
    if (manageBtn) manageBtn.addEventListener('click', () => navigateTo({ view: 'admin', adminTab: 'specs' }));
  }

  // ============================================================
  // 4. COURSE VIEW (Chapters + Question Bank Card + Untimed Final Exam Card)
  // ============================================================
  function renderCourseView(root, type, id) {
    const target = getCurrentTargetObj(type, id);
    if (!target) { navigateTo({ view: 'home' }, false); return; }
    if (target.examFinished && !isAdminUser()) { showExamFinishedModal(target.title); goBack(); return; }
    if (target.locked && !isAdminUser()) { showLockedCourseModal(target.title); goBack(); return; }

    const theme = COLOR_THEMES[target.color] || COLOR_THEMES.sky;
    const chapters = target.chapters || [];
    const bankCount = (target.questionBank || []).length;
    const finalCount = (target.finalExam || []).length;

    root.innerHTML = `
      <div class="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6 fade-in">
        <div class="flex flex-wrap items-center justify-between gap-3">
          ${backButtonHtml(type === 'sport' ? 'الرجوع للتخصصات الفردي' : 'الرجوع للرئيسية')}
          <div class="flex flex-wrap items-center gap-2">
            <button id="btn-report-course-error" type="button" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs sm:text-sm transition shadow-sm">
              <i data-lucide="flag" class="w-4 h-4"></i>
              <span>الإبلاغ عن خطأ</span>
            </button>
          ${isAdminUser() ? `
            <div class="flex flex-wrap gap-2">
              <button id="btn-toggle-course-lock" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl ${target.locked ? 'bg-emerald-600 hover:bg-emerald-500 text-white' : 'bg-rose-600 hover:bg-rose-500 text-white'} font-bold text-sm transition shadow">
                <i data-lucide="${target.locked ? 'unlock' : 'lock'}" class="w-4 h-4"></i>
                <span>${target.locked ? 'فتح المقرر للطلاب' : 'قفل المقرر'}</span>
              </button>
              <button id="btn-course-manage-ch" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition shadow">
                <i data-lucide="edit-3" class="w-4 h-4"></i>
                <span>إدارة الفصول</span>
              </button>
            </div>
          ` : ''}
          </div>
        </div>

        <div class="rounded-3xl bg-gradient-to-l ${theme.grad} text-white p-6 sm:p-8 shadow-xl flex items-center justify-between gap-4">
          <div>
            ${target.locked ? '<span class="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-rose-600/90 text-white text-xs font-bold mb-2"><i data-lucide="lock" class="w-3.5 h-3.5"></i> مقرر مغلق حالياً للطلاب</span>' : ''}
            <h1 class="text-2xl sm:text-3xl font-extrabold">${escapeHtml(target.title)}</h1>
            <p class="text-white/85 text-sm sm:text-base mt-1.5">${escapeHtml(target.subtitle || '')}</p>
          </div>
          <div class="w-16 h-16 rounded-2xl bg-white/20 hidden sm:flex items-center justify-center shrink-0">
            <i data-lucide="${escapeHtml(target.icon || 'book-open')}" class="w-8 h-8 text-white"></i>
          </div>
        </div>

        <!-- Question Bank & Final Exam (Untimed) Dedicated Cards -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button id="btn-open-qbank" class="floating-card rounded-3xl p-6 text-right border-2 border-indigo-200/80 bg-gradient-to-l from-indigo-50/70 to-white flex items-center justify-between gap-4 group">
            <div class="flex items-center gap-4 min-w-0">
              <div class="w-14 h-14 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-lg shadow-indigo-600/20 shrink-0 group-hover:scale-105 transition-transform">
                <i data-lucide="library" class="w-7 h-7"></i>
              </div>
              <div class="min-w-0">
                <h3 class="text-lg font-extrabold text-slate-900 group-hover:text-indigo-700 transition">بنك الأسئلة</h3>
                <p class="text-xs sm:text-sm text-slate-600 mt-0.5">صح وخطأ + اختيار من متعدد بإجاباتها</p>
                <span class="inline-block mt-1.5 px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[11px] font-bold">${bankCount} سؤال</span>
              </div>
            </div>
            <i data-lucide="chevron-left" class="w-5 h-5 text-indigo-500 shrink-0"></i>
          </button>

          <button id="btn-open-final-exam" ${finalCount === 0 && !isAdminUser() ? 'disabled' : ''} class="floating-card rounded-3xl p-6 text-right border-2 border-emerald-200/80 bg-gradient-to-l from-emerald-50/70 to-white flex items-center justify-between gap-4 group ${finalCount === 0 && !isAdminUser() ? 'opacity-60 cursor-not-allowed' : ''}">
            <div class="flex items-center gap-4 min-w-0">
              <div class="w-14 h-14 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-lg shadow-emerald-600/20 shrink-0 group-hover:scale-105 transition-transform">
                <i data-lucide="graduation-cap" class="w-7 h-7"></i>
              </div>
              <div class="min-w-0">
                <h3 class="text-lg font-extrabold text-slate-900 group-hover:text-emerald-700 transition">الامتحان النهائي</h3>
                <p class="text-xs sm:text-sm text-slate-600 mt-0.5">امتحان شامل بدون زمن محدد</p>
                <span class="inline-block mt-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">${finalCount} سؤال • مفتوح الوقت</span>
              </div>
            </div>
            <i data-lucide="chevron-left" class="w-5 h-5 text-emerald-500 shrink-0"></i>
          </button>
        </div>

        <!-- Chapters List -->
        <div class="space-y-3.5 pt-2">
          <h2 class="text-lg font-extrabold text-slate-900">فصول المقرر (${chapters.length})</h2>
          ${(() => {
            const myProg = getMyProgress();
            if (chapters.length === 0) return '<div class="floating-card rounded-3xl p-10 text-center text-slate-500 font-bold">لم يتم إضافة فصول لهذا المقرر بعد.</div>';
            return chapters.map((ch, idx) => {
              const qRec = (myProg.chQuiz || {})[ch.id];
              const readDone = !!(myProg.chRead && myProg.chRead[ch.id]);
              const chSched = formatArabicExamSchedule(ch.examDate);
              const pct = qRec && qRec.total > 0 ? Math.round((qRec.best / qRec.total) * 100) : 0;
              const needCode = !isItemUnlockedByCode(ch);
              const fillColor = pct >= 80 ? 'bg-emerald-500' : (pct >= 50 ? 'bg-sky-500' : 'bg-amber-500');
              return `
                <button data-open-chapter="${escapeHtml(ch.id)}" class="floating-card perf-card rounded-2xl p-4 sm:p-5 text-right flex flex-col gap-2.5 w-full">
                  <div class="flex items-center justify-between gap-3 w-full">
                    <div class="flex items-center gap-3.5 min-w-0 flex-1">
                      <div class="w-11 h-11 rounded-2xl ${needCode ? 'bg-amber-100 text-amber-700' : (readDone ? 'bg-emerald-100 text-emerald-700' : `${theme.bg} ${theme.text}`)} font-extrabold text-lg flex items-center justify-center shrink-0">${needCode ? '<i data-lucide="key-round" class="w-5 h-5"></i>' : (idx + 1)}</div>
                      <div class="min-w-0 flex-1">
                        <h3 class="text-base sm:text-lg font-extrabold text-slate-900 truncate">${escapeHtml(ch.title)}</h3>
                        <div class="flex flex-wrap items-center gap-2 mt-0.5 text-xs">
                          <span class="text-slate-500 font-semibold">${(ch.questions || []).length} أسئلة امتحان (30 ث/سؤال)</span>
                          ${needCode ? `<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">يتطلب كود</span>` : ''}
                          ${qRec ? `<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">أفضل درجة: ${qRec.best}/${qRec.total} (${pct}%)</span>` : ''}
                          ${chSched ? `<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">موعده: ${escapeHtml(chSched)}</span>` : ''}
                        </div>
                      </div>
                    </div>
                    <i data-lucide="chevron-left" class="w-5 h-5 text-slate-400 shrink-0"></i>
                  </div>
                  ${qRec ? `
                    <div class="w-full space-y-1">
                      <div class="ch-prog-track"><div class="ch-prog-fill ${fillColor}" style="width:${pct}%"></div></div>
                    </div>
                  ` : ''}
                </button>
              `;
            }).join('');
          })()}
        </div>
      </div>
    `;

    attachBackButton(root);

    document.getElementById('btn-open-qbank').addEventListener('click', () => {
      navigateTo({ view: 'question_bank', sourceType: type, courseId: type === 'course' ? id : navState.courseId, sportId: type === 'sport' ? id : null });
    });

    document.getElementById('btn-open-final-exam').addEventListener('click', () => {
      if (finalCount === 0) {
        if (isAdminUser()) {
          adminEditor.targetType = type; adminEditor.targetId = id;
          navigateTo({ view: 'admin', adminTab: 'final_exam' });
        } else {
          showToast('لا توجد أسئلة مضافة للامتحان النهائي بعد.', 'info');
        }
        return;
      }
      startExamSession(`الامتحان النهائي: ${target.title}`, target.finalExam, false, true, { kind: 'final', targetId: id, targetTitle: target.title });
    });

    root.querySelectorAll('[data-open-chapter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const chId = btn.getAttribute('data-open-chapter');
        const ch = (target.chapters || []).find((c) => c.id === chId);
        const goCh = () => navigateTo({ view: 'chapter', sourceType: type, courseId: type === 'course' ? id : navState.courseId, sportId: type === 'sport' ? id : null, chapterId: chId });
        if (ch && !isItemUnlockedByCode(ch)) {
          showCodeUnlockModal(ch, goCh);
          return;
        }
        goCh();
      });
    });

    const lockBtn = document.getElementById('btn-toggle-course-lock');
    if (lockBtn) {
      lockBtn.addEventListener('click', () => {
        target.locked = !target.locked;
        saveData();
        showToast(target.locked ? `تم قفل مقرر "${target.title}" عن الطلاب.` : `تم فتح مقرر "${target.title}" للطلاب.`, target.locked ? 'warning' : 'success');
        renderCourseView(root, type, id);
        try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
      });
    }

    const repBtn = document.getElementById('btn-report-course-error');
    if (repBtn) {
      repBtn.addEventListener('click', () => {
        openModal(`
          <div class="space-y-4 text-right">
            <div class="flex items-center gap-2.5">
              <div class="w-11 h-11 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0"><i data-lucide="flag" class="w-5 h-5"></i></div>
              <div>
                <h3 class="text-lg font-extrabold text-slate-900">الإبلاغ عن خطأ</h3>
                <p class="text-xs text-slate-500">المقرر: <strong>${escapeHtml(target.title)}</strong></p>
              </div>
            </div>
            <textarea id="rep-msg-input" rows="4" placeholder="اكتب وصف الخطأ أو الملاحظة هنا ليصل للمشرف العام فوراً..." class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-rose-500 outline-none text-sm font-medium"></textarea>
            <p id="rep-err-txt" class="hidden text-xs font-bold text-rose-600"></p>
            <div class="flex items-center gap-2.5 pt-1">
              <button id="rep-send-btn" type="button" class="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-sm shadow">إرسال</button>
              <button id="rep-cancel-btn" type="button" class="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm">إلغاء</button>
            </div>
          </div>
        `);
        document.getElementById('rep-cancel-btn').addEventListener('click', closeModal);
        document.getElementById('rep-send-btn').addEventListener('click', async () => {
          const msg = document.getElementById('rep-msg-input').value.trim();
          const errEl = document.getElementById('rep-err-txt');
          if (msg.length < 3) {
            errEl.textContent = 'يرجى كتابة تفاصيل الخطأ قبل الإرسال.';
            errEl.classList.remove('hidden');
            return;
          }
          const report = {
            id: 'rep_' + Date.now(),
            courseId: target.id,
            courseTitle: target.title,
            userName: currentUser ? currentUser.name : 'زائر',
            userSpec: currentUser ? (currentUser.spec || '') : '',
            message: msg,
            at: new Date().toISOString(),
            read: false
          };
          const localReps = storageGet(STORAGE_KEY_ERROR_REPORTS, {});
          localReps[report.id] = report;
          storageSet(STORAGE_KEY_ERROR_REPORTS, localReps);
          if (getFirebaseUrl()) {
            await cloudPut('errorReports/' + report.id, report);
          }
          closeModal();
          showToast('تم إرسال بلاغك إلى المشرف العام بنجاح. شكراً لمساعدتك!', 'success');
        });
      });
    }
    const mBtn = document.getElementById('btn-course-manage-ch');
    if (mBtn) mBtn.addEventListener('click', () => { adminEditor.targetType = type; adminEditor.targetId = id; adminEditor.chapterId = chapters[0] ? chapters[0].id : null; navigateTo({ view: 'admin', adminTab: 'chapters' }); });
  }

  // ============================================================
  // 5. QUESTION BANK VIEW (WordPress article-style stacked layout)
  // ============================================================
  function renderQuestionBankView(root) {
    const targetId = navState.sourceType === 'sport' ? navState.sportId : navState.courseId;
    const target = getCurrentTargetObj(navState.sourceType, targetId);
    if (!target) { goBack(); return; }
    if (target.locked && !isAdminUser()) { showLockedCourseModal(target.title); goBack(); return; }

    const _rawBank = target.questionBank || [];
    const bank = (appData.settings.shuffleQuestionBank !== false && !isAdminUser()) ? _rawBank : _rawBank;
    const tfQuestions = bank.filter((q) => q.type === 'tf');
    const mcqQuestions = bank.filter((q) => q.type === 'mcq' || (!q.type && q.options));
    const matchQuestions = bank.filter((q) => q.type === 'match');

    const renderMatchItem = (q, i) => `
      <div class="py-5 border-b border-slate-200 last:border-b-0 space-y-3">
        <p class="text-base sm:text-lg font-bold text-slate-900 leading-relaxed">
          <span class="text-purple-600 font-extrabold ml-1">${i + 1}.</span>
          ${escapeHtml(q.text)}
        </p>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          ${(q.pairs || []).map((p, pi) => `
            <div class="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-purple-50 border border-purple-200 text-xs sm:text-sm font-bold text-slate-800">
              <span>${pi + 1}. ${escapeHtml(p.left)}</span>
              <span class="text-purple-500 shrink-0">←</span>
              <span class="text-emerald-700">${escapeHtml(p.right)}</span>
            </div>
          `).join('')}
        </div>
        ${q.explanation ? `<div class="rounded-xl bg-amber-50 border-r-4 border-amber-400 px-3.5 py-2.5 text-xs sm:text-sm text-amber-950 leading-relaxed"><strong class="font-extrabold">التعليل:</strong> ${escapeHtml(q.explanation)}</div>` : ''}
      </div>
    `;

    const renderTfItem = (q, i) => `
      <div class="py-5 border-b border-slate-200 last:border-b-0 space-y-2.5">
        <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <p class="text-base sm:text-lg font-bold text-slate-900 leading-relaxed flex-1">
            <span class="text-indigo-600 font-extrabold ml-1">${i + 1}.</span>
            ${escapeHtml(q.text)}
          </p>
          <span class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-sm font-extrabold shrink-0 w-fit ${q.correctBool ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-rose-100 text-rose-800 border border-rose-300'}">
            <i data-lucide="${q.correctBool ? 'check-circle-2' : 'x-circle'}" class="w-4 h-4"></i>
            <span>الإجابة: ${q.correctBool ? 'صح ✓' : 'خطأ ✗'}</span>
          </span>
        </div>
        ${q.explanation ? `
          <div class="rounded-xl bg-amber-50 border-r-4 border-amber-400 px-3.5 py-2.5 text-xs sm:text-sm text-amber-950 leading-relaxed">
            <strong class="font-extrabold">التعليل:</strong> ${escapeHtml(q.explanation)}
          </div>
        ` : ''}
      </div>
    `;

    const renderMcqItem = (q, i) => `
      <div class="py-5 border-b border-slate-200 last:border-b-0 space-y-3">
        <p class="text-base sm:text-lg font-bold text-slate-900 leading-relaxed">
          <span class="text-sky-600 font-extrabold ml-1">${i + 1}.</span>
          ${escapeHtml(q.text)}
        </p>
        <div class="space-y-2 pr-2 sm:pr-5">
          ${(q.options || []).map((opt, oIdx) => {
            const isCorrect = oIdx === q.correctIndex;
            const letter = ['أ', 'ب', 'ج', 'د'][oIdx] || (oIdx + 1);
            return `
              <div class="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border ${isCorrect ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-extrabold' : 'bg-slate-50 border-slate-200 text-slate-700 font-medium'}">
                <div class="flex items-center gap-2.5">
                  <span class="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-extrabold ${isCorrect ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'}">${letter}</span>
                  <span>${escapeHtml(opt)}</span>
                </div>
                ${isCorrect ? '<span class="text-xs font-extrabold text-emerald-700 shrink-0">✓ الإجابة الصحيحة</span>' : ''}
              </div>
            `;
          }).join('')}
        </div>
        ${q.explanation ? `
          <div class="rounded-xl bg-amber-50 border-r-4 border-amber-400 px-3.5 py-2.5 text-xs sm:text-sm text-amber-950 leading-relaxed">
            <strong class="font-extrabold">التعليل:</strong> ${escapeHtml(q.explanation)}
          </div>
        ` : ''}
      </div>
    `;

    root.innerHTML = `
      <div class="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6 fade-in">
        <div class="flex flex-wrap items-center justify-between gap-3">
          ${backButtonHtml(`الرجوع إلى ${target.title}`)}
          <div class="flex flex-wrap gap-2">
            ${bank.length > 0 ? `
              <label class="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200 shadow-sm cursor-pointer select-none">
                <input id="qbank-shuffle-toggle" type="checkbox" class="sr-only" ${appData.settings.shuffleQuestionBank !== false ? 'checked' : ''} />
                <span class="adm-switch"></span>
                <span class="text-xs font-extrabold text-slate-700 whitespace-nowrap">ترتيب عشوائي</span>
              </label>
              <button id="btn-qbank-exam-mode" class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm transition shadow">
                <i data-lucide="play-circle" class="w-4 h-4"></i>
                <span>التحويل لوضع الامتحان</span>
              </button>
            ` : ''}
            ${isAdminUser() ? `
              <button id="btn-edit-qbank" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition shadow">
                <i data-lucide="edit-3" class="w-4 h-4"></i>
                <span>إضافة / تعديل الأسئلة</span>
              </button>
            ` : ''}
          </div>
        </div>

        <article class="floating-card rounded-3xl overflow-hidden bg-white border border-slate-200">
          <div class="bg-gradient-to-l from-indigo-900 via-slate-900 to-indigo-950 text-white p-6 sm:p-8">
            <p class="text-indigo-200 text-xs sm:text-sm font-bold mb-1">${escapeHtml(target.title)}</p>
            <h1 class="text-2xl sm:text-3xl font-extrabold">بنك الأسئلة الكامل</h1>
            <p class="text-slate-300 text-sm mt-1">أسئلة مرتبة تحت بعضها مع الإجابات النموذجية (${bank.length} سؤال)</p>
          </div>

          ${bank.length > 0 ? `
            <div class="px-5 sm:px-9 pt-5">
              <div class="relative">
                <input id="qbank-search-input" type="search" placeholder="ابحث في بنك الأسئلة أو التعليل عن كلمة أو جملة..." class="w-full px-4 py-3 pr-10 rounded-2xl border border-slate-300 bg-slate-50 text-sm font-bold focus:outline-none focus:border-indigo-500" />
                <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2"></i>
              </div>
              <p id="qbank-search-count" class="text-xs text-slate-500 font-bold mt-1.5 hidden"></p>
            </div>
          ` : ''}
          <div id="qbank-list-wrap" class="p-5 sm:p-9 space-y-8">
            ${bank.length === 0 ? `
              <div class="text-center py-12 text-slate-400">
                <i data-lucide="file-question" class="w-12 h-12 mx-auto mb-3 text-slate-300"></i>
                <p class="font-bold">لم يتم إضافة أسئلة في بنك الأسئلة لهذا المقرر بعد.</p>
              </div>
            ` : `
              ${tfQuestions.length > 0 ? `
                <section>
                  <h2 class="text-xl font-extrabold text-slate-900 pb-2.5 border-b-2 border-indigo-500 mb-2 flex items-center gap-2">
                    <i data-lucide="check-square" class="w-5 h-5 text-indigo-600"></i>
                    <span>أولاً: أسئلة الصح والخطأ (${tfQuestions.length})</span>
                  </h2>
                  <div>${tfQuestions.map(renderTfItem).join('')}</div>
                </section>
              ` : ''}

              ${mcqQuestions.length > 0 ? `
                <section>
                  <h2 class="text-xl font-extrabold text-slate-900 pb-2.5 border-b-2 border-sky-500 mb-2 flex items-center gap-2">
                    <i data-lucide="list-checks" class="w-5 h-5 text-sky-600"></i>
                    <span>ثانياً: أسئلة الاختيار من متعدد (${mcqQuestions.length})</span>
                  </h2>
                  <div>${mcqQuestions.map(renderMcqItem).join('')}</div>
                </section>
              ` : ''}
              ${matchQuestions.length > 0 ? `
                <section>
                  <h2 class="text-xl font-extrabold text-slate-900 pb-2.5 border-b-2 border-purple-500 mb-2 flex items-center gap-2">
                    <i data-lucide="link-2" class="w-5 h-5 text-purple-600"></i>
                    <span>ثالثاً: أسئلة التوصيل (${matchQuestions.length})</span>
                  </h2>
                  <div>${matchQuestions.map(renderMatchItem).join('')}</div>
                </section>
              ` : ''}
            `}
          </div>
        </article>
      </div>
    `;

    attachBackButton(root);
    const qbSearch = document.getElementById('qbank-search-input');
    const qbListWrap = document.getElementById('qbank-list-wrap');
    const qbSearchCount = document.getElementById('qbank-search-count');
    if (qbSearch && qbListWrap) {
      qbSearch.addEventListener('input', () => {
        const val = qbSearch.value.trim();
        if (!val) {
          qbSearchCount.classList.add('hidden');
          const tfS = tfQuestions.length ? `<section><h2 class="text-xl font-extrabold text-slate-900 pb-2.5 border-b-2 border-indigo-500 mb-2">أولاً: أسئلة الصح والخطأ (${tfQuestions.length})</h2><div>${tfQuestions.map(renderTfItem).join('')}</div></section>` : '';
          const mcS = mcqQuestions.length ? `<section><h2 class="text-xl font-extrabold text-slate-900 pb-2.5 border-b-2 border-sky-500 mb-2">ثانياً: أسئلة الاختيار من متعدد (${mcqQuestions.length})</h2><div>${mcqQuestions.map(renderMcqItem).join('')}</div></section>` : '';
          const maS = matchQuestions.length ? `<section><h2 class="text-xl font-extrabold text-slate-900 pb-2.5 border-b-2 border-purple-500 mb-2">ثالثاً: أسئلة التوصيل (${matchQuestions.length})</h2><div>${matchQuestions.map(renderMatchItem).join('')}</div></section>` : '';
          qbListWrap.innerHTML = tfS + mcS + maS;
          try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
          return;
        }
        const matched = bank.filter((q) => questionMatchesQuery(q, val));
        qbSearchCount.textContent = `نتائج البحث: ${matched.length} من ${bank.length} سؤال`;
        qbSearchCount.classList.remove('hidden');
        qbListWrap.innerHTML = matched.length === 0
          ? '<p class="text-center text-slate-400 py-8 font-bold">لا توجد أسئلة مطابقة لبحثك.</p>'
          : matched.map((q, i) => q.type === 'tf' ? renderTfItem(q, i) : q.type === 'match' ? renderMatchItem(q, i) : renderMcqItem(q, i)).join('');
        try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
      });
    }
    const qbExamBtn = document.getElementById('btn-qbank-exam-mode');
    if (qbExamBtn) {
      qbExamBtn.addEventListener('click', () => {
        const shufEl = document.getElementById('qbank-shuffle-toggle');
        const shuffleOverride = shufEl ? !!shufEl.checked : (appData.settings.shuffleQuestionBank !== false);
        startExamSession(`امتحان بنك الأسئلة: ${target.title}`, bank, false, true, { kind: 'qbank', targetId, shuffleOverride });
      });
    }
    const editBtn = document.getElementById('btn-edit-qbank');
    if (editBtn) {
      editBtn.addEventListener('click', () => {
        adminEditor.targetType = navState.sourceType;
        adminEditor.targetId = targetId;
        navigateTo({ view: 'admin', adminTab: 'qbank' });
      });
    }
  }

  // ============================================================
  // 6. CHAPTER VIEW
  // ============================================================
  function renderChapterView(root) {
    const targetId = navState.sourceType === 'sport' ? navState.sportId : navState.courseId;
    const target = getCurrentTargetObj(navState.sourceType, targetId);
    if (!target) { goBack(); return; }
    if (target.locked && !isAdminUser()) { showLockedCourseModal(target.title); goBack(); return; }
    const chapter = (target.chapters || []).find((c) => c.id === navState.chapterId);
    if (!chapter) { goBack(); return; }
    const qCount = (chapter.questions || []).length;

    root.innerHTML = `
      <div class="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6 fade-in">
        <div class="flex flex-wrap items-center justify-between gap-3">
          ${backButtonHtml(`الرجوع إلى ${target.title}`)}
          ${isAdminUser() ? `<button id="btn-edit-this-chapter" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition shadow"><i data-lucide="edit" class="w-4 h-4"></i><span>تعديل شرح الفصل</span></button>` : ''}
        </div>
        <article class="floating-card rounded-3xl overflow-hidden border border-slate-200">
          <div class="bg-gradient-to-l from-slate-900 to-sky-900 text-white p-6 sm:p-8 space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-sky-300 text-xs sm:text-sm font-bold">${escapeHtml(target.title)}</p>

            </div>
            <h1 class="text-xl sm:text-3xl font-extrabold leading-snug">${escapeHtml(chapter.title)}</h1>
          </div>
          <div class="p-4 sm:p-8 ${chapter.isWordDoc ? 'bg-slate-200/70' : 'bg-white'}">
            <div class="${chapter.isWordDoc ? 'word-doc-page' : 'chapter-body'}">${formatChapterContent(chapter.content)}</div>
          </div>
          <div class="p-5 sm:p-8 bg-gradient-to-l from-emerald-50 to-sky-50 border-t border-slate-200 space-y-4">
            ${qCount > 0 ? `
              <div class="flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-white/80 border border-slate-200 shadow-sm">
                <div class="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-slate-800">
                  <i data-lucide="shuffle" class="w-4 h-4 text-sky-600 shrink-0"></i>
                  <span>ترتيب أسئلة الفصل عشوائياً</span>
                </div>
                <label class="inline-flex items-center cursor-pointer">
                  <input id="ch-shuffle-toggle" type="checkbox" class="sr-only" ${appData.settings.shuffleChapterExams !== false ? 'checked' : ''} />
                  <span class="adm-switch"></span>
                </label>
              </div>
            ` : ''}
            <div class="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <h3 class="text-lg font-extrabold text-slate-900">هل أنهيت قراءة الفصل؟</h3>
              <p class="text-sm text-slate-600 mt-0.5">${qCount > 0 ? `اختبر فهمك الآن (${qCount} أسئلة • 30 ثانية لكل سؤال)` : 'لا توجد أسئلة امتحان مضافة لهذا الفصل بعد.'}</p>
            </div>
            <div class="flex flex-wrap items-center justify-center sm:justify-end gap-2.5 w-full sm:w-auto">
              ${(() => {
                const _prev = (getMyProgress().chLastAttempt || {})[chapter.id];
                if (!_prev) return '';
                const _pp = _prev.total > 0 ? Math.round((_prev.score / _prev.total) * 100) : 0;
                return `<button id="btn-prev-attempt" class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-sm shadow transition shrink-0"><i data-lucide="history" class="w-4 h-4"></i><span>نتيجتي السابقة (${_pp}%)</span></button>`;
              })()}
              <button id="btn-start-exam" ${qCount === 0 ? 'disabled' : ''} class="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-2xl ${qCount > 0 ? 'bg-gradient-to-l from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg shadow-emerald-600/25' : 'bg-slate-300 text-slate-500 cursor-not-allowed'} font-extrabold text-base transition shrink-0">
                <i data-lucide="play-circle" class="w-5 h-5"></i>
                <span>امتحان على الفصل</span>
              </button>
            </div>
            </div>
          </div>
        </article>
      </div>
    `;
    attachBackButton(root);
    const editBtn = document.getElementById('btn-edit-this-chapter');
    if (editBtn) editBtn.addEventListener('click', () => { adminEditor.targetType = navState.sourceType; adminEditor.targetId = targetId; adminEditor.chapterId = chapter.id; navigateTo({ view: 'admin', adminTab: 'chapters' }); });
    markChapterRead(chapter.id);
    const prevBtn = document.getElementById('btn-prev-attempt');
    if (prevBtn) prevBtn.addEventListener('click', () => {
      const prev = (getMyProgress().chLastAttempt || {})[chapter.id];
      if (!prev) return;
      const pct = prev.total > 0 ? Math.round((prev.score / prev.total) * 100) : 0;
      const ansList = prev.answers || [];
      openModal(`
        <div class="space-y-4 text-right">
          <div class="text-center space-y-1">
            <div class="w-16 h-16 mx-auto rounded-2xl ${pct >= 60 ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'} flex items-center justify-center text-2xl font-extrabold">${pct}%</div>
            <h3 class="text-lg font-extrabold text-slate-900">نتيجتك السابقة: ${prev.score} من ${prev.total}</h3>
            <p class="text-xs text-slate-500">الزمن: ${prev.timeSec || 0} ثانية</p>
          </div>
          <div class="space-y-2.5 max-h-[340px] overflow-y-auto pl-1">
            ${ansList.length === 0 ? '<p class="text-xs text-slate-500 text-center py-4">لا توجد تفاصيل أسئلة محفوظة.</p>' : ansList.map((a, i) => `
              <div class="rounded-xl p-3 border ${a.isCorrect ? 'bg-emerald-50 border-emerald-200' : 'bg-rose-50 border-rose-200'} space-y-1 text-xs">
                <p class="font-extrabold text-slate-900">${i + 1}. ${escapeHtml(a.question)}</p>
                ${a.type === 'match' ? `<p class="text-slate-700">${a.isCorrect ? 'تم توصيل جميع العناصر بشكل صحيح ✓' : 'توصيل غير مكتمل أو خاطئ ✗'}</p>` : `
                  <p class="text-slate-700">إجابتك: <strong>${a.selectedIndex >= 0 && a.options ? escapeHtml(a.options[a.selectedIndex]) : 'تم التخطي'}</strong></p>
                  ${!a.isCorrect && a.options ? `<p class="text-emerald-700">الصحيحة: <strong>${escapeHtml(a.options[a.correctIndex])}</strong></p>` : ''}
                `}
                ${a.explanation ? `<p class="text-amber-900 bg-amber-100/80 rounded-lg px-2 py-1"><strong>التعليل:</strong> ${escapeHtml(a.explanation)}</p>` : ''}
              </div>
            `).join('')}
          </div>
          <button id="modal-close-prev" class="w-full py-2.5 rounded-xl bg-slate-900 text-white font-bold text-sm">إغلاق</button>
        </div>
      `);
      document.getElementById('modal-close-prev').addEventListener('click', closeModal);
    });
    const startBtn = document.getElementById('btn-start-exam');
    if (startBtn && qCount > 0) startBtn.addEventListener('click', () => {
      const shufEl = document.getElementById('ch-shuffle-toggle');
      const shuffleOverride = shufEl ? !!shufEl.checked : (appData.settings.shuffleChapterExams !== false);
      startExamSession(`امتحان: ${chapter.title}`, chapter.questions, true, true, { kind: 'chapter', targetId, chapterId: chapter.id, shuffleOverride });
    });
  }

  // ============================================================
  // 7. FULLSCREEN EXAM (Supports Timed 30s & Untimed Final Exam + TF/MCQ)
  // ============================================================
  function normalizeExamQuestion(q) {
    if (q.type === 'match') {
      const pairs = (q.pairs || []).filter((p) => p && p.left && p.right);
      const rightShuffled = shuffleArray(pairs.map((p, idx) => ({ origIdx: idx, text: p.right })));
      return {
        type: 'match',
        text: q.text || 'وصّل كل عبارة من العمود (أ) بما يناسبها في العمود (ب)',
        pairs,
        rightShuffled,
        explanation: q.explanation || ''
      };
    }
    if (q.type === 'tf') {
      return {
        text: q.text,
        options: ['صح', 'خطأ'],
        correctIndex: q.correctBool ? 0 : 1,
        explanation: q.explanation || ''
      };
    }
    return {
      text: q.text,
      options: q.options || ['أ', 'ب', 'ج', 'د'],
      correctIndex: typeof q.correctIndex === 'number' ? q.correctIndex : 0,
      explanation: q.explanation || ''
    };
  }

  function startExamSession(title, rawQuestions, isTimed = true, showInstantFeedback = true, meta = null) {
    clearInterval(examState.timerInterval);
    examState = {
      active: true,
      title,
      isTimed,
      showInstantFeedback,
      meta,
      startedAt: Date.now(),
      questions: (() => {
        const mapped = rawQuestions.map(normalizeExamQuestion);
        const kind = meta && meta.kind;
        let shouldShuffle = true;
        if (kind === 'final') {
          shouldShuffle = appData.settings.shuffleFinalExam !== false;
        } else if (meta && typeof meta.shuffleOverride === 'boolean') {
          shouldShuffle = meta.shuffleOverride;
        } else if (kind === 'chapter') {
          shouldShuffle = appData.settings.shuffleChapterExams !== false;
        } else if (kind === 'qbank') {
          shouldShuffle = appData.settings.shuffleQuestionBank !== false;
        }
        return shouldShuffle ? shuffleArray(mapped) : mapped;
      })(),
      currentIndex: 0,
      answers: [],
      timePerQ: (meta && meta.timePerQ) ? Number(meta.timePerQ) : 30,
      timeLeft: (meta && meta.timePerQ) ? Number(meta.timePerQ) : 30,
      timerInterval: null,
      finished: false
    };
    const overlay = document.getElementById('exam-overlay');
    overlay.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    try { if (overlay.requestFullscreen) overlay.requestFullscreen().catch(() => {}); } catch (e) {}
    renderExamQuestion();
  }

  function closeExamOverlay() {
    clearInterval(examState.timerInterval);
    examState.active = false;
    document.getElementById('exam-overlay').classList.add('hidden');
    document.body.style.overflow = '';
    try { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {}); } catch (e) {}
  }

  document.getElementById('btn-exit-exam').addEventListener('click', async () => {
    if (examState.finished) { closeExamOverlay(); return; }
    if (examState.meta && examState.meta.kind === 'live' && !isAdminUser()) {
      const ok = await confirmDialog(
        'تحذير: الخروج من الامتحان الفوري',
        'إذا وافقت على الخروج سيتم إزالتك من الامتحان فوراً ولن تتمكن من الدخول مرة أخرى إلا بموافقة المشرف العام.',
        'موافقة (خروج وإلغاء)',
        true
      );
      if (!ok) return;
      const examId = examState.meta.examId;
      const userKey = nameToKey(currentUser.name);
      const lMap = storageGet(STORAGE_KEY_LIVE_EXAM_LOCKED, {});
      lMap[examId] = 1;
      storageSet(STORAGE_KEY_LIVE_EXAM_LOCKED, lMap);
      if (getFirebaseUrl()) {
        await cloudPut(`liveExamLocks/${examId}/${userKey}`, {
          locked: true, name: currentUser.name, spec: currentUser.spec || '',
          reason: 'خرج الطالب أثناء الامتحان', at: new Date().toISOString()
        });
      }
      closeExamOverlay();
      showToast('تم إزالتك من الامتحان الفوري. يمكنك طلب إعادة الدخول من المشرف العام.', 'warning');
      return;
    }
    const ok = await confirmDialog('الخروج من وضع الامتحان', 'هل أنت متأكد من الخروج من الامتحان الآن؟', 'نعم، خروج', true);
    if (ok) closeExamOverlay();
  });

  function updateTimerUI() {
    const badgeEl = document.getElementById('exam-timer-badge');
    const trackEl = document.getElementById('exam-timer-track');
    const barEl = document.getElementById('exam-timer-bar');
    if (!examState.isTimed) {
      badgeEl.className = 'flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-bold text-xs sm:text-sm justify-center';
      badgeEl.innerHTML = `<i data-lucide="infinity" class="w-4 h-4"></i><span>بدون وقت</span>`;
      trackEl.classList.add('hidden');
      try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
      return;
    }
    trackEl.classList.remove('hidden');
    badgeEl.innerHTML = `<i data-lucide="timer" class="w-4 h-4 sm:w-5 sm:h-5"></i><span id="exam-timer-value">${examState.timeLeft}</span><span class="text-[11px] font-semibold">ث</span>`;
    barEl.style.width = `${Math.max(0, (examState.timeLeft / (examState.timePerQ || 30)) * 100)}%`;
    if (examState.timeLeft <= 10) {
      badgeEl.className = 'flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-2xl bg-rose-500/25 border border-rose-400 text-rose-300 font-extrabold text-base sm:text-xl min-w-[78px] sm:min-w-[100px] justify-center timer-pulse';
      barEl.className = 'h-full bg-rose-500 transition-all duration-1000 ease-linear';
    } else {
      badgeEl.className = 'flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-2xl bg-sky-500/20 border border-sky-400/40 text-sky-300 font-extrabold text-base sm:text-xl min-w-[78px] sm:min-w-[100px] justify-center';
      barEl.className = 'h-full bg-gradient-to-l from-emerald-400 to-sky-500 transition-all duration-1000 ease-linear';
    }
    try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
  }

  function renderExamQuestion() {
    clearInterval(examState.timerInterval);
    const total = examState.questions.length;
    const idx = examState.currentIndex;
    const q = examState.questions[idx];
    document.getElementById('exam-title').textContent = examState.title;
    document.getElementById('exam-progress-text').textContent = `السؤال ${idx + 1} من ${total}`;
    examState.timeLeft = examState.timePerQ || 30;
    updateTimerUI();

    const body = document.getElementById('exam-body');
    if (q.type === 'match') {
      let selLeft = null;
      let selRight = null;
      const links = {}; // leftIdx -> rightPosIdx
      const renderMatchUi = () => {
        const linkedCount = Object.keys(links).length;
        const allLinked = linkedCount === q.pairs.length;
        const revLinks = {};
        Object.entries(links).forEach(([li, ri]) => { revLinks[ri] = Number(li); });
        body.innerHTML = `
          <div class="w-full max-w-3xl bg-slate-900 border border-slate-700 rounded-3xl p-5 sm:p-8 shadow-2xl fade-in space-y-5">
            <div class="space-y-1">
              <span class="inline-block px-2.5 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-400/40 text-xs font-extrabold">سؤال توصيل</span>
              <h3 class="text-lg sm:text-xl font-extrabold text-white leading-relaxed">${escapeHtml(q.text)}</h3>
              <p class="text-xs text-slate-400">اضغط خانة من العمود (أ) ثم خانة من العمود (ب) للتوصيل بينهما. اضغط على أي خانة محددة لإلغاء تحديدها.</p>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div class="space-y-2">
                <p class="text-xs font-extrabold text-sky-300 px-1">العمود (أ)</p>
                ${q.pairs.map((p, li) => {
                  const isSel = selLeft === li;
                  const paired = links.hasOwnProperty(li);
                  const cls = paired ? `match-pair-${li % 6} border-2` : isSel ? 'border-2 border-amber-400 bg-amber-500/20' : 'border-2 border-slate-700 bg-slate-800 hover:border-sky-400';
                  return `<button data-match-left="${li}" class="w-full text-right p-3 rounded-xl text-white font-bold text-sm transition flex items-center gap-2 ${cls}">
                    <span class="w-6 h-6 rounded-lg bg-slate-700 text-xs flex items-center justify-center shrink-0">${li + 1}</span>
                    <span class="flex-1">${escapeHtml(p.left)}</span>
                  </button>`;
                }).join('')}
              </div>
              <div class="space-y-2">
                <p class="text-xs font-extrabold text-emerald-300 px-1">العمود (ب)</p>
                ${q.rightShuffled.map((r, ri) => {
                  const isSel = selRight === ri;
                  const matchedLeft = revLinks.hasOwnProperty(ri) ? revLinks[ri] : null;
                  const cls = matchedLeft !== null ? `match-pair-${matchedLeft % 6} border-2` : isSel ? 'border-2 border-amber-400 bg-amber-500/20' : 'border-2 border-slate-700 bg-slate-800 hover:border-emerald-400';
                  return `<button data-match-right="${ri}" class="w-full text-right p-3 rounded-xl text-white font-bold text-sm transition flex items-center gap-2 ${cls}">
                    <span class="w-6 h-6 rounded-lg bg-slate-700 text-xs flex items-center justify-center shrink-0">${matchedLeft !== null ? (matchedLeft + 1) : '?'}</span>
                    <span class="flex-1">${escapeHtml(r.text)}</span>
                  </button>`;
                }).join('')}
              </div>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-3 pt-2">
              <span class="text-xs text-slate-400">تم توصيل ${linkedCount} من ${q.pairs.length}</span>
              <div class="flex gap-2">
                <button id="btn-skip-match" class="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-bold text-xs">تخطي</button>
                <button id="btn-submit-match" ${allLinked ? '' : 'disabled'} class="px-5 py-2.5 rounded-xl font-extrabold text-sm ${allLinked ? 'bg-emerald-600 hover:bg-emerald-500 text-white' : 'bg-slate-700 text-slate-500 cursor-not-allowed'}">تأكيد التوصيل</button>
              </div>
            </div>
          </div>`;
        body.querySelectorAll('[data-match-left]').forEach((b) => b.addEventListener('click', () => {
          const li = Number(b.getAttribute('data-match-left'));
          if (links.hasOwnProperty(li)) { delete links[li]; selLeft = null; renderMatchUi(); return; }
          selLeft = selLeft === li ? null : li;
          if (selLeft !== null && selRight !== null) { links[selLeft] = selRight; selLeft = null; selRight = null; }
          renderMatchUi();
        }));
        body.querySelectorAll('[data-match-right]').forEach((b) => b.addEventListener('click', () => {
          const ri = Number(b.getAttribute('data-match-right'));
          const prevLeft = Object.keys(links).find((k) => links[k] === ri);
          if (prevLeft !== undefined) { delete links[prevLeft]; selRight = null; renderMatchUi(); return; }
          selRight = selRight === ri ? null : ri;
          if (selLeft !== null && selRight !== null) { links[selLeft] = selRight; selLeft = null; selRight = null; }
          renderMatchUi();
        }));
        document.getElementById('btn-skip-match').addEventListener('click', () => recordMatchAnswer({}));
        const sub = document.getElementById('btn-submit-match');
        if (sub && allLinked) sub.addEventListener('click', () => recordMatchAnswer(links));
      };
      renderMatchUi();
      return;
    }

    body.innerHTML = `
      <div class="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-3xl p-5 sm:p-10 shadow-2xl fade-in space-y-6">
        <h3 class="text-lg sm:text-2xl font-extrabold text-white leading-relaxed">${escapeHtml(q.text)}</h3>
        <div class="grid grid-cols-1 gap-3">
          ${q.options.map((opt, optIdx) => `
            <button data-exam-option="${optIdx}" class="w-full text-right p-4 rounded-2xl bg-slate-800 hover:bg-sky-600/25 border-2 border-slate-700 hover:border-sky-400 text-white font-bold text-sm sm:text-base transition flex items-center gap-3">
              <span class="w-8 h-8 rounded-xl bg-slate-700 text-slate-200 flex items-center justify-center font-extrabold text-sm shrink-0">${q.options.length === 2 ? (optIdx === 0 ? '✓' : '✗') : (['أ', 'ب', 'ج', 'د'][optIdx] || (optIdx + 1))}</span>
              <span class="flex-1">${escapeHtml(opt)}</span>
            </button>
          `).join('')}
        </div>
        <div class="flex items-center justify-between text-xs text-slate-400">
          <span>${examState.isTimed ? '30 ثانية لكل سؤال' : 'امتحان مفتوح الوقت (بدون مؤقت)'}</span>
          <button id="btn-skip-question" class="text-slate-300 hover:text-amber-300 font-bold underline">تخطي السؤال</button>
        </div>
      </div>
    `;
    body.querySelectorAll('[data-exam-option]').forEach((btn) => btn.addEventListener('click', () => recordExamAnswer(parseInt(btn.getAttribute('data-exam-option'), 10))));
    document.getElementById('btn-skip-question').addEventListener('click', () => recordExamAnswer(-1));

    if (examState.isTimed) {
      examState.timerInterval = setInterval(() => {
        examState.timeLeft -= 1;
        updateTimerUI();
        if (examState.timeLeft <= 0) {
          clearInterval(examState.timerInterval);
          showToast('انتهى وقت السؤال!', 'warning');
          recordExamAnswer(-1);
        }
      }, 1000);
    }
  }

  function recordMatchAnswer(linksObj) {
    clearInterval(examState.timerInterval);
    const q = examState.questions[examState.currentIndex];
    const isCorrect = q.pairs.length > 0 && q.pairs.every((_, li) => {
      const ri = linksObj[li];
      return ri !== undefined && q.rightShuffled[ri] && q.rightShuffled[ri].origIdx === li;
    });
    const correctSummary = q.pairs.map((p) => `${p.left} ← ${p.right}`).join(' | ');
    examState.answers.push({
      question: q.text,
      options: ['غير مكتمل / خطأ', correctSummary],
      correctIndex: 1,
      selectedIndex: isCorrect ? 1 : 0,
      isCorrect,
      explanation: q.explanation || ''
    });
    const isLast = examState.currentIndex + 1 >= examState.questions.length;
    if (!examState.showInstantFeedback) {
      if (!isLast) { examState.currentIndex += 1; renderExamQuestion(); } else renderExamResults();
      return;
    }
    const body = document.getElementById('exam-body');
    body.innerHTML = `
      <div class="w-full max-w-2xl bg-slate-900 border ${isCorrect ? 'border-emerald-500/60' : 'border-rose-500/60'} rounded-3xl p-6 sm:p-8 shadow-2xl fade-in space-y-4">
        <h3 class="text-xl font-extrabold ${isCorrect ? 'text-emerald-400' : 'text-rose-400'}">${isCorrect ? '✓ توصيل صحيح بالكامل!' : '✗ يوجد خطأ في التوصيل'}</h3>
        <div class="space-y-2 text-sm text-emerald-200 bg-emerald-500/10 rounded-2xl p-4">
          ${q.pairs.map((p) => `<p>• <strong>${escapeHtml(p.left)}</strong> ← ${escapeHtml(p.right)}</p>`).join('')}
        </div>
        ${q.explanation ? `<p class="text-xs sm:text-sm text-amber-200 bg-amber-500/10 border-r-4 border-amber-400 pr-3 py-2 rounded-xl"><strong>التعليل:</strong> ${escapeHtml(q.explanation)}</p>` : ''}
        <button id="btn-next-after-match" class="w-full py-3 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold">${isLast ? 'عرض النتيجة النهائية' : 'السؤال التالي'}</button>
      </div>`;
    document.getElementById('btn-next-after-match').addEventListener('click', () => {
      if (!isLast) { examState.currentIndex += 1; renderExamQuestion(); } else renderExamResults();
    });
  }

  function recordExamAnswer(selectedIdx) {
    clearInterval(examState.timerInterval);
    const q = examState.questions[examState.currentIndex];
    const isCorrect = selectedIdx === q.correctIndex;
    examState.answers.push({
      question: q.text,
      options: q.options,
      correctIndex: q.correctIndex,
      selectedIndex: selectedIdx,
      isCorrect,
      explanation: q.explanation || ''
    });

    const isLast = examState.currentIndex + 1 >= examState.questions.length;
    if (!examState.showInstantFeedback) {
      // Final Exam mode: do NOT reveal answer or explanation until the end!
      if (!isLast) {
        examState.currentIndex += 1;
        renderExamQuestion();
      } else {
        renderExamResults();
      }
      return;
    }

    // Chapter Exam & Question Bank Exam mode: show instant feedback + explanation (التعليل) right away
    const body = document.getElementById('exam-body');
    body.innerHTML = `
      <div class="w-full max-w-2xl bg-slate-900 border ${isCorrect ? 'border-emerald-500/60' : 'border-rose-500/60'} rounded-3xl p-5 sm:p-10 shadow-2xl fade-in space-y-5">
        <div class="flex items-center gap-3">
          <div class="w-12 h-12 rounded-2xl ${isCorrect ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-400/40' : 'bg-rose-500/20 text-rose-400 border border-rose-400/40'} flex items-center justify-center text-2xl font-extrabold shrink-0">
            ${isCorrect ? '✓' : '✗'}
          </div>
          <div>
            <h4 class="text-xl font-extrabold ${isCorrect ? 'text-emerald-400' : 'text-rose-400'}">
              ${isCorrect ? 'إجابة صحيحة! أحسنت' : (selectedIdx === -1 ? 'انتهى الوقت / تم التخطي' : 'إجابة خاطئة')}
            </h4>
            <p class="text-xs text-slate-400 mt-0.5">${escapeHtml(q.text)}</p>
          </div>
        </div>

        <div class="rounded-2xl p-4 bg-slate-800 border border-slate-700 space-y-2 text-sm">
          ${selectedIdx >= 0 ? `<p class="text-slate-300">إجابتك: <strong class="${isCorrect ? 'text-emerald-300' : 'text-rose-300'}">${escapeHtml(q.options[selectedIdx])}</strong></p>` : ''}
          <p class="text-slate-200">الإجابة الصحيحة: <strong class="text-emerald-300">${escapeHtml(q.options[q.correctIndex])}</strong></p>
        </div>

        ${q.explanation ? `
          <div class="rounded-2xl p-4 bg-amber-500/15 border-r-4 border-amber-400 text-amber-100 text-sm sm:text-base leading-relaxed">
            <p class="text-xs font-extrabold text-amber-300 mb-1">التعليل / التفسير:</p>
            <p>${escapeHtml(q.explanation)}</p>
          </div>
        ` : ''}

        <div class="flex justify-end pt-2">
          <button id="btn-exam-next-q" class="w-full sm:w-auto px-7 py-3.5 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-base transition">
            ${isLast ? 'عرض النتيجة النهائية' : 'السؤال التالي ←'}
          </button>
        </div>
      </div>
    `;
    document.getElementById('btn-exam-next-q').addEventListener('click', () => {
      if (!isLast) {
        examState.currentIndex += 1;
        renderExamQuestion();
      } else {
        renderExamResults();
      }
    });
  }

  function renderExamResults() {
    examState.finished = true;
    clearInterval(examState.timerInterval);
    const total = examState.answers.length;
    const score = examState.answers.filter((a) => a.isCorrect).length;
    const pct = total > 0 ? Math.round((score / total) * 100) : 0;
    const timeSec = Math.max(1, Math.round((Date.now() - (examState.startedAt || Date.now())) / 1000));
    recordProgressResult(examState.meta, score, total, timeSec);
    document.getElementById('exam-progress-text').textContent = 'النتيجة النهائية';
    document.getElementById('exam-body').innerHTML = `
      <div class="w-full max-w-3xl bg-slate-900 border border-slate-700 rounded-3xl p-6 sm:p-10 shadow-2xl space-y-6 my-auto fade-in">
        <div class="text-center space-y-2">
          <div class="w-20 h-20 mx-auto rounded-3xl ${pct >= 60 ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-400/40' : 'bg-amber-500/20 text-amber-400 border border-amber-400/40'} flex items-center justify-center text-3xl font-extrabold">${pct}%</div>
          <h3 class="text-2xl font-extrabold text-white">حصلت على ${score} من ${total}</h3>
          <p class="text-xs text-slate-400">الزمن المستغرق: ${timeSec} ثانية</p>
        </div>
        ${examState.meta && (examState.meta.kind === 'final' || examState.meta.kind === 'live') ? `<div id="final-rank-box" class="rounded-2xl bg-sky-500/10 border border-sky-400/30 p-4 text-center text-sm text-sky-200 font-bold">جاري حساب ترتيبك على المنصة...</div>` : ''}
        <div class="space-y-3 max-h-[340px] overflow-y-auto pl-1">
          ${examState.answers.map((ans, idx) => `
            <div class="rounded-2xl p-4 border ${ans.isCorrect ? 'bg-emerald-500/10 border-emerald-500/40' : 'bg-rose-500/10 border-rose-500/40'} text-right space-y-1.5">
              <p class="font-bold text-white text-sm">${idx + 1}. ${escapeHtml(ans.question)}</p>
              <p class="text-xs text-slate-300">إجابتك: <strong>${ans.selectedIndex >= 0 ? escapeHtml(ans.options[ans.selectedIndex]) : 'تم التخطي / انتهى الوقت'}</strong></p>
              ${!ans.isCorrect ? `<p class="text-xs text-emerald-300">الصحيحة: <strong>${escapeHtml(ans.options[ans.correctIndex])}</strong></p>` : ''}
              ${ans.explanation ? `<p class="text-xs text-amber-200 bg-amber-500/10 border-r-2 border-amber-400 pr-2.5 py-1.5 rounded-lg leading-relaxed"><strong>التعليل:</strong> ${escapeHtml(ans.explanation)}</p>` : ''}
            </div>
          `).join('')}
        </div>
        <div class="flex flex-wrap items-center justify-center gap-3">
          ${examState.meta && examState.meta.kind === 'live' ? '' : `<button id="btn-retry-exam" class="px-6 py-3 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-sm">إعادة الامتحان</button>`}
          <button id="btn-finish-exam" class="px-6 py-3 rounded-2xl bg-white hover:bg-slate-100 text-slate-900 font-extrabold text-sm">العودة</button>
        </div>
      </div>
    `;
    const _retryBtn = document.getElementById('btn-retry-exam');
    if (_retryBtn) _retryBtn.addEventListener('click', () => { examState.currentIndex = 0; examState.answers = []; examState.finished = false; renderExamQuestion(); });
    document.getElementById('btn-finish-exam').addEventListener('click', closeExamOverlay);
    if (examState.meta && examState.meta.kind === 'live' && !isAdminUser()) {
      const exId = examState.meta.examId;
      const done = storageGet(STORAGE_KEY_LIVE_EXAM_DONE, {});
      done[exId] = { score, total, timeSec, at: Date.now() };
      storageSet(STORAGE_KEY_LIVE_EXAM_DONE, done);
      updateLiveExamHeaderBtn();
      if (getFirebaseUrl()) {
        const uk = nameToKey(currentUser.name);
        cloudPut(`liveExamResults/${exId}/${uk}`, {
          n: currentUser.name, sp: currentUser.spec || '', s: score, t: total, sec: timeSec, at: new Date().toISOString()
        }).then(() => cloudGet(`liveExamResults/${exId}`)).then((allRes) => {
          const box = document.getElementById('final-rank-box');
          if (!box) return;
          const arr = allRes && typeof allRes === 'object' ? Object.entries(allRes).map(([k, v]) => Object.assign({ k }, v)) : [];
          arr.sort((a, b) => (b.s - a.s) || ((a.sec || 99999) - (b.sec || 99999)));
          const myRank = arr.findIndex((x) => x.k === uk) + 1;
          const top3 = arr.slice(0, 3);
          box.innerHTML = myRank > 0 ? `
            <div class="space-y-2">
              <p class="text-base sm:text-lg font-extrabold text-amber-300">ترتيبك في الامتحان الفوري: المركز ${myRank} من ${arr.length}</p>
              <div class="flex flex-wrap justify-center gap-2 text-xs text-slate-200 pt-1">
                ${top3.map((x, i) => `<span class="px-2.5 py-1 rounded-full bg-white/10 border border-white/15">${i + 1 === 1 ? '🥇' : i + 1 === 2 ? '🥈' : '🥉'} ${escapeHtml(x.n)} (${x.s}/${x.t})</span>`).join('')}
              </div>
            </div>` : 'تم حفظ نتيجتك بنجاح!';
        });
      }
    }
    if (examState.meta && examState.meta.kind === 'final' && !isAdminUser()) {
      submitAndFetchLeaderboard(examState.meta.targetId, score, total, timeSec).then((lb) => {
        const box = document.getElementById('final-rank-box');
        if (!box) return;
        if (!lb || !lb.rank) { box.textContent = 'تم حفظ نتيجتك محلياً بنجاح.'; return; }
        box.innerHTML = `
          <div class="space-y-2">
            <p class="text-base sm:text-lg font-extrabold text-amber-300">ترتيبك على المنصة: المركز ${lb.rank} من ${lb.totalParticipants}</p>
            <div class="flex flex-wrap justify-center gap-2 text-xs text-slate-200 pt-1">
              ${lb.top3.map((x, i) => `<span class="px-2.5 py-1 rounded-full bg-white/10 border border-white/15">${i + 1 === 1 ? '🥇' : i + 1 === 2 ? '🥈' : '🥉'} ${escapeHtml(x.n)} (${x.s}/${x.t})</span>`).join('')}
            </div>
          </div>`;
      });
    }
  }

  // ============================================================
  // 8. ADMIN PANEL (Courses Lock, Question Bank, Final Exam, Security, etc.)
  // ============================================================
  function renderAdminView(root) {
    const unread = Sec.getUnreadAlertCount();
    const tabs = [
      { id: 'users', label: 'المستخدمون', icon: 'users' },
      { id: 'security', label: `الأمان والحظر${unread > 0 ? ` (${unread})` : ''}`, icon: 'shield-alert' },
      { id: 'courses', label: 'المقررات والقفل', icon: 'layout-grid' },
      { id: 'specs', label: 'التخصصات الفردي', icon: 'medal' },
      { id: 'chapters', label: 'الفصول والشرح', icon: 'file-edit' },
      { id: 'ch_exams', label: 'امتحانات الفصول', icon: 'timer' },
      { id: 'qbank', label: 'بنك الأسئلة', icon: 'library' },
      { id: 'final_exam', label: 'الامتحان النهائي', icon: 'graduation-cap' },
      { id: 'live_exam', label: 'بث الامتحان', icon: 'radio' },
      { id: 'notifications', label: 'الإشعارات', icon: 'bell' },
      { id: 'leaders', label: 'الأوائل والترتيب', icon: 'trophy' },
      { id: 'settings', label: 'الإعدادات', icon: 'settings' }
    ];

    root.innerHTML = `
      <div class="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6 fade-in">
        <div class="flex flex-wrap items-center justify-between gap-3">
          ${backButtonHtml('الرجوع للصفحة السابقة')}
          <span class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-xs font-extrabold">
            <i data-lucide="shield-check" class="w-4 h-4"></i>
            <span>وضع المشرف العام</span>
          </span>
        </div>

        <div class="rounded-3xl bg-gradient-to-l from-slate-900 to-slate-800 text-white p-6 shadow-xl">
          <h1 class="text-2xl sm:text-3xl font-extrabold">لوحة التحكم الكاملة</h1>
          <p class="text-slate-300 text-sm mt-1">إدارة المقررات وقفلها، بنك الأسئلة، الامتحان النهائي، الفصول، المستخدمين، والحماية.</p>
        </div>

        <div class="flex gap-2 overflow-x-auto pb-1">
          ${tabs.map((t) => `
            <button data-admin-tab="${t.id}" class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition whitespace-nowrap ${navState.adminTab === t.id ? (t.id === 'security' ? 'bg-rose-600 text-white shadow' : 'bg-slate-900 text-white shadow') : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'}">
              <i data-lucide="${t.icon}" class="w-4 h-4"></i>
              <span>${t.label}</span>
            </button>
          `).join('')}
        </div>

        <div id="admin-tab-content"></div>
      </div>
    `;

    attachBackButton(root);
    root.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navState.adminTab = btn.getAttribute('data-admin-tab');
        adminEditor.bankEditId = null;
        adminEditor.finalEditId = null;
        adminEditor.chExamEditId = null;
        if (navState.adminTab === 'security') { Sec.markAllAlertsRead(); updateHeader(); }
        renderAdminView(root);
        try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
      });
    });

    const contentEl = document.getElementById('admin-tab-content');
    if (navState.adminTab === 'users') renderAdminUsersTab(contentEl);
    else if (navState.adminTab === 'security') renderAdminSecurityTab(contentEl);
    else if (navState.adminTab === 'courses') renderAdminCoursesTab(contentEl);
    else if (navState.adminTab === 'specs') renderAdminSpecsTab(contentEl);
    else if (navState.adminTab === 'chapters') renderAdminChaptersTab(contentEl);
    else if (navState.adminTab === 'ch_exams') renderAdminChapterExamsTab(contentEl);
    else if (navState.adminTab === 'qbank') renderAdminQuestionListTab(contentEl, 'questionBank', 'بنك الأسئلة');
    else if (navState.adminTab === 'final_exam') renderAdminQuestionListTab(contentEl, 'finalExam', 'الامتحان النهائي (بدون مؤقت)');
    else if (navState.adminTab === 'live_exam') renderAdminLiveExamTab(contentEl);
    else if (navState.adminTab === 'notifications') renderAdminNotificationsTab(contentEl);
    else if (navState.adminTab === 'leaders') renderAdminLeadersTab(contentEl);
    else if (navState.adminTab === 'settings') renderAdminSettingsTab(contentEl);
  }

  function buildTargetOptionsHtml(selectedType, selectedId) {
    const main = appData.courses.filter((c) => !c.isSpecialGroup).map((c) => `<option value="course:${c.id}" ${selectedType === 'course' && selectedId === c.id ? 'selected' : ''}>مقرر: ${escapeHtml(c.title)}</option>`).join('');
    const sports = appData.individualSports.map((s) => `<option value="sport:${s.id}" ${selectedType === 'sport' && selectedId === s.id ? 'selected' : ''}>تخصص فردي: ${escapeHtml(s.title)}</option>`).join('');
    return `<optgroup label="المقررات الرئيسية">${main}</optgroup><optgroup label="التخصصات الفردي">${sports}</optgroup>`;
  }

  // --- Shared Admin Tab for Question Bank & Final Exam (TF + 4-option MCQ, Add/Edit/Delete unlimited) ---
  function renderAdminQuestionListTab(container, listKey, label) {
    let target = getCurrentTargetObj(adminEditor.targetType, adminEditor.targetId);
    if (!target || target.isSpecialGroup) {
      const fb = appData.courses.find((c) => !c.isSpecialGroup) || appData.individualSports[0];
      if (fb) { adminEditor.targetType = appData.courses.includes(fb) ? 'course' : 'sport'; adminEditor.targetId = fb.id; target = normalizeTarget(fb); }
    }
    const list = target ? target[listKey] : [];
    const editIdKey = listKey === 'questionBank' ? 'bankEditId' : 'finalEditId';
    const editingItem = adminEditor[editIdKey] ? list.find((q) => q.id === adminEditor[editIdKey]) : null;
    const formType = editingItem ? (editingItem.type === 'tf' ? 'tf' : editingItem.type === 'match' ? 'match' : 'mcq') : adminEditor.qTypeAdd;

    container.innerHTML = `
      <div class="space-y-5">
        <div class="floating-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3 flex-1 min-w-[230px]">
            <label class="text-sm font-extrabold text-slate-700 whitespace-nowrap">اختر المقرر:</label>
            <select id="ql-target" class="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-bold text-sm flex-1 max-w-sm">${buildTargetOptionsHtml(adminEditor.targetType, adminEditor.targetId)}</select>
          </div>
          <span class="px-3 py-1.5 rounded-full bg-indigo-100 text-indigo-800 text-xs font-extrabold">${list.length} سؤال في ${escapeHtml(label)}</span>
        </div>

        <!-- Add / Edit Question Form -->
        <form id="ql-form" class="floating-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h3 class="text-base font-extrabold text-slate-900">${editingItem ? 'تعديل السؤال المحدد' : `إضافة سؤال جديد إلى ${escapeHtml(label)}`}</h3>
            <div class="flex items-center gap-2">
              <button type="button" data-qtype="mcq" class="px-3.5 py-1.5 rounded-xl text-xs font-bold border transition ${formType === 'mcq' ? 'bg-sky-600 text-white border-sky-600' : 'bg-white text-slate-600 border-slate-300'}">اختيار من متعدد (4 اختيارات)</button>
              <button type="button" data-qtype="tf" class="px-3.5 py-1.5 rounded-xl text-xs font-bold border transition ${formType === 'tf' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-300'}">صح أم خطأ</button>
              <button type="button" data-qtype="match" class="px-3.5 py-1.5 rounded-xl text-xs font-bold border transition ${formType === 'match' ? 'bg-purple-600 text-white border-purple-600' : 'bg-white text-slate-600 border-slate-300'}">توصيل (أ ↔ ب)</button>
            </div>
          </div>

          <textarea id="ql-text" rows="2" required placeholder="اكتب نص السؤال هنا..." class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold text-sm">${editingItem ? escapeHtml(editingItem.text) : ''}</textarea>

          ${formType === 'match' ? `
            <div class="space-y-2">
              <p class="text-xs font-bold text-purple-700">أدخل كل زوج في سطر منفصل بالشكل: <code>العمود أ => العمود ب</code></p>
              <textarea id="ql-match-pairs" rows="4" required placeholder="المسطح السهمي => يقسم الجسم إلى أيمن وأيسر&#10;المسطح الجبهي => يقسم الجسم إلى أمامي وخلفي&#10;المسطح العرضي => يقسم الجسم إلى علوي وسفلي" class="w-full px-3.5 py-2.5 rounded-xl border border-purple-300 text-sm">${editingItem && editingItem.pairs ? escapeHtml(editingItem.pairs.map((p) => p.left + ' => ' + p.right).join('\n')) : ''}</textarea>
            </div>
          ` : formType === 'tf' ? `
            <div class="flex flex-wrap items-center gap-3">
              <span class="text-sm font-bold text-slate-700">الإجابة الصحيحة:</span>
              <select id="ql-bool" class="px-4 py-2.5 rounded-xl border border-slate-300 bg-white font-bold text-sm">
                <option value="true" ${!editingItem || editingItem.correctBool !== false ? 'selected' : ''}>صح ✓</option>
                <option value="false" ${editingItem && editingItem.correctBool === false ? 'selected' : ''}>خطأ ✗</option>
              </select>
            </div>
          ` : `
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              ${[0, 1, 2, 3].map((i) => `<input id="ql-opt-${i}" required type="text" placeholder="الاختيار (${['أ', 'ب', 'ج', 'د'][i]})" value="${editingItem && editingItem.options ? escapeHtml(editingItem.options[i] || '') : ''}" class="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />`).join('')}
            </div>
            <div class="flex flex-wrap items-center gap-3">
              <span class="text-sm font-bold text-slate-700">الإجابة الصحيحة:</span>
              <select id="ql-correct" class="px-4 py-2.5 rounded-xl border border-slate-300 bg-white font-bold text-sm">
                ${['أ', 'ب', 'ج', 'د'].map((l, i) => `<option value="${i}" ${editingItem && editingItem.correctIndex === i ? 'selected' : ''}>الاختيار (${l})</option>`).join('')}
              </select>
            </div>
          `}

          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">التعليل / التفسير (يظهر للطالب بعد الحل — اختياري)</label>
            <textarea id="ql-explanation" rows="2" placeholder="اكتب سبب صحة أو خطأ الإجابة أو لماذا تم اختيار هذه الإجابة..." class="w-full px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50/50 text-sm">${editingItem && editingItem.explanation ? escapeHtml(editingItem.explanation) : ''}</textarea>
          </div>
          <div class="flex flex-wrap justify-end gap-2 pt-1">
            ${editingItem ? '<button type="button" id="ql-cancel-edit" class="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm">إلغاء التعديل</button>' : ''}
            <button type="submit" class="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow">${editingItem ? 'حفظ التعديل' : 'إضافة السؤال'}</button>
          </div>
        </form>

        <!-- Bulk Import Questions from Word / AI -->
        <div class="floating-card rounded-3xl p-5 sm:p-6 space-y-3 border border-indigo-200 bg-indigo-50/30">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 class="font-extrabold text-slate-900 flex items-center gap-2"><i data-lucide="file-text" class="w-4 h-4 text-indigo-600"></i> إضافة الأسئلة دفعة واحدة (من الذكاء الاصطناعي أو Word)</h4>
              <p class="text-xs text-slate-600 mt-0.5">الصق أي عدد من الأسئلة مفصولة بسطر فارغ أو <code>---</code>.</p>
            </div>
            <button type="button" id="ql-bulk-sample" class="px-3 py-1.5 rounded-xl bg-white border border-indigo-200 text-indigo-700 text-xs font-bold">إدراج نموذج للتجربة</button>
          </div>
          <textarea id="ql-bulk-text" rows="5" placeholder="السؤال: ما المستوى الذي يقسم الجسم إلى أيمن وأيسر؟&#10;أ) الجبهي&#10;ب) السهمي&#10;ج) العرضي&#10;د) المائل&#10;الإجابة: ب&#10;التعليل: لأنه يمر عمودياً من الأمام للخلف.&#10;---&#10;السؤال: روافع النوع الثالث هي الأكثر شيوعاً في جسم الإنسان.&#10;الإجابة: صح&#10;التعليل: لأنها توفر سرعة ومدى حركي أكبر." class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm leading-relaxed"></textarea>
          <div class="flex justify-end">
            <button type="button" id="ql-bulk-add" class="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm shadow">استيراد وإضافة جميع الأسئلة</button>
          </div>
        </div>

        <!-- Existing Questions List with Search + Bulk Select & Delete -->
        <div class="floating-card rounded-3xl p-5 sm:p-6 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h4 class="font-extrabold text-slate-900">الأسئلة الحالية (${list.length})</h4>
            <div class="flex flex-wrap items-center gap-2">
              <input id="ql-search-input" type="search" placeholder="بحث في الأسئلة..." class="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold" />
              <label class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer">
                <input id="ql-select-all" type="checkbox" class="w-4 h-4 rounded" />
                <span>تحديد الكل</span>
              </label>
              <button type="button" id="ql-delete-selected" disabled class="px-3.5 py-1.5 rounded-xl bg-rose-600 disabled:opacity-40 text-white text-xs font-bold">حذف المحدد (<span id="ql-sel-count">0</span>)</button>
            </div>
          </div>
          ${list.length === 0 ? '<p class="text-center text-slate-400 py-6 text-sm">لا توجد أسئلة مضافة بعد.</p>' : list.map((q, idx) => `
            <div data-ql-card="${q.id}" class="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2">
              <div class="flex items-start justify-between gap-3">
                <div class="flex items-start gap-2.5 flex-1">
                  <input type="checkbox" data-ql-check="${q.id}" class="w-4 h-4 mt-1 rounded shrink-0" />
                  <p class="font-bold text-slate-900 text-sm sm:text-base flex-1">
                    <span class="px-2 py-0.5 ml-2 rounded-lg text-[10px] font-extrabold ${q.type === 'tf' ? 'bg-indigo-100 text-indigo-800' : q.type === 'match' ? 'bg-purple-100 text-purple-800' : 'bg-sky-100 text-sky-800'}">${q.type === 'tf' ? 'صح / خطأ' : q.type === 'match' ? 'توصيل' : 'اختياري'}</span>
                    ${idx + 1}. ${escapeHtml(q.text)}
                  </p>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <button data-ql-edit="${q.id}" class="px-3 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-xs">تعديل</button>
                  <button data-ql-del="${q.id}" class="px-3 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs">حذف</button>
                </div>
              </div>
              ${q.type === 'match'
                ? `<div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">${(q.pairs || []).map((p) => `<div class="px-2.5 py-1.5 rounded-lg border border-purple-200 bg-purple-50 text-purple-900 font-bold">${escapeHtml(p.left)} ← ${escapeHtml(p.right)}</div>`).join('')}</div>`
                : q.type === 'tf'
                  ? `<p class="text-xs font-extrabold ${q.correctBool ? 'text-emerald-700' : 'text-rose-700'}">الإجابة: ${q.correctBool ? 'صح ✓' : 'خطأ ✗'}</p>`
                  : `<div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">${(q.options || []).map((o, oi) => `<div class="px-2.5 py-1.5 rounded-lg border ${oi === q.correctIndex ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-bold' : 'bg-white border-slate-200 text-slate-600'}">${['أ', 'ب', 'ج', 'د'][oi]} - ${escapeHtml(o)}</div>`).join('')}</div>`}
              ${q.explanation ? `<p class="text-xs text-amber-900 bg-amber-50 border-r-2 border-amber-400 px-2.5 py-1.5 rounded-lg"><strong>التعليل:</strong> ${escapeHtml(q.explanation)}</p>` : ''}
            </div>
          `).join('')}
        </div>
      </div>
    `;

    document.getElementById('ql-target').addEventListener('change', (e) => {
      const [t, id] = e.target.value.split(':');
      adminEditor.targetType = t; adminEditor.targetId = id; adminEditor[editIdKey] = null;
      renderAdminQuestionListTab(container, listKey, label);
      try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
    });

    container.querySelectorAll('[data-qtype]').forEach((btn) => {
      btn.addEventListener('click', () => {
        adminEditor.qTypeAdd = btn.getAttribute('data-qtype');
        adminEditor[editIdKey] = null;
        renderAdminQuestionListTab(container, listKey, label);
        try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
      });
    });

    const cancelBtn = document.getElementById('ql-cancel-edit');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        adminEditor[editIdKey] = null;
        renderAdminQuestionListTab(container, listKey, label);
      });
    }

    document.getElementById('ql-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const text = document.getElementById('ql-text').value.trim();
      if (!text) return;
      const explanation = (document.getElementById('ql-explanation')?.value || '').trim();
      let newObj;
      if (formType === 'match') {
        const rawPairs = (document.getElementById('ql-match-pairs')?.value || '').split(/\r?\n/);
        const pairs = rawPairs.map((l) => l.trim()).filter(Boolean).map((l) => {
          const m = l.match(/^(.+?)\s*(?:=>|->|←|↔|::|\|)\s*(.+)$/);
          return m ? { left: m[1].trim(), right: m[2].trim() } : null;
        }).filter(Boolean);
        if (pairs.length < 2) { showToast('أضف زوجين على الأقل بالشكل: أ => ب', 'warning'); return; }
        newObj = { id: editingItem ? editingItem.id : generateId('q'), type: 'match', text, pairs, explanation };
      } else newObj = formType === 'tf'
        ? { id: editingItem ? editingItem.id : generateId('q'), type: 'tf', text, correctBool: document.getElementById('ql-bool').value === 'true', explanation }
        : {
            id: editingItem ? editingItem.id : generateId('q'),
            type: 'mcq',
            text,
            options: [0, 1, 2, 3].map((i) => document.getElementById(`ql-opt-${i}`).value.trim()),
            correctIndex: parseInt(document.getElementById('ql-correct').value, 10),
            explanation
          };

      if (editingItem) {
        const idx = target[listKey].findIndex((q) => q.id === editingItem.id);
        if (idx >= 0) target[listKey][idx] = newObj;
        adminEditor[editIdKey] = null;
        showToast('تم حفظ تعديل السؤال', 'success');
      } else {
        target[listKey].push(newObj);
        showToast('تم إضافة السؤال بنجاح', 'success');
      }
      saveData();
      renderAdminQuestionListTab(container, listKey, label);
      try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
    });

    container.querySelectorAll('[data-ql-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        adminEditor[editIdKey] = btn.getAttribute('data-ql-edit');
        renderAdminQuestionListTab(container, listKey, label);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    container.querySelectorAll('[data-ql-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qId = btn.getAttribute('data-ql-del');
        target[listKey] = target[listKey].filter((q) => q.id !== qId);
        if (adminEditor[editIdKey] === qId) adminEditor[editIdKey] = null;
        saveData();
        showToast('تم حذف السؤال', 'info');
        renderAdminQuestionListTab(container, listKey, label);
      });
    });

    // Bulk Select, Delete Selected & Live Search inside Admin Question List
    const selAllCb = document.getElementById('ql-select-all');
    const delSelBtn = document.getElementById('ql-delete-selected');
    const selCountEl = document.getElementById('ql-sel-count');
    const qlSearchEl = document.getElementById('ql-search-input');
    const updateSelState = () => {
      const checked = Array.from(container.querySelectorAll('[data-ql-check]:checked'));
      if (selCountEl) selCountEl.textContent = String(checked.length);
      if (delSelBtn) delSelBtn.disabled = checked.length === 0;
    };
    container.querySelectorAll('[data-ql-check]').forEach((cb) => cb.addEventListener('change', updateSelState));
    if (selAllCb) selAllCb.addEventListener('change', () => {
      container.querySelectorAll('[data-ql-check]').forEach((cb) => {
        const card = cb.closest('[data-ql-card]');
        if (!card || !card.classList.contains('hidden')) cb.checked = selAllCb.checked;
      });
      updateSelState();
    });
    if (delSelBtn) delSelBtn.addEventListener('click', async () => {
      const ids = new Set(Array.from(container.querySelectorAll('[data-ql-check]:checked')).map((c) => c.getAttribute('data-ql-check')));
      if (!ids.size) return;
      const ok = await confirmDialog('حذف الأسئلة المحددة', `هل تريد حذف ${ids.size} سؤال نهائياً؟`, 'حذف المحدد', true);
      if (!ok) return;
      target[listKey] = target[listKey].filter((q) => !ids.has(q.id));
      saveData();
      showToast(`تم حذف ${ids.size} سؤال بنجاح`, 'success');
      renderAdminQuestionListTab(container, listKey, label);
    });
    if (qlSearchEl) qlSearchEl.addEventListener('input', () => {
      const val = qlSearchEl.value.trim();
      list.forEach((q) => {
        const card = container.querySelector(`[data-ql-card="${q.id}"]`);
        if (card) card.classList.toggle('hidden', !!val && !questionMatchesQuery(q, val));
      });
    });

    const qlSampleBtn = document.getElementById('ql-bulk-sample');
    if (qlSampleBtn) qlSampleBtn.addEventListener('click', () => {
      document.getElementById('ql-bulk-text').value =
`السؤال: أي نوع من الروافع يوفر سرعة ومدى حركي أكبر؟
أ) النوع الأول
ب) النوع الثاني
ج) النوع الثالث
د) النوع الرابع
الإجابة: ج
التعليل: لأن القوة العضلية تقع بالقرب من نقطة الارتكاز.
---
السؤال: يقسم المستوى السهمي الجسم إلى نصفين أيمن وأيسر.
الإجابة: صح
التعليل: لأنه مستوى عمودي يمر من الأمام إلى الخلف.`;
    });

    const qlBulkBtn = document.getElementById('ql-bulk-add');
    if (qlBulkBtn) qlBulkBtn.addEventListener('click', () => {
      const raw = document.getElementById('ql-bulk-text').value;
      const items = parseBulkQuestions(raw);
      if (items.length === 0) {
        showToast('لم يتم التعرف على أسئلة صالحة. تأكد من كتابة (الإجابة:) والاختيارات.', 'warning');
        return;
      }
      target[listKey].push(...items);
      saveData();
      const tfC = items.filter((q) => q.type === 'tf').length; const mcqC = items.length - tfC; showToast(`تم استيراد ${items.length} سؤال (${tfC} صح/خطأ + ${mcqC} اختياري) مع التعليل!`, 'success');
      renderAdminQuestionListTab(container, listKey, label);
      try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
    });
  }

  // --- Admin Chapter Exams Tab (Add / Edit / Delete + Explanation for any Chapter Exam) ---
  function renderAdminChapterExamsTab(container) {
    let target = getCurrentTargetObj(adminEditor.targetType, adminEditor.targetId);
    if (!target || target.isSpecialGroup) {
      const fb = appData.courses.find((c) => !c.isSpecialGroup) || appData.individualSports[0];
      if (fb) { adminEditor.targetType = appData.courses.includes(fb) ? 'course' : 'sport'; adminEditor.targetId = fb.id; target = normalizeTarget(fb); }
    }
    const chapters = target ? (target.chapters || []) : [];
    if (chapters.length > 0 && !chapters.some((c) => c.id === adminEditor.chapterId)) adminEditor.chapterId = chapters[0].id;
    const activeChapter = chapters.find((c) => c.id === adminEditor.chapterId) || null;
    if (activeChapter && !Array.isArray(activeChapter.questions)) activeChapter.questions = [];
    const list = activeChapter ? activeChapter.questions : [];
    const editingItem = adminEditor.chExamEditId ? list.find((q) => q.id === adminEditor.chExamEditId) : null;
    const formType = editingItem ? (editingItem.type === 'tf' ? 'tf' : 'mcq') : adminEditor.qTypeAdd;

    container.innerHTML = `
      <div class="space-y-5">
        <div class="floating-card rounded-2xl p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">اختر المقرر أو التخصص الفردي:</label>
            <select id="ce-target" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-bold text-sm">${buildTargetOptionsHtml(adminEditor.targetType, adminEditor.targetId)}</select>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">اختر الفصل:</label>
            <select id="ce-chapter" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-bold text-sm">
              ${chapters.map((ch) => `<option value="${ch.id}" ${activeChapter && activeChapter.id === ch.id ? 'selected' : ''}>${escapeHtml(ch.title)} (${(ch.questions || []).length} أسئلة)</option>`).join('') || '<option value="">لا توجد فصول</option>'}
            </select>
          </div>
        </div>

        ${!activeChapter ? '<div class="floating-card rounded-3xl p-8 text-center text-slate-400 font-bold">أضف فصلاً أولاً من تبويب «الفصول والشرح» لتتمكن من تعديل امتحانه.</div>' : `
          <form id="ce-form" class="floating-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <h3 class="text-base font-extrabold text-slate-900">${editingItem ? 'تعديل سؤال في امتحان الفصل' : `إضافة سؤال جديد لامتحان: ${escapeHtml(activeChapter.title)}`}</h3>
              <div class="flex items-center gap-2">
                <button type="button" data-ce-qtype="mcq" class="px-3.5 py-1.5 rounded-xl text-xs font-bold border transition ${formType === 'mcq' ? 'bg-sky-600 text-white border-sky-600' : 'bg-white text-slate-600 border-slate-300'}">اختيار من متعدد</button>
                <button type="button" data-ce-qtype="tf" class="px-3.5 py-1.5 rounded-xl text-xs font-bold border transition ${formType === 'tf' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-300'}">صح أم خطأ</button>
              </div>
            </div>

            <textarea id="ce-text" rows="2" required placeholder="اكتب نص السؤال هنا..." class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold text-sm">${editingItem ? escapeHtml(editingItem.text) : ''}</textarea>

            ${formType === 'tf' ? `
              <div class="flex flex-wrap items-center gap-3">
                <span class="text-sm font-bold text-slate-700">الإجابة الصحيحة:</span>
                <select id="ce-bool" class="px-4 py-2.5 rounded-xl border border-slate-300 bg-white font-bold text-sm">
                  <option value="true" ${!editingItem || editingItem.correctBool !== false ? 'selected' : ''}>صح ✓</option>
                  <option value="false" ${editingItem && editingItem.correctBool === false ? 'selected' : ''}>خطأ ✗</option>
                </select>
              </div>
            ` : `
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                ${[0, 1, 2, 3].map((i) => `<input id="ce-opt-${i}" required type="text" placeholder="الاختيار (${['أ', 'ب', 'ج', 'د'][i]})" value="${editingItem && editingItem.options ? escapeHtml(editingItem.options[i] || '') : ''}" class="px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />`).join('')}
              </div>
              <div class="flex flex-wrap items-center gap-3">
                <span class="text-sm font-bold text-slate-700">الإجابة الصحيحة:</span>
                <select id="ce-correct" class="px-4 py-2.5 rounded-xl border border-slate-300 bg-white font-bold text-sm">
                  ${['أ', 'ب', 'ج', 'د'].map((l, i) => `<option value="${i}" ${editingItem && editingItem.correctIndex === i ? 'selected' : ''}>الاختيار (${l})</option>`).join('')}
                </select>
              </div>
            `}

            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">التعليل / التفسير (يظهر للطالب بعد الحل — اختياري)</label>
              <textarea id="ce-explanation" rows="2" placeholder="اكتب سبب صحة أو خطأ الإجابة..." class="w-full px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50/50 text-sm">${editingItem && editingItem.explanation ? escapeHtml(editingItem.explanation) : ''}</textarea>
            </div>

            <div class="flex flex-wrap justify-end gap-2">
              ${editingItem ? '<button type="button" id="ce-cancel-edit" class="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-sm">إلغاء</button>' : ''}
              <button type="submit" class="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow">${editingItem ? 'حفظ التعديل' : 'إضافة السؤال'}</button>
            </div>
          </form>

          <div class="floating-card rounded-3xl p-5 sm:p-6 space-y-3">
            <div class="rounded-2xl p-4 space-y-3 border border-indigo-200 bg-indigo-50/40 mb-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h4 class="font-extrabold text-slate-900 text-sm flex items-center gap-1.5"><i data-lucide="file-text" class="w-4 h-4 text-indigo-600"></i> إضافة أسئلة امتحان الفصل دفعة واحدة (Word / ذكاء اصطناعي)</h4>
                <button type="button" id="ce-bulk-sample" class="px-3 py-1 rounded-lg bg-white border border-indigo-200 text-indigo-700 text-xs font-bold">نموذج جاهز</button>
              </div>
              <textarea id="ce-bulk-text" rows="4" placeholder="الصق الأسئلة هنا مفصولة بـ --- مع (الإجابة:) و(التعليل:)..." class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"></textarea>
              <div class="flex justify-end">
                <button type="button" id="ce-bulk-add" class="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs sm:text-sm shadow">استيراد وإضافة جميع الأسئلة للفصل</button>
              </div>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h4 class="font-extrabold text-slate-900">أسئلة امتحان الفصل الحالية (${list.length})</h4>
              ${list.length > 0 ? `
                <div class="flex flex-wrap items-center gap-2">
                  <label class="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 cursor-pointer px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200">
                    <input id="ce-sel-all" type="checkbox" class="w-4 h-4 rounded" ${(adminEditor.chExamSelected || []).length === list.length && list.length > 0 ? 'checked' : ''} />
                    <span>تحديد الكل</span>
                  </label>
                  <button type="button" id="ce-del-selected" class="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs ${(adminEditor.chExamSelected || []).length === 0 ? 'opacity-50 pointer-events-none' : ''}">حذف المحدد (${(adminEditor.chExamSelected || []).length})</button>
                </div>
              ` : ''}
            </div>
            ${list.length === 0 ? '<p class="text-center text-slate-400 py-6 text-sm">لا توجد أسئلة مضافة لهذا الفصل بعد.</p>' : list.map((q, idx) => `
              <div class="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div class="flex items-start justify-between gap-3">
                  <div class="flex items-start gap-2.5 flex-1">
                    <input type="checkbox" data-ce-sel="${q.id}" class="mt-1 w-4 h-4 rounded shrink-0 cursor-pointer" ${(adminEditor.chExamSelected || []).includes(q.id) ? 'checked' : ''} />
                    <p class="font-bold text-slate-900 text-sm sm:text-base flex-1">
                      <span class="px-2 py-0.5 ml-2 rounded-lg text-[10px] font-extrabold ${q.type === 'tf' ? 'bg-indigo-100 text-indigo-800' : (q.type === 'match' ? 'bg-purple-100 text-purple-800' : 'bg-sky-100 text-sky-800')}">${q.type === 'tf' ? 'صح / خطأ' : (q.type === 'match' ? 'توصيل' : 'اختياري')}</span>
                      ${idx + 1}. ${escapeHtml(q.text)}
                    </p>
                  </div>
                  <div class="flex items-center gap-1.5 shrink-0">
                    <button data-ce-edit="${q.id}" class="px-3 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-xs">تعديل</button>
                    <button data-ce-del="${q.id}" class="px-3 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs">حذف</button>
                  </div>
                </div>
                ${q.type === 'tf'
                  ? `<p class="text-xs font-extrabold ${q.correctBool ? 'text-emerald-700' : 'text-rose-700'}">الإجابة: ${q.correctBool ? 'صح ✓' : 'خطأ ✗'}</p>`
                  : `<div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">${(q.options || []).map((o, oi) => `<div class="px-2.5 py-1.5 rounded-lg border ${oi === q.correctIndex ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-bold' : 'bg-white border-slate-200 text-slate-600'}">${['أ', 'ب', 'ج', 'د'][oi]} - ${escapeHtml(o)}</div>`).join('')}</div>`}
                ${q.explanation ? `<p class="text-xs text-amber-900 bg-amber-50 border-r-2 border-amber-400 px-2.5 py-1.5 rounded-lg"><strong>التعليل:</strong> ${escapeHtml(q.explanation)}</p>` : ''}
              </div>
            `).join('')}
          </div>
        `}
      </div>
    `;

    document.getElementById('ce-target').addEventListener('change', (e) => {
      const [t, id] = e.target.value.split(':');
      adminEditor.targetType = t; adminEditor.targetId = id; adminEditor.chapterId = null; adminEditor.chExamEditId = null;
      renderAdminChapterExamsTab(container);
    });
    document.getElementById('ce-chapter').addEventListener('change', (e) => {
      adminEditor.chapterId = e.target.value; adminEditor.chExamEditId = null;
      renderAdminChapterExamsTab(container);
    });
    container.querySelectorAll('[data-ce-qtype]').forEach((btn) => btn.addEventListener('click', () => {
      adminEditor.qTypeAdd = btn.getAttribute('data-ce-qtype'); adminEditor.chExamEditId = null;
      renderAdminChapterExamsTab(container);
    }));
    const ceCancel = document.getElementById('ce-cancel-edit');
    if (ceCancel) ceCancel.addEventListener('click', () => { adminEditor.chExamEditId = null; renderAdminChapterExamsTab(container); });

    const ceForm = document.getElementById('ce-form');
    if (ceForm && activeChapter) {
      ceForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = document.getElementById('ce-text').value.trim();
        const explanation = (document.getElementById('ce-explanation')?.value || '').trim();
        if (!text) return;
        const newObj = formType === 'tf'
          ? { id: editingItem ? editingItem.id : generateId('q'), type: 'tf', text, correctBool: document.getElementById('ce-bool').value === 'true', explanation }
          : {
              id: editingItem ? editingItem.id : generateId('q'),
              type: 'mcq',
              text,
              options: [0, 1, 2, 3].map((i) => document.getElementById(`ce-opt-${i}`).value.trim()),
              correctIndex: parseInt(document.getElementById('ce-correct').value, 10),
              explanation
            };
        if (editingItem) {
          const idx = activeChapter.questions.findIndex((q) => q.id === editingItem.id);
          if (idx >= 0) activeChapter.questions[idx] = newObj;
          adminEditor.chExamEditId = null;
          showToast('تم تعديل سؤال الفصل', 'success');
        } else {
          activeChapter.questions.push(newObj);
          showToast('تم إضافة السؤال لامتحان الفصل', 'success');
        }
        saveData();
        renderAdminChapterExamsTab(container);
      });
    }

    container.querySelectorAll('[data-ce-edit]').forEach((btn) => btn.addEventListener('click', () => {
      adminEditor.chExamEditId = btn.getAttribute('data-ce-edit');
      renderAdminChapterExamsTab(container);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
    const ceSelAll = document.getElementById('ce-sel-all');
    if (ceSelAll && activeChapter) {
      ceSelAll.addEventListener('change', () => {
        adminEditor.chExamSelected = ceSelAll.checked ? activeChapter.questions.map((q) => q.id) : [];
        renderAdminChapterExamsTab(container);
      });
    }
    container.querySelectorAll('[data-ce-sel]').forEach((cb) => cb.addEventListener('change', () => {
      const qId = cb.getAttribute('data-ce-sel');
      if (!Array.isArray(adminEditor.chExamSelected)) adminEditor.chExamSelected = [];
      if (cb.checked) { if (!adminEditor.chExamSelected.includes(qId)) adminEditor.chExamSelected.push(qId); }
      else { adminEditor.chExamSelected = adminEditor.chExamSelected.filter((x) => x !== qId); }
      renderAdminChapterExamsTab(container);
    }));
    const ceDelSel = document.getElementById('ce-del-selected');
    if (ceDelSel && activeChapter) {
      ceDelSel.addEventListener('click', async () => {
        const ids = adminEditor.chExamSelected || [];
        if (ids.length === 0) return;
        const ok = await confirmDialog('حذف الأسئلة المحددة', `هل تريد حذف ${ids.length} سؤالاً محدداً من امتحان الفصل؟`, 'حذف الكل', true);
        if (!ok) return;
        const idSet = new Set(ids);
        activeChapter.questions = activeChapter.questions.filter((q) => !idSet.has(q.id));
        adminEditor.chExamSelected = [];
        saveData();
        showToast(`تم حذف ${ids.length} سؤالاً بنجاح`, 'success');
        renderAdminChapterExamsTab(container);
      });
    }
    container.querySelectorAll('[data-ce-del]').forEach((btn) => btn.addEventListener('click', () => {
      const qId = btn.getAttribute('data-ce-del');
      activeChapter.questions = activeChapter.questions.filter((q) => q.id !== qId);
      adminEditor.chExamSelected = (adminEditor.chExamSelected || []).filter((x) => x !== qId);
      if (adminEditor.chExamEditId === qId) adminEditor.chExamEditId = null;
      saveData();
      showToast('تم حذف السؤال من الفصل', 'info');
      renderAdminChapterExamsTab(container);
    }));

    const ceSampleBtn = document.getElementById('ce-bulk-sample');
    if (ceSampleBtn) ceSampleBtn.addEventListener('click', () => {
      document.getElementById('ce-bulk-text').value =
`السؤال: يهدف الإحماء قبل التدريب إلى:
أ) إنهاء الحصة
ب) تهيئة الأجهزة الحيوية
ج) زيادة الإصابات
د) النوم
الإجابة: ب
التعليل: لرفع درجة حرارة العضلات وتجهيز الجهاز الدوري والتنفسي للمجهود.
---
السؤال: ينخفض معدل ضربات القلب وقت الراحة مع تدريب التحمل المنتظم.
الإجابة: صح
التعليل: بسبب زيادة كفاءة عضلة القلب وحجم الضربة.`;
    });

    const ceBulkBtn = document.getElementById('ce-bulk-add');
    if (ceBulkBtn && activeChapter) ceBulkBtn.addEventListener('click', () => {
      const items = parseBulkQuestions(document.getElementById('ce-bulk-text').value);
      if (items.length === 0) {
        showToast('لم يتم التعرف على أسئلة صالحة. تأكد من تنسيق النص.', 'warning');
        return;
      }
      activeChapter.questions.push(...items);
      saveData();
      const tfC = items.filter((q) => q.type === 'tf').length; const mcqC = items.length - tfC; showToast(`تم استيراد ${items.length} سؤال للفصل (${tfC} صح/خطأ + ${mcqC} اختياري) مع التعليل!`, 'success');
      renderAdminChapterExamsTab(container);
      try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
    });
  }

  // --- Admin Security & IP Block/Unblock Tab ---
  function renderAdminSecurityTab(container) {
    const alerts = Sec.getAlerts();
    const blocked = Sec.getBlockedIps();
    container.innerHTML = `
      <div class="space-y-5">
        ${!getFirebaseUrl() ? `
          <div class="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="flex items-start gap-2.5">
              <i data-lucide="database" class="w-5 h-5 text-amber-600 shrink-0 mt-0.5"></i>
              <div>
                <p class="font-extrabold">تنبيه: الموقع يعمل الآن في الوضع المحلي (Local Only)</p>
                <p class="text-xs text-amber-800 mt-0.5">لرؤية الطلاب المتواجدين من أجهزة أخرى وتطبيق قفل المقررات فوراً عند الجميع، اربط رابط <strong>Firebase Realtime Database</strong> المجاني من تبويب «الإعدادات».</p>
              </div>
            </div>
            <button id="btn-go-fb-settings" class="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs shrink-0">ربط قاعدة البيانات</button>
          </div>
        ` : `
          <div class="p-3.5 rounded-2xl ${cloudConnected ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'} border text-xs font-bold flex items-center justify-between gap-2">
            <span>${cloudConnected ? '🟢 متصل بقاعدة البيانات المباشرة — يظهر هنا كل الطلاب النشطين وتُقفل المقررات عند الجميع فوراً.' : `🔴 تعذر الاتصال بقاعدة البيانات (${escapeHtml(lastCloudError)})`}</span>
          </div>
        `}
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div class="floating-card rounded-2xl p-5 flex items-center gap-4">
            <div class="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center"><i data-lucide="shield-alert" class="w-6 h-6"></i></div>
            <div><p class="text-xs font-bold text-slate-500">محاولات الاختراق</p><p class="text-2xl font-extrabold text-rose-600">${alerts.length}</p></div>
          </div>
          <div class="floating-card rounded-2xl p-5 flex items-center gap-4">
            <div class="w-12 h-12 rounded-2xl bg-slate-900 text-amber-300 flex items-center justify-center"><i data-lucide="shield-ban" class="w-6 h-6"></i></div>
            <div><p class="text-xs font-bold text-slate-500">IP المحظورة</p><p class="text-2xl font-extrabold text-slate-900">${blocked.length}</p></div>
          </div>
          <div class="floating-card rounded-2xl p-5 flex items-center gap-4">
            <div class="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center"><i data-lucide="lock" class="w-6 h-6"></i></div>
            <div><p class="text-xs font-bold text-slate-500">التشفير</p><p class="text-sm font-extrabold text-emerald-700">SHA-256 مفعّل</p></div>
          </div>
        </div>
        <form id="form-manual-block" class="floating-card rounded-2xl p-5 flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
          <div class="flex-1"><label class="block text-xs font-bold text-slate-600 mb-1">حظر عنوان IP يدوياً</label><input id="manual-block-ip" type="text" dir="ltr" required placeholder="مثال: 192.168.1.55" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono" /></div>
          <div class="flex-1"><label class="block text-xs font-bold text-slate-600 mb-1">السبب</label><input id="manual-block-reason" type="text" placeholder="نشاط مشبوه" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" /></div>
          <button type="submit" class="px-5 py-2.5 rounded-xl bg-rose-600 text-white font-bold text-sm shrink-0">حظر</button>
        </form>
        <div class="floating-card rounded-3xl overflow-hidden">
          <div class="p-5 border-b border-slate-100"><h3 class="text-lg font-extrabold text-slate-900">عناوين IP المحظورة (${blocked.length})</h3></div>
          <div class="overflow-x-auto">
            <table class="w-full text-right text-sm">
              <thead class="bg-slate-50 text-slate-600 text-xs font-extrabold"><tr><th class="p-3.5">IP</th><th class="p-3.5">السبب</th><th class="p-3.5">الوقت</th><th class="p-3.5">إجراء</th></tr></thead>
              <tbody>
                ${blocked.length === 0 ? '<tr><td colspan="4" class="p-6 text-center text-slate-400">لا توجد عناوين محظورة.</td></tr>' : blocked.map((b) => `
                  <tr class="border-b border-slate-100">
                    <td class="p-3.5 font-mono font-bold text-rose-700" dir="ltr">${escapeHtml(b.ip)}</td>
                    <td class="p-3.5">${escapeHtml(b.reason)}</td>
                    <td class="p-3.5 text-xs text-slate-500">${escapeHtml(formatDate(b.blockedAt))}</td>
                    <td class="p-3.5"><button data-unblock-ip="${escapeHtml(b.ip)}" class="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white font-bold text-xs">إلغاء الحظر</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
        <div class="floating-card rounded-3xl overflow-hidden">
          <div class="p-5 border-b border-slate-100 flex items-center justify-between"><h3 class="text-lg font-extrabold text-slate-900">سجل التنبيهات (${alerts.length})</h3><button id="btn-clear-alerts" class="px-3.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs">مسح السجل</button></div>
          <div class="overflow-x-auto">
            <table class="w-full text-right text-sm">
              <thead class="bg-slate-50 text-slate-600 text-xs font-extrabold"><tr><th class="p-3.5">النوع</th><th class="p-3.5">IP</th><th class="p-3.5">المحاولة</th><th class="p-3.5">الإجراء</th></tr></thead>
              <tbody>
                ${alerts.length === 0 ? '<tr><td colspan="4" class="p-6 text-center text-slate-400">لا توجد تنبيهات.</td></tr>' : alerts.map((a) => `
                  <tr class="border-b border-slate-100">
                    <td class="p-3.5 font-bold text-rose-700">${escapeHtml(a.type)}</td>
                    <td class="p-3.5 font-mono text-xs" dir="ltr">${escapeHtml(a.ip)}</td>
                    <td class="p-3.5 text-xs font-mono text-slate-500 max-w-[200px] truncate" dir="ltr">${escapeHtml(a.payload)}</td>
                    <td class="p-3.5 text-xs font-bold text-emerald-700">${escapeHtml(a.actionTaken)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    document.getElementById('form-manual-block').addEventListener('submit', (e) => { e.preventDefault(); const ip = document.getElementById('manual-block-ip').value.trim(); if (!ip) return; cloudBlockIp(ip, document.getElementById('manual-block-reason').value.trim() || 'حظر يدوي').then(() => { showToast(`تم حظر ${ip} فوراً`, 'warning'); renderAdminSecurityTab(container); }); try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {} });
    container.querySelectorAll('[data-unblock-ip]').forEach((btn) => btn.addEventListener('click', () => { cloudUnblockIp(btn.getAttribute('data-unblock-ip')).then(() => { showToast('تم إلغاء الحظر فوراً', 'success'); renderAdminSecurityTab(container); }); try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {} }));
    document.getElementById('btn-clear-alerts').addEventListener('click', () => { Sec.clearAlerts(); renderAdminSecurityTab(container); try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {} });
  }

  // --- Admin Users Tab ---
  function renderAdminUsersTab(container) {
    const visibleUsers = usersList.filter((u) => u && !u.isAdmin);
    const activeNow = visibleUsers.filter((u) => u.active).length;
    const allAccounts = Object.values(accountsMap || {}).sort((a, b) => String(b.lastLogin || '').localeCompare(String(a.lastLogin || '')));

    container.innerHTML = `
      <div class="space-y-5">
        ${!getFirebaseUrl() ? `
          <div class="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="flex items-start gap-2.5">
              <i data-lucide="database" class="w-5 h-5 text-amber-600 shrink-0 mt-0.5"></i>
              <div>
                <p class="font-extrabold">تنبيه: الموقع يعمل الآن في الوضع المحلي</p>
                <p class="text-xs text-amber-800 mt-0.5">اربط رابط Firebase Realtime Database من تبويب «الإعدادات» لرؤية جميع الطلاب والحسابات.</p>
              </div>
            </div>
            <button id="btn-go-fb-settings" class="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs shrink-0">ربط قاعدة البيانات</button>
          </div>
        ` : `
          <div class="p-3.5 rounded-2xl ${cloudConnected ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'} border text-xs font-bold flex items-center justify-between gap-2">
            <span>${cloudConnected ? '🟢 متصل بقاعدة البيانات المباشرة (وضع استهلاك منخفض جداً).' : `🔴 تعذر الاتصال بقاعدة البيانات (${escapeHtml(lastCloudError)})`}</span>
          </div>
        `}

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div class="floating-card rounded-2xl p-5 flex items-center gap-4"><div class="w-12 h-12 rounded-2xl bg-sky-100 text-sky-600 flex items-center justify-center"><i data-lucide="users" class="w-6 h-6"></i></div><div><p class="text-xs font-bold text-slate-500">الحسابات المسجلة</p><p class="text-2xl font-extrabold">${allAccounts.length}</p></div></div>
          <div class="floating-card rounded-2xl p-5 flex items-center gap-4"><div class="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center"><i data-lucide="radio" class="w-6 h-6"></i></div><div><p class="text-xs font-bold text-slate-500">النشطون حالياً</p><p class="text-2xl font-extrabold text-emerald-600">${activeNow}</p></div></div>
          <div class="floating-card rounded-2xl p-5 flex items-center gap-4"><div class="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center"><i data-lucide="lock" class="w-6 h-6"></i></div><div><p class="text-xs font-bold text-slate-500">المقررات المغلقة</p><p class="text-2xl font-extrabold text-rose-600">${appData.courses.filter((c) => c.locked).length + appData.individualSports.filter((s) => s.locked).length}</p></div></div>
        </div>

        <!-- Sub-tabs: Active Users Log vs All Registered Accounts -->
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex gap-2">
            <button data-usr-sub="active" class="px-4 py-2 rounded-xl text-sm font-bold transition ${usersSubTab === 'active' ? 'bg-slate-900 text-white shadow' : 'bg-white text-slate-600 border border-slate-200'}">سجل المستخدمين (${visibleUsers.length})</button>
            <button data-usr-sub="accounts" class="px-4 py-2 rounded-xl text-sm font-bold transition ${usersSubTab === 'accounts' ? 'bg-indigo-600 text-white shadow' : 'bg-white text-slate-600 border border-slate-200'}">الحسابات وكلمات السر (${allAccounts.length})</button>
          </div>
          <button id="btn-refresh-users" class="px-4 py-2 rounded-xl bg-sky-100 hover:bg-sky-200 text-sky-800 font-bold text-xs">تحديث الآن</button>
        </div>

        ${usersSubTab === 'active' ? `
          <div class="floating-card rounded-3xl overflow-hidden">
            <div class="p-5 border-b border-slate-100 flex items-center justify-between">
              <h3 class="text-lg font-extrabold text-slate-900">سجل المستخدمين النشطين</h3>
              <button id="btn-clear-users" class="px-3.5 py-1.5 rounded-xl bg-rose-50 text-rose-700 font-bold text-xs">مسح السجل</button>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-right text-sm">
                <thead class="bg-slate-50 text-slate-600 text-xs font-extrabold"><tr><th class="p-3.5">الاسم</th><th class="p-3.5">التخصص الفردي</th><th class="p-3.5">IP</th><th class="p-3.5">الحالة</th><th class="p-3.5">إجراء</th></tr></thead>
                <tbody>
                  ${visibleUsers.map((u) => `
                    <tr class="border-b border-slate-100">
                      <td class="p-3.5 font-bold">${escapeHtml(u.name)} ${u.isAdmin ? '<span class="mr-1 px-2 py-0.5 rounded-full text-[10px] bg-amber-100 text-amber-800">مشرف</span>' : ''}</td>
                      <td class="p-3.5">${escapeHtml(u.spec)}</td>
                      <td class="p-3.5 font-mono text-xs text-slate-500" dir="ltr">${escapeHtml(u.ip)}</td>
                      <td class="p-3.5 text-xs font-bold ${u.active ? 'text-emerald-600' : 'text-slate-400'}">${u.active ? 'نشط' : 'غير نشط'}</td>
                      <td class="p-3.5">${!u.isAdmin ? (Sec.isIpBlocked(u.ip) ? `<button data-usr-unblock="${escapeHtml(u.ip)}" class="px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold">إلغاء الحظر</button>` : `<button data-usr-block="${escapeHtml(u.ip)}" class="px-3 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-bold">حظر IP</button>`) : '—'}</td>
                    </tr>
                  `).join('') || '<tr><td colspan="5" class="p-6 text-center text-slate-400">لا يوجد مستخدمون.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        ` : `
          <div class="floating-card rounded-3xl overflow-hidden">
            <div class="p-5 border-b border-slate-100">
              <h3 class="text-lg font-extrabold text-slate-900">كل الحسابات المسجلة على الموقع (${allAccounts.length})</h3>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-right text-sm">
                <thead class="bg-slate-50 text-slate-600 text-xs font-extrabold">
                  <tr>
                    <th class="p-3.5">الاسم</th>
                    <th class="p-3.5">كلمة السر</th>
                    <th class="p-3.5">اللعبة الفردية</th>
                    <th class="p-3.5">IP</th>
                    <th class="p-3.5">آخر دخول</th>
                    <th class="p-3.5">إجراء</th>
                  </tr>
                </thead>
                <tbody>
                  ${allAccounts.map((a) => `
                    <tr class="border-b border-slate-100">
                      <td class="p-3.5 font-bold text-slate-900">${escapeHtml(a.name)}</td>
                      <td class="p-3.5 font-mono text-xs bg-slate-50 font-bold text-indigo-700" dir="ltr">${escapeHtml(a.password || '')}</td>
                      <td class="p-3.5">${escapeHtml(a.spec || '')}</td>
                      <td class="p-3.5 font-mono text-xs text-slate-500" dir="ltr">${escapeHtml(a.ip || '')}</td>
                      <td class="p-3.5 text-xs text-slate-500">${escapeHtml(formatDate(a.lastLogin || a.createdAt))}</td>
                      <td class="p-3.5">
                        <div class="flex gap-1.5">
                          <button data-acc-block="${escapeHtml(a.ip || '')}" class="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 text-xs font-bold">حظر IP</button>
                          <button data-acc-del="${escapeHtml(a.key || nameToKey(a.name))}" class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-bold">حذف</button>
                        </div>
                      </td>
                    </tr>
                  `).join('') || '<tr><td colspan="6" class="p-6 text-center text-slate-400">لا توجد حسابات مسجلة بعد.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        `}
      </div>
    `;

    container.querySelectorAll('[data-usr-sub]').forEach((btn) => btn.addEventListener('click', () => {
      usersSubTab = btn.getAttribute('data-usr-sub');
      renderAdminUsersTab(container);
      try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
    }));

    const refUsersBtn = document.getElementById('btn-refresh-users');
    if (refUsersBtn) refUsersBtn.addEventListener('click', async () => {
      showToast('جاري تحديث البيانات...', 'info');
      await Promise.all([fetchAdminPresenceOnly(), fetchAdminAccountsOnly()]);
      renderAdminUsersTab(container);
      try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
    });

    const fbGoBtn = document.getElementById('btn-go-fb-settings');
    if (fbGoBtn) fbGoBtn.addEventListener('click', () => { navState.adminTab = 'settings'; renderAdminView(document.getElementById('app-root')); try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {} });

    const clearUsersBtn = document.getElementById('btn-clear-users');
    if (clearUsersBtn) clearUsersBtn.addEventListener('click', async () => {
      usersList = [];
      saveUsers();
      if (getFirebaseUrl()) await cloudPut('presence', null);
      showToast('تم مسح سجل المستخدمين بالكامل شاملاً المشرف العام.', 'success');
      renderAdminUsersTab(container);
    });

    container.querySelectorAll('[data-usr-block]').forEach((b) => b.addEventListener('click', () => { const _ip = b.getAttribute('data-usr-block'); promptAndBanTarget(_ip, '', 'تم حظرك من قبل إدارة المنصة').then((ok) => { if (ok) renderAdminUsersTab(container); }); }));
    container.querySelectorAll('[data-usr-unblock]').forEach((b) => b.addEventListener('click', () => { const _ip = b.getAttribute('data-usr-unblock'); cloudUnblockIp(_ip).then(() => { showToast(`تم إلغاء الحظر عن ${_ip}`, 'success'); renderAdminUsersTab(container); }); }));
    container.querySelectorAll('[data-acc-block]').forEach((b) => b.addEventListener('click', () => { const ip = b.getAttribute('data-acc-block'); const nm = b.closest('tr') ? (b.closest('tr').querySelector('td')?.textContent || '').trim() : ''; promptAndBanTarget(ip || '', nm, 'تم حظر حسابك من قبل إدارة المنصة').then((ok) => { if (ok) renderAdminUsersTab(container); }); }));
    container.querySelectorAll('[data-acc-del]').forEach((b) => b.addEventListener('click', async () => {
      const k = b.getAttribute('data-acc-del');
      const accRec = accountsMap[k] || {};
      const accName = accRec.name || (b.closest('tr') ? (b.closest('tr').querySelector('td')?.textContent || '').trim() : k);
      const ok = await confirmDialog(
        'حذف حساب نهائياً',
        `هل تريد حذف حساب «${accName}» نهائياً من المنصة؟ سيتم إخراج الطالب فوراً ومنعه من الدخول أو إعادة التسجيل بهذا الحساب مرة أخرى (بدون حظر الـ IP).`,
        'حذف نهائي',
        true
      );
      if (!ok) return;

      const delPayload = { deleted: true, name: accName, at: new Date().toISOString() };
      markLocallyDeletedAccount(k, accName);
      delete accountsMap[k];
      storageSet(STORAGE_KEY_ACCOUNTS, accountsMap);

      // Clean up matching presence entries (both locally and in Firebase)
      const matchingUsers = usersList.filter((u) => u && nameToKey(u.name || '') === k);
      usersList = usersList.filter((u) => u && nameToKey(u.name || '') !== k);
      saveUsers();

      if (getFirebaseUrl()) {
        await Promise.all([
          cloudPut('deletedAccounts/' + k, delPayload),
          cloudPut('accounts/' + k, null),
          ...matchingUsers.map((u) => cloudPut('presence/' + String(u.id || u.ip).replace(/[^a-zA-Z0-9_-]/g, '_'), null))
        ]);
      }

      showToast(`تم حذف حساب «${accName}» نهائياً من المنصة والقاعدة.`, 'success');
      renderAdminUsersTab(container);
      try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
    }));
  }

  // --- Admin Courses Tab (with Lock/Unlock Toggle) ---
  function renderAdminCoursesTab(container) {
    container.innerHTML = `
      <div class="floating-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-lg font-extrabold text-slate-900">تعديل وقفل المقررات (${appData.courses.length})</h3>
          <button id="btn-add-course" class="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold text-xs sm:text-sm">إضافة مقرر جديد</button>
        </div>
        <div class="space-y-3">
          ${appData.courses.map((c) => `
            <div class="p-4 rounded-2xl border ${c.locked ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200 bg-white'} flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div class="flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input data-c-title="${c.id}" type="text" value="${escapeHtml(c.title)}" class="px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold bg-white" />
                <input data-c-sub="${c.id}" type="text" value="${escapeHtml(c.subtitle || '')}" class="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white" />
                <select data-c-color="${c.id}" class="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">${Object.keys(COLOR_THEMES).map((col) => `<option value="${col}" ${c.color === col ? 'selected' : ''}>${col}</option>`).join('')}</select>
                <select data-c-icon="${c.id}" class="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">${ICON_OPTIONS.map((ic) => `<option value="${ic.value}" ${c.icon === ic.value ? 'selected' : ''}>${ic.label}</option>`).join('')}</select>
                <label class="text-[11px] font-bold text-slate-500 flex flex-col gap-1 sm:col-span-2"><span>موعد الامتحان (اليوم والتاريخ والساعة)</span><input data-c-examdate="${c.id}" type="datetime-local" value="${escapeHtml(c.examDate || '')}" class="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white" /></label>
                <label class="text-[11px] font-bold text-slate-500 flex flex-col gap-1"><span>موعد فتح المقرر تلقائياً (اختياري)</span><input data-c-openat="${c.id}" type="datetime-local" value="${escapeHtml(c.openAt || '')}" class="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white" /></label>
                <label class="text-[11px] font-bold text-amber-700 flex flex-col gap-1"><span>كود فتح المقرر ${c.accessCode ? `(مفعّل: ${escapeHtml(c.accessCode)})` : '(غير مفعّل)'}</span><input data-c-code="${c.id}" type="text" dir="ltr" value="${escapeHtml(c.accessCode || '')}" placeholder="اكتب كود المقرر (مثال: BIO2026)" class="px-3 py-2 rounded-xl border border-amber-300 text-xs bg-amber-50/40 font-mono font-bold" /></label>
                <label class="text-[11px] font-bold text-sky-700 flex flex-col gap-1 sm:col-span-2 lg:col-span-4"><span>رسالة طلب الكود لهذا المقرر (اختياري — اتركها فارغة لاستخدام الرسالة العامة)</span><input data-c-codemsg="${c.id}" type="text" value="${escapeHtml(c.customCodeMsg || '')}" placeholder="مثال: برجاء إدخال كود مقرر علم الحركة الموجود على جروب تيليجرام..." class="px-3 py-2 rounded-xl border border-sky-200 text-xs bg-sky-50/30 font-medium" /></label>
              </div>
              <div class="flex flex-wrap items-center gap-2 shrink-0">
                <button data-lock-course="${c.id}" class="inline-flex items-center gap-1 px-3 py-2 rounded-xl ${c.locked ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'} font-bold text-xs">
                  <i data-lucide="${c.locked ? 'unlock' : 'lock'}" class="w-3.5 h-3.5"></i>
                  <span>${c.locked ? 'فتح المقرر' : 'قفل'}</span>
                </button>
                <button data-exdone-course="${c.id}" class="inline-flex items-center gap-1 px-3 py-2 rounded-xl ${c.examFinished ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-amber-300'} font-bold text-xs">
                  <i data-lucide="flag" class="w-3.5 h-3.5"></i>
                  <span>${c.examFinished ? 'إلغاء انتهاء الامتحان' : 'انتهى الامتحان'}</span>
                </button>
                <button data-save-course="${c.id}" class="px-4 py-2 rounded-xl bg-sky-600 text-white font-bold text-xs">حفظ</button>
                ${!c.isSpecialGroup ? `<button data-del-course="${c.id}" class="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 font-bold text-xs">حذف</button>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
    container.querySelectorAll('[data-lock-course]').forEach((btn) => btn.addEventListener('click', () => {
      const c = getCourseById(btn.getAttribute('data-lock-course')); if (!c) return;
      c.locked = !c.locked; saveData();
      showToast(c.locked ? `تم قفل "${c.title}"` : `تم فتح "${c.title}"`, c.locked ? 'warning' : 'success');
      renderAdminCoursesTab(container); try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
    }));
    container.querySelectorAll('[data-exdone-course]').forEach((btn) => btn.addEventListener('click', () => {
      const c = getCourseById(btn.getAttribute('data-exdone-course')); if (!c) return;
      c.examFinished = !c.examFinished; saveData();
      showToast(c.examFinished ? `تم قفل "${c.title}" وإظهار «انتهى الامتحان»` : `تم إلغاء حالة «انتهى الامتحان» لمقرر "${c.title}"`, c.examFinished ? 'warning' : 'success');
      renderAdminCoursesTab(container); try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
    }));
    container.querySelectorAll('[data-save-course]').forEach((btn) => btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-save-course'); const c = getCourseById(id); if (!c) return;
      c.title = container.querySelector(`[data-c-title="${id}"]`).value.trim() || c.title;
      c.subtitle = container.querySelector(`[data-c-sub="${id}"]`).value.trim();
      c.color = container.querySelector(`[data-c-color="${id}"]`).value;
      c.icon = container.querySelector(`[data-c-icon="${id}"]`).value;
      const exEl = container.querySelector(`[data-c-examdate="${id}"]`);
      const opEl = container.querySelector(`[data-c-openat="${id}"]`);
      const cdEl = container.querySelector(`[data-c-code="${id}"]`);
      const cmEl = container.querySelector(`[data-c-codemsg="${id}"]`);
      c.examDate = exEl ? exEl.value : '';
      c.openAt = opEl ? opEl.value : '';
      c.accessCode = cdEl ? cdEl.value.trim() : '';
      c.customCodeMsg = cmEl ? cmEl.value.trim() : '';
      saveData();
      showToast(c.accessCode ? `تم حفظ "${c.title}" واعتماد كود الفتح (${c.accessCode}) فوراً للطلاب!` : `تم حفظ "${c.title}" والمواعيد بنجاح (بدون كود فتح)`, 'success');
      renderAdminCoursesTab(container);
      try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
    }));
    container.querySelectorAll('[data-del-course]').forEach((btn) => btn.addEventListener('click', async () => {
      const ok = await confirmDialog('حذف مقرر', 'هل تريد حذف هذا المقرر؟', 'حذف', true); if (!ok) return;
      appData.courses = appData.courses.filter((x) => x.id !== btn.getAttribute('data-del-course')); saveData(); renderAdminCoursesTab(container); try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
    }));
    document.getElementById('btn-add-course').addEventListener('click', () => {
      appData.courses.push({ id: generateId('course'), title: 'مقرر جديد', subtitle: 'وصف المقرر', icon: 'book-open', color: 'sky', isSpecialGroup: false, locked: false, chapters: [], questionBank: [], finalExam: [] });
      saveData(); renderAdminCoursesTab(container); try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
    });
  }

  // --- Admin Individual Specs Tab (with Lock/Unlock Toggle) ---
  function renderAdminSpecsTab(container) {
    container.innerHTML = `
      <div class="floating-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-lg font-extrabold text-slate-900">إدارة وقفل التخصصات الفردي (${appData.individualSports.length})</h3>
          <button id="btn-add-spec" class="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold text-xs sm:text-sm">إضافة تخصص فردي</button>
        </div>
        <div class="space-y-3">
          ${appData.individualSports.map((s) => `
            <div class="p-4 rounded-2xl border ${s.locked ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200 bg-white'} flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div class="flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input data-s-title="${s.id}" type="text" value="${escapeHtml(s.title)}" class="px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold bg-white" />
                <input data-s-sub="${s.id}" type="text" value="${escapeHtml(s.subtitle || '')}" class="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white" />
                <select data-s-color="${s.id}" class="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">${Object.keys(COLOR_THEMES).map((col) => `<option value="${col}" ${s.color === col ? 'selected' : ''}>${col}</option>`).join('')}</select>
                <select data-s-icon="${s.id}" class="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">${ICON_OPTIONS.map((ic) => `<option value="${ic.value}" ${s.icon === ic.value ? 'selected' : ''}>${ic.label}</option>`).join('')}</select>
              </div>
              <div class="flex flex-wrap items-center gap-2 shrink-0">
                <button data-lock-spec="${s.id}" class="inline-flex items-center gap-1 px-3 py-2 rounded-xl ${s.locked ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'} font-bold text-xs">
                  <i data-lucide="${s.locked ? 'unlock' : 'lock'}" class="w-3.5 h-3.5"></i>
                  <span>${s.locked ? 'فتح' : 'قفل'}</span>
                </button>
                <button data-save-spec="${s.id}" class="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold text-xs">حفظ</button>
                <button data-del-spec="${s.id}" class="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 font-bold text-xs">حذف</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
    container.querySelectorAll('[data-lock-spec]').forEach((btn) => btn.addEventListener('click', () => {
      const s = getSportById(btn.getAttribute('data-lock-spec')); if (!s) return;
      s.locked = !s.locked; saveData();
      showToast(s.locked ? `تم قفل "${s.title}"` : `تم فتح "${s.title}"`, s.locked ? 'warning' : 'success');
      renderAdminSpecsTab(container); try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
    }));
    container.querySelectorAll('[data-save-spec]').forEach((btn) => btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-save-spec'); const s = getSportById(id); if (!s) return;
      s.title = container.querySelector(`[data-s-title="${id}"]`).value.trim() || s.title;
      s.subtitle = container.querySelector(`[data-s-sub="${id}"]`).value.trim();
      s.color = container.querySelector(`[data-s-color="${id}"]`).value;
      s.icon = container.querySelector(`[data-s-icon="${id}"]`).value;
      saveData(); showToast(`تم حفظ "${s.title}"`, 'success');
    }));
    container.querySelectorAll('[data-del-spec]').forEach((btn) => btn.addEventListener('click', async () => {
      const ok = await confirmDialog('حذف تخصص', 'هل تريد حذف هذا التخصص؟', 'حذف', true); if (!ok) return;
      appData.individualSports = appData.individualSports.filter((x) => x.id !== btn.getAttribute('data-del-spec')); saveData(); renderAdminSpecsTab(container); try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
    }));
    document.getElementById('btn-add-spec').addEventListener('click', () => {
      appData.individualSports.push({ id: generateId('sport'), title: 'لعبة فردية جديدة', subtitle: 'المقرر الدراسي الخاص باللعبة', icon: 'award', color: 'indigo', locked: false, chapters: [], questionBank: [], finalExam: [] });
      saveData(); renderAdminSpecsTab(container); try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
    });
  }

  // --- Admin Chapters Tab (WordPress-style Rich Editor + Word .docx Upload) ---
  function renderAdminChaptersTab(container) {
    let target = getCurrentTargetObj(adminEditor.targetType, adminEditor.targetId);
    if (!target || target.isSpecialGroup) {
      const fb = appData.courses.find((c) => !c.isSpecialGroup) || appData.individualSports[0];
      if (fb) { adminEditor.targetType = appData.courses.includes(fb) ? 'course' : 'sport'; adminEditor.targetId = fb.id; target = fb; }
    }
    const chapters = target ? (target.chapters || []) : [];
    if (chapters.length > 0 && !chapters.some((c) => c.id === adminEditor.chapterId)) adminEditor.chapterId = chapters[0].id;
    const activeChapter = chapters.find((c) => c.id === adminEditor.chapterId) || null;
    const initialHtml = activeChapter ? formatChapterContent(activeChapter.content || '') : '';

    container.innerHTML = `
      <div class="space-y-5">
        <div class="floating-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <select id="adm-ch-target" class="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-bold text-sm flex-1 max-w-sm">${buildTargetOptionsHtml(adminEditor.targetType, adminEditor.targetId)}</select>
          <div class="flex flex-wrap items-center gap-2">
            ${target ? `<button id="btn-adm-toggle-exdone" type="button" class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl ${target.examFinished ? 'bg-amber-500 hover:bg-amber-400 text-slate-950' : 'bg-slate-900 hover:bg-slate-800 text-amber-300'} font-extrabold text-xs sm:text-sm shadow"><i data-lucide="flag" class="w-4 h-4"></i><span>${target.examFinished ? 'إلغاء: انتهى الامتحان' : 'قفل المقرر: انتهى الامتحان'}</span></button>` : ''}
            <button id="btn-adm-add-chapter" class="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm">إضافة فصل جديد</button>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div class="lg:col-span-3 floating-card rounded-3xl p-4 space-y-2 h-fit">
            <h4 class="font-extrabold text-xs text-slate-500 px-2 pb-1">الفصول (${chapters.length})</h4>
            ${chapters.map((ch) => `
              <button data-pick-ch="${ch.id}" class="w-full text-right px-3 py-2.5 rounded-xl font-bold text-sm flex items-center justify-between gap-2 ${activeChapter && activeChapter.id === ch.id ? 'bg-sky-600 text-white shadow' : 'bg-slate-50 text-slate-700 hover:bg-slate-100'}">
                <span class="truncate">${escapeHtml(ch.title)}</span>
                ${ch.isWordDoc ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 shrink-0">Word</span>' : ''}
              </button>
            `).join('') || '<p class="text-xs text-slate-400 text-center py-4">لا توجد فصول.</p>'}
          </div>

          <div class="lg:col-span-9 floating-card rounded-3xl p-5 space-y-4">
            ${!activeChapter ? '<p class="text-center text-slate-400 py-8">اختر أو أضف فصلاً.</p>' : `
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex flex-wrap items-center gap-2">
                  <h4 class="font-extrabold text-slate-900">محرر الفصل (مثل WordPress)</h4>
                  ${activeChapter.isWordDoc ? '<span class="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[11px] font-bold">مستند Word</span>' : ''}
                </div>
                <div class="flex flex-wrap gap-2">
                  <label class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs cursor-pointer shadow">
                    <i data-lucide="file-up" class="w-4 h-4"></i>
                    <span>رفع ملف Word (.docx)</span>
                    <input id="input-docx-upload" type="file" accept=".docx" class="hidden" />
                  </label>
                  <button id="btn-adm-del-chapter" class="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs">حذف</button>
                  <button id="btn-adm-save-chapter" class="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm shadow">حفظ الفصل</button>
                </div>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input id="adm-ch-title" type="text" value="${escapeHtml(activeChapter.title)}" placeholder="عنوان الفصل" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold" />
                <label class="flex items-center gap-2 text-xs font-bold text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3">
                  <span class="shrink-0">موعد امتحان الفصل:</span>
                  <input id="adm-ch-examdate" type="datetime-local" value="${escapeHtml(activeChapter.examDate || '')}" class="flex-1 bg-transparent outline-none text-xs py-2" />
                </label>
                <label class="sm:col-span-2 flex items-center gap-2 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-300 rounded-xl px-3">
                  <span class="shrink-0">كود فتح الفصل (تيليجرام - اختياري):</span>
                  <input id="adm-ch-code" type="text" dir="ltr" value="${escapeHtml(activeChapter.accessCode || '')}" placeholder="اتركه فارغاً ليكون مفتوحاً بدون كود" class="flex-1 bg-transparent outline-none text-xs py-2 font-mono font-bold" />
                </label>
              </div>
              <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-200 text-[11px] font-bold text-sky-900">
                <span>حجم الفصل بعد التنظيف: <strong>${Math.max(1, Math.round(new Blob([activeChapter.content || '']).size / 1024))} KB</strong></span>
                <span>بعد رفع دفعة ملفات Word، صدّر <code>data.json</code> من الإعدادات ليصبح استهلاك Firebase صفر.</span>
              </div>

              <!-- WordPress-style Toolbar -->
              <div class="flex flex-wrap items-center gap-1.5 bg-slate-100 border border-slate-200 p-2 rounded-xl">
                <select id="rte-font" title="نوع الخط" class="px-2 py-1 rounded-lg bg-white border border-slate-300 text-xs font-bold">
                  <option value="Cairo, sans-serif">Cairo</option>
                  <option value="Tajawal, sans-serif">Tajawal</option>
                  <option value="Amiri, serif">Amiri (نسخ)</option>
                  <option value="Tahoma, sans-serif">Tahoma</option>
                  <option value="Arial, sans-serif">Arial</option>
                </select>
                <select id="rte-size" title="حجم الخط" class="px-2 py-1 rounded-lg bg-white border border-slate-300 text-xs font-bold">
                  <option value="">الحجم</option>
                  <option value="2">صغير</option>
                  <option value="3">عادي</option>
                  <option value="4">متوسط كبير</option>
                  <option value="5">كبير</option>
                  <option value="6">عنوان فرعي</option>
                  <option value="7">عنوان ضخم</option>
                </select>
                <button type="button" data-rte="bold" title="عريض" class="w-8 h-8 rounded-lg bg-white hover:bg-sky-50 border border-slate-300 font-extrabold text-sm">B</button>
                <button type="button" data-rte="italic" title="مائل" class="w-8 h-8 rounded-lg bg-white hover:bg-sky-50 border border-slate-300 italic font-bold text-sm">I</button>
                <button type="button" data-rte="underline" title="تحته خط" class="w-8 h-8 rounded-lg bg-white hover:bg-sky-50 border border-slate-300 underline font-bold text-sm">U</button>
                <button type="button" data-rte="strikeThrough" title="يتوسطه خط" class="w-8 h-8 rounded-lg bg-white hover:bg-sky-50 border border-slate-300 line-through font-bold text-sm">S</button>
                <label title="لون النص" class="inline-flex items-center gap-1 px-2 h-8 rounded-lg bg-white border border-slate-300 text-xs font-bold cursor-pointer">
                  <span>A</span>
                  <input id="rte-color" type="color" value="#0f172a" class="w-5 h-5 border-0 p-0 bg-transparent cursor-pointer" />
                </label>
                <label title="تظليل خلفية النص" class="inline-flex items-center gap-1 px-2 h-8 rounded-lg bg-white border border-slate-300 text-xs font-bold cursor-pointer">
                  <span>تظليل</span>
                  <input id="rte-hilite" type="color" value="#fef08a" class="w-5 h-5 border-0 p-0 bg-transparent cursor-pointer" />
                </label>
                <button type="button" data-rte="justifyRight" title="محاذاة يمين" class="px-2.5 h-8 rounded-lg bg-white hover:bg-sky-50 border border-slate-300 text-xs font-bold">يمين</button>
                <button type="button" data-rte="justifyCenter" title="توسيط" class="px-2.5 h-8 rounded-lg bg-white hover:bg-sky-50 border border-slate-300 text-xs font-bold">وسط</button>
                <button type="button" data-rte="justifyLeft" title="محاذاة يسار" class="px-2.5 h-8 rounded-lg bg-white hover:bg-sky-50 border border-slate-300 text-xs font-bold">يسار</button>
                <button type="button" data-rte="insertUnorderedList" title="قائمة نقطية" class="px-2.5 h-8 rounded-lg bg-white hover:bg-sky-50 border border-slate-300 text-xs font-bold">• قائمة</button>
                <button type="button" data-rte="insertOrderedList" title="قائمة رقمية" class="px-2.5 h-8 rounded-lg bg-white hover:bg-sky-50 border border-slate-300 text-xs font-bold">1. قائمة</button>
                <button type="button" id="rte-insert-callout" title="صندوق ملاحظة" class="px-2.5 h-8 rounded-lg bg-sky-100 hover:bg-sky-200 border border-sky-300 text-sky-900 text-xs font-bold">ملاحظة</button>
                <button type="button" data-rte="removeFormat" title="إزالة التنسيق" class="px-2.5 h-8 rounded-lg bg-white hover:bg-rose-50 border border-slate-300 text-xs font-bold text-rose-600">مسح التنسيق</button>
              </div>

              <!-- Rich Editable Area -->
              <div id="adm-ch-editor" contenteditable="true" dir="rtl" class="rich-editor ${activeChapter.isWordDoc ? 'word-doc-page' : 'chapter-body'}">${initialHtml}</div>

              <label class="inline-flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer">
                <input id="adm-ch-isword" type="checkbox" ${activeChapter.isWordDoc ? 'checked' : ''} class="w-4 h-4 rounded" />
                <span>عرض الفصل للطالب بتنسيق صفحة مستند Word</span>
              </label>
            `}
          </div>
        </div>
      </div>
    `;

    const _exDoneBtn = document.getElementById('btn-adm-toggle-exdone');
    if (_exDoneBtn && target) {
      _exDoneBtn.addEventListener('click', () => {
        target.examFinished = !target.examFinished;
        saveData();
        showToast(target.examFinished ? `تم قفل "${target.title}" وإظهار «انتهى الامتحان» للطلاب` : `تم إلغاء حالة «انتهى الامتحان» لمقرر "${target.title}"`, target.examFinished ? 'warning' : 'success');
        renderAdminChaptersTab(container);
        try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (err) {}
      });
    }
    document.getElementById('adm-ch-target').addEventListener('change', (e) => {
      const [t, id] = e.target.value.split(':');
      adminEditor.targetType = t; adminEditor.targetId = id; adminEditor.chapterId = null;
      renderAdminChaptersTab(container);
      try { if (window.lucide) lucide.createIcons(); } catch (err) {}
    });

    document.getElementById('btn-adm-add-chapter').addEventListener('click', () => {
      if (!target) return;
      const n = { id: generateId('ch'), title: `الفصل ${target.chapters.length + 1}: عنوان جديد`, content: '<h2>عنوان رئيسي</h2><p>اكتب شرح الفصل هنا أو ارفع ملف Word...</p>', isWordDoc: false, questions: [] };
      target.chapters.push(n); adminEditor.chapterId = n.id; saveData();
      renderAdminChaptersTab(container);
      try { if (window.lucide) lucide.createIcons(); } catch (err) {}
    });

    container.querySelectorAll('[data-pick-ch]').forEach((b) => b.addEventListener('click', () => {
      adminEditor.chapterId = b.getAttribute('data-pick-ch');
      renderAdminChaptersTab(container);
      try { if (window.lucide) lucide.createIcons(); } catch (err) {}
    }));

    const editorEl = document.getElementById('adm-ch-editor');
    if (editorEl && activeChapter) {
      const exec = (cmd, val = null) => {
        editorEl.focus();
        try { document.execCommand(cmd, false, val); } catch (e) {}
      };
      container.querySelectorAll('[data-rte]').forEach((btn) => {
        btn.addEventListener('mousedown', (e) => e.preventDefault());
        btn.addEventListener('click', () => exec(btn.getAttribute('data-rte')));
      });
      document.getElementById('rte-font').addEventListener('change', (e) => exec('fontName', e.target.value));
      document.getElementById('rte-size').addEventListener('change', (e) => { if (e.target.value) exec('fontSize', e.target.value); e.target.value = ''; });
      document.getElementById('rte-color').addEventListener('input', (e) => exec('foreColor', e.target.value));
      document.getElementById('rte-hilite').addEventListener('input', (e) => exec('hiliteColor', e.target.value));
      document.getElementById('rte-insert-callout').addEventListener('mousedown', (e) => e.preventDefault());
      document.getElementById('rte-insert-callout').addEventListener('click', () => {
        exec('insertHTML', '<div class="callout-box"><strong>ملاحظة هامة:</strong> اكتب النص هنا...</div><p><br></p>');
      });

      // Word (.docx) Upload -> Convert to HTML via Mammoth.js
      const docxInput = document.getElementById('input-docx-upload');
      if (docxInput) {
        docxInput.addEventListener('change', async (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          if (!window.mammoth) {
            showToast('جاري تحميل قارئ ملفات Word، يرجى المحاولة بعد ثانية.', 'warning');
            return;
          }
          try {
            showToast('جاري قراءة وتنسيق ملف Word...', 'info');
            const arrayBuffer = await file.arrayBuffer();
            const result = await window.mammoth.convertToHtml({ arrayBuffer });
            const cleanHtml = sanitizeRichHtml(result.value || '');
            editorEl.innerHTML = cleanHtml;
            editorEl.classList.add('word-doc-page');
            const isWordCheck = document.getElementById('adm-ch-isword');
            if (isWordCheck) isWordCheck.checked = true;
            showToast(`تم استيراد ملف "${file.name}" بنجاح! اضغط «حفظ الفصل» لاعتماده.`, 'success');
          } catch (err) {
            showToast('تعذر قراءة ملف Word. تأكد أنه بصيغة .docx صالحة.', 'error');
          }
        });
      }

      document.getElementById('btn-adm-save-chapter').addEventListener('click', () => {
        activeChapter.title = document.getElementById('adm-ch-title').value.trim() || activeChapter.title;
        const _chEx = document.getElementById('adm-ch-examdate');
        activeChapter.examDate = _chEx ? _chEx.value : '';
        const _chCd = document.getElementById('adm-ch-code');
        activeChapter.accessCode = _chCd ? _chCd.value.trim() : '';
        activeChapter.content = sanitizeRichHtml(editorEl.innerHTML);
        activeChapter.isWordDoc = !!document.getElementById('adm-ch-isword').checked;
        saveData();
        showToast('تم حفظ الفصل والتنسيقات بنجاح!', 'success');
        renderAdminChaptersTab(container);
        try { if (window.lucide) lucide.createIcons(); } catch (err) {}
      });

      document.getElementById('btn-adm-del-chapter').addEventListener('click', async () => {
        const ok = await confirmDialog('حذف الفصل', 'هل تريد حذف هذا الفصل؟', 'حذف', true);
        if (!ok) return;
        target.chapters = target.chapters.filter((c) => c.id !== activeChapter.id);
        adminEditor.chapterId = null;
        saveData();
        renderAdminChaptersTab(container);
        try { if (window.lucide) lucide.createIcons(); } catch (err) {}
      });
    }
  }


  // --- Admin Top 3 Leaders Tab ---
  async function renderAdminNotificationsTab(container) {
    container.innerHTML = `
      <div class="floating-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-lg font-extrabold text-slate-900 flex items-center gap-2"><i data-lucide="bell" class="w-5 h-5 text-rose-600"></i><span>الإشعارات وبلاغات الأخطاء</span></h3>
            <p class="text-xs text-slate-500 mt-0.5">رسائل الطلاب المرسلة من زر «الإبلاغ عن خطأ» داخل كل مقرر.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="notif-refresh" class="px-3.5 py-2 rounded-xl bg-sky-600 text-white font-bold text-xs">تحديث الإشعارات</button>
            <button type="button" id="notif-clear-all" class="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs">حذف الكل</button>
          </div>
        </div>
        <div id="notif-list" class="space-y-3"><p class="text-xs text-slate-400 text-center py-6">جاري تحميل الإشعارات...</p></div>
      </div>
    `;
    const loadReports = async () => {
      const box = document.getElementById('notif-list');
      if (!box) return;
      let map = storageGet(STORAGE_KEY_ERROR_REPORTS, {});
      if (getFirebaseUrl()) {
        const remote = await cloudGet('errorReports');
        if (remote && typeof remote === 'object') {
          map = remote;
          storageSet(STORAGE_KEY_ERROR_REPORTS, remote);
        } else if (remote === null) {
          map = {};
        }
      }
      const arr = Object.values(map).filter((r) => r && r.message).sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));
      if (!arr.length) {
        box.innerHTML = '<p class="text-center text-slate-400 py-8 text-sm font-bold">لا توجد إشعارات أو بلاغات أخطاء حالياً.</p>';
        return;
      }
      box.innerHTML = arr.map((r) => `
        <div class="p-4 rounded-2xl border ${r.read ? 'border-slate-200 bg-slate-50/70' : 'border-rose-300 bg-rose-50/40'} space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <span class="px-2.5 py-0.5 rounded-full bg-slate-900 text-amber-300 font-extrabold">${escapeHtml(r.courseTitle || 'مقرر')}</span>
              <span class="font-extrabold text-slate-900">${escapeHtml(r.userName || 'طالب')}</span>
              ${r.userSpec ? `<span class="text-slate-500">(${escapeHtml(r.userSpec)})</span>` : ''}
              ${!r.read ? '<span class="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">جديد</span>' : ''}
            </div>
            <span class="text-[11px] text-slate-500" dir="auto">${r.at ? new Date(r.at).toLocaleString('ar-EG') : ''}</span>
          </div>
          <p class="text-sm text-slate-800 leading-relaxed whitespace-pre-line bg-white/80 rounded-xl p-3 border border-slate-200">${escapeHtml(r.message)}</p>
          <div class="flex flex-wrap justify-end gap-2">
            ${!r.read ? `<button type="button" data-notif-read="${escapeHtml(r.id)}" class="px-3 py-1 rounded-lg bg-emerald-600 text-white font-bold text-xs">تمت القراءة</button>` : ''}
            <button type="button" data-notif-del="${escapeHtml(r.id)}" class="px-3 py-1 rounded-lg bg-rose-50 text-rose-700 font-bold text-xs">حذف</button>
          </div>
        </div>
      `).join('');
      box.querySelectorAll('[data-notif-read]').forEach((b) => b.addEventListener('click', async () => {
        const id = b.getAttribute('data-notif-read');
        if (map[id]) map[id].read = true;
        storageSet(STORAGE_KEY_ERROR_REPORTS, map);
        if (getFirebaseUrl()) await cloudPut(`errorReports/${id}/read`, true);
        loadReports();
      }));
      box.querySelectorAll('[data-notif-del]').forEach((b) => b.addEventListener('click', async () => {
        const id = b.getAttribute('data-notif-del');
        delete map[id];
        storageSet(STORAGE_KEY_ERROR_REPORTS, map);
        if (getFirebaseUrl()) await cloudPut(`errorReports/${id}`, null);
        loadReports();
      }));
    };
    loadReports();
    document.getElementById('notif-refresh').addEventListener('click', loadReports);
    document.getElementById('notif-clear-all').addEventListener('click', async () => {
      const ok = await confirmDialog('حذف جميع الإشعارات', 'هل تريد حذف جميع بلاغات الأخطاء والإشعارات نهائياً؟', 'حذف الكل', true);
      if (!ok) return;
      storageSet(STORAGE_KEY_ERROR_REPORTS, {});
      if (getFirebaseUrl()) await cloudPut('errorReports', null);
      loadReports();
      showToast('تم مسح جميع الإشعارات.', 'info');
    });
    try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
  }

  async function renderAdminLiveExamTab(container) {
    let draft = storageGet(STORAGE_KEY_LIVE_EXAM_DRAFT, null);
    if (!draft || typeof draft !== 'object') {
      draft = _cachedLiveExam && _cachedLiveExam.id ? JSON.parse(JSON.stringify(_cachedLiveExam)) : {
        id: 'le_' + Date.now(), active: false, title: 'امتحان تفاعلي مباشر',
        timePerQ: 30, startAt: '', endAt: '', questions: []
      };
    }
    if (!Array.isArray(draft.questions)) draft.questions = [];
    const saveDraft = () => storageSet(STORAGE_KEY_LIVE_EXAM_DRAFT, draft);
    const list = draft.questions;
    const editingItem = adminEditor.liveEditId ? list.find((q) => q.id === adminEditor.liveEditId) : null;
    const formType = editingItem ? (editingItem.type === 'tf' ? 'tf' : editingItem.type === 'match' ? 'match' : 'mcq') : (adminEditor.liveQType || 'mcq');
    const selList = Array.isArray(adminEditor.liveSelected) ? adminEditor.liveSelected : [];

    container.innerHTML = `
      <div class="space-y-5">
        <div class="floating-card rounded-3xl p-5 sm:p-6 space-y-4 border-2 ${draft.active ? 'border-rose-400 bg-rose-50/30' : 'border-slate-200'}">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="text-lg font-extrabold text-slate-900 flex items-center gap-2"><i data-lucide="radio" class="w-5 h-5 ${draft.active ? 'text-rose-600 animate-pulse' : 'text-slate-500'}"></i><span>بث امتحان تفاعلي مباشر</span></h3>
              <p class="text-xs text-slate-600 mt-0.5">${draft.active ? 'الحالة: <strong class="text-rose-600">مباشر الآن للطلاب</strong>' : 'الحالة: غير مبثوث حالياً'}</p>
            </div>
            <div class="flex flex-wrap gap-2">
              <button type="button" id="le-btn-stop" class="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs">إيقاف البث</button>
              <button type="button" id="le-btn-broadcast" class="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs sm:text-sm shadow">بث الامتحان الآن للجميع</button>
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label class="sm:col-span-2 text-xs font-bold text-slate-600 flex flex-col gap-1">
              <span>عنوان الامتحان الفوري</span>
              <input id="le-title" type="text" value="${escapeHtml(draft.title || '')}" class="px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold text-sm bg-white" />
            </label>
            <label class="text-xs font-bold text-slate-600 flex flex-col gap-1">
              <span>وقت كل سؤال (ثانية)</span>
              <input id="le-timeq" type="number" min="5" max="300" value="${Number(draft.timePerQ) || 30}" class="px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold text-sm bg-white" />
            </label>
            <div class="hidden lg:block"></div>
            <label class="sm:col-span-2 text-xs font-bold text-slate-600 flex flex-col gap-1">
              <span>وقت بداية البث (اختياري — اتركه فارغاً للبدء فوراً)</span>
              <input id="le-start" type="datetime-local" value="${escapeHtml(draft.startAt || '')}" class="px-3.5 py-2 rounded-xl border border-slate-300 text-xs bg-white" />
            </label>
            <label class="sm:col-span-2 text-xs font-bold text-slate-600 flex flex-col gap-1">
              <span>وقت نهاية الامتحان (اختياري)</span>
              <input id="le-end" type="datetime-local" value="${escapeHtml(draft.endAt || '')}" class="px-3.5 py-2 rounded-xl border border-slate-300 text-xs bg-white" />
            </label>
          </div>
        </div>

        <form id="le-q-form" class="floating-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h4 class="font-extrabold text-slate-900">${editingItem ? 'تعديل سؤال' : 'إضافة سؤال للامتحان الفوري'}</h4>
            <div class="flex flex-wrap items-center gap-1.5">
              <button type="button" data-le-qtype="mcq" class="px-3 py-1.5 rounded-xl text-xs font-bold border ${formType === 'mcq' ? 'bg-sky-600 text-white border-sky-600' : 'bg-white text-slate-600 border-slate-300'}">اختياري</button>
              <button type="button" data-le-qtype="tf" class="px-3 py-1.5 rounded-xl text-xs font-bold border ${formType === 'tf' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-300'}">صح / خطأ</button>
              <button type="button" data-le-qtype="match" class="px-3 py-1.5 rounded-xl text-xs font-bold border ${formType === 'match' ? 'bg-purple-600 text-white border-purple-600' : 'bg-white text-slate-600 border-slate-300'}">توصيل</button>
            </div>
          </div>
          <textarea id="le-q-text" rows="2" required placeholder="نص السؤال..." class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold text-sm">${editingItem ? escapeHtml(editingItem.text) : ''}</textarea>
          ${formType === 'match' ? `
            <textarea id="le-q-pairs" rows="3" required placeholder="العمود أ => العمود ب" class="w-full px-3.5 py-2.5 rounded-xl border border-purple-300 text-sm">${editingItem && editingItem.pairs ? escapeHtml(editingItem.pairs.map((p) => p.left + ' => ' + p.right).join('\n')) : ''}</textarea>
          ` : formType === 'tf' ? `
            <select id="le-q-bool" class="px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold text-sm">
              <option value="true" ${!editingItem || editingItem.correctBool !== false ? 'selected' : ''}>صح ✓</option>
              <option value="false" ${editingItem && editingItem.correctBool === false ? 'selected' : ''}>خطأ ✗</option>
            </select>
          ` : `
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              ${[0, 1, 2, 3].map((i) => `<input id="le-q-opt-${i}" required type="text" placeholder="الاختيار (${['أ', 'ب', 'ج', 'د'][i]})" value="${editingItem && editingItem.options ? escapeHtml(editingItem.options[i] || '') : ''}" class="px-3 py-2 rounded-xl border border-slate-300 text-sm" />`).join('')}
            </div>
            <select id="le-q-cor" class="px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold text-sm">
              ${['أ', 'ب', 'ج', 'د'].map((l, i) => `<option value="${i}" ${editingItem && editingItem.correctIndex === i ? 'selected' : ''}>الصحيحة: (${l})</option>`).join('')}
            </select>
          `}
          <textarea id="le-q-expl" rows="2" placeholder="التعليل / التفسير (اختياري)" class="w-full px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50/50 text-sm">${editingItem && editingItem.explanation ? escapeHtml(editingItem.explanation) : ''}</textarea>
          <div class="flex flex-wrap justify-end gap-2">
            ${editingItem ? '<button type="button" id="le-q-cancel" class="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs">إلغاء</button>' : ''}
            <button type="submit" class="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow">${editingItem ? 'حفظ التعديل' : 'إضافة السؤال'}</button>
          </div>
        </form>

        <div class="floating-card rounded-3xl p-5 sm:p-6 space-y-3">
          <div class="rounded-2xl p-4 space-y-2 border border-indigo-200 bg-indigo-50/40">
            <h5 class="font-extrabold text-sm text-slate-900">استيراد أسئلة دفعة واحدة (Word / ذكاء اصطناعي)</h5>
            <textarea id="le-bulk-text" rows="3" placeholder="الصق الأسئلة مفصولة بـ --- مع (الإجابة:) و(التعليل:)..." class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"></textarea>
            <div class="flex justify-end"><button type="button" id="le-bulk-add" class="px-4 py-1.5 rounded-xl bg-indigo-600 text-white font-bold text-xs">استيراد الأسئلة</button></div>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 pt-2">
            <h4 class="font-extrabold text-slate-900">أسئلة الامتحان الفوري (${list.length})</h4>
            ${list.length > 0 ? `
              <div class="flex flex-wrap items-center gap-2">
                <label class="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 cursor-pointer px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200">
                  <input id="le-sel-all" type="checkbox" class="w-4 h-4 rounded" ${selList.length === list.length ? 'checked' : ''} />
                  <span>تحديد الكل</span>
                </label>
                <button type="button" id="le-del-sel" class="px-3 py-1 rounded-lg bg-rose-600 text-white font-bold text-xs ${selList.length === 0 ? 'opacity-50 pointer-events-none' : ''}">حذف المحدد (${selList.length})</button>
              </div>
            ` : ''}
          </div>
          ${list.length === 0 ? '<p class="text-center text-slate-400 py-5 text-sm">لا توجد أسئلة مضافة بعد.</p>' : list.map((q, idx) => `
            <div class="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-3">
              <div class="flex items-start gap-2.5 flex-1">
                <input type="checkbox" data-le-sel="${q.id}" class="mt-1 w-4 h-4 rounded cursor-pointer" ${selList.includes(q.id) ? 'checked' : ''} />
                <div class="text-sm font-bold text-slate-900">
                  <span class="px-2 py-0.5 ml-1.5 rounded-lg text-[10px] font-extrabold ${q.type === 'tf' ? 'bg-indigo-100 text-indigo-800' : q.type === 'match' ? 'bg-purple-100 text-purple-800' : 'bg-sky-100 text-sky-800'}">${q.type === 'tf' ? 'صح/خطأ' : q.type === 'match' ? 'توصيل' : 'اختياري'}</span>
                  ${idx + 1}. ${escapeHtml(q.text)}
                </div>
              </div>
              <div class="flex gap-1.5 shrink-0">
                <button type="button" data-le-edit="${q.id}" class="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 font-bold text-xs">تعديل</button>
                <button type="button" data-le-del="${q.id}" class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-bold text-xs">حذف</button>
              </div>
            </div>
          `).join('')}
        </div>

        <div class="floating-card rounded-3xl p-5 sm:p-6 space-y-4 border border-sky-200">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h4 class="font-extrabold text-slate-900">المشاركون والترتيب والسماح بإعادة الدخول</h4>
            <button type="button" id="le-refresh-live" class="px-3.5 py-1.5 rounded-xl bg-sky-600 text-white font-bold text-xs">تحديث القائمة</button>
          </div>
          <div id="le-active-wrap" class="space-y-2"><p class="text-xs text-slate-400">جاري تحميل الطلاب داخل الامتحان...</p></div>
          <div id="le-locks-wrap" class="space-y-2"></div>
          <div id="le-results-wrap" class="space-y-2"></div>
        </div>
      </div>
    `;

    const syncDraftMeta = () => {
      draft.title = document.getElementById('le-title').value.trim() || 'امتحان تفاعلي مباشر';
      draft.timePerQ = Math.max(5, Math.min(300, Number(document.getElementById('le-timeq').value) || 30));
      draft.startAt = document.getElementById('le-start').value || '';
      draft.endAt = document.getElementById('le-end').value || '';
      saveDraft();
    };
    ['le-title', 'le-timeq', 'le-start', 'le-end'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('change', syncDraftMeta);
    });

    container.querySelectorAll('[data-le-qtype]').forEach((b) => b.addEventListener('click', () => {
      adminEditor.liveQType = b.getAttribute('data-le-qtype'); adminEditor.liveEditId = null; renderAdminLiveExamTab(container);
    }));
    const cBtn = document.getElementById('le-q-cancel');
    if (cBtn) cBtn.addEventListener('click', () => { adminEditor.liveEditId = null; renderAdminLiveExamTab(container); });

    document.getElementById('le-q-form').addEventListener('submit', (e) => {
      e.preventDefault();
      syncDraftMeta();
      const text = document.getElementById('le-q-text').value.trim();
      const explanation = (document.getElementById('le-q-expl')?.value || '').trim();
      if (!text) return;
      let qObj = null;
      if (formType === 'match') {
        const pairs = (document.getElementById('le-q-pairs').value || '').split('\n').map((ln) => {
          const p = ln.split('=>');
          return p.length >= 2 ? { left: p[0].trim(), right: p.slice(1).join('=>').trim() } : null;
        }).filter((x) => x && x.left && x.right);
        if (pairs.length < 2) { showToast('أدخل زوجين على الأقل للتوصيل.', 'warning'); return; }
        qObj = { id: editingItem ? editingItem.id : generateId('lq'), type: 'match', text, pairs, explanation };
      } else if (formType === 'tf') {
        qObj = { id: editingItem ? editingItem.id : generateId('lq'), type: 'tf', text, correctBool: document.getElementById('le-q-bool').value === 'true', explanation };
      } else {
        qObj = { id: editingItem ? editingItem.id : generateId('lq'), type: 'mcq', text, options: [0, 1, 2, 3].map((i) => document.getElementById(`le-q-opt-${i}`).value.trim()), correctIndex: parseInt(document.getElementById('le-q-cor').value, 10), explanation };
      }
      if (editingItem) {
        const i = draft.questions.findIndex((q) => q.id === editingItem.id);
        if (i >= 0) draft.questions[i] = qObj;
        adminEditor.liveEditId = null;
      } else {
        draft.questions.push(qObj);
      }
      saveDraft();
      showToast('تم حفظ السؤال في الامتحان الفوري', 'success');
      renderAdminLiveExamTab(container);
    });

    document.getElementById('le-bulk-add').addEventListener('click', () => {
      syncDraftMeta();
      const items = parseBulkQuestions(document.getElementById('le-bulk-text').value);
      if (!items.length) { showToast('لم يتم التعرف على أسئلة صالحة.', 'warning'); return; }
      draft.questions.push(...items);
      saveDraft();
      showToast(`تم استيراد ${items.length} سؤال للامتحان الفوري!`, 'success');
      renderAdminLiveExamTab(container);
    });

    const selAll = document.getElementById('le-sel-all');
    if (selAll) selAll.addEventListener('change', () => {
      adminEditor.liveSelected = selAll.checked ? draft.questions.map((q) => q.id) : [];
      renderAdminLiveExamTab(container);
    });
    container.querySelectorAll('[data-le-sel]').forEach((cb) => cb.addEventListener('change', () => {
      const id = cb.getAttribute('data-le-sel');
      if (!Array.isArray(adminEditor.liveSelected)) adminEditor.liveSelected = [];
      if (cb.checked) { if (!adminEditor.liveSelected.includes(id)) adminEditor.liveSelected.push(id); }
      else { adminEditor.liveSelected = adminEditor.liveSelected.filter((x) => x !== id); }
      renderAdminLiveExamTab(container);
    }));
    const delSel = document.getElementById('le-del-sel');
    if (delSel) delSel.addEventListener('click', async () => {
      if (!selList.length) return;
      const ok = await confirmDialog('حذف الأسئلة المحددة', `هل تريد حذف ${selList.length} سؤالاً محدداً؟`, 'حذف', true);
      if (!ok) return;
      const setIds = new Set(selList);
      draft.questions = draft.questions.filter((q) => !setIds.has(q.id));
      adminEditor.liveSelected = [];
      saveDraft();
      renderAdminLiveExamTab(container);
    });
    container.querySelectorAll('[data-le-edit]').forEach((b) => b.addEventListener('click', () => { adminEditor.liveEditId = b.getAttribute('data-le-edit'); renderAdminLiveExamTab(container); window.scrollTo({ top: 0, behavior: 'smooth' }); }));
    container.querySelectorAll('[data-le-del]').forEach((b) => b.addEventListener('click', () => {
      const id = b.getAttribute('data-le-del');
      draft.questions = draft.questions.filter((q) => q.id !== id);
      adminEditor.liveSelected = selList.filter((x) => x !== id);
      saveDraft();
      renderAdminLiveExamTab(container);
    }));

    document.getElementById('le-btn-broadcast').addEventListener('click', async () => {
      syncDraftMeta();
      if (!draft.questions.length) { showToast('أضف سؤالاً واحداً على الأقل قبل البث!', 'warning'); return; }
      draft.id = 'le_' + Date.now();
      draft.active = true;
      draft.updatedAt = new Date().toISOString();
      saveDraft();
      _cachedLiveExam = JSON.parse(JSON.stringify(draft));
      storageSet(STORAGE_KEY_LIVE_EXAM_CACHE, _cachedLiveExam);
      if (getFirebaseUrl()) {
        const ok = await cloudPut('liveExam', draft);
        showToast(ok ? 'تم بث الامتحان الفوري لجميع الطلاب الآن!' : 'تعذر البث، تأكد من إضافة liveExam في Firebase Rules.', ok ? 'success' : 'warning');
      } else {
        showToast('تم حفظ البث محلياً.', 'success');
      }
      renderAdminLiveExamTab(container);
    });

    document.getElementById('le-btn-stop').addEventListener('click', async () => {
      draft.active = false;
      saveDraft();
      _cachedLiveExam = JSON.parse(JSON.stringify(draft));
      storageSet(STORAGE_KEY_LIVE_EXAM_CACHE, _cachedLiveExam);
      if (getFirebaseUrl()) await cloudPut('liveExam/active', false);
      showToast('تم إيقاف بث الامتحان الفوري.', 'info');
      renderAdminLiveExamTab(container);
    });

    const loadLiveStats = async () => {
      const aw = document.getElementById('le-active-wrap');
      const lw = document.getElementById('le-locks-wrap');
      const rw = document.getElementById('le-results-wrap');
      if (!aw || !lw || !rw) return;
      if (!getFirebaseUrl()) { aw.innerHTML = '<p class="text-xs text-slate-400">يتطلب ربط Firebase لعرض الطلاب المباشرين.</p>'; return; }
      const [actives, locks, res] = await Promise.all([
        cloudGet(`liveExamActive/${draft.id}`),
        cloudGet(`liveExamLocks/${draft.id}`),
        cloudGet(`liveExamResults/${draft.id}`)
      ]);
      const actArr = actives && typeof actives === 'object' ? Object.values(actives).filter((x) => x && x.n) : [];
      aw.innerHTML = `<p class="text-xs font-extrabold text-sky-700">الطلاب داخل الامتحان الآن (${actArr.length}):</p>` + (
        actArr.length === 0 ? '<p class="text-xs text-slate-400">لم يدخل أي طالب الامتحان بعد.</p>' : `<div class="flex flex-wrap gap-1.5">${actArr.map((a) => `<span class="px-2.5 py-1 rounded-full bg-sky-50 border border-sky-200 text-sky-900 text-xs font-bold">${escapeHtml(a.n)}${a.sp ? ` (${escapeHtml(a.sp)})` : ''}</span>`).join('')}</div>`
      );
      const lockArr = locks && typeof locks === 'object' ? Object.entries(locks).filter(([, v]) => v && v.locked) : [];
      lw.innerHTML = `<p class="text-xs font-extrabold text-rose-700">الطلاب المزالون بسبب الخروج (${lockArr.length}):</p>` + (
        lockArr.length === 0 ? '<p class="text-xs text-slate-400">لا يوجد طلاب خارج الامتحان حالياً.</p>' : lockArr.map(([uk, v]) => `
          <div class="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs">
            <span class="font-bold text-slate-900">${escapeHtml(v.name || uk)} ${v.spec ? `(${escapeHtml(v.spec)})` : ''}</span>
            <button type="button" data-le-unlock="${escapeHtml(uk)}" class="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold">السماح بالدخول مجدداً</button>
          </div>
        `).join('')
      );
      lw.querySelectorAll('[data-le-unlock]').forEach((b) => b.addEventListener('click', async () => {
        const uk = b.getAttribute('data-le-unlock');
        await cloudPut(`liveExamLocks/${draft.id}/${uk}`, null);
        showToast('تم السماح للطالب بالدخول مجدداً بنجاح!', 'success');
        loadLiveStats();
      }));

      const resArr = res && typeof res === 'object' ? Object.values(res) : [];
      resArr.sort((a, b) => (b.s - a.s) || ((a.sec || 99999) - (b.sec || 99999)));
      rw.innerHTML = `<p class="text-xs font-extrabold text-emerald-700 pt-2">ترتيب الطلاب الذين أنهوا الامتحان (${resArr.length}):</p>` + (
        resArr.length === 0 ? '<p class="text-xs text-slate-400">لا توجد نتائج مرسلة بعد.</p>' : resArr.map((r, i) => `
          <div class="flex items-center justify-between p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs">
            <span class="font-bold text-slate-900">${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`} ${escapeHtml(r.n)} ${r.sp ? `(${escapeHtml(r.sp)})` : ''}</span>
            <span class="font-extrabold text-emerald-700">${r.s}/${r.t} • ${r.sec || 0}ث</span>
          </div>
        `).join('')
      );
    };
    loadLiveStats();
    const rf = document.getElementById('le-refresh-live');
    if (rf) rf.addEventListener('click', loadLiveStats);
    try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
  }

  async function renderAdminLeadersTab(container) {
    const targets = [
      ...appData.courses.filter((c) => !c.isSpecialGroup),
      ...appData.individualSports
    ];
    container.innerHTML = `
      <div class="floating-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-lg font-extrabold text-slate-900">الثلاثة الأوائل في الامتحانات النهائية</h3>
            <p class="text-xs text-slate-500 mt-0.5">يُجلب الترتيب عند فتح هذه الصفحة فقط لتوفير استهلاك Firebase.</p>
          </div>
          <button id="btn-refresh-leaders" class="px-4 py-2 rounded-xl bg-sky-600 text-white font-bold text-xs">تحديث النتائج</button>
        </div>
        <div id="leaders-stats" class="grid grid-cols-3 gap-2.5 text-center"></div>
        <div id="leaders-grid" class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <p class="text-sm text-slate-500 col-span-full text-center py-6">جاري تحميل الأوائل...</p>
        </div>
      </div>
    `;
    const load = async () => {
      const grid = document.getElementById('leaders-grid');
      if (!grid) return;
      const allLb = getFirebaseUrl() ? await cloudGet('leaderboards') : null;
      let totalAttempts = 0, sumPct = 0;
      if (allLb) {
        Object.values(allLb).forEach((m) => {
          if (!m) return;
          Object.values(m).forEach((r) => {
            if (r && r.t > 0) { totalAttempts++; sumPct += (r.s / r.t) * 100; }
          });
        });
      }
      const avgPct = totalAttempts > 0 ? Math.round(sumPct / totalAttempts) : 0;
      const statsEl = document.getElementById('leaders-stats');
      if (statsEl) {
        statsEl.innerHTML = `
          <div class="rounded-2xl bg-sky-50 border border-sky-200 p-3"><p class="text-[11px] font-bold text-slate-500">المقررات المتاحة</p><p class="text-xl font-extrabold text-sky-700">${targets.length}</p></div>
          <div class="rounded-2xl bg-emerald-50 border border-emerald-200 p-3"><p class="text-[11px] font-bold text-slate-500">إجمالي المحاولات</p><p class="text-xl font-extrabold text-emerald-700">${totalAttempts}</p></div>
          <div class="rounded-2xl bg-amber-50 border border-amber-200 p-3"><p class="text-[11px] font-bold text-slate-500">متوسط الدرجات</p><p class="text-xl font-extrabold text-amber-700">${avgPct}%</p></div>
        `;
      }
      grid.innerHTML = targets.map((t) => {
        const raw = allLb && allLb[t.id] ? Object.values(allLb[t.id]) : [];
        raw.sort((a, b) => (b.s - a.s) || ((a.sec || 99999) - (b.sec || 99999)));
        const top3 = raw.slice(0, 3);
        return `
          <div class="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
            <div class="flex items-center justify-between">
              <h4 class="font-extrabold text-slate-900 text-sm">${escapeHtml(t.title)}</h4>
              <span class="text-[11px] font-bold text-slate-500">${raw.length} طالب</span>
            </div>
            ${top3.length === 0 ? '<p class="text-xs text-slate-400">لا توجد نتائج مسجلة بعد.</p>' : top3.map((x, i) => `
              <div class="flex items-center justify-between bg-white rounded-xl px-3 py-2 border border-slate-200 text-xs">
                <div class="flex items-center gap-2 font-bold text-slate-900">
                  <span>${i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'}</span>
                  <span>${escapeHtml(x.n)}</span>
                  ${x.sp ? `<span class="text-[10px] text-slate-500">(${escapeHtml(x.sp)})</span>` : ''}
                </div>
                <span class="font-extrabold text-emerald-600">${x.s}/${x.t} • ${x.sec || 0}ث</span>
              </div>
            `).join('')}
          </div>
        `;
      }).join('');
    };
    load();
    const rf = document.getElementById('btn-refresh-leaders');
    if (rf) rf.addEventListener('click', load);
  }

  // --- Admin Settings Tab ---
  function renderAdminSettingsTab(container) {
    container.innerHTML = `
      <form id="adm-settings-form" class="floating-card rounded-3xl p-6 space-y-4">
        <h3 class="text-lg font-extrabold text-slate-900">إعدادات الموقع والتواصل</h3>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <input id="set-owner" type="text" dir="ltr" value="${escapeHtml(appData.settings.ownerName)}" placeholder="اسم المالك" class="px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold" />
          <input id="set-faculty" type="text" value="${escapeHtml(appData.settings.facultyTitle)}" placeholder="اسم الكلية" class="px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold" />
          <input id="set-subtitle" type="text" value="${escapeHtml(appData.settings.subtitle)}" placeholder="الفرقة والقسم" class="px-3.5 py-2.5 rounded-xl border border-slate-300" />
          <input id="set-tg-user" type="text" dir="ltr" value="${escapeHtml(appData.settings.telegramUsername)}" placeholder="معرف تيليجرام" class="px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold" />
          <input id="set-tg-group" type="url" dir="ltr" value="${escapeHtml(appData.settings.telegramGroupUrl || '')}" placeholder="رابط مجموعة تيليجرام (https://t.me/...)" class="sm:col-span-2 px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm" />
        </div>
        <textarea id="set-tg-msg" rows="2" placeholder="رسالة قسم التواصل في الرئيسية" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm">${escapeHtml(appData.settings.telegramMessage)}</textarea>
        <textarea id="set-tg-popup" rows="2" placeholder="رسالة النافذة المنبثقة لمجموعة تيليجرام عند دخول الطالب" class="w-full px-3.5 py-2.5 rounded-xl border border-sky-300 text-sm">${escapeHtml(appData.settings.telegramPopupMsg || '')}</textarea>

        <div class="border-t border-slate-200 pt-4 space-y-3">
          <h4 class="font-extrabold text-slate-900 text-sm flex items-center gap-2"><i data-lucide="message-square-text" class="w-4 h-4 text-sky-600"></i> رسائل النظام وأكواد الفتح (تعديل كامل)</h4>
          <input id="set-global-code" type="text" dir="ltr" value="${escapeHtml(appData.settings.globalAccessCode || '')}" placeholder="كود فتح عام احتياطي لكل المقررات/التحقق من تيليجرام (اختياري)" class="w-full px-3.5 py-2.5 rounded-xl border border-amber-300 bg-amber-50/40 font-mono font-bold text-sm" />
          <textarea id="set-msg-before" rows="2" placeholder="رسالة عند الضغط على مقرر مغلق لم يأتِ موعده" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm">${escapeHtml(appData.settings.msgBeforeOpen || '')}</textarea>
          <label class="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <span class="text-xs font-bold text-slate-700">إظهار زر الانضمام لتيليجرام داخل رسالة المقرر المغلق</span>
            <input id="set-show-tg-before" type="checkbox" class="sr-only" ${appData.settings.showTgOnBeforeOpen !== false ? 'checked' : ''} />
            <span class="adm-switch"></span>
          </label>
          <textarea id="set-msg-code" rows="2" placeholder="رسالة طلب إدخال كود فتح المقرر/الفصل" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm">${escapeHtml(appData.settings.msgEnterCode || '')}</textarea>
          <div class="p-3 rounded-xl bg-amber-50/70 border border-amber-300 space-y-2">
            <p class="text-xs font-extrabold text-amber-900">رسالة تنبيه المستخدم الجديد الإجبارية (الانضمام لجروب التيليجرام أول دخول فقط):</p>
            <input id="set-newuser-tg-title" type="text" value="${escapeHtml(appData.settings.newUserTgAlertTitle || '')}" placeholder="عنوان التنبيه (مثال: تنبيه هام للمستخدم الجديد)" class="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white font-bold text-sm" />
            <textarea id="set-newuser-tg-msg" rows="2" placeholder="محتوى رسالة الانضمام الإجباري للمستخدم الجديد..." class="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-sm">${escapeHtml(appData.settings.newUserTgAlertMsg || '')}</textarea>
          </div>
          <textarea id="set-ban-msg" rows="2" placeholder="رسالة الحظر الافتراضية" class="w-full px-3.5 py-2.5 rounded-xl border border-rose-200 text-sm">${escapeHtml(appData.settings.defaultBanMsg || '')}</textarea>
        </div>

        <div class="border-t border-slate-200 pt-4 space-y-2.5">
          <h4 class="font-extrabold text-slate-900 text-sm flex items-center gap-2"><i data-lucide="shuffle" class="w-4 h-4 text-emerald-600"></i> تبديل ترتيب الأسئلة عشوائياً</h4>
          <label class="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <span class="text-xs font-bold text-slate-700">تبديل ترتيب الأسئلة في امتحانات الفصول</span>
            <input id="set-shuf-ch" type="checkbox" class="sr-only" ${appData.settings.shuffleChapterExams !== false ? 'checked' : ''} />
            <span class="adm-switch"></span>
          </label>
          <label class="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <span class="text-xs font-bold text-slate-700">تبديل ترتيب الأسئلة في امتحان بنك الأسئلة</span>
            <input id="set-shuf-bank" type="checkbox" class="sr-only" ${appData.settings.shuffleQuestionBank !== false ? 'checked' : ''} />
            <span class="adm-switch"></span>
          </label>
          <label class="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <span class="text-xs font-bold text-slate-700">تبديل ترتيب الأسئلة في الامتحان النهائي</span>
            <input id="set-shuf-final" type="checkbox" class="sr-only" ${appData.settings.shuffleFinalExam !== false ? 'checked' : ''} />
            <span class="adm-switch"></span>
          </label>
        </div>

        <div class="flex flex-wrap gap-3 justify-between">
          <div class="flex flex-wrap gap-2">
            <button type="button" id="btn-export-gh-data" class="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm">تصدير data.json لـ GitHub (توفير Firebase)</button>
            <button type="button" id="btn-export-json" class="px-4 py-2.5 rounded-xl bg-slate-900 text-white font-bold text-sm">تصدير نسخة احتياطية</button>
          </div>
          <button type="submit" class="px-6 py-2.5 rounded-xl bg-sky-600 text-white font-bold text-sm">حفظ الإعدادات</button>
        </div>
      </form>

      <div class="floating-card rounded-3xl p-6 space-y-3 mt-5 border border-indigo-200">
        <h3 class="text-lg font-extrabold text-slate-900 flex items-center gap-2">
          <i data-lucide="megaphone" class="w-5 h-5 text-indigo-600"></i>
          <span>بث إشعار منبثق لجميع المستخدمين (Broadcast)</span>
        </h3>
        <p class="text-xs text-slate-600 leading-relaxed">يظهر فوراً لكل طالب في أي شاشة فاتحها. في وضع <strong>إجباري للانضمام</strong> يختفي زر الإلغاء ويُطلب الانضمام لقناة تيليجرام (وإذا كان كود الفتح العام مضبوطاً يُستخدم للتحقق من الانضمام).</p>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input id="bc-title-in" type="text" placeholder="عنوان الإشعار (مثال: تنويه هام)" class="px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold text-sm" />
          <select id="bc-mode-in" class="px-3.5 py-2.5 rounded-xl border border-slate-300 font-bold text-sm bg-white">
            <option value="normal">عادي (تجاهل + موافق)</option>
            <option value="telegram">تيليجرام اختياري (تجاهل + انضمام)</option>
            <option value="forced">تيليجرام إجباري (بدون زر تجاهل)</option>
          </select>
        </div>
        <textarea id="bc-msg-in" rows="2" placeholder="اكتب نص الرسالة التي ستظهر لجميع الطلاب..." class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"></textarea>
        <input id="bc-btn-in" type="text" placeholder="نص الزر الرئيسي (اختياري — مثال: موافق أو انضمام للقناة)" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
        <div class="flex flex-wrap gap-2 justify-end">
          <button type="button" id="btn-bc-clear" class="px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs sm:text-sm">إيقاف وإزالة البث الحالي</button>
          <button type="button" id="btn-bc-send" class="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-xs sm:text-sm shadow">بث الإشعار الآن للجميع</button>
        </div>
      </div>

      <div class="floating-card rounded-3xl p-6 space-y-3 mt-5 border border-sky-200">
        <h3 class="text-lg font-extrabold text-slate-900 flex items-center gap-2">
          <i data-lucide="database" class="w-5 h-5 text-sky-600"></i>
          <span>ربط قاعدة البيانات المباشرة (Firebase Realtime Database)</span>
        </h3>
        <p class="text-xs text-slate-600 leading-relaxed">
          لرؤية <strong>جميع المستخدمين النشطين</strong> على الموقع من كل الهواتف، ولتطبيق <strong>قفل المقررات والتعديلات</strong> فوراً عند كل الطلاب، الصق رابط قاعدة بيانات Firebase المجانية هنا:
        </p>
        <div class="flex flex-col sm:flex-row gap-2.5">
          <input id="set-fb-url" type="url" dir="ltr" value="${escapeHtml(getFirebaseUrl())}" placeholder="https://your-project-default-rtdb.firebaseio.com" class="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono" />
          <button type="button" id="btn-save-fb-url" class="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shrink-0">حفظ ومزامنة الآن</button>
        </div>
      </div>
    `;
    document.getElementById('adm-settings-form').addEventListener('submit', (e) => {
      e.preventDefault();
      appData.settings.ownerName = document.getElementById('set-owner').value.trim() || 'Cap.AbdAlslam Mostafa';
      appData.settings.facultyTitle = document.getElementById('set-faculty').value.trim() || 'كلية علوم الرياضة';
      appData.settings.subtitle = document.getElementById('set-subtitle').value.trim();
      appData.settings.telegramUsername = Sec.sanitizeTelegramHandle(document.getElementById('set-tg-user').value);
      appData.settings.telegramGroupUrl = document.getElementById('set-tg-group').value.trim();
      appData.settings.telegramMessage = document.getElementById('set-tg-msg').value.trim();
      appData.settings.telegramPopupMsg = document.getElementById('set-tg-popup').value.trim();
      appData.settings.globalAccessCode = document.getElementById('set-global-code').value.trim();
      appData.settings.msgBeforeOpen = document.getElementById('set-msg-before').value.trim();
      appData.settings.showTgOnBeforeOpen = !!document.getElementById('set-show-tg-before').checked;
      appData.settings.msgEnterCode = document.getElementById('set-msg-code').value.trim();
      appData.settings.newUserTgAlertTitle = document.getElementById('set-newuser-tg-title').value.trim() || 'تنبيه هام للمستخدم الجديد';
      appData.settings.newUserTgAlertMsg = document.getElementById('set-newuser-tg-msg').value.trim();
      appData.settings.defaultBanMsg = document.getElementById('set-ban-msg').value.trim();
      appData.settings.shuffleChapterExams = !!document.getElementById('set-shuf-ch').checked;
      appData.settings.shuffleQuestionBank = !!document.getElementById('set-shuf-bank').checked;
      appData.settings.shuffleFinalExam = !!document.getElementById('set-shuf-final').checked;
      saveData(); updateHeader(); showToast('تم حفظ الإعدادات والرسائل بنجاح', 'success');
    });
    const _bcSend = document.getElementById('btn-bc-send');
    if (_bcSend) _bcSend.addEventListener('click', async () => {
      const msg = document.getElementById('bc-msg-in').value.trim();
      if (!msg) { showToast('اكتب نص الرسالة أولاً.', 'warning'); return; }
      const payload = {
        id: 'bc_' + Date.now(),
        active: true,
        title: document.getElementById('bc-title-in').value.trim() || 'إشعار هام من المشرف العام',
        message: msg,
        mode: document.getElementById('bc-mode-in').value || 'normal',
        btnLabel: document.getElementById('bc-btn-in').value.trim(),
        at: new Date().toISOString()
      };
      if (getFirebaseUrl()) {
        const ok = await cloudPut('broadcast', payload);
        showToast(ok ? 'تم بث الإشعار لجميع المستخدمين فوراً!' : 'تعذر الإرسال، تأكد من إضافة broadcast في Firebase Rules.', ok ? 'success' : 'warning');
      } else {
        appData.settings.broadcast = payload;
        saveData();
        showToast('تم حفظ الإشعار محلياً.', 'success');
      }
    });
    const _bcClear = document.getElementById('btn-bc-clear');
    if (_bcClear) _bcClear.addEventListener('click', async () => {
      if (getFirebaseUrl()) await cloudPut('broadcast', { active: false, id: 'bc_off_' + Date.now() });
      appData.settings.broadcast = null;
      saveData();
      showToast('تم إيقاف البث الحالي بنجاح.', 'info');
    });
    document.getElementById('btn-save-fb-url').addEventListener('click', async () => {
      const raw = document.getElementById('set-fb-url').value.trim();
      const norm = normalizeFbUrl(raw);
      if (raw && !norm) { showToast('يرجى إدخال رابط HTTPS صحيح يبدأ بـ https://', 'error'); return; }
      storageSet(STORAGE_KEY_FB_URL, norm);
      if (norm) {
        const ok = await cloudPut('portalData', appData);
        updateHeartbeat(true);
        await syncFromCloud(false, true);
        showToast(ok ? 'تم الربط والمزامنة المباشرة بنجاح!' : 'تم حفظ الرابط لكن تعذر الاتصال (تأكد من Rules في Firebase).', ok ? 'success' : 'warning');
      } else {
        showToast('تم إلغاء ربط قاعدة البيانات (الوضع المحلي).', 'info');
      }
    });
    document.getElementById('btn-export-gh-data').addEventListener('click', () => {
      const exportVer = Number(storageGet(STORAGE_KEY_DATA_VER, 0)) || Date.now();
      const payload = JSON.parse(JSON.stringify(appData));
      payload._version = exportVer;
      // Strip redundant HTML bloat inside chapters before writing data.json
      const cleanList = (list) => (list || []).forEach((t) => (t.chapters || []).forEach((c) => {
        if (looksLikeHtml(c.content)) c.content = sanitizeRichHtml(c.content);
      }));
      cleanList(payload.courses);
      cleanList(payload.individualSports);
      const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'data.json'; a.click(); URL.revokeObjectURL(url);
      showToast('تم تنزيل data.json! ارفعه بجانب index.html على GitHub لتصبح قراءة المحتوى 0 MB من Firebase.', 'success');
    });
    document.getElementById('btn-export-json').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(appData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'sports_science_backup.json'; a.click(); URL.revokeObjectURL(url);
      showToast('تم تنزيل النسخة الاحتياطية', 'success');
    });
  }

  // ============================================================
  // BOOTSTRAP
  // ============================================================
  async function initApp() {
    // 1. INSTANT FIRST PAINT (zero blank screen, zero waiting for network!)
    try {
      if (!appData || typeof appData !== 'object' || !Array.isArray(appData.courses)) {
        appData = getDefaultData();
        storageSet(STORAGE_KEY_DATA, appData);
      }
      if (!appData.settings || typeof appData.settings !== 'object') {
        appData.settings = getDefaultData().settings;
      }
      if (!Array.isArray(appData.individualSports)) appData.individualSports = [];
      appData.courses.forEach(normalizeTarget);
      appData.individualSports.forEach(normalizeTarget);
      if (!ipSessions || typeof ipSessions !== 'object') ipSessions = {};
      if (!accountsMap || typeof accountsMap !== 'object') accountsMap = {};
      currentClientIp = getDeviceId();
      // Check any saved session immediately (by device ID or last saved IP key)
      const savedKeys = Object.keys(ipSessions || {});
      const instantSaved = ipSessions[currentClientIp] || (savedKeys.length > 0 ? ipSessions[savedKeys[savedKeys.length - 1]] : null);
      if (instantSaved && instantSaved.name && instantSaved.spec && !Sec.isIpBlocked(currentClientIp)) {
        await registerOrUpdateUser(instantSaved.name, instantSaved.spec);
        navState.view = 'home';
      } else {
        navState.view = 'login';
      }
      render();
    } catch (err) {
      // Bulletproof fallback if anything throws during startup
      try {
        navState.view = 'login';
        render();
      } catch (e2) {
        const root = document.getElementById('app-root');
        if (root) root.innerHTML = '<div style="padding:32px;text-align:center;font-family:Cairo,sans-serif"><h2>حدث خطأ مؤقت</h2><p>يرجى إعادة تحميل الصفحة أو مسح بيانات المتصفح.</p></div>';
      }
    }

    // 2. Parallel non-blocking IP detection + instant lightweight cloud version check
    (async () => {
      try {
        await Promise.allSettled([
          (async () => {
            const realIp = await detectClientIp();
            if (currentUser && realIp) {
              currentClientIp = realIp;
              updateHeartbeat(true);
            }
            await checkMyBlockStatusFromCloud();
          })(),
          syncFromCloud(true, false)
        ]);
      } catch (e) {}
    })();

    // 3. Fast low-bandwidth periodic sync (15s tiny ~15-byte version check) + 5-min away auto-close
    let _awaySinceMs = null;
    let _sessionSleeping = false;
    const AUTO_CLOSE_MS = 5 * 60 * 1000; // 5 minutes
    const _hbTimer = setInterval(() => { if (!_sessionSleeping && !document.hidden) updateHeartbeat(false); }, 180000);
    const _syncTimer = setInterval(() => { if (!_sessionSleeping && !document.hidden) syncFromCloud(true, false); }, 15000);

    function showAutoSleepScreen() {
      _sessionSleeping = true;
      clearChapterCountdown();
      clearInterval(examState.timerInterval);
      const header = document.getElementById('app-header');
      if (header) header.classList.add('hidden');
      const tgBtn = document.getElementById('floating-tg-btn');
      if (tgBtn) tgBtn.classList.add('hidden');
      const root = document.getElementById('app-root');
      if (!root) return;
      root.innerHTML = `
        <div class="min-h-screen flex items-center justify-center p-5 bg-slate-950 text-white text-center">
          <div class="max-w-sm w-full bg-slate-900 border border-slate-700 rounded-3xl p-8 space-y-5 shadow-2xl fade-in">
            <div class="w-16 h-16 mx-auto rounded-2xl bg-sky-500/20 text-sky-300 flex items-center justify-center">
              <i data-lucide="power" class="w-8 h-8"></i>
            </div>
            <h2 class="text-xl font-extrabold">تم إغلاق الجلسة تلقائياً</h2>
            <p class="text-sm text-slate-300 leading-relaxed">خرجت من المتصفح لأكثر من 5 دقائق، فتم إيقاف الاتصال تلقائياً لتخفيف الحمل والحفاظ على سرعة المنصة.</p>
            <button id="btn-wake-session" class="w-full py-3 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-sm shadow">إعادة فتح المنصة</button>
          </div>
        </div>`;
      try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
      const wakeBtn = document.getElementById('btn-wake-session');
      if (wakeBtn) wakeBtn.addEventListener('click', () => {
        _sessionSleeping = false;
        _awaySinceMs = null;
        render();
        if (currentUser) { updateHeartbeat(true); syncFromCloud(true, false); }
      });
    }

    window.addEventListener('pagehide', () => { _awaySinceMs = Date.now(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        _awaySinceMs = Date.now();
        return;
      }
      if (_awaySinceMs && (Date.now() - _awaySinceMs) >= AUTO_CLOSE_MS) {
        showAutoSleepScreen();
        return;
      }
      _awaySinceMs = null;
      if (!_sessionSleeping && currentUser) {
        updateHeartbeat(true);
        syncFromCloud(true, false);
      }
    });
  }

  // Catch any unexpected runtime error so the page never stays blank
  window.addEventListener('error', (ev) => {
    try {
      const root = document.getElementById('app-root');
      if (root && !root.innerHTML.trim()) {
        navState.view = 'login';
        render();
      }
    } catch (e) {}
  });

  window.addEventListener('load', () => {
    try { if (window.lucide && lucide.createIcons) lucide.createIcons(); } catch (e) {}
  });
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})();
