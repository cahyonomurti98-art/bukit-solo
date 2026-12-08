import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Fuel,
  Loader2,
  Plus,
  Send,
  Settings2,
  X,
} from 'lucide-react';
import {
  APAR_TOTAL_COUNT,
  BUILDING_AREAS,
  CATEGORY_LABELS,
  CLEANING_AREAS,
} from '../constants';
import type {
  AparUnitDoc,
  FuelLogDoc,
  FuelStockDoc,
  InspectionDoc,
  LoadingQueueDoc,
  NavSection,
  UnitDoc,
} from '../types';
import { formatDateId, formatDateTimeId, formatTimeId } from '../utils/helpers';
import { ForkliftUsageReport } from './ForkliftUsageReport';
import { CheckStatusText, QueueStatusText } from './StatusText';

interface DashboardViewProps {
  selectedDate: string;
  units: UnitDoc[];
  aparUnits: AparUnitDoc[];
  inspections: InspectionDoc[];
  recentForkliftInspections: InspectionDoc[];
  fuelLogs: FuelLogDoc[];
  recentFuelLogs: FuelLogDoc[];
  fuelStock: FuelStockDoc | null;
  loadingQueue: LoadingQueueDoc[];
  loading: boolean;
  reporterName: string;
  onAddFuelStock: (params: {
    addedLiters: number;
    reporterName: string;
    note?: string;
  }) => Promise<void>;
  onSetFuelStock: (params: {
    currentLiters: number;
    capacityLiters: number;
    minThresholdLiters: number;
    reporterName: string;
    note?: string;
  }) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  onNavigate: (section: NavSection) => void;
}

