import type { Timestamp } from 'firebase/firestore';
import type { FuelLogDoc, InspectionDoc, LoadingQueueDoc } from '../types';
import { CATEGORY_LABELS } from '../constants';

export function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateId(dateStr: string): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '-';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

export function formatShortDateId(dateStr?: string): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '-';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

export function formatTimeId(ts?: Timestamp): string {
  if (!ts || typeof ts.toDate !== 'function') return '--:--';
  const dt = ts.toDate();
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(dt);
}

export function formatDateTimeId(ts?: Timestamp): string {
  if (!ts || typeof ts.toDate !== 'function') return '-';
  const dt = ts.toDate();
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(dt);
}

export function maskEmail(email: string): string {
  const clean = email.trim();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 1) return clean.slice(0, 120);
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  return `${local[0]}***@${domain}`.slice(0, 120);
}

/**
 * Mengompresi foto surat jalan menjadi JPEG ringan (< 360 KB base64)
 * agar cepat diunggah, tetap terbaca jelas, dan aman di bawah batas Firestore.
 */
export async function compressImageToDataUrl(
  file: File,
  maxDimension = 1080,
  maxDataUrlBytes = 380000
): Promise<{ dataUrl: string; mimeType: 'image/jpeg'; sizeKb: number }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('File harus berupa gambar (JPG, PNG, atau WEBP).');
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      el.src = bitmapUrl;
    });

    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (width > maxDimension || height > maxDimension) {
      const ratio = Math.min(maxDimension / width, maxDimension / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Browser tidak mendukung kompresi gambar.');

    let quality = 0.78;
    let dataUrl = '';

    for (let attempt = 0; attempt < 6; attempt++) {
      canvas.width = width;
      canvas.height = height;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= maxDataUrlBytes) {
        break;
      }
      quality = Math.max(0.35, quality - 0.12);
      if (attempt >= 2) {
        width = Math.max(480, Math.round(width * 0.8));
        height = Math.max(480, Math.round(height * 0.8));
      }
    }

    if (dataUrl.length > 440000) {
      throw new Error('Ukuran foto terlalu besar setelah dikompresi. Gunakan foto yang lebih kecil.');
    }

    return {
      dataUrl,
      mimeType: 'image/jpeg',
      sizeKb: Math.round((dataUrl.length * 0.75) / 1024),
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

function csvEscape(val: unknown): string {
  const s = String(val ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `"${s.replace(/"/g, '""')}"`;
}

function csvRow(cells: unknown[]): string {
  return cells.map(csvEscape).join(';');
}

const STATUS_ID_MAP: Record<string, string> = {
  layak: 'Layak / Baik',
  perhatian: 'Perlu Perhatian',
  rusak: 'Rusak / Bermasalah',
  menunggu: 'Menunggu',
  proses: 'Sedang Proses',
  selesai: 'Selesai',
};

export function exportRecapCsv(
  reportDate: string,
  inspections: InspectionDoc[],
  fuelLogs: FuelLogDoc[],
  queue: LoadingQueueDoc[]
): void {
  const totalSolar = fuelLogs.reduce((sum, f) => sum + (Number(f.liters) || 0), 0);
  const findingsCount = inspections.filter(
    (i) => i.overallStatus === 'perhatian' || i.overallStatus === 'rusak'
  ).length;
  const bongkarCount = queue.filter((q) => q.activityType === 'bongkar').length;
  const muatCount = queue.filter((q) => q.activityType === 'muat').length;

  const lines: string[] = [];
  // Instruksi delimiter khusus Microsoft Excel agar kolom otomatis terpisah rapi
  lines.push('sep=;');

  // Header & Ringkasan Laporan
  lines.push(csvRow(['LAPORAN OPERASIONAL HARIAN - OPERASIONAL BMA SOLO']));
  lines.push(csvRow(['Tanggal Laporan', formatDateId(reportDate), `(${reportDate})`]));
  lines.push(csvRow(['Total Pengecekan', inspections.length, 'laporan']));
  lines.push(csvRow(['Temuan (Perhatian / Rusak)', findingsCount, 'item']));
  lines.push(csvRow(['Total Isi Solar', totalSolar.toFixed(1).replace('.', ','), 'Liter']));
  lines.push(
    csvRow([
      'Total Antrian Kendaraan',
      queue.length,
      `Bongkar: ${bongkarCount} | Muat: ${muatCount}`,
    ])
  );
  lines.push('');

  // Bagian 1: Laporan Pengecekan
  lines.push(csvRow(['1. LAPORAN PENGECEKAN HARIAN']));
  lines.push(
    csvRow(['No', 'Kategori', 'Unit / Area', 'Status', 'Hour Meter', 'Pelapor', 'Jam', 'Catatan'])
  );
  if (inspections.length === 0) {
    lines.push(csvRow(['-', 'Belum ada data pengecekan pada tanggal ini']));
  } else {
    inspections.forEach((r, idx) => {
      lines.push(
        csvRow([
          idx + 1,
          CATEGORY_LABELS[r.category] || r.category,
          r.targetName,
          STATUS_ID_MAP[r.overallStatus] || r.overallStatus,
          r.hourMeter || '-',
          r.reporterName,
          formatTimeId(r.createdAt),
          r.notes || '-',
        ])
      );
    });
  }
  lines.push('');

  // Bagian 2: Pengisian Solar
  lines.push(csvRow(['2. CATATAN PENGISIAN SOLAR (FORKLIFT & GENSET)']));
  lines.push(
    csvRow(['No', 'Jenis Unit', 'Nama Unit', 'Solar (Liter)', 'Hour Meter', 'Pelapor', 'Jam', 'Catatan'])
  );
  if (fuelLogs.length === 0) {
    lines.push(csvRow(['-', 'Tidak ada pengisian solar pada tanggal ini']));
  } else {
    fuelLogs.forEach((f, idx) => {
      lines.push(
        csvRow([
          idx + 1,
          f.unitType === 'forklift' ? 'Forklift' : 'Genset',
          f.unitName,
          f.liters.toFixed(1).replace('.', ','),
          f.hourMeter || '-',
          f.reporterName,
          formatTimeId(f.createdAt),
          f.notes || '-',
        ])
      );
    });
    lines.push(
      csvRow(['', '', 'TOTAL SOLAR', totalSolar.toFixed(1).replace('.', ','), 'Liter', '', '', ''])
    );
  }
  lines.push('');

  // Bagian 3: Antrian Bongkar Muat
  lines.push(csvRow(['3. ANTRIAN BONGKAR MUAT']));
  lines.push(
    csvRow([
      'No',
      'No. Antrian',
      'Jenis Kegiatan',
      'Lokasi',
      'No. Mobil',
      'Nama Sopir',
      'Nama Customer (Muat)',
      'No. Surat Jalan (Bongkar)',
      'Status',
      'Pelapor',
      'Jam',
    ])
  );
  if (queue.length === 0) {
    lines.push(csvRow(['-', 'Tidak ada antrian bongkar muat pada tanggal ini']));
  } else {
    queue.forEach((q, idx) => {
      const isMuat = q.activityType === 'muat';
      lines.push(
        csvRow([
          idx + 1,
          q.queueNumber,
          isMuat ? 'MUAT' : 'BONGKAR',
          q.doorLocation || '-',
          q.plateNumber,
          q.driverName,
          isMuat ? q.customerName || '-' : '-',
          !isMuat ? q.deliveryOrderNo || '-' : '-',
          STATUS_ID_MAP[q.status] || q.status,
          q.reporterName,
          formatTimeId(q.createdAt),
        ])
      );
    });
  }

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Laporan-Operasional-BMA-Solo-${reportDate}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
