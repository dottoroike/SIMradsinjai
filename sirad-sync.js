/**
 * SIRadSINJAI — Multi-PC Cloud Sync Engine (Google Apps Script Bridge)
 * Berjalan 100% di browser statis (GitHub Pages) tanpa server tambahan.
 * Fitur:
 *  - Link & QR Undangan Staf (#connect=...) tanpa menaruh URL Apps Script di GitHub publik
 *  - Auto-Pull otomatis saat buka halaman / kembali ke tab / berkala tiap 3 menit
 *  - Auto-Push otomatis (debounce 2.5 dtk) saat ada perubahan data di modul mana pun
 *  - Proteksi anti-timpa data simulasi OKT26 terhadap data real SIMRS
 */
(function (global) {
  'use strict';

  const CFG_KEY = 'radrekap_gas_sync_cfg_v1';
  const AUDIT_KEY = 'radrekap_gas_sync_audit_v1';
  const FILES_KEY = 'radrekap_admin_drive_files_v1';
  const LAST_PULL_TS_KEY = 'sirad_last_cloud_pull_ts_v1';

  const EXCLUDED_KEYS = new Set([
    CFG_KEY,
    AUDIT_KEY,
    'radrekap_hub_auth_v1',
    'radrekap_superadmin_v1',
    'radrekap_admin_auth_v1',
    'radjaspel_auth_v1',
    'radrekap_ambient_mood_v1',
    'radrekap_liquid_default_v1'
  ]);

  let isPullingNow = false;
  let isPushingNow = false;
  let autoPushTimer = null;
  let autoSyncStarted = false;

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {}
  }

  function getConfig() {
    return Object.assign(
      {
        webAppUrl: '',
        secret: '',
        deviceName: 'PC Radiologi RSUD Sinjai',
        autoSync: true,
        lastSyncAt: null,
        lastDirection: null,
        lastStatus: 'local',
        spreadsheetUrl: '',
        driveFolderUrl: ''
      },
      loadJson(CFG_KEY, {})
    );
  }

  function saveConfig(patch) {
    const next = Object.assign(getConfig(), patch || {});
    saveJson(CFG_KEY, next);
    try {
      window.dispatchEvent(new CustomEvent('sirad-sync-updated', { detail: next }));
    } catch (e) {}
    return next;
  }

  function logLocalAudit(action, detail, ok) {
    const list = loadJson(AUDIT_KEY, []);
    list.unshift({
      time: new Date().toISOString(),
      action,
      device: getConfig().deviceName || 'Browser',
      detail,
      ok: ok !== false
    });
    saveJson(AUDIT_KEY, list.slice(0, 60));
  }

  function isSampleBridgeJson(str) {
    if (!str || typeof str !== 'string') return false;
    try {
      const obj = JSON.parse(str);
      if (!obj || typeof obj !== 'object') return false;
      if (obj.isSample === true) return true;
      if (/Simulasi OKT26/i.test(String(obj.datasetLabel || ''))) return true;
      return false;
    } catch (e) {
      return false;
    }
  }

  function hasRealBridgeJson(str) {
    if (!str || typeof str !== 'string') return false;
    if (isSampleBridgeJson(str)) return false;
    try {
      const obj = JSON.parse(str);
      return Boolean(obj && obj.simrsSummary && Number(obj.simrsSummary.totalExams || 0) > 0);
    } catch (e) {
      return false;
    }
  }

  function collectLocalState() {
    const state = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || EXCLUDED_KEYS.has(k)) continue;
      if (k.startsWith('radrekap_') || k.startsWith('radjaspel_')) {
        const v = localStorage.getItem(k);
        if (k === 'radrekap_bridge_v1' && isSampleBridgeJson(v)) continue;
        if (typeof v === 'string' && v.length <= 49000) {
          state[k] = v;
        }
      }
    }
    return state;
  }

  function buildGetUrl(baseUrl, params) {
    const sep = baseUrl.includes('?') ? '&' : '?';
    const qs = Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(String(v)))
      .join('&');
    return baseUrl + sep + qs;
  }

  function validateGasUrl(url) {
    const u = String(url || '').trim();
    if (!u) throw new Error('URL Web App Google Apps Script belum diisi.');
    if (!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec(\?.*)?$/i.test(u)) {
      if (u.includes('/dev')) {
        throw new Error('Anda menempel URL "/dev" (uji coba). Gunakan URL Deployment produksi yang berakhiran "/exec".');
      }
      if (!u.startsWith('https://script.google.com/')) {
        throw new Error('URL harus berasal dari Google Apps Script (https://script.google.com/macros/s/.../exec).');
      }
    }
    return u;
  }

  async function safeParseJson(res) {
    const text = await res.text();
    const trimmed = text.trim();
    if (trimmed.startsWith('<') || trimmed.toLowerCase().includes('accounts.google.com')) {
      throw new Error('Google Apps Script meminta login Google. Di script.google.com → Terapkan → Kelola deployment → ubah "Yang memiliki akses" menjadi "Siapa saja (Anyone)", lalu deploy versi baru.');
    }
    try {
      return JSON.parse(trimmed);
    } catch (e) {
      throw new Error('Respon Apps Script bukan JSON valid: ' + trimmed.slice(0, 120));
    }
  }

  /* =========================================================================
   * INVITE LINK / QR CODE ENCODER & AUTO-CONNECT (#connect=...)
   * URL & token hanya dikirim lewat hash fragment (tidak pernah ditulis ke GitHub)
   * ========================================================================= */
  function toBase64Url(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(b64u) {
    let b64 = String(b64u || '').replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function buildInviteUrl(overrideBaseUrl) {
    const cfg = getConfig();
    const url = validateGasUrl(cfg.webAppUrl);
    const payload = { u: url };
    if (cfg.secret) payload.s = cfg.secret;
    const token = toBase64Url(JSON.stringify(payload));
    let base = overrideBaseUrl;
    if (!base) {
      const loc = window.location;
      const dir = loc.pathname.replace(/\/[^/]*$/, '/');
      base = `${loc.origin}${dir}`;
    }
    return `${base.replace(/#.*$/, '')}#connect=${token}`;
  }

  function extractConnectToken() {
    try {
      const hash = String(window.location.hash || '');
      const mh = hash.match(/(?:^#|&)connect=([A-Za-z0-9_-]+)/);
      if (mh && mh[1]) return { token: mh[1], source: 'hash' };
      const qs = new URLSearchParams(window.location.search || '');
      const qt = qs.get('connect');
      if (qt) return { token: qt, source: 'query' };
    } catch (e) {}
    return null;
  }

  function consumeInviteHash() {
    const found = extractConnectToken();
    if (!found) return false;
    try {
      const decoded = JSON.parse(fromBase64Url(found.token));
      const gasUrl = validateGasUrl(decoded && decoded.u);
      const secret = String((decoded && decoded.s) || '').trim();
      saveConfig({
        webAppUrl: gasUrl,
        secret,
        autoSync: true,
        lastStatus: 'connected'
      });
      logLocalAudit('INVITE_CONNECTED', 'Perangkat terhubung otomatis via Link/QR Akses Staf', true);
      // Hapus token dari address bar agar bersih & tidak tersimpan saat di-bookmark
      try {
        const cleanUrl = new URL(window.location.href);
        if (found.source === 'query') cleanUrl.searchParams.delete('connect');
        if (found.source === 'hash') cleanUrl.hash = '';
        window.history.replaceState(null, '', cleanUrl.toString());
      } catch (e) {}
      global.__siradJustConnected = true;
      return true;
    } catch (err) {
      return false;
    }
  }

  /* =========================================================================
   * CORE SYNC API: ping, pushAll, pullAll, uploadToDrive, listDriveRekap, download
   * ========================================================================= */
  async function ping(overrideUrl, overrideSecret) {
    const cfg = getConfig();
    const url = validateGasUrl(overrideUrl !== undefined ? overrideUrl : cfg.webAppUrl);
    const secret = (overrideSecret !== undefined ? overrideSecret : cfg.secret || '').trim();

    const res = await fetch(buildGetUrl(url, { action: 'ping', secret }), {
      method: 'GET',
      redirect: 'follow'
    });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' dari Google Apps Script');
    const data = await safeParseJson(res);
    if (!data.ok) throw new Error(data.error || 'Respon server tidak valid');

    saveConfig({
      webAppUrl: url,
      secret,
      lastStatus: 'connected',
      supportsRekapSync: Boolean(data.supportsRekapSync),
      gasVersion: data.version || '1.0',
      spreadsheetUrl: data.spreadsheetUrl || cfg.spreadsheetUrl,
      driveFolderUrl: data.driveFolderUrl || cfg.driveFolderUrl
    });
    logLocalAudit('GAS_PING_OK', `Terhubung (${data.keysCount || 0} dataset, ${data.filesCount || 0} berkas Drive, v${data.version || '1.0'})`, true);
    return data;
  }

  async function pushAll(note) {
    if (isPushingNow) return { ok: true, skipped: true };
    const cfg = getConfig();
    const url = validateGasUrl(cfg.webAppUrl);

    const state = collectLocalState();
    if (!Object.keys(state).length) return { ok: true, updatedKeys: 0 };

    isPushingNow = true;
    try {
      const payload = {
        action: 'push',
        secret: cfg.secret || '',
        device: cfg.deviceName || 'PC Radiologi',
        note: note || 'Sinkronisasi Manual',
        state
      };

      const res = await fetch(url, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await safeParseJson(res);
      if (!data.ok) throw new Error(data.error || 'Gagal push data ke Google Sheets');

      const now = new Date().toISOString();
      saveConfig({
        lastSyncAt: now,
        lastDirection: 'push',
        lastStatus: 'synced',
        spreadsheetUrl: data.spreadsheetUrl || cfg.spreadsheetUrl
      });
      logLocalAudit('CLOUD_PUSH', `${data.updatedKeys || Object.keys(state).length} dataset terkirim ke Google Sheets`, true);
      return data;
    } finally {
      isPushingNow = false;
    }
  }

  async function pullAll() {
    if (isPullingNow) return { ok: true, skipped: true, restoredKeys: 0, changedKeys: [] };
    const cfg = getConfig();
    const url = validateGasUrl(cfg.webAppUrl);

    isPullingNow = true;
    try {
      const res = await fetch(buildGetUrl(url, { action: 'pull', secret: cfg.secret || '' }), {
        method: 'GET',
        redirect: 'follow'
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await safeParseJson(res);
      if (!data.ok) throw new Error(data.error || 'Gagal menarik data dari Google Sheets');

      let restored = 0;
      const changedKeys = [];
      if (data.state && typeof data.state === 'object') {
        Object.entries(data.state).forEach(([k, v]) => {
          if (!EXCLUDED_KEYS.has(k) && (k.startsWith('radrekap_') || k.startsWith('radjaspel_')) && typeof v === 'string') {
            const curLocal = localStorage.getItem(k);
            if (k === 'radrekap_bridge_v1') {
              if (isSampleBridgeJson(v) && hasRealBridgeJson(curLocal)) {
                return; // Jangan timpa data real lokal dengan simulasi OKT26 dari cloud
              }
            }
            if (curLocal !== v) {
              localStorage.setItem(k, v);
              changedKeys.push(k);
            }
            restored++;
          }
        });
      }

      if (Array.isArray(data.files) && data.files.length) {
        const existing = loadJson(FILES_KEY, []);
        const seen = new Set(existing.map((f) => f.driveId).filter(Boolean));
        let filesAdded = 0;
        data.files.forEach((f) => {
          if (f.driveId && !seen.has(f.driveId)) {
            existing.unshift({
              id: 'gas_' + f.driveId,
              folder: f.folder || 'akreditasi',
              title: f.title || f.name,
              name: f.name,
              size: f.size || 0,
              driveId: f.driveId,
              driveLink: f.driveLink,
              createdAt: f.createdAt || new Date().toISOString()
            });
            seen.add(f.driveId);
            filesAdded++;
          }
        });
        if (filesAdded > 0) {
          saveJson(FILES_KEY, existing);
          changedKeys.push(FILES_KEY);
        }
      }

      const now = new Date().toISOString();
      try { sessionStorage.setItem(LAST_PULL_TS_KEY, String(Date.now())); } catch (e) {}
      saveConfig({
        lastSyncAt: now,
        lastDirection: 'pull',
        lastStatus: 'synced',
        supportsRekapSync: data.supportsRekapSync !== undefined ? Boolean(data.supportsRekapSync) : cfg.supportsRekapSync,
        gasVersion: data.version || cfg.gasVersion || '1.0',
        spreadsheetUrl: data.spreadsheetUrl || cfg.spreadsheetUrl,
        driveFolderUrl: data.driveFolderUrl || cfg.driveFolderUrl
      });
      logLocalAudit('CLOUD_PULL', `${restored} dataset (${changedKeys.length} berubah) & ${(data.files || []).length} indeks Drive ditarik`, true);
      const out = Object.assign(data, { restoredKeys: restored, changedKeys });
      try {
        window.dispatchEvent(new CustomEvent('sirad-cloud-pulled', {
          detail: { changedKeys, restoredKeys: restored, justConnected: Boolean(global.__siradJustConnected) }
        }));
      } catch (e) {}
      return out;
    } finally {
      isPullingNow = false;
    }
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const str = String(reader.result || '');
        const idx = str.indexOf(',');
        resolve(idx >= 0 ? str.slice(idx + 1) : str);
      };
      reader.onerror = () => reject(new Error('Gagal membaca file'));
      reader.readAsDataURL(file);
    });
  }

  async function uploadToDrive(file, folderKey, title, skipSaveList) {
    const cfg = getConfig();
    const url = validateGasUrl(cfg.webAppUrl);
    if (file.size > 12 * 1024 * 1024) {
      throw new Error('Ukuran file maksimal 12 MB untuk upload langsung via Apps Script.');
    }

    const base64 = await fileToBase64(file);
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'upload',
        secret: cfg.secret || '',
        device: cfg.deviceName || 'PC Radiologi',
        folder: folderKey || 'akreditasi',
        title: title || file.name,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64
      })
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await safeParseJson(res);
    if (!data.ok) throw new Error(data.error || 'Upload Drive gagal');

    if (!skipSaveList) {
      const files = loadJson(FILES_KEY, []);
      files.unshift({
        id: 'gas_' + (data.file?.driveId || Date.now()),
        folder: folderKey || 'akreditasi',
        title: title || file.name,
        name: file.name,
        size: file.size,
        driveId: data.file?.driveId || null,
        driveLink: data.file?.driveLink || null,
        createdAt: data.file?.createdAt || new Date().toISOString()
      });
      saveJson(FILES_KEY, files);
    }
    logLocalAudit('GAS_DRIVE_UPLOAD', `${title || file.name} tersimpan ke Google Drive`, true);
    return data.file;
  }

  function makeGasV2Error() {
    const err = new Error('Apps Script di script.google.com masih versi lama (v1) — belum mendukung pindai & tarik file Excel Drive. Buka Admin → Sync Multi-PC, salin Code.gs v2.2, lalu di script.google.com klik Terapkan → Kelola deployment → Edit (pensil) → Versi: Versi baru → Terapkan.');
    err.code = 'NEEDS_GAS_V2';
    saveConfig({ supportsRekapSync: false, gasVersion: '1.0' });
    return err;
  }

  async function listDriveRekapDetailed() {
    const cfg = getConfig();
    const url = validateGasUrl(cfg.webAppUrl);
    const qs = new URLSearchParams({ action: 'listRekap', secret: cfg.secret || '' });
    const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}${qs}`, { method: 'GET', redirect: 'follow' });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' dari Google Apps Script');
    const data = await safeParseJson(res);
    if (!data.ok) {
      if (/tidak dikenal.*listRekap|unknown.*listRekap/i.test(String(data.error || ''))) {
        throw makeGasV2Error();
      }
      throw new Error(data.error || 'Gagal membaca daftar file Rekap di Drive');
    }
    saveConfig({
      supportsRekapSync: true,
      gasVersion: data.version || '2.2',
      driveFolderUrl: data.driveFolderUrl || cfg.driveFolderUrl
    });
    return {
      version: data.version || '2.2',
      rootFolderName: data.rootFolderName || 'SIRadSINJAI_RSUD_Sinjai',
      driveFolderUrl: data.driveFolderUrl || cfg.driveFolderUrl || '',
      inAppCount: Number(data.inAppCount ?? (Array.isArray(data.files) ? data.files.length : 0)),
      otherDriveCount: Number(data.otherDriveCount || 0),
      files: Array.isArray(data.files) ? data.files : []
    };
  }

  async function listDriveRekap() {
    const det = await listDriveRekapDetailed();
    return det.files;
  }

  async function downloadDriveFile(fileId) {
    const cfg = getConfig();
    const url = validateGasUrl(cfg.webAppUrl);
    const qs = new URLSearchParams({ action: 'download', fileId: String(fileId || ''), secret: cfg.secret || '' });
    const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}${qs}`, { method: 'GET', redirect: 'follow' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await safeParseJson(res);
    if (!data.ok) {
      if (/tidak dikenal.*download|unknown.*download/i.test(String(data.error || ''))) {
        throw makeGasV2Error();
      }
      throw new Error(data.error || 'Gagal mengunduh file dari Drive');
    }
    return data;
  }

  function getAuditLog() {
    return loadJson(AUDIT_KEY, []);
  }

  function isConfigured() {
    return Boolean((getConfig().webAppUrl || '').trim());
  }

  /* =========================================================================
   * UNIVERSAL AUTO-SYNC ENGINE (AUTO-PULL + AUTO-PUSH + FLOATING NOTICE)
   * ========================================================================= */
  function showSyncFloatingNotice(message, withReloadBtn) {
    if (typeof document === 'undefined' || !document.body) return;
    let el = document.getElementById('siradAutoSyncNotice');
    if (!el) {
      el = document.createElement('div');
      el.id = 'siradAutoSyncNotice';
      el.style.cssText = 'position:fixed;bottom:16px;right:16px;z-index:9999;max-width:360px;background:rgba(15,23,42,0.93);color:#fff;padding:10px 14px;border-radius:14px;font-family:Inter,system-ui,sans-serif;font-size:12px;font-weight:600;box-shadow:0 16px 36px -12px rgba(15,23,42,0.5);display:flex;align-items:center;gap:10px;backdrop-filter:blur(10px);transition:opacity 0.25s ease;';
      document.body.appendChild(el);
    }
    el.innerHTML = '';
    const txt = document.createElement('span');
    txt.textContent = message;
    el.appendChild(txt);
    if (withReloadBtn) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Muat Ulang';
      btn.style.cssText = 'background:#10b981;color:#fff;border:none;border-radius:8px;padding:4px 9px;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;';
      btn.onclick = () => window.location.reload();
      el.appendChild(btn);
    }
    el.style.opacity = '1';
    clearTimeout(el._hideTmr);
    el._hideTmr = setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => { if (el.style.opacity === '0' && el.parentNode) el.parentNode.removeChild(el); }, 300);
    }, withReloadBtn ? 8000 : 3800);
  }

  function scheduleAutoPush(keyName) {
    if (isPullingNow) return;
    const cfg = getConfig();
    if (!cfg.webAppUrl || cfg.autoSync === false) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    clearTimeout(autoPushTimer);
    autoPushTimer = setTimeout(() => {
      pushAll(`Auto-Sync (${keyName || 'Perubahan'})`).catch(() => {});
    }, 2500);
  }

  function installAutoPushHook() {
    if (typeof Storage === 'undefined' || global.__siradAutoPushInstalled) return;
    global.__siradAutoPushInstalled = true;
    const origSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      const key = String(k || '');
      const val = String(v ?? '');
      const prev = this === localStorage ? this.getItem(key) : null;
      origSet.apply(this, arguments);
      if (this === localStorage && !isPullingNow && prev !== val) {
        if (!EXCLUDED_KEYS.has(key) && (key.startsWith('radrekap_') || key.startsWith('radjaspel_'))) {
          if (key === 'radrekap_bridge_v1' && isSampleBridgeJson(val)) return;
          scheduleAutoPush(key);
        }
      }
    };
  }

  async function autoPullIfStale(maxAgeMs, force) {
    if (!isConfigured()) return null;
    const cfg = getConfig();
    if (!force && cfg.autoSync === false) return null;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
    let lastTs = 0;
    try { lastTs = Number(sessionStorage.getItem(LAST_PULL_TS_KEY) || 0); } catch (e) {}
    if (!force && Date.now() - lastTs < (maxAgeMs || 60000)) return null;
    try {
      const res = await pullAll();
      const justConn = Boolean(global.__siradJustConnected);
      global.__siradJustConnected = false;
      if (justConn) {
        showSyncFloatingNotice(`☁️ Perangkat terhubung otomatis! ${res.restoredKeys || 0} dataset terbaru dimuat ✓`, false);
        // Jika berada di halaman modul non-Beranda, reload ringan sekali agar tampilan langsung menampilkan data cloud
        if (!global.RadHub && res.changedKeys && res.changedKeys.length > 0) {
          setTimeout(() => window.location.reload(), 900);
        }
      } else if (res.changedKeys && res.changedKeys.length > 0) {
        if (!global.RadHub) {
          showSyncFloatingNotice('☁️ Ada pembaruan data terbaru dari Cloud.', true);
        }
      }
      return res;
    } catch (e) {
      return null;
    }
  }

  function startAutoSync() {
    if (autoSyncStarted) return;
    autoSyncStarted = true;
    const justConnected = consumeInviteHash();
    installAutoPushHook();

    const boot = () => {
      if (justConnected) {
        showSyncFloatingNotice('☁️ Menghubungkan perangkat ke SIRadSINJAI Cloud...', false);
        autoPullIfStale(0, true);
      } else if (isConfigured()) {
        // Tarik data terbaru bila lebih dari 60 detik sejak pull terakhir
        autoPullIfStale(60000, false);
      }
    };

    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
      else setTimeout(boot, 50);

      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && isConfigured()) {
          autoPullIfStale(90000, false);
        }
      });

      // Pembaruan latar belakang berkala tiap 3 menit saat tab aktif
      setInterval(() => {
        if (!document.hidden && isConfigured()) {
          autoPullIfStale(175000, false);
        }
      }, 180000);
    }
  }

  global.SiradSync = {
    getConfig,
    saveConfig,
    isConfigured,
    isSampleBridgeJson,
    hasRealBridgeJson,
    buildInviteUrl,
    consumeInviteHash,
    collectLocalState,
    ping,
    pushAll,
    pullAll,
    autoPullIfStale,
    uploadToDrive,
    listDriveRekap,
    listDriveRekapDetailed,
    downloadDriveFile,
    getAuditLog
  };

  startAutoSync();
})(window);
