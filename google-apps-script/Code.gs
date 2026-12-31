/**
 * ============================================================================
 * SIRadSINJAI — Google Apps Script Cloud Sync & Drive Vault Backend (GRATIS)
 * Instalasi Radiologi RSUD Sinjai
 * ============================================================================
 * CARA DEPLOY (3 MENIT):
 * 1. Buka https://script.google.com -> Proyek Baru -> beri nama "SIRadSINJAI_CloudSync"
 * 2. Hapus isi default, lalu tempel seluruh kode ini -> Simpan (Ctrl+S)
 * 3. (Opsional) Ubah API_SECRET di bawah jika ingin memakai kunci sinkronisasi
 * 4. Klik "Terapkan" (Deploy) -> "Deployment baru" -> Jenis: "Aplikasi Web"
 *    - Jalankan sebagai: Saya (akun Google Anda)
 *    - Yang memiliki akses: Siapa saja (Anyone)
 * 5. Klik "Terapkan" -> Izinkan akses Sheets & Drive -> Salin "URL aplikasi web"
 * 6. Tempel URL tersebut di Modul 8 Admin -> Tab "6. Sync Multi-PC (Apps Script)"
 * ============================================================================
 */

const API_SECRET = ''; // Opsional: isi token rahasia misal 'SINJAI2026' (kosongkan jika tanpa token)
const ROOT_FOLDER_NAME = 'SIRadSINJAI_RSUD_Sinjai';
const DB_SHEET_NAME = 'SIRadSINJAI_Cloud_DB';

const FOLDER_MAP = {
  rekap: '01_Rekapitulasi_SIMRS',
  laporan: '02_Pelaporan_PDF',
  sdm: '03_SDM_Kinerja_Jadwal',
  akreditasi: '04_Akreditasi_STARKES',
  logistik: '05_Logistik_BHP_Kontras',
  inventaris: '06_Inventaris_ASPAK_PM',
  jasa: '07_Jasa_Pelayanan',
  klinis: '08_Klinis_TLD_Kontras_Surat'
};

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function checkSecret(provided) {
  if (!API_SECRET) return true;
  return String(provided || '') === String(API_SECRET);
}

function getOrCreateRootFolder() {
  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty('SIRAD_ROOT_FOLDER_ID');
  if (savedId) {
    try {
      const f = DriveApp.getFolderById(savedId);
      if (f && !f.isTrashed()) return f;
    } catch (e) {}
  }
  const iter = DriveApp.getFoldersByName(ROOT_FOLDER_NAME);
  while (iter.hasNext()) {
    const cand = iter.next();
    if (!cand.isTrashed()) {
      props.setProperty('SIRAD_ROOT_FOLDER_ID', cand.getId());
      return cand;
    }
  }
  const folder = DriveApp.createFolder(ROOT_FOLDER_NAME);
  props.setProperty('SIRAD_ROOT_FOLDER_ID', folder.getId());
  return folder;
}

function getOrCreateSubfolder(folderKey) {
  const root = getOrCreateRootFolder();
  const name = FOLDER_MAP[folderKey] || FOLDER_MAP.akreditasi;
  const iter = root.getFoldersByName(name);
  while (iter.hasNext()) {
    const f = iter.next();
    if (!f.isTrashed()) return f;
  }
  return root.createFolder(name);
}

function getOrCreateDb() {
  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty('SIRAD_DB_SHEET_ID');
  let ss = null;
  if (savedId) {
    try {
      const fCheck = DriveApp.getFileById(savedId);
      if (fCheck && !fCheck.isTrashed()) ss = SpreadsheetApp.openById(savedId);
    } catch (e) {}
  }
  if (!ss) {
    const root = getOrCreateRootFolder();
    const files = root.getFilesByName(DB_SHEET_NAME);
    while (files.hasNext()) {
      const cand = files.next();
      if (!cand.isTrashed()) {
        ss = SpreadsheetApp.openById(cand.getId());
        break;
      }
    }
    if (!ss) {
      ss = SpreadsheetApp.create(DB_SHEET_NAME);
      const file = DriveApp.getFileById(ss.getId());
      try { file.moveTo(root); } catch (e) {}
    }
    props.setProperty('SIRAD_DB_SHEET_ID', ss.getId());
  }

  let stateSheet = ss.getSheetByName('StateStore');
  if (!stateSheet) {
    stateSheet = ss.insertSheet('StateStore');
    stateSheet.appendRow(['Key', 'ValueJSON', 'UpdatedAt', 'UpdatedBy']);
  }
  let vaultSheet = ss.getSheetByName('DriveVault');
  if (!vaultSheet) {
    vaultSheet = ss.insertSheet('DriveVault');
    vaultSheet.appendRow(['FileId', 'Title', 'FileName', 'Folder', 'MimeType', 'Size', 'WebViewLink', 'UploadedAt', 'UploadedBy']);
  }
  let auditSheet = ss.getSheetByName('AuditLog');
  if (!auditSheet) {
    auditSheet = ss.insertSheet('AuditLog');
    auditSheet.appendRow(['Timestamp', 'Action', 'Device', 'Detail']);
  }
  return { ss: ss, stateSheet: stateSheet, vaultSheet: vaultSheet, auditSheet: auditSheet };
}

