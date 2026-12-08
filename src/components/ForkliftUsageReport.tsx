import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Forklift, Settings2, X } from 'lucide-react';
import type { FuelLogDoc, InspectionDoc, NavSection, UnitDoc } from '../types';
import { formatShortDateId } from '../utils/helpers';

export type EfficiencyPeriod = 'today' | '7d' | '30d' | 'month';

export interface FuelStandard {
  iritMax: number;
  borosMin: number;
}

const STANDARD_STORAGE_KEY = 'bma_semarang_forklift_fuel_std';
const DEFAULT_STANDARD: FuelStandard = { iritMax: 2.5, borosMin: 4.0 };

function readFuelStandard(): FuelStandard {
  try {
    const raw = localStorage.getItem(STANDARD_STORAGE_KEY);
    if (!raw) return DEFAULT_STANDARD;
    const parsed = JSON.parse(raw) as Partial<FuelStandard>;
    const iritMax = Number(parsed.iritMax);
    const borosMin = Number(parsed.borosMin);
    if (
      Number.isFinite(iritMax) &&
      Number.isFinite(borosMin) &&
      iritMax > 0 &&
      borosMin > iritMax &&
      borosMin <= 50
    ) {
      return { iritMax, borosMin };
    }
    return DEFAULT_STANDARD;
  } catch {
    return DEFAULT_STANDARD;
  }
}

/**
 * Ekstrak angka Hour Meter dari string bebas seperti "1245.5 HM", "1,245", "1245,5", "HM: 890".
 */
export function parseHourMeter(raw?: string): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim();
  if (!cleaned) return null;

  // Tangani format ribuan Indonesia (mis. "1.245,5") atau desimal koma ("1245,5")
  const match = cleaned.match(/\d[\d.,]*/);
  if (!match) return null;
  let token = match[0];

  if (token.includes('.') && token.includes(',')) {
    // Jika koma setelah titik -> "1.245,5"
    if (token.lastIndexOf(',') > token.lastIndexOf('.')) {
      token = token.replace(/\./g, '').replace(',', '.');
    } else {
      // "1,245.5"
      token = token.replace(/,/g, '');
    }
  } else if (token.includes(',')) {
    const parts = token.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      token = `${parts[0]}.${parts[1]}`;
    } else {
      token = token.replace(/,/g, '');
    }
  }

  const num = Number(token);
  if (!Number.isFinite(num) || num < 0 || num > 1000000) return null;
  return num;
}

