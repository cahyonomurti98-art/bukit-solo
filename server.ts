import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import nodemailer from 'nodemailer';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const distDir = path.resolve(__dirname, 'dist');
const hasDist = fs.existsSync(path.join(distDir, 'index.html'));
const isProd =
  process.env.NODE_ENV === 'production' ||
  (hasDist && process.env.npm_lifecycle_event === 'start');

// Rate limiter sederhana in-memory khusus endpoint kirim email (mencegah spam)
const emailRateMap = new Map<string, number[]>();
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 10;

function checkEmailRateLimit(ip: string): boolean {
  const now = Date.now();
  const timestamps = (emailRateMap.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (timestamps.length >= RATE_MAX_REQUESTS) {
    emailRateMap.set(ip, timestamps);
    return false;
  }
  timestamps.push(now);
  emailRateMap.set(ip, timestamps);
  return true;
}

// --- Autentikasi Akun Jabatan Berpassword (Admin & Kepala Gudang) ---
const VALID_ROLES = ['admin', 'kepala_gudang'] as const;
type ValidRole = (typeof VALID_ROLES)[number];

const ROLE_LABELS_MAP: Record<ValidRole, string> = {
  admin: 'Admin',
  kepala_gudang: 'Kepala Gudang',
};

function isValidRole(val: unknown): val is ValidRole {
  return typeof val === 'string' && (VALID_ROLES as readonly string[]).includes(val);
}

const authRateMap = new Map<string, number[]>();
const AUTH_RATE_WINDOW_MS = 10 * 60 * 1000;
const AUTH_RATE_MAX = 20;

function checkAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  const timestamps = (authRateMap.get(ip) || []).filter((t) => now - t < AUTH_RATE_WINDOW_MS);
  if (timestamps.length >= AUTH_RATE_MAX) {
    authRateMap.set(ip, timestamps);
    return false;
  }
  timestamps.push(now);
  authRateMap.set(ip, timestamps);
  return true;
}

function getClientIp(req: express.Request): string {
  return (
    (typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0].trim()
      : req.socket.remoteAddress) || 'unknown'
  );
}

interface SessionRecord {
  role: ValidRole;
  reporterName: string;
  expiresAt: number;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const sessions = new Map<string, SessionRecord>();

function createSession(role: ValidRole, reporterName: string): string {
  const now = Date.now();
  if (sessions.size > 500) {
    for (const [k, v] of sessions.entries()) {
      if (v.expiresAt <= now) sessions.delete(k);
    }
  }
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { role, reporterName, expiresAt: now + SESSION_TTL_MS });
  return token;
}

function getBearerToken(req: express.Request): string | null {
  const header = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const match = header.match(/^Bearer\s+([a-f0-9]{64})$/i);
  return match ? match[1] : null;
}

function getSessionFromRequest(req: express.Request): { token: string; session: SessionRecord } | null {
  const token = getBearerToken(req);
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  return { token, session };
}

const envVaultSecret = (process.env.ACCOUNT_VAULT_KEY || '').trim();
const vaultKeyConfigured = envVaultSecret.length > 0;
const vaultAesKey: Buffer = vaultKeyConfigured
  ? crypto.createHash('sha256').update(envVaultSecret, 'utf8').digest()
  : crypto.randomBytes(32);

function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`scrypt$${salt}$${derivedKey.toString('hex')}`);
    });
  });
}

function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') {
      resolve(false);
      return;
    }
    const [, salt, hexKey] = parts;
    if (!/^[0-9a-f]{32}$/.test(salt) || !/^[0-9a-f]{128}$/.test(hexKey)) {
      resolve(false);
      return;
    }
    crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (err, derivedKey) => {
      if (err) {
        resolve(false);
        return;
      }
      const expected = Buffer.from(hexKey, 'hex');
      if (expected.length !== derivedKey.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(expected, derivedKey));
    });
  });
}

function encryptPasswordForVault(password: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', vaultAesKey, iv);
  const encrypted = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `gcm$${iv.toString('hex')}$${tag.toString('hex')}$${encrypted.toString('hex')}`;
}

function decryptPasswordFromVault(ciphertext: string): { password: string | null; locked: boolean } {
  if (!ciphertext) return { password: null, locked: true };
  const parts = ciphertext.split('$');
  if (parts.length !== 4 || parts[0] !== 'gcm') return { password: null, locked: true };
  const [, ivHex, tagHex, dataHex] = parts;
  if (
    !/^[0-9a-f]{24}$/.test(ivHex) ||
    !/^[0-9a-f]{32}$/.test(tagHex) ||
    !/^[0-9a-f]+$/.test(dataHex)
  ) {
    return { password: null, locked: true };
  }
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      vaultAesKey,
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return { password: decrypted.toString('utf8'), locked: false };
  } catch {
    return { password: null, locked: true };
  }
}

interface FirebaseClientConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

function loadFirebaseConfig(): FirebaseClientConfig {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  const raw = fs.readFileSync(cfgPath, 'utf8');
  return JSON.parse(raw) as FirebaseClientConfig;
}

