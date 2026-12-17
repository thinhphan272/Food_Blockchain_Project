import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  X,
  Truck,
  CheckCircle,
  AlertTriangle,
  ShieldCheck,
  ShoppingCart,
  CheckSquare,
  Layers,
  Clock,
  MapPin,
  ArrowUpRight,
} from '../MomentumIcons';

function formatRelativeTime(ts) {
  if (!ts) return 'Hiện tại';
  const ms = new Date(ts).getTime();
  if (!Number.isFinite(ms)) return 'Hiện tại';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 15) return 'Vừa xong';
  if (diffSec < 60) return `${diffSec} giây trước`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay} ngày trước`;
}

function getNotifIconConfig(tone) {
  switch (tone) {
    case 'danger':
      return {
        Icon: AlertTriangle,
        boxClass: 'bg-red-500/12 text-red-600 border border-red-500/20 dark:text-red-400',
      };
    case 'warning':
      return {
        Icon: AlertTriangle,
        boxClass: 'bg-amber-500/12 text-amber-600 border border-amber-500/20 dark:text-amber-400',
      };
    case 'success':
      return {
        Icon: CheckCircle,
        boxClass: 'bg-emerald-500/12 text-emerald-600 border border-emerald-500/20 dark:text-emerald-400',
      };
    case 'logistics':
      return {
        Icon: Truck,
        boxClass: 'bg-[#F95716]/12 text-[#F95716] border border-[#F95716]/20',
      };
    case 'qc':
      return {
        Icon: CheckSquare,
        boxClass: 'bg-[#F95716]/12 text-[#F95716] border border-[#F95716]/20',
      };
    case 'shelf':
      return {
        Icon: ShoppingCart,
        boxClass: 'bg-[#F95716]/12 text-[#F95716] border border-[#F95716]/20',
      };
    case 'trace':
      return {
        Icon: ShieldCheck,
        boxClass: 'bg-[#F95716]/12 text-[#F95716] border border-[#F95716]/20',
      };
    default:
      return {
        Icon: Layers,
        boxClass: 'bg-[#F95716]/12 text-[#F95716] border border-[#F95716]/20',
      };
  }
}

export default function NotificationCenter({
  notifications = [],
  batches = [],
  readIds = [],
  onMarkRead,
  onMarkAllRead,
  onActionClick,
  compact = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedNotif, setSelectedNotif] = useState(null);
  const [filterTab, setFilterTab] = useState('all');
  const [, setClockTick] = useState(0);
  const [popoverPos, setPopoverPos] = useState({ top: 72, right: 24 });
  const containerRef = useRef(null);
  const buttonRef = useRef(null);
  const popoverRef = useRef(null);

  const readSet = React.useMemo(() => new Set(readIds || []), [readIds]);
  const unreadItems = React.useMemo(
    () => notifications.filter((n) => !readSet.has(n.id)),
    [notifications, readSet]
  );
  const readItems = React.useMemo(
    () => notifications.filter((n) => readSet.has(n.id)),
    [notifications, readSet]
  );

  const visibleItems =
    filterTab === 'unread' ? unreadItems : filterTab === 'read' ? readItems : notifications;

  useLayoutEffect(() => {
    if (!isOpen) return undefined;
    const updatePosition = () => {
      if (!buttonRef.current) return;
      const rect = buttonRef.current.getBoundingClientRect();
      setPopoverPos({
        top: Math.round(rect.bottom + 10),
        right: Math.max(12, Math.round(window.innerWidth - rect.right)),
      });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setInterval(() => setClockTick((t) => t + 1), 30000);
    return () => clearInterval(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen && !selectedNotif) return;
    const handleOutside = (e) => {
      if (
        isOpen &&
        containerRef.current &&
        !containerRef.current.contains(e.target) &&
        (!popoverRef.current || !popoverRef.current.contains(e.target))
      ) {
        setIsOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        if (selectedNotif) {
          setSelectedNotif(null);
        } else {
          setIsOpen(false);
        }
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen, selectedNotif]);

  const unreadCount = unreadItems.length;

  const matchedBatch = React.useMemo(() => {
    if (!selectedNotif?.batchCode || !Array.isArray(batches)) return null;
    return batches.find((b) => b.batch_code === selectedNotif.batchCode) || null;
  }, [selectedNotif, batches]);

  const matchedTransport = matchedBatch?.transportJourney || matchedBatch?.transport_journey || {};
  const matchedDetailReason =
    matchedTransport.door_request_reason ||
    matchedBatch?.recall_reason ||
    matchedBatch?.recallReason ||
    matchedBatch?.qc_inspection?.reason ||
    matchedBatch?.qcInspection?.reason ||
    '';

  const formatExactTime = (ts) => {
    if (!ts) return '—';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('vi-VN');
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label="Thông báo hệ thống"
        title="Thông báo hệ thống"
        className={`relative flex items-center justify-center rounded-lg border border-black/[0.07] bg-white/75 text-[#1A1A1A] shadow-sm backdrop-blur-md transition-all hover:border-[#F95716]/45 hover:bg-white hover:text-[#F95716] active:scale-95 dark:border-white/10 dark:bg-[#1C140F]/75 dark:text-[#F5F5F5] cursor-pointer ${
          compact ? 'h-8 w-8' : 'h-10 w-10'
        } ${isOpen ? 'border-[#F95716]/50 text-[#F95716] bg-white dark:bg-[#231912]' : ''}`}
      >
        <Bell size={compact ? 15 : 17} />
        {unreadCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-md bg-gradient-to-r from-[#F95716] to-[#DC460A] px-1 text-[10px] font-semibold text-white shadow-sm ring-2 ring-white dark:ring-[#150E0A]">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            style={{
              top: `${popoverPos.top}px`,
              right: `${popoverPos.right}px`,
              width: 'min(400px, calc(100vw - 24px))',
            }}
            className="fixed z-[9990] origin-top-right overflow-hidden rounded-xl border border-black/10 bg-white shadow-[0_24px_60px_rgba(26,20,14,0.22)] dark:border-orange-500/25 dark:bg-[#1C140F]"
          >

            <div className="flex items-center justify-between bg-white px-4 pt-3.5 pb-2 dark:bg-[#1C140F]">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Thông báo
              </span>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Đóng thông báo"
                className="flex h-6 w-6 items-center justify-center rounded-md text-neutral-400 hover:bg-black/[0.05] hover:text-[#1A1A1A] dark:hover:bg-white/10 dark:hover:text-white transition-colors cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>

            <div className="flex items-center gap-5 border-b border-black/[0.08] bg-white px-4 dark:border-white/10 dark:bg-[#1C140F]">
              {[
                { id: 'all', label: 'Tất cả' },
                { id: 'unread', label: 'Chưa đọc', count: unreadCount },
                { id: 'read', label: 'Đã đọc' },
              ].map((tab) => {
                const active = filterTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterTab(tab.id)}
                    className={`relative flex items-center gap-1.5 pb-2.5 text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? 'text-[#1A1A1A] dark:text-white'
                        : 'text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {tab.count !== undefined && tab.count > 0 && (
                      <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-md bg-gradient-to-r from-[#F95716] to-[#DC460A] px-1 text-[10px] font-semibold text-white">
                        {tab.count > 99 ? '99+' : tab.count}
                      </span>
                    )}
                    {active && (
                      <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[#F95716]" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="max-h-[380px] divide-y divide-black/[0.06] overflow-y-auto bg-white dark:divide-white/[0.08] dark:bg-[#1C140F]">
              {visibleItems.length === 0 ? (
                <div className="bg-white px-6 py-10 text-center dark:bg-[#1C140F]">
                  <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-lg bg-[#F95716]/10 text-[#F95716]">
                    <Bell size={18} />
                  </div>
                  <div className="text-xs font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                    {filterTab === 'unread'
                      ? 'Không có thông báo chưa đọc'
                      : filterTab === 'read'
                      ? 'Chưa có thông báo đã đọc'
                      : 'Hệ thống đang ổn định'}
                  </div>
                  <p className="mt-1 text-[11px] text-neutral-400">
                    Các biến động lô hàng, yêu cầu mở cửa và cảnh báo KCS sẽ hiển thị tại đây.
                  </p>
                </div>
              ) : (
                visibleItems.map((item) => {
                  const isUnread = !readSet.has(item.id);
                  const { Icon, boxClass } = getNotifIconConfig(item.tone);
                  return (
                    <div
                      key={item.id}
                      onClick={() => {
                        if (isUnread && onMarkRead) onMarkRead(item.id);
                        setIsOpen(false);
                        setSelectedNotif(item);
                      }}
                      className={`px-4 py-3.5 transition-colors cursor-pointer ${
                        isUnread
                          ? 'bg-[#FFF5EF] hover:bg-[#FFEBE0] dark:bg-[#271B14] dark:hover:bg-[#312219]'
                          : 'bg-white hover:bg-neutral-50 dark:bg-[#1C140F] dark:hover:bg-[#241912]'
                      }`}
                    >
                      {item.subject && (
                        <div className="mb-2 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                          <span className="truncate">{item.subject}</span>
                          {isUnread && (
                            <span className="h-2 w-2 shrink-0 rounded-full bg-[#F95716]" />
                          )}
                        </div>
                      )}
                      <div className="flex items-start gap-3">
                        <span
                          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${boxClass}`}
                        >
                          <Icon size={17} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-[12.5px] font-bold leading-snug text-[#1A1A1A] dark:text-[#F5F5F5]">
                              {item.message}
                            </p>
                            {!item.subject && isUnread && (
                              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#F95716]" />
                            )}
                          </div>
                          <div className="mt-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                            {item.categoryLabel || 'Hệ thống'} &bull; {formatRelativeTime(item.timestamp)}
                          </div>
                          <div className="mt-2.5 flex items-center gap-2">
                            {item.actionLabel && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (isUnread && onMarkRead) onMarkRead(item.id);
                                  setIsOpen(false);
                                  if (onActionClick) onActionClick(item);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-md bg-gradient-to-r from-[#F95716] to-[#DC460A] px-3 py-1.5 text-[11px] font-bold text-white shadow-sm hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer"
                              >
                                <span>{item.actionLabel}</span>
                              </button>
                            )}
                            <span className="ml-auto text-[10.5px] font-semibold text-neutral-400 hover:text-[#F95716]">
                              Xem chi tiết &rsaquo;
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {notifications.length > 0 && (
              <div className="border-t border-black/[0.08] bg-[#FAFAFA] px-4 py-2.5 text-center dark:border-white/10 dark:bg-[#16100C]">
                <button
                  type="button"
                  disabled={unreadCount === 0}
                  onClick={() => onMarkAllRead && onMarkAllRead()}
                  className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-[#F95716] hover:text-[#DC460A] disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  <CheckCircle size={13} />
                  <span>Đánh dấu tất cả đã đọc</span>
                </button>
              </div>
            )}
          </div>,
          document.body
        )}

      {selectedNotif &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm animate-[fadeIn_160ms_ease-out]"
            onClick={() => setSelectedNotif(null)}
          >
            {(() => {
              const { Icon, boxClass } = getNotifIconConfig(selectedNotif.tone);
              return (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-lg overflow-hidden rounded-xl border border-black/10 bg-white shadow-[0_24px_64px_rgba(26,20,14,0.28)] dark:border-orange-500/25 dark:bg-[#1C140F]"
                >

                  <div className="flex items-start justify-between gap-3 border-b border-black/[0.06] px-6 py-4 dark:border-white/10">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${boxClass}`}
                      >
                        <Icon size={20} />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#F95716] truncate">
                          {selectedNotif.subject || selectedNotif.categoryLabel || 'Chi tiết thông báo'}
                        </div>
                        <h3 className="text-base font-semibold tracking-tight text-[#1A1A1A] dark:text-[#F5F5F5]">
                          Chi tiết thông báo hệ thống
                        </h3>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedNotif(null)}
                      aria-label="Đóng chi tiết thông báo"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-black/[0.06] bg-black/[0.02] text-neutral-500 hover:border-[#F95716]/40 hover:text-[#F95716] dark:border-white/10 dark:bg-white/5 dark:text-neutral-300 transition-colors cursor-pointer"
                    >
                      <X size={15} />
                    </button>
                  </div>

                  <div className="space-y-4 px-6 py-5">
                    <div className="rounded-lg border border-black/[0.06] bg-black/[0.02] p-4 dark:border-white/10 dark:bg-white/[0.03]">
                      <p className="text-[14px] font-bold leading-relaxed text-[#1A1A1A] dark:text-[#F5F5F5]">
                        {selectedNotif.message}
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11.5px] font-medium text-neutral-500 dark:text-neutral-400">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock size={13} className="text-[#F95716]" />
                          {formatExactTime(selectedNotif.timestamp)} ({formatRelativeTime(selectedNotif.timestamp)})
                        </span>
                        <span className="rounded-md bg-black/[0.05] px-2 py-0.5 text-[10.5px] font-bold text-neutral-700 dark:bg-white/10 dark:text-neutral-200">
                          {selectedNotif.categoryLabel || 'Hệ thống'}
                        </span>
                      </div>
                    </div>

                    {matchedBatch && (
                      <div className="rounded-lg border border-[#F95716]/20 bg-[#F95716]/[0.04] p-4 dark:bg-[#F95716]/[0.08]">
                        <div className="mb-2.5 flex items-center justify-between gap-2">
                          <span className="tabular-nums text-xs font-semibold text-[#F95716]">
                            {matchedBatch.batch_code}
                          </span>
                          <span className="rounded-md bg-white/80 px-2 py-0.5 text-[10.5px] font-bold text-neutral-700 border border-black/[0.06] dark:bg-[#231912] dark:text-neutral-200 dark:border-white/10">
                            {matchedBatch.status}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                          <div>
                            <span className="text-[10.5px] font-semibold text-neutral-400 block">Sản phẩm</span>
                            <strong className="font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                              {matchedBatch.product_name || '—'}
                            </strong>
                          </div>
                          <div>
                            <span className="text-[10.5px] font-semibold text-neutral-400 block">Xuất xứ</span>
                            <strong className="inline-flex items-center gap-1 font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                              <MapPin size={12} className="text-[#F95716] shrink-0" />
                              <span className="truncate max-w-[180px]">{matchedBatch.farm_name || '—'}</span>
                            </strong>
                          </div>
                          {(matchedTransport.vehicle_plate || matchedTransport.driver_name) && (
                            <div>
                              <span className="text-[10.5px] font-semibold text-neutral-400 block">Xe & Tài xế</span>
                              <strong className="font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                                {matchedTransport.vehicle_plate || '—'}
                                {matchedTransport.driver_name ? ` • ${matchedTransport.driver_name}` : ''}
                              </strong>
                            </div>
                          )}
                          {(matchedBatch.total_weight_kg > 0 || matchedBatch.package_count > 0) && (
                            <div>
                              <span className="text-[10.5px] font-semibold text-neutral-400 block">Quy cách lô</span>
                              <strong className="font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                                {matchedBatch.total_weight_kg || 0} kg
                                {matchedBatch.package_count ? ` (${matchedBatch.package_count} thùng)` : ''}
                              </strong>
                            </div>
                          )}
                        </div>
                        {matchedDetailReason && (
                          <div className="mt-3 rounded-md border border-red-500/20 bg-white/80 p-2.5 text-xs font-semibold text-red-600 dark:bg-[#1C140F] dark:text-red-400">
                            Chi tiết ghi nhận: {matchedDetailReason}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2.5 border-t border-black/[0.06] bg-black/[0.015] px-6 py-3.5 dark:border-white/10 dark:bg-white/[0.02]">
                    <button
                      type="button"
                      onClick={() => setSelectedNotif(null)}
                      className="rounded-lg border border-black/[0.08] bg-white px-4 py-2 text-xs font-bold text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:bg-white/5 dark:text-neutral-200 dark:hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      Đóng
                    </button>
                    {selectedNotif.actionLabel && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = selectedNotif;
                          setSelectedNotif(null);
                          if (onActionClick) onActionClick(target);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#F95716] to-[#DC460A] px-4 py-2 text-xs font-bold text-white shadow-sm hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer"
                      >
                        <span>{selectedNotif.actionLabel}</span>
                        <ArrowUpRight size={14} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>,
          document.body
        )}
    </div>
  );
}
