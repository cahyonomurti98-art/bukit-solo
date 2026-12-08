import { useMemo, useState } from 'react';
import { CheckCheck, ClipboardCheck, Loader2, Pencil, Search, X } from 'lucide-react';
import { APAR_TOTAL_COUNT, CHECKLIST_TEMPLATES } from '../constants';
import type { AparMediaType, AparUnitDoc, CheckStatus, MasterStatus } from '../types';
import { formatDateId, formatShortDateId } from '../utils/helpers';
import { CheckStatusText } from './StatusText';

interface AparViewProps {
  selectedDate: string;
  aparUnits: AparUnitDoc[];
  loading: boolean;
  reporterName: string;
  onReporterNameChange: (name: string) => void;
  onSubmitAparCheck: (params: {
    apar: AparUnitDoc;
    date: string;
    overallStatus: CheckStatus;
    checklistSummary: string[];
    notes?: string;
    location: string;
    expiryDate: string;
    reporterName: string;
  }) => Promise<void>;
  onUpdateAparMaster: (
    aparId: string,
    data: { location: string; mediaType: AparMediaType; capacityKg: number; expiryDate: string }
  ) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

type ItemState = 'baik' | 'perhatian' | 'rusak';

export function AparView({
  selectedDate,
  aparUnits,
  loading,
  reporterName,
  onReporterNameChange,
  onSubmitAparCheck,
  onUpdateAparMaster,
  onNotify,
}: AparViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | MasterStatus>('all');
  const [checkingApar, setCheckingApar] = useState<AparUnitDoc | null>(null);
  const [editingApar, setEditingApar] = useState<AparUnitDoc | null>(null);

  const stats = useMemo(() => {
    const layak = aparUnits.filter((a) => a.lastStatus === 'layak').length;
    const perhatian = aparUnits.filter((a) => a.lastStatus === 'perhatian').length;
    const rusak = aparUnits.filter((a) => a.lastStatus === 'rusak').length;
    const belum = aparUnits.filter((a) => a.lastStatus === 'belum').length;
    return { layak, perhatian, rusak, belum, checked: layak + perhatian + rusak };
  }, [aparUnits]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return aparUnits.filter((a) => {
      if (statusFilter !== 'all' && a.lastStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        a.code.toLowerCase().includes(q) ||
        a.location.toLowerCase().includes(q) ||
        a.mediaType.toLowerCase().includes(q)
      );
    });
  }, [aparUnits, search, statusFilter]);