export function DashboardView({
  selectedDate,
  units,
  aparUnits,
  inspections,
  recentForkliftInspections,
  fuelLogs,
  recentFuelLogs,
  fuelStock,
  loadingQueue,
  loading,
  reporterName,
  onAddFuelStock,
  onSetFuelStock,
  onNotify,
  onNavigate,
}: DashboardViewProps) {
  const [showAddStockModal, setShowAddStockModal] = useState(false);
  const [showConfigStockModal, setShowConfigStockModal] = useState(false);

  const stockPct =
    fuelStock && fuelStock.capacityLiters > 0
      ? Math.min(100, Math.max(0, Math.round((fuelStock.currentLiters / fuelStock.capacityLiters) * 100)))
      : 0;
  const isLowStock = Boolean(fuelStock && fuelStock.currentLiters <= fuelStock.minThresholdLiters);
  const isCriticalStock = Boolean(
    fuelStock && fuelStock.currentLiters <= Math.max(100, fuelStock.minThresholdLiters * 0.4)
  );

  const checkedUnique = (cat: InspectionDoc['category']) =>
    new Set(inspections.filter((i) => i.category === cat).map((i) => i.targetId)).size;

  const forkliftCount = units.filter((u) => u.type === 'forklift').length || 4;
  const gensetCount = units.filter((u) => u.type === 'genset').length || 1;
  const aparCheckedMaster = aparUnits.filter((a) => a.lastStatus !== 'belum').length;

  const totalSolarToday = fuelLogs.reduce((sum, f) => sum + (f.liters || 0), 0);
  const findings = inspections.filter(
    (i) => i.overallStatus === 'perhatian' || i.overallStatus === 'rusak'
  );
  const queueWaiting = loadingQueue.filter((q) => q.status === 'menunggu').length;
  const queueProcess = loadingQueue.filter((q) => q.status === 'proses').length;
  const queueDone = loadingQueue.filter((q) => q.status === 'selesai').length;

  const moduleGroups: Array<{
    heading: string;
    items: Array<{
      section: NavSection;
      title: string;
      subtitle: string;
      done: number;
      total: number;
      extra?: string;
    }>;
  }> = [
    {
      heading: 'Pengecekan Harian',
      items: [
        {
          section: 'forklift',
          title: 'Cek Forklift',
          subtitle: '4 unit · edit nama & isi solar',
          done: checkedUnique('forklift'),
          total: forkliftCount,
          extra: `${fuelLogs
            .filter((f) => f.unitType === 'forklift')
            .reduce((s, f) => s + f.liters, 0)
            .toFixed(1)} L solar`,
        },
        {
          section: 'cleaning',
          title: 'Kebersihan',
          subtitle: 'Gudang Pintu 1–9, Kantor, 3 toilet, Parkiran Depan/Belakang & tangki solar',
          done: checkedUnique('cleaning'),
          total: CLEANING_AREAS.length,
        },
      ],
    },
    {
      heading: 'Pengecekan Mingguan',
      items: [
        {
          section: 'genset',
          title: 'Cek Genset',
          subtitle: '1 unit · isi solar',
          done: checkedUnique('genset'),
          total: gensetCount,
          extra: `${fuelLogs
            .filter((f) => f.unitType === 'genset')
            .reduce((s, f) => s + f.liters, 0)
            .toFixed(1)} L solar`,
        },
        {
          section: 'building',
          title: 'Kelayakan Bangunan',
          subtitle: 'Gudang, Kantor Depan & Kantor Belakang',
          done: checkedUnique('building'),
          total: BUILDING_AREAS.length,
        },
      ],
    },
    {
      heading: 'Pengecekan Bulanan',
      items: [
        {
          section: 'apar',
          title: 'Cek APAR',
          subtitle: `${APAR_TOTAL_COUNT} unit tabung pemadam`,
          done: aparCheckedMaster,
          total: APAR_TOTAL_COUNT,
          extra: `${checkedUnique('apar')} dicek tgl ini`,
        },
      ],
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Kontekstual */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F2419]">
            Ringkasan Operasional
          </h1>
          <p className="text-sm text-[#4D6659] mt-1">
            {formatDateId(selectedDate)} · Pergudangan BMA Solo
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('recap')}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Send className="w-4 h-4" />
          Kirim Laporan
        </button>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DCE5DF] rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#4D6659]">Laporan Pengecekan</div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[#0F2419]">
            {loading ? '—' : inspections.length}
          </div>
          <div className="mt-1 text-xs text-[#4D6659]">masuk pada tanggal dipilih</div>
        </div>

        <div className="bg-white border border-[#DCE5DF] rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#4D6659]">Temuan Perhatian / Rusak</div>
          <div
            className={`mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums ${
              findings.length > 0 ? 'text-[#B45309]' : 'text-[#15803D]'
            }`}
          >
            {loading ? '—' : findings.length}
          </div>
          <div className="mt-1 text-xs text-[#4D6659]">
            {findings.length > 0 ? 'perlu tindak lanjut' : 'semua terpantau baik'}
          </div>
        </div>

        <div className="bg-white border border-[#DCE5DF] rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#4D6659]">Sisa Stok Solar</div>
          <div
            className={`mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums ${
              !fuelStock
                ? 'text-[#4D6659]'
                : isCriticalStock
                  ? 'text-[#B91C1C]'
                  : isLowStock
                    ? 'text-[#B45309]'
                    : 'text-[#15803D]'
            }`}
          >
            {loading ? '—' : fuelStock ? fuelStock.currentLiters.toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 1 }) : '—'}
            {fuelStock && (
              <span className="text-base font-sans font-medium text-[#4D6659] ml-1">L</span>
            )}
          </div>
          <div className="mt-1 text-xs text-[#4D6659] tabular-nums">
            Pakai tgl ini: <strong className="text-[#0F2419]">{totalSolarToday.toFixed(1)} L</strong> ({fuelLogs.length}x)
          </div>
        </div>

        <div className="bg-white border border-[#DCE5DF] rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#4D6659]">Antrian Bongkar Muat</div>
          <div className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[#0F2419]">
            {loading ? '—' : loadingQueue.length}
          </div>
          <div className="mt-1 text-xs text-[#4D6659] tabular-nums">
            {queueWaiting} tunggu · {queueProcess} proses · {queueDone} selesai
          </div>
        </div>
      </div>

      {/* Kartu Detail Stok Tangki Solar */}
      <section
        className={`bg-white border rounded-xl p-5 space-y-3.5 ${
          isCriticalStock
            ? 'border-[#B91C1C]/40'
            : isLowStock
              ? 'border-[#B45309]/40'
              : 'border-[#DCE5DF]'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                isCriticalStock
                  ? 'bg-[#FEE2E2] text-[#B91C1C]'
                  : isLowStock
                    ? 'bg-[#FEF3C7] text-[#B45309]'
                    : 'bg-[#E6F4EA] text-[#15803D]'
              }`}
            >
              <Fuel className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-[#0F2419]">Stok Tangki Solar</h2>
                {isCriticalStock && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#991B1B] bg-[#FEE2E2] px-2 py-0.5 rounded">
                    <AlertTriangle className="w-3 h-3" />
                    Stok Kritis
                  </span>
                )}
                {!isCriticalStock && isLowStock && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#92400E] bg-[#FEF3C7] px-2 py-0.5 rounded">
                    <AlertTriangle className="w-3 h-3" />
                    Stok Menipis
                  </span>
                )}
              </div>
              <p className="text-xs text-[#4D6659] mt-0.5">
                Otomatis berkurang saat pencatatan isi solar forklift &amp; genset.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setShowAddStockModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Stok
            </button>
            <button
              type="button"
              onClick={() => setShowConfigStockModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F2419] bg-white border border-[#DCE5DF] hover:bg-[#EDF3EF] rounded-lg transition-colors whitespace-nowrap"
            >
              <Settings2 className="w-3.5 h-3.5" />
              {fuelStock ? 'Atur Stok' : 'Set Stok Awal'}
            </button>
          </div>
        </div>

        {fuelStock ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
              <div className="font-mono tabular-nums">
                <span className="text-xl font-bold text-[#0F2419]">
                  {fuelStock.currentLiters.toLocaleString('id-ID', {
                    minimumFractionDigits: 0,
                    maximumFractionDigits: 1,
                  })}{' '}
                  L
                </span>
                <span className="text-[#4D6659] ml-1.5">
                  / {fuelStock.capacityLiters.toLocaleString('id-ID')} L ({stockPct}%)
                </span>
              </div>
              <div className="text-[#4D6659] tabular-nums">
                Pemakaian tgl ini:{' '}
                <strong className="font-mono text-[#0F2419]">
                  {totalSolarToday.toFixed(1)} L
                </strong>{' '}
                · Batas aman:{' '}
                <strong className="font-mono text-[#0F2419]">
                  {fuelStock.minThresholdLiters.toLocaleString('id-ID')} L
                </strong>
              </div>
            </div>
            <div className="w-full h-3 bg-[#EDF3EF] rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isCriticalStock
                    ? 'bg-[#B91C1C]'
                    : isLowStock
                      ? 'bg-[#B45309]'
                      : 'bg-[#15803D]'
                }`}
                style={{ width: `${stockPct}%` }}
              />
            </div>
            {(fuelStock.lastNote || fuelStock.updatedBy) && (
              <div className="text-[11px] text-[#4D6659] flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <span className="truncate">
                  Update terakhir: <strong className="text-[#0F2419]">{fuelStock.lastNote || '—'}</strong>
                  {fuelStock.updatedBy ? ` · oleh ${fuelStock.updatedBy}` : ''}
                </span>
                {fuelStock.updatedAt && (
                  <span className="font-mono tabular-nums shrink-0">
                    {formatDateTimeId(fuelStock.updatedAt)}
                  </span>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="bg-[#F5F8F6] border border-dashed border-[#CBD5E1] rounded-lg px-4 py-3 text-xs text-[#4D6659] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              Stok awal tangki solar belum diatur. Klik <strong>Set Stok Awal</strong> atau{' '}
              <strong>Tambah Stok</strong> agar sisa stok otomatis terpantau.
            </span>
          </div>
        )}
      </section>

      {/* Report Pemakaian Operasional & Efisiensi Solar Forklift */}
      <ForkliftUsageReport
        selectedDate={selectedDate}
        units={units}
        recentFuelLogs={recentFuelLogs}
        fuelLogsToday={fuelLogs}
        recentForkliftInspections={recentForkliftInspections}
        inspectionsToday={inspections}
        onNavigate={onNavigate}
        onNotify={onNotify}
      />

      {/* Progres Modul Pengecekan */}
      <section className="bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE5DF] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[#0F2419]">Menu Pengecekan</h2>
            <p className="text-xs text-[#4D6659] mt-0.5">
              Pilih menu untuk mengisi checklist atau mencatat pengisian solar.
            </p>
          </div>
        </div>

        <div className="divide-y divide-[#DCE5DF]">
          {moduleGroups.map((group) => (
            <div key={group.heading}>
              <div className="px-5 py-2 bg-[#F5F8F6] text-[11px] font-semibold uppercase tracking-wide text-[#4D6659]">
                {group.heading}
              </div>
              <div className="divide-y divide-[#DCE5DF] border-t border-[#DCE5DF]">
                {group.items.map((m) => {
                  const pct = m.total > 0 ? Math.min(100, Math.round((m.done / m.total) * 100)) : 0;
                  return (
                    <button
                      key={m.section}
                      type="button"
                      onClick={() => onNavigate(m.section)}
                      className="w-full text-left px-5 py-3.5 hover:bg-[#F5F8F6] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#0F2419] group-hover:text-[#15803D] transition-colors">
                          {m.title}
                        </div>
                        <div className="text-xs text-[#4D6659] mt-0.5">
                          {m.subtitle}
                          {m.extra ? ` · ${m.extra}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        <div className="w-28 sm:w-36 h-2 bg-[#EDF3EF] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#15803D] rounded-full transition-all duration-200"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-xs font-mono tabular-nums font-semibold text-[#0F2419] w-14 text-right">
                          {m.done}/{m.total}
                        </span>
                        <ArrowRight className="w-4 h-4 text-[#4D6659] group-hover:text-[#15803D] group-hover:translate-x-0.5 transition-all" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Grid Bawah: Temuan Terbaru & Antrian Aktif */}
      <div className="grid lg:grid-cols-2 gap-6 items-start">
        <section className="bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE5DF] flex items-center justify-between">
            <h2 className="text-base font-bold text-[#0F2419]">Temuan Perhatian &amp; Rusak</h2>
            <span className="text-xs font-mono tabular-nums text-[#4D6659]">
              {findings.length} item
            </span>
          </div>
          {findings.length === 0 ? (
            <div className="px-5 py-8 text-center text-sm text-[#4D6659]">
              Tidak ada temuan kerusakan atau peringatan pada tanggal ini.
            </div>
          ) : (
            <div className="divide-y divide-[#DCE5DF]">
              {findings.slice(0, 6).map((f) => (
                <div key={f.id} className="px-5 py-3.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#0F2419] truncate">
                      {f.targetName}
                    </div>
                    <div className="text-xs text-[#4D6659] mt-0.5">
                      {CATEGORY_LABELS[f.category]} · {f.reporterName} ·{' '}
                      <span className="font-mono tabular-nums">{formatTimeId(f.createdAt)}</span>
                    </div>
                    {f.notes && (
                      <p className="text-xs text-[#0F2419]/80 mt-1 line-clamp-2">{f.notes}</p>
                    )}
                  </div>
                  <CheckStatusText status={f.overallStatus} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE5DF] flex items-center justify-between gap-3">
            <h2 className="text-base font-bold text-[#0F2419]">Antrian Bongkar Muat</h2>
            <button
              type="button"
              onClick={() => onNavigate('queue')}
              className="text-xs font-semibold text-[#15803D] hover:text-[#166534] whitespace-nowrap"
            >
              Kelola Antrian
            </button>
          </div>
          {loadingQueue.length === 0 ? (
            <div className="px-5 py-8 text-center">
              <p className="text-sm text-[#4D6659]">Belum ada antrian kendaraan hari ini.</p>
              <button
                type="button"
                onClick={() => onNavigate('queue')}
                className="mt-3 text-xs font-semibold text-[#15803D] hover:underline"
              >
                + Tambah Antrian Baru
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#DCE5DF]">
              {loadingQueue.slice(0, 6).map((q) => {
                const isMuat = q.activityType === 'muat';
                return (
                  <div
                    key={q.id}
                    className={`px-5 py-3.5 flex items-center justify-between gap-3 ${
                      isMuat ? 'bg-[#FFF7ED]' : 'bg-[#EFF6FF]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-bold text-white shrink-0 ${
                            isMuat ? 'bg-[#C2410C]' : 'bg-[#1D4ED8]'
                          }`}
                        >
                          {isMuat ? 'MUAT' : 'BONGKAR'}
                        </span>
                        <span
                          className={`font-mono tabular-nums text-xs font-bold ${
                            isMuat ? 'text-[#9A3412]' : 'text-[#1E40AF]'
                          }`}
                        >
                          {q.queueNumber}
                        </span>
                        <span className="text-sm font-semibold font-mono text-[#0F2419] truncate">
                          {q.plateNumber}
                        </span>
                      </div>
                      <div className="text-xs text-[#4D6659] mt-1 truncate">
                        {q.doorLocation ? `${q.doorLocation} · ` : ''}
                        {q.driverName}
                        {isMuat
                          ? ` · ${q.customerName || '—'}`
                          : q.deliveryOrderNo
                            ? ` · SJ: ${q.deliveryOrderNo}`
                            : ''}
                      </div>
                    </div>
                    <QueueStatusText status={q.status} />
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Modal Tambah Stok Solar */}
      {showAddStockModal && (
        <AddFuelStockModal
          currentLiters={fuelStock?.currentLiters ?? 0}
          reporterName={reporterName}
          onClose={() => setShowAddStockModal(false)}
          onSubmit={async (addedLiters, note) => {
            await onAddFuelStock({ addedLiters, reporterName, note });
            onNotify('success', `Stok solar ditambah +${addedLiters.toFixed(1)} L.`);
          }}
        />
      )}

      {/* Modal Atur / Koreksi Stok Solar */}
      {showConfigStockModal && (
        <ConfigFuelStockModal
          initial={fuelStock}
          onClose={() => setShowConfigStockModal(false)}
          onSubmit={async (payload) => {
            await onSetFuelStock({ ...payload, reporterName });
            onNotify(
              'success',
              `Sisa stok solar diatur ke ${payload.currentLiters.toLocaleString('id-ID')} L.`
            );
          }}
        />
      )}
    </div>
  );
}

function AddFuelStockModal({
  currentLiters,
  reporterName,
  onClose,
  onSubmit,
}: {
  currentLiters: number;
  reporterName: string;
  onClose: () => void;
  onSubmit: (addedLiters: number, note: string) => Promise<void>;
}) {
  const [liters, setLiters] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsed = Number(liters);
  const preview = Number.isFinite(parsed) && parsed > 0 ? currentLiters + parsed : currentLiters;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 100000) {
      setError('Masukkan jumlah liter yang valid (> 0).');
      return;
    }
    setSaving(true);
    try {
      await onSubmit(parsed, note);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah stok solar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F2419]/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white w-full max-w-sm rounded-xl border border-[#DCE5DF] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#DCE5DF] bg-[#F5F8F6] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#0F2419]">Tambah Stok Solar</h3>
            <p className="text-[11px] text-[#4D6659]">
              Stok saat ini: {currentLiters.toLocaleString('id-ID')} L · Pelapor:{' '}
              {reporterName || 'Admin'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#4D6659] hover:text-[#0F2419] rounded-lg"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
              Jumlah Solar Masuk (Liter) <span className="text-[#B91C1C]">*</span>
            </label>
            <input
              type="number"
              step="0.1"
              min="0.1"
              max="100000"
              required
              autoFocus
              value={liters}
              onChange={(e) => setLiters(e.target.value)}
              placeholder="Contoh: 1000"
              className="w-full h-11 px-3.5 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
            />
            {Number.isFinite(parsed) && parsed > 0 && (
              <p className="text-[11px] text-[#15803D] font-mono mt-1">
                Estimasi setelah ditambah: {preview.toLocaleString('id-ID')} L
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
              Catatan / No. DO (opsional)
            </label>
            <input
              type="text"
              maxLength={140}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: Kiriman solar tangki / DO-012"
              className="w-full h-10 px-3 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
            />
          </div>
          {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-[#DCE5DF] bg-[#F5F8F6]">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium bg-white border border-[#DCE5DF] rounded-lg hover:bg-[#EDF3EF]"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-lg"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Simpan Stok
          </button>
        </div>
      </form>
    </div>
  );
}

function ConfigFuelStockModal({
  initial,
  onClose,
  onSubmit,
}: {
  initial: FuelStockDoc | null;
  onClose: () => void;
  onSubmit: (payload: {
    currentLiters: number;
    capacityLiters: number;
    minThresholdLiters: number;
    note: string;
  }) => Promise<void>;
}) {
  const [currentLiters, setCurrentLiters] = useState(
    initial ? String(initial.currentLiters) : ''
  );
  const [capacityLiters, setCapacityLiters] = useState(
    initial ? String(initial.capacityLiters) : '5000'
  );
  const [minThresholdLiters, setMinThresholdLiters] = useState(
    initial ? String(initial.minThresholdLiters) : '500'
  );
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cur = Number(currentLiters);
    const cap = Number(capacityLiters);
    const min = Number(minThresholdLiters);
    if (!Number.isFinite(cur) || cur < 0 || cur > 100000) {
      setError('Sisa stok harus antara 0 - 100.000 liter.');
      return;
    }
    if (!Number.isFinite(cap) || cap < 100 || cap > 100000) {
      setError('Kapasitas tangki harus antara 100 - 100.000 liter.');
      return;
    }
    if (!Number.isFinite(min) || min < 0 || min > 50000) {
      setError('Batas peringatan harus antara 0 - 50.000 liter.');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        currentLiters: cur,
        capacityLiters: Math.max(cap, cur),
        minThresholdLiters: min,
        note,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan stok.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F2419]/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white w-full max-w-sm rounded-xl border border-[#DCE5DF] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#DCE5DF] bg-[#F5F8F6] flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#0F2419]">
            {initial ? 'Atur / Koreksi Stok Solar' : 'Set Stok Awal Solar'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#4D6659] hover:text-[#0F2419] rounded-lg"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
              Sisa Stok Saat Ini (Liter) <span className="text-[#B91C1C]">*</span>
            </label>
            <input
              type="number"
              step="0.1"
              min="0"
              max="100000"
              required
              autoFocus
              value={currentLiters}
              onChange={(e) => setCurrentLiters(e.target.value)}
              placeholder="Contoh: 2500"
              className="w-full h-11 px-3.5 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Kapasitas Tangki (L)
              </label>
              <input
                type="number"
                step="1"
                min="100"
                max="100000"
                required
                value={capacityLiters}
                onChange={(e) => setCapacityLiters(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Batas Aman (L)
              </label>
              <input
                type="number"
                step="1"
                min="0"
                max="50000"
                required
                value={minThresholdLiters}
                onChange={(e) => setMinThresholdLiters(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
              Catatan (opsional)
            </label>
            <input
              type="text"
              maxLength={140}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: Hasil ukur stik tangki pagi"
              className="w-full h-10 px-3 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
            />
          </div>
          {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-[#DCE5DF] bg-[#F5F8F6]">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium bg-white border border-[#DCE5DF] rounded-lg hover:bg-[#EDF3EF]"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-lg"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Simpan
          </button>
        </div>
      </form>
    </div>
  );
}
