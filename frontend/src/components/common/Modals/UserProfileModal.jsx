import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Lock,
  Power,
  Copy,
  CheckCircle,
  ShieldCheck,
  UserIcon,
  Doc,
  Layers,
  Box,
  Truck,
  Clock,
  Eye,
  EyeOff,
} from '../../MomentumIcons';
import { changeUserPassword } from '../../../services/api';
import { validatePasswordPolicy } from '../../../utils/formatters';

function decodeJwtPayloadUtf8(token) {
  const b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
  const binStr = atob(b64 + pad);
  const bytes = Uint8Array.from(binStr, (ch) => ch.charCodeAt(0));
  return JSON.parse(new TextDecoder('utf-8').decode(bytes));
}

function getInitials(name) {
  const clean = String(name || 'U').trim();
  if (!clean) return 'U';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function getRoleDisplayName(role) {
  const code = String(role || '').replace(/^ROLE_/, '').toUpperCase();
  switch (code) {
    case 'ADMIN':
      return 'Quản trị hệ thống';
    case 'PRODUCER':
    case 'FARM_MANAGER':
      return 'Nông trại sản xuất';
    case 'LOGISTICS_DRIVER':
      return 'Tài xế xe lạnh';
    case 'QC_INSPECTOR':
      return 'Kiểm định viên KCS';
    case 'SHELF_OPERATOR':
    case 'SHELF_STAFF':
      return 'Quản lý kệ hàng';
    case 'CASHIER':
    case 'POS_CASHIER':
      return 'Thu ngân quầy POS';
    case 'CONSUMER':
      return 'Khách hàng tiêu dùng';
    default:
      return 'Thành viên hệ thống';
  }
}

export default function UserProfileModal({
  showUserProfileModal,
  setShowUserProfileModal,
  currentUser,
  handleLogout,
}) {
  const [showPwdForm, setShowPwdForm] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showPwdChars, setShowPwdChars] = useState(false);
  const [pwdStatus, setPwdStatus] = useState({ type: '', text: '' });
  const [pwdSubmitting, setPwdSubmitting] = useState(false);
  const [copiedUsername, setCopiedUsername] = useState(false);

  useEffect(() => {
    if (!showUserProfileModal) {
      setShowPwdForm(false);
      setOldPassword('');
      setNewPassword('');
      setConfirmPwd('');
      setShowPwdChars(false);
      setPwdStatus({ type: '', text: '' });
      setCopiedUsername(false);
      return;
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setShowUserProfileModal(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [showUserProfileModal, setShowUserProfileModal]);

  if (!showUserProfileModal || typeof document === 'undefined') return null;

  let authStatusText = 'Chưa có phiên JWT';
  let authValid = false;
  try {
    const token = localStorage.getItem('smartchain_jwt_token');
    if (token && token.split('.').length === 3) {
      const payload = decodeJwtPayloadUtf8(token);
      if (payload?.exp) {
        const expMs = payload.exp * 1000;
        if (expMs > Date.now()) {
          authValid = true;
          const minsLeft = Math.max(1, Math.round((expMs - Date.now()) / 60000));
          authStatusText = `JWT hợp lệ (còn ${minsLeft >= 60 ? `${Math.round(minsLeft / 60)} giờ` : `${minsLeft} phút`})`;
        } else {
          authStatusText = 'JWT đã hết hạn — cần đăng nhập lại';
        }
      } else {
        authValid = true;
        authStatusText = 'JWT hợp lệ';
      }
    }
  } catch {
    authStatusText = 'Token JWT không hợp lệ';
  }

  const handleCopyUsername = async () => {
    const uname = currentUser?.username || '';
    if (!uname) return;
    try {
      await navigator.clipboard.writeText(uname);
      setCopiedUsername(true);
      setTimeout(() => setCopiedUsername(false), 1800);
    } catch {

    }
  };

  const handleChangePasswordSubmit = async (e) => {
    e.preventDefault();
    setPwdStatus({ type: '', text: '' });
    if (!oldPassword) {
      setPwdStatus({ type: 'error', text: 'Vui lòng nhập mật khẩu hiện tại.' });
      return;
    }
    const pwdCheck = validatePasswordPolicy(newPassword);
    if (!pwdCheck.valid) {
      setPwdStatus({ type: 'error', text: pwdCheck.message });
      return;
    }
    if (newPassword !== confirmPwd) {
      setPwdStatus({ type: 'error', text: 'Xác nhận mật khẩu mới không khớp.' });
      return;
    }
    setPwdSubmitting(true);
    try {
      const res = await changeUserPassword({ oldPassword, newPassword });
      setPwdStatus({ type: 'success', text: res?.message || 'Đổi mật khẩu thành công!' });
      setOldPassword('');
      setNewPassword('');
      setConfirmPwd('');
    } catch (err) {
      setPwdStatus({
        type: 'error',
        text: err?.response?.data?.message || err?.message || 'Đổi mật khẩu thất bại.',
      });
    } finally {
      setPwdSubmitting(false);
    }
  };

  const displayName = currentUser?.fullName || currentUser?.username || 'Người dùng';
  const roleCode = String(currentUser?.role || '').replace(/^ROLE_/, '') || 'MEMBER';

  return createPortal(
    <div
      className="fixed inset-0 z-[9995] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm animate-[fadeIn_160ms_ease-out]"
      onClick={() => setShowUserProfileModal(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[440px] max-h-[90vh] overflow-y-auto rounded-2xl border border-black/[0.08] bg-white p-6 shadow-[0_24px_64px_rgba(26,20,14,0.26)] dark:border-orange-500/20 dark:bg-[#1C140F]"
      >

        <div className="relative flex items-start gap-4 pr-7">
          <div className="flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#F95716] to-[#C83C06] text-2xl font-semibold tracking-tight text-white shadow-[0_10px_24px_rgba(249,87,22,0.28)] ring-4 ring-[#F95716]/12">
            {getInitials(displayName)}
          </div>

          <div className="min-w-0 flex-1 pt-0.5">
            <h3 className="truncate text-lg font-semibold tracking-tight text-[#1A1A1A] dark:text-[#F5F5F5]">
              {displayName}
            </h3>

            <div className="mt-2 space-y-1.5 text-xs text-neutral-500 dark:text-neutral-400">
              <div className="flex items-center gap-2">
                <ShieldCheck size={14} className="shrink-0 text-[#F95716]" />
                <span className="truncate font-semibold text-neutral-600 dark:text-neutral-300">
                  {getRoleDisplayName(roleCode)}
                </span>
              </div>

              <button
                type="button"
                onClick={handleCopyUsername}
                className="flex items-center gap-2 text-left transition-colors hover:text-[#F95716] cursor-pointer"
                title="Sao chép tên đăng nhập"
              >
                {copiedUsername ? (
                  <CheckCircle size={14} className="shrink-0 text-[#F95716]" />
                ) : (
                  <Copy size={14} className="shrink-0 text-neutral-400" />
                )}
                <span className="font-medium">
                  {copiedUsername ? 'Đã sao chép tên đăng nhập' : `Tài khoản: @${currentUser?.username || '—'}`}
                </span>
              </button>

              <div className="flex items-center gap-2">
                <Clock size={14} className="shrink-0 text-neutral-400" />
                <span className={`font-medium ${authValid ? 'text-neutral-600 dark:text-neutral-300' : 'text-red-500'}`}>
                  {authStatusText}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowUserProfileModal(false)}
            aria-label="Đóng hồ sơ"
            className="absolute right-0 top-0 flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-black/[0.05] hover:text-[#1A1A1A] dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              setShowPwdForm((prev) => !prev);
              setPwdStatus({ type: '', text: '' });
            }}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#F95716] to-[#DC460A] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-all hover:brightness-105 active:scale-[0.98] cursor-pointer"
          >
            <Lock size={14} />
            <span>{showPwdForm ? 'Đóng đổi mật khẩu' : 'Đổi mật khẩu'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowUserProfileModal(false);
              handleLogout();
            }}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#241C17] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-all hover:bg-[#342821] active:scale-[0.98] dark:bg-white/10 dark:hover:bg-white/15 cursor-pointer"
          >
            <Power size={14} />
            <span>Đăng xuất</span>
          </button>
        </div>

        {showPwdForm && (
          <form
            onSubmit={handleChangePasswordSubmit}
            className="mt-4 space-y-2.5 rounded-xl border border-[#F95716]/20 bg-[#FFF7F3] p-4 text-xs dark:border-orange-500/20 dark:bg-[#241A14]"
          >
            <div className="flex items-center justify-between pb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#F95716]">
                Cập nhật mật khẩu cá nhân
              </span>
              <button
                type="button"
                onClick={() => setShowPwdChars((prev) => !prev)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-neutral-500 hover:text-[#F95716] cursor-pointer"
              >
                {showPwdChars ? <EyeOff size={13} /> : <Eye size={13} />}
                <span>{showPwdChars ? 'Ẩn' : 'Hiện'}</span>
              </button>
            </div>

            {pwdStatus.text && (
              <div
                className={`rounded-lg px-3 py-2 text-[11.5px] font-semibold ${
                  pwdStatus.type === 'success'
                    ? 'bg-white text-emerald-600 border border-emerald-500/20 dark:bg-[#1C140F] dark:text-emerald-400'
                    : 'bg-white text-red-500 border border-red-500/20 dark:bg-[#1C140F]'
                }`}
              >
                {pwdStatus.text}
              </div>
            )}

            <input
              type={showPwdChars ? 'text' : 'password'}
              required
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
              placeholder="Mật khẩu hiện tại..."
              className="w-full rounded-lg border border-black/10 bg-white px-3 py-2.5 text-xs text-[#1A1A1A] focus:border-[#F95716] focus:outline-none dark:border-white/10 dark:bg-[#1C140F] dark:text-[#F5F5F5]"
            />
            <input
              type={showPwdChars ? 'text' : 'password'}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Mật khẩu mới (trên 8 ký tự)..."
              className="w-full rounded-lg border border-black/10 bg-white px-3 py-2.5 text-xs text-[#1A1A1A] focus:border-[#F95716] focus:outline-none dark:border-white/10 dark:bg-[#1C140F] dark:text-[#F5F5F5]"
            />
            {(() => {
              const { checks } = validatePasswordPolicy(newPassword);
              const rules = [
                { ok: checks.minLen, label: 'Trên 8 ký tự' },
                { ok: checks.hasUpper, label: '1 chữ in hoa' },
                { ok: checks.hasDigit, label: '1 chữ số' },
                { ok: checks.hasSpecial, label: '1 ký tự đặc biệt' },
              ];
              return (
                <div className="flex flex-wrap gap-1.5 text-[10.5px]">
                  {rules.map((r) => (
                    <span
                      key={r.label}
                      className={`px-2 py-0.5 rounded font-semibold ${
                        r.ok
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-neutral-200/70 dark:bg-white/10 text-neutral-500 dark:text-neutral-400'
                      }`}
                    >
                      {r.label}
                    </span>
                  ))}
                </div>
              );
            })()}
            <input
              type={showPwdChars ? 'text' : 'password'}
              required
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
              placeholder="Xác nhận mật khẩu mới..."
              className="w-full rounded-lg border border-black/10 bg-white px-3 py-2.5 text-xs text-[#1A1A1A] focus:border-[#F95716] focus:outline-none dark:border-white/10 dark:bg-[#1C140F] dark:text-[#F5F5F5]"
            />
            <button
              type="submit"
              disabled={pwdSubmitting}
              className="w-full rounded-lg bg-gradient-to-r from-[#F95716] to-[#DC460A] py-2.5 font-bold text-white shadow-sm hover:brightness-105 disabled:opacity-50 cursor-pointer"
            >
              {pwdSubmitting ? 'Đang cập nhật...' : 'Xác nhận đổi mật khẩu'}
            </button>
          </form>
        )}

        <div className="mt-4 rounded-xl border border-black/[0.04] bg-[#F7F6F4] p-4 dark:border-white/[0.06] dark:bg-[#251C16]">
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-[136px_1fr] items-center gap-3">
              <span className="inline-flex items-center gap-2 font-medium text-neutral-500 dark:text-neutral-400">
                <UserIcon size={14} className="shrink-0 text-neutral-400" />
                <span>Đăng nhập:</span>
              </span>
              <span className="tabular-nums font-bold text-[#1A1A1A] dark:text-[#F5F5F5] truncate">
                {currentUser?.username || '—'}
              </span>
            </div>

            <div className="grid grid-cols-[136px_1fr] items-center gap-3">
              <span className="inline-flex items-center gap-2 font-medium text-neutral-500 dark:text-neutral-400">
                <Doc size={14} className="shrink-0 text-neutral-400" />
                <span>Điện thoại:</span>
              </span>
              <span className="tabular-nums font-semibold text-[#1A1A1A] dark:text-[#F5F5F5]">
                {currentUser?.phone || 'Chưa cập nhật'}
              </span>
            </div>

            <div className="grid grid-cols-[136px_1fr] items-center gap-3">
              <span className="inline-flex items-center gap-2 font-medium text-neutral-500 dark:text-neutral-400">
                <ShieldCheck size={14} className="shrink-0 text-neutral-400" />
                <span>Số CCCD:</span>
              </span>
              <span className="tabular-nums font-semibold text-[#1A1A1A] dark:text-[#F5F5F5]">
                {currentUser?.identityCard || 'Chưa cập nhật'}
              </span>
            </div>

            <div className="grid grid-cols-[136px_1fr] items-center gap-3">
              <span className="inline-flex items-center gap-2 font-medium text-neutral-500 dark:text-neutral-400">
                <Clock size={14} className="shrink-0 text-neutral-400" />
                <span>Xác thực:</span>
              </span>
              <span
                className={`inline-flex items-center gap-1.5 font-semibold ${
                  authValid ? 'text-[#1A1A1A] dark:text-[#F5F5F5]' : 'text-red-500'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${authValid ? 'bg-[#F95716]' : 'bg-red-500'}`} />
                <span>{authValid ? 'Đang hoạt động' : 'Hết hạn phiên'}</span>
              </span>
            </div>
          </div>
        </div>

        <div className="mt-3 rounded-xl border border-black/[0.04] bg-[#F7F6F4] p-4 dark:border-white/[0.06] dark:bg-[#251C16]">
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-[136px_1fr] items-center gap-3">
              <span className="inline-flex items-center gap-2 font-medium text-neutral-500 dark:text-neutral-400">
                <Layers size={14} className="shrink-0 text-neutral-400" />
                <span>Hệ thống:</span>
              </span>
              <span className="font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                KryosBC Cold-Chain
              </span>
            </div>

            <div className="grid grid-cols-[136px_1fr] items-center gap-3">
              <span className="inline-flex items-center gap-2 font-medium text-neutral-500 dark:text-neutral-400">
                <Box size={14} className="shrink-0 text-neutral-400" />
                <span>Vai trò:</span>
              </span>
              <span className="tabular-nums font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                {roleCode}
              </span>
            </div>

            <div className="grid grid-cols-[136px_1fr] items-center gap-3">
              <span className="inline-flex items-center gap-2 font-medium text-neutral-500 dark:text-neutral-400">
                <UserIcon size={14} className="shrink-0 text-neutral-400" />
                <span>Phòng ban:</span>
              </span>
              <span className="font-semibold text-[#1A1A1A] dark:text-[#F5F5F5]">
                {currentUser?.department || '—'}
              </span>
            </div>

            <div className="grid grid-cols-[136px_1fr] items-center gap-3">
              <span className="inline-flex items-center gap-2 font-medium text-neutral-500 dark:text-neutral-400">
                <Truck size={14} className="shrink-0 text-neutral-400" />
                <span>Đơn vị / Xe:</span>
              </span>
              <span className="font-bold text-[#F95716]">
                {currentUser?.assignedEntity || 'Trung tâm hệ thống'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