  const progressPct = Math.round((stats.checked / APAR_TOTAL_COUNT) * 100);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F2419]">
            Cek APAR ({APAR_TOTAL_COUNT} Unit)
          </h1>
        </div>
        <div className="text-xs font-mono tabular-nums text-[#4D6659]">
          <strong className="text-[#15803D]">{stats.layak}</strong> layak ·{' '}
          <strong className="text-[#B45309]">{stats.perhatian}</strong> perhatian ·{' '}
          <strong className="text-[#B91C1C]">{stats.rusak}</strong> rusak ·{' '}
          <strong className="text-[#0F2419]">{stats.belum}</strong> belum
        </div>
      </div>

      {/* Progres Bar */}
      <div className="bg-white border border-[#DCE5DF] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex-1">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-semibold text-[#0F2419]">Progres Pengecekan APAR</span>
            <span className="font-mono tabular-nums text-[#4D6659]">
              {stats.checked} / {APAR_TOTAL_COUNT} unit ({progressPct}%)
            </span>
          </div>
          <div className="w-full h-2.5 bg-[#EDF3EF] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#15803D] rounded-full transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Toolbar Pencarian & Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#4D6659] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode (APAR-12) atau titik lokasi..."
            className="w-full h-10 pl-10 pr-3.5 text-sm bg-white border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EDF3EF] rounded-lg w-fit">
          {(
            [
              { id: 'all', label: `Semua (${aparUnits.length})` },
              { id: 'layak', label: `Layak (${stats.layak})` },
              { id: 'perhatian', label: `Perhatian (${stats.perhatian})` },
              { id: 'rusak', label: `Rusak (${stats.rusak})` },
              { id: 'belum', label: `Belum (${stats.belum})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-white text-[#0F2419] shadow-xs'
                  : 'text-[#4D6659] hover:text-[#0F2419]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tabel 18 Unit APAR */}
      <div className="bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DCE5DF] bg-[#F5F8F6] text-xs font-semibold text-[#4D6659]">
                <th className="py-2.5 px-4">Kode</th>
                <th className="py-2.5 px-4">Titik Penempatan</th>
                <th className="py-2.5 px-4">Media / Kapasitas</th>
                <th className="py-2.5 px-4">Exp / Refill</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Cek Terakhir</th>
                <th className="py-2.5 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE5DF] text-sm">
              {loading && aparUnits.length === 0 ? (
                Array.from({ length: 8 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={7} className="py-3.5 px-4">
                      <div className="h-4 bg-[#EDF3EF] rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-[#4D6659]">
                    Tidak ada unit APAR yang sesuai dengan filter.
                  </td>
                </tr>
              ) : (
                filtered.map((apar) => {
                  const isExpired =
                    apar.expiryDate &&
                    /^\d{4}-\d{2}-\d{2}$/.test(apar.expiryDate) &&
                    apar.expiryDate < selectedDate;

                  return (
                    <tr key={apar.id} className="hover:bg-[#F5F8F6]/70">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs font-bold text-[#0F2419] whitespace-nowrap">
                        {apar.code}
                      </td>
                      <td className="py-2.5 px-4 text-sm text-[#0F2419]">
                        <div className="font-medium">{apar.location}</div>
                        {apar.lastNotes && (
                          <div className="text-xs text-[#4D6659] truncate max-w-[220px]">
                            {apar.lastNotes}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-[#4D6659] whitespace-nowrap">
                        {apar.mediaType} ·{' '}
                        <span className="font-mono tabular-nums">{apar.capacityKg} kg</span>
                      </td>
                      <td
                        className={`py-2.5 px-4 font-mono tabular-nums text-xs whitespace-nowrap ${
                          isExpired ? 'text-[#B91C1C] font-semibold' : 'text-[#4D6659]'
                        }`}
                      >
                        {apar.expiryDate ? formatShortDateId(apar.expiryDate) : '—'}
                        {isExpired ? ' (Exp)' : ''}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <CheckStatusText status={apar.lastStatus} />
                      </td>
                      <td className="py-2.5 px-4 text-xs text-[#4D6659] whitespace-nowrap">
                        {apar.lastCheckedDate ? (
                          <>
                            <span className="font-mono tabular-nums">
                              {formatShortDateId(apar.lastCheckedDate)}
                            </span>{' '}
                            · {apar.lastReporter || '-'}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingApar(apar)}
                            className="p-2 text-[#4D6659] hover:text-[#0F2419] hover:bg-[#EDF3EF] rounded-lg transition-colors"
                            title={`Edit info ${apar.code}`}
                            aria-label={`Edit info ${apar.code}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setCheckingApar(apar)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                              apar.lastCheckedDate === selectedDate
                                ? 'text-[#0F2419] bg-[#EDF3EF] hover:bg-[#DCE5DF]'
                                : 'text-white bg-[#15803D] hover:bg-[#166534]'
                            }`}
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" />
                            Cek
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Inspeksi APAR */}
      {checkingApar && (
        <AparCheckModal
          apar={checkingApar}
          selectedDate={selectedDate}
          reporterName={reporterName}
          onReporterNameChange={onReporterNameChange}
          onClose={() => setCheckingApar(null)}
          onSubmit={async (payload) => {
            await onSubmitAparCheck({
              apar: checkingApar,
              date: selectedDate,
              ...payload,
            });
            onNotify('success', `Pengecekan ${checkingApar.code} berhasil disimpan.`);
          }}
        />
      )}

      {/* Modal Edit Master APAR */}
      {editingApar && (
        <AparEditModal
          apar={editingApar}
          onClose={() => setEditingApar(null)}
          onSave={async (data) => {
            await onUpdateAparMaster(editingApar.id, data);
            onNotify('success', `Info ${editingApar.code} diperbarui.`);
          }}
        />
      )}
    </div>
  );
}

function AparCheckModal({
  apar,
  selectedDate,
  reporterName,
  onReporterNameChange,
  onClose,
  onSubmit,
}: {
  apar: AparUnitDoc;
  selectedDate: string;
  reporterName: string;
  onReporterNameChange: (name: string) => void;
  onClose: () => void;
  onSubmit: (payload: {
    overallStatus: CheckStatus;
    checklistSummary: string[];
    notes: string;
    location: string;
    expiryDate: string;
    reporterName: string;
  }) => Promise<void>;
}) {
  const items = CHECKLIST_TEMPLATES.apar;
  const [answers, setAnswers] = useState<Record<number, ItemState>>(() => {
    const init: Record<number, ItemState> = {};
    items.forEach((_, i) => (init[i] = 'baik'));
    return init;
  });
  const [location, setLocation] = useState(apar.location);
  const [expiryDate, setExpiryDate] = useState(apar.expiryDate || '');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const vals = Object.values(answers);
  const overall: CheckStatus = vals.includes('rusak')
    ? 'rusak'
    : vals.includes('perhatian')
      ? 'perhatian'
      : 'layak';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (reporterName.trim().length < 2) {
      setError('Nama pelapor wajib diisi (minimal 2 huruf).');
      return;
    }
    setSaving(true);
    try {
      const checklistSummary = items.map((label, idx) => {
        const s = answers[idx] || 'baik';
        return `${label}: ${s === 'baik' ? 'Baik' : s === 'perhatian' ? 'Perhatian' : 'Rusak'}`;
      });
      await onSubmit({
        overallStatus: overall,
        checklistSummary,
        notes: notes.trim(),
        location: location.trim() || apar.location,
        expiryDate,
        reporterName: reporterName.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengecekan APAR.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F2419]/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white w-full sm:max-w-xl max-h-[92vh] sm:rounded-xl rounded-t-xl border border-[#DCE5DF] flex flex-col overflow-hidden">
        <div className="flex items-start justify-between px-5 py-4 border-b border-[#DCE5DF]">
          <div>
            <h2 className="text-lg font-bold text-[#0F2419]">
              Cek {apar.code} · {apar.mediaType} {apar.capacityKg} kg
            </h2>
            <p className="text-xs text-[#4D6659] mt-0.5">{formatDateId(selectedDate)}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-2 text-[#4D6659] hover:text-[#0F2419] hover:bg-[#EDF3EF] rounded-lg"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0">
          <div className="overflow-y-auto px-5 py-4 space-y-4 flex-1">
            {reporterName.trim().length >= 2 ? (
              <p className="text-xs text-[#4D6659] bg-[#F5F8F6] border border-[#DCE5DF] rounded-lg px-3 py-2">
                Pelapor otomatis:{' '}
                <strong className="text-[#0F2419]">{reporterName.trim()}</strong>
              </p>
            ) : (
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

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                  Titik Lokasi APAR
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                  Tgl Kedaluwarsa / Refill
                </label>
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-[#0F2419]">Item Pemeriksaan</span>
                <button
                  type="button"
                  onClick={() => {
                    const next: Record<number, ItemState> = {};
                    items.forEach((_, i) => (next[i] = 'baik'));
                    setAnswers(next);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] hover:underline"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Set Semua Baik
                </button>
              </div>
              <div className="divide-y divide-[#DCE5DF] border border-[#DCE5DF] rounded-lg overflow-hidden">
                {items.map((label, idx) => (
                  <div
                    key={label}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5"
                  >
                    <span className="text-sm text-[#0F2419]">{label}</span>
                    <div className="inline-flex items-center gap-1 p-0.5 bg-[#EDF3EF] rounded-lg shrink-0 self-start sm:self-auto">
                      {(
                        [
                          { id: 'baik', label: 'Baik', active: 'bg-[#15803D] text-white' },
                          { id: 'perhatian', label: 'Perhatian', active: 'bg-[#B45309] text-white' },
                          { id: 'rusak', label: 'Rusak', active: 'bg-[#B91C1C] text-white' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAnswers((p) => ({ ...p, [idx]: opt.id }))}
                          className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                            answers[idx] === opt.id ? opt.active : 'text-[#4D6659]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Catatan (opsional)
              </label>
              <textarea
                rows={2}
                maxLength={300}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Misal: segel putus, perlu refill bulan depan..."
                className="w-full px-3.5 py-2 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D] resize-none"
              />
            </div>

            {error && (
              <p className="text-sm text-[#B91C1C] bg-[#FEE2E2]/60 border border-[#B91C1C]/20 rounded-lg px-3 py-2">
                {error}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between px-5 py-3.5 border-t border-[#DCE5DF] bg-[#F5F8F6]">
            <CheckStatusText status={overall} />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium bg-white border border-[#DCE5DF] rounded-lg hover:bg-[#EDF3EF]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-lg"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Simpan Cek
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

function AparEditModal({
  apar,
  onClose,
  onSave,
}: {
  apar: AparUnitDoc;
  onClose: () => void;
  onSave: (data: {
    location: string;
    mediaType: AparMediaType;
    capacityKg: number;
    expiryDate: string;
  }) => Promise<void>;
}) {
  const [location, setLocation] = useState(apar.location);
  const [mediaType, setMediaType] = useState<AparMediaType>(apar.mediaType);
  const [capacityKg, setCapacityKg] = useState(String(apar.capacityKg));
  const [expiryDate, setExpiryDate] = useState(apar.expiryDate || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onSave({
        location,
        mediaType,
        capacityKg: Number(capacityKg),
        expiryDate,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui info APAR.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F2419]/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white w-full max-w-md border border-[#DCE5DF] rounded-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#DCE5DF]">
          <h2 className="text-base font-bold text-[#0F2419]">Edit Data {apar.code}</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#4D6659] hover:text-[#0F2419] rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
              Titik Penempatan
            </label>
            <input
              type="text"
              required
              maxLength={100}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Jenis Media
              </label>
              <select
                value={mediaType}
                onChange={(e) => setMediaType(e.target.value as AparMediaType)}
                className="w-full h-10 px-3 text-sm bg-white border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
              >
                <option value="Powder">Powder</option>
                <option value="CO2">CO2</option>
                <option value="Foam">Foam</option>
                <option value="Liquid">Liquid</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Kapasitas (kg)
              </label>
              <input
                type="number"
                step="0.5"
                min="1"
                max="100"
                required
                value={capacityKg}
                onChange={(e) => setCapacityKg(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
              Tanggal Kedaluwarsa / Refill
            </label>
            <input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full h-10 px-3 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
            />
          </div>
          {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-[#DCE5DF] bg-[#F5F8F6]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium bg-white border border-[#DCE5DF] rounded-lg"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-lg"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Simpan
          </button>
        </div>
      </form>
    </div>
  );
}