const fbConfig = loadFirebaseConfig();
const fsBaseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
  fbConfig.projectId
)}/databases/${encodeURIComponent(fbConfig.firestoreDatabaseId)}/documents`;

interface RoleAccountRecord {
  role: ValidRole;
  passwordHash: string;
  encryptedPassword: string;
  updatedBy: string;
  updatedAt?: string;
}

interface FirestoreRestDoc {
  fields?: Record<string, { stringValue?: string; timestampValue?: string }>;
}

async function fetchRoleAccount(role: ValidRole): Promise<RoleAccountRecord | null> {
  const url = `${fsBaseUrl}/role_accounts/${encodeURIComponent(role)}?key=${encodeURIComponent(
    fbConfig.apiKey
  )}`;
  const res = await fetch(url);
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore read failed (${res.status})`);
  }
  const data = (await res.json()) as FirestoreRestDoc;
  const f = data.fields || {};
  const passwordHash = f.passwordHash?.stringValue || '';
  if (!passwordHash) return null;
  return {
    role,
    passwordHash,
    encryptedPassword: f.encryptedPassword?.stringValue || '',
    updatedBy: f.updatedBy?.stringValue || '',
    updatedAt: f.updatedAt?.timestampValue || '',
  };
}

async function saveRoleAccount(params: {
  role: ValidRole;
  passwordHash: string;
  encryptedPassword: string;
  updatedBy: string;
  isCreate: boolean;
}): Promise<{ ok: boolean; alreadyExists?: boolean; status: number }> {
  const docName = `projects/${fbConfig.projectId}/databases/${fbConfig.firestoreDatabaseId}/documents/role_accounts/${params.role}`;
  const commitUrl = `${fsBaseUrl}:commit?key=${encodeURIComponent(fbConfig.apiKey)}`;

  const fields = {
    role: { stringValue: params.role },
    passwordHash: { stringValue: params.passwordHash },
    encryptedPassword: { stringValue: params.encryptedPassword },
    updatedBy: { stringValue: params.updatedBy },
  };

  const writeOp = params.isCreate
    ? {
        update: { name: docName, fields },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
        currentDocument: { exists: false },
      }
    : {
        update: { name: docName, fields },
        updateMask: {
          fieldPaths: ['role', 'passwordHash', 'encryptedPassword', 'updatedBy'],
        },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        currentDocument: { exists: true },
      };

  const res = await fetch(commitUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ writes: [writeOp] }),
  });

  if (res.status === 400 || res.status === 409) {
    const text = await res.text().catch(() => '');
    if (params.isCreate && text.includes('ALREADY_EXISTS')) {
      return { ok: false, alreadyExists: true, status: 409 };
    }
    return { ok: false, status: res.status };
  }

  return { ok: res.ok, status: res.status };
}

function validatePasswordInput(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const val = raw.trim();
  if (val.length < 6 || val.length > 64) return null;
  return val;
}

