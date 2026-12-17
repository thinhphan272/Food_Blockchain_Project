import React, { useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  Clock,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  QrCode,
  Power,
  Cpu,
  ArrowUpRight,
} from '../MomentumIcons';
import CustomSelect from './CustomSelect';
import NotificationCenter from './NotificationCenter';

function getAvatarInitials(name) {
  const clean = String(name || 'U').trim();
  if (!clean) return 'U';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function getHeaderRoleBadge(role) {
  const key = String(role || '').replace(/^ROLE_/, '').toUpperCase();
  const map = {
    ADMIN: 'Admin',
    PRODUCER: 'Nông trại',
    LOGISTICS_DRIVER: 'Tài xế',
    QC_INSPECTOR: 'KCS',
    SHELF_OPERATOR: 'Quầy kệ',
    CASHIER: 'Thu ngân',
    CONSUMER: 'Khách',
  };
  return map[key] || 'Cán bộ';
}

export default function DesktopHeader({
  isSidebarCollapsed,
  setIsSidebarCollapsed,
  searchQuery,
  setSearchQuery,
  searchHistory = [],
  isSearchHistoryOpen,
  setIsSearchHistoryOpen,
  handleExecuteSearch,
  handleClearSearchHistory,
  batches = [],
  selectedBatch,
  setSelectedBatch,
  currentUser,
  setShowUserProfileModal,
  handleLogout,
  isDark,
  handleToggleTheme,
  notifications = [],
  readNotificationIds = [],
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onNotificationAction,
}) {
  const searchContainerRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target)) {
        setIsSearchHistoryOpen(false);
      }
    }
    if (isSearchHistoryOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isSearchHistoryOpen, setIsSearchHistoryOpen]);

  const batchOptions = batches.map((b) => ({
    value: b.batch_code,
    label: b.batch_code,
    subLabel: b.product_name,
  }));

  return (
    <header className="sticky top-0 z-40 hidden items-center gap-3 border-b border-black/[0.05] bg-transparent px-6 py-3.5 backdrop-blur-md dark:border-white/[0.07] dark:bg-transparent lg:flex">

      <button
        type="button"
        onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        title={isSidebarCollapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-black/[0.07] bg-white/75 text-neutral-600 shadow-sm backdrop-blur-md hover:border-[#F95716]/40 hover:bg-white hover:text-[#F95716] dark:border-white/10 dark:bg-[#1C140F]/75 dark:text-neutral-300 transition-all cursor-pointer"
      >
        {isSidebarCollapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
      </button>

      <div className="relative flex-1 max-w-[420px]" ref={searchContainerRef}>
        <div className="flex items-center gap-2 rounded-lg border border-black/[0.07] bg-white/75 px-3.5 py-2 shadow-sm backdrop-blur-md focus-within:border-[#F95716]/60 focus-within:bg-white dark:border-white/10 dark:bg-[#1C140F]/75 transition-all">
          <Search size={16} className="text-neutral-400 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onFocus={() => setIsSearchHistoryOpen(true)}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                handleExecuteSearch(searchQuery);
              }
            }}
            placeholder="Tìm kiếm mã lô hàng, sản phẩm, xe lạnh..."
            className="w-full bg-transparent text-[13px] font-medium text-[#1A1A1A] placeholder:text-neutral-400 focus:outline-none dark:text-[#F5F5F5]"
          />
          {searchQuery && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  if (handleExecuteSearch) handleExecuteSearch('');
                }}
                className="text-[11px] font-bold text-neutral-400 hover:text-neutral-600 px-1.5 py-0.5 rounded-lg transition-colors"
                title="Xóa từ khóa tìm kiếm"
              >
                ✕
              </button>
              <button
                type="button"
                onClick={() => handleExecuteSearch(searchQuery)}
                className="text-[11px] font-bold text-[#F95716] px-2 py-0.5 rounded-lg hover:bg-orange-500/10 transition-colors"
              >
                Tìm
              </button>
            </div>
          )}
        </div>

        {isSearchHistoryOpen && searchHistory.length > 0 && (
          <div className="absolute left-0 right-0 top-full mt-1.5 rounded-xl border border-orange-950/10 bg-white/95 py-2 shadow-xl backdrop-blur-xl dark:border-orange-500/20 dark:bg-[#1C140F]/95 z-50 overflow-hidden">
            <div className="flex items-center justify-between px-3.5 pb-2 mb-1 border-b border-orange-950/5 dark:border-orange-500/10 text-[11px] font-bold text-neutral-400">
              <span className="flex items-center gap-1.5">
                <Clock size={13} /> Lịch sử tìm kiếm gần đây
              </span>
              <button
                type="button"
                onClick={handleClearSearchHistory}
                className="hover:text-red-500 transition-colors flex items-center gap-1 cursor-pointer"
              >
                <Trash2 size={12} /> Xóa
              </button>
            </div>
            <div>
              {searchHistory.map((item, idx) => (
                <div
                  key={idx}
                  onClick={() => handleExecuteSearch(item)}
                  className="w-full flex items-center justify-between px-4 py-2 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-orange-500/10 hover:text-[#F95716] cursor-pointer transition-colors"
                >
                  <span className="truncate">{item}</span>
                  <span className="text-[10px] text-neutral-400 font-normal">Nhấn để xem</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="hidden xl:flex items-center">
        <div
          className={`flex items-center gap-2.5 rounded-lg border px-3.5 py-2 text-xs font-bold shadow-sm backdrop-blur-md transition-all ${
            selectedBatch?.batch_code
              ? 'border-[#F95716]/35 bg-white/75 dark:bg-[#1C140F]/80 text-[#1A1A1A] dark:text-[#F5F5F5]'
              : 'border-white/75 bg-white/60 dark:border-white/10 dark:bg-[#1C140F]/65 text-neutral-400'
          }`}
          title={
            selectedBatch?.batch_code
              ? `Đang chọn lô: ${selectedBatch.batch_code} (${selectedBatch.product_name || ''})`
              : 'Vui lòng vào Trang Tổng Quan để chọn lô hàng'
          }
        >
          <span
            className={`h-2 w-2 rounded-full ${
              selectedBatch?.batch_code ? 'bg-[#F95716] animate-pulse' : 'bg-neutral-300 dark:bg-neutral-600'
            }`}
          />
          {selectedBatch?.batch_code ? (
            <div className="flex items-center gap-1.5">
              <span className="tabular-nums font-semibold text-[#F95716]">{selectedBatch.batch_code}</span>
              {selectedBatch.product_name && (
                <span className="text-neutral-500 dark:text-neutral-400 font-medium truncate max-w-[160px]">
                  &bull; {selectedBatch.product_name}
                </span>
              )}
            </div>
          ) : (
            <span>Chưa chọn lô hàng</span>
          )}
        </div>
      </div>

      <div className="ml-auto flex items-center gap-2.5">

        <button
          type="button"
          onClick={() => setShowUserProfileModal(true)}
          title="Xem hồ sơ tài khoản và đổi mật khẩu"
          className="group flex items-center gap-2.5 rounded-xl border border-black/[0.08] bg-white/90 pl-2 pr-2.5 py-1.5 shadow-[0_2px_10px_rgba(26,20,14,0.04)] backdrop-blur-md hover:border-[#F95716]/45 hover:bg-white dark:border-white/10 dark:bg-[#1C140F]/85 dark:hover:border-[#F95716]/45 transition-all cursor-pointer"
        >
          <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#2B1F19] to-[#140D09] text-white text-[11px] font-semibold tracking-wider ring-1 ring-black/10 dark:from-[#F95716]/25 dark:to-[#DC460A]/20 dark:text-[#FFA26B] dark:ring-[#F95716]/35">
            {getAvatarInitials(currentUser?.fullName || currentUser?.username)}
          </span>

          <div className="text-left leading-tight min-w-0 pr-0.5">
            <div className="text-[12.5px] font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] truncate max-w-[140px] group-hover:text-[#F95716] transition-colors">
              {currentUser?.fullName || currentUser?.username}
            </div>
            <div className="text-[10.5px] font-medium text-neutral-500 dark:text-neutral-400 truncate max-w-[140px] mt-0.5">
              {currentUser?.assignedEntity || currentUser?.department || `@${currentUser?.username}`}
            </div>
          </div>

          <span className="shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold tracking-wide bg-[#FFF3E0] text-[#D95B00] border border-[#F95716]/25 dark:bg-[#F95716]/15 dark:text-[#FFA26B] dark:border-[#F95716]/30">
            {getHeaderRoleBadge(currentUser?.role)}
          </span>
        </button>

        <NotificationCenter
          notifications={notifications}
          batches={batches}
          readIds={readNotificationIds}
          onMarkRead={onMarkNotificationRead}
          onMarkAllRead={onMarkAllNotificationsRead}
          onActionClick={onNotificationAction}
        />

        <button
          type="button"
          onClick={handleToggleTheme}
          aria-label={isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
          title={isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-black/[0.07] bg-white/75 text-[#1A1A1A] shadow-sm backdrop-blur-md hover:border-[#F95716]/40 hover:bg-white active:scale-95 transition-all dark:border-white/10 dark:bg-[#1C140F]/75 dark:text-[#F5F5F5] cursor-pointer"
        >
          {isDark ? <Sun size={17} className="text-amber-400" /> : <Moon size={17} />}
        </button>

        <button
          type="button"
          onClick={handleLogout}
          aria-label="Đăng xuất khỏi hệ thống"
          title="Đăng xuất khỏi hệ thống"
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-black/[0.07] bg-white/75 text-neutral-500 shadow-sm backdrop-blur-md hover:border-red-500/35 hover:bg-red-500/10 hover:text-red-500 active:scale-95 transition-all dark:border-white/10 dark:bg-[#1C140F]/75 dark:text-neutral-400 dark:hover:text-red-400 cursor-pointer"
        >
          <Power size={16} />
        </button>

        <Link
          to={selectedBatch?.batch_code ? `/trace/${encodeURIComponent(selectedBatch.batch_code)}?readonly=1` : (batches[0]?.batch_code ? `/trace/${encodeURIComponent(batches[0].batch_code)}?readonly=1` : '/trace')}
          target="_blank"
          rel="noreferrer"
          className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#F95716] text-white text-xs font-bold shadow-sm hover:brightness-105 active:scale-95 transition-all"
        >
          <QrCode size={14} />
          <span>Cổng tra cứu</span>
          <ArrowUpRight size={14} className="opacity-80" />
        </Link>
      </div>
    </header>
  );
}

