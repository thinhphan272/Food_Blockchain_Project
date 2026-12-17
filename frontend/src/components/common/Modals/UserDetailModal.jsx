import React, { useState, useEffect } from 'react';
import { Trash2, Lock, Unlock, AlertTriangle, Eye, EyeOff, Copy } from '../../MomentumIcons';
import { formatRoleVi, validatePasswordPolicy } from '../../../utils/formatters';

function formatRole(role) {
  const r = (typeof role === 'object' ? role?.roleName : role) || 'LOGISTICS_DRIVER';
  return String(r).replace(/^ROLE_/, '');
}

export default function UserDetailModal({
  selectedUserDetail,
  setSelectedUserDetail,
  handleToggleStatus,
  handleDeleteEnterpriseUser,
  handleSaveUserDetail,
  handleResetUserPassword,
  currentUser = null,
}) {
  const [submitting, setSubmitting] = useState(false);
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [resetPwdInput, setResetPwdInput] = useState('');
  const [resettingPwd, setResettingPwd] = useState(false);
  const [resetFeedback, setResetFeedback] = useState({ type: '', text: '' });
  const [copiedPwd, setCopiedPwd] = useState(false);

  useEffect(() => {
    setShowCurrentPwd(false);
    setShowNewPwd(false);
    setResetPwdInput('');
    setResetFeedback({ type: '', text: '' });
    setCopiedPwd(false);
  }, [selectedUserDetail?.userId]);

  useEffect(() => {
    if (!selectedUserDetail) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) setSelectedUserDetail(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [selectedUserDetail, setSelectedUserDetail, submitting]);

  if (!selectedUserDetail) return null;

  const targetUname = String(selectedUserDetail.username || '').toLowerCase();
  const isProtectedAccount = targetUname === 'admin'
    || (currentUser?.username && targetUname === String(currentUser.username).toLowerCase());

  const onFormSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await handleSaveUserDetail(e);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-orange-950/5 bg-white p-7 shadow-2xl dark:border-orange-500/10 dark:bg-[#1C140F]">
        <div className="flex items-center justify-between pb-4 border-b border-orange-950/10 dark:border-orange-500/10">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#F95716] text-white font-semibold text-base">
              {(selectedUserDetail.fullName || selectedUserDetail.username || 'U').slice(0, 1)}
            </span>
            <div>
              <h3 className="text-base font-semibold text-[#1A1A1A] dark:text-[#F5F5F5]">
                Chi tiết tài khoản #{selectedUserDetail.userId || selectedUserDetail.id || selectedUserDetail.username}
              </h3>
              <span className="inline-block px-2.5 py-0.5 rounded-lg text-[10.5px] font-bold bg-[#F95716]/10 text-[#F95716]">
                {formatRoleVi(formatRole(selectedUserDetail.role?.roleName || selectedUserDetail.role))}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedUserDetail(null)}
            className="text-neutral-400 hover:text-[#1A1A1A] dark:hover:text-white p-1 text-xl leading-none"
          >
            &times;
          </button>
        </div>

        <form onSubmit={onFormSubmit} className="mt-5 space-y-3.5 text-xs">
          <div>
            <label className="text-neutral-400 font-bold block mb-1">Tên đăng nhập (Bất biến)</label>
            <input
              type="text"
              disabled
              value={selectedUserDetail.username}
              className="w-full rounded-lg border border-orange-950/10 bg-neutral-100 p-2.5 tabular-nums text-xs dark:border-orange-500/10 dark:bg-neutral-800"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-neutral-400 font-bold block mb-1">Họ và tên</label>
              <input
                type="text"
                value={selectedUserDetail.fullName || ''}
                onChange={(e) => setSelectedUserDetail({ ...selectedUserDetail, fullName: e.target.value })}
                className="w-full rounded-lg border border-orange-950/10 bg-orange-950/[0.02] p-2.5 text-xs focus:border-[#F95716] dark:border-orange-500/10 dark:bg-white/[0.02]"
              />
            </div>
            <div>
              <label className="text-neutral-400 font-bold block mb-1">Số điện thoại</label>
              <input
                type="text"
                value={selectedUserDetail.phone || ''}
                onChange={(e) => setSelectedUserDetail({ ...selectedUserDetail, phone: e.target.value })}
                className="w-full rounded-lg border border-orange-950/10 bg-orange-950/[0.02] p-2.5 text-xs focus:border-[#F95716] dark:border-orange-500/10 dark:bg-white/[0.02]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-neutral-400 font-bold block mb-1">Phòng ban / Đơn vị</label>
              <input
                type="text"
                value={selectedUserDetail.department || ''}
                onChange={(e) => setSelectedUserDetail({ ...selectedUserDetail, department: e.target.value })}
                className="w-full rounded-lg border border-orange-950/10 bg-orange-950/[0.02] p-2.5 text-xs focus:border-[#F95716] dark:border-orange-500/10 dark:bg-white/[0.02]"
              />
            </div>
            <div>
              <label className="text-neutral-400 font-bold block mb-1">Căn cước / CCCD</label>
              <input
                type="text"
                value={selectedUserDetail.identityCard || ''}
                onChange={(e) => setSelectedUserDetail({ ...selectedUserDetail, identityCard: e.target.value })}
                className="w-full rounded-lg border border-orange-950/10 bg-orange-950/[0.02] p-2.5 text-xs focus:border-[#F95716] dark:border-orange-500/10 dark:bg-white/[0.02]"
              />
            </div>
          </div>

          <div>
            <label className="text-neutral-400 font-bold block mb-1">Đơn vị / Phương tiện phụ trách</label>
            <input
              type="text"
              value={selectedUserDetail.assignedEntity || ''}
              onChange={(e) => setSelectedUserDetail({ ...selectedUserDetail, assignedEntity: e.target.value })}
              className="w-full rounded-lg border border-orange-950/10 bg-orange-950/[0.02] p-2.5 text-xs focus:border-[#F95716] dark:border-orange-500/10 dark:bg-white/[0.02]"
            />
          </div>

          {(Number(selectedUserDetail.violationCount || 0) > 0 || (Array.isArray(selectedUserDetail.violations) && selectedUserDetail.violations.length > 0)) && (
            <div className="p-3.5 rounded-lg border border-red-500/30 bg-red-500/10 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-red-600 dark:text-red-400">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle size={14} />
                  <span>Lịch sử vi phạm mở cửa thùng xe ({selectedUserDetail.violationCount || selectedUserDetail.violations?.length || 0} lần)</span>
                </span>
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {(selectedUserDetail.violations || []).map((v, vIdx) => (
                  <div key={vIdx} className="text-[11px] bg-white/80 dark:bg-black/25 rounded-md px-2.5 py-1.5 border border-red-500/20 text-neutral-700 dark:text-neutral-200">
                    <div className="flex items-center justify-between font-semibold">
                      <span className="text-red-600 dark:text-red-400">{v.batchCode || 'Lô hàng'}</span>
                      <span className="text-[10px] text-neutral-500 tabular-nums">
                        {v.timestamp ? new Date(v.timestamp).toLocaleString('vi-VN') : ''}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                      {v.reason || 'Mở cửa thùng xe không có phê duyệt của Quản trị viên'}
                      {v.temperatureC != null ? ` • Nhiệt độ: ${v.temperatureC}°C` : ''}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="p-3.5 rounded-lg border border-orange-950/10 dark:border-orange-500/20 bg-orange-950/[0.02] dark:bg-white/[0.02] space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#F95716]">
              Thông tin mật khẩu &amp; cấp lại mật khẩu
            </div>

            <div>
              <label className="text-neutral-400 font-bold block mb-1">Mật khẩu hiện tại của tài khoản</label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    type={showCurrentPwd ? 'text' : 'password'}
                    readOnly
                    value={selectedUserDetail.visiblePassword || ''}
                    placeholder="Chưa lưu bản rõ — hãy cấp lại mật khẩu mới bên dưới"
                    className="w-full rounded-lg border border-orange-950/10 bg-white dark:bg-[#140E0A] p-2.5 pr-9 text-xs tabular-nums text-[#1A1A1A] dark:text-[#F5F5F5] focus:outline-none dark:border-orange-500/15"
                  />
                  {selectedUserDetail.visiblePassword && (
                    <button
                      type="button"
                      onClick={() => setShowCurrentPwd((v) => !v)}
                      title={showCurrentPwd ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-[#F95716] cursor-pointer"
                    >
                      {showCurrentPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  )}
                </div>
                {selectedUserDetail.visiblePassword && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(selectedUserDetail.visiblePassword);
                        setCopiedPwd(true);
                        setTimeout(() => setCopiedPwd(false), 1800);
                      } catch {}
                    }}
                    className="px-3 py-2.5 rounded-lg border border-orange-950/10 dark:border-orange-500/20 bg-white dark:bg-[#140E0A] text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:text-[#F95716] inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Copy size={13} />
                    <span>{copiedPwd ? 'Đã chép' : 'Chép'}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-2 pt-1 border-t border-orange-950/10 dark:border-orange-500/10">
              <label className="text-neutral-400 font-bold block">Cấp lại mật khẩu mới (nếu người dùng quên)</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <input
                    type={showNewPwd ? 'text' : 'password'}
                    value={resetPwdInput}
                    onChange={(e) => {
                      setResetPwdInput(e.target.value);
                      if (resetFeedback.text) setResetFeedback({ type: '', text: '' });
                    }}
                    placeholder="Nhập mật khẩu mới..."
                    className="w-full rounded-lg border border-orange-950/10 bg-white dark:bg-[#140E0A] p-2.5 pr-9 text-xs tabular-nums text-[#1A1A1A] dark:text-[#F5F5F5] focus:border-[#F95716] focus:outline-none dark:border-orange-500/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPwd((v) => !v)}
                    title={showNewPwd ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-[#F95716] cursor-pointer"
                  >
                    {showNewPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                <button
                  type="button"
                  disabled={resettingPwd || !handleResetUserPassword}
                  onClick={async () => {
                    const pwdCheck = validatePasswordPolicy(resetPwdInput);
                    if (!pwdCheck.valid) {
                      setResetFeedback({ type: 'error', text: pwdCheck.message });
                      return;
                    }
                    setResettingPwd(true);
                    setResetFeedback({ type: '', text: '' });
                    try {
                      const res = await handleResetUserPassword(selectedUserDetail.userId, resetPwdInput);
                      setResetPwdInput('');
                      setResetFeedback({
                        type: 'success',
                        text: res?.message || 'Đã cấp lại mật khẩu mới thành công!',
                      });
                    } catch (err) {
                      setResetFeedback({
                        type: 'error',
                        text: err?.response?.data?.message || err?.message || 'Không thể cấp lại mật khẩu.',
                      });
                    } finally {
                      setResettingPwd(false);
                    }
                  }}
                  className="px-4 py-2.5 rounded-lg bg-[#1A1A1A] hover:bg-[#F95716] dark:bg-[#F95716] dark:hover:brightness-110 text-white text-xs font-bold transition-all disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {resettingPwd ? 'Đang cấp...' : 'Cấp lại mật khẩu'}
                </button>
              </div>
              {(() => {
                const { checks } = validatePasswordPolicy(resetPwdInput);
                const items = [
                  { ok: checks.minLen, label: 'Trên 8 ký tự' },
                  { ok: checks.hasUpper, label: '1 chữ in hoa' },
                  { ok: checks.hasDigit, label: '1 chữ số' },
                  { ok: checks.hasSpecial, label: '1 ký tự đặc biệt' },
                ];
                return (
                  <div className="flex flex-wrap gap-2 text-[10.5px]">
                    {items.map((it) => (
                      <span
                        key={it.label}
                        className={`px-2 py-0.5 rounded font-semibold ${
                          it.ok
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-neutral-200/70 dark:bg-white/10 text-neutral-500 dark:text-neutral-400'
                        }`}
                      >
                        {it.label}
                      </span>
                    ))}
                  </div>
                );
              })()}
              {resetFeedback.text && (
                <div
                  className={`text-[11px] font-semibold px-2.5 py-1.5 rounded ${
                    resetFeedback.type === 'success'
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'bg-red-500/10 text-red-500'
                  }`}
                >
                  {resetFeedback.text}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-neutral-400 font-bold">Trạng thái tài khoản:</span>
            <button
              type="button"
              disabled={isProtectedAccount || submitting}
              onClick={() => handleToggleStatus(selectedUserDetail)}
              title={isProtectedAccount ? 'Tài khoản hệ thống được bảo vệ' : selectedUserDetail.isActive ? 'Nhấn để khóa tài khoản' : 'Nhấn để mở khóa tài khoản'}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                selectedUserDetail.isActive
                  ? 'bg-emerald-500/10 text-emerald-600 hover:bg-red-500/10 hover:text-red-500 border border-emerald-500/20 hover:border-red-500/25'
                  : 'bg-red-500/10 text-red-500 hover:bg-emerald-500/10 hover:text-emerald-600 border border-red-500/20 hover:border-emerald-500/25'
              }`}
            >
              {isProtectedAccount ? (
                <>
                  <Lock size={13} />
                  <span>Active (Hệ thống)</span>
                </>
              ) : selectedUserDetail.isActive ? (
                <>
                  <Unlock size={13} />
                  <span>Active</span>
                </>
              ) : (
                <>
                  <Lock size={13} />
                  <span>Blocked</span>
                </>
              )}
            </button>
          </div>

          <div className="mt-6 pt-4 border-t border-orange-950/10 dark:border-orange-500/10 flex gap-3">
            {!isProtectedAccount && (
              <button
                type="button"
                disabled={submitting}
                onClick={async () => {
                  if (submitting) return;
                  setSubmitting(true);
                  try {
                    await handleDeleteEnterpriseUser(selectedUserDetail.userId, selectedUserDetail.username);
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="px-4 py-2.5 rounded-lg border border-red-500/30 bg-red-500/10 text-xs font-bold text-red-500 hover:bg-red-500 hover:text-white transition-all flex items-center gap-1.5 disabled:opacity-50"
              >
                <Trash2 size={13} /> Xóa tài khoản
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-2.5 rounded-lg bg-[#F95716] text-xs font-bold text-white shadow-sm hover:brightness-105 transition-all disabled:opacity-50"
            >
              {submitting ? 'Đang lưu...' : 'Lưu thay đổi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

