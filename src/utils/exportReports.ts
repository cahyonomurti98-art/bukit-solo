import type ExcelJS from 'exceljs';
import { APAR_TOTAL_COUNT } from '../constants';
import type {
  AparUnitDoc,
  FuelLogDoc,
  InspectionDoc,
  LoadingQueueDoc,
} from '../types';
import { formatDateId, formatTimeId } from './helpers';

const STATUS_LABEL_MAP: Record<string, string> = {
  layak: 'Layak / Baik',
  perhatian: 'Perlu Perhatian',
  rusak: 'Rusak / Bermasalah',
  menunggu: 'Menunggu',
  proses: 'Sedang Proses',
  selesai: 'Selesai',
  belum: 'Belum Dicek',
};

const THIN_BORDER_COLOR = 'FFCBD5E1';
const DARK_BORDER_COLOR = 'FF94A3B8';

const CELL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: THIN_BORDER_COLOR } },
  left: { style: 'thin', color: { argb: THIN_BORDER_COLOR } },
  bottom: { style: 'thin', color: { argb: THIN_BORDER_COLOR } },
  right: { style: 'thin', color: { argb: THIN_BORDER_COLOR } },
};

const HEADER_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: DARK_BORDER_COLOR } },
  left: { style: 'thin', color: { argb: DARK_BORDER_COLOR } },
  bottom: { style: 'medium', color: { argb: DARK_BORDER_COLOR } },
  right: { style: 'thin', color: { argb: DARK_BORDER_COLOR } },
};

interface GroupedReportData {
  forkliftInspections: InspectionDoc[];
  gensetInspections: InspectionDoc[];
  buildingInspections: InspectionDoc[];
  aparInspections: InspectionDoc[];
  cleaningInspections: InspectionDoc[];
  forkliftFuel: FuelLogDoc[];
  gensetFuel: FuelLogDoc[];
  bongkarQueue: LoadingQueueDoc[];
  muatQueue: LoadingQueueDoc[];
  totalForkliftSolar: number;
  totalGensetSolar: number;
  totalSolar: number;
  findingsCount: number;
  aparLocationById: Map<string, string>;
}

function groupReportData(
  inspections: InspectionDoc[],
  fuelLogs: FuelLogDoc[],
  queue: LoadingQueueDoc[],
  aparUnits: AparUnitDoc[] = []
): GroupedReportData {
  const forkliftInspections = inspections.filter((i) => i.category === 'forklift');
  const gensetInspections = inspections.filter((i) => i.category === 'genset');
  const buildingInspections = inspections.filter((i) => i.category === 'building');
  const aparInspections = inspections.filter((i) => i.category === 'apar');
  const cleaningInspections = inspections.filter((i) => i.category === 'cleaning');

  const forkliftFuel = fuelLogs.filter((f) => f.unitType === 'forklift');
  const gensetFuel = fuelLogs.filter((f) => f.unitType === 'genset');

  const bongkarQueue = queue.filter((q) => q.activityType === 'bongkar');
  const muatQueue = queue.filter((q) => q.activityType === 'muat');

  const totalForkliftSolar = forkliftFuel.reduce((s, f) => s + (Number(f.liters) || 0), 0);
  const totalGensetSolar = gensetFuel.reduce((s, f) => s + (Number(f.liters) || 0), 0);
  const totalSolar = totalForkliftSolar + totalGensetSolar;

  const findingsCount = inspections.filter(
    (i) => i.overallStatus === 'perhatian' || i.overallStatus === 'rusak'
  ).length;

  const aparLocationById = new Map<string, string>();
  aparUnits.forEach((a) => {
    aparLocationById.set(a.id, a.location);
    aparLocationById.set(a.code, a.location);
  });

  return {
    forkliftInspections,
    gensetInspections,
    buildingInspections,
    aparInspections,
    cleaningInspections,
    forkliftFuel,
    gensetFuel,
    bongkarQueue,
    muatQueue,
    totalForkliftSolar,
    totalGensetSolar,
    totalSolar,
    findingsCount,
    aparLocationById,
  };
}

function formatChecklistSummary(items?: string[]): string {
  if (!items || items.length === 0) return '-';
  return items.join(', ');
}

function getStatusStyle(rawStatus: string): { fill: string; font: string } {
  switch (rawStatus) {
    case 'layak':
    case 'selesai':
      return { fill: 'FFDCFCE7', font: 'FF166534' };
    case 'perhatian':
    case 'proses':
      return { fill: 'FFFEF3C7', font: 'FF92400E' };
    case 'rusak':
      return { fill: 'FFFEE2E2', font: 'FF991B1B' };
    default:
      return { fill: 'FFF1F5F9', font: 'FF334155' };
  }
}

interface TableColumnSpec {
  header: string;
  align?: 'left' | 'center' | 'right';
  numFmt?: string;
  isStatus?: boolean;
  isBold?: boolean;
}

interface AddTableOptions {
  ws: ExcelJS.Worksheet;
  startRow: number;
  title: string;
  subtitle?: string;
  headerBg: string;
  bannerBg: string;
  bannerFont: string;
  zebraBg?: string;
  rowBg?: string;
  columns: TableColumnSpec[];
  rows: Array<{ cells: (string | number)[]; statusKey?: string }>;
  emptyText: string;
  totalRow?: { labelColIndex: number; label: string; valueColIndex: number; value: number; numFmt: string };
  enableAutoFilter?: boolean;
}

