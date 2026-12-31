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
    'radrekap_superadmin_v1',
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
    const cfg = getConfig();
    const url = validateGasUrl(cfg.webAppUrl);

    const state = collectLocalState();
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
  }

  async function pullAll() {
    const cfg = getConfig();
    const url = validateGasUrl(cfg.webAppUrl);

    const res = await fetch(buildGetUrl(url, { action: 'pull', secret: cfg.secret || '' }), {
      method: 'GET',
      redirect: 'follow'
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await safeParseJson(res);
    if (!data.ok) throw new Error(data.error || 'Gagal menarik data dari Google Sheets');

    let restored = 0;
    if (data.state && typeof data.state === 'object') {
      Object.entries(data.state).forEach(([k, v]) => {
        if (!EXCLUDED_KEYS.has(k) && (k.startsWith('radrekap_') || k.startsWith('radjaspel_')) && typeof v === 'string') {
          if (k === 'radrekap_bridge_v1') {
            const curLocal = localStorage.getItem(k);
            if (isSampleBridgeJson(v) && hasRealBridgeJson(curLocal)) {
              return; // Jangan timpa data real lokal dengan simulasi OKT26 dari cloud
            }
          }
          localStorage.setItem(k, v);
          restored++;
        }
      });
    }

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
      supportsRekapSync: data.supportsRekapSync !== undefined ? Boolean(data.supportsRekapSync) : cfg.supportsRekapSync,
      gasVersion: data.version || cfg.gasVersion || '1.0',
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

  global.SiradSync = {
    getConfig,
    saveConfig,
    isConfigured,
    isSampleBridgeJson,
    hasRealBridgeJson,
    collectLocalState,
    ping,
    pushAll,
    pullAll,
    uploadToDrive,
    listDriveRekap,
    listDriveRekapDetailed,
    downloadDriveFile,
    getAuditLog
  };
})(window);
