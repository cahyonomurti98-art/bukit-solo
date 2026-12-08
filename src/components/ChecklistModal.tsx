import { useState } from 'react';
import { CheckCheck, Loader2, X } from 'lucide-react';
import type { CheckStatus } from '../types';

interface ChecklistModalProps {
  title: string;
  subtitle?: string;
  items: string[];
  showHourMeter?: boolean;
  reporterName: string;
  onReporterNameChange: (name: string) => void;
  onClose: () => void;
  onSubmit: (payload: {
    overallStatus: CheckStatus;
    hourMeter: string;
    checklistSummary: string[];
    notes: string;
    reporterName: string;
  }) => Promise<void>;
}

type ItemState = 'baik' | 'perhatian' | 'rusak';

export function ChecklistModal({
  title,
  subtitle,
  items,
  showHourMeter = false,
  reporterName,
  onReporterNameChange,
  onClose,
  onSubmit,
}: ChecklistModalProps) {
  const [answers, setAnswers] = useState<Record<number, ItemState>>(() => {
    const initial: Record<number, ItemState> = {};
    items.forEach((_, idx) => {
      initial[idx] = 'baik';
    });
    return initial;
  });
  const [hourMeter, setHourMeter] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const computeOverall = (): CheckStatus => {
    const vals = Object.values(answers);
    if (vals.includes('rusak')) return 'rusak';
    if (vals.includes('perhatian')) return 'perhatian';
    return 'layak';
  };

  const overall = computeOverall();

  const setAllGood = () => {
    const next: Record<number, ItemState> = {};
    items.forEach((_, idx) => {
      next[idx] = 'baik';
    });
    setAnswers(next);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanName = reporterName.trim();
    if (cleanName.length < 2) {
      setError('Nama pelapor wajib diisi (minimal 2 huruf).');
      return;
    }

    const summary = items.map((label, idx) => {
      const st = answers[idx] || 'baik';
      const stLabel = st === 'baik' ? 'Baik' : st === 'perhatian' ? 'Perhatian' : 'Rusak';
      return `${label}: ${stLabel}`;
    });

    setSaving(true);
    try {
      await onSubmit({
        overallStatus: overall,
        hourMeter: hourMeter.trim(),
        checklistSummary: summary,
        notes: notes.trim(),
        reporterName: cleanName,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan laporan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F2419]/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="bg-white w-full sm:max-w-2xl max-h-[92vh] sm:rounded-xl rounded-t-xl border border-[#DCE5DF] flex flex-col overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#DCE5DF]">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-[#0F2419] truncate">{title}</h2>
            <p className="text-xs text-[#4D6659] mt-0.5">
              {subtitle ? `${subtitle} · ` : ''}
              {reporterName.trim().length >= 2 ? (
                <>
                  Pelapor: <span className="font-semibold text-[#0F2419]">{reporterName.trim()}</span>
                </>
              ) : (
                'Isi nama pelapor di bawah'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-2 text-[#4D6659] hover:text-[#0F2419] hover:bg-[#EDF3EF] rounded-lg transition-colors"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0">
          <div className="overflow-y-auto px-5 py-4 space-y-5 flex-1">
            {/* Nama Pelapor (hanya tampil jika belum diisi sekali di awal) + Hour Meter */}
            {(reporterName.trim().length < 2 || showHourMeter) && (
              <div
                className={`grid gap-4 ${
                  reporterName.trim().length < 2 && showHourMeter
                    ? 'sm:grid-cols-2'
                    : 'grid-cols-1'
                }`}
              >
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
                      className="w-full h-11 px-3.5 text-sm bg-white border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                    />
                  </div>
                )}
                {showHourMeter && (
                  <div>
                    <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                      Hour Meter / Jam Kerja (opsional)
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={hourMeter}
                      onChange={(e) => setHourMeter(e.target.value)}
                      placeholder="Contoh: 1245.5 HM"
                      className="w-full h-11 px-3.5 text-sm font-mono tabular-nums bg-white border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Daftar Checklist */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="text-xs font-semibold text-[#0F2419]">
                  Item Pemeriksaan ({items.length})
                </span>
                <button
                  type="button"
                  onClick={setAllGood}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D] hover:text-[#166534] transition-colors whitespace-nowrap"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Set Semua Baik
                </button>
              </div>
              <div className="divide-y divide-[#DCE5DF] border border-[#DCE5DF] rounded-lg overflow-hidden">
                {items.map((label, idx) => {
                  const val = answers[idx] || 'baik';
                  return (
                    <div
                      key={label}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3.5 py-3 bg-white"
                    >
                      <span className="text-sm text-[#0F2419] leading-snug">{label}</span>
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
                            onClick={() => setAnswers((prev) => ({ ...prev, [idx]: opt.id }))}
                            className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                              val === opt.id
                                ? opt.active
                                : 'text-[#4D6659] hover:text-[#0F2419]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Catatan */}
            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Catatan / Temuan (opsional)
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Tulis detail kerusakan, kebocoran, atau tindak lanjut jika ada..."
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D] resize-none"
              />
            </div>

            {error && (
              <p className="text-sm text-[#B91C1C] bg-[#FEE2E2]/60 border border-[#B91C1C]/20 rounded-lg px-3.5 py-2.5">
                {error}
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 border-t border-[#DCE5DF] bg-[#F5F8F6]">
            <div className="text-xs text-[#4D6659]">
              Hasil otomatis:{' '}
              <span
                className={`font-semibold ${
                  overall === 'layak'
                    ? 'text-[#15803D]'
                    : overall === 'perhatian'
                      ? 'text-[#B45309]'
                      : 'text-[#B91C1C]'
                }`}
              >
                {overall === 'layak'
                  ? 'Layak / Baik'
                  : overall === 'perhatian'
                    ? 'Perlu Perhatian'
                    : 'Rusak / Bermasalah'}
              </span>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="px-4 py-2.5 text-sm font-medium text-[#0F2419] bg-white border border-[#DCE5DF] hover:bg-[#EDF3EF] rounded-lg transition-colors whitespace-nowrap"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Simpan Laporan
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
