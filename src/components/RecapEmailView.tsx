import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Lock,
  LogOut,
  Pencil,
  RotateCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  APAR_TOTAL_COUNT,
  CATEGORY_LABELS,
  DEFAULT_HEAD_WAREHOUSE_EMAIL,
  DOOR_LOCATIONS,
} from '../constants';
import type {
  ActivityType,
  AparUnitDoc,
  CheckStatus,
  EmailLogDoc,
  FuelLogDoc,
  InspectionDoc,
  LoadingQueueDoc,
} from '../types';
import {
  clearGmailAccessToken,
  getGmailAccessToken,
  initGmailAuth,
  signInWithGoogleForGmail,
  signOutGmail,
} from '../utils/gmailAuth';
import { exportRecapExcel } from '../utils/exportReports';
import {
  formatDateId,
  formatDateTimeId,
  formatTimeId,
} from '../utils/helpers';
import { CheckStatusText, QueueStatusText } from './StatusText';

const RECIPIENT_STORAGE_KEY = 'bma_semarang_head_warehouse_email';
const LEGACY_DEFAULT_EMAILS = new Set([
  'cahyonomurti98@gmail.com',
  'murti.cahyono@bukitmega.com',
]);

function readInitialRecipient(): string {
  try {
    const saved = (localStorage.getItem(RECIPIENT_STORAGE_KEY) || '').trim();
    if (!saved || LEGACY_DEFAULT_EMAILS.has(saved.toLowerCase())) {
      localStorage.setItem(RECIPIENT_STORAGE_KEY, DEFAULT_HEAD_WAREHOUSE_EMAIL);
      return DEFAULT_HEAD_WAREHOUSE_EMAIL;
    }
    return saved;
  } catch {
    return DEFAULT_HEAD_WAREHOUSE_EMAIL;
  }
}

interface RecapEmailViewProps {
  selectedDate: string;
  onDateChange: (date: string) => void;
  aparUnits: AparUnitDoc[];
  inspections: InspectionDoc[];
  fuelLogs: FuelLogDoc[];
  loadingQueue: LoadingQueueDoc[];
  loadingData: boolean;
  autoSendTrigger: number;
  emailLogs: EmailLogDoc[];
  reporterName: string;
  onReporterNameChange: (name: string) => void;
  onRecordEmailLog: (params: {
    reportDate: string;
    recipient: string;
    sentBy: string;
    status: 'sent' | 'failed';
    inspectionCount: number;
    fuelLiters: number;
    queueCount: number;
  }) => Promise<void>;
  onUpdateInspection: (
    item: InspectionDoc,
    data: { overallStatus: CheckStatus; hourMeter?: string; notes?: string; reporterName: string }
  ) => Promise<void>;
  onDeleteInspection: (item: InspectionDoc) => Promise<void>;
  onUpdateFuelLog: (
    id: string,
    data: { liters: number; hourMeter?: string; notes?: string; reporterName: string }
  ) => Promise<void>;
  onDeleteFuelLog: (id: string) => Promise<void>;
  onUpdateQueueEntry: (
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
  onDeleteQueueEntry: (item: LoadingQueueDoc) => Promise<void>;
  onResetDailyData: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

interface SmtpStatus {
  configured: boolean;
  defaultRecipient: string;
  missingVars: string[];
}

function GoogleSignInButton({
  onClick,
  loading,
}: {
  onClick: () => void;
  loading: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="inline-flex items-center justify-center gap-3 h-10 px-4 bg-white hover:bg-[#F8FAFD] active:bg-[#EDF2FA] text-[#1F1F1F] border border-[#747775]/45 rounded-lg text-sm font-medium shadow-2xs transition-colors disabled:opacity-60 whitespace-nowrap"
    >
      {loading ? (
        <Loader2 className="w-[18px] h-[18px] animate-spin text-[#4285F4]" />
      ) : (
        <svg
          version="1.1"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 48 48"
          className="w-[18px] h-[18px] shrink-0"
          aria-hidden="true"
        >
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
          <path fill="none" d="M0 0h48v48H0z" />
        </svg>
      )}
      <span>Sign in with Google</span>
    </button>
  );
}

export function RecapEmailView({
  selectedDate,
  onDateChange,
  aparUnits,
  inspections,
  fuelLogs,
  loadingQueue,
  loadingData,
  autoSendTrigger,
  emailLogs,
  reporterName,
  onReporterNameChange,
  onRecordEmailLog,
  onUpdateInspection,
  onDeleteInspection,
  onUpdateFuelLog,
  onDeleteFuelLog,
  onUpdateQueueEntry,
  onDeleteQueueEntry,
  onResetDailyData,
  onNotify,
}: RecapEmailViewProps) {
  const [smtpStatus, setSmtpStatus] = useState<SmtpStatus | null>(null);
  const [smtpLoaded, setSmtpLoaded] = useState(false);

  const [gmailUser, setGmailUser] = useState<User | null>(null);
  const [gmailConnected, setGmailConnected] = useState<boolean>(() =>
    Boolean(getGmailAccessToken())
  );
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  const [recipientEmail, setRecipientEmail] = useState<string>(() => readInitialRecipient());
  const [editingRecipient, setEditingRecipient] = useState(false);
  const [editingReporter, setEditingReporter] = useState(false);
  const [sending, setSending] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetting, setResetting] = useState(false);

  const [editingInspection, setEditingInspection] = useState<InspectionDoc | null>(null);
  const [editingFuel, setEditingFuel] = useState<FuelLogDoc | null>(null);
  const [editingQueue, setEditingQueue] = useState<LoadingQueueDoc | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'inspection'; item: InspectionDoc; label: string }
    | { kind: 'fuel'; item: FuelLogDoc; label: string }
    | { kind: 'queue'; item: LoadingQueueDoc; label: string }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  const [notice, setNotice] = useState<{
    type: 'info' | 'success' | 'warn';
    text: string;
  } | null>(null);

