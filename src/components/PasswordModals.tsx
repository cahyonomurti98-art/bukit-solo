import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { UserRole } from '../types';

export interface ChangePasswordModalProps {
  roleLabel: string;
  authToken: string;
  onClose: () => void;
  onSuccess: () => void;
  onSessionExpired: () => void;
}

export function ChangePasswordModal({
  roleLabel,
  authToken,
  onClose,
  onSuccess,
  onSessionExpired,
}: ChangePasswordModalProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!currentPassword.trim()) {
      setError('Password lama wajib diisi.');
      return;
    }
    if (newPassword.trim().length < 6) {
      setError('Password baru minimal 6 karakter.');
      return;
    }
    if (newPassword.trim() !== confirmPassword.trim()) {
      setError('Konfirmasi password baru tidak sama.');
      return;
    }
    if (newPassword.trim() === currentPassword.trim()) {
      setError('Password baru tidak boleh sama dengan password lama.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          currentPassword: currentPassword.trim(),
          newPassword: newPassword.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.status === 401 && json.error?.includes('Sesi')) {
        onSessionExpired();
        return;
      }
      if (!res.ok || !json.ok) {
        setError(json.error || 'Gagal mengganti password.');
        return;
      }
      onSuccess();
      onClose();
    } catch {
      setError('Tidak dapat terhubung ke server.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F2419]/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Ganti Password"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white w-full max-w-sm rounded-xl border border-[#DCE5DF] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#DCE5DF] bg-[#F5F8F6] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#E6F4EA] text-[#15803D] flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#0F2419]">Ganti Password</h3>
              <p className="text-[11px] text-[#4D6659]">Akun {roleLabel}</p>
            </div>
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
              Password Lama <span className="text-[#B91C1C]">*</span>
            </label>
            <div className="relative">
              <input
                type={showCurrent ? 'text' : 'password'}
                required
                autoFocus
                maxLength={64}
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Masukkan password saat ini"
                className="w-full h-10 pl-3 pr-10 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#4D6659] hover:text-[#0F2419]"
                aria-label={showCurrent ? 'Sembunyikan password' : 'Lihat password'}
              >
                {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
              Password Baru (min. 6 karakter) <span className="text-[#B91C1C]">*</span>
            </label>
            <div className="relative">
              <input
                type={showNew ? 'text' : 'password'}
                required
                minLength={6}
                maxLength={64}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full h-10 pl-3 pr-10 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#4D6659] hover:text-[#0F2419]"
                aria-label={showNew ? 'Sembunyikan password' : 'Lihat password'}
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
              Konfirmasi Password Baru <span className="text-[#B91C1C]">*</span>
            </label>
            <input
              type={showNew ? 'text' : 'password'}
              required
              minLength={6}
              maxLength={64}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Ulangi password baru"
              className="w-full h-10 px-3 text-sm border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
            />
          </div>

          {error && (
            <p className="text-xs text-[#B91C1C] bg-[#FEE2E2]/60 border border-[#B91C1C]/20 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-[#DCE5DF] bg-[#F5F8F6]">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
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
            Simpan Password
          </button>
        </div>
      </form>
    </div>
  );
}

interface AdminPasswordRow {
  role: UserRole;
  label: string;
  configured: boolean;
  password: string | null;
  locked: boolean;
  updatedBy: string;
  updatedAt: string;
}

function formatIsoId(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function PasswordManagerView({
  authToken,
  onNotify,
  onSessionExpired,
}: {
  authToken: string;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  onSessionExpired: () => void;
}) {
  const [accounts, setAccounts] = useState<AdminPasswordRow[]>([]);
  const [vaultKeyConfigured, setVaultKeyConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [copiedRole, setCopiedRole] = useState<string | null>(null);
  const [editingAccount, setEditingAccount] = useState<AdminPasswordRow | null>(null);

  const loadPasswords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/admin/passwords', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        vaultKeyConfigured?: boolean;
        accounts?: AdminPasswordRow[];
        error?: string;
      };
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      if (!res.ok || !json.ok || !Array.isArray(json.accounts)) {
        setError(json.error || 'Gagal memuat daftar password akun.');
        return;
      }
      setAccounts(json.accounts);
      setVaultKeyConfigured(Boolean(json.vaultKeyConfigured));
    } catch {
      setError('Tidak dapat menghubungi server.');
    } finally {
      setLoading(false);
    }
  }, [authToken, onSessionExpired]);

  useEffect(() => {
    void loadPasswords();
  }, [loadPasswords]);

  const anyVisible = accounts.some((a) => a.password && revealed[a.role]);
  const toggleAllVisible = () => {
    if (anyVisible) {
      setRevealed({});
    } else {
      const next: Record<string, boolean> = {};
      accounts.forEach((a) => {
        if (a.password) next[a.role] = true;
      });
      setRevealed(next);
    }
  };

  const handleCopy = async (role: string, pwd: string) => {
    try {
      await navigator.clipboard.writeText(pwd);
      setCopiedRole(role);
      onNotify('success', 'Password berhasil disalin.');
      window.setTimeout(() => setCopiedRole((cur) => (cur === role ? null : cur)), 2000);
    } catch {
      onNotify('error', 'Gagal menyalin password.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F2419]">Password Akun</h1>
          <p className="text-sm text-[#4D6659] mt-1">
            Khusus Kepala Gudang · Lihat, atur, atau reset password akun Admin &amp; Kepala Gudang.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={toggleAllVisible}
            disabled={loading || !accounts.some((a) => Boolean(a.password))}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F2419] bg-white border border-[#DCE5DF] hover:bg-[#EDF3EF] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            {anyVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {anyVisible ? 'Sembunyikan Semua' : 'Lihat Semua'}
          </button>
          <button
            type="button"
            onClick={() => void loadPasswords()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F2419] bg-white border border-[#DCE5DF] hover:bg-[#EDF3EF] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Muat Ulang
          </button>
        </div>
      </div>

      {!loading && !vaultKeyConfigured && (
        <div className="bg-[#FEF3C7]/70 border border-[#B45309]/30 rounded-xl px-4 py-3 text-xs text-[#92400E] flex items-start gap-2.5">
          <Lock className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Agar seluruh password tetap dapat dilihat meski server di-restart, tambahkan{' '}
            <strong className="font-mono">ACCOUNT_VAULT_KEY</strong> pada pengaturan Secrets. Login
            dan reset password tetap berjalan normal.
          </span>
        </div>
      )}

      {error && (
        <div className="bg-[#FEE2E2]/70 border border-[#B91C1C]/25 rounded-xl px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      <section className="bg-white border border-[#DCE5DF] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE5DF] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#15803D]" />
            <h2 className="text-base font-bold text-[#0F2419]">
              Daftar Akun Berpassword ({accounts.length || 2})
            </h2>
          </div>
          <span className="text-xs text-[#4D6659] font-mono tabular-nums">
            {accounts.filter((a) => a.configured).length}/{accounts.length || 2} aktif
          </span>
        </div>

        {loading && accounts.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-[#4D6659] flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#15803D]" />
            Memuat daftar password...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DCE5DF] bg-[#F5F8F6] text-[11px] font-semibold uppercase tracking-wide text-[#4D6659]">
                  <th className="py-2.5 px-4">Jabatan</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Password</th>
                  <th className="py-2.5 px-4">Diubah Oleh</th>
                  <th className="py-2.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE5DF] text-sm">
                {accounts.map((acc) => {
                  const isShown = Boolean(revealed[acc.role]);
                  return (
                    <tr key={acc.role} className="hover:bg-[#F5F8F6]/70">
                      <td className="py-3.5 px-4 font-semibold text-[#0F2419] whitespace-nowrap">
                        {acc.label}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {acc.configured ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-[#E6F4EA] text-[#15803D]">
                            Aktif
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-[#FEF3C7] text-[#92400E]">
                            Belum Diatur
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {!acc.configured ? (
                          <span className="text-xs text-[#4D6659]">—</span>
                        ) : acc.locked || !acc.password ? (
                          <span className="text-xs text-[#92400E]">
                            Terkunci (klik Reset untuk atur ulang)
                          </span>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="font-mono text-xs sm:text-sm font-semibold text-[#0F2419] bg-[#F5F8F6] border border-[#DCE5DF] px-2.5 py-1 rounded">
                              {isShown ? acc.password : '••••••••'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setRevealed((prev) => ({ ...prev, [acc.role]: !prev[acc.role] }))
                              }
                              className="p-1.5 text-[#4D6659] hover:text-[#0F2419] hover:bg-[#EDF3EF] rounded-md"
                              title={isShown ? 'Sembunyikan' : 'Lihat password'}
                              aria-label={isShown ? 'Sembunyikan password' : 'Lihat password'}
                            >
                              {isShown ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCopy(acc.role, acc.password as string)}
                              className="p-1.5 text-[#4D6659] hover:text-[#15803D] hover:bg-[#EDF3EF] rounded-md"
                              title="Salin password"
                              aria-label="Salin password"
                            >
                              {copiedRole === acc.role ? (
                                <Check className="w-3.5 h-3.5 text-[#15803D]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#4D6659] whitespace-nowrap">
                        {acc.configured ? (
                          <div>
                            <div className="text-[#0F2419] font-medium">{acc.updatedBy || '—'}</div>
                            <div className="text-[11px] font-mono tabular-nums">
                              {formatIsoId(acc.updatedAt)}
                            </div>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setEditingAccount(acc)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#15803D] bg-[#E6F4EA] hover:bg-[#DCFCE7] rounded-lg transition-colors"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          {acc.configured ? 'Reset / Ganti' : 'Atur Password'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editingAccount && (
        <AdminSetPasswordModal
          account={editingAccount}
          authToken={authToken}
          onClose={() => setEditingAccount(null)}
          onSessionExpired={onSessionExpired}
          onSuccess={() => {
            onNotify('success', `Password akun ${editingAccount.label} berhasil diperbarui.`);
            setRevealed((prev) => ({ ...prev, [editingAccount.role]: true }));
            void loadPasswords();
          }}
        />
      )}
    </div>
  );
}

function AdminSetPasswordModal({
  account,
  authToken,
  onClose,
  onSuccess,
  onSessionExpired,
}: {
  account: AdminPasswordRow;
  authToken: string;
  onClose: () => void;
  onSuccess: () => void;
  onSessionExpired: () => void;
}) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.trim().length < 6) {
      setError('Password minimal 6 karakter.');
      return;
    }
    if (newPassword.trim() !== confirmPassword.trim()) {
      setError('Konfirmasi password tidak sama.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/auth/admin/set-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          targetRole: account.role,
          newPassword: newPassword.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      if (!res.ok || !json.ok) {
        setError(json.error || 'Gagal menyimpan password.');
        return;
      }
      onSuccess();
      onClose();
    } catch {
      setError('Tidak dapat menghubungi server.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F2419]/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Atur Password ${account.label}`}
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white w-full max-w-sm rounded-xl border border-[#DCE5DF] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#DCE5DF] bg-[#F5F8F6] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#0F2419]">
              {account.configured ? 'Reset / Ganti Password' : 'Atur Password Awal'}
            </h3>
            <p className="text-[11px] text-[#4D6659]">Akun {account.label}</p>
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
              Password Baru (min. 6 karakter) <span className="text-[#B91C1C]">*</span>
            </label>
            <div className="relative">
              <input
                type={showPwd ? 'text' : 'password'}
                required
                autoFocus
                minLength={6}
                maxLength={64}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full h-10 pl-3 pr-10 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
              />
              <button
                type="button"
                onClick={() => setShowPwd((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#4D6659] hover:text-[#0F2419]"
                aria-label={showPwd ? 'Sembunyikan' : 'Tampilkan'}
              >
                {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F2419] mb-1.5">
              Konfirmasi Password <span className="text-[#B91C1C]">*</span>
            </label>
            <input
              type={showPwd ? 'text' : 'password'}
              required
              minLength={6}
              maxLength={64}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Ulangi password baru"
              className="w-full h-10 px-3 text-sm font-mono border border-[#DCE5DF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#15803D]/25 focus:border-[#15803D]"
            />
          </div>
          {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-[#DCE5DF] bg-[#F5F8F6]">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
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