function addStyledSectionTable(opts: AddTableOptions): number {
  const {
    ws,
    startRow,
    title,
    subtitle,
    headerBg,
    bannerBg,
    bannerFont,
    zebraBg = 'FFF8FAF9',
    rowBg = 'FFFFFFFF',
    columns,
    rows,
    emptyText,
    totalRow,
    enableAutoFilter = false,
  } = opts;

  const colCount = columns.length;
  let r = startRow;

  // Section Banner Row
  ws.mergeCells(r, 1, r, colCount);
  const bannerCell = ws.getCell(r, 1);
  bannerCell.value = subtitle ? `${title}   —   ${subtitle}` : title;
  bannerCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: bannerFont } };
  bannerCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bannerBg } };
  bannerCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  for (let c = 1; c <= colCount; c++) {
    ws.getCell(r, c).border = {
      top: { style: 'medium', color: { argb: headerBg } },
      bottom: { style: 'thin', color: { argb: DARK_BORDER_COLOR } },
      left: c === 1 ? { style: 'thin', color: { argb: DARK_BORDER_COLOR } } : undefined,
      right: c === colCount ? { style: 'thin', color: { argb: DARK_BORDER_COLOR } } : undefined,
    };
  }
  ws.getRow(r).height = 25;
  r++;

  // Header Row
  const headerRowIdx = r;
  const headerRow = ws.getRow(r);
  columns.forEach((col, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = col.header;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: headerBg } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: col.align || 'left',
      wrapText: true,
    };
    cell.border = HEADER_BORDER;
  });
  headerRow.height = 24;
  r++;

  // Data Rows or Empty Row
  if (rows.length === 0) {
    ws.mergeCells(r, 1, r, colCount);
    const emptyCell = ws.getCell(r, 1);
    emptyCell.value = emptyText;
    emptyCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF64748B' } };
    emptyCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
    emptyCell.alignment = { vertical: 'middle', horizontal: 'center' };
    for (let c = 1; c <= colCount; c++) {
      ws.getCell(r, c).border = CELL_BORDER;
    }
    ws.getRow(r).height = 22;
    r++;
  } else {
    rows.forEach((item, rowIdx) => {
      const dataRow = ws.getRow(r);
      const baseFill = rowIdx % 2 === 1 ? zebraBg : rowBg;
      let maxLines = 1;

      item.cells.forEach((val, colIdx) => {
        const spec = columns[colIdx];
        const cell = dataRow.getCell(colIdx + 1);
        cell.value = val;
        cell.border = CELL_BORDER;
        cell.alignment = {
          vertical: 'middle',
          horizontal: spec.align || 'left',
          wrapText: true,
        };

        if (spec.numFmt && typeof val === 'number') {
          cell.numFmt = spec.numFmt;
        }

        if (spec.isStatus && item.statusKey) {
          const st = getStatusStyle(item.statusKey);
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: st.fill } };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: st.font } };
        } else {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseFill } };
          cell.font = {
            name: 'Calibri',
            size: 10,
            bold: Boolean(spec.isBold),
            color: { argb: 'FF0F172A' },
          };
        }

        const strLen = String(val ?? '').length;
        if (strLen > 45) {
          maxLines = Math.max(maxLines, Math.min(4, Math.ceil(strLen / 42)));
        }
      });

      dataRow.height = Math.max(21, maxLines * 15);
      r++;
    });

    if (totalRow) {
      const tr = ws.getRow(r);
      for (let c = 1; c <= colCount; c++) {
        const cell = tr.getCell(c);
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
        cell.border = {
          top: { style: 'thin', color: { argb: DARK_BORDER_COLOR } },
          bottom: { style: 'double', color: { argb: DARK_BORDER_COLOR } },
          left: { style: 'thin', color: { argb: THIN_BORDER_COLOR } },
          right: { style: 'thin', color: { argb: THIN_BORDER_COLOR } },
        };
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF78350F' } };
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
      const lblCell = tr.getCell(totalRow.labelColIndex + 1);
      lblCell.value = totalRow.label;
      lblCell.alignment = { vertical: 'middle', horizontal: 'right' };

      const valCell = tr.getCell(totalRow.valueColIndex + 1);
      valCell.value = totalRow.value;
      valCell.numFmt = totalRow.numFmt;
      valCell.alignment = { vertical: 'middle', horizontal: 'right' };

      tr.height = 23;
      r++;
    }

    if (enableAutoFilter) {
      ws.autoFilter = {
        from: { row: headerRowIdx, column: 1 },
        to: { row: headerRowIdx + rows.length, column: colCount },
      };
    }
  }

  return r + 1; // Leave 1 blank row after table
}

function addSheetTitleBanner(
  ws: ExcelJS.Worksheet,
  colCount: number,
  title: string,
  subtitle: string
): number {
  ws.mergeCells(1, 1, 1, colCount);
  const tCell = ws.getCell(1, 1);
  tCell.value = title;
  tCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  tCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2419' } };
  tCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 30;

  ws.mergeCells(2, 1, 2, colCount);
  const sCell = ws.getCell(2, 1);
  sCell.value = subtitle;
  sCell.font = { name: 'Calibri', size: 10, color: { argb: 'FFE2E8F0' } };
  sCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };
  sCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(2).height = 20;

  ws.views = [{ showGridLines: true }];
  ws.pageSetup = {
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    paperSize: 9, // A4
    margins: { left: 0.35, right: 0.35, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
  };

  return 4; // Blank row 3, start content at row 4
}