  const lastHandledTriggerRef = useRef<number>(0);
  const sendingRef = useRef(false);

  const reportAlreadySent = emailLogs.some(
    (log) => log.reportDate === selectedDate && log.status === 'sent'
  );
  const totalRecordsCount = inspections.length + fuelLogs.length + loadingQueue.length;

  const handleRecipientChange = useCallback((value: string) => {
    setRecipientEmail(value);
    try {
      localStorage.setItem(RECIPIENT_STORAGE_KEY, value.trim());
    } catch {
      // Abaikan jika storage dibatasi
    }
  }, []);

  useEffect(() => {
    const unsubscribe = initGmailAuth(
      (user) => {
        setGmailUser(user);
        setGmailConnected(true);
      },
      () => {
        setGmailUser(null);
        setGmailConnected(false);
      }
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/email/status')
      .then((res) => res.json())
      .then((data: SmtpStatus) => {
        if (!active) return;
        setSmtpStatus(data);
        if (data.defaultRecipient) {
          setRecipientEmail((prev) => {
            try {
              const saved = (localStorage.getItem(RECIPIENT_STORAGE_KEY) || '').trim();
              if (saved && !LEGACY_DEFAULT_EMAILS.has(saved.toLowerCase())) return saved;
            } catch {
              // ignore
            }
            const nextDefault = LEGACY_DEFAULT_EMAILS.has(data.defaultRecipient.toLowerCase())
              ? DEFAULT_HEAD_WAREHOUSE_EMAIL
              : data.defaultRecipient;
            return nextDefault || prev || DEFAULT_HEAD_WAREHOUSE_EMAIL;
          });
        }
        setSmtpLoaded(true);
      })
      .catch(() => {
        if (active) {
          setSmtpStatus(null);
          setSmtpLoaded(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const totalSolar = fuelLogs.reduce((sum, f) => sum + f.liters, 0);
  const findingsCount = inspections.filter(
    (i) => i.overallStatus === 'perhatian' || i.overallStatus === 'rusak'
  ).length;

  const aparSummary = {
    total: APAR_TOTAL_COUNT,
    checked: aparUnits.filter((a) => a.lastStatus !== 'belum').length,
    layak: aparUnits.filter((a) => a.lastStatus === 'layak').length,
    perhatian: aparUnits.filter((a) => a.lastStatus === 'perhatian').length,
    rusak: aparUnits.filter((a) => a.lastStatus === 'rusak').length,
  };

  const handleGoogleSignIn = async () => {
    setIsLoggingIn(true);
    setNotice(null);
    try {
      const { user } = await signInWithGoogleForGmail();
      setGmailUser(user);
      setGmailConnected(true);
      onNotify(
        'success',
        `Gmail terhubung (${user.email || 'Akun Google'}). Siap mengirim laporan.`
      );
      const cleanRecipient =
        recipientEmail.trim() || smtpStatus?.defaultRecipient || DEFAULT_HEAD_WAREHOUSE_EMAIL;
      if (
        reporterName.trim().length >= 2 &&
        /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanRecipient)
      ) {
        setShowConfirmModal(true);
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message.includes('popup-closed')
          ? 'Login Google dibatalkan.'
          : 'Gagal menghubungkan akun Gmail. Coba lagi.';
      setNotice({ type: 'warn', text: msg });
      onNotify('error', msg);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutGmail();
    setGmailUser(null);
    setGmailConnected(false);
    setNotice(null);
    onNotify('info', 'Koneksi akun Gmail diputus.');
  };

  const validateBeforeConfirm = useCallback(
    (senderInput: string, recipientInput: string): boolean => {
      const cleanSender = senderInput.trim();
      const cleanRecipient = recipientInput.trim();

      if (cleanSender.length < 2) {
        const msg = 'Isi Nama Pelapor terlebih dahulu agar laporan bisa dikirim ke Kepala Gudang.';
        setNotice({ type: 'warn', text: msg });
        onNotify('error', msg);
        return false;
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanRecipient)) {
        const msg = 'Alamat email Kepala Gudang tidak valid.';
        setNotice({ type: 'warn', text: msg });
        onNotify('error', msg);
        return false;
      }

      const hasGmailToken = Boolean(getGmailAccessToken());
      const hasSmtp = Boolean(smtpStatus?.configured);
      if (!hasGmailToken && !hasSmtp) {
        const msg =
          'Klik "Sign in with Google" untuk menghubungkan akun Gmail agar laporan langsung bisa dikirim.';
        setNotice({ type: 'info', text: msg });
        return false;
      }

      return true;
    },
    [onNotify, smtpStatus?.configured]
  );

  useEffect(() => {
    if (autoSendTrigger <= 0) return;
    if (autoSendTrigger === lastHandledTriggerRef.current) return;
    if (!smtpLoaded || loadingData) return;

    lastHandledTriggerRef.current = autoSendTrigger;
    const resolvedRecipient =
      recipientEmail.trim() || smtpStatus?.defaultRecipient || DEFAULT_HEAD_WAREHOUSE_EMAIL;
    if (validateBeforeConfirm(reporterName, resolvedRecipient)) {
      setShowConfirmModal(true);
    }
  }, [
    autoSendTrigger,
    loadingData,
    recipientEmail,
    reporterName,
    smtpLoaded,
    smtpStatus?.defaultRecipient,
    validateBeforeConfirm,
  ]);

  const executeSendEmail = async () => {
    if (sendingRef.current) return;
    const cleanSender = reporterName.trim();
    const cleanRecipient = (
      recipientEmail.trim() ||
      smtpStatus?.defaultRecipient ||
      DEFAULT_HEAD_WAREHOUSE_EMAIL
    ).trim();
    const accessToken = getGmailAccessToken();
    const useGmail = Boolean(accessToken);

    if (!useGmail && !smtpStatus?.configured) {
      setShowConfirmModal(false);
      setNotice({
        type: 'info',
        text: 'Klik "Sign in with Google" untuk menghubungkan akun Gmail terlebih dahulu.',
      });
      return;
    }

    sendingRef.current = true;
    setSending(true);
    setShowConfirmModal(false);
    setNotice({
      type: 'info',
      text: `Mengirim laporan tanggal ${selectedDate} ke ${cleanRecipient} via ${useGmail ? 'Gmail' : 'SMTP'}...`,
    });

    try {
      try {
        localStorage.setItem(RECIPIENT_STORAGE_KEY, cleanRecipient);
      } catch {
        // Abaikan jika storage dibatasi
      }

      const payload = {
        reportDate: selectedDate,
        sentBy: cleanSender,
        recipientEmail: cleanRecipient,
        inspections: inspections.map((i) => ({
          category: i.category,
          targetName: i.targetName,
          overallStatus: i.overallStatus,
          reporterName: i.reporterName,
          notes: i.notes || '',
          timeLabel: formatTimeId(i.createdAt),
        })),
        fuelLogs: fuelLogs.map((f) => ({
          unitType: f.unitType,
          unitName: f.unitName,
          liters: f.liters,
          hourMeter: f.hourMeter || '',
          reporterName: f.reporterName,
          notes: f.notes || '',
          timeLabel: formatTimeId(f.createdAt),
        })),
        loadingQueue: loadingQueue.map((q) => ({
          queueNumber: q.queueNumber,
          activityType: q.activityType,
          plateNumber: q.plateNumber,
          driverName: q.driverName,
          customerName: q.activityType === 'muat' ? q.customerName || '' : '',
          deliveryOrderNo: q.activityType === 'bongkar' ? q.deliveryOrderNo || '' : '',
          doorLocation: q.doorLocation || '',
          status: q.status,
          hasPhoto: q.hasPhoto,
          reporterName: q.reporterName,
          timeLabel: formatTimeId(q.createdAt),
        })),
        aparSummary,
      };

      const endpoint = useGmail ? '/api/reports/send-gmail' : '/api/reports/send-email';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (useGmail && accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        tokenExpired?: boolean;
      };

      if (data.tokenExpired) {
        clearGmailAccessToken();
        setGmailConnected(false);
      }

      if (!res.ok || !data.ok) {
        await onRecordEmailLog({
          reportDate: selectedDate,
          recipient: cleanRecipient,
          sentBy: cleanSender,
          status: 'failed',
          inspectionCount: inspections.length,
          fuelLiters: totalSolar,
          queueCount: loadingQueue.length,
        }).catch(() => {});
        const errMsg = data.error || 'Gagal mengirim email laporan.';
        setNotice({ type: 'warn', text: errMsg });
        onNotify('error', errMsg);
        return;
      }

      await onRecordEmailLog({
        reportDate: selectedDate,
        recipient: cleanRecipient,
        sentBy: cleanSender,
        status: 'sent',
        inspectionCount: inspections.length,
        fuelLiters: totalSolar,
        queueCount: loadingQueue.length,
      });
      const okMsg = `Laporan harian ${selectedDate} berhasil terkirim ke ${cleanRecipient}.`;
      setNotice({ type: 'success', text: okMsg });
      onNotify('success', okMsg);
    } catch {
      const errMsg = 'Tidak dapat menghubungi server pengiriman email.';
      setNotice({ type: 'warn', text: errMsg });
      onNotify('error', errMsg);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const handleConfirmDeleteSingle = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === 'inspection') {
        await onDeleteInspection(deleteTarget.item);
      } else if (deleteTarget.kind === 'fuel') {
        await onDeleteFuelLog(deleteTarget.item.id);
      } else {
        await onDeleteQueueEntry(deleteTarget.item);
      }
      onNotify('success', `${deleteTarget.label} berhasil dihapus.`);
      setDeleteTarget(null);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menghapus data.');
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmResetAll = async () => {
    setResetting(true);
    try {
      await onResetDailyData();
      onNotify('success', `Seluruh data tanggal ${selectedDate} berhasil direset.`);
      setShowResetModal(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mereset data harian.');
    } finally {
      setResetting(false);
    }
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedRecipient =
      recipientEmail.trim() || smtpStatus?.defaultRecipient || DEFAULT_HEAD_WAREHOUSE_EMAIL;
    if (validateBeforeConfirm(reporterName, resolvedRecipient)) {
      setShowConfirmModal(true);
    }
  };

  const canSend = gmailConnected || Boolean(smtpStatus?.configured);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F2419]">Kirim Laporan</h1>
          <p className="text-sm text-[#4D6659] mt-1">
            Periksa, ubah, atau reset data harian sebelum dikirim ke email Kepala Gudang.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {!reportAlreadySent && totalRecordsCount > 0 && (
            <button
              type="button"
              onClick={() => setShowResetModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C] bg-white border border-[#B91C1C]/30 hover:bg-[#FEE2E2]/60 rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Data
            </button>
          )}
          <button
            type="button"
            disabled={exportingExcel}
            onClick={async () => {
              setExportingExcel(true);
              try {
                await exportRecapExcel(
                  selectedDate,
                  inspections,
                  fuelLogs,
                  loadingQueue,
                  aparUnits
                );
                onNotify(
                  'success',
                  `File Excel Laporan ${selectedDate} berhasil diunduh (tabel rapi per menu & tab terpisah).`
                );
              } catch (err) {
                onNotify(
                  'error',
                  err instanceof Error ? err.message : 'Gagal membuat file Excel.'
                );
              } finally {
                setExportingExcel(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#14532D] bg-[#E6F4EA] border border-[#15803D]/30 hover:bg-[#DCFCE7] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            {exportingExcel ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            )}
            Unduh Excel (.xlsx)
          </button>
        </div>
      </div>

      {/* Status Banner */}
      {notice && (
        <div
          className={`flex items-start gap-2.5 px-4 py-3 rounded-xl border text-xs sm:text-sm ${
            notice.type === 'success'
              ? 'bg-[#E6F4EA] border-[#15803D]/30 text-[#14532D]'
              : notice.type === 'info'
                ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E40AF]'
                : 'bg-[#FEF3C7]/70 border-[#B45309]/30 text-[#92400E]'
          }`}
        >
          {notice.type === 'info' &&
            (sending ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0 mt-0.5" />
            ) : (
              <Send className="w-4 h-4 shrink-0 mt-0.5" />
            ))}
          {notice.type === 'success' && (
            <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
          )}
          {notice.type === 'warn' && (
            <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
          )}
          <span className="flex-1">{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="p-0.5 opacity-70 hover:opacity-100"
            aria-label="Tutup pesan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Form Kirim Laporan ke Kepala Gudang */}
      <form
        onSubmit={handleSubmitForm}
        className="bg-white border border-[#DCE5DF] rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-[#DCE5DF]">
          <div>
            <h2 className="text-base font-bold text-[#0F2419]">Email Kepala Gudang</h2>
            <p className="text-xs text-[#4D6659] mt-0.5">
              {gmailConnected
                ? `Pengirim Gmail aktif: ${gmailUser?.email || 'Akun Google'}`
                : smtpStatus?.configured
                  ? 'Menggunakan server email SMTP yang aktif, atau hubungkan Gmail Anda.'
                  : 'Hubungkan akun Gmail sekali untuk mengirim laporan tanpa perlu mengatur SMTP.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {gmailConnected ? (
              <>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D] whitespace-nowrap">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Gmail Terhubung
                </span>
                <button
                  type="button"
                  onClick={() => void handleGoogleSignOut()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#4D6659] hover:text-[#0F2419] hover:bg-[#EDF3EF] rounded-lg transition-colors whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Keluar
                </button>
              </>
            ) : (
              <GoogleSignInButton onClick={() => void handleGoogleSignIn()} loading={isLoggingIn} />
            )}
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
              Tanggal Laporan
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => onDateChange(e.target.value)}
              className="w-full h-11 px-3 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-[#0F2419]">
                Nama Pelapor
              </label>
              {reporterName.trim().length >= 2 && (
                <button
                  type="button"
                  onClick={() => setEditingReporter((v) => !v)}
                  className="text-xs font-medium text-[#15803D] hover:underline"
                >
                  {editingReporter ? 'Selesai' : 'Ganti'}
                </button>
              )}
            </div>
            {editingReporter || reporterName.trim().length < 2 ? (
              <input
                type="text"
                required
                maxLength={80}
                value={reporterName}
                onChange={(e) => onReporterNameChange(e.target.value)}
                placeholder="Tulis nama Anda (cukup sekali)"
                className="w-full h-11 px-3.5 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
              />
            ) : (
              <div className="h-11 px-3.5 flex items-center text-sm font-medium text-[#0F2419] bg-[#F5F8F6] border border-[#DCE5DF] rounded-lg truncate">
                {reporterName.trim()}
              </div>
            )}
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-[#0F2419]">
                Email Kepala Gudang
              </label>
              <button
                type="button"
                onClick={() => setEditingRecipient((v) => !v)}
                className="text-xs font-medium text-[#15803D] hover:underline"
              >
                {editingRecipient ? 'Selesai' : 'Ubah'}
              </button>
            </div>
            {editingRecipient ? (
              <input
                type="email"
                required
                maxLength={160}
                value={recipientEmail}
                onChange={(e) => handleRecipientChange(e.target.value)}
                placeholder={DEFAULT_HEAD_WAREHOUSE_EMAIL}
                className="w-full h-11 px-3.5 text-sm border border-[#15803D] rounded-lg focus:outline-none"
                autoFocus
              />
            ) : (
              <div className="w-full h-11 px-3.5 text-sm font-mono text-[#0F2419] bg-[#F5F8F6] border border-[#DCE5DF] rounded-lg flex items-center truncate">
                {recipientEmail || DEFAULT_HEAD_WAREHOUSE_EMAIL}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="submit"
            disabled={sending || !canSend}
            title={!canSend ? 'Hubungkan akun Gmail terlebih dahulu' : undefined}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            Kirim Laporan
          </button>
        </div>
      </form>

      {/* Isi Ringkasan Laporan */}
      <div className="bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE5DF] bg-[#F5F8F6] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#0F2419]">
              Ringkasan Data · {formatDateId(selectedDate)}
            </h2>
            <p className="text-xs text-[#4D6659] mt-0.5 tabular-nums">
              {inspections.length} cek · {findingsCount} temuan · {totalSolar.toFixed(1)} L solar ·{' '}
              {loadingQueue.length} antrian · Master APAR {aparSummary.checked}/{aparSummary.total}
            </p>
          </div>
          {reportAlreadySent ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4D6659] whitespace-nowrap">
              <Lock className="w-3.5 h-3.5 text-[#15803D]" />
              Laporan sudah terkirim (ubah &amp; reset dikunci)
            </span>
          ) : (
            totalRecordsCount > 0 && (
              <span className="text-xs text-[#4D6659]">
                Klik ikon edit/hapus di tiap baris untuk koreksi sebelum kirim
              </span>
            )
          )}
        </div>

        <div className="p-5 space-y-6">
          {/* Tabel Pengecekan */}
          <div>
            <h3 className="text-sm font-bold text-[#0F2419] mb-2.5">
              1. Laporan Pengecekan ({inspections.length})
            </h3>
            {inspections.length === 0 ? (
              <p className="text-xs text-[#4D6659]">Belum ada pengecekan pada tanggal ini.</p>
            ) : (
              <div className="overflow-x-auto border border-[#DCE5DF] rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F5F8F6] border-b border-[#DCE5DF] text-[#4D6659] font-semibold">
                      <th className="py-2 px-3">Kategori</th>
                      <th className="py-2 px-3">Unit / Area</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3">Pelapor</th>
                      <th className="py-2 px-3">Jam</th>
                      <th className="py-2 px-3">Catatan</th>
                      {!reportAlreadySent && <th className="py-2 px-3 text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE5DF]">
                    {inspections.map((i) => (
                      <tr key={i.id}>
                        <td className="py-2 px-3 text-[#4D6659] whitespace-nowrap">
                          {CATEGORY_LABELS[i.category]}
                        </td>
                        <td className="py-2 px-3 font-semibold text-[#0F2419] whitespace-nowrap">
                          {i.targetName}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <CheckStatusText status={i.overallStatus} />
                        </td>
                        <td className="py-2 px-3 text-[#0F2419] whitespace-nowrap">
                          {i.reporterName}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums text-[#4D6659] whitespace-nowrap">
                          {formatTimeId(i.createdAt)}
                        </td>
                        <td className="py-2 px-3 text-[#4D6659]">{i.notes || '—'}</td>
                        {!reportAlreadySent && (
                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setEditingInspection(i)}
                                title={`Ubah ${i.targetName}`}
                                aria-label={`Ubah ${i.targetName}`}
                                className="p-1.5 text-[#4D6659] hover:text-[#0F2419] hover:bg-[#EDF3EF] rounded-md"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    kind: 'inspection',
                                    item: i,
                                    label: `Cek ${i.targetName}`,
                                  })
                                }
                                title={`Hapus ${i.targetName}`}
                                aria-label={`Hapus ${i.targetName}`}
                                className="p-1.5 text-[#B91C1C]/80 hover:text-[#B91C1C] hover:bg-[#FEE2E2]/70 rounded-md"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Tabel Solar */}
          <div>
            <h3 className="text-sm font-bold text-[#0F2419] mb-2.5">
              2. Pengisian Solar Forklift &amp; Genset ({fuelLogs.length} catatan ·{' '}
              <span className="font-mono tabular-nums">{totalSolar.toFixed(1)} L</span>)
            </h3>
            {fuelLogs.length === 0 ? (
              <p className="text-xs text-[#4D6659]">Tidak ada pengisian solar pada tanggal ini.</p>
            ) : (
              <div className="overflow-x-auto border border-[#DCE5DF] rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F5F8F6] border-b border-[#DCE5DF] text-[#4D6659] font-semibold">
                      <th className="py-2 px-3">Unit</th>
                      <th className="py-2 px-3 text-right">Solar (L)</th>
                      <th className="py-2 px-3">Hour Meter</th>
                      <th className="py-2 px-3">Pelapor</th>
                      <th className="py-2 px-3">Catatan</th>
                      {!reportAlreadySent && <th className="py-2 px-3 text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE5DF]">
                    {fuelLogs.map((f) => (
                      <tr key={f.id}>
                        <td className="py-2 px-3 font-semibold text-[#0F2419]">{f.unitName}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#15803D]">
                          {f.liters.toFixed(1)} L
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums text-[#4D6659]">
                          {f.hourMeter || '—'}
                        </td>
                        <td className="py-2 px-3 text-[#0F2419]">{f.reporterName}</td>
                        <td className="py-2 px-3 text-[#4D6659]">{f.notes || '—'}</td>
                        {!reportAlreadySent && (
                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setEditingFuel(f)}
                                title={`Ubah isi solar ${f.unitName}`}
                                aria-label={`Ubah isi solar ${f.unitName}`}
                                className="p-1.5 text-[#4D6659] hover:text-[#0F2419] hover:bg-[#EDF3EF] rounded-md"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    kind: 'fuel',
                                    item: f,
                                    label: `Isi solar ${f.unitName} (${f.liters.toFixed(1)} L)`,
                                  })
                                }
                                title={`Hapus isi solar ${f.unitName}`}
                                aria-label={`Hapus isi solar ${f.unitName}`}
                                className="p-1.5 text-[#B91C1C]/80 hover:text-[#B91C1C] hover:bg-[#FEE2E2]/70 rounded-md"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Tabel Antrian */}
          <div>
            <h3 className="text-sm font-bold text-[#0F2419] mb-2.5">
              3. Antrian Bongkar Muat ({loadingQueue.length})
            </h3>
            {loadingQueue.length === 0 ? (
              <p className="text-xs text-[#4D6659]">Tidak ada antrian pada tanggal ini.</p>
            ) : (
              <div className="overflow-x-auto border border-[#DCE5DF] rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F5F8F6] border-b border-[#DCE5DF] text-[#4D6659] font-semibold">
                      <th className="py-2 px-3">No.</th>
                      <th className="py-2 px-3">Kegiatan</th>
                      <th className="py-2 px-3">Lokasi</th>
                      <th className="py-2 px-3">No. Mobil</th>
                      <th className="py-2 px-3">Nama Sopir</th>
                      <th className="py-2 px-3">Customer / Keterangan</th>
                      <th className="py-2 px-3">Tiba / Keluar</th>
                      <th className="py-2 px-3">Keamanan</th>
                      <th className="py-2 px-3">Status</th>
                      {!reportAlreadySent && <th className="py-2 px-3 text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE5DF]">
                    {loadingQueue.map((q) => {
                      const isMuat = q.activityType === 'muat';
                      return (
                        <tr key={q.id} className={isMuat ? 'bg-[#FFF7ED]' : 'bg-[#EFF6FF]'}>
                          <td
                            className={`py-2 px-3 font-mono font-bold ${
                              isMuat ? 'text-[#9A3412]' : 'text-[#1E40AF]'
                            }`}
                          >
                            {q.queueNumber}
                          </td>
                          <td className="py-2 px-3">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold text-white ${
                                isMuat ? 'bg-[#C2410C]' : 'bg-[#1D4ED8]'
                              }`}
                            >
                              {isMuat ? 'MUAT' : 'BONGKAR'}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-[#0F2419] font-medium whitespace-nowrap">
                            {q.doorLocation || '—'}
                          </td>
                          <td className="py-2 px-3 font-mono font-semibold text-[#0F2419]">
                            {q.plateNumber}
                          </td>
                          <td className="py-2 px-3 text-[#0F2419]">{q.driverName}</td>
                          <td className="py-2 px-3 text-[#0F2419]">
                            {isMuat
                              ? q.customerName || '—'
                              : q.deliveryOrderNo
                                ? `SJ: ${q.deliveryOrderNo}`
                                : '—'}
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px] text-[#0F2419] whitespace-nowrap">
                            <div>Tiba: {q.arrivalTime || formatTimeId(q.createdAt)}</div>
                            <div className="text-[#4D6659]">Keluar: {q.departureTime || '—'}</div>
                          </td>
                          <td className="py-2 px-3 text-[#0F2419] whitespace-nowrap">
                            {q.securityOfficer || '—'}
                          </td>
                          <td className="py-2 px-3">
                            <QueueStatusText status={q.status} />
                          </td>
                          {!reportAlreadySent && (
                            <td className="py-2 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                {q.status !== 'selesai' && (
                                  <button
                                    type="button"
                                    onClick={() => setEditingQueue(q)}
                                    title={`Ubah antrian ${q.queueNumber}`}
                                    aria-label={`Ubah antrian ${q.queueNumber}`}
                                    className="p-1.5 text-[#4D6659] hover:text-[#0F2419] hover:bg-white/80 rounded-md"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteTarget({
                                      kind: 'queue',
                                      item: q,
                                      label: `Antrian ${q.queueNumber} (${q.plateNumber})`,
                                    })
                                  }
                                  title={`Hapus antrian ${q.queueNumber}`}
                                  aria-label={`Hapus antrian ${q.queueNumber}`}
                                  className="p-1.5 text-[#B91C1C]/80 hover:text-[#B91C1C] hover:bg-[#FEE2E2]/80 rounded-md"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Riwayat Pengiriman Email */}
      <section className="bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE5DF]">
          <h2 className="text-base font-bold text-[#0F2419]">Riwayat Pengiriman Laporan</h2>
        </div>
        {emailLogs.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-[#4D6659]">
            Belum ada riwayat pengiriman laporan.
          </div>
        ) : (
          <div className="divide-y divide-[#DCE5DF] text-xs">
            {emailLogs.slice(0, 10).map((log) => (
              <div
                key={log.id}
                className="px-5 py-3 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <span className="font-mono font-semibold text-[#0F2419]">
                    Laporan {log.reportDate}
                  </span>
                  <span className="text-[#4D6659] ml-2">
                    · ke {log.recipientDomain || 'Kepala Gudang'} · oleh {log.sentBy} ·{' '}
                    <span className="font-mono tabular-nums">{formatDateTimeId(log.sentAt)}</span>
                  </span>
                </div>
                <span
                  className={`font-semibold ${
                    log.status === 'sent' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                  }`}
                >
                  {log.status === 'sent' ? 'Terkirim' : 'Gagal'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modal Edit Pengecekan */}
      {editingInspection && (
        <EditInspectionModal
          item={editingInspection}
          onClose={() => setEditingInspection(null)}
          onSave={async (data) => {
            await onUpdateInspection(editingInspection, data);
            onNotify('success', `Data cek ${editingInspection.targetName} diperbarui.`);
          }}
        />
      )}

      {/* Modal Edit Isi Solar */}
      {editingFuel && (
        <EditFuelModal
          item={editingFuel}
          onClose={() => setEditingFuel(null)}
          onSave={async (data) => {
            await onUpdateFuelLog(editingFuel.id, data);
            onNotify('success', `Catatan solar ${editingFuel.unitName} diperbarui.`);
          }}
        />
      )}

      {/* Modal Edit Antrian */}
      {editingQueue && (
        <EditQueueModal
          item={editingQueue}
          onClose={() => setEditingQueue(null)}
          onSave={async (data) => {
            await onUpdateQueueEntry(editingQueue.id, data);
            onNotify('success', `Antrian ${editingQueue.queueNumber} diperbarui.`);
          }}
        />
      )}

      {/* Modal Konfirmasi Hapus 1 Item */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#0F2419]/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-xl border border-[#DCE5DF] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#DCE5DF]">
              <h3 className="text-base font-bold text-[#0F2419]">Hapus Data?</h3>
            </div>
            <div className="px-5 py-4 text-sm text-[#4D6659]">
              Hapus <strong className="text-[#0F2419]">{deleteTarget.label}</strong> dari laporan
              tanggal <span className="font-mono text-[#0F2419]">{selectedDate}</span>?
            </div>
            <div className="flex justify-end gap-2 px-5 py-3 border-t border-[#DCE5DF] bg-[#F5F8F6]">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 text-xs font-medium bg-white border border-[#DCE5DF] rounded-lg hover:bg-[#EDF3EF]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDeleteSingle()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Reset Semua Data Tanggal Ini */}
      {showResetModal && (
        <div
          className="fixed inset-0 z-50 bg-[#0F2419]/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowResetModal(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-xl border border-[#DCE5DF] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#DCE5DF] flex items-center justify-between">
              <h3 className="text-base font-bold text-[#B91C1C]">Reset Data Tanggal Ini?</h3>
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="p-1 text-[#4D6659] hover:text-[#0F2419] rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-[#4D6659] leading-relaxed">
              <p>
                Tindakan ini akan menghapus <strong className="text-[#0F2419]">semua</strong> data
                yang diinput pada tanggal{' '}
                <strong className="text-[#0F2419]">{formatDateId(selectedDate)}</strong> dan
                mengembalikan status unit/APAR yang dicek pada tanggal tersebut menjadi{' '}
                <strong className="text-[#0F2419]">Belum dicek</strong>:
              </p>
              <div className="bg-[#FEE2E2]/50 border border-[#B91C1C]/20 rounded-lg p-3 font-mono tabular-nums text-[#991B1B]">
                {inspections.length} pengecekan · {fuelLogs.length} isi solar ·{' '}
                {loadingQueue.length} antrian bongkar muat
              </div>
              <p>Data yang sudah direset tidak dapat dikembalikan.</p>
            </div>
            <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-[#DCE5DF] bg-[#F5F8F6]">
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="px-4 py-2 text-sm font-medium bg-white border border-[#DCE5DF] rounded-lg hover:bg-[#EDF3EF]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={() => void handleConfirmResetAll()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 rounded-lg"
              >
                {resetting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RotateCcw className="w-4 h-4" />
                )}
                Ya, Reset Semua
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dialog Konfirmasi Kirim Email */}
      {showConfirmModal && (
        <div
          className="fixed inset-0 z-50 bg-[#0F2419]/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowConfirmModal(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-xl border border-[#DCE5DF] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#DCE5DF]">
              <h3 className="text-base font-bold text-[#0F2419]">Konfirmasi Kirim Laporan</h3>
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="p-1.5 text-[#4D6659] hover:text-[#0F2419] rounded-lg"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-sm text-[#0F2419]">
              <p className="text-xs text-[#4D6659] leading-relaxed">
                Kirim email rekap laporan operasional harian{' '}
                <strong className="text-[#0F2419]">{formatDateId(selectedDate)}</strong> ke Kepala
                Gudang? Setelah terkirim, data tanggal ini akan dikunci dari ubah &amp; reset.
              </p>
              <div className="bg-[#F5F8F6] border border-[#DCE5DF] rounded-lg p-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-[#4D6659]">Metode</span>
                  <span className="font-semibold text-[#0F2419]">
                    {gmailConnected
                      ? `Gmail (${gmailUser?.email || 'Akun Google'})`
                      : 'SMTP Server'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#4D6659]">Kepada</span>
                  <span className="font-mono font-semibold text-[#0F2419] truncate">
                    {recipientEmail.trim() ||
                      smtpStatus?.defaultRecipient ||
                      DEFAULT_HEAD_WAREHOUSE_EMAIL}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#4D6659]">Pelapor</span>
                  <span className="font-semibold text-[#0F2419]">{reporterName.trim()}</span>
                </div>
                <div className="pt-1.5 mt-1.5 border-t border-[#DCE5DF] text-[#4D6659] tabular-nums">
                  Isi: <strong className="text-[#0F2419]">{inspections.length}</strong> cek ·{' '}
                  <strong className="text-[#0F2419]">{findingsCount}</strong> temuan ·{' '}
                  <strong className="text-[#0F2419]">{totalSolar.toFixed(1)} L</strong> solar ·{' '}
                  <strong className="text-[#0F2419]">{loadingQueue.length}</strong> antrian
                </div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-[#DCE5DF] bg-[#F5F8F6]">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2 text-sm font-medium bg-white border border-[#DCE5DF] rounded-lg hover:bg-[#EDF3EF]"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void executeSendEmail()}
                disabled={sending}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-lg"
              >
                {sending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                Ya, Kirim Sekarang
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function EditInspectionModal({
  item,
  onClose,
  onSave,
}: {
  item: InspectionDoc;
  onClose: () => void;
  onSave: (data: {
    overallStatus: CheckStatus;
    hourMeter: string;
    notes: string;
    reporterName: string;
  }) => Promise<void>;
}) {
  const [overallStatus, setOverallStatus] = useState<CheckStatus>(item.overallStatus);
  const [hourMeter, setHourMeter] = useState(item.hourMeter || '');
  const [notes, setNotes] = useState(item.notes || '');
  const [reporter, setReporter] = useState(item.reporterName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onSave({ overallStatus, hourMeter, notes, reporterName: reporter });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan perubahan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F2419]/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white w-full max-w-md rounded-xl border border-[#DCE5DF] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#DCE5DF]">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-[#0F2419] truncate">Ubah {item.targetName}</h3>
            <p className="text-xs text-[#4D6659]">{CATEGORY_LABELS[item.category]}</p>
          </div>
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
            <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">Status</label>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#EDF3EF] rounded-lg">
              {(
                [
                  { id: 'layak', label: 'Layak', active: 'bg-[#15803D] text-white' },
                  { id: 'perhatian', label: 'Perhatian', active: 'bg-[#B45309] text-white' },
                  { id: 'rusak', label: 'Rusak', active: 'bg-[#B91C1C] text-white' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setOverallStatus(opt.id)}
                  className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                    overallStatus === opt.id ? opt.active : 'text-[#4D6659]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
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
              value={reporter}
              onChange={(e) => setReporter(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
            />
          </div>
          {(item.category === 'forklift' || item.category === 'genset') && (
            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Hour Meter (opsional)
              </label>
              <input
                type="text"
                maxLength={40}
                value={hourMeter}
                onChange={(e) => setHourMeter(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">Catatan</label>
            <textarea
              rows={3}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D] resize-none"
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

function EditFuelModal({
  item,
  onClose,
  onSave,
}: {
  item: FuelLogDoc;
  onClose: () => void;
  onSave: (data: {
    liters: number;
    hourMeter: string;
    notes: string;
    reporterName: string;
  }) => Promise<void>;
}) {
  const [liters, setLiters] = useState(String(item.liters));
  const [hourMeter, setHourMeter] = useState(item.hourMeter || '');
  const [notes, setNotes] = useState(item.notes || '');
  const [reporter, setReporter] = useState(item.reporterName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onSave({
        liters: Number(liters),
        hourMeter,
        notes,
        reporterName: reporter,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan perubahan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F2419]/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white w-full max-w-md rounded-xl border border-[#DCE5DF] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#DCE5DF]">
          <h3 className="text-base font-bold text-[#0F2419]">Ubah Isi Solar · {item.unitName}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#4D6659] hover:text-[#0F2419] rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Solar (Liter) <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                max="2000"
                required
                value={liters}
                onChange={(e) => setLiters(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Hour Meter
              </label>
              <input
                type="text"
                maxLength={40}
                value={hourMeter}
                onChange={(e) => setHourMeter(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
              />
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
              value={reporter}
              onChange={(e) => setReporter(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">Catatan</label>
            <textarea
              rows={2}
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D] resize-none"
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

function EditQueueModal({
  item,
  onClose,
  onSave,
}: {
  item: LoadingQueueDoc;
  onClose: () => void;
  onSave: (data: {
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
  const [reporter, setReporter] = useState(item.reporterName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isMuat = activityType === 'muat';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onSave({
        activityType,
        plateNumber,
        driverName,
        customerName: isMuat ? customerName : '',
        deliveryOrderNo: isMuat ? '' : deliveryOrderNo,
        doorLocation,
        arrivalTime,
        departureTime,
        securityOfficer,
        reporterName: reporter,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan perubahan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F2419]/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white w-full max-w-md rounded-xl border border-[#DCE5DF] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`flex items-center justify-between px-5 py-4 border-b ${
            isMuat ? 'bg-[#FFF7ED] border-[#FED7AA]' : 'bg-[#EFF6FF] border-[#BFDBFE]'
          }`}
        >
          <h3 className="text-base font-bold text-[#0F2419]">
            Ubah Antrian {item.queueNumber}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#4D6659] hover:text-[#0F2419] rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setActivityType('bongkar')}
              className={`py-2 text-xs font-bold rounded-lg border ${
                activityType === 'bongkar'
                  ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                  : 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]'
              }`}
            >
              BONGKAR
            </button>
            <button
              type="button"
              onClick={() => setActivityType('muat')}
              className={`py-2 text-xs font-bold rounded-lg border ${
                activityType === 'muat'
                  ? 'bg-[#C2410C] text-white border-[#C2410C]'
                  : 'bg-[#FFF7ED] text-[#9A3412] border-[#FED7AA]'
              }`}
            >
              MUAT
            </button>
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
              className="w-full h-10 px-3 text-sm font-mono uppercase border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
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
              className="w-full h-10 px-3 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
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
                className="w-full h-10 px-3 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                No. Surat Jalan (opsional)
              </label>
              <input
                type="text"
                maxLength={60}
                value={deliveryOrderNo}
                onChange={(e) => setDeliveryOrderNo(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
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
              className="w-full h-10 px-3 text-sm bg-white border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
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
                className="w-full h-10 px-3 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                Jam Keluar
              </label>
              <input
                type="time"
                value={departureTime}
                onChange={(e) => setDepartureTime(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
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
              className="w-full h-10 px-3 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
              Nama Pelapor <span className="text-[#B91C1C]">*</span>
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={reporter}
              onChange={(e) => setReporter(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:border-[#15803D]"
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
            className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 rounded-lg ${
              isMuat ? 'bg-[#C2410C] hover:bg-[#9A3412]' : 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
            }`}
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Simpan
          </button>
        </div>
      </form>
    </div>
  );
}