function shiftDateStr(baseYmd: string, deltaDays: number): string {
  const [y, m, d] = baseYmd.split('-').map(Number);
  if (!y || !m || !d) return baseYmd;
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function getPeriodRange(selectedDate: string, period: EfficiencyPeriod): {
  startDate: string;
  endDate: string;
  label: string;
} {
  if (period === 'today') {
    return {
      startDate: selectedDate,
      endDate: selectedDate,
      label: formatShortDateId(selectedDate),
    };
  }
  if (period === '7d') {
    const start = shiftDateStr(selectedDate, -6);
    return {
      startDate: start,
      endDate: selectedDate,
      label: `${formatShortDateId(start)} – ${formatShortDateId(selectedDate)}`,
    };
  }
  if (period === '30d') {
    const start = shiftDateStr(selectedDate, -29);
    return {
      startDate: start,
      endDate: selectedDate,
      label: `${formatShortDateId(start)} – ${formatShortDateId(selectedDate)}`,
    };
  }
  const monthStart = `${selectedDate.slice(0, 7)}-01`;
  return {
    startDate: monthStart,
    endDate: selectedDate,
    label: `${formatShortDateId(monthStart)} – ${formatShortDateId(selectedDate)}`,
  };
}

type EfficiencyStatus = 'irit' | 'normal' | 'boros' | 'need_hm' | 'no_fuel' | 'empty';

interface ForkliftReportRow {
  unit: UnitDoc;
  hmStart: number | null;
  hmEnd: number | null;
  hours: number;
  liters: number;
  refuelCount: number;
  litersPerHour: number | null;
  status: EfficiencyStatus;
}

interface HmPoint {
  date: string;
  ts: number;
  value: number;
}

interface ForkliftUsageReportProps {
  selectedDate: string;
  units: UnitDoc[];
  recentFuelLogs: FuelLogDoc[];
  fuelLogsToday: FuelLogDoc[];
  recentForkliftInspections: InspectionDoc[];
  inspectionsToday: InspectionDoc[];
  onNavigate: (section: NavSection) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const PERIOD_OPTIONS: Array<{ id: EfficiencyPeriod; label: string }> = [
  { id: 'today', label: 'Tgl Ini' },
  { id: '7d', label: '7 Hari' },
  { id: '30d', label: '30 Hari' },
  { id: 'month', label: 'Bulan Ini' },
];

export function ForkliftUsageReport({
  selectedDate,
  units,
  recentFuelLogs,
  fuelLogsToday,
  recentForkliftInspections,
  inspectionsToday,
  onNavigate,
  onNotify,
}: ForkliftUsageReportProps) {
  const [period, setPeriod] = useState<EfficiencyPeriod>('7d');
  const [standard, setStandard] = useState<FuelStandard>(() => readFuelStandard());
  const [showStdModal, setShowStdModal] = useState(false);

  const range = useMemo(() => getPeriodRange(selectedDate, period), [selectedDate, period]);

  const forkliftUnits = useMemo(
    () => units.filter((u) => u.type === 'forklift').sort((a, b) => a.order - b.order),
    [units]
  );

  // Gabung & deduplikasi fuel_logs serta inspections forklift agar data tanggal aktif selalu termuat
  const allForkliftFuel = useMemo(() => {
    const map = new Map<string, FuelLogDoc>();
    for (const f of recentFuelLogs) {
      if (f.unitType === 'forklift') map.set(f.id, f);
    }
    for (const f of fuelLogsToday) {
      if (f.unitType === 'forklift') map.set(f.id, f);
    }
    return Array.from(map.values());
  }, [recentFuelLogs, fuelLogsToday]);

  const allForkliftInspections = useMemo(() => {
    const map = new Map<string, InspectionDoc>();
    for (const i of recentForkliftInspections) {
      if (i.category === 'forklift') map.set(i.id, i);
    }
    for (const i of inspectionsToday) {
      if (i.category === 'forklift') map.set(i.id, i);
    }
    return Array.from(map.values());
  }, [recentForkliftInspections, inspectionsToday]);

  const rows: ForkliftReportRow[] = useMemo(() => {
    return forkliftUnits.map((unit) => {
      const unitFuelInRange = allForkliftFuel.filter(
        (f) => f.unitId === unit.id && f.date >= range.startDate && f.date <= range.endDate
      );
      const liters =
        Math.round(unitFuelInRange.reduce((sum, f) => sum + (Number(f.liters) || 0), 0) * 10) / 10;
      const refuelCount = unitFuelInRange.length;

      // Kumpulkan seluruh titik bacaan HM dari fuel_logs & inspections
      const hmPoints: HmPoint[] = [];
      for (const f of allForkliftFuel) {
        if (f.unitId !== unit.id) continue;
        const val = parseHourMeter(f.hourMeter);
        if (val !== null) {
          hmPoints.push({
            date: f.date,
            ts: f.createdAt?.toMillis ? f.createdAt.toMillis() : 0,
            value: val,
          });
        }
      }
      for (const ins of allForkliftInspections) {
        if (ins.targetId !== unit.id) continue;
        const val = parseHourMeter(ins.hourMeter);
        if (val !== null) {
          hmPoints.push({
            date: ins.date,
            ts: ins.createdAt?.toMillis ? ins.createdAt.toMillis() : 0,
            value: val,
          });
        }
      }

      hmPoints.sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return a.ts - b.ts;
      });

      const inRangeHm = hmPoints.filter(
        (p) => p.date >= range.startDate && p.date <= range.endDate
      );
      const beforeRangeHm = hmPoints.filter((p) => p.date < range.startDate);

      let hmStart: number | null = null;
      let hmEnd: number | null = null;
      let hmDelta = 0;

      if (inRangeHm.length > 0) {
        hmEnd = Math.max(...inRangeHm.map((p) => p.value));
        const prevBaseline =
          beforeRangeHm.length > 0 ? beforeRangeHm[beforeRangeHm.length - 1].value : null;
        if (prevBaseline !== null && prevBaseline <= hmEnd) {
          hmStart = prevBaseline;
        } else {
          hmStart = Math.min(...inRangeHm.map((p) => p.value));
        }
        hmDelta = Math.max(0, Math.round((hmEnd - hmStart) * 10) / 10);
      }

      const hours = hmDelta;

      const litersPerHour =
        hours > 0 && liters > 0 ? Math.round((liters / hours) * 100) / 100 : null;

      let status: EfficiencyStatus = 'empty';
      if (liters === 0 && hours === 0) {
        status = 'empty';
      } else if (liters > 0 && hours === 0) {
        status = 'need_hm';
      } else if (liters === 0 && hours > 0) {
        status = 'no_fuel';
      } else if (litersPerHour !== null) {
        if (litersPerHour <= standard.iritMax) status = 'irit';
        else if (litersPerHour <= standard.borosMin) status = 'normal';
        else status = 'boros';
      }

      return {
        unit,
        hmStart,
        hmEnd,
        hours,
        liters,
        refuelCount,
        litersPerHour,
        status,
      };
    });
  }, [forkliftUnits, allForkliftFuel, allForkliftInspections, range, standard]);

  const totalHours = Math.round(rows.reduce((s, r) => s + r.hours, 0) * 10) / 10;
  const totalLiters = Math.round(rows.reduce((s, r) => s + r.liters, 0) * 10) / 10;
  const totalRefuels = rows.reduce((s, r) => s + r.refuelCount, 0);
  const avgLph =
    totalHours > 0 && totalLiters > 0 ? Math.round((totalLiters / totalHours) * 100) / 100 : null;
  const borosCount = rows.filter((r) => r.status === 'boros').length;

  // Skala bar visual konsumsi L/jam
  const maxBarScale = Math.max(
    standard.borosMin * 1.4,
    ...rows.map((r) => (r.litersPerHour ? r.litersPerHour * 1.15 : 0))
  );
  const borosMarkerPct = Math.min(95, Math.round((standard.borosMin / maxBarScale) * 100));

  const saveStandard = (next: FuelStandard) => {
    setStandard(next);
    try {
      localStorage.setItem(STANDARD_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Abaikan jika storage dibatasi
    }
    onNotify(
      'success',
      `Standar konsumsi disimpan: Irit ≤ ${next.iritMax} L/jam · Boros > ${next.borosMin} L/jam.`
    );
  };

  return (
    <section className="bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-[#DCE5DF] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#E6F4EA] text-[#15803D] flex items-center justify-center shrink-0">
            <Forklift className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-[#0F2419]">
                Report Operasional &amp; Efisiensi Solar Forklift
              </h2>
              {borosCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#991B1B] bg-[#FEE2E2] px-2 py-0.5 rounded">
                  <AlertTriangle className="w-3 h-3" />
                  {borosCount} Unit Boros
                </span>
              )}
            </div>
            <p className="text-xs text-[#4D6659] mt-0.5">
              Periode {range.label} · Standar: Irit ≤{' '}
              <span className="font-mono text-[#0F2419]">{standard.iritMax}</span> · Normal s/d{' '}
              <span className="font-mono text-[#0F2419]">{standard.borosMin}</span> · Boros &gt;{' '}
              <span className="font-mono text-[#0F2419]">{standard.borosMin}</span> L/jam
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          <div className="inline-flex items-center gap-0.5 p-1 bg-[#EDF3EF] rounded-lg">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  period === opt.id
                    ? 'bg-white text-[#0F2419] shadow-xs'
                    : 'text-[#4D6659] hover:text-[#0F2419]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowStdModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F2419] bg-white border border-[#DCE5DF] hover:bg-[#EDF3EF] rounded-lg transition-colors whitespace-nowrap"
            title="Atur batas standar irit dan boros (L/jam)"
          >
            <Settings2 className="w-3.5 h-3.5" />
            Standar
          </button>
        </div>
      </div>

      {/* Ringkasan Mini Armada */}
      <div className="grid grid-cols-3 divide-x divide-[#DCE5DF] border-b border-[#DCE5DF] bg-[#F5F8F6]/70">
        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-[#4D6659]">Total Jam Jalan</div>
          <div className="mt-0.5 text-base sm:text-lg font-bold font-mono tabular-nums text-[#0F2419]">
            {totalHours.toFixed(1)}{' '}
            <span className="text-xs font-sans font-medium text-[#4D6659]">jam</span>
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-[#4D6659]">Total Solar Forklift</div>
          <div className="mt-0.5 text-base sm:text-lg font-bold font-mono tabular-nums text-[#0F2419]">
            {totalLiters.toFixed(1)}{' '}
            <span className="text-xs font-sans font-medium text-[#4D6659]">
              L ({totalRefuels}x)
            </span>
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-[#4D6659]">Rata-rata Konsumsi</div>
          <div
            className={`mt-0.5 text-base sm:text-lg font-bold font-mono tabular-nums ${
              avgLph === null
                ? 'text-[#4D6659]'
                : avgLph <= standard.iritMax
                  ? 'text-[#15803D]'
                  : avgLph <= standard.borosMin
                    ? 'text-[#0369A1]'
                    : 'text-[#B91C1C]'
            }`}
          >
            {avgLph !== null ? avgLph.toFixed(2) : '—'}
            {avgLph !== null && (
              <span className="text-xs font-sans font-medium text-[#4D6659] ml-1">L/jam</span>
            )}
          </div>
        </div>
      </div>

      {/* Tabel Per Unit Forklift */}
      {rows.length === 0 ? (
        <div className="px-5 py-8 text-center text-sm text-[#4D6659]">
          Data master unit forklift belum tersedia.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DCE5DF] bg-[#F5F8F6] text-[11px] font-semibold uppercase tracking-wide text-[#4D6659]">
                <th className="py-2.5 px-4">Unit Forklift</th>
                <th className="py-2.5 px-4">Hour Meter (HM)</th>
                <th className="py-2.5 px-4 text-right">Jam Jalan</th>
                <th className="py-2.5 px-4 text-right">Pakai Solar</th>
                <th className="py-2.5 px-4 min-w-[165px]">Konsumsi (L/Jam)</th>
                <th className="py-2.5 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE5DF] text-sm">
              {rows.map((r) => {
                const barPct =
                  r.litersPerHour !== null
                    ? Math.min(100, Math.max(4, Math.round((r.litersPerHour / maxBarScale) * 100)))
                    : 0;
                const barColor =
                  r.status === 'boros'
                    ? 'bg-[#B91C1C]'
                    : r.status === 'irit'
                      ? 'bg-[#15803D]'
                      : 'bg-[#0284C7]';

                return (
                  <tr key={r.unit.id} className="hover:bg-[#F5F8F6]/70">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-semibold text-[#0F2419]">{r.unit.name}</div>
                      <div className="text-[11px] font-mono text-[#4D6659]">{r.unit.code}</div>
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-[#4D6659] whitespace-nowrap">
                      {r.hmStart !== null && r.hmEnd !== null ? (
                        r.hmEnd > r.hmStart ? (
                          <span>
                            {r.hmStart.toLocaleString('id-ID', { maximumFractionDigits: 1 })}
                            <span className="mx-1 text-[#94A3B8]">→</span>
                            <strong className="text-[#0F2419]">
                              {r.hmEnd.toLocaleString('id-ID', { maximumFractionDigits: 1 })}
                            </strong>
                          </span>
                        ) : (
                          <span>
                            {r.hmEnd.toLocaleString('id-ID', { maximumFractionDigits: 1 })} HM
                          </span>
                        )
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="font-mono tabular-nums font-semibold text-[#0F2419]">
                        {r.hours > 0 ? `${r.hours.toFixed(1)} jam` : '—'}
                      </div>
                      {r.hours > 0 && (
                        <div className="text-[10px] text-[#4D6659]">selisih HM</div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="font-mono tabular-nums font-semibold text-[#0F2419]">
                        {r.liters > 0 ? `${r.liters.toFixed(1)} L` : '0.0 L'}
                      </div>
                      <div className="text-[10px] text-[#4D6659]">
                        {r.refuelCount > 0 ? `${r.refuelCount}x isi` : 'belum isi'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      {r.litersPerHour !== null ? (
                        <div className="space-y-1">
                          <div className="flex items-baseline justify-between gap-2 text-xs font-mono tabular-nums">
                            <span
                              className={`font-bold ${
                                r.status === 'boros'
                                  ? 'text-[#B91C1C]'
                                  : r.status === 'irit'
                                    ? 'text-[#15803D]'
                                    : 'text-[#0369A1]'
                              }`}
                            >
                              {r.litersPerHour.toFixed(2)} L/jam
                            </span>
                          </div>
                          <div className="relative w-full h-2 bg-[#EDF3EF] rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                              style={{ width: `${barPct}%` }}
                            />
                            <div
                              className="absolute inset-y-0 w-0.5 bg-[#0F2419]/45"
                              style={{ left: `${borosMarkerPct}%` }}
                              title={`Batas boros: ${standard.borosMin} L/jam`}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-[#4D6659] font-mono">—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <EfficiencyBadge status={r.status} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Footer Info & Aksi Cepat */}
      <div className="px-5 py-3 border-t border-[#DCE5DF] bg-[#F5F8F6] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#4D6659]">
        <span>
          Jam jalan selalu dihitung otomatis dari selisih <strong>Hour Meter (HM)</strong> saat cek
          atau isi solar.
        </span>
        <button
          type="button"
          onClick={() => onNavigate('forklift')}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D] hover:text-[#166534] whitespace-nowrap self-start sm:self-auto"
        >
          Catat HM / Solar
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {showStdModal && (
        <FuelStandardModal
          initial={standard}
          onClose={() => setShowStdModal(false)}
          onSave={saveStandard}
        />
      )}
    </section>
  );
}

function EfficiencyBadge({ status }: { status: EfficiencyStatus }) {
  switch (status) {
    case 'irit':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-[#E6F4EA] text-[#15803D]">
          Irit
        </span>
      );
    case 'normal':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-[#E0F2FE] text-[#0369A1]">
          Normal
        </span>
      );
    case 'boros':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-[#FEE2E2] text-[#B91C1C]">
          <AlertTriangle className="w-3 h-3" />
          Boros
        </span>
      );
    case 'need_hm':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-[#FEF3C7] text-[#92400E]">
          Perlu Data HM
        </span>
      );
    case 'no_fuel':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-[#EDF3EF] text-[#4D6659]">
          Belum Isi Solar
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-[#EDF3EF] text-[#4D6659]">
          Belum Ada Data
        </span>
      );
  }
}

function FuelStandardModal({
  initial,
  onClose,
  onSave,
}: {
  initial: FuelStandard;
  onClose: () => void;
  onSave: (next: FuelStandard) => void;
}) {
  const [iritMax, setIritMax] = useState(String(initial.iritMax));
  const [borosMin, setBorosMin] = useState(String(initial.borosMin));
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const i = Math.round(Number(iritMax) * 10) / 10;
    const b = Math.round(Number(borosMin) * 10) / 10;
    if (!Number.isFinite(i) || i <= 0 || i > 40) {
      setError('Batas irit harus lebih dari 0 L/jam.');
      return;
    }
    if (!Number.isFinite(b) || b <= i || b > 50) {
      setError('Batas boros harus lebih besar dari batas irit (maks. 50 L/jam).');
      return;
    }
    onSave({ iritMax: i, borosMin: b });
    onClose();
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
          <h3 className="text-sm font-bold text-[#0F2419]">Standar Konsumsi Solar Forklift</h3>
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
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Irit Maks (L/jam)
              </label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                max="40"
                required
                value={iritMax}
                onChange={(e) => setIritMax(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Batas Boros (L/jam)
              </label>
              <input
                type="number"
                step="0.1"
                min="0.2"
                max="50"
                required
                value={borosMin}
                onChange={(e) => setBorosMin(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
              />
            </div>
          </div>
          <p className="text-[11px] text-[#4D6659] leading-relaxed">
            Acuan umum forklift diesel 2,5–3,5 ton: <strong>Irit ≤ 2,5</strong> L/jam,{' '}
            <strong>Normal 2,6–4,0</strong> L/jam, dan <strong>Boros &gt; 4,0</strong> L/jam.
          </p>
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
            className="px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg"
          >
            Simpan
          </button>
        </div>
      </form>
    </div>
  );
}
