import { useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Camera,
  CheckCircle2,
  Eye,
  Loader2,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { DOOR_LOCATIONS } from '../constants';
import type { ActivityType, LoadingQueueDoc, QueueStatus } from '../types';
import { compressImageToDataUrl, formatDateId, formatTimeId } from '../utils/helpers';
import { QueueStatusText } from './StatusText';

function getCurrentTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

interface LoadingQueueViewProps {
  selectedDate: string;
  queue: LoadingQueueDoc[];
  loading: boolean;
  reportLocked?: boolean;
  reporterName: string;
  onReporterNameChange: (name: string) => void;
  onCreateEntry: (params: {
    date: string;
    activityType: ActivityType;
    plateNumber: string;
    driverName: string;
    customerName?: string;
    deliveryOrderNo?: string;
    doorLocation?: string;
    arrivalTime?: string;
    departureTime?: string;
    securityOfficer?: string;
    notes?: string;
    reporterName: string;
    photoDataUrl?: string;
    photoMimeType?: 'image/jpeg' | 'image/webp' | 'image/png';
  }) => Promise<string>;
  onUpdateEntry?: (
    id: string,
    data: {
      activityType: ActivityType;
      plateNumber: string;
      driverName: string;
      customerName?: string;
      deliveryOrderNo?: string;
      doorLocation?: string;
      arrivalTime?: string;
      departureTime?: string;
      securityOfficer?: string;
      notes?: string;
      reporterName: string;
    }
  ) => Promise<void>;
  onDeleteEntry?: (item: LoadingQueueDoc) => Promise<void>;
  onUpdateStatus: (
    queueId: string,
    nextStatus: QueueStatus,
    reporterName: string,
    notes?: string,
    autoDepartureTime?: string
  ) => Promise<void>;
  onAttachPhoto: (
    queueId: string,
    photoDataUrl: string,
    photoMimeType: 'image/jpeg' | 'image/webp' | 'image/png',
    reporterName: string
  ) => Promise<void>;
  onLoadPhoto: (queueId: string) => Promise<string | null>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function LoadingQueueView({
  selectedDate,
  queue,
  loading,
  reportLocked = false,
  reporterName,
  onReporterNameChange,
  onCreateEntry,
  onUpdateEntry,
  onDeleteEntry,
  onUpdateStatus,
  onAttachPhoto,
  onLoadPhoto,
  onNotify,
}: LoadingQueueViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | QueueStatus>('all');
  const [activityFilter, setActivityFilter] = useState<'all' | ActivityType>('all');
  const [doorFilter, setDoorFilter] = useState<string>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingItem, setEditingItem] = useState<LoadingQueueDoc | null>(null);
  const [deletingItem, setDeletingItem] = useState<LoadingQueueDoc | null>(null);
  const [defaultActivity, setDefaultActivity] = useState<ActivityType>('bongkar');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Photo viewer state (untuk riwayat foto surat jalan bila ada)
  const [viewingItem, setViewingItem] = useState<LoadingQueueDoc | null>(null);
  const [viewingPhotoUrl, setViewingPhotoUrl] = useState<string | null>(null);
  const [loadingPhoto, setLoadingPhoto] = useState(false);

  // Follow-up photo attach input (opsional untuk bongkar)
  const attachInputRef = useRef<HTMLInputElement | null>(null);
  const [attachingQueueId, setAttachingQueueId] = useState<string | null>(null);

  const waiting = queue.filter((q) => q.status === 'menunggu').length;
  const processing = queue.filter((q) => q.status === 'proses').length;
  const done = queue.filter((q) => q.status === 'selesai').length;
  const bongkarCount = queue.filter((q) => q.activityType === 'bongkar').length;
  const muatCount = queue.filter((q) => q.activityType === 'muat').length;

  const visible = queue.filter((q) => {
    if (statusFilter !== 'all' && q.status !== statusFilter) return false;
    if (activityFilter !== 'all' && q.activityType !== activityFilter) return false;
    if (doorFilter !== 'all' && (q.doorLocation || '') !== doorFilter) return false;
    return true;
  });

  const openModalWith = (type: ActivityType) => {
    setDefaultActivity(type);
    setShowAddModal(true);
  };

  const handleAdvanceStatus = async (item: LoadingQueueDoc, next: QueueStatus) => {
    if (reporterName.trim().length < 2) {
      onNotify('error', 'Isi Nama Pelapor terlebih dahulu di bagian atas.');
      return;
    }
    setBusyId(item.id);
    try {
      const autoDep =
        next === 'selesai' && !item.departureTime ? getCurrentTimeHHMM() : undefined;
      await onUpdateStatus(item.id, next, reporterName, undefined, autoDep);
      onNotify(
        'success',
        `Antrian ${item.queueNumber} (${item.plateNumber}) diubah ke ${
          next === 'proses' ? 'Proses' : 'Selesai'
        }${autoDep ? ` (Jam keluar: ${autoDep})` : ''}.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memperbarui status antrian.');
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenPhoto = async (item: LoadingQueueDoc) => {
    setViewingItem(item);
    setViewingPhotoUrl(null);
    setLoadingPhoto(true);
    try {
      const url = await onLoadPhoto(item.id);
      setViewingPhotoUrl(url);
    } catch {
      onNotify('error', 'Gagal memuat foto surat jalan.');
    } finally {
      setLoadingPhoto(false);
    }
  };

  const handleAttachFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !attachingQueueId) return;

    setBusyId(attachingQueueId);
    try {
      const { dataUrl, mimeType } = await compressImageToDataUrl(file);
      await onAttachPhoto(attachingQueueId, dataUrl, mimeType, reporterName);
      onNotify('success', 'Foto surat jalan berhasil dilampirkan.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal melampirkan foto.');
    } finally {
      setBusyId(null);
      setAttachingQueueId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F2419]">
            Antrian Bongkar Muat
          </h1>
          <p className="text-sm text-[#4D6659] mt-1">
            {formatDateId(selectedDate)} · Lokasi Pintu 1 – Pintu 9 · Bongkar (no. mobil &amp; sopir) · Muat (no. mobil, sopir &amp; customer).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => openModalWith('bongkar')}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Antrian Bongkar
          </button>
          <button
            type="button"
            onClick={() => openModalWith('muat')}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Antrian Muat
          </button>
        </div>
      </div>

      {/* Ringkasan Counter */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl p-4">
          <div className="text-xs font-semibold text-[#1E40AF]">Total Bongkar</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#1D4ED8]">
            {bongkarCount}
          </div>
        </div>
        <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-xl p-4">
          <div className="text-xs font-semibold text-[#9A3412]">Total Muat</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#C2410C]">
            {muatCount}
          </div>
        </div>
        <div className="bg-white border border-[#DCE5DF] rounded-xl p-4">
          <div className="text-xs font-medium text-[#4D6659]">Menunggu</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#0F2419]">
            {waiting}
          </div>
        </div>
        <div className="bg-white border border-[#DCE5DF] rounded-xl p-4">
          <div className="text-xs font-medium text-[#4D6659]">Sedang Proses</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#B45309]">
            {processing}
          </div>
        </div>
        <div className="bg-white border border-[#DCE5DF] rounded-xl p-4 col-span-2 lg:col-span-1">
          <div className="text-xs font-medium text-[#4D6659]">Selesai</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#15803D]">
            {done}
          </div>
        </div>
      </div>

      {/* Filter Status & Jenis Kegiatan */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EDF3EF] rounded-lg w-fit">
          {(
            [
              { id: 'all', label: `Semua (${queue.length})` },
              { id: 'menunggu', label: `Menunggu (${waiting})` },
              { id: 'proses', label: `Proses (${processing})` },
              { id: 'selesai', label: `Selesai (${done})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-white text-[#0F2419] shadow-xs'
                  : 'text-[#4D6659] hover:text-[#0F2419]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={doorFilter}
            onChange={(e) => setDoorFilter(e.target.value)}
            aria-label="Filter lokasi pintu"
            className="h-9 px-3 text-xs font-semibold text-[#0F2419] bg-white border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
          >
            <option value="all">Semua Pintu</option>
            {DOOR_LOCATIONS.map((door) => (
              <option key={door} value={door}>
                {door}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-[#EDF3EF] rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setActivityFilter('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                activityFilter === 'all'
                  ? 'bg-white text-[#0F2419] shadow-xs'
                  : 'text-[#4D6659] hover:text-[#0F2419]'
              }`}
            >
              Semua Jenis
            </button>
            <button
              type="button"
              onClick={() => setActivityFilter('bongkar')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                activityFilter === 'bongkar'
                  ? 'bg-[#1D4ED8] text-white'
                  : 'text-[#1E40AF] hover:bg-[#DBEAFE]'
              }`}
            >
              Bongkar ({bongkarCount})
            </button>
            <button
              type="button"
              onClick={() => setActivityFilter('muat')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                activityFilter === 'muat'
                  ? 'bg-[#C2410C] text-white'
                  : 'text-[#9A3412] hover:bg-[#FFEDD5]'
              }`}
            >
              Muat ({muatCount})
            </button>
          </div>
        </div>
      </div>

      {/* Hidden input untuk lampirkan foto susulan */}
      <input
        ref={attachInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleAttachFileChange}
      />

      {/* Tabel Antrian dengan Lokasi Pintu 1–9 */}
      <div className="bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
        {loading && queue.length === 0 ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((k) => (
              <div key={k} className="h-12 bg-[#EDF3EF] rounded animate-pulse" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="text-sm text-[#4D6659]">
              Belum ada antrian bongkar muat pada filter &amp; tanggal ini.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => openModalWith('bongkar')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Bongkar
              </button>
              <button
                type="button"
                onClick={() => openModalWith('muat')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Muat
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DCE5DF] bg-[#F5F8F6] text-xs font-semibold text-[#4D6659]">
                  <th className="py-3 px-4">Antrian</th>
                  <th className="py-3 px-4">Jenis Kegiatan</th>
                  <th className="py-3 px-4">Lokasi</th>
                  <th className="py-3 px-4">No. Mobil</th>
                  <th className="py-3 px-4">Nama Sopir</th>
                  <th className="py-3 px-4">Customer / Keterangan</th>
                  <th className="py-3 px-4">Jam Tiba / Keluar</th>
                  <th className="py-3 px-4">Petugas Keamanan</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Pelapor</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE5DF] text-sm">
                {visible.map((item) => {
                  const isBusy = busyId === item.id;
                  const isMuat = item.activityType === 'muat';
                  const rowBg = isMuat
                    ? 'bg-[#FFF7ED] hover:bg-[#FFEDD5]/85'
                    : 'bg-[#EFF6FF] hover:bg-[#DBEAFE]/85';

                  return (
                    <tr key={item.id} className={`${rowBg} transition-colors`}>
                      <td
                        className={`py-3.5 px-4 font-mono tabular-nums text-sm font-bold whitespace-nowrap ${
                          isMuat ? 'text-[#9A3412]' : 'text-[#1E40AF]'
                        }`}
                      >
                        {item.queueNumber}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold tracking-wide text-white ${
                            isMuat ? 'bg-[#C2410C]' : 'bg-[#1D4ED8]'
                          }`}
                        >
                          {isMuat ? (
                            <ArrowUpFromLine className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <ArrowDownToLine className="w-3.5 h-3.5 shrink-0" />
                          )}
                          {isMuat ? 'MUAT' : 'BONGKAR'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {item.doorLocation ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-white/90 border border-[#DCE5DF] text-xs font-semibold text-[#0F2419]">
                            {item.doorLocation}
                          </span>
                        ) : (
                          <span className="text-xs text-[#4D6659]">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-[#0F2419] whitespace-nowrap">
                        {item.plateNumber}
                      </td>
                      <td className="py-3.5 px-4 text-[#0F2419] font-medium whitespace-nowrap">
                        {item.driverName}
                      </td>
                      <td className="py-3.5 px-4">
                        {isMuat ? (
                          <div className="font-semibold text-[#0F2419]">
                            {item.customerName || '—'}
                          </div>
                        ) : (
                          <>
                            {item.deliveryOrderNo ? (
                              <div className="text-xs font-mono text-[#0F2419] font-medium">
                                SJ: {item.deliveryOrderNo}
                              </div>
                            ) : !item.hasPhoto && !item.notes ? (
                              <span className="text-xs text-[#4D6659]">—</span>
                            ) : null}
                            {item.hasPhoto && (
                              <button
                                type="button"
                                onClick={() => void handleOpenPhoto(item)}
                                className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Lihat Foto SJ
                              </button>
                            )}
                          </>
                        )}
                        {item.notes && (
                          <div className="text-xs text-[#4D6659] truncate max-w-[200px]">
                            {item.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono tabular-nums whitespace-nowrap">
                        <div className="text-[#0F2419] font-semibold">
                          Tiba: {item.arrivalTime || formatTimeId(item.createdAt)}
                        </div>
                        <div className="text-[#4D6659]">
                          Keluar: {item.departureTime || '—'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#0F2419] whitespace-nowrap">
                        {item.securityOfficer || <span className="text-[#4D6659]">—</span>}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <QueueStatusText status={item.status} />
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#4D6659] whitespace-nowrap">
                        <div className="font-medium text-[#0F2419]">{item.reporterName}</div>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {item.status === 'menunggu' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAdvanceStatus(item, 'proses')}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 rounded-lg transition-colors"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Play className="w-3.5 h-3.5" />
                              )}
                              Mulai Proses
                            </button>
                          )}
                          {item.status === 'proses' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAdvanceStatus(item, 'selesai')}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 rounded-lg transition-colors"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              Tandai Selesai
                            </button>
                          )}
                          {item.status === 'selesai' && (
                            <span className="text-xs font-medium text-[#4D6659] mr-1">Tuntas</span>
                          )}
                          {!reportLocked && onUpdateEntry && item.status !== 'selesai' && (
                            <button
                              type="button"
                              onClick={() => setEditingItem(item)}
                              disabled={isBusy}
                              title={`Ubah ${item.queueNumber}`}
                              aria-label={`Ubah ${item.queueNumber}`}
                              className="p-1.5 text-[#4D6659] hover:text-[#0F2419] hover:bg-white/80 rounded-lg transition-colors disabled:opacity-50"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {!reportLocked && onDeleteEntry && (
                            <button
                              type="button"
                              onClick={() => setDeletingItem(item)}
                              disabled={isBusy}
                              title={`Hapus ${item.queueNumber}`}
                              aria-label={`Hapus ${item.queueNumber}`}
                              className="p-1.5 text-[#B91C1C]/80 hover:text-[#B91C1C] hover:bg-[#FEE2E2]/80 rounded-lg transition-colors disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Tambah Antrian */}
      {showAddModal && (
        <AddQueueModal
          initialActivity={defaultActivity}
          selectedDate={selectedDate}
          reporterName={reporterName}
          onReporterNameChange={onReporterNameChange}
          onClose={() => setShowAddModal(false)}
          onSubmit={async (payload) => {
            const qNo = await onCreateEntry({ date: selectedDate, ...payload });
            onNotify(
              'success',
              `Antrian ${payload.activityType === 'muat' ? 'Muat' : 'Bongkar'} ${qNo} (${payload.plateNumber.toUpperCase()}) terdaftar.`
            );
          }}
        />
      )}

      {/* Modal Edit Antrian */}
      {editingItem && onUpdateEntry && (
        <EditQueueInlineModal
          item={editingItem}
          defaultReporter={reporterName}
          onClose={() => setEditingItem(null)}
          onSave={async (payload) => {
            await onUpdateEntry(editingItem.id, payload);
            onNotify('success', `Antrian ${editingItem.queueNumber} berhasil diperbarui.`);
          }}
        />
      )}

      {/* Modal Konfirmasi Hapus Antrian */}
      {deletingItem && onDeleteEntry && (
        <div
          className="fixed inset-0 z-50 bg-[#0F2419]/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setDeletingItem(null)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-xl border border-[#DCE5DF] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#DCE5DF]">
              <h3 className="text-base font-bold text-[#0F2419]">Hapus Antrian?</h3>
            </div>
            <div className="px-5 py-4 text-sm text-[#4D6659]">
              Hapus antrian{' '}
              <strong className="font-mono text-[#0F2419]">{deletingItem.queueNumber}</strong> (
              <strong className="font-mono text-[#0F2419]">{deletingItem.plateNumber}</strong> ·{' '}
              {deletingItem.driverName})?
            </div>
            <div className="flex justify-end gap-2 px-5 py-3 border-t border-[#DCE5DF] bg-[#F5F8F6]">
              <button
                type="button"
                onClick={() => setDeletingItem(null)}
                className="px-3.5 py-2 text-xs font-medium bg-white border border-[#DCE5DF] rounded-lg hover:bg-[#EDF3EF]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busyId === deletingItem.id}
                onClick={async () => {
                  const target = deletingItem;
                  setBusyId(target.id);
                  try {
                    await onDeleteEntry(target);
                    onNotify('success', `Antrian ${target.queueNumber} dihapus.`);
                    setDeletingItem(null);
                  } catch (err) {
                    onNotify(
                      'error',
                      err instanceof Error ? err.message : 'Gagal menghapus antrian.'
                    );
                  } finally {
                    setBusyId(null);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg"
              >
                {busyId === deletingItem.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Foto Surat Jalan */}
      {viewingItem && (
        <div
          className="fixed inset-0 z-50 bg-[#0F2419]/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setViewingItem(null)}
        >
          <div
            className="bg-white w-full max-w-2xl max-h-[90vh] rounded-xl border border-[#DCE5DF] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#DCE5DF]">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#0F2419] truncate">
                  Foto Surat Jalan · {viewingItem.queueNumber} ({viewingItem.plateNumber})
                </h3>
                <p className="text-xs text-[#4D6659]">
                  {viewingItem.customerName || '-'} · {viewingItem.driverName}
                  {viewingItem.deliveryOrderNo ? ` · SJ: ${viewingItem.deliveryOrderNo}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingItem(null)}
                className="p-1.5 text-[#4D6659] hover:text-[#0F2419] rounded-lg"
                aria-label="Tutup foto"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-[#F5F8F6] overflow-auto flex items-center justify-center min-h-[260px]">
              {loadingPhoto ? (
                <div className="flex items-center gap-2 text-sm text-[#4D6659]">
                  <Loader2 className="w-5 h-5 animate-spin text-[#15803D]" />
                  Memuat foto surat jalan...
                </div>
              ) : viewingPhotoUrl ? (
                <img
                  src={viewingPhotoUrl}
                  alt={`Surat jalan ${viewingItem.plateNumber}`}
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-[68vh] object-contain rounded-lg border border-[#DCE5DF] bg-white"
                />
              ) : (
                <p className="text-sm text-[#4D6659]">Foto surat jalan tidak ditemukan.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AddQueueModal({
  initialActivity,
  selectedDate,
  reporterName,
  onReporterNameChange,
  onClose,
  onSubmit,
}: {
  initialActivity: ActivityType;
  selectedDate: string;
  reporterName: string;
  onReporterNameChange: (name: string) => void;
  onClose: () => void;
  onSubmit: (payload: {
    activityType: ActivityType;
    plateNumber: string;
    driverName: string;
    customerName?: string;
    deliveryOrderNo?: string;
    doorLocation?: string;
    arrivalTime?: string;
    departureTime?: string;
    securityOfficer?: string;
    reporterName: string;
    photoDataUrl?: string;
    photoMimeType?: 'image/jpeg' | 'image/webp' | 'image/png';
  }) => Promise<void>;
}) {
  const [activityType, setActivityType] = useState<ActivityType>(initialActivity);
  const [plateNumber, setPlateNumber] = useState('');
  const [driverName, setDriverName] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [doorLocation, setDoorLocation] = useState('');
  const [arrivalTime, setArrivalTime] = useState<string>(() => getCurrentTimeHHMM());
  const [departureTime, setDepartureTime] = useState('');
  const [securityOfficer, setSecurityOfficer] = useState('');

  // Hanya opsi tambahan opsional untuk Bongkar
  const [deliveryOrderNo, setDeliveryOrderNo] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [photoMimeType, setPhotoMimeType] = useState<'image/jpeg'>('image/jpeg');
  const [photoSizeKb, setPhotoSizeKb] = useState<number>(0);
  const [compressing, setCompressing] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isMuat = activityType === 'muat';

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setCompressing(true);
    try {
      const res = await compressImageToDataUrl(file);
      setPhotoDataUrl(res.dataUrl);
      setPhotoMimeType(res.mimeType);
      setPhotoSizeKb(res.sizeKb);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses foto surat jalan.');
    } finally {
      setCompressing(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (reporterName.trim().length < 2) {
      setError('Nama pelapor wajib diisi.');
      return;
    }
    if (plateNumber.trim().length < 3) {
      setError('No. mobil minimal 3 karakter.');
      return;
    }
    if (driverName.trim().length < 2) {
      setError('Nama sopir wajib diisi.');
      return;
    }
    if (isMuat && customerName.trim().length < 2) {
      setError('Nama customer wajib diisi untuk antrian muat.');
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        activityType,
        plateNumber,
        driverName,
        customerName: isMuat ? customerName : '',
        deliveryOrderNo: isMuat ? '' : deliveryOrderNo,
        doorLocation,
        arrivalTime,
        departureTime,
        securityOfficer,
        reporterName,
        photoDataUrl: isMuat ? undefined : photoDataUrl || undefined,
        photoMimeType: isMuat ? undefined : photoDataUrl ? photoMimeType : undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mendaftarkan antrian.');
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
      <div className="bg-white w-full sm:max-w-lg max-h-[92vh] sm:rounded-xl rounded-t-xl border border-[#DCE5DF] flex flex-col overflow-hidden">
        <div
          className={`flex items-start justify-between px-5 py-4 border-b ${
            isMuat
              ? 'bg-[#FFF7ED] border-[#FED7AA]'
              : 'bg-[#EFF6FF] border-[#BFDBFE]'
          }`}
        >
          <div>
            <h2 className="text-lg font-bold text-[#0F2419]">
              Tambah Antrian {isMuat ? 'Muat' : 'Bongkar'}
            </h2>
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
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-2 text-[#4D6659] hover:text-[#0F2419] hover:bg-white/70 rounded-lg"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0">
          <div className="overflow-y-auto px-5 py-4 space-y-4 flex-1">
            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Jenis Kegiatan <span className="text-[#B91C1C]">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setActivityType('bongkar')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-bold rounded-lg border transition-colors ${
                    activityType === 'bongkar'
                      ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                      : 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE] hover:bg-[#DBEAFE]'
                  }`}
                >
                  <ArrowDownToLine className="w-4 h-4" />
                  BONGKAR
                </button>
                <button
                  type="button"
                  onClick={() => setActivityType('muat')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-bold rounded-lg border transition-colors ${
                    activityType === 'muat'
                      ? 'bg-[#C2410C] text-white border-[#C2410C]'
                      : 'bg-[#FFF7ED] text-[#9A3412] border-[#FED7AA] hover:bg-[#FFEDD5]'
                  }`}
                >
                  <ArrowUpFromLine className="w-4 h-4" />
                  MUAT
                </button>
              </div>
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
                No. Mobil <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={24}
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
                placeholder="Contoh: H 1234 AB"
                className="w-full h-11 px-3.5 text-sm font-mono uppercase border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Nama Sopir <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="Contoh: Budi Santoso"
                className="w-full h-11 px-3.5 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
              />
            </div>

            {isMuat && (
              <div>
                <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                  Nama Customer <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Contoh: PT Maju Bersama"
                  className="w-full h-11 px-3.5 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Lokasi Pintu
              </label>
              <select
                value={doorLocation}
                onChange={(e) => setDoorLocation(e.target.value)}
                className="w-full h-11 px-3.5 text-sm bg-white border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
              >
                <option value="">Belum ditentukan (opsional)</option>
                {DOOR_LOCATIONS.map((door) => (
                  <option key={door} value={door}>
                    {door}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                  Jam Tiba
                </label>
                <input
                  type="time"
                  value={arrivalTime}
                  onChange={(e) => setArrivalTime(e.target.value)}
                  className="w-full h-11 px-3 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                  Jam Keluar <span className="text-[11px] font-normal text-[#4D6659]">(opsional)</span>
                </label>
                <input
                  type="time"
                  value={departureTime}
                  onChange={(e) => setDepartureTime(e.target.value)}
                  className="w-full h-11 px-3 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Petugas Keamanan
              </label>
              <input
                type="text"
                maxLength={80}
                value={securityOfficer}
                onChange={(e) => setSecurityOfficer(e.target.value)}
                placeholder="Nama petugas keamanan / satpam"
                className="w-full h-11 px-3.5 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
              />
            </div>

            {/* Antrian Muat hanya input No. Mobil, Nama Sopir, dan Nama Customer.
                Untuk Bongkar, Surat Jalan & Foto tersedia opsional. */}
            {!isMuat && (
              <div className="pt-2 border-t border-[#DCE5DF] space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#4D6659] mb-1.5">
                    No. Surat Jalan (opsional)
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={deliveryOrderNo}
                    onChange={(e) => setDeliveryOrderNo(e.target.value)}
                    placeholder="SJ/2026/001"
                    className="w-full h-10 px-3.5 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#4D6659] mb-1.5">
                    Foto Surat Jalan (opsional)
                  </label>
                  {photoDataUrl ? (
                    <div className="border border-[#DCE5DF] rounded-lg p-3 bg-[#F5F8F6] space-y-2">
                      <img
                        src={photoDataUrl}
                        alt="Pratinjau surat jalan"
                        className="w-full max-h-44 object-contain rounded bg-white border border-[#DCE5DF]"
                      />
                      <div className="flex items-center justify-between text-xs text-[#4D6659]">
                        <span className="font-mono tabular-nums">Terkompresi: {photoSizeKb} KB</span>
                        <button
                          type="button"
                          onClick={() => setPhotoDataUrl(null)}
                          className="text-[#B91C1C] font-medium hover:underline"
                        >
                          Hapus Foto
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="flex items-center justify-center gap-2 border border-dashed border-[#BFDBFE] bg-[#EFF6FF]/60 hover:bg-[#EFF6FF] rounded-lg px-4 py-3.5 cursor-pointer transition-colors">
                      {compressing ? (
                        <>
                          <Loader2 className="w-4 h-4 text-[#1D4ED8] animate-spin" />
                          <span className="text-xs text-[#1E40AF]">Mengompresi foto...</span>
                        </>
                      ) : (
                        <>
                          <Camera className="w-4 h-4 text-[#1D4ED8]" />
                          <span className="text-xs font-semibold text-[#1E40AF]">
                            Lampirkan Foto Surat Jalan (Opsional)
                          </span>
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={handlePhotoSelect}
                        disabled={compressing}
                      />
                    </label>
                  )}
                </div>
              </div>
            )}

            {error && (
              <p className="text-sm text-[#B91C1C] bg-[#FEE2E2]/60 border border-[#B91C1C]/20 rounded-lg px-3 py-2">
                {error}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-[#DCE5DF] bg-[#F5F8F6]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-medium bg-white border border-[#DCE5DF] rounded-lg hover:bg-[#EDF3EF]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || compressing}
              className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60 rounded-lg transition-colors ${
                isMuat
                  ? 'bg-[#C2410C] hover:bg-[#9A3412]'
                  : 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
              }`}
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Simpan Antrian {isMuat ? 'Muat' : 'Bongkar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EditQueueInlineModal({
  item,
  defaultReporter,
  onClose,
  onSave,
}: {
  item: LoadingQueueDoc;
  defaultReporter: string;
  onClose: () => void;
  onSave: (payload: {
    activityType: ActivityType;
    plateNumber: string;
    driverName: string;
    customerName?: string;
    deliveryOrderNo?: string;
    doorLocation?: string;
    arrivalTime?: string;
    departureTime?: string;
    securityOfficer?: string;
    notes?: string;
    reporterName: string;
  }) => Promise<void>;
}) {
  const [activityType, setActivityType] = useState<ActivityType>(item.activityType);
  const [plateNumber, setPlateNumber] = useState(item.plateNumber);
  const [driverName, setDriverName] = useState(item.driverName);
  const [customerName, setCustomerName] = useState(item.customerName || '');
  const [deliveryOrderNo, setDeliveryOrderNo] = useState(item.deliveryOrderNo || '');
  const [doorLocation, setDoorLocation] = useState(item.doorLocation || '');
  const [arrivalTime, setArrivalTime] = useState(item.arrivalTime || '');
  const [departureTime, setDepartureTime] = useState(item.departureTime || '');
  const [securityOfficer, setSecurityOfficer] = useState(item.securityOfficer || '');
  const [reporterName, setReporterName] = useState(item.reporterName || defaultReporter);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isMuat = activityType === 'muat';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (reporterName.trim().length < 2) {
      setError('Nama pelapor wajib diisi.');
      return;
    }
    if (plateNumber.trim().length < 3) {
      setError('No. mobil minimal 3 karakter.');
      return;
    }
    if (driverName.trim().length < 2) {
      setError('Nama sopir wajib diisi.');
      return;
    }
    if (isMuat && customerName.trim().length < 2) {
      setError('Nama customer wajib diisi untuk antrian muat.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        activityType,
        plateNumber: plateNumber.trim().toUpperCase(),
        driverName: driverName.trim(),
        customerName: isMuat ? customerName.trim() : '',
        deliveryOrderNo: isMuat ? '' : deliveryOrderNo.trim(),
        doorLocation: doorLocation.trim(),
        arrivalTime: arrivalTime.trim(),
        departureTime: departureTime.trim(),
        securityOfficer: securityOfficer.trim(),
        reporterName: reporterName.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui antrian.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F2419]/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="bg-white w-full sm:max-w-lg max-h-[92vh] sm:rounded-xl rounded-t-xl border border-[#DCE5DF] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`flex items-start justify-between px-5 py-4 border-b ${
            isMuat ? 'bg-[#FFF7ED] border-[#FED7AA]' : 'bg-[#EFF6FF] border-[#BFDBFE]'
          }`}
        >
          <div>
            <h2 className="text-lg font-bold text-[#0F2419]">
              Ubah Antrian <span className="font-mono">{item.queueNumber}</span>
            </h2>
            <p className="text-xs text-[#4D6659] mt-0.5">
              {formatDateId(item.date)} · {isMuat ? 'Muat' : 'Bongkar'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 -mr-2 text-[#4D6659] hover:text-[#0F2419] hover:bg-white/70 rounded-lg"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="overflow-y-auto px-5 py-4 space-y-4 flex-1">
            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Jenis Kegiatan <span className="text-[#B91C1C]">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setActivityType('bongkar')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-bold rounded-lg border transition-colors ${
                    activityType === 'bongkar'
                      ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                      : 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE] hover:bg-[#DBEAFE]'
                  }`}
                >
                  <ArrowDownToLine className="w-4 h-4" />
                  BONGKAR
                </button>
                <button
                  type="button"
                  onClick={() => setActivityType('muat')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-bold rounded-lg border transition-colors ${
                    activityType === 'muat'
                      ? 'bg-[#C2410C] text-white border-[#C2410C]'
                      : 'bg-[#FFF7ED] text-[#9A3412] border-[#FED7AA] hover:bg-[#FFEDD5]'
                  }`}
                >
                  <ArrowUpFromLine className="w-4 h-4" />
                  MUAT
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Nama Pelapor <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={reporterName}
                onChange={(e) => setReporterName(e.target.value)}
                placeholder="Tulis nama Anda"
                className="w-full h-11 px-3.5 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                No. Mobil <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={24}
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
                placeholder="Contoh: H 1234 AB"
                className="w-full h-11 px-3.5 text-sm font-mono uppercase border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Nama Sopir <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="Contoh: Budi Santoso"
                className="w-full h-11 px-3.5 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
              />
            </div>

            {isMuat ? (
              <div>
                <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                  Nama Customer <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Contoh: PT Maju Bersama"
                  className="w-full h-11 px-3.5 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-[#4D6659] mb-1.5">
                  No. Surat Jalan (opsional)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={deliveryOrderNo}
                  onChange={(e) => setDeliveryOrderNo(e.target.value)}
                  placeholder="SJ/2026/001"
                  className="w-full h-10 px-3.5 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Lokasi Pintu
              </label>
              <select
                value={doorLocation}
                onChange={(e) => setDoorLocation(e.target.value)}
                className="w-full h-11 px-3.5 text-sm bg-white border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
              >
                <option value="">Belum ditentukan (opsional)</option>
                {DOOR_LOCATIONS.map((door) => (
                  <option key={door} value={door}>
                    {door}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                  Jam Tiba
                </label>
                <input
                  type="time"
                  value={arrivalTime}
                  onChange={(e) => setArrivalTime(e.target.value)}
                  className="w-full h-11 px-3 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                  Jam Keluar <span className="text-[11px] font-normal text-[#4D6659]">(opsional)</span>
                </label>
                <input
                  type="time"
                  value={departureTime}
                  onChange={(e) => setDepartureTime(e.target.value)}
                  className="w-full h-11 px-3 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Petugas Keamanan
              </label>
              <input
                type="text"
                maxLength={80}
                value={securityOfficer}
                onChange={(e) => setSecurityOfficer(e.target.value)}
                placeholder="Nama petugas keamanan / satpam"
                className="w-full h-11 px-3.5 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
              />
            </div>

            {error && (
              <p className="text-sm text-[#B91C1C] bg-[#FEE2E2]/60 border border-[#B91C1C]/20 rounded-lg px-3 py-2">
                {error}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-[#DCE5DF] bg-[#F5F8F6]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-medium bg-white border border-[#DCE5DF] rounded-lg hover:bg-[#EDF3EF]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60 rounded-lg transition-colors ${
                isMuat
                  ? 'bg-[#C2410C] hover:bg-[#9A3412]'
                  : 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
              }`}
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Simpan Perubahan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

