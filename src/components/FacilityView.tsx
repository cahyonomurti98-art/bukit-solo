import { useMemo, useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { BUILDING_AREAS, CHECKLIST_TEMPLATES, CLEANING_AREAS } from '../constants';
import type { AreaDefinition, CheckStatus, InspectionDoc } from '../types';
import { formatDateId, formatTimeId } from '../utils/helpers';
import { ChecklistModal } from './ChecklistModal';
import { CheckStatusText } from './StatusText';

interface FacilityViewProps {
  mode: 'building' | 'cleaning';
  selectedDate: string;
  inspections: InspectionDoc[];
  reporterName: string;
  onReporterNameChange: (name: string) => void;
  onSubmitInspection: (params: {
    category: 'building' | 'cleaning';
    targetId: string;
    targetName: string;
    date: string;
    overallStatus: CheckStatus;
    checklistSummary: string[];
    notes?: string;
    reporterName: string;
  }) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function FacilityView({
  mode,
  selectedDate,
  inspections,
  reporterName,
  onReporterNameChange,
  onSubmitInspection,
  onNotify,
}: FacilityViewProps) {
  const areas = mode === 'building' ? BUILDING_AREAS : CLEANING_AREAS;
  const groups = useMemo(() => {
    const uniq = Array.from(new Set(areas.map((a) => a.group)));
    return ['Semua', ...uniq];
  }, [areas]);

  const [selectedGroup, setSelectedGroup] = useState('Semua');
  const [checkingArea, setCheckingArea] = useState<AreaDefinition | null>(null);

  const catInspections = inspections.filter((i) => i.category === mode);
  const latestByArea = useMemo(() => {
    const map = new Map<string, InspectionDoc>();
    for (const item of catInspections) {
      if (!map.has(item.targetId)) {
        map.set(item.targetId, item);
      }
    }
    return map;
  }, [catInspections]);

  const checkedCount = latestByArea.size;
  const visibleAreas =
    selectedGroup === 'Semua' ? areas : areas.filter((a) => a.group === selectedGroup);

  const title = mode === 'building' ? 'Kelayakan Bangunan' : 'Cek Kebersihan';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F2419]">{title}</h1>
        </div>
        <div className="text-xs font-mono tabular-nums text-[#0F2419] bg-white border border-[#DCE5DF] rounded-lg px-3.5 py-2 self-start sm:self-auto">
          Progres tgl ini: <strong className="text-[#15803D]">{checkedCount}</strong> / {areas.length} area
        </div>
      </div>

      {/* Filter Grup Area */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EDF3EF] rounded-lg w-fit">
        {groups.map((grp) => (
          <button
            key={grp}
            type="button"
            onClick={() => setSelectedGroup(grp)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              selectedGroup === grp
                ? 'bg-white text-[#0F2419] shadow-xs'
                : 'text-[#4D6659] hover:text-[#0F2419]'
            }`}
          >
            {grp}
          </button>
        ))}
      </div>

      {/* Grid Area */}
      <div className="bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DCE5DF] bg-[#F5F8F6] text-xs font-semibold text-[#4D6659]">
                <th className="py-3 px-5">Area</th>
                <th className="py-3 px-4">Kelompok</th>
                <th className="py-3 px-4">Status ({selectedDate})</th>
                <th className="py-3 px-4">Pelapor &amp; Jam</th>
                <th className="py-3 px-5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE5DF] text-sm">
              {visibleAreas.map((area) => {
                const latest = latestByArea.get(area.id);
                return (
                  <tr key={area.id} className="hover:bg-[#F5F8F6]/70">
                    <td className="py-3.5 px-5 font-semibold text-[#0F2419] whitespace-nowrap">
                      {area.name}
                      {latest?.notes && (
                        <div className="text-xs font-normal text-[#4D6659] truncate max-w-[260px] mt-0.5">
                          {latest.notes}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#4D6659] whitespace-nowrap">
                      {area.group}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <CheckStatusText status={latest ? latest.overallStatus : 'belum'} />
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#4D6659] whitespace-nowrap">
                      {latest ? (
                        <>
                          {latest.reporterName} ·{' '}
                          <span className="font-mono tabular-nums">
                            {formatTimeId(latest.createdAt)}
                          </span>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setCheckingArea(area)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                          latest
                            ? 'text-[#0F2419] bg-[#EDF3EF] hover:bg-[#DCE5DF]'
                            : 'text-white bg-[#15803D] hover:bg-[#166534]'
                        }`}
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        {latest ? 'Cek Ulang' : 'Cek Area'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {checkingArea && (
        <ChecklistModal
          title={`${mode === 'building' ? 'Kelayakan' : 'Kebersihan'} · ${checkingArea.name}`}
          subtitle={`${checkingArea.group} · ${formatDateId(selectedDate)}`}
          items={CHECKLIST_TEMPLATES[checkingArea.checklistKey]}
          reporterName={reporterName}
          onReporterNameChange={onReporterNameChange}
          onClose={() => setCheckingArea(null)}
          onSubmit={async (payload) => {
            await onSubmitInspection({
              category: mode,
              targetId: checkingArea.id,
              targetName: checkingArea.name,
              date: selectedDate,
              overallStatus: payload.overallStatus,
              checklistSummary: payload.checklistSummary,
              notes: payload.notes,
              reporterName: payload.reporterName,
            });
            onNotify('success', `Laporan ${checkingArea.name} berhasil disimpan.`);
          }}
        />
      )}
    </div>
  );
}
