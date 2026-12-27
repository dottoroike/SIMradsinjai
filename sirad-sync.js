/**
 * SIRadSINJAI — Multi-PC Cloud Sync Engine (Google Apps Script Bridge)
 * Berjalan 100% di browser statis (GitHub Pages) tanpa server tambahan.
 */
(function (global) {
  'use strict';

  const CFG_KEY = 'radrekap_gas_sync_cfg_v1';
  const AUDIT_KEY = 'radrekap_gas_sync_audit_v1';
  const FILES_KEY = 'radrekap_admin_drive_files_v1';

  const EXCLUDED_KEYS = new Set([
    CFG_KEY,
    'radrekap_hub_auth_v1',
    'radrekap_admin_auth_v1',
    'radjaspel_auth_v1'
  ]);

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
        autoSync: false,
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

  function collectLocalState() {
    const state = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || EXCLUDED_KEYS.has(k)) continue;
      if (k.startsWith('radrekap_') || k.startsWith('radjaspel_')) {
        const v = localStorage.getItem(k);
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

  async function ping(overrideUrl, overrideSecret) {
    const cfg = getConfig();
    const url = (overrideUrl !== undefined ? overrideUrl : cfg.webAppUrl || '').trim();
    const secret = (overrideSecret !== undefined ? overrideSecret : cfg.secret || '').trim();
    if (!url) throw new Error('URL Web App Google Apps Script belum diisi.');

    const res = await fetch(buildGetUrl(url, { action: 'ping', secret }), {
      method: 'GET',
      redirect: 'follow'
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Respon server tidak valid');

    saveConfig({
      lastStatus: 'connected',
      spreadsheetUrl: data.spreadsheetUrl || cfg.spreadsheetUrl,
      driveFolderUrl: data.driveFolderUrl || cfg.driveFolderUrl
    });
    logLocalAudit('GAS_PING_OK', `Terhubung (${data.keysCount || 0} dataset, ${data.filesCount || 0} berkas Drive)`, true);
    return data;
  }

  async function pushAll(note) {
    const cfg = getConfig();
    const url = (cfg.webAppUrl || '').trim();
    if (!url) throw new Error('URL Web App Google Apps Script belum dikonfigurasi di Modul 8 Admin.');

    const state = collectLocalState();
    const payload = {
      action: 'push',
      secret: cfg.secret || '',
      device: cfg.deviceName || 'PC Radiologi',
      note: note || 'Sinkronisasi Manual',
      state
    };

    // Content-Type text/plain avoids CORS preflight on script.google.com
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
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
  }

  async function pullAll() {
    const cfg = getConfig();
    const url = (cfg.webAppUrl || '').trim();
    if (!url) throw new Error('URL Web App Google Apps Script belum dikonfigurasi di Modul 8 Admin.');

    const res = await fetch(buildGetUrl(url, { action: 'pull', secret: cfg.secret || '' }), {
      method: 'GET',
      redirect: 'follow'
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Gagal menarik data dari Google Sheets');

    let restored = 0;
    if (data.state && typeof data.state === 'object') {
      Object.entries(data.state).forEach(([k, v]) => {
        if (!EXCLUDED_KEYS.has(k) && (k.startsWith('radrekap_') || k.startsWith('radjaspel_')) && typeof v === 'string') {
          localStorage.setItem(k, v);
          restored++;
        }
      });
    }

    // Merge Drive file index
    if (Array.isArray(data.files) && data.files.length) {
      const existing = loadJson(FILES_KEY, []);
      const seen = new Set(existing.map((f) => f.driveId).filter(Boolean));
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
        }
      });
      saveJson(FILES_KEY, existing);
    }

    const now = new Date().toISOString();
    saveConfig({
      lastSyncAt: now,
      lastDirection: 'pull',
      lastStatus: 'synced',
      spreadsheetUrl: data.spreadsheetUrl || cfg.spreadsheetUrl,
      driveFolderUrl: data.driveFolderUrl || cfg.driveFolderUrl
    });
    logLocalAudit('CLOUD_PULL', `${restored} dataset & ${(data.files || []).length} indeks Drive ditarik`, true);
    return Object.assign(data, { restoredKeys: restored });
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

  async function uploadToDrive(file, folderKey, title) {
    const cfg = getConfig();
    const url = (cfg.webAppUrl || '').trim();
    if (!url) throw new Error('URL Web App Google Apps Script belum dikonfigurasi.');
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
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Upload Drive gagal');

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
    logLocalAudit('GAS_DRIVE_UPLOAD', `${title || file.name} tersimpan ke Google Drive`, true);
    return data.file;
  }

  function getAuditLog() {
    return loadJson(AUDIT_KEY, []);
  }

  function isConfigured() {
    return Boolean((getConfig().webAppUrl || '').trim());
  }

  global.SiradSync = {
    getConfig,
    saveConfig,
    isConfigured,
    collectLocalState,
    ping,
    pushAll,
    pullAll,
    uploadToDrive,
    getAuditLog
  };
})(window);