function setColumnWidths(ws: ExcelJS.Worksheet, widths: number[]): void {
  widths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Ekspor Excel (.xlsx) asli dengan border tabel rapi, warna header per menu,
 * warna status otomatis, lebar kolom pas, serta 1 sheet Rekap Lengkap + tab tersendiri per menu.
 */
export async function exportRecapExcel(
  reportDate: string,
  inspections: InspectionDoc[],
  fuelLogs: FuelLogDoc[],
  queue: LoadingQueueDoc[],
  aparUnits: AparUnitDoc[] = []
): Promise<void> {
  const g = groupReportData(inspections, fuelLogs, queue, aparUnits);
  const dateLabel = `${formatDateId(reportDate)} (${reportDate})`;

  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Operasional BMA Solo';
  wb.created = new Date();

  const equipmentCols: TableColumnSpec[] = [
    { header: 'No', align: 'center' },
    { header: 'Nama Unit', isBold: true },
    { header: 'Status', align: 'center', isStatus: true },
    { header: 'Hour Meter', align: 'center' },
    { header: 'Ringkasan Checklist' },
    { header: 'Pelapor' },
    { header: 'Jam', align: 'center' },
    { header: 'Catatan' },
  ];

  const areaCols: TableColumnSpec[] = [
    { header: 'No', align: 'center' },
    { header: 'Nama Area', isBold: true },
    { header: 'Status', align: 'center', isStatus: true },
    { header: 'Ringkasan Checklist' },
    { header: 'Pelapor' },
    { header: 'Jam', align: 'center' },
    { header: 'Catatan' },
  ];

  const aparCols: TableColumnSpec[] = [
    { header: 'No', align: 'center' },
    { header: 'Kode APAR', align: 'center', isBold: true },
    { header: 'Lokasi' },
    { header: 'Status', align: 'center', isStatus: true },
    { header: 'Ringkasan Checklist' },
    { header: 'Pelapor' },
    { header: 'Jam', align: 'center' },
    { header: 'Catatan' },
  ];

  const fuelCols: TableColumnSpec[] = [
    { header: 'No', align: 'center' },
    { header: 'Nama Unit', isBold: true },
    { header: 'Solar (Liter)', align: 'right', numFmt: '#,##0.0 "L"', isBold: true },
    { header: 'Hour Meter', align: 'center' },
    { header: 'Pelapor' },
    { header: 'Jam', align: 'center' },
    { header: 'Catatan' },
  ];

  const bongkarCols: TableColumnSpec[] = [
    { header: 'No', align: 'center' },
    { header: 'No. Antrian', align: 'center', isBold: true },
    { header: 'Lokasi', align: 'center', isBold: true },
    { header: 'No. Mobil', align: 'center', isBold: true },
    { header: 'Nama Sopir' },
    { header: 'No. Surat Jalan', align: 'center' },
    { header: 'Jam Tiba', align: 'center' },
    { header: 'Jam Keluar', align: 'center' },
    { header: 'Petugas Keamanan' },
    { header: 'Foto SJ', align: 'center' },
    { header: 'Status', align: 'center', isStatus: true },
    { header: 'Pelapor' },
  ];

  const muatCols: TableColumnSpec[] = [
    { header: 'No', align: 'center' },
    { header: 'No. Antrian', align: 'center', isBold: true },
    { header: 'Lokasi', align: 'center', isBold: true },
    { header: 'No. Mobil', align: 'center', isBold: true },
    { header: 'Nama Sopir' },
    { header: 'Nama Customer', isBold: true },
    { header: 'Jam Tiba', align: 'center' },
    { header: 'Jam Keluar', align: 'center' },
    { header: 'Petugas Keamanan' },
    { header: 'Status', align: 'center', isStatus: true },
    { header: 'Pelapor' },
  ];

  const mapEquipmentRows = (list: InspectionDoc[]) =>
    list.map((i, idx) => ({
      statusKey: i.overallStatus,
      cells: [
        idx + 1,
        i.targetName,
        STATUS_LABEL_MAP[i.overallStatus] || i.overallStatus,
        i.hourMeter || '-',
        formatChecklistSummary(i.checklistSummary),
        i.reporterName,
        formatTimeId(i.createdAt),
        i.notes || '-',
      ],
    }));

  const mapAreaRows = (list: InspectionDoc[]) =>
    list.map((i, idx) => ({
      statusKey: i.overallStatus,
      cells: [
        idx + 1,
        i.targetName,
        STATUS_LABEL_MAP[i.overallStatus] || i.overallStatus,
        formatChecklistSummary(i.checklistSummary),
        i.reporterName,
        formatTimeId(i.createdAt),
        i.notes || '-',
      ],
    }));

  const mapAparRows = (list: InspectionDoc[]) =>
    list.map((i, idx) => ({
      statusKey: i.overallStatus,
      cells: [
        idx + 1,
        i.targetName,
        g.aparLocationById.get(i.targetId) || g.aparLocationById.get(i.targetName) || '-',
        STATUS_LABEL_MAP[i.overallStatus] || i.overallStatus,
        formatChecklistSummary(i.checklistSummary),
        i.reporterName,
        formatTimeId(i.createdAt),
        i.notes || '-',
      ],
    }));

  const mapFuelRows = (list: FuelLogDoc[]) =>
    list.map((f, idx) => ({
      cells: [
        idx + 1,
        f.unitName,
        Number(f.liters) || 0,
        f.hourMeter || '-',
        f.reporterName,
        formatTimeId(f.createdAt),
        f.notes || '-',
      ],
    }));

  const mapBongkarRows = (list: LoadingQueueDoc[]) =>
    list.map((q, idx) => ({
      statusKey: q.status,
      cells: [
        idx + 1,
        q.queueNumber,
        q.doorLocation || '-',
        q.plateNumber,
        q.driverName,
        q.deliveryOrderNo || '-',
        q.arrivalTime || formatTimeId(q.createdAt),
        q.departureTime || '-',
        q.securityOfficer || '-',
        q.hasPhoto ? 'Ada' : '-',
        STATUS_LABEL_MAP[q.status] || q.status,
        q.reporterName,
      ],
    }));

  const mapMuatRows = (list: LoadingQueueDoc[]) =>
    list.map((q, idx) => ({
      statusKey: q.status,
      cells: [
        idx + 1,
        q.queueNumber,
        q.doorLocation || '-',
        q.plateNumber,
        q.driverName,
        q.customerName || '-',
        q.arrivalTime || formatTimeId(q.createdAt),
        q.departureTime || '-',
        q.securityOfficer || '-',
        STATUS_LABEL_MAP[q.status] || q.status,
        q.reporterName,
      ],
    }));

  // =========================================================================
  // SHEET 1: REKAP LENGKAP (semua tabel menu terpisah rapi dalam satu sheet)
  // =========================================================================
  const wsAll = wb.addWorksheet('Rekap Lengkap', {
    properties: { tabColor: { argb: 'FF15803D' } },
  });
  setColumnWidths(wsAll, [6, 22, 14, 18, 26, 20, 14, 14, 22, 12, 16, 18]);
  let rowCursor = addSheetTitleBanner(
    wsAll,
    12,
    'LAPORAN OPERASIONAL HARIAN — OPERASIONAL BMA SOLO',
    `Tanggal Laporan: ${dateLabel}   |   Setiap menu memiliki tabel tersendiri & tab terpisah di bagian bawah`
  );

  rowCursor = addStyledSectionTable({
    ws: wsAll,
    startRow: rowCursor,
    title: 'RINGKASAN EKSEKUTIF HARIAN',
    subtitle: `${inspections.length} pengecekan · ${g.totalSolar.toFixed(1)} L solar · ${queue.length} antrian`,
    headerBg: 'FF0F2419',
    bannerBg: 'FFE6F4EA',
    bannerFont: 'FF0F2419',
    columns: [
      { header: 'No', align: 'center' },
      { header: 'Menu / Kategori', isBold: true },
      { header: 'Jumlah Data', align: 'center', isBold: true },
      { header: 'Keterangan' },
    ],
    rows: [
      { cells: [1, 'Cek Forklift', g.forkliftInspections.length, 'Laporan pengecekan unit forklift'] },
      { cells: [2, 'Isi Solar Forklift', `${g.totalForkliftSolar.toFixed(1)} L`, `${g.forkliftFuel.length} kali pengisian`] },
      { cells: [3, 'Cek Genset', g.gensetInspections.length, 'Laporan pengecekan genset'] },
      { cells: [4, 'Isi Solar Genset', `${g.totalGensetSolar.toFixed(1)} L`, `${g.gensetFuel.length} kali pengisian`] },
      { cells: [5, 'Kelayakan Bangunan', g.buildingInspections.length, 'Gudang, Kantor Depan & Kantor Belakang'] },
      { cells: [6, 'Cek APAR', g.aparInspections.length, `Dari total ${APAR_TOTAL_COUNT} unit APAR`] },
      { cells: [7, 'Kebersihan Area', g.cleaningInspections.length, 'Gudang Pintu 1–9, Kantor Depan/Belakang, Toilet Depan & Kantor, Parkiran Depan/Belakang & Tangki Solar'] },
      { cells: [8, 'Antrian Bongkar', g.bongkarQueue.length, 'Kegiatan bongkar (biru)'] },
      { cells: [9, 'Antrian Muat', g.muatQueue.length, 'Kegiatan muat (oranye)'] },
      {
        statusKey: g.findingsCount > 0 ? 'perhatian' : 'layak',
        cells: [
          10,
          'Total Temuan (Perhatian / Rusak)',
          g.findingsCount,
          g.findingsCount > 0 ? 'Perlu tindak lanjut' : 'Semua temuan normal / layak',
        ],
      },
    ],
    emptyText: 'Belum ada data.',
  });

  rowCursor = addStyledSectionTable({
    ws: wsAll,
    startRow: rowCursor,
    title: '1. TABEL CEK FORKLIFT',
    subtitle: `${g.forkliftInspections.length} laporan`,
    headerBg: 'FF15803D',
    bannerBg: 'FFE6F4EA',
    bannerFont: 'FF14532D',
    columns: equipmentCols,
    rows: mapEquipmentRows(g.forkliftInspections),
    emptyText: 'Belum ada data pengecekan forklift pada tanggal ini.',
  });

  rowCursor = addStyledSectionTable({
    ws: wsAll,
    startRow: rowCursor,
    title: '2. TABEL ISI SOLAR FORKLIFT',
    subtitle: `${g.forkliftFuel.length} pengisian`,
    headerBg: 'FFB45309',
    bannerBg: 'FFFEF3C7',
    bannerFont: 'FF78350F',
    columns: fuelCols,
    rows: mapFuelRows(g.forkliftFuel),
    emptyText: 'Tidak ada pengisian solar forklift pada tanggal ini.',
    totalRow:
      g.forkliftFuel.length > 0
        ? {
            labelColIndex: 1,
            label: 'TOTAL SOLAR FORKLIFT',
            valueColIndex: 2,
            value: g.totalForkliftSolar,
            numFmt: '#,##0.0 "L"',
          }
        : undefined,
  });

  rowCursor = addStyledSectionTable({
    ws: wsAll,
    startRow: rowCursor,
    title: '3. TABEL CEK GENSET',
    subtitle: `${g.gensetInspections.length} laporan`,
    headerBg: 'FF15803D',
    bannerBg: 'FFE6F4EA',
    bannerFont: 'FF14532D',
    columns: equipmentCols,
    rows: mapEquipmentRows(g.gensetInspections),
    emptyText: 'Belum ada data pengecekan genset pada tanggal ini.',
  });

  rowCursor = addStyledSectionTable({
    ws: wsAll,
    startRow: rowCursor,
    title: '4. TABEL ISI SOLAR GENSET',
    subtitle: `${g.gensetFuel.length} pengisian`,
    headerBg: 'FFB45309',
    bannerBg: 'FFFEF3C7',
    bannerFont: 'FF78350F',
    columns: fuelCols,
    rows: mapFuelRows(g.gensetFuel),
    emptyText: 'Tidak ada pengisian solar genset pada tanggal ini.',
    totalRow:
      g.gensetFuel.length > 0
        ? {
            labelColIndex: 1,
            label: 'TOTAL SOLAR GENSET',
            valueColIndex: 2,
            value: g.totalGensetSolar,
            numFmt: '#,##0.0 "L"',
          }
        : undefined,
  });

  rowCursor = addStyledSectionTable({
    ws: wsAll,
    startRow: rowCursor,
    title: '5. TABEL KELAYAKAN BANGUNAN',
    subtitle: `${g.buildingInspections.length} area dicek (Gudang, Kantor Depan & Kantor Belakang)`,
    headerBg: 'FF15803D',
    bannerBg: 'FFE6F4EA',
    bannerFont: 'FF14532D',
    columns: areaCols,
    rows: mapAreaRows(g.buildingInspections),
    emptyText: 'Belum ada data pengecekan kelayakan bangunan pada tanggal ini.',
  });

  rowCursor = addStyledSectionTable({
    ws: wsAll,
    startRow: rowCursor,
    title: `6. TABEL CEK APAR (${APAR_TOTAL_COUNT} UNIT)`,
    subtitle: `${g.aparInspections.length} unit dicek hari ini`,
    headerBg: 'FF991B1B',
    bannerBg: 'FFFEE2E2',
    bannerFont: 'FF7F1D1D',
    columns: aparCols,
    rows: mapAparRows(g.aparInspections),
    emptyText: 'Belum ada data pengecekan APAR pada tanggal ini.',
  });

  rowCursor = addStyledSectionTable({
    ws: wsAll,
    startRow: rowCursor,
    title: '7. TABEL KEBERSIHAN AREA',
    subtitle: `${g.cleaningInspections.length} area dicek`,
    headerBg: 'FF0F766E',
    bannerBg: 'FFCCFBF1',
    bannerFont: 'FF134E4A',
    columns: areaCols,
    rows: mapAreaRows(g.cleaningInspections),
    emptyText: 'Belum ada data pengecekan kebersihan pada tanggal ini.',
  });

  rowCursor = addStyledSectionTable({
    ws: wsAll,
    startRow: rowCursor,
    title: '8. TABEL ANTRIAN BONGKAR',
    subtitle: `${g.bongkarQueue.length} kendaraan`,
    headerBg: 'FF1D4ED8',
    bannerBg: 'FFDBEAFE',
    bannerFont: 'FF1E3A8A',
    rowBg: 'FFEFF6FF',
    zebraBg: 'FFFFFFFF',
    columns: bongkarCols,
    rows: mapBongkarRows(g.bongkarQueue),
    emptyText: 'Tidak ada antrian bongkar pada tanggal ini.',
  });

  addStyledSectionTable({
    ws: wsAll,
    startRow: rowCursor,
    title: '9. TABEL ANTRIAN MUAT',
    subtitle: `${g.muatQueue.length} kendaraan`,
    headerBg: 'FFC2410C',
    bannerBg: 'FFFFEDD5',
    bannerFont: 'FF7C2D12',
    rowBg: 'FFFFF7ED',
    zebraBg: 'FFFFFFFF',
    columns: muatCols,
    rows: mapMuatRows(g.muatQueue),
    emptyText: 'Tidak ada antrian muat pada tanggal ini.',
  });

  // =========================================================================
  // SHEET PER MENU (tab terpisah agar super mudah difilter & dicetak per menu)
  // =========================================================================

  // Tab Forklift
  const wsForklift = wb.addWorksheet('Forklift', { properties: { tabColor: { argb: 'FF15803D' } } });
  setColumnWidths(wsForklift, [6, 22, 18, 15, 38, 18, 10, 28]);
  let rF = addSheetTitleBanner(wsForklift, 8, 'MENU FORKLIFT — OPERASIONAL BMA SOLO', `Tanggal: ${dateLabel}`);
  rF = addStyledSectionTable({
    ws: wsForklift,
    startRow: rF,
    title: 'TABEL PENGECEKAN FORKLIFT',
    subtitle: `${g.forkliftInspections.length} laporan`,
    headerBg: 'FF15803D',
    bannerBg: 'FFE6F4EA',
    bannerFont: 'FF14532D',
    columns: equipmentCols,
    rows: mapEquipmentRows(g.forkliftInspections),
    emptyText: 'Belum ada data pengecekan forklift pada tanggal ini.',
    enableAutoFilter: true,
  });
  addStyledSectionTable({
    ws: wsForklift,
    startRow: rF,
    title: 'TABEL ISI SOLAR FORKLIFT',
    subtitle: `${g.forkliftFuel.length} pengisian`,
    headerBg: 'FFB45309',
    bannerBg: 'FFFEF3C7',
    bannerFont: 'FF78350F',
    columns: fuelCols,
    rows: mapFuelRows(g.forkliftFuel),
    emptyText: 'Tidak ada pengisian solar forklift pada tanggal ini.',
    totalRow:
      g.forkliftFuel.length > 0
        ? {
            labelColIndex: 1,
            label: 'TOTAL SOLAR FORKLIFT',
            valueColIndex: 2,
            value: g.totalForkliftSolar,
            numFmt: '#,##0.0 "L"',
          }
        : undefined,
  });

  // Tab Genset
  const wsGenset = wb.addWorksheet('Genset', { properties: { tabColor: { argb: 'FF15803D' } } });
  setColumnWidths(wsGenset, [6, 22, 18, 15, 38, 18, 10, 28]);
  let rG = addSheetTitleBanner(wsGenset, 8, 'MENU GENSET — OPERASIONAL BMA SOLO', `Tanggal: ${dateLabel}`);
  rG = addStyledSectionTable({
    ws: wsGenset,
    startRow: rG,
    title: 'TABEL PENGECEKAN GENSET',
    subtitle: `${g.gensetInspections.length} laporan`,
    headerBg: 'FF15803D',
    bannerBg: 'FFE6F4EA',
    bannerFont: 'FF14532D',
    columns: equipmentCols,
    rows: mapEquipmentRows(g.gensetInspections),
    emptyText: 'Belum ada data pengecekan genset pada tanggal ini.',
    enableAutoFilter: true,
  });
  addStyledSectionTable({
    ws: wsGenset,
    startRow: rG,
    title: 'TABEL ISI SOLAR GENSET',
    subtitle: `${g.gensetFuel.length} pengisian`,
    headerBg: 'FFB45309',
    bannerBg: 'FFFEF3C7',
    bannerFont: 'FF78350F',
    columns: fuelCols,
    rows: mapFuelRows(g.gensetFuel),
    emptyText: 'Tidak ada pengisian solar genset pada tanggal ini.',
    totalRow:
      g.gensetFuel.length > 0
        ? {
            labelColIndex: 1,
            label: 'TOTAL SOLAR GENSET',
            valueColIndex: 2,
            value: g.totalGensetSolar,
            numFmt: '#,##0.0 "L"',
          }
        : undefined,
  });

  // Tab Kelayakan Bangunan
  const wsBuilding = wb.addWorksheet('Bangunan', { properties: { tabColor: { argb: 'FF15803D' } } });
  setColumnWidths(wsBuilding, [6, 24, 18, 42, 18, 10, 28]);
  const rB = addSheetTitleBanner(wsBuilding, 7, 'MENU KELAYAKAN BANGUNAN — OPERASIONAL BMA SOLO', `Tanggal: ${dateLabel}`);
  addStyledSectionTable({
    ws: wsBuilding,
    startRow: rB,
    title: 'TABEL KELAYAKAN BANGUNAN (GUDANG, KANTOR DEPAN & KANTOR BELAKANG)',
    subtitle: `${g.buildingInspections.length} area dicek`,
    headerBg: 'FF15803D',
    bannerBg: 'FFE6F4EA',
    bannerFont: 'FF14532D',
    columns: areaCols,
    rows: mapAreaRows(g.buildingInspections),
    emptyText: 'Belum ada data pengecekan kelayakan bangunan pada tanggal ini.',
    enableAutoFilter: true,
  });

  // Tab APAR
  const wsApar = wb.addWorksheet('APAR', { properties: { tabColor: { argb: 'FF991B1B' } } });
  setColumnWidths(wsApar, [6, 14, 24, 18, 38, 18, 10, 26]);
  const rA = addSheetTitleBanner(wsApar, 8, `MENU APAR (${APAR_TOTAL_COUNT} UNIT) — OPERASIONAL BMA SOLO`, `Tanggal: ${dateLabel}`);
  addStyledSectionTable({
    ws: wsApar,
    startRow: rA,
    title: 'TABEL PENGECEKAN APAR HARIAN',
    subtitle: `${g.aparInspections.length} dari ${APAR_TOTAL_COUNT} unit dicek`,
    headerBg: 'FF991B1B',
    bannerBg: 'FFFEE2E2',
    bannerFont: 'FF7F1D1D',
    columns: aparCols,
    rows: mapAparRows(g.aparInspections),
    emptyText: 'Belum ada data pengecekan APAR pada tanggal ini.',
    enableAutoFilter: true,
  });

  // Tab Kebersihan
  const wsClean = wb.addWorksheet('Kebersihan', { properties: { tabColor: { argb: 'FF0F766E' } } });
  setColumnWidths(wsClean, [6, 26, 18, 40, 18, 10, 28]);
  const rC = addSheetTitleBanner(wsClean, 7, 'MENU KEBERSIHAN AREA — OPERASIONAL BMA SOLO', `Tanggal: ${dateLabel}`);
  addStyledSectionTable({
    ws: wsClean,
    startRow: rC,
    title: 'TABEL KEBERSIHAN GUDANG, KANTOR, TOILET, PARKIRAN & TANGKI SOLAR',
    subtitle: `${g.cleaningInspections.length} area dicek`,
    headerBg: 'FF0F766E',
    bannerBg: 'FFCCFBF1',
    bannerFont: 'FF134E4A',
    columns: areaCols,
    rows: mapAreaRows(g.cleaningInspections),
    emptyText: 'Belum ada data pengecekan kebersihan pada tanggal ini.',
    enableAutoFilter: true,
  });

  // Tab Antrian Bongkar
  const wsBongkar = wb.addWorksheet('Antrian Bongkar', { properties: { tabColor: { argb: 'FF1D4ED8' } } });
  setColumnWidths(wsBongkar, [6, 14, 12, 16, 22, 20, 12, 12, 22, 10, 16, 18]);
  const rQ1 = addSheetTitleBanner(wsBongkar, 12, 'ANTRIAN BONGKAR — OPERASIONAL BMA SOLO', `Tanggal: ${dateLabel}`);
  addStyledSectionTable({
    ws: wsBongkar,
    startRow: rQ1,
    title: 'TABEL ANTRIAN BONGKAR',
    subtitle: `${g.bongkarQueue.length} kendaraan`,
    headerBg: 'FF1D4ED8',
    bannerBg: 'FFDBEAFE',
    bannerFont: 'FF1E3A8A',
    rowBg: 'FFEFF6FF',
    zebraBg: 'FFFFFFFF',
    columns: bongkarCols,
    rows: mapBongkarRows(g.bongkarQueue),
    emptyText: 'Tidak ada antrian bongkar pada tanggal ini.',
    enableAutoFilter: true,
  });

  // Tab Antrian Muat
  const wsMuat = wb.addWorksheet('Antrian Muat', { properties: { tabColor: { argb: 'FFC2410C' } } });
  setColumnWidths(wsMuat, [6, 14, 12, 16, 22, 26, 12, 12, 22, 16, 18]);
  const rQ2 = addSheetTitleBanner(wsMuat, 11, 'ANTRIAN MUAT — OPERASIONAL BMA SOLO', `Tanggal: ${dateLabel}`);
  addStyledSectionTable({
    ws: wsMuat,
    startRow: rQ2,
    title: 'TABEL ANTRIAN MUAT',
    subtitle: `${g.muatQueue.length} kendaraan`,
    headerBg: 'FFC2410C',
    bannerBg: 'FFFFEDD5',
    bannerFont: 'FF7C2D12',
    rowBg: 'FFFFF7ED',
    zebraBg: 'FFFFFFFF',
    columns: muatCols,
    rows: mapMuatRows(g.muatQueue),
    emptyText: 'Tidak ada antrian muat pada tanggal ini.',
    enableAutoFilter: true,
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, `Laporan-Operasional-BMA-Solo-${reportDate}.xlsx`);
}

function csvEscape(val: unknown): string {
  let s = String(val ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Prevent CSV formula injection while keeping plain '-' placeholders untouched
  if (s.length > 1 && /^[=+@]/.test(s)) {
    s = `'${s}`;
  }
  return `"${s.replace(/"/g, '""')}"`;
}

function csvRow(cells: unknown[]): string {
  return cells.map(csvEscape).join(';');
}

/**
 * Ekspor CSV rapi dengan tabel terpisah untuk setiap menu (kompatibel Excel Indonesia & spreadsheet).
 */
export function exportRecapCsvByMenu(
  reportDate: string,
  inspections: InspectionDoc[],
  fuelLogs: FuelLogDoc[],
  queue: LoadingQueueDoc[],
  aparUnits: AparUnitDoc[] = []
): void {
  const g = groupReportData(inspections, fuelLogs, queue, aparUnits);
  const lines: string[] = [];

  lines.push(csvRow(['LAPORAN OPERASIONAL HARIAN - OPERASIONAL BMA SOLO']));
  lines.push(csvRow(['Tanggal Laporan', formatDateId(reportDate), reportDate]));
  lines.push('');

  // Ringkasan
  lines.push(csvRow(['=== RINGKASAN EKSEKUTIF HARIAN ===']));
  lines.push(csvRow(['No', 'Menu / Kategori', 'Jumlah', 'Keterangan']));
  lines.push(csvRow([1, 'Cek Forklift', g.forkliftInspections.length, 'laporan']));
  lines.push(csvRow([2, 'Isi Solar Forklift', g.totalForkliftSolar.toFixed(1).replace('.', ','), `Liter (${g.forkliftFuel.length}x isi)`]));
  lines.push(csvRow([3, 'Cek Genset', g.gensetInspections.length, 'laporan']));
  lines.push(csvRow([4, 'Isi Solar Genset', g.totalGensetSolar.toFixed(1).replace('.', ','), `Liter (${g.gensetFuel.length}x isi)`]));
  lines.push(csvRow([5, 'Kelayakan Bangunan', g.buildingInspections.length, 'area dicek']));
  lines.push(csvRow([6, 'Cek APAR', g.aparInspections.length, `dari ${APAR_TOTAL_COUNT} unit`]));
  lines.push(csvRow([7, 'Kebersihan Area', g.cleaningInspections.length, 'area dicek']));
  lines.push(csvRow([8, 'Antrian Bongkar', g.bongkarQueue.length, 'kendaraan']));
  lines.push(csvRow([9, 'Antrian Muat', g.muatQueue.length, 'kendaraan']));
  lines.push(csvRow([10, 'Total Temuan (Perhatian / Rusak)', g.findingsCount, 'item']));
  lines.push('');

  const pushEquipmentTable = (title: string, list: InspectionDoc[], emptyMsg: string) => {
    lines.push(csvRow([`=== ${title} ===`]));
    lines.push(csvRow(['No', 'Nama Unit', 'Status', 'Hour Meter', 'Ringkasan Checklist', 'Pelapor', 'Jam', 'Catatan']));
    if (list.length === 0) {
      lines.push(csvRow(['-', emptyMsg, '', '', '', '', '', '']));
    } else {
      list.forEach((i, idx) => {
        lines.push(
          csvRow([
            idx + 1,
            i.targetName,
            STATUS_LABEL_MAP[i.overallStatus] || i.overallStatus,
            i.hourMeter || '-',
            formatChecklistSummary(i.checklistSummary),
            i.reporterName,
            formatTimeId(i.createdAt),
            i.notes || '-',
          ])
        );
      });
    }
    lines.push('');
  };

  const pushFuelTable = (title: string, list: FuelLogDoc[], total: number, totalLabel: string, emptyMsg: string) => {
    lines.push(csvRow([`=== ${title} ===`]));
    lines.push(csvRow(['No', 'Nama Unit', 'Solar (Liter)', 'Hour Meter', 'Pelapor', 'Jam', 'Catatan']));
    if (list.length === 0) {
      lines.push(csvRow(['-', emptyMsg, '', '', '', '', '']));
    } else {
      list.forEach((f, idx) => {
        lines.push(
          csvRow([
            idx + 1,
            f.unitName,
            (Number(f.liters) || 0).toFixed(1).replace('.', ','),
            f.hourMeter || '-',
            f.reporterName,
            formatTimeId(f.createdAt),
            f.notes || '-',
          ])
        );
      });
      lines.push(csvRow(['', totalLabel, total.toFixed(1).replace('.', ','), 'Liter', '', '', '']));
    }
    lines.push('');
  };

  const pushAreaTable = (title: string, list: InspectionDoc[], emptyMsg: string) => {
    lines.push(csvRow([`=== ${title} ===`]));
    lines.push(csvRow(['No', 'Nama Area', 'Status', 'Ringkasan Checklist', 'Pelapor', 'Jam', 'Catatan']));
    if (list.length === 0) {
      lines.push(csvRow(['-', emptyMsg, '', '', '', '', '']));
    } else {
      list.forEach((i, idx) => {
        lines.push(
          csvRow([
            idx + 1,
            i.targetName,
            STATUS_LABEL_MAP[i.overallStatus] || i.overallStatus,
            formatChecklistSummary(i.checklistSummary),
            i.reporterName,
            formatTimeId(i.createdAt),
            i.notes || '-',
          ])
        );
      });
    }
    lines.push('');
  };

  pushEquipmentTable('1. TABEL CEK FORKLIFT', g.forkliftInspections, 'Belum ada data pengecekan forklift pada tanggal ini');
  pushFuelTable('2. TABEL ISI SOLAR FORKLIFT', g.forkliftFuel, g.totalForkliftSolar, 'TOTAL SOLAR FORKLIFT', 'Tidak ada pengisian solar forklift pada tanggal ini');
  pushEquipmentTable('3. TABEL CEK GENSET', g.gensetInspections, 'Belum ada data pengecekan genset pada tanggal ini');
  pushFuelTable('4. TABEL ISI SOLAR GENSET', g.gensetFuel, g.totalGensetSolar, 'TOTAL SOLAR GENSET', 'Tidak ada pengisian solar genset pada tanggal ini');
  pushAreaTable('5. TABEL KELAYAKAN BANGUNAN', g.buildingInspections, 'Belum ada data pengecekan bangunan pada tanggal ini');

  // APAR
  lines.push(csvRow([`=== 6. TABEL CEK APAR (${APAR_TOTAL_COUNT} UNIT) ===`]));
  lines.push(csvRow(['No', 'Kode APAR', 'Lokasi', 'Status', 'Ringkasan Checklist', 'Pelapor', 'Jam', 'Catatan']));
  if (g.aparInspections.length === 0) {
    lines.push(csvRow(['-', 'Belum ada data pengecekan APAR pada tanggal ini', '', '', '', '', '', '']));
  } else {
    g.aparInspections.forEach((i, idx) => {
      lines.push(
        csvRow([
          idx + 1,
          i.targetName,
          g.aparLocationById.get(i.targetId) || g.aparLocationById.get(i.targetName) || '-',
          STATUS_LABEL_MAP[i.overallStatus] || i.overallStatus,
          formatChecklistSummary(i.checklistSummary),
          i.reporterName,
          formatTimeId(i.createdAt),
          i.notes || '-',
        ])
      );
    });
  }
  lines.push('');

  pushAreaTable('7. TABEL KEBERSIHAN AREA', g.cleaningInspections, 'Belum ada data pengecekan kebersihan pada tanggal ini');

  // Antrian Bongkar (tanpa Nama Customer)
  lines.push(csvRow(['=== 8. TABEL ANTRIAN BONGKAR ===']));
  lines.push(csvRow(['No', 'No. Antrian', 'Lokasi', 'No. Mobil', 'Nama Sopir', 'No. Surat Jalan', 'Jam Tiba', 'Jam Keluar', 'Petugas Keamanan', 'Foto SJ', 'Status', 'Pelapor']));
  if (g.bongkarQueue.length === 0) {
    lines.push(csvRow(['-', 'Tidak ada antrian bongkar pada tanggal ini', '', '', '', '', '', '', '', '', '', '']));
  } else {
    g.bongkarQueue.forEach((q, idx) => {
      lines.push(
        csvRow([
          idx + 1,
          q.queueNumber,
          q.doorLocation || '-',
          q.plateNumber,
          q.driverName,
          q.deliveryOrderNo || '-',
          q.arrivalTime || formatTimeId(q.createdAt),
          q.departureTime || '-',
          q.securityOfficer || '-',
          q.hasPhoto ? 'Ada' : '-',
          STATUS_LABEL_MAP[q.status] || q.status,
          q.reporterName,
        ])
      );
    });
  }
  lines.push('');

  // Antrian Muat (dengan Nama Customer)
  lines.push(csvRow(['=== 9. TABEL ANTRIAN MUAT ===']));
  lines.push(csvRow(['No', 'No. Antrian', 'Lokasi', 'No. Mobil', 'Nama Sopir', 'Nama Customer', 'Jam Tiba', 'Jam Keluar', 'Petugas Keamanan', 'Status', 'Pelapor']));
  if (g.muatQueue.length === 0) {
    lines.push(csvRow(['-', 'Tidak ada antrian muat pada tanggal ini', '', '', '', '', '', '', '', '', '']));
  } else {
    g.muatQueue.forEach((q, idx) => {
      lines.push(
        csvRow([
          idx + 1,
          q.queueNumber,
          q.doorLocation || '-',
          q.plateNumber,
          q.driverName,
          q.customerName || '-',
          q.arrivalTime || formatTimeId(q.createdAt),
          q.departureTime || '-',
          q.securityOfficer || '-',
          STATUS_LABEL_MAP[q.status] || q.status,
          q.reporterName,
        ])
      );
    });
  }

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  triggerBlobDownload(blob, `Laporan-Operasional-BMA-Solo-${reportDate}.csv`);
}
