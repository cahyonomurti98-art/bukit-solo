/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Droplets,
  Eye,
  EyeOff,
  Flame,
  Forklift,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Pencil,
  Send,
  Shield,
  Truck,
  User,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { AparView } from './components/AparView';
import { DashboardView } from './components/DashboardView';
import { EquipmentView } from './components/EquipmentView';
import { FacilityView } from './components/FacilityView';
import { LoadingQueueView } from './components/LoadingQueueView';
import { ChangePasswordModal, PasswordManagerView } from './components/PasswordModals';
import { RecapEmailView } from './components/RecapEmailView';
import {
  APAR_TOTAL_COUNT,
  APP_NAME,
  BUILDING_AREAS,
  CLEANING_AREAS,
  isValidUserRole,
  ROLE_CONFIG,
  ROLE_OPTIONS,
  roleRequiresPassword,
} from './constants';
import { useWarehouseData } from './hooks/useWarehouseData';
import type { NavSection, ToastMessage, UserRole } from './types';
import { signOutGmail } from './utils/gmailAuth';
import { getTodayDateStr } from './utils/helpers';

const REPORTER_STORAGE_KEY = 'bma_semarang_reporter_name';
const ROLE_STORAGE_KEY = 'bma_semarang_user_role';

function readStoredRole(): UserRole | null {
  try {
    const raw = localStorage.getItem(ROLE_STORAGE_KEY);
    return isValidUserRole(raw) ? raw : null;
  } catch {
    return null;
  }
}

interface NavItem {
  id: NavSection;
  label: string;
  meta?: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'utama' | 'harian' | 'mingguan' | 'bulanan' | 'ops';
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Ringkasan', icon: LayoutDashboard, group: 'utama' },
  { id: 'forklift', label: 'Cek Forklift', meta: '4', icon: Forklift, group: 'harian' },
  { id: 'cleaning', label: 'Kebersihan', meta: String(CLEANING_AREAS.length), icon: Droplets, group: 'harian' },
  { id: 'genset', label: 'Cek Genset', meta: '1', icon: Zap, group: 'mingguan' },
  { id: 'building', label: 'Kelayakan Bangunan', meta: String(BUILDING_AREAS.length), icon: Building2, group: 'mingguan' },
  { id: 'apar', label: 'Cek APAR', meta: String(APAR_TOTAL_COUNT), icon: Flame, group: 'bulanan' },
  { id: 'queue', label: 'Antrian Bongkar Muat', icon: Truck, group: 'ops' },
  { id: 'recap', label: 'Kirim Laporan', icon: Send, group: 'ops' },
  { id: 'passwords', label: 'Password Akun', icon: KeyRound, group: 'ops' },
];

