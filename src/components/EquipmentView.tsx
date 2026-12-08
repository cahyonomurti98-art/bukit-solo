import { useState } from 'react';
import { Check, ClipboardCheck, Fuel, Loader2, Pencil, X } from 'lucide-react';
import { CHECKLIST_TEMPLATES } from '../constants';
import type { CheckStatus, FuelLogDoc, InspectionDoc, UnitDoc, UnitType } from '../types';
import { formatDateId, formatShortDateId, formatTimeId } from '../utils/helpers';
import { ChecklistModal } from './ChecklistModal';
import { parseHourMeter } from './ForkliftUsageReport';
import { CheckStatusText } from './StatusText';

interface EquipmentViewProps {
  unitType: UnitType;
  selectedDate: string;
  units: UnitDoc[];
  inspections: InspectionDoc[];
  recentInspections?: InspectionDoc[];
  fuelLogsToday: FuelLogDoc[];
  recentFuelLogs: FuelLogDoc[];
  loading: boolean;
  reporterName: string;
  onReporterNameChange: (name: string) => void;
  onRenameForklift?: (unitId: string, newName: string, reporterName: string) => Promise<void>;
  onSubmitInspection: (params: {
    category: UnitType;
    targetId: string;
    targetName: string;
    date: string;
    overallStatus: CheckStatus;
    hourMeter?: string;
    checklistSummary: string[];
    notes?: string;
    reporterName: string;
    updateMasterUnit: boolean;
  }) => Promise<void>;
  onSubmitFuel?: (params: {
    unitId: string;
    unitName: string;
    unitType: 'forklift' | 'genset';
    date: string;
    liters: number;
    hourMeter?: string;
    operatingHours?: number;
    notes?: string;
    reporterName: string;
  }) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const META: Record<UnitType, { title: string; supportsFuel: boolean; canRename: boolean }> = {
  forklift: {
    title: 'Cek Forklift',
    supportsFuel: true,
    canRename: true,
  },
  genset: {
    title: 'Cek Genset',
    supportsFuel: true,
    canRename: false,
  },
};

export function EquipmentView({
  unitType,
  selectedDate,
  units,
  inspections,
  recentInspections,
  fuelLogsToday,
  recentFuelLogs,
  loading,
  reporterName,
  onReporterNameChange,
  onRenameForklift,
  onSubmitInspection,
  onSubmitFuel,
  onNotify,
}: EquipmentViewProps) {
  const meta = META[unitType];
  const filteredUnits = units.filter((u) => u.type === unitType);
  const filteredInspections = inspections.filter((i) => i.category === unitType);
  const filteredFuelToday = fuelLogsToday.filter((f) => f.unitType === unitType);
  const filteredFuelRecent = recentFuelLogs.filter((f) => f.unitType === unitType);

  const [activeTab, setActiveTab] = useState<'units' | 'fuel' | 'history'>('units');
  const [checkingUnit, setCheckingUnit] = useState<UnitDoc | null>(null);

  // Edit nama forklift inline
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [editNameVal, setEditNameVal] = useState('');
  const [renaming, setRenaming] = useState(false);

  // Form isi solar
  const [fuelUnitId, setFuelUnitId] = useState<string>('');
  const [liters, setLiters] = useState('');
  const [fuelHm, setFuelHm] = useState('');
  const [fuelNotes, setFuelNotes] = useState('');
  const [savingFuel, setSavingFuel] = useState(false);

  const effectiveFuelUnit =
    filteredUnits.find((u) => u.id === fuelUnitId) || filteredUnits[0] || null;

  const lastUnitHm = (() => {
    if (!effectiveFuelUnit) return null;
    const candidates: number[] = [];
    for (const f of filteredFuelRecent) {
      if (f.unitId === effectiveFuelUnit.id) {
        const val = parseHourMeter(f.hourMeter);
        if (val !== null) candidates.push(val);
      }
    }
    for (const ins of filteredInspections) {
      if (ins.targetId === effectiveFuelUnit.id) {
        const val = parseHourMeter(ins.hourMeter);
        if (val !== null) candidates.push(val);
      }
    }
    if (recentInspections) {
      for (const ins of recentInspections) {
        if (ins.targetId === effectiveFuelUnit.id) {
          const val = parseHourMeter(ins.hourMeter);
          if (val !== null) candidates.push(val);
        }
      }
    }
    return candidates.length > 0 ? Math.max(...candidates) : null;
  })();

  const parsedLitersPreview = Number(liters.replace(',', '.'));
  const parsedHmPreview = parseHourMeter(fuelHm);
  const hmDeltaPreview =
    lastUnitHm !== null && parsedHmPreview !== null && parsedHmPreview > lastUnitHm
      ? Math.round((parsedHmPreview - lastUnitHm) * 10) / 10
      : null;
  const estLphPreview =
    hmDeltaPreview !== null &&
    hmDeltaPreview > 0 &&
    Number.isFinite(parsedLitersPreview) &&
    parsedLitersPreview > 0
      ? parsedLitersPreview / hmDeltaPreview
      : null;

  const totalSolarToday = filteredFuelToday.reduce((sum, f) => sum + f.liters, 0);

  const startRename = (unit: UnitDoc) => {
    setEditingUnitId(unit.id);
    setEditNameVal(unit.name);
  };

  const handleSaveRename = async (unit: UnitDoc) => {
    if (!onRenameForklift) return;
    if (reporterName.trim().length < 2) {
      onNotify('error', 'Isi Nama Pelapor terlebih dahulu di bagian atas sebelum mengubah nama unit.');
      return;
    }
    if (editNameVal.trim().length < 2) {
      onNotify('error', 'Nama unit minimal 2 karakter.');
      return;
    }
    setRenaming(true);
    try {
      await onRenameForklift(unit.id, editNameVal, reporterName);
      setEditingUnitId(null);
      onNotify('success', `Nama unit diperbarui menjadi "${editNameVal.trim()}".`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengubah nama unit.');
    } finally {
      setRenaming(false);
    }
  };

  const handleSaveFuel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmitFuel || !effectiveFuelUnit) return;
    if (unitType !== 'forklift' && unitType !== 'genset') return;
    if (reporterName.trim().length < 2) {
      onNotify('error', 'Nama pelapor wajib diisi.');
      return;
    }
    const parsedLiters = Number(liters.replace(',', '.'));
    if (!Number.isFinite(parsedLiters) || parsedLiters <= 0 || parsedLiters > 2000) {
      onNotify('error', 'Masukkan jumlah liter solar yang valid (1 – 2000 L).');
      return;
    }

    const autoHours =
      unitType === 'forklift' &&
      hmDeltaPreview !== null &&
      hmDeltaPreview > 0 &&
      hmDeltaPreview <= 500
        ? hmDeltaPreview
        : undefined;

    setSavingFuel(true);
    try {
      await onSubmitFuel({
        unitId: effectiveFuelUnit.id,
        unitName: effectiveFuelUnit.name,
        unitType,
        date: selectedDate,
        liters: parsedLiters,
        hourMeter: fuelHm,
        operatingHours: autoHours,
        notes: fuelNotes,
        reporterName,
      });
      setLiters('');
      setFuelHm('');
      setFuelNotes('');
      onNotify('success', `Isi solar ${parsedLiters.toFixed(1)} L untuk ${effectiveFuelUnit.name} tersimpan.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan data isi solar.');
    } finally {
      setSavingFuel(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F2419]">{meta.title}</h1>
        </div>

        {/* Segmented Control */}
        <div className="inline-flex items-center gap-1 p-1 bg-[#EDF3EF] rounded-lg self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab('units')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'units'
                ? 'bg-white text-[#0F2419] shadow-xs'
                : 'text-[#4D6659] hover:text-[#0F2419]'
            }`}
          >
            Daftar Unit ({filteredUnits.length})
          </button>
          {meta.supportsFuel && (
            <button
              type="button"
              onClick={() => setActiveTab('fuel')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'fuel'
                  ? 'bg-white text-[#0F2419] shadow-xs'
                  : 'text-[#4D6659] hover:text-[#0F2419]'
              }`}
            >
              Isi Solar ({totalSolarToday.toFixed(1)} L)
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'history'
                ? 'bg-white text-[#0F2419] shadow-xs'
                : 'text-[#4D6659] hover:text-[#0F2419]'
            }`}
          >
            Riwayat Cek ({filteredInspections.length})
          </button>
        </div>
      </div>

      {/* TAB: DAFTAR UNIT */}
      {activeTab === 'units' && (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {loading && filteredUnits.length === 0
            ? [1, 2, 3].map((k) => (
                <div
                  key={k}
                  className="bg-white border border-[#DCE5DF] rounded-xl p-5 h-44 animate-pulse"
                />
              ))
            : filteredUnits.map((unit) => {
                const todayChecks = filteredInspections.filter((i) => i.targetId === unit.id);
                const latestToday = todayChecks[0];
                const solarUnitToday = filteredFuelToday
                  .filter((f) => f.unitId === unit.id)
                  .reduce((s, f) => s + f.liters, 0);
                const isEditing = editingUnitId === unit.id;

                return (
                  <div
                    key={unit.id}
                    className="bg-white border border-[#DCE5DF] rounded-xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[#4D6659]">
                          {unit.code}
                        </span>
                        <CheckStatusText
                          status={latestToday ? latestToday.overallStatus : unit.lastStatus}
                        />
                      </div>

                      {isEditing ? (
                        <div className="mt-2.5 flex items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={80}
                            autoFocus
                            value={editNameVal}
                            onChange={(e) => setEditNameVal(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleSaveRename(unit);
                              if (e.key === 'Escape') setEditingUnitId(null);
                            }}
                            className="flex-1 min-w-0 h-9 px-2.5 text-sm font-semibold border border-[#15803D] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25"
                          />
                          <button
                            type="button"
                            disabled={renaming}
                            onClick={() => void handleSaveRename(unit)}
                            className="p-2 bg-[#15803D] text-white rounded-lg hover:bg-[#166534] disabled:opacity-60"
                            aria-label="Simpan nama unit"
                          >
                            {renaming ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Check className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingUnitId(null)}
                            className="p-2 border border-[#DCE5DF] text-[#4D6659] rounded-lg hover:bg-[#EDF3EF]"
                            aria-label="Batal ubah nama"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <div className="mt-1.5 flex items-center justify-between gap-2">
                          <h3 className="text-lg font-bold text-[#0F2419] truncate">{unit.name}</h3>
                          {meta.canRename && (
                            <button
                              type="button"
                              onClick={() => startRename(unit)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#4D6659] hover:text-[#15803D] hover:bg-[#EDF3EF] rounded-md transition-colors whitespace-nowrap shrink-0"
                              title="Edit nama forklift"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit Nama
                            </button>
                          )}
                        </div>
                      )}

                      <div className="mt-2.5 text-xs text-[#4D6659] space-y-1">
                        <div>
                          Cek terakhir:{' '}
                          <span className="text-[#0F2419] font-medium">
                            {latestToday
                              ? `Tgl ini, ${formatTimeId(latestToday.createdAt)} (${latestToday.reporterName})`
                              : unit.lastCheckedDate
                                ? `${formatShortDateId(unit.lastCheckedDate)} (${unit.lastReporter || '-'})`
                                : 'Belum pernah dicek'}
                          </span>
                        </div>
                        {meta.supportsFuel && (
                          <div>
                            Solar tgl ini:{' '}
                            <span className="font-mono tabular-nums font-semibold text-[#0F2419]">
                              {solarUnitToday.toFixed(1)} L
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-3 border-t border-[#DCE5DF]">
                      <button
                        type="button"
                        onClick={() => setCheckingUnit(unit)}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap"
                      >
                        <ClipboardCheck className="w-4 h-4" />
                        Cek Unit
                      </button>
                      {meta.supportsFuel && (
                        <button
                          type="button"
                          onClick={() => {
                            setFuelUnitId(unit.id);
                            setActiveTab('fuel');
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-[#0F2419] bg-[#EDF3EF] hover:bg-[#DCE5DF] rounded-lg transition-colors whitespace-nowrap"
                        >
                          <Fuel className="w-4 h-4 text-[#15803D]" />
                          Solar
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
        </div>
      )}

      {/* TAB: ISI SOLAR */}
      {activeTab === 'fuel' && meta.supportsFuel && (
        <div className="grid lg:grid-cols-5 gap-6 items-start">
          <form
            onSubmit={handleSaveFuel}
            className="lg:col-span-2 bg-white border border-[#DCE5DF] rounded-xl p-5 space-y-4"
          >
            <div>
              <h2 className="text-base font-bold text-[#0F2419]">Catat Pengisian Solar</h2>
              <p className="text-xs text-[#4D6659] mt-0.5">
                {formatDateId(selectedDate)}
                {reporterName.trim().length >= 2 && (
                  <>
                    {' · '}Pelapor:{' '}
                    <span className="font-semibold text-[#0F2419]">{reporterName.trim()}</span>
                  </>
                )}
              </p>
            </div>

            {reporterName.trim().length < 2 && (
              <div>
                <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                  Nama Pelapor <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={reporterName}
                  onChange={(e) => onReporterNameChange(e.target.value)}
                  placeholder="Tulis nama Anda (cukup sekali)"
                  className="w-full h-11 px-3.5 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Pilih Unit
              </label>
              <select
                value={effectiveFuelUnit?.id || ''}
                onChange={(e) => setFuelUnitId(e.target.value)}
                className="w-full h-11 px-3 text-sm bg-white border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
              >
                {filteredUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                  Jumlah Solar (Liter) <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  max="2000"
                  required
                  value={liters}
                  onChange={(e) => setLiters(e.target.value)}
                  placeholder="25.0"
                  className="w-full h-11 px-3.5 text-sm font-mono tabular-nums border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                  Hour Meter (HM)
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={fuelHm}
                  onChange={(e) => setFuelHm(e.target.value)}
                  placeholder={lastUnitHm !== null ? `> ${lastUnitHm}` : '1245 HM'}
                  className="w-full h-11 px-3.5 text-sm font-mono tabular-nums border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                />
              </div>
            </div>

            {unitType === 'forklift' && (
              <div className="bg-[#F5F8F6] border border-[#DCE5DF] rounded-lg px-3.5 py-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#0F2419]">Jam Jalan (Selisih HM)</span>
                  <span className="font-mono tabular-nums font-bold text-[#15803D]">
                    {hmDeltaPreview !== null ? `${hmDeltaPreview.toFixed(1)} jam` : '—'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#4D6659] font-mono tabular-nums">
                  <span>
                    {lastUnitHm !== null
                      ? `HM terakhir: ${lastUnitHm.toLocaleString('id-ID', { maximumFractionDigits: 1 })}`
                      : 'Belum ada data HM sebelumnya'}
                  </span>
                  {estLphPreview !== null && (
                    <span className="text-[#15803D] font-semibold">
                      Est. {estLphPreview.toFixed(2)} L/jam
                    </span>
                  )}
                </div>
                {lastUnitHm !== null && parsedHmPreview !== null && parsedHmPreview <= lastUnitHm && (
                  <p className="text-[11px] text-[#B45309]">
                    Isi HM lebih besar dari{' '}
                    {lastUnitHm.toLocaleString('id-ID', { maximumFractionDigits: 1 })} agar selisih
                    jam jalan terhitung.
                  </p>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Catatan (opsional)
              </label>
              <textarea
                rows={2}
                maxLength={300}
                value={fuelNotes}
                onChange={(e) => setFuelNotes(e.target.value)}
                placeholder="Misal: isi penuh tangki / dari jerigen cadangan"
                className="w-full px-3.5 py-2.5 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D] resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={savingFuel || !effectiveFuelUnit}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-lg transition-colors"
            >
              {savingFuel ? <Loader2 className="w-4 h-4 animate-spin" /> : <Fuel className="w-4 h-4" />}
              Simpan Pengisian Solar
            </button>
          </form>

          <section className="lg:col-span-3 bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE5DF] flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#0F2419]">Riwayat Isi Solar Terbaru</h2>
              <span className="text-xs font-mono tabular-nums text-[#4D6659]">
                Tgl ini: {totalSolarToday.toFixed(1)} L
              </span>
            </div>
            {filteredFuelRecent.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-[#4D6659]">
                Belum ada catatan pengisian solar.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#DCE5DF] bg-[#F5F8F6] text-xs font-semibold text-[#4D6659]">
                      <th className="py-2.5 px-4">Tanggal</th>
                      <th className="py-2.5 px-4">Unit</th>
                      <th className="py-2.5 px-4 text-right">Liter</th>
                      <th className="py-2.5 px-4">HM</th>
                      <th className="py-2.5 px-4">Pelapor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE5DF] text-sm">
                    {filteredFuelRecent.slice(0, 25).map((f) => (
                      <tr key={f.id} className="hover:bg-[#F5F8F6]/70">
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#4D6659] whitespace-nowrap">
                          {formatShortDateId(f.date)} · {formatTimeId(f.createdAt)}
                        </td>
                        <td className="py-3 px-4 font-medium text-[#0F2419] whitespace-nowrap">
                          {f.unitName}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#15803D] whitespace-nowrap">
                          {f.liters.toFixed(1)} L
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#4D6659] whitespace-nowrap">
                          <div>{f.hourMeter || '-'}</div>
                          {typeof f.operatingHours === 'number' && f.operatingHours > 0 && (
                            <div className="text-[10px] text-[#0F2419]">
                              {f.operatingHours.toFixed(1)} jam
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#0F2419]">
                          <div>{f.reporterName}</div>
                          {f.notes && <div className="text-[#4D6659] truncate max-w-[180px]">{f.notes}</div>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB: RIWAYAT CEK */}
      {activeTab === 'history' && (
        <section className="bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE5DF] flex items-center justify-between">
            <h2 className="text-base font-bold text-[#0F2419]">
              Riwayat Pengecekan · {formatDateId(selectedDate)}
            </h2>
            <span className="text-xs font-mono tabular-nums text-[#4D6659]">
              {filteredInspections.length} laporan
            </span>
          </div>
          {filteredInspections.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-[#4D6659]">
              Belum ada laporan pengecekan {meta.title.toLowerCase()} pada tanggal ini.
            </div>
          ) : (
            <div className="divide-y divide-[#DCE5DF]">
              {filteredInspections.map((item) => (
                <div key={item.id} className="px-5 py-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-sm font-bold text-[#0F2419]">{item.targetName}</span>
                      <span className="text-xs text-[#4D6659] ml-2">
                        · {item.reporterName} ·{' '}
                        <span className="font-mono tabular-nums">
                          {formatTimeId(item.createdAt)}
                        </span>
                        {item.hourMeter ? ` · HM: ${item.hourMeter}` : ''}
                      </span>
                    </div>
                    <CheckStatusText status={item.overallStatus} />
                  </div>
                  {item.notes && (
                    <p className="text-xs text-[#0F2419] bg-[#F5F8F6] px-3 py-2 rounded-md">
                      Catatan: {item.notes}
                    </p>
                  )}
                  <details className="text-xs text-[#4D6659]">
                    <summary className="cursor-pointer font-medium text-[#15803D] hover:underline select-none">
                      Lihat detail {item.checklistSummary.length} item checklist
                    </summary>
                    <ul className="mt-2 grid sm:grid-cols-2 gap-1.5 pl-4 list-disc text-[#0F2419]/85">
                      {item.checklistSummary.map((line, idx) => (
                        <li key={idx}>{line}</li>
                      ))}
                    </ul>
                  </details>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {checkingUnit && (
        <ChecklistModal
          title={`Cek ${checkingUnit.name}`}
          subtitle={`${checkingUnit.code} · ${formatDateId(selectedDate)}`}
          items={CHECKLIST_TEMPLATES[unitType]}
          showHourMeter={unitType === 'forklift' || unitType === 'genset'}
          reporterName={reporterName}
          onReporterNameChange={onReporterNameChange}
          onClose={() => setCheckingUnit(null)}
          onSubmit={async (payload) => {
            await onSubmitInspection({
              category: unitType,
              targetId: checkingUnit.id,
              targetName: checkingUnit.name,
              date: selectedDate,
              overallStatus: payload.overallStatus,
              hourMeter: payload.hourMeter,
              checklistSummary: payload.checklistSummary,
              notes: payload.notes,
              reporterName: payload.reporterName,
              updateMasterUnit: true,
            });
            onNotify('success', `Laporan cek ${checkingUnit.name} berhasil disimpan.`);
          }}
        />
      )}
    </div>
  );
}
