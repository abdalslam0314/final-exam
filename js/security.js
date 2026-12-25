/* ==========================================================================
   Security Module — Client-Side Protection Layer
   Owner: Cap.AbdAlslam Mostafa
   Features:
   - Salted SHA-256 hash verification (zero plaintext admin credentials in code)
   - Injection / XSS / SQLi pattern detection (WAF-lite)
   - Rate-limiting & brute-force detection
   - IP / Device blocking & unblocking logs
   - Strict HTML escaping & safe URL sanitization
   ========================================================================== */

window.PortalSecurity = (function () {
  'use strict';

  // Salted SHA-256 digests (no plaintext admin credentials stored here)
  const _S = 'FSP3_CAP_ABDALSLAM_2026_SEC_V2';
  const _HN = '5a5ba2e16a6c22c8ac6bf4e50e4aefc8156286ca44d393df5c37cba8cbb9c1ca';
  const _HS = '29efb6d0a6a762d498713a45edec4ddf2247496207841020c7d6e07f6f5222de';
  const _HC = '06c30497db360992f21a6d16476502486684a850bfa2250e2dd70c57baf879ec';

  const STORAGE_KEY_ALERTS = 'fsp_sport_portal_sec_alerts_v2';
  const STORAGE_KEY_BLOCKED = 'fsp_sport_portal_blocked_ips_v2';
  const STORAGE_KEY_ATTEMPTS = 'fsp_sport_portal_login_attempts_v2';

  // Suspicious injection & attack signatures
  const ATTACK_PATTERNS = [
    { type: 'XSS Script Injection', regex: /<\s*script\b|javascript\s*:|vbscript\s*:|on\w+\s*=|<\s*iframe\b|<\s*object\b|<\s*embed\b|document\.cookie|window\.location|eval\s*\(/i },
    { type: 'SQL Injection', regex: /(\bunion\s+all\s+select\b|\bunion\s+select\b|\bselect\b.{1,40}\bfrom\b|\bdrop\s+table\b|\binsert\s+into\b|\bdelete\s+from\b|\bupdate\b.{1,30}\bset\b|'\s*or\s*'?\d+'?\s*=\s*'?\d+'?|"?\s*or\s+1\s*=\s*1|--\s*$|;\s*drop)/i },
    { type: 'Command / Path Traversal', regex: /(\.\.\/|\.\.\\|\/etc\/passwd|cmd\.exe|powershell|bash\s+-c|\$\{jndi:|%3cscript)/i }
  ];

  function safeGet(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }
  function safeSet(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch (e) {
      return false;
    }
  }

  // Constant-time string compare to reduce timing side-channels
  function timingSafeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
      diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
  }

  // SHA-256 via Web Crypto API (works on HTTPS, GitHub Pages, localhost)
  async function sha256Hex(str) {
    if (window.crypto && window.crypto.subtle) {
      const enc = new TextEncoder().encode(str);
      const buf = await window.crypto.subtle.digest('SHA-256', enc);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
    throw new Error('Web Crypto API unavailable (use HTTPS or localhost)');
  }

  async function verifyAdminCredentials(name, spec) {
    try {
      const n = String(name || '').trim();
      const s = String(spec || '').trim();
      const nHash = await sha256Hex(`${_S}::N::${n}`);
      const sHash = await sha256Hex(`${_S}::S::${s}`);
      const cHash = await sha256Hex(`${nHash}::${sHash}::${_S}`);
      return timingSafeEqual(nHash, _HN) && timingSafeEqual(sHash, _HS) && timingSafeEqual(cHash, _HC);
    } catch (e) {
      return false;
    }
  }

  // Detect injection payloads
  function detectThreat(value) {
    const str = String(value || '');
    for (const p of ATTACK_PATTERNS) {
      if (p.regex.test(str)) {
        return { detected: true, type: p.type, sample: str.slice(0, 120) };
      }
    }
    return { detected: false, type: null, sample: '' };
  }

  // HTML Escape (XSS prevention)
  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Safe external URL validator
  function sanitizeTelegramHandle(handle) {
    return String(handle || 'abdalslammostafa').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40) || 'abdalslammostafa';
  }

  // Alerts management
  function getAlerts() {
    return safeGet(STORAGE_KEY_ALERTS, []);
  }
  function logAlert({ ip, type, payload, source, actionTaken }) {
    const alerts = getAlerts();
    alerts.unshift({
      id: 'sec_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      ip: String(ip || 'unknown'),
      type: String(type || 'نشاط مشبوه'),
      payload: String(payload || '').slice(0, 140),
      source: String(source || 'واجهة الدخول'),
      actionTaken: String(actionTaken || 'تم الحظر تلقائياً'),
      time: new Date().toISOString(),
      read: false
    });
    safeSet(STORAGE_KEY_ALERTS, alerts.slice(0, 200));
    return alerts;
  }
  function markAllAlertsRead() {
    const alerts = getAlerts().map((a) => ({ ...a, read: true }));
    safeSet(STORAGE_KEY_ALERTS, alerts);
  }
  function clearAlerts() {
    safeSet(STORAGE_KEY_ALERTS, []);
  }

  // Blocked IPs management
  function getBlockedIps() {
    return safeGet(STORAGE_KEY_BLOCKED, []);
  }
  function isIpBlocked(ip) {
    if (!ip) return false;
    return getBlockedIps().some((item) => item.ip === ip);
  }
  function blockIp(ip, reason = 'محاولة اختراق أو حقن أكواد') {
    if (!ip) return;
    const list = getBlockedIps();
    if (!list.some((item) => item.ip === ip)) {
      list.unshift({
        ip: String(ip),
        reason: String(reason),
        blockedAt: new Date().toISOString()
      });
      safeSet(STORAGE_KEY_BLOCKED, list);
    }
  }
  function unblockIp(ip) {
    const list = getBlockedIps().filter((item) => item.ip !== ip);
    safeSet(STORAGE_KEY_BLOCKED, list);
    // Reset failed login attempts for that IP
    const attempts = safeGet(STORAGE_KEY_ATTEMPTS, {});
    delete attempts[ip];
    safeSet(STORAGE_KEY_ATTEMPTS, attempts);
  }

  // Simple brute-force rate limiter for failed suspicious attempts
  function recordSuspiciousAttempt(ip) {
    const attempts = safeGet(STORAGE_KEY_ATTEMPTS, {});
    const now = Date.now();
    const rec = attempts[ip] || { count: 0, firstAt: now };
    if (now - rec.firstAt > 10 * 60 * 1000) {
      rec.count = 1;
      rec.firstAt = now;
    } else {
      rec.count += 1;
    }
    attempts[ip] = rec;
    safeSet(STORAGE_KEY_ATTEMPTS, attempts);
    return rec.count;
  }

  function getUnreadAlertCount() {
    return getAlerts().filter((a) => !a.read).length;
  }

  return {
    verifyAdminCredentials,
    detectThreat,
    escapeHtml,
    sanitizeTelegramHandle,
    getAlerts,
    logAlert,
    markAllAlertsRead,
    clearAlerts,
    getBlockedIps,
    isIpBlocked,
    blockIp,
    unblockIp,
    recordSuspiciousAttempt,
    getUnreadAlertCount
  };
})();