export default function App() {
  const [userRole, setUserRole] = useState<UserRole | null>(() => readStoredRole());
  const activeRole = userRole ? ROLE_CONFIG[userRole] : null;
  const [section, setSection] = useState<NavSection>(() => {
    const saved = readStoredRole();
    return saved ? ROLE_CONFIG[saved].defaultSection : 'dashboard';
  });
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayDateStr());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [autoSendTrigger, setAutoSendTrigger] = useState(0);
  const [reporterName, setReporterName] = useState<string>(() => {
    try {
      return localStorage.getItem(REPORTER_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  // Token sesi disimpan hanya di memori React (khusus Admin & Kepala Gudang)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [roleStatus, setRoleStatus] = useState<Record<string, { configured: boolean }>>({});
  const [loadingRoleStatus, setLoadingRoleStatus] = useState(true);
  const [showReporterModal, setShowReporterModal] = useState<boolean>(() => {
    try {
      const hasName = (localStorage.getItem(REPORTER_STORAGE_KEY) || '').trim().length >= 2;
      const savedRole = readStoredRole();
      if (!hasName || !savedRole) return true;
      return roleRequiresPassword(savedRole);
    } catch {
      return true;
    }
  });
  const [showChangePasswordModal, setShowChangePasswordModal] = useState<boolean>(false);
  const [reporterDraft, setReporterDraft] = useState<string>(reporterName);
  const [roleDraft, setRoleDraft] = useState<UserRole>(userRole || 'satpam');
  const [passwordDraft, setPasswordDraft] = useState<string>('');
  const [confirmPasswordDraft, setConfirmPasswordDraft] = useState<string>('');
  const [showLoginPassword, setShowLoginPassword] = useState<boolean>(false);
  const [authSubmitting, setAuthSubmitting] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const isPasswordRoleActive = roleRequiresPassword(userRole);
  const isAuthenticated = Boolean(
    userRole && reporterName.trim().length >= 2 && (!isPasswordRoleActive || authToken)
  );

  const fetchAuthStatus = useCallback(async () => {
    setLoadingRoleStatus(true);
    try {
      const res = await fetch('/api/auth/status');
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        roles?: Record<string, { configured: boolean }>;
      };
      if (res.ok && json.ok && json.roles) {
        setRoleStatus(json.roles);
      }
    } catch {
      // Abaikan gangguan sementara, tombol login tetap bisa digunakan
    } finally {
      setLoadingRoleStatus(false);
    }
  }, []);

  useEffect(() => {
    if (showReporterModal) {
      void fetchAuthStatus();
    }
  }, [showReporterModal, fetchAuthStatus]);

  const handleReporterChange = useCallback((name: string) => {
    const clean = name.slice(0, 80);
    setReporterName(clean);
    try {
      localStorage.setItem(REPORTER_STORAGE_KEY, clean);
    } catch {
      // Abaikan jika storage dibatasi
    }
  }, []);

  const handleRoleChange = useCallback((role: UserRole) => {
    setUserRole(role);
    try {
      localStorage.setItem(ROLE_STORAGE_KEY, role);
    } catch {
      // Abaikan jika storage dibatasi
    }
  }, []);

  const handleLogout = useCallback(() => {
    const tokenToRevoke = authToken;
    if (tokenToRevoke) {
      void fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenToRevoke}` },
      }).catch(() => {});
    }
    setAuthToken(null);
    setReporterName('');
    setUserRole(null);
    setReporterDraft('');
    setRoleDraft('satpam');
    setPasswordDraft('');
    setConfirmPasswordDraft('');
    setAuthError(null);
    setShowChangePasswordModal(false);
    setMobileMenuOpen(false);
    try {
      localStorage.removeItem(REPORTER_STORAGE_KEY);
      localStorage.removeItem(ROLE_STORAGE_KEY);
    } catch {
      // Abaikan jika storage dibatasi
    }
    void signOutGmail().catch(() => {});
    setShowReporterModal(true);
  }, [authToken]);

  const handleSessionExpired = useCallback(() => {
    setAuthToken(null);
    setPasswordDraft('');
    setConfirmPasswordDraft('');
    setAuthError('Sesi berakhir. Silakan masukkan password kembali.');
    setShowChangePasswordModal(false);
    setShowReporterModal(true);
  }, []);

  const canAccess = useCallback(
    (target: NavSection): boolean => {
      if (!activeRole || !userRole) return false;
      if (target === 'recap') {
        return (userRole === 'admin' || userRole === 'kepala_gudang') && Boolean(authToken);
      }
      return activeRole.allowedSections.includes(target);
    },
    [activeRole, userRole, authToken]
  );

  // Otomatis arahkan ke menu default jika menu aktif tidak termasuk hak akses role
  useEffect(() => {
    if (activeRole && !activeRole.allowedSections.includes(section)) {
      setSection(activeRole.defaultSection);
    }
  }, [activeRole, section]);

  const notify = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const data = useWarehouseData(selectedDate);

  useEffect(() => {
    if (data.syncError) {
      notify('error', data.syncError);
    }
  }, [data.syncError, notify]);

  const activeNav = NAV_ITEMS.find((n) => n.id === section) || NAV_ITEMS[0];

  const handleSelectNav = (id: NavSection) => {
    if (!canAccess(id)) {
      notify(
        'error',
        id === 'recap'
          ? 'Menu Kirim Laporan hanya dapat diakses oleh Admin dan Kepala Gudang.'
          : `Hak akses ${activeRole?.label || 'Anda'} tidak dapat membuka menu tersebut.`
      );
      return;
    }
    setSection(id);
    if (id === 'recap') {
      setAutoSendTrigger((c) => c + 1);
    }
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderSidebarGroup = (group: NavItem['group'], heading?: string) => {
    const items = NAV_ITEMS.filter(
      (n) => n.group === group && activeRole && canAccess(n.id)
    );
    if (items.length === 0) return null;
    return (
      <div className="space-y-0.5">
        {heading && (
          <div className="px-3 pt-4 pb-1.5 text-xs font-medium text-[#4D6659]">{heading}</div>
        )}
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectNav(item.id)}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[#15803D] text-white font-semibold'
                  : 'text-[#0F2419] hover:bg-[#EDF3EF] font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-[#4D6659]'}`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.meta && (
                <span
                  className={`font-mono tabular-nums text-xs shrink-0 ${
                    isActive ? 'text-white/85' : 'text-[#4D6659]'
                  }`}
                >
                  {item.meta}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F5F8F6] text-[#0F2419] flex">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-[#DCE5DF] z-30">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-[#DCE5DF] shrink-0">
          <div className="w-8 h-8 rounded-lg bg-[#15803D] text-white flex items-center justify-center font-display font-bold text-sm shrink-0">
            BM
          </div>
          <span className="font-display font-bold text-[15px] tracking-tight text-[#0F2419] truncate">
            {APP_NAME}
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Menu utama">
          {renderSidebarGroup('utama')}
          {renderSidebarGroup('harian', 'Pengecekan Harian')}
          {renderSidebarGroup('mingguan', 'Pengecekan Mingguan')}
          {renderSidebarGroup('bulanan', 'Pengecekan Bulanan')}
          {renderSidebarGroup('ops', 'Operasional & Laporan')}
        </nav>

        {isAuthenticated && activeRole && (
          <div className="p-3 border-t border-[#DCE5DF] space-y-1">
            {isPasswordRoleActive && (
              <button
                type="button"
                onClick={() => setShowChangePasswordModal(true)}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#0F2419] hover:bg-[#EDF3EF] transition-colors"
              >
                <KeyRound className="w-4 h-4 text-[#15803D] shrink-0" />
                Ganti Password
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2]/70 transition-colors"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              Keluar Akun
            </button>
          </div>
        )}
      </aside>

      {/* Drawer Sidebar Mobile */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-[#0F2419]/40 flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-72 max-w-[85vw] bg-white h-full border-r border-[#DCE5DF] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-16 px-4 flex items-center justify-between border-b border-[#DCE5DF]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#15803D] text-white flex items-center justify-center font-display font-bold text-sm shrink-0">
                  BM
                </div>
                <span className="font-display font-bold text-sm text-[#0F2419] truncate">
                  {APP_NAME}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-[#4D6659] hover:text-[#0F2419] rounded-lg"
                aria-label="Tutup menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4">
              {renderSidebarGroup('utama')}
              {renderSidebarGroup('harian', 'Pengecekan Harian')}
              {renderSidebarGroup('mingguan', 'Pengecekan Mingguan')}
              {renderSidebarGroup('bulanan', 'Pengecekan Bulanan')}
              {renderSidebarGroup('ops', 'Operasional & Laporan')}
            </nav>
            {isAuthenticated && activeRole && (
              <div className="p-3 border-t border-[#DCE5DF] space-y-1">
                {isPasswordRoleActive && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setShowChangePasswordModal(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold text-[#0F2419] hover:bg-[#EDF3EF] transition-colors"
                  >
                    <KeyRound className="w-4 h-4 text-[#15803D] shrink-0" />
                    Ganti Password
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2]/70 transition-colors"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  Keluar Akun
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar Ringkas */}
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur-xs border-b border-[#DCE5DF] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#0F2419] hover:bg-[#EDF3EF] rounded-lg"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[#4D6659] whitespace-nowrap">
                Operasional BMA
              </span>
              <span className="hidden sm:inline text-[#DCE5DF]" aria-hidden="true">
                /
              </span>
              <span className="font-display font-semibold text-[#0F2419] truncate">
                {activeNav.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Tanggal Aktif */}
            <label className="hidden md:flex items-center gap-1.5 h-9 px-2.5 bg-[#F5F8F6] border border-[#DCE5DF] rounded-lg text-xs text-[#0F2419]">
              <Calendar className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
              <input
                type="date"
                aria-label="Tanggal laporan"
                value={selectedDate}
                onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                className="bg-transparent font-mono tabular-nums text-xs focus:outline-none cursor-pointer"
              />
            </label>

            {/* Nama Pelapor & Jabatan (klik untuk ganti akun/pelapor) */}
            <button
              type="button"
              onClick={() => {
                setReporterDraft(reporterName);
                setRoleDraft(userRole || 'satpam');
                setPasswordDraft('');
                setConfirmPasswordDraft('');
                setAuthError(null);
                setShowReporterModal(true);
              }}
              title="Klik untuk mengganti nama pelapor atau akun jabatan"
              className={`flex items-center gap-2 h-9 px-3 rounded-lg text-xs border transition-colors ${
                isAuthenticated && activeRole
                  ? 'bg-[#E6F4EA] border-[#15803D]/25 text-[#0F2419] hover:bg-[#DCFCE7]'
                  : 'bg-[#FEF3C7] border-[#B45309]/40 text-[#92400E] hover:bg-[#FDE68A]/60'
              }`}
            >
              <User className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
              <span className="font-semibold max-w-[100px] sm:max-w-[130px] truncate">
                {reporterName.trim().length >= 2 ? reporterName.trim() : 'Isi Pelapor'}
              </span>
              {activeRole && (
                <span className="hidden sm:inline text-[11px] font-medium text-[#15803D] bg-white/80 border border-[#15803D]/20 px-1.5 py-0.5 rounded whitespace-nowrap">
                  {activeRole.label}
                </span>
              )}
              <Pencil className="w-3 h-3 text-[#4D6659] shrink-0" />
            </button>
          </div>
        </header>

        {/* Bar tanggal khusus mobile (non-sticky agar sticky height tetap minimal) */}
        <div className="md:hidden px-4 pt-3 flex items-center justify-between gap-2 text-xs text-[#4D6659] no-print">
          <span>Tanggal data:</span>
          <input
            type="date"
            aria-label="Tanggal laporan mobile"
            value={selectedDate}
            onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
            className="h-9 px-2.5 bg-white border border-[#DCE5DF] rounded-lg font-mono tabular-nums text-xs text-[#0F2419]"
          />
        </div>

        {/* Viewport Konten */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6">
          {!isAuthenticated ? (
            <div className="min-h-[60vh] flex items-center justify-center text-sm text-[#4D6659]">
              Silakan masuk menggunakan akun jabatan dan password Anda.
            </div>
          ) : (
            <>
              {section === 'dashboard' && canAccess('dashboard') && (
            <DashboardView
              selectedDate={selectedDate}
              units={data.units}
              aparUnits={data.aparUnits}
              inspections={data.inspections}
              recentForkliftInspections={data.recentForkliftInspections}
              fuelLogs={data.fuelLogs}
              recentFuelLogs={data.recentFuelLogs}
              fuelStock={data.fuelStock}
              loadingQueue={data.loadingQueue}
              loading={data.loadingDaily || data.loadingMaster}
              reporterName={reporterName}
              onAddFuelStock={data.addFuelStock}
              onSetFuelStock={data.setFuelStockConfig}
              onNotify={notify}
              onNavigate={handleSelectNav}
            />
          )}

          {(section === 'forklift' || section === 'genset') &&
            canAccess(section) && (
              <EquipmentView
                key={section}
                unitType={section}
                selectedDate={selectedDate}
                units={data.units}
                inspections={data.inspections}
                recentInspections={
                  section === 'forklift' ? data.recentForkliftInspections : undefined
                }
                fuelLogsToday={data.fuelLogs}
                recentFuelLogs={data.recentFuelLogs}
                loading={data.loadingMaster}
                reporterName={reporterName}
                onReporterNameChange={handleReporterChange}
                onRenameForklift={section === 'forklift' ? data.renameForklift : undefined}
                onSubmitInspection={data.submitInspection}
                onSubmitFuel={data.submitFuelLog}
                onNotify={notify}
              />
            )}

          {(section === 'building' || section === 'cleaning') && canAccess(section) && (
            <FacilityView
              key={section}
              mode={section}
              selectedDate={selectedDate}
              inspections={data.inspections}
              reporterName={reporterName}
              onReporterNameChange={handleReporterChange}
              onSubmitInspection={data.submitInspection}
              onNotify={notify}
            />
          )}

          {section === 'apar' && canAccess('apar') && (
            <AparView
              selectedDate={selectedDate}
              aparUnits={data.aparUnits}
              loading={data.loadingMaster}
              reporterName={reporterName}
              onReporterNameChange={handleReporterChange}
              onSubmitAparCheck={data.submitAparCheck}
              onUpdateAparMaster={data.updateAparMaster}
              onNotify={notify}
            />
          )}

          {section === 'queue' && canAccess('queue') && (
            <LoadingQueueView
              selectedDate={selectedDate}
              queue={data.loadingQueue}
              loading={data.loadingDaily}
              reportLocked={data.emailLogs.some(
                (l) => l.reportDate === selectedDate && l.status === 'sent'
              )}
              reporterName={reporterName}
              onReporterNameChange={handleReporterChange}
              onCreateEntry={data.createQueueEntry}
              onUpdateEntry={data.updateQueueEntry}
              onDeleteEntry={data.deleteQueueEntry}
              onUpdateStatus={data.updateQueueStatus}
              onAttachPhoto={data.attachQueuePhoto}
              onLoadPhoto={data.loadDeliveryPhoto}
              onNotify={notify}
            />
          )}

          {section === 'recap' && canAccess('recap') && (
            <RecapEmailView
              selectedDate={selectedDate}
              onDateChange={setSelectedDate}
              aparUnits={data.aparUnits}
              inspections={data.inspections}
              fuelLogs={data.fuelLogs}
              loadingQueue={data.loadingQueue}
              loadingData={data.loadingDaily || data.loadingMaster}
              autoSendTrigger={autoSendTrigger}
              emailLogs={data.emailLogs}
              reporterName={reporterName}
              onReporterNameChange={handleReporterChange}
              onRecordEmailLog={data.recordEmailLog}
              onUpdateInspection={data.updateInspection}
              onDeleteInspection={data.deleteInspection}
              onUpdateFuelLog={data.updateFuelLog}
              onDeleteFuelLog={data.deleteFuelLog}
              onUpdateQueueEntry={data.updateQueueEntry}
              onDeleteQueueEntry={data.deleteQueueEntry}
              onResetDailyData={data.resetDailyData}
              onNotify={notify}
            />
          )}
              {section === 'passwords' && canAccess('passwords') && authToken && (
                <PasswordManagerView
                  authToken={authToken}
                  onNotify={notify}
                  onSessionExpired={handleSessionExpired}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div
          className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] no-print"
          aria-live="polite"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`flex items-start gap-2.5 px-4 py-3 rounded-lg border text-sm bg-white shadow-sm ${
                t.type === 'success'
                  ? 'border-[#15803D]/30 text-[#0F2419]'
                  : t.type === 'error'
                    ? 'border-[#B91C1C]/35 text-[#B91C1C]'
                    : 'border-[#DCE5DF] text-[#0F2419]'
              }`}
            >
              {t.type === 'success' && (
                <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
              )}
              {t.type === 'error' && (
                <XCircle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
              )}
              <span className="flex-1 text-xs sm:text-sm leading-snug">{t.text}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="text-[#4D6659] hover:text-[#0F2419] p-0.5"
                aria-label="Tutup notifikasi"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Modal Login / Buat Password Awal / Ganti Akun */}
      {showReporterModal && (
        <div
          className="fixed inset-0 z-50 bg-[#0F2419]/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Identitas Pelapor"
          onClick={() => {
            if (isAuthenticated) {
              setShowReporterModal(false);
            }
          }}
        >
          <div
            className="bg-white w-full max-w-md max-h-[92vh] rounded-xl border border-[#DCE5DF] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#DCE5DF] bg-[#F5F8F6] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#15803D] text-white flex items-center justify-center shrink-0">
                  <Shield className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#0F2419]">
                    {isAuthenticated ? 'Ganti Identitas Pelapor' : 'Identitas Pelapor'}
                  </h2>
                  <p className="text-[11px] text-[#4D6659]">{APP_NAME}</p>
                </div>
              </div>
              {isAuthenticated && (
                <button
                  type="button"
                  onClick={() => setShowReporterModal(false)}
                  className="p-1.5 text-[#4D6659] hover:text-[#0F2419] rounded-lg"
                  aria-label="Tutup"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            {(() => {
              const draftNeedsPassword = roleRequiresPassword(roleDraft);
              const isSameAuthenticatedRole = isAuthenticated && roleDraft === userRole;
              const isRoleConfigured = Boolean(roleStatus[roleDraft]?.configured);
              const needsSetup = draftNeedsPassword && !loadingRoleStatus && !isRoleConfigured;

              return (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setAuthError(null);
                    const trimmed = reporterDraft.trim();
                    if (trimmed.length < 2) {
                      setAuthError('Nama pelapor minimal 2 karakter.');
                      return;
                    }

                    // Jabatan tanpa password (Satpam, Operator Forklift, Kerani, OB)
                    if (!draftNeedsPassword) {
                      if (authToken) {
                        void fetch('/api/auth/logout', {
                          method: 'POST',
                          headers: { Authorization: `Bearer ${authToken}` },
                        }).catch(() => {});
                        setAuthToken(null);
                      }
                      handleReporterChange(trimmed);
                      handleRoleChange(roleDraft);
                      const nextCfg = ROLE_CONFIG[roleDraft];
                      if (!nextCfg.allowedSections.includes(section)) {
                        setSection(nextCfg.defaultSection);
                      }
                      setPasswordDraft('');
                      setConfirmPasswordDraft('');
                      setShowReporterModal(false);
                      notify('success', `Masuk sebagai "${trimmed}" (${nextCfg.label}).`);
                      return;
                    }

                    // Jika sudah login dengan jabatan berpassword yang sama, cukup perbarui nama pelapor
                    if (isSameAuthenticatedRole) {
                      handleReporterChange(trimmed);
                      setShowReporterModal(false);
                      notify('success', `Nama pelapor diperbarui menjadi "${trimmed}".`);
                      return;
                    }

                    const pwd = passwordDraft.trim();
                    if (needsSetup) {
                      if (pwd.length < 6) {
                        setAuthError('Password awal minimal 6 karakter.');
                        return;
                      }
                      if (pwd !== confirmPasswordDraft.trim()) {
                        setAuthError('Konfirmasi password tidak sama.');
                        return;
                      }
                    } else if (!pwd) {
                      setAuthError('Password wajib diisi.');
                      return;
                    }

                    setAuthSubmitting(true);
                    try {
                      const endpoint = needsSetup ? '/api/auth/setup' : '/api/auth/login';
                      const res = await fetch(endpoint, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          role: roleDraft,
                          reporterName: trimmed,
                          password: pwd,
                        }),
                      });
                      const json = (await res.json().catch(() => ({}))) as {
                        ok?: boolean;
                        token?: string;
                        needsSetup?: boolean;
                        error?: string;
                      };

                      if (res.status === 404 && json.needsSetup) {
                        setRoleStatus((prev) => ({
                          ...prev,
                          [roleDraft]: { configured: false },
                        }));
                        setAuthError(json.error || 'Akun ini belum memiliki password. Buat password awal di bawah.');
                        return;
                      }
                      if (res.status === 409) {
                        setRoleStatus((prev) => ({
                          ...prev,
                          [roleDraft]: { configured: true },
                        }));
                        setAuthError(json.error || 'Password akun sudah diatur. Silakan masuk.');
                        return;
                      }
                      if (!res.ok || !json.ok || !json.token) {
                        setAuthError(json.error || 'Gagal masuk ke akun.');
                        return;
                      }

                      setAuthToken(json.token);
                      setRoleStatus((prev) => ({
                        ...prev,
                        [roleDraft]: { configured: true },
                      }));
                      handleReporterChange(trimmed);
                      handleRoleChange(roleDraft);
                      const nextCfg = ROLE_CONFIG[roleDraft];
                      if (!nextCfg.allowedSections.includes(section)) {
                        setSection(nextCfg.defaultSection);
                      }
                      setPasswordDraft('');
                      setConfirmPasswordDraft('');
                      setShowReporterModal(false);
                      notify(
                        'success',
                        needsSetup
                          ? `Password ${nextCfg.label} dibuat. Masuk sebagai "${trimmed}".`
                          : `Masuk sebagai "${trimmed}" (${nextCfg.label}).`
                      );
                    } catch {
                      setAuthError('Tidak dapat menghubungi server. Coba lagi.');
                    } finally {
                      setAuthSubmitting(false);
                    }
                  }}
                  className="flex flex-col flex-1 min-h-0"
                >
                  <div className="p-5 space-y-4 overflow-y-auto flex-1">
                    <div>
                      <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                        Nama Pelapor <span className="text-[#B91C1C]">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={80}
                        autoFocus={!reporterDraft}
                        value={reporterDraft}
                        onChange={(e) => setReporterDraft(e.target.value)}
                        placeholder="Contoh: Budi Santoso"
                        className="w-full h-11 px-3.5 text-sm bg-white border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#0F2419] mb-2">
                        Jabatan <span className="text-[#B91C1C]">*</span>
                      </label>
                      <div className="space-y-1.5">
                        {ROLE_OPTIONS.map((opt) => {
                          const selected = roleDraft === opt.id;
                          const unconfigured =
                            roleRequiresPassword(opt.id) &&
                            !loadingRoleStatus &&
                            roleStatus[opt.id]?.configured === false;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                setRoleDraft(opt.id);
                                setPasswordDraft('');
                                setConfirmPasswordDraft('');
                                setAuthError(null);
                              }}
                              className={`w-full text-left px-3.5 py-2.5 rounded-lg border transition-colors flex items-center justify-between gap-3 ${
                                selected
                                  ? 'bg-[#E6F4EA] border-[#15803D] text-[#0F2419]'
                                  : 'bg-white border-[#DCE5DF] text-[#0F2419] hover:bg-[#F5F8F6]'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <span className="text-xs font-bold text-[#0F2419] truncate">
                                  {opt.label}
                                </span>
                                {unconfigured && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] shrink-0">
                                    Belum ada password
                                  </span>
                                )}
                              </span>
                              <span
                                className={`w-4 h-4 rounded-full border shrink-0 flex items-center justify-center ${
                                  selected
                                    ? 'border-[#15803D] bg-[#15803D]'
                                    : 'border-[#CBD5E1]'
                                }`}
                              >
                                {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {draftNeedsPassword && !isSameAuthenticatedRole && (
                      <div className="space-y-3 pt-1">
                        <div>
                          <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                            {needsSetup ? 'Buat Password Awal (min. 6 karakter)' : 'Password'}{' '}
                            <span className="text-[#B91C1C]">*</span>
                          </label>
                          <div className="relative">
                            <input
                              type={showLoginPassword ? 'text' : 'password'}
                              required
                              minLength={needsSetup ? 6 : 1}
                              maxLength={64}
                              autoFocus={Boolean(reporterDraft)}
                              autoComplete={needsSetup ? 'new-password' : 'current-password'}
                              value={passwordDraft}
                              onChange={(e) => setPasswordDraft(e.target.value)}
                              placeholder={
                                loadingRoleStatus
                                  ? 'Memeriksa akun...'
                                  : needsSetup
                                    ? 'Minimal 6 karakter'
                                    : 'Masukkan password akun'
                              }
                              className="w-full h-11 pl-3.5 pr-10 text-sm bg-white border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                            />
                            <button
                              type="button"
                              onClick={() => setShowLoginPassword((v) => !v)}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#4D6659] hover:text-[#0F2419]"
                              aria-label={
                                showLoginPassword ? 'Sembunyikan password' : 'Lihat password'
                              }
                            >
                              {showLoginPassword ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        {needsSetup && (
                          <div>
                            <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
                              Konfirmasi Password <span className="text-[#B91C1C]">*</span>
                            </label>
                            <input
                              type={showLoginPassword ? 'text' : 'password'}
                              required
                              minLength={6}
                              maxLength={64}
                              autoComplete="new-password"
                              value={confirmPasswordDraft}
                              onChange={(e) => setConfirmPasswordDraft(e.target.value)}
                              placeholder="Ulangi password awal"
                              className="w-full h-11 px-3.5 text-sm bg-white border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {authError && (
                      <p className="text-xs text-[#B91C1C] bg-[#FEE2E2]/60 border border-[#B91C1C]/20 rounded-lg px-3 py-2">
                        {authError}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-t border-[#DCE5DF] bg-[#F5F8F6] shrink-0">
                    {isAuthenticated ? (
                      <div className="flex items-center gap-1">
                        {isPasswordRoleActive && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowReporterModal(false);
                              setShowChangePasswordModal(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-[#15803D] hover:bg-[#E6F4EA] rounded-lg transition-colors"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            Password
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleLogout}
                          className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2]/70 rounded-lg transition-colors"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          Keluar
                        </button>
                      </div>
                    ) : (
                      <span />
                    )}
                    <div className="flex items-center gap-2">
                      {isAuthenticated && (
                        <button
                          type="button"
                          onClick={() => setShowReporterModal(false)}
                          disabled={authSubmitting}
                          className="px-3.5 py-2 text-xs font-medium bg-white border border-[#DCE5DF] rounded-lg hover:bg-[#EDF3EF]"
                        >
                          Batal
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={authSubmitting || reporterDraft.trim().length < 2}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {authSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        {!draftNeedsPassword
                          ? isAuthenticated
                            ? 'Simpan Perubahan'
                            : 'Simpan & Mulai'
                          : isSameAuthenticatedRole
                            ? 'Simpan Nama'
                            : needsSetup
                              ? 'Buat & Masuk'
                              : 'Masuk'}
                      </button>
                    </div>
                  </div>
                </form>
              );
            })()}
          </div>
        </div>
      )}

      {/* Modal Ganti Password Akun Aktif */}
      {showChangePasswordModal && isAuthenticated && activeRole && authToken && (
        <ChangePasswordModal
          roleLabel={activeRole.label}
          authToken={authToken}
          onClose={() => setShowChangePasswordModal(false)}
          onSessionExpired={handleSessionExpired}
          onSuccess={() => {
            notify('success', `Password akun ${activeRole.label} berhasil diganti.`);
          }}
        />
      )}
    </div>
  );
}