function escapeHtml(input: unknown): string {
  const str = String(input ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeShortText(input: unknown, maxLen = 120): string {
  return String(input ?? '').trim().slice(0, maxLen);
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

interface ReportInspectionItem {
  category: string;
  targetName: string;
  overallStatus: string;
  reporterName: string;
  notes?: string;
  timeLabel?: string;
}

interface ReportFuelItem {
  unitType: string;
  unitName: string;
  liters: number;
  hourMeter?: string;
  reporterName: string;
  notes?: string;
  timeLabel?: string;
}

interface ReportQueueItem {
  queueNumber: string;
  activityType: string;
  plateNumber: string;
  driverName: string;
  customerName?: string;
  deliveryOrderNo?: string;
  doorLocation?: string;
  status: string;
  hasPhoto: boolean;
  reporterName: string;
  timeLabel?: string;
}

interface EmailRecapPayload {
  reportDate: string;
  sentBy: string;
  recipientEmail?: string;
  inspections: ReportInspectionItem[];
  fuelLogs: ReportFuelItem[];
  loadingQueue: ReportQueueItem[];
  aparSummary?: {
    total: number;
    checked: number;
    layak: number;
    perhatian: number;
    rusak: number;
  };
}

function getSmtpConfig() {
  const host = (process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secure =
    String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || port === 465;
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const from = (process.env.SMTP_FROM || user || '').trim();
  const defaultRecipient = (
    process.env.HEAD_WAREHOUSE_EMAIL || 'yeremia.wirawan@bukitmega.com'
  ).trim();

  const missingVars: string[] = [];
  if (!host) missingVars.push('SMTP_HOST');
  if (!user) missingVars.push('SMTP_USER');
  if (!pass) missingVars.push('SMTP_PASS');

  return {
    configured: missingVars.length === 0,
    missingVars,
    host,
    port: Number.isFinite(port) && port > 0 && port < 65536 ? port : 587,
    secure,
    user,
    pass,
    from,
    defaultRecipient,
  };
}

const CATEGORY_LABELS: Record<string, string> = {
  forklift: 'Cek Forklift',
  genset: 'Cek Genset',
  building: 'Kelayakan Bangunan',
  apar: 'Cek APAR',
  cleaning: 'Kebersihan',
};

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  layak: { label: 'Layak / Baik', color: '#15803D' },
  perhatian: { label: 'Perlu Perhatian', color: '#B45309' },
  rusak: { label: 'Rusak / Bermasalah', color: '#B91C1C' },
  menunggu: { label: 'Menunggu', color: '#4D6659' },
  proses: { label: 'Proses', color: '#B45309' },
  selesai: { label: 'Selesai', color: '#15803D' },
};

function formatStatusCell(status: string): string {
  const meta = STATUS_LABELS[status] || { label: status || '-', color: '#334155' };
  return `<span style="color:${meta.color};font-weight:600;">${escapeHtml(meta.label)}</span>`;
}

function buildEmailHtml(payload: EmailRecapPayload): { html: string; text: string } {
  const dateStr = sanitizeShortText(payload.reportDate, 10);
  const sentBy = sanitizeShortText(payload.sentBy, 80);
  const inspections = Array.isArray(payload.inspections) ? payload.inspections.slice(0, 300) : [];
  const fuelLogs = Array.isArray(payload.fuelLogs) ? payload.fuelLogs.slice(0, 100) : [];
  const queue = Array.isArray(payload.loadingQueue) ? payload.loadingQueue.slice(0, 200) : [];

  const totalSolar = fuelLogs.reduce((sum, f) => sum + (Number(f.liters) || 0), 0);
  const perhatianCount = inspections.filter((i) => i.overallStatus === 'perhatian').length;
  const rusakCount = inspections.filter((i) => i.overallStatus === 'rusak').length;
  const queueDone = queue.filter((q) => q.status === 'selesai').length;

  const grouped: Record<string, ReportInspectionItem[]> = {};
  for (const item of inspections) {
    const key = sanitizeShortText(item.category, 30);
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(item);
  }

  const inspectionSections = Object.keys(CATEGORY_LABELS)
    .map((cat) => {
      const rows = grouped[cat] || [];
      if (rows.length === 0) {
        return `
          <h3 style="margin:24px 0 8px;font-size:15px;color:#0F2419;border-bottom:1px solid #DCE5DF;padding-bottom:6px;">
            ${escapeHtml(CATEGORY_LABELS[cat])} (0 laporan)
          </h3>
          <p style="margin:0 0 12px;font-size:13px;color:#64748B;">Belum ada data pengecekan pada tanggal ini.</p>
        `;
      }
      const trs = rows
        .map(
          (r) => `
          <tr>
            <td style="padding:8px 10px;border-bottom:1px solid #E2E8E4;font-size:13px;color:#0F2419;">${escapeHtml(sanitizeShortText(r.targetName, 100))}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #E2E8E4;font-size:13px;">${formatStatusCell(sanitizeShortText(r.overallStatus, 30))}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #E2E8E4;font-size:13px;color:#334155;">${escapeHtml(sanitizeShortText(r.reporterName, 80))}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #E2E8E4;font-size:13px;color:#475569;">${escapeHtml(sanitizeShortText(r.notes || '-', 250))}</td>
          </tr>`
        )
        .join('');

      return `
        <h3 style="margin:24px 0 8px;font-size:15px;color:#0F2419;border-bottom:1px solid #DCE5DF;padding-bottom:6px;">
          ${escapeHtml(CATEGORY_LABELS[cat])} (${rows.length} laporan)
        </h3>
        <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #DCE5DF;">
          <thead>
            <tr style="background:#EDF3EF;">
              <th align="left" style="padding:8px 10px;font-size:12px;color:#14532D;border-bottom:1px solid #DCE5DF;">Unit / Area</th>
              <th align="left" style="padding:8px 10px;font-size:12px;color:#14532D;border-bottom:1px solid #DCE5DF;">Status</th>
              <th align="left" style="padding:8px 10px;font-size:12px;color:#14532D;border-bottom:1px solid #DCE5DF;">Pelapor</th>
              <th align="left" style="padding:8px 10px;font-size:12px;color:#14532D;border-bottom:1px solid #DCE5DF;">Catatan</th>
            </tr>
          </thead>
          <tbody>${trs}</tbody>
        </table>
      `;
    })
    .join('');

  const fuelRows =
    fuelLogs.length === 0
      ? `<p style="margin:0 0 12px;font-size:13px;color:#64748B;">Tidak ada pengisian solar pada tanggal ini.</p>`
      : `
        <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #DCE5DF;">
          <thead>
            <tr style="background:#EDF3EF;">
              <th align="left" style="padding:8px 10px;font-size:12px;color:#14532D;border-bottom:1px solid #DCE5DF;">Unit</th>
              <th align="right" style="padding:8px 10px;font-size:12px;color:#14532D;border-bottom:1px solid #DCE5DF;">Solar (Liter)</th>
              <th align="left" style="padding:8px 10px;font-size:12px;color:#14532D;border-bottom:1px solid #DCE5DF;">Hour Meter</th>
              <th align="left" style="padding:8px 10px;font-size:12px;color:#14532D;border-bottom:1px solid #DCE5DF;">Pelapor</th>
              <th align="left" style="padding:8px 10px;font-size:12px;color:#14532D;border-bottom:1px solid #DCE5DF;">Catatan</th>
            </tr>
          </thead>
          <tbody>
            ${fuelLogs
              .map(
                (f) => `
              <tr>
                <td style="padding:8px 10px;border-bottom:1px solid #E2E8E4;font-size:13px;color:#0F2419;">${escapeHtml(sanitizeShortText(f.unitName, 100))}</td>
                <td align="right" style="padding:8px 10px;border-bottom:1px solid #E2E8E4;font-size:13px;font-weight:600;color:#0F2419;">${escapeHtml((Number(f.liters) || 0).toFixed(1))} L</td>
                <td style="padding:8px 10px;border-bottom:1px solid #E2E8E4;font-size:13px;color:#334155;">${escapeHtml(sanitizeShortText(f.hourMeter || '-', 40))}</td>
                <td style="padding:8px 10px;border-bottom:1px solid #E2E8E4;font-size:13px;color:#334155;">${escapeHtml(sanitizeShortText(f.reporterName, 80))}</td>
                <td style="padding:8px 10px;border-bottom:1px solid #E2E8E4;font-size:13px;color:#475569;">${escapeHtml(sanitizeShortText(f.notes || '-', 200))}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      `;

  const queueRows =
    queue.length === 0
      ? `<p style="margin:0 0 12px;font-size:13px;color:#64748B;">Tidak ada antrian bongkar muat pada tanggal ini.</p>`
      : `
        <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #DCE5DF;">
          <thead>
            <tr style="background:#EDF3EF;">
              <th align="left" style="padding:8px 10px;font-size:12px;color:#14532D;border-bottom:1px solid #DCE5DF;">No. Antrian</th>
              <th align="left" style="padding:8px 10px;font-size:12px;color:#14532D;border-bottom:1px solid #DCE5DF;">Kegiatan</th>
              <th align="left" style="padding:8px 10px;font-size:12px;color:#14532D;border-bottom:1px solid #DCE5DF;">Lokasi</th>
              <th align="left" style="padding:8px 10px;font-size:12px;color:#14532D;border-bottom:1px solid #DCE5DF;">No. Mobil</th>
              <th align="left" style="padding:8px 10px;font-size:12px;color:#14532D;border-bottom:1px solid #DCE5DF;">Nama Sopir</th>
              <th align="left" style="padding:8px 10px;font-size:12px;color:#14532D;border-bottom:1px solid #DCE5DF;">Customer / Keterangan</th>
              <th align="left" style="padding:8px 10px;font-size:12px;color:#14532D;border-bottom:1px solid #DCE5DF;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${queue
              .map((q) => {
                const isMuat = q.activityType === 'muat';
                const rowBg = isMuat ? '#FFF7ED' : '#EFF6FF';
                const badgeBg = isMuat ? '#C2410C' : '#1D4ED8';
                const customer = sanitizeShortText(q.customerName || '-', 100);
                const doNo = sanitizeShortText(q.deliveryOrderNo || '', 60);
                const door = sanitizeShortText(q.doorLocation || '-', 16) || '-';
                const detailText = isMuat ? customer : doNo ? `SJ: ${doNo}` : '-';
                return `
              <tr style="background:${rowBg};">
                <td style="padding:8px 10px;border-bottom:1px solid #E2E8E4;font-size:13px;font-weight:700;color:${isMuat ? '#9A3412' : '#1E40AF'};">${escapeHtml(sanitizeShortText(q.queueNumber, 20))}</td>
                <td style="padding:8px 10px;border-bottom:1px solid #E2E8E4;font-size:12px;"><span style="display:inline-block;background:${badgeBg};color:#FFFFFF;font-weight:700;padding:2px 8px;border-radius:4px;">${isMuat ? 'MUAT' : 'BONGKAR'}</span></td>
                <td style="padding:8px 10px;border-bottom:1px solid #E2E8E4;font-size:13px;font-weight:600;color:#0F2419;">${escapeHtml(door)}</td>
                <td style="padding:8px 10px;border-bottom:1px solid #E2E8E4;font-size:13px;font-weight:600;color:#0F2419;">${escapeHtml(sanitizeShortText(q.plateNumber, 30))}</td>
                <td style="padding:8px 10px;border-bottom:1px solid #E2E8E4;font-size:13px;color:#334155;">${escapeHtml(sanitizeShortText(q.driverName, 80))}</td>
                <td style="padding:8px 10px;border-bottom:1px solid #E2E8E4;font-size:13px;color:#0F2419;">${escapeHtml(detailText)}</td>
                <td style="padding:8px 10px;border-bottom:1px solid #E2E8E4;font-size:13px;">${formatStatusCell(sanitizeShortText(q.status, 20))}</td>
              </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      `;

  const aparBlock = payload.aparSummary
    ? `<p style="margin:8px 0 0;font-size:13px;color:#4D6659;">
        Status Master APAR (${Number(payload.aparSummary.total) || 18} unit): <strong>${Number(payload.aparSummary.layak) || 0}</strong> Layak ·
        <strong>${Number(payload.aparSummary.perhatian) || 0}</strong> Perlu Perhatian ·
        <strong>${Number(payload.aparSummary.rusak) || 0}</strong> Rusak ·
        <strong>${Number(payload.aparSummary.checked) || 0}/${Number(payload.aparSummary.total) || 18}</strong> sudah dicek.
      </p>`
    : '';

  const html = `
  <!doctype html>
  <html lang="id">
    <body style="margin:0;padding:24px;background:#F5F8F6;font-family:Arial,Helvetica,sans-serif;color:#0F2419;">
      <div style="max-width:760px;margin:0 auto;background:#FFFFFF;border:1px solid #DCE5DF;border-radius:10px;overflow:hidden;">
        <div style="background:#15803D;color:#FFFFFF;padding:20px 24px;">
          <div style="font-size:12px;opacity:0.9;">Rekap Laporan Operasional Harian</div>
          <h1 style="margin:4px 0 0;font-size:22px;font-weight:700;">Operasional BMA Solo</h1>
          <div style="margin-top:6px;font-size:13px;opacity:0.95;">Tanggal Laporan: <strong>${escapeHtml(dateStr)}</strong> &middot; Dikirim oleh: <strong>${escapeHtml(sentBy)}</strong></div>
        </div>
        <div style="padding:24px;">
          <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-bottom:16px;">
            <tr>
              <td width="25%" style="padding:12px;border:1px solid #DCE5DF;background:#F5F8F6;">
                <div style="font-size:11px;color:#4D6659;">Total Cek Hari Ini</div>
                <div style="font-size:20px;font-weight:700;color:#0F2419;margin-top:2px;">${inspections.length}</div>
              </td>
              <td width="25%" style="padding:12px;border:1px solid #DCE5DF;background:#F5F8F6;">
                <div style="font-size:11px;color:#4D6659;">Temuan (Perhatian/Rusak)</div>
                <div style="font-size:20px;font-weight:700;color:${perhatianCount + rusakCount > 0 ? '#B45309' : '#15803D'};margin-top:2px;">${perhatianCount + rusakCount}</div>
              </td>
              <td width="25%" style="padding:12px;border:1px solid #DCE5DF;background:#F5F8F6;">
                <div style="font-size:11px;color:#4D6659;">Total Isi Solar</div>
                <div style="font-size:20px;font-weight:700;color:#0F2419;margin-top:2px;">${totalSolar.toFixed(1)} L</div>
              </td>
              <td width="25%" style="padding:12px;border:1px solid #DCE5DF;background:#F5F8F6;">
                <div style="font-size:11px;color:#4D6659;">Antrian Bongkar Muat</div>
                <div style="font-size:20px;font-weight:700;color:#0F2419;margin-top:2px;">${queueDone}/${queue.length} Selesai</div>
              </td>
            </tr>
          </table>
          ${aparBlock}

          ${inspectionSections}

          <h3 style="margin:24px 0 8px;font-size:15px;color:#0F2419;border-bottom:1px solid #DCE5DF;padding-bottom:6px;">
            Pengisian Solar Forklift &amp; Genset (${fuelLogs.length} catatan &middot; ${totalSolar.toFixed(1)} Liter)
          </h3>
          ${fuelRows}

          <h3 style="margin:24px 0 8px;font-size:15px;color:#0F2419;border-bottom:1px solid #DCE5DF;padding-bottom:6px;">
            Antrian Bongkar Muat (${queue.length} kendaraan)
          </h3>
          ${queueRows}

          <p style="margin:28px 0 0;font-size:12px;color:#64748B;border-top:1px solid #DCE5DF;padding-top:12px;">
            Email ini dikirim melalui aplikasi Operasional BMA Solo. Foto surat jalan tersimpan pada database aplikasi untuk ditinjau kapan saja.
          </p>
        </div>
      </div>
    </body>
  </html>`;

  const text = [
    `REKAP HARIAN OPERASIONAL BMA SOLO`,
    `Tanggal: ${dateStr}`,
    `Dikirim oleh: ${sentBy}`,
    ``,
    `Ringkasan:`,
    `- Total pengecekan: ${inspections.length}`,
    `- Temuan perlu perhatian/rusak: ${perhatianCount + rusakCount}`,
    `- Total isi solar: ${totalSolar.toFixed(1)} Liter (${fuelLogs.length} catatan)`,
    `- Antrian bongkar muat: ${queueDone}/${queue.length} selesai`,
  ].join('\n');

  return { html, text };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  app.get('/healthz', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  // --- Endpoint Autentikasi Password per Jabatan ---

  app.get('/api/auth/status', async (_req, res) => {
    try {
      const results = await Promise.all(
        VALID_ROLES.map(async (role) => {
          const rec = await fetchRoleAccount(role);
          return [
            role,
            {
              configured: Boolean(rec),
              updatedBy: rec?.updatedBy || '',
              updatedAt: rec?.updatedAt || '',
            },
          ] as const;
        })
      );
      res.json({
        ok: true,
        roles: Object.fromEntries(results),
      });
    } catch (err) {
      console.error('Auth status error:', err instanceof Error ? err.message : 'unknown');
      res.status(502).json({ ok: false, error: 'Gagal memeriksa status akun jabatan.' });
    }
  });

  app.post('/api/auth/setup', async (req, res) => {
    if (!checkAuthRateLimit(getClientIp(req))) {
      res.status(429).json({ ok: false, error: 'Terlalu banyak percobaan. Coba beberapa menit lagi.' });
      return;
    }
    const body = req.body as Record<string, unknown> | null;
    if (!body || !isValidRole(body.role)) {
      res.status(400).json({ ok: false, error: 'Jabatan tidak valid.' });
      return;
    }
    const reporterName = sanitizeShortText(body.reporterName, 80);
    if (reporterName.length < 2) {
      res.status(400).json({ ok: false, error: 'Nama pelapor minimal 2 karakter.' });
      return;
    }
    const password = validatePasswordInput(body.password);
    if (!password) {
      res.status(400).json({ ok: false, error: 'Password minimal 6 dan maksimal 64 karakter.' });
      return;
    }

    try {
      const existing = await fetchRoleAccount(body.role);
      if (existing) {
        res.status(409).json({
          ok: false,
          error: `Password untuk akun ${ROLE_LABELS_MAP[body.role]} sudah diatur. Silakan masuk dengan password tersebut.`,
        });
        return;
      }

      const passwordHash = await hashPassword(password);
      const encryptedPassword = encryptPasswordForVault(password);
      const saved = await saveRoleAccount({
        role: body.role,
        passwordHash,
        encryptedPassword,
        updatedBy: reporterName,
        isCreate: true,
      });

      if (saved.alreadyExists) {
        res.status(409).json({
          ok: false,
          error: 'Password akun sudah dibuat oleh petugas lain. Silakan masuk.',
        });
        return;
      }
      if (!saved.ok) {
        res.status(502).json({ ok: false, error: 'Gagal menyimpan password awal ke database.' });
        return;
      }

      const token = createSession(body.role, reporterName);
      res.json({ ok: true, token, role: body.role, reporterName });
    } catch (err) {
      console.error('Auth setup error:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ ok: false, error: 'Terjadi kesalahan saat membuat password awal.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    if (!checkAuthRateLimit(getClientIp(req))) {
      res.status(429).json({ ok: false, error: 'Terlalu banyak percobaan login. Coba beberapa menit lagi.' });
      return;
    }
    const body = req.body as Record<string, unknown> | null;
    if (!body || !isValidRole(body.role)) {
      res.status(400).json({ ok: false, error: 'Jabatan tidak valid.' });
      return;
    }
    const reporterName = sanitizeShortText(body.reporterName, 80);
    if (reporterName.length < 2) {
      res.status(400).json({ ok: false, error: 'Nama pelapor minimal 2 karakter.' });
      return;
    }
    const password = typeof body.password === 'string' ? body.password.trim() : '';
    if (!password || password.length > 64) {
      res.status(400).json({ ok: false, error: 'Password wajib diisi.' });
      return;
    }

    try {
      const account = await fetchRoleAccount(body.role);
      if (!account) {
        res.status(404).json({
          ok: false,
          needsSetup: true,
          error: `Akun ${ROLE_LABELS_MAP[body.role]} belum memiliki password. Silakan buat password awal.`,
        });
        return;
      }

      const valid = await verifyPassword(password, account.passwordHash);
      if (!valid) {
        res.status(401).json({ ok: false, error: 'Password salah. Periksa kembali atau hubungi Kepala Gudang.' });
        return;
      }

      const token = createSession(body.role, reporterName);
      res.json({ ok: true, token, role: body.role, reporterName });
    } catch (err) {
      console.error('Auth login error:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ ok: false, error: 'Gagal memverifikasi password.' });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = getBearerToken(req);
    if (token) sessions.delete(token);
    res.json({ ok: true });
  });

  app.post('/api/auth/change-password', async (req, res) => {
    if (!checkAuthRateLimit(getClientIp(req))) {
      res.status(429).json({ ok: false, error: 'Terlalu banyak percobaan. Coba beberapa menit lagi.' });
      return;
    }
    const auth = getSessionFromRequest(req);
    if (!auth) {
      res.status(401).json({ ok: false, error: 'Sesi berakhir. Silakan masuk ulang.' });
      return;
    }
    const body = req.body as Record<string, unknown> | null;
    const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword.trim() : '';
    const newPassword = validatePasswordInput(body?.newPassword);
    if (!currentPassword) {
      res.status(400).json({ ok: false, error: 'Password lama wajib diisi.' });
      return;
    }
    if (!newPassword) {
      res.status(400).json({ ok: false, error: 'Password baru minimal 6 dan maksimal 64 karakter.' });
      return;
    }

    try {
      const account = await fetchRoleAccount(auth.session.role);
      if (!account) {
        res.status(404).json({ ok: false, error: 'Data akun tidak ditemukan.' });
        return;
      }
      const valid = await verifyPassword(currentPassword, account.passwordHash);
      if (!valid) {
        res.status(401).json({ ok: false, error: 'Password lama tidak sesuai.' });
        return;
      }

      const passwordHash = await hashPassword(newPassword);
      const encryptedPassword = encryptPasswordForVault(newPassword);
      const saved = await saveRoleAccount({
        role: auth.session.role,
        passwordHash,
        encryptedPassword,
        updatedBy: auth.session.reporterName,
        isCreate: false,
      });
      if (!saved.ok) {
        res.status(502).json({ ok: false, error: 'Gagal menyimpan password baru.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('Change password error:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ ok: false, error: 'Terjadi kesalahan saat mengganti password.' });
    }
  });

  app.get('/api/auth/admin/passwords', async (req, res) => {
    const auth = getSessionFromRequest(req);
    if (!auth) {
      res.status(401).json({ ok: false, error: 'Sesi berakhir. Silakan masuk ulang.' });
      return;
    }
    if (auth.session.role !== 'kepala_gudang') {
      res.status(403).json({
        ok: false,
        error: 'Hanya Kepala Gudang yang berhak melihat daftar password akun.',
      });
      return;
    }

    try {
      const accounts = await Promise.all(
        VALID_ROLES.map(async (role) => {
          const rec = await fetchRoleAccount(role);
          if (!rec) {
            return {
              role,
              label: ROLE_LABELS_MAP[role],
              configured: false,
              password: null,
              locked: false,
              updatedBy: '',
              updatedAt: '',
            };
          }
          const dec = decryptPasswordFromVault(rec.encryptedPassword);
          return {
            role,
            label: ROLE_LABELS_MAP[role],
            configured: true,
            password: dec.password,
            locked: dec.locked,
            updatedBy: rec.updatedBy,
            updatedAt: rec.updatedAt || '',
          };
        })
      );
      res.json({ ok: true, vaultKeyConfigured, accounts });
    } catch (err) {
      console.error('Admin passwords list error:', err instanceof Error ? err.message : 'unknown');
      res.status(502).json({ ok: false, error: 'Gagal memuat daftar password akun.' });
    }
  });

  app.post('/api/auth/admin/set-password', async (req, res) => {
    const auth = getSessionFromRequest(req);
    if (!auth) {
      res.status(401).json({ ok: false, error: 'Sesi berakhir. Silakan masuk ulang.' });
      return;
    }
    if (auth.session.role !== 'kepala_gudang') {
      res.status(403).json({
        ok: false,
        error: 'Hanya Kepala Gudang yang berhak mengatur password akun lain.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    if (!body || !isValidRole(body.targetRole)) {
      res.status(400).json({ ok: false, error: 'Akun jabatan tujuan tidak valid.' });
      return;
    }
    const newPassword = validatePasswordInput(body.newPassword);
    if (!newPassword) {
      res.status(400).json({ ok: false, error: 'Password baru minimal 6 dan maksimal 64 karakter.' });
      return;
    }

    try {
      const existing = await fetchRoleAccount(body.targetRole);
      const passwordHash = await hashPassword(newPassword);
      const encryptedPassword = encryptPasswordForVault(newPassword);
      const saved = await saveRoleAccount({
        role: body.targetRole,
        passwordHash,
        encryptedPassword,
        updatedBy: auth.session.reporterName,
        isCreate: !existing,
      });
      if (!saved.ok) {
        res.status(502).json({ ok: false, error: 'Gagal menyimpan password akun.' });
        return;
      }
      res.json({ ok: true, targetRole: body.targetRole });
    } catch (err) {
      console.error('Admin set password error:', err instanceof Error ? err.message : 'unknown');
      res.status(500).json({ ok: false, error: 'Terjadi kesalahan saat mengatur password.' });
    }
  });

  app.get('/api/email/status', (_req, res) => {
    const cfg = getSmtpConfig();
    res.json({
      configured: cfg.configured,
      defaultRecipient: cfg.defaultRecipient,
      missingVars: cfg.missingVars,
    });
  });

  app.post('/api/reports/send-email', async (req, res) => {
    const clientIp =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.socket.remoteAddress) || 'unknown';

    if (!checkEmailRateLimit(clientIp)) {
      res.status(429).json({
        ok: false,
        error: 'Terlalu banyak permintaan kirim email. Coba lagi dalam beberapa menit.',
      });
      return;
    }

    const cfg = getSmtpConfig();
    const body = req.body as Partial<EmailRecapPayload> | null;

    if (!body || typeof body !== 'object') {
      res.status(400).json({ ok: false, error: 'Payload laporan tidak valid.' });
      return;
    }

    const reportDate = sanitizeShortText(body.reportDate, 10);
    if (!DATE_REGEX.test(reportDate)) {
      res.status(400).json({ ok: false, error: 'Format tanggal laporan harus YYYY-MM-DD.' });
      return;
    }

    const sentBy = sanitizeShortText(body.sentBy, 80);
    if (sentBy.length < 2) {
      res.status(400).json({ ok: false, error: 'Nama pelapor/pengirim wajib diisi.' });
      return;
    }

    const recipient = sanitizeShortText(body.recipientEmail || cfg.defaultRecipient, 160);
    if (!EMAIL_REGEX.test(recipient)) {
      res.status(400).json({
        ok: false,
        error: 'Alamat email Kepala Gudang tidak valid atau belum diatur.',
      });
      return;
    }

    if (!cfg.configured) {
      res.status(503).json({
        ok: false,
        error: `Server email SMTP belum dikonfigurasi (${cfg.missingVars.join(', ')} belum diisi di Secrets).`,
        missingVars: cfg.missingVars,
      });
      return;
    }

    try {
      const transporter = nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        auth: {
          user: cfg.user,
          pass: cfg.pass,
        },
        connectionTimeout: 12000,
        greetingTimeout: 10000,
      });

      const { html, text } = buildEmailHtml({
        reportDate,
        sentBy,
        recipientEmail: recipient,
        inspections: Array.isArray(body.inspections) ? body.inspections : [],
        fuelLogs: Array.isArray(body.fuelLogs) ? body.fuelLogs : [],
        loadingQueue: Array.isArray(body.loadingQueue) ? body.loadingQueue : [],
        aparSummary: body.aparSummary,
      });

      const info = await transporter.sendMail({
        from: cfg.from || cfg.user,
        to: recipient,
        subject: `[Operasional BMA Solo] Rekap Laporan Harian - ${reportDate}`,
        text,
        html,
      });

      res.json({
        ok: true,
        messageId: info.messageId,
        recipient,
        reportDate,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal mengirim email via SMTP.';
      console.error('SMTP send error:', message);
      res.status(502).json({
        ok: false,
        error: 'Gagal mengirim email melalui server SMTP. Periksa host, port, dan kredensial SMTP Anda.',
      });
    }
  });

  app.post('/api/reports/send-gmail', async (req, res) => {
    const clientIp =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.socket.remoteAddress) || 'unknown';

    if (!checkEmailRateLimit(clientIp)) {
      res.status(429).json({
        ok: false,
        error: 'Terlalu banyak permintaan kirim email. Coba lagi dalam beberapa menit.',
      });
      return;
    }

    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    const match = authHeader.match(/^Bearer\s+([^\s]+)$/);
    if (!match || !match[1]) {
      res.status(401).json({
        ok: false,
        tokenExpired: true,
        error: 'Akun Gmail belum terhubung. Silakan masuk dengan Google terlebih dahulu.',
      });
      return;
    }
    const accessToken = match[1];

    const body = req.body as Partial<EmailRecapPayload> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ ok: false, error: 'Payload laporan tidak valid.' });
      return;
    }

    const reportDate = sanitizeShortText(body.reportDate, 10);
    if (!DATE_REGEX.test(reportDate)) {
      res.status(400).json({ ok: false, error: 'Format tanggal laporan harus YYYY-MM-DD.' });
      return;
    }

    const sentBy = sanitizeShortText(body.sentBy, 80);
    if (sentBy.length < 2) {
      res.status(400).json({ ok: false, error: 'Nama pelapor/pengirim wajib diisi.' });
      return;
    }

    const cfg = getSmtpConfig();
    const recipient = sanitizeShortText(body.recipientEmail || cfg.defaultRecipient, 160).replace(
      /[\r\n]/g,
      ''
    );
    if (!EMAIL_REGEX.test(recipient)) {
      res.status(400).json({
        ok: false,
        error: 'Alamat email Kepala Gudang tidak valid.',
      });
      return;
    }

    try {
      const { html } = buildEmailHtml({
        reportDate,
        sentBy,
        recipientEmail: recipient,
        inspections: Array.isArray(body.inspections) ? body.inspections : [],
        fuelLogs: Array.isArray(body.fuelLogs) ? body.fuelLogs : [],
        loadingQueue: Array.isArray(body.loadingQueue) ? body.loadingQueue : [],
        aparSummary: body.aparSummary,
      });

      const subject = `[Operasional BMA Solo] Rekap Laporan Harian - ${reportDate}`;
      const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, 'utf-8').toString('base64')}?=`;
      const encodedHtml = Buffer.from(html, 'utf-8').toString('base64');

      const mimeMessage = [
        `To: ${recipient}`,
        `Subject: ${encodedSubject}`,
        'MIME-Version: 1.0',
        'Content-Type: text/html; charset="UTF-8"',
        'Content-Transfer-Encoding: base64',
        '',
        encodedHtml,
      ].join('\r\n');

      const raw = Buffer.from(mimeMessage, 'utf-8')
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');

      const gmailRes = await fetch(
        'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ raw }),
        }
      );

      if (gmailRes.status === 401 || gmailRes.status === 403) {
        res.status(401).json({
          ok: false,
          tokenExpired: true,
          error: 'Sesi Gmail berakhir atau izin ditolak. Silakan masuk ulang dengan Google.',
        });
        return;
      }

      if (!gmailRes.ok) {
        const errBody = await gmailRes.text().catch(() => '');
        console.error('Gmail API send error:', gmailRes.status, errBody.slice(0, 300));
        res.status(502).json({
          ok: false,
          error: 'Gagal mengirim email melalui Gmail. Coba beberapa saat lagi.',
        });
        return;
      }

      const gmailData = (await gmailRes.json()) as { id?: string };
      res.json({
        ok: true,
        messageId: gmailData.id || '',
        recipient,
        reportDate,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal mengirim email via Gmail.';
      console.error('Gmail send exception:', message);
      res.status(502).json({
        ok: false,
        error: 'Tidak dapat menghubungi layanan Gmail.',
      });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    if (fs.existsSync(distDir)) {
      app.use(
        '/assets',
        express.static(path.join(distDir, 'assets'), {
          maxAge: '1y',
          immutable: true,
        })
      );
      app.use(express.static(distDir, { maxAge: 0 }));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Operasional BMA Solo berjalan di port ${PORT}`);
  });
}

startServer();