function appendAudit(auditSheet, action, device, detail) {
  auditSheet.appendRow([new Date().toISOString(), action, device || 'Web', detail || '']);
  // Keep last 500 audit rows
  if (auditSheet.getLastRow() > 505) {
    auditSheet.deleteRows(2, auditSheet.getLastRow() - 501);
  }
}

function doGet(e) {
  try {
    const p = (e && e.parameter) || {};
    if (!checkSecret(p.secret)) {
      return jsonOut({ ok: false, error: 'Token rahasia (secret) tidak cocok.' });
    }
    const action = p.action || 'ping';
    const db = getOrCreateDb();
    const root = getOrCreateRootFolder();

    if (action === 'ping') {
      return jsonOut({
        ok: true,
        version: '2.2',
        supportsRekapSync: true,
        app: 'SIRadSINJAI Cloud Sync',
        spreadsheetUrl: db.ss.getUrl(),
        driveFolderUrl: root.getUrl(),
        keysCount: Math.max(0, db.stateSheet.getLastRow() - 1),
        filesCount: Math.max(0, db.vaultSheet.getLastRow() - 1),
        serverTime: new Date().toISOString()
      });
    }

    if (action === 'pull') {
      const state = {};
      const stateRows = db.stateSheet.getDataRange().getValues();
      for (let i = 1; i < stateRows.length; i++) {
        const k = String(stateRows[i][0] || '').trim();
        if (k) state[k] = String(stateRows[i][1] || '');
      }

      const files = [];
      const vaultRows = db.vaultSheet.getDataRange().getValues();
      for (let i = 1; i < vaultRows.length; i++) {
        if (!vaultRows[i][0]) continue;
        files.push({
          driveId: vaultRows[i][0],
          title: vaultRows[i][1],
          name: vaultRows[i][2],
          folder: vaultRows[i][3],
          mimeType: vaultRows[i][4],
          size: Number(vaultRows[i][5] || 0),
          driveLink: vaultRows[i][6],
          createdAt: vaultRows[i][7],
          uploadedBy: vaultRows[i][8]
        });
      }

      const audits = [];
      const auditRows = db.auditSheet.getDataRange().getValues();
      const start = Math.max(1, auditRows.length - 30);
      for (let i = auditRows.length - 1; i >= start; i--) {
        if (!auditRows[i][0]) continue;
        audits.push({
          time: auditRows[i][0],
          action: auditRows[i][1],
          device: auditRows[i][2],
          detail: auditRows[i][3]
        });
      }

      return jsonOut({
        ok: true,
        version: '2.2',
        supportsRekapSync: true,
        state: state,
        files: files,
        audits: audits,
        spreadsheetUrl: db.ss.getUrl(),
        driveFolderUrl: root.getUrl(),
        serverTime: new Date().toISOString()
      });
    }

    if (action === 'listRekap') {
      const seen = {};
      const list = [];
      const isDataFile = function (name, mime) {
        const n = String(name || '').toLowerCase();
        const m = String(mime || '').toLowerCase();
        return /\.(xlsx|xls|csv|txt)$/i.test(n)
          || m.indexOf('spreadsheet') >= 0
          || m.indexOf('excel') >= 0
          || m.indexOf('csv') >= 0;
      };
      const pushFile = function (f, folderLabel, inAppFolder) {
        try {
          if (!f || f.isTrashed()) return;
          const id = f.getId();
          if (seen[id]) return;
          const name = f.getName();
          const mime = f.getMimeType();
          if (!isDataFile(name, mime)) return;
          if (name === DB_SHEET_NAME || id === db.ss.getId()) return;
          seen[id] = true;
          list.push({
            driveId: id,
            name: name,
            mimeType: mime,
            size: f.getSize(),
            folder: folderLabel,
            inAppFolder: Boolean(inAppFolder),
            updatedAt: f.getLastUpdated().toISOString(),
            driveLink: f.getUrl()
          });
        } catch (err) {}
      };
      const scanFolder = function (folderObj, label, depth) {
        try {
          if (!folderObj || folderObj.isTrashed()) return;
          const it = folderObj.getFiles();
          while (it.hasNext()) pushFile(it.next(), label, true);
          if (depth < 2) {
            const subIt = folderObj.getFolders();
            while (subIt.hasNext()) {
              const sub = subIt.next();
              if (!sub.isTrashed()) scanFolder(sub, sub.getName(), depth + 1);
            }
          }
        } catch (scanErr) {}
      };

      // 1. Pindai SEMUA folder SIRadSINJAI_RSUD_Sinjai (tidak hanya 1 ID) + seluruh subfolder
      getOrCreateSubfolder('rekap');
      scanFolder(root, ROOT_FOLDER_NAME, 0);
      const allRoots = DriveApp.getFoldersByName(ROOT_FOLDER_NAME);
      while (allRoots.hasNext()) {
        const rf = allRoots.next();
        if (!rf.isTrashed() && rf.getId() !== root.getId()) scanFolder(rf, ROOT_FOLDER_NAME, 0);
      }

      // 2. Periksa indeks DriveVault sheet
      const vRows = db.vaultSheet.getDataRange().getValues();
      for (let i = 1; i < vRows.length; i++) {
        const fid = String(vRows[i][0] || '').trim();
        const fname = String(vRows[i][2] || '');
        const fmime = String(vRows[i][4] || '');
        if (!fid || seen[fid] || !isDataFile(fname, fmime)) continue;
        try { pushFile(DriveApp.getFileById(fid), String(vRows[i][3] || 'rekap'), true); } catch (err) {}
      }

      const inAppCount = list.length;

      // 3. Pindai juga file Excel/CSV/Google Sheets di seluruh My Drive (maks 40 file terbaru)
      //    agar file 2024/2025/2026 yang diupload di luar folder SIRadSINJAI tetap terdeteksi!
      try {
        const q = "trashed = false and (mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' or mimeType = 'application/vnd.ms-excel' or mimeType = 'application/vnd.google-apps.spreadsheet' or mimeType = 'text/csv')";
        const itAll = DriveApp.searchFiles(q);
        let extra = 0;
        while (itAll.hasNext() && extra < 40) {
          const f = itAll.next();
          const fid = f.getId();
          if (seen[fid] || fid === db.ss.getId() || f.getName() === DB_SHEET_NAME) continue;
          let parentName = 'Google Drive';
          try {
            const parents = f.getParents();
            if (parents.hasNext()) parentName = parents.next().getName();
          } catch (pe) {}
          const looksSimrs = /202[0-9]|simrs|rekap|rad|sinjai|okt|nov|des|jan|feb|mar|apr|mei|jun|jul|agu|sep/i.test(f.getName() + ' ' + parentName);
          pushFile(f, parentName, looksSimrs && parentName.toLowerCase().indexOf('rad') >= 0);
          extra++;
        }
      } catch (searchErr) {}

      list.sort(function (a, b) {
        if (a.inAppFolder !== b.inAppFolder) return a.inAppFolder ? -1 : 1;
        return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
      });
      return jsonOut({
        ok: true,
        version: '2.2',
        rootFolderName: ROOT_FOLDER_NAME,
        driveFolderUrl: root.getUrl(),
        inAppCount: inAppCount,
        otherDriveCount: Math.max(0, list.length - inAppCount),
        files: list,
        serverTime: new Date().toISOString()
      });
    }

    if (action === 'download') {
      const fileId = String(p.fileId || '').trim();
      if (!fileId) return jsonOut({ ok: false, error: 'Parameter fileId wajib diisi.' });
      const file = DriveApp.getFileById(fileId);
      const mime = file.getMimeType();
      const name = file.getName();
      if (mime === MimeType.GOOGLE_SHEETS || mime === 'application/vnd.google-apps.spreadsheet') {
        const ssFile = SpreadsheetApp.openById(fileId);
        const sheets = {};
        const sheetNames = [];
        ssFile.getSheets().forEach(function (sh) {
          const sn = sh.getName();
          const lastR = sh.getLastRow();
          const lastC = sh.getLastColumn();
          if (lastR < 2 || lastC < 2) return;
          sheetNames.push(sn);
          sheets[sn] = sh.getRange(1, 1, lastR, lastC).getDisplayValues();
        });
        return jsonOut({
          ok: true,
          format: 'matrix',
          driveId: fileId,
          fileName: name,
          mimeType: mime,
          updatedAt: file.getLastUpdated().toISOString(),
          sheetNames: sheetNames,
          sheets: sheets
        });
      }
      const fSize = file.getSize();
      if (fSize > 25 * 1024 * 1024) {
        return jsonOut({ ok: false, error: 'Ukuran file "' + name + '" (' + Math.round(fSize / 1048576) + ' MB) melebihi batas 25 MB Apps Script. Gunakan Import SIMRS lokal.' });
      }
      const blob = file.getBlob();
      const bytes = blob.getBytes();
      return jsonOut({
        ok: true,
        format: 'base64',
        driveId: fileId,
        fileName: name,
        mimeType: mime,
        size: bytes.length,
        updatedAt: file.getLastUpdated().toISOString(),
        base64: Utilities.base64Encode(bytes)
      });
    }

    return jsonOut({ ok: false, error: 'Action GET tidak dikenal: ' + action });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    if (!checkSecret(body.secret)) {
      return jsonOut({ ok: false, error: 'Token rahasia (secret) tidak cocok.' });
    }
    const action = body.action || 'push';
    const device = String(body.device || 'PC Radiologi').slice(0, 80);
    const db = getOrCreateDb();

    if (action === 'push') {
      const incoming = body.state || {};
      const keys = Object.keys(incoming).filter(function (k) {
        return k.indexOf('radrekap_') === 0 || k.indexOf('radjaspel_') === 0;
      });
      const existingRows = db.stateSheet.getDataRange().getValues();
      const rowIndexByKey = {};
      for (let i = 1; i < existingRows.length; i++) {
        rowIndexByKey[String(existingRows[i][0])] = i + 1;
      }

      const nowIso = new Date().toISOString();
      let updated = 0;
      keys.forEach(function (k) {
        const val = String(incoming[k] || '');
        // Google Sheets cell limit is 50,000 chars
        if (val.length > 49500) return;
        const rIdx = rowIndexByKey[k];
        if (rIdx) {
          db.stateSheet.getRange(rIdx, 2, 1, 3).setValues([[val, nowIso, device]]);
        } else {
          db.stateSheet.appendRow([k, val, nowIso, device]);
        }
        updated++;
      });

      appendAudit(db.auditSheet, 'CLOUD_PUSH', device, updated + ' dataset disinkronkan (' + (body.note || 'Manual') + ')');
      return jsonOut({
        ok: true,
        updatedKeys: updated,
        spreadsheetUrl: db.ss.getUrl(),
        serverTime: nowIso
      });
    }

    if (action === 'upload') {
      const b64 = String(body.base64 || '');
      const fileName = String(body.fileName || 'dokumen.pdf').slice(0, 140);
      const mimeType = String(body.mimeType || 'application/octet-stream');
      const folderKey = String(body.folder || 'akreditasi');
      const title = String(body.title || fileName).slice(0, 160);
      if (!b64) return jsonOut({ ok: false, error: 'Konten file kosong.' });

      const bytes = Utilities.base64Decode(b64);
      const blob = Utilities.newBlob(bytes, mimeType, fileName);
      const folder = getOrCreateSubfolder(folderKey);
      const created = folder.createFile(blob);
      const nowIso = new Date().toISOString();

      db.vaultSheet.appendRow([
        created.getId(),
        title,
        fileName,
        folderKey,
        mimeType,
        bytes.length,
        created.getUrl(),
        nowIso,
        device
      ]);
      appendAudit(db.auditSheet, 'DRIVE_UPLOAD', device, title + ' -> ' + folder.getName());

      return jsonOut({
        ok: true,
        file: {
          driveId: created.getId(),
          title: title,
          name: fileName,
          folder: folderKey,
          size: bytes.length,
          driveLink: created.getUrl(),
          createdAt: nowIso
        }
      });
    }

    return jsonOut({ ok: false, error: 'Action POST tidak dikenal: ' + action });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}
