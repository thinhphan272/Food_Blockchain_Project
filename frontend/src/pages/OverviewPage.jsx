import React, { useState, useEffect } from 'react';
import {
  Truck,
  Activity,
  Thermometer,
  Box,
  Unlock,
  Lock,
  Download,
  ArrowUpRight,
  Repeat,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
} from '../components/MomentumIcons';
import ColdChainGaugeCard from '../components/dashboard/ColdChainGaugeCard';
import FrostedHeroCard from '../components/dashboard/FrostedHeroCard';
import MetricCardsGrid from '../components/dashboard/MetricCardsGrid';
import {
  DualAxisTelemetryChart,
  SupplyChainGraphView,
} from '../components/ColdChainWidgets';

export default function OverviewPage({
  batches = [],
  selectedBatch,
  onSelectBatch,
  searchQuery = '',
  selectedProfile,
  latestTelemetry,
  telemetryList = [],
  relayState,
  handleToggleRelay,
  handleOtaSync,
  setActiveTab,
  blockchainVerification,
  isDark,
  tempCompliancePct,
  gasSafetyPct,
  calculatedTti,
  currentTemp,
  currentGas,
  minAllowedTemp,
  maxAllowedTemp,
  maxAllowedGas,
  ttiDisplay,
  ttiDelta,
  tempStatusText,
  gasStatusText,
  isHistorical = false,
  tempSpikeCount = 0,
  currentUser = null,
  downloadCassandraCsv,
}) {
  const CARD =
    'rounded-xl border border-white/75 bg-white/60 p-6 shadow-[0_6px_28px_rgba(26,20,14,0.05)] backdrop-blur-xl dark:border-orange-500/15 dark:bg-[#1C140F]/70';

  const [overviewTab, setOverviewTab] = useState('active');
  const [deliveredPage, setDeliveredPage] = useState(1);
  const ITEMS_PER_PAGE = 15;

  const DELIVERED_STATUSES = [
    'ARRIVED_AT_STORE',
    'DELIVERED',
    'QC_ACCEPTED',
    'ON_SHELF',
    'SOLD',
  ];

  const filteredBatches = React.useMemo(() => {
    const q = (searchQuery || '').trim().toLowerCase();
    if (!q) return batches;
    return batches.filter((b) => {
      const batchTransport = b.transportJourney || b.transport_journey || {};
      const plate = (
        batchTransport.vehicle_plate ||
        b.transport_vehicle_plate ||
        b.vehicle_plate ||
        b.vehiclePlate ||
        ''
      ).toLowerCase();
      const driver = (
        batchTransport.driver_name ||
        b.transport_driver_name ||
        b.driver_name ||
        ''
      ).toLowerCase();
      return (
        (b.batch_code && b.batch_code.toLowerCase().includes(q)) ||
        (b.product_name && b.product_name.toLowerCase().includes(q)) ||
        (b.farm_name && b.farm_name.toLowerCase().includes(q)) ||
        (b.category && b.category.toLowerCase().includes(q)) ||
        plate.includes(q) ||
        driver.includes(q)
      );
    });
  }, [batches, searchQuery]);

  const recalledBatches = React.useMemo(
    () =>
      filteredBatches.filter((b) => {
        const st = (b.status || '').toUpperCase();
        return st.includes('RECALL') || st === 'QC_REJECTED';
      }),
    [filteredBatches]
  );

  const activeManagementBatches = React.useMemo(
    () =>
      filteredBatches.filter((b) => {
        const st = (b.status || '').toUpperCase();
        return (
          !st.includes('RECALL') &&
          st !== 'QC_REJECTED' &&
          !DELIVERED_STATUSES.includes(st)
        );
      }),
    [filteredBatches]
  );

  const waitingAssignBatches = React.useMemo(
    () =>
      activeManagementBatches.filter((b) => (b.status || '').toUpperCase() === 'CREATED'),
    [activeManagementBatches]
  );

  const waitingDriverAcceptBatches = React.useMemo(
    () =>
      activeManagementBatches.filter((b) => (b.status || '').toUpperCase() === 'ASSIGNED_PENDING'),
    [activeManagementBatches]
  );

  const readyForTransportBatches = React.useMemo(
    () =>
      activeManagementBatches.filter((b) => {
        const st = (b.status || '').toUpperCase();
        return st !== 'CREATED' && st !== 'ASSIGNED_PENDING' && st !== 'IN_TRANSIT';
      }),
    [activeManagementBatches]
  );

  const inTransitBatches = React.useMemo(
    () =>
      activeManagementBatches.filter((b) => (b.status || '').toUpperCase() === 'IN_TRANSIT'),
    [activeManagementBatches]
  );

  const deliveredBatches = React.useMemo(
    () =>
      filteredBatches.filter((b) => {
        const st = (b.status || '').toUpperCase();
        return (
          !st.includes('RECALL') &&
          st !== 'QC_REJECTED' &&
          DELIVERED_STATUSES.includes(st)
        );
      }),
    [filteredBatches]
  );

  useEffect(() => {
    setDeliveredPage(1);
  }, [searchQuery, batches.length]);

  const totalDeliveredPages = Math.max(1, Math.ceil(deliveredBatches.length / ITEMS_PER_PAGE));
  const safeDeliveredPage = Math.min(deliveredPage, totalDeliveredPages);
  const paginatedDeliveredBatches = deliveredBatches.slice(
    (safeDeliveredPage - 1) * ITEMS_PER_PAGE,
    safeDeliveredPage * ITEMS_PER_PAGE
  );

  const renderBatchCard = (b, isDeliveredCard = false) => {
    const cardStatusUpper = String(b.status || '').toUpperCase();
    const isRecalled = cardStatusUpper.includes('RECALL') || cardStatusUpper === 'QC_REJECTED';
    const batchTransport = b.transportJourney || b.transport_journey || {};
    const rawPlate =
      batchTransport.vehicle_plate ||
      b.transport_vehicle_plate ||
      b.vehicle_plate ||
      b.vehiclePlate ||
      '';
    const hasPlate =
      rawPlate && rawPlate.trim() !== '' && !rawPlate.toUpperCase().includes('CHƯA');
    const rawDriver =
      batchTransport.driver_name || b.transport_driver_name || b.driver_name || '';
    const batchWeight =
      b.total_weight_kg && Number(b.total_weight_kg) > 0
        ? Number(b.total_weight_kg)
        : (b.weight_kg && Number(b.weight_kg) > 0 ? Number(b.weight_kg) : 0);
    const packageCount = Number(b.package_count || 0);

    return (
      <div
        key={b.batch_code}
        onClick={() => onSelectBatch && onSelectBatch(b)}
        className={`group relative p-5 rounded-lg border transition-all cursor-pointer flex flex-col justify-between backdrop-blur-md ${
          isRecalled
            ? 'border-red-500/35 bg-red-500/[0.04] dark:bg-[#1C140F]/80 hover:border-red-500 shadow-[0_2px_10px_rgba(239,68,68,0.06)] hover:shadow-lg hover:-translate-y-0.5'
            : isDeliveredCard
            ? 'border-emerald-500/30 bg-emerald-500/[0.04] dark:bg-[#1C140F]/80 hover:border-emerald-500 shadow-[0_2px_10px_rgba(16,185,129,0.05)] hover:shadow-lg hover:-translate-y-0.5'
            : 'border-neutral-300/80 dark:border-orange-500/25 bg-white/85 hover:bg-white dark:bg-[#1C140F]/80 shadow-[0_2px_10px_rgba(26,20,14,0.04)] hover:border-[#F95716] dark:hover:border-[#F95716] hover:shadow-lg hover:-translate-y-0.5'
        }`}
      >
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span
              className={`tabular-nums text-xs font-semibold px-2.5 py-0.5 rounded-md ${
                isRecalled
                  ? 'text-red-600 bg-red-500/10'
                  : isDeliveredCard
                  ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10'
                  : 'text-[#F95716] bg-orange-500/10'
              }`}
            >
              {b.batch_code}
            </span>
            <span
              className={`text-[10.5px] font-bold px-2.5 py-0.5 rounded-lg ${
                isRecalled
                  ? 'bg-red-600 text-white font-semibold'
                  : b.status === 'IN_TRANSIT'
                  ? 'bg-orange-500/15 text-[#F95716]'
                  : isDeliveredCard
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : b.status === 'ASSIGNED_PENDING'
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                  : hasPlate
                  ? 'bg-sky-500/15 text-sky-700 dark:text-sky-400'
                  : 'bg-neutral-100 dark:bg-white/5 text-neutral-600 dark:text-neutral-400'
              }`}
            >
              {isRecalled
                ? 'Thu hồi khẩn cấp'
                : b.status === 'IN_TRANSIT'
                ? 'Đang vận chuyển'
                : b.status === 'ARRIVED_AT_STORE' || b.status === 'DELIVERED'
                ? 'Chờ kiểm định KCS'
                : b.status === 'QC_ACCEPTED'
                ? 'Đạt KCS • Chờ xếp kệ'
                : b.status === 'ON_SHELF'
                ? 'Đang bày bán trên kệ'
                : b.status === 'SOLD'
                ? 'Đã bán hết'
                : b.status === 'ASSIGNED_PENDING'
                ? 'Chờ tài xế nhận'
                : hasPlate
                ? 'Chờ vận chuyển'
                : 'Chờ phân xe'}
            </span>
          </div>
          <h4 className="text-base font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] group-hover:text-[#F95716] transition-colors line-clamp-1">
            {b.product_name || b.batch_code}
          </h4>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 line-clamp-1">
            Xuất xứ: {b.farm_name || 'Chưa cập nhật'}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="tabular-nums font-bold text-neutral-500 dark:text-neutral-400">
              Xe: {hasPlate ? rawPlate : 'Chưa phân công'}
            </span>
            <span className="font-bold text-neutral-600 dark:text-neutral-300">
              Khối lượng: {batchWeight > 0 ? `${batchWeight.toFixed(0)} kg` : '—'}{packageCount > 0 ? ` (${packageCount} thùng)` : ''}
            </span>
          </div>
          {rawDriver && !rawDriver.toUpperCase().includes('CHƯA') && (
            <div className="text-[11px] text-neutral-400 mt-1 truncate">
              Tài xế: {rawDriver}
            </div>
          )}
        </div>

        <div
          className={`mt-4 pt-3 border-t border-orange-950/5 dark:border-orange-500/10 flex items-center justify-between text-xs font-bold ${
            isRecalled
              ? 'text-red-600 dark:text-red-400'
              : isDeliveredCard
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-[#F95716]'
          }`}
        >
          <span>
            {isRecalled
              ? 'Xem hồ sơ thu hồi khẩn cấp'
              : isDeliveredCard
              ? 'Xem hồ sơ lô đã bàn giao'
              : 'Xem thông tin & giám sát lô'}
          </span>
          <ArrowUpRight
            size={14}
            className="group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform"
          />
        </div>
      </div>
    );
  };

  if (!selectedBatch) {
    return (
      <div className="space-y-6">

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-lg bg-white/55 backdrop-blur-xl dark:bg-[#1C140F]/70 border border-white/75 dark:border-orange-500/15 shadow-[0_6px_28px_rgba(26,20,14,0.05)]">
            <button
              type="button"
              onClick={() => setOverviewTab('active')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                overviewTab === 'active'
                  ? 'bg-gradient-to-r from-[#F95716] to-[#DC460A] text-white shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-300 hover:bg-orange-500/10 hover:text-[#F95716]'
              }`}
            >
              <Box size={16} />
              <span>Thông tin các lô hàng</span>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                  overviewTab === 'active'
                    ? 'bg-white/20 text-white'
                    : 'bg-orange-500/10 text-[#F95716]'
                }`}
              >
                {activeManagementBatches.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setOverviewTab('delivered')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                overviewTab === 'delivered'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-300 hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-400'
              }`}
            >
              <Truck size={16} />
              <span>Thông tin các lô hàng đã bàn giao</span>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                  overviewTab === 'delivered'
                    ? 'bg-white/20 text-white'
                    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {deliveredBatches.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setOverviewTab('recalled')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                overviewTab === 'recalled'
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-300 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400'
              }`}
            >
              <AlertTriangle size={16} />
              <span>Thông tin các lô hàng đã bị thu hồi</span>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                  overviewTab === 'recalled'
                    ? 'bg-white/20 text-white'
                    : 'bg-red-500/10 text-red-600 dark:text-red-400'
                }`}
              >
                {recalledBatches.length}
              </span>
            </button>
          </div>

          {searchQuery && (
            <span className="px-3.5 py-1.5 rounded-lg bg-orange-500/10 text-[#F95716] text-xs font-bold">
              Lọc: "{searchQuery}"
            </span>
          )}
        </div>

        {overviewTab === 'active' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-white/75 bg-white/60 p-6 sm:p-8 dark:border-orange-500/15 dark:bg-[#1C140F]/70 shadow-[0_6px_28px_rgba(26,20,14,0.05)] backdrop-blur-xl">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-orange-950/5 dark:border-orange-500/10">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-lg bg-[#F95716] text-white flex items-center justify-center shadow-md">
                    <Box size={22} />
                  </div>
                  <h2 className="text-xl sm:text-2xl font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] tracking-tight">
                    Thông tin các lô hàng
                  </h2>
                </div>
                <span className="px-3.5 py-1.5 rounded-lg bg-orange-500/10 text-[#F95716] text-xs font-bold">
                  {activeManagementBatches.length} lô đang xử lý
                </span>
              </div>

              <div className="mt-6 grid grid-cols-1 lg:grid-cols-3 gap-5 text-left items-start">
                {[
                  {
                    step: '01',
                    title: 'Chờ phân xe',
                    items: waitingAssignBatches,
                    emptyText: 'Không có lô hàng chờ phân xe.',
                    containerClass:
                      'border-neutral-300/70 dark:border-white/15 bg-neutral-200/35 dark:bg-white/[0.03]',
                    headerBorder: 'border-neutral-300/70 dark:border-white/10',
                    stepClass:
                      'bg-neutral-900/[0.07] text-neutral-700 border-neutral-300/80 dark:bg-white/10 dark:text-neutral-200 dark:border-white/15',
                    countClass:
                      'bg-neutral-900/[0.07] text-[#1A1A1A] border-neutral-300/80 dark:bg-white/10 dark:text-white dark:border-white/15',
                  },
                  {
                    step: '02',
                    title: 'Chờ tài xế nhận',
                    items: waitingDriverAcceptBatches,
                    emptyText: 'Không có lô hàng chờ tài xế nhận.',
                    containerClass:
                      'border-amber-500/30 dark:border-amber-500/20 bg-amber-500/[0.05] dark:bg-amber-500/[0.03]',
                    headerBorder: 'border-amber-500/20 dark:border-amber-500/15',
                    stepClass:
                      'bg-amber-500/15 text-amber-700 border-amber-500/25 dark:bg-amber-500/20 dark:text-amber-300',
                    countClass:
                      'bg-amber-500/15 text-amber-700 border-amber-500/25 dark:bg-amber-500/20 dark:text-amber-300',
                  },
                  {
                    step: '03',
                    title: 'Chờ vận chuyển',
                    items: readyForTransportBatches,
                    emptyText: 'Không có lô hàng chờ vận chuyển.',
                    containerClass:
                      'border-sky-500/30 dark:border-sky-500/20 bg-sky-500/[0.05] dark:bg-sky-500/[0.03]',
                    headerBorder: 'border-sky-500/20 dark:border-sky-500/15',
                    stepClass:
                      'bg-sky-500/15 text-sky-700 border-sky-500/25 dark:bg-sky-500/20 dark:text-sky-300',
                    countClass:
                      'bg-sky-500/15 text-sky-700 border-sky-500/25 dark:bg-sky-500/20 dark:text-sky-300',
                  },
                ].map((col) => (
                  <div
                    key={col.step}
                    className={`rounded-xl border backdrop-blur-xl p-4 sm:p-5 space-y-3.5 ${col.containerClass}`}
                  >
                    <div className={`flex items-center justify-between gap-3 pb-3.5 border-b ${col.headerBorder}`}>
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border tabular-nums text-xs font-semibold tracking-wider ${col.stepClass}`}
                        >
                          {col.step}
                        </span>
                        <h3 className="truncate text-[16px] sm:text-[17px] font-semibold tracking-tight text-[#1A1A1A] dark:text-[#F5F5F5]">
                          {col.title}
                        </h3>
                      </div>
                      <span
                        className={`inline-flex h-8 min-w-[34px] shrink-0 items-center justify-center rounded-lg border px-2.5 text-[14px] font-semibold tabular-nums ${col.countClass}`}
                      >
                        {col.items.length}
                      </span>
                    </div>

                    {col.items.length === 0 ? (
                      <div className="py-10 text-center text-[13px] font-semibold text-neutral-400">
                        {col.emptyText}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {col.items.map((b) => renderBatchCard(b, false))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[#F95716]/25 bg-white/60 p-6 sm:p-8 dark:border-[#F95716]/25 dark:bg-[#1C140F]/70 shadow-[0_6px_28px_rgba(26,20,14,0.05)] backdrop-blur-xl">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-orange-950/5 dark:border-orange-500/10">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-lg bg-[#F95716]/15 text-[#F95716] flex items-center justify-center">
                    <Truck size={22} />
                  </div>
                  <div className="flex items-center gap-2.5">
                    <h3 className="text-lg sm:text-xl font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] tracking-tight">
                      Lô hàng đang vận chuyển
                    </h3>
                    {inTransitBatches.length > 0 && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-orange-500/15 text-[#F95716] animate-pulse">
                        <span className="w-2 h-2 rounded-full bg-[#F95716]" />
                        Live
                      </span>
                    )}
                  </div>
                </div>

                <span className="px-3.5 py-1.5 rounded-lg bg-orange-500/10 text-[#F95716] text-xs font-bold">
                  {inTransitBatches.length} lô đang chạy
                </span>
              </div>

              {inTransitBatches.length === 0 ? (
                <div className="py-8 text-center text-sm font-semibold text-neutral-400">
                  Hiện chưa có lô hàng nào đang vận chuyển trên đường.
                </div>
              ) : (
                <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-left">
                  {inTransitBatches.map((b) => renderBatchCard(b, false))}
                </div>
              )}
            </div>
          </div>
        )}

        {overviewTab === 'delivered' && (
          <div className="rounded-xl border border-emerald-500/25 bg-white/60 p-6 sm:p-8 dark:border-emerald-500/20 dark:bg-[#1C140F]/70 shadow-[0_6px_28px_rgba(26,20,14,0.05)] backdrop-blur-xl">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-emerald-500/10">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-600/20">
                  <Truck size={22} />
                </div>
                <h2 className="text-xl sm:text-2xl font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] tracking-tight">
                  Thông tin các lô hàng đã bàn giao
                </h2>
              </div>

              <span className="px-3.5 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs font-bold">
                {deliveredBatches.length} lô đã bàn giao
              </span>
            </div>

            {paginatedDeliveredBatches.length === 0 ? (
              <div className="py-10 text-center text-sm font-semibold text-neutral-400">
                Chưa có lô hàng đã bàn giao nào khớp với bộ lọc hiện tại.
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-left">
                {paginatedDeliveredBatches.map((b) => renderBatchCard(b, true))}
              </div>
            )}

            {totalDeliveredPages > 1 && (
              <div className="mt-6 pt-4 border-t border-emerald-500/10 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-neutral-400">
                  Trang {safeDeliveredPage} / {totalDeliveredPages} ({deliveredBatches.length} lô)
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDeliveredPage((p) => Math.max(1, p - 1))}
                    disabled={safeDeliveredPage <= 1}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-500/20 bg-white dark:bg-[#1C140F] text-xs font-bold text-[#1A1A1A] dark:text-[#F5F5F5] hover:border-emerald-500 disabled:opacity-40 disabled:pointer-events-none transition-all cursor-pointer"
                  >
                    <ChevronLeft size={14} /> Trang trước
                  </button>
                  {Array.from({ length: totalDeliveredPages }, (_, idx) => idx + 1)
                    .filter((p) => p === 1 || p === totalDeliveredPages || Math.abs(p - safeDeliveredPage) <= 1)
                    .map((p, i, arr) => (
                      <React.Fragment key={p}>
                        {i > 0 && p - arr[i - 1] > 1 && <span className="px-1 text-neutral-400 text-xs">...</span>}
                        <button
                          type="button"
                          onClick={() => setDeliveredPage(p)}
                          className={`w-8 h-8 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                            p === safeDeliveredPage
                              ? 'bg-emerald-600 text-white shadow-sm'
                              : 'border border-emerald-500/20 bg-white dark:bg-[#1C140F] text-[#1A1A1A] dark:text-[#F5F5F5] hover:border-emerald-500'
                          }`}
                        >
                          {p}
                        </button>
                      </React.Fragment>
                    ))}
                  <button
                    type="button"
                    onClick={() => setDeliveredPage((p) => Math.min(totalDeliveredPages, p + 1))}
                    disabled={safeDeliveredPage >= totalDeliveredPages}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-500/20 bg-white dark:bg-[#1C140F] text-xs font-bold text-[#1A1A1A] dark:text-[#F5F5F5] hover:border-emerald-500 disabled:opacity-40 disabled:pointer-events-none transition-all cursor-pointer"
                  >
                    Trang tiếp theo <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {overviewTab === 'recalled' && (
          <div className="rounded-xl border border-red-500/30 bg-white/60 p-6 sm:p-8 dark:border-red-500/30 dark:bg-[#1C140F]/70 shadow-[0_6px_28px_rgba(239,68,68,0.06)] backdrop-blur-xl">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-red-500/20">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-lg bg-red-600 text-white flex items-center justify-center shadow-md shadow-red-600/30">
                  <AlertTriangle size={22} />
                </div>
                <h2 className="text-xl sm:text-2xl font-semibold text-red-600 dark:text-red-400 tracking-tight">
                  Thông tin các lô hàng đã bị thu hồi ({recalledBatches.length} lô)
                </h2>
              </div>

              <span className="px-3.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold shadow-sm">
                DỪNG LƯU HÀNH
              </span>
            </div>

            {recalledBatches.length === 0 ? (
              <div className="py-10 text-center text-sm font-semibold text-neutral-400">
                Hiện không có lô hàng nào bị thu hồi.
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-left">
                {recalledBatches.map((b) => renderBatchCard(b, false))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  const batchStatusUpper = (selectedBatch?.status || '').toUpperCase();
  const isRecalled = batchStatusUpper.includes('RECALL') || batchStatusUpper === 'QC_REJECTED';
  const isRelayAllowed = batchStatusUpper === 'IN_TRANSIT' && !isRecalled;
  const ovTransport = selectedBatch?.transportJourney || selectedBatch?.transport_journey || {};
  const isChamberLoadingActive =
    ['READY_FOR_PICKUP', 'ASSIGNED_PENDING'].includes(batchStatusUpper) &&
    Boolean(ovTransport.door_open || ovTransport.loading_confirmed);
  const isMovingOrDone = isChamberLoadingActive || [
    'IN_TRANSIT',
    'ARRIVED_AT_STORE',
    'DELIVERED',
    'QC_ACCEPTED',
    'ON_SHELF',
    'SOLD',
    'RECALLED',
    'QC_REJECTED',
    'RECALL_PENDING_PRODUCER',
  ].includes(batchStatusUpper);

  const recallBlock = (blockchainVerification?.blocks || []).find((b) =>
    String(b.eventType || b.event_type || b.action || '').toUpperCase().includes('RECALL') ||
    String(b.eventType || b.event_type || b.action || '').toUpperCase().includes('REJECT')
  );
  const recallReason =
    selectedBatch?.recall_reason ||
    selectedBatch?.recallReason ||
    selectedBatch?.qc_inspection?.reason ||
    selectedBatch?.qc_inspection?.inspectorNotes ||
    selectedBatch?.qcInspection?.reason ||
    selectedBatch?.qcInspection?.inspectorNotes ||
    selectedBatch?.dynamic_attributes?.recall_reason ||
    recallBlock?.payload?.reason ||
    recallBlock?.details ||
    'Chưa ghi nhận lý do chi tiết từ bộ phận kiểm định.';

  const recallInspector =
    selectedBatch?.qc_inspection?.inspector ||
    selectedBatch?.qcInspection?.inspector ||
    recallBlock?.actorName ||
    recallBlock?.actor ||
    'Chưa ghi nhận người lập biên bản';

  const selectedTransport =
    selectedBatch?.transportJourney || selectedBatch?.transport_journey || {};
  const selectedPlateRaw =
    selectedTransport.vehicle_plate ||
    selectedBatch?.transport_vehicle_plate ||
    selectedBatch?.vehicle_plate ||
    '';
  const hasSelectedPlate = Boolean(
    selectedPlateRaw &&
      selectedPlateRaw.trim() !== '' &&
      !selectedPlateRaw.toUpperCase().includes('CHƯA')
  );
  const selectedDriverRaw =
    selectedTransport.driver_name ||
    selectedBatch?.transport_driver_name ||
    selectedBatch?.driver_name ||
    '';
  const selectedWeightKg = Number(
    selectedBatch?.total_weight_kg && Number(selectedBatch.total_weight_kg) > 0
      ? selectedBatch.total_weight_kg
      : selectedBatch?.weight_kg && Number(selectedBatch.weight_kg) > 0
      ? selectedBatch.weight_kg
      : 0
  ) || 0;
  const selectedPackageCount = Number(selectedBatch?.package_count || 0);
  const selectedWeightPerPackage = selectedBatch?.weight_per_package_kg
    ? String(selectedBatch.weight_per_package_kg)
    : selectedPackageCount > 0
      ? (selectedWeightKg / selectedPackageCount).toFixed(1)
      : '—';
  const selectedPackageUnit = selectedBatch?.package_unit || 'Chưa khai báo quy cách';

  const effectiveRelay = isMovingOrDone && !isRecalled ? Boolean(relayState) : false;

  return (
    <div className="space-y-6 relative pb-10">

      {onSelectBatch && (
        <div className="fixed bottom-6 right-6 z-40">
          <button
            type="button"
            onClick={() => {
              onSelectBatch(null);
              document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' });
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-gradient-to-r from-[#F95716] to-[#DC460A] hover:brightness-110 text-white text-xs sm:text-sm font-semibold shadow-sm hover:scale-105 active:scale-95 transition-all cursor-pointer border-2 border-white/40 group"
            title="Bấm để quay về danh sách chọn lô hàng khác"
          >
            <Repeat size={16} className="group-hover:rotate-180 transition-transform duration-300" />
            <span>Đổi Lô Hàng</span>
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#1A1A1A] dark:text-[#F5F5F5]">
            Hành trình chuỗi cung ứng
          </h2>
          <p className="text-xs text-neutral-400 mt-0.5">
            Đang xem thông tin lô:{' '}
            <strong className="text-[#F95716] tabular-nums">{selectedBatch?.batch_code}</strong> &bull;{' '}
            {selectedBatch?.product_name}
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto">
          {onSelectBatch && (
            <button
              type="button"
              onClick={() => onSelectBatch(null)}
              className="px-4 py-2.5 rounded-lg border border-white/75 dark:border-neutral-700 hover:border-[#F95716] text-xs font-bold text-neutral-600 dark:text-neutral-300 hover:text-[#F95716] transition-all bg-white/65 hover:bg-white/90 dark:bg-[#1C140F]/70 shadow-sm backdrop-blur-md cursor-pointer inline-flex items-center gap-2 group"
            >
              <Repeat size={14} className="group-hover:rotate-180 transition-transform duration-300 text-[#F95716]" />
              <span>Đổi Lô Hàng</span>
            </button>
          )}

          {hasSelectedPlate ? (
            <div className="inline-flex flex-col items-center justify-center bg-[#FFD700] border-2 border-neutral-900 rounded-lg px-5 py-1.5 shadow-md shrink-0">
              <div className="text-[9.5px] font-semibold tracking-widest text-neutral-900 uppercase flex items-center gap-1.5 leading-none">
                <span>VIỆT NAM</span>
                <span className="w-1.5 h-1.5 rounded-full bg-red-600 inline-block"></span>
              </div>
              <div className="tabular-nums text-xl sm:text-2xl font-semibold tracking-widest text-neutral-950 leading-none mt-1">
                {selectedPlateRaw}
              </div>
            </div>
          ) : (
            <div className="inline-flex flex-col items-center justify-center bg-neutral-100 dark:bg-neutral-800 border-2 border-neutral-300 dark:border-neutral-700 rounded-lg px-4 py-2 shadow-sm shrink-0">
              <span className="text-[9px] font-semibold tracking-widest text-neutral-400 uppercase">PHƯƠNG TIỆN</span>
              <span className="tabular-nums text-sm font-bold text-neutral-500 dark:text-neutral-400 mt-0.5">Chưa phân công</span>
            </div>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-white/75 dark:border-orange-500/15 bg-white/60 dark:bg-[#1C140F]/70 p-5 shadow-[0_6px_28px_rgba(26,20,14,0.05)] backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-orange-500/10 text-[#F95716]">
                Thông tin định danh lô hàng
              </span>
              <span className="tabular-nums text-xs font-semibold text-[#1A1A1A] dark:text-[#F5F5F5]">
                {selectedBatch?.batch_code}
              </span>
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg ${
                  isRecalled
                    ? 'bg-red-600 text-white shadow-sm font-semibold'
                    : batchStatusUpper === 'IN_TRANSIT'
                    ? 'bg-orange-500/15 text-[#F95716]'
                    : batchStatusUpper === 'ON_SHELF'
                    ? 'bg-emerald-600 text-white font-bold'
                    : isMovingOrDone
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : batchStatusUpper === 'ASSIGNED_PENDING'
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                    : hasSelectedPlate
                    ? 'bg-sky-500/15 text-sky-700 dark:text-sky-400'
                    : 'bg-neutral-200/70 dark:bg-white/10 text-neutral-600 dark:text-neutral-300'
                }`}
              >
                {isRecalled
                  ? 'ĐÃ BAN HÀNH LỆNH THU HỒI KHẨN CẤP'
                  : batchStatusUpper === 'IN_TRANSIT'
                  ? 'Đang vận chuyển trên tuyến'
                  : batchStatusUpper === 'ARRIVED_AT_STORE' || batchStatusUpper === 'DELIVERED'
                  ? 'Đã cập bến • Chờ kiểm định KCS'
                  : batchStatusUpper === 'QC_ACCEPTED'
                  ? 'Đạt kiểm định KCS • Chờ xếp kệ'
                  : batchStatusUpper === 'ON_SHELF'
                  ? 'Đang bày bán quầy kệ siêu thị'
                  : batchStatusUpper === 'SOLD'
                  ? 'Đã bán hết tại quầy thu ngân POS'
                  : batchStatusUpper === 'ASSIGNED_PENDING'
                  ? 'Chờ tài xế xác nhận nhận chuyến'
                  : hasSelectedPlate
                  ? 'Đã phân xe • Chờ bốc hàng'
                  : 'Chờ phân xe'}
              </span>
            </div>
            <h3 className="text-lg sm:text-xl font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] mt-1.5">
              {selectedBatch?.product_name}
            </h3>
          </div>

          {isRecalled ? (
            <div className="px-4 py-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs font-bold text-red-600 dark:text-red-400 flex items-center gap-2">
              <AlertTriangle size={16} className="text-red-500 shrink-0" />
              <span>
                LỆNH THU HỒI KHẨN CẤP ĐANG CÓ HIỆU LỰC — Toàn bộ tem niêm phong và mã QR tiêu dùng của lô hàng này đã bị hủy hiệu lực. Cấm xuất bến, cấm lưu thông trên đường, cấm bày bán và cấm thanh toán tại quầy thu ngân.
              </span>
            </div>
          ) : !isMovingOrDone ? (
            <div className="px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs font-semibold text-amber-700 dark:text-amber-300">
              Chuyến xe chưa khởi hành — Chỉ hiển thị thông tin lô hàng & khối lượng. Dữ liệu nhiệt độ, khí sinh học sẽ tự động hiển thị thời gian thực khi xe rời bến.
            </div>
          ) : null}
        </div>

        {isRecalled && (
          <div className="mt-4 p-4 rounded-lg bg-red-500/[0.04] dark:bg-red-950/20 border-2 border-red-500/30 text-left">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-red-500/20">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-ping" />
                <h4 className="text-xs sm:text-sm font-semibold text-red-600 dark:text-red-400 uppercase tracking-wide">
                  Hồ sơ lý do phát lệnh thu hồi từ cổng kiểm duyệt QC
                </h4>
              </div>
              <span className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400">
                Người lập biên bản: <strong className="text-[#1A1A1A] dark:text-[#F5F5F5]">{recallInspector}</strong>
              </span>
            </div>

            <div className="mt-3">
              <div className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
                Lý do & Nội dung từ chối nghiệm thu:
              </div>
              <div className="p-3 rounded-xl bg-white dark:bg-[#1C140F] border border-red-500/20 text-xs sm:text-[13px] font-semibold text-red-700 dark:text-red-300 leading-relaxed shadow-sm">
                "{recallReason}"
              </div>
            </div>

            <div className="mt-3 pt-2.5 border-t border-red-500/15 flex flex-wrap items-center justify-between gap-3 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-red-600 text-white tabular-nums font-bold text-[10px]">
                  SEAL_VOID
                </span>
                <span className="text-neutral-600 dark:text-neutral-300 font-medium">
                  Hủy tem QR toàn bộ 100% sản phẩm thuộc lô
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-neutral-900 text-amber-300 tabular-nums font-bold text-[10px]">
                  REDIS BLACKLIST
                </span>
                <span className="text-neutral-600 dark:text-neutral-300 font-medium">
                  Khóa quẹt POS thu ngân & Phát lệnh hồi hương về Nông trại
                </span>
              </div>
            </div>
          </div>
        )}

        <div className="mt-4 pt-3.5 border-t border-orange-950/5 dark:border-orange-500/10 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <span className="text-neutral-400 block">Tải trọng & Số lượng</span>
            <strong className="text-sm font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] block">
              {selectedWeightKg > 0 ? `${selectedWeightKg.toFixed(0)} kg` : '—'}
            </strong>
            <span className="text-[11px] text-neutral-500 dark:text-neutral-400 font-medium">
              {selectedPackageCount > 0
                ? `${selectedPackageCount} thùng (${selectedWeightPerPackage} kg/thùng)`
                : 'Chưa khai báo số thùng'}
            </span>
          </div>
          <div>
            <span className="text-neutral-400 block">Quy cách & Xuất xứ</span>
            <strong className="text-sm font-bold text-[#1A1A1A] dark:text-[#F5F5F5] line-clamp-1 block">
              {selectedPackageUnit}
            </strong>
            <span className="text-[11px] text-neutral-500 dark:text-neutral-400 line-clamp-1">
              {selectedBatch?.farm_name || 'Chưa cập nhật'}
            </span>
          </div>
          <div>
            <span className="text-neutral-400 block">Dải nhiệt bảo quản chuẩn</span>
            <strong className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
              {minAllowedTemp != null && maxAllowedTemp != null
                ? `${minAllowedTemp}°C – ${maxAllowedTemp}°C`
                : 'Đang đồng bộ...'}
            </strong>
          </div>
          <div>
            <span className="text-neutral-400 block">Tài xế & Phương tiện</span>
            <strong className="text-sm font-bold text-[#1A1A1A] dark:text-[#F5F5F5] line-clamp-1">
              {hasSelectedPlate
                ? `${selectedPlateRaw}${selectedDriverRaw ? ` • ${selectedDriverRaw}` : ''}`
                : 'Chưa phân công'}
            </strong>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">

        <ColdChainGaugeCard
          batchCount={batches.length}
          tempCompliancePct={tempCompliancePct}
          gasSafetyPct={gasSafetyPct}
          calculatedTti={isMovingOrDone ? calculatedTti : null}
          currentTemp={isMovingOrDone ? currentTemp : null}
          currentGas={isMovingOrDone ? currentGas : null}
          ttiDisplay={isMovingOrDone ? ttiDisplay : '—'}
          isLive={isMovingOrDone}
        />

        <FrostedHeroCard
          selectedBatch={selectedBatch}
          selectedProfile={selectedProfile}
          setActiveTab={setActiveTab}
          handleOtaSync={handleOtaSync}
          currentUser={currentUser}
        />

        <section className={`${CARD} flex flex-col justify-between`}>
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-orange-950/5 dark:border-orange-500/10">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F95716]/10 text-[#F95716]">
                  <Truck size={17} />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                    Giám sát vi khí hậu thùng xe
                  </h3>
                  <p className="text-[11px] tabular-nums font-medium text-neutral-400">
                    {selectedTransport.iot_device_id || latestTelemetry?.device_id || 'Chưa gắn thiết bị IoT'} &bull; {hasSelectedPlate ? selectedPlateRaw : 'Chưa phân công'}
                  </p>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[10.5px] font-bold ${
                  isRecalled
                    ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                    : isMovingOrDone
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isRecalled ? 'bg-red-500' : isMovingOrDone ? 'bg-emerald-500 animate-pulse' : 'bg-amber-400'
                  }`}
                />
                {isRecalled ? 'Niêm Phong Thu Hồi' : isMovingOrDone ? 'Trực Tuyến' : 'Chờ khởi hành'}
              </span>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-lg border border-orange-950/5 dark:border-orange-500/10 bg-orange-950/[0.02] dark:bg-white/[0.02]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-neutral-400 uppercase">
                    DHT22 Thùng Xe
                  </span>
                  <Thermometer size={14} className="text-[#F95716]" />
                </div>
                <div className="mt-2 text-lg font-semibold text-[#1A1A1A] dark:text-[#F5F5F5]">
                  {isMovingOrDone && currentTemp != null ? `${Number(currentTemp).toFixed(1)}°C` : '—'}
                </div>
              </div>

              <div className="p-3 rounded-lg border border-orange-950/5 dark:border-orange-500/10 bg-orange-950/[0.02] dark:bg-white/[0.02]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-neutral-400 uppercase">
                    Khí Gas MQ
                  </span>
                  <Activity size={14} className="text-[#F59E0B]" />
                </div>
                <div className="mt-2 text-lg font-semibold text-[#1A1A1A] dark:text-[#F5F5F5]">
                  {isMovingOrDone && currentGas != null ? `${Number(currentGas).toFixed(1)} ppm` : '—'}
                </div>
              </div>

              <div className="p-3 rounded-lg border border-orange-950/5 dark:border-orange-500/10 bg-orange-950/[0.02] dark:bg-white/[0.02]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-neutral-400 uppercase">
                    Tải Trọng Xe
                  </span>
                  <Box size={14} className="text-cyan-500" />
                </div>
                <div className="mt-2 text-lg font-semibold text-[#1A1A1A] dark:text-[#F5F5F5]">
                  {selectedWeightKg > 0 ? `${Number(selectedWeightKg).toFixed(0)} kg` : '—'}
                </div>
              </div>

              <div className="p-3 rounded-lg border border-orange-950/5 dark:border-orange-500/10 bg-orange-950/[0.02] dark:bg-white/[0.02]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-neutral-400 uppercase">
                    Khóa Cửa Thùng
                  </span>
                  {isMovingOrDone && (selectedTransport.door_open || latestTelemetry?.door_open) ? (
                    <Unlock size={14} className="text-red-500" />
                  ) : (
                    <Lock size={14} className="text-emerald-500" />
                  )}
                </div>
                <div
                  className={`mt-2 text-lg font-semibold ${
                    isRecalled
                      ? 'text-red-600 dark:text-red-400'
                      : !isMovingOrDone
                      ? 'text-neutral-400'
                      : (selectedTransport.door_open || latestTelemetry?.door_open)
                      ? 'text-red-500'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {isRecalled
                    ? 'Đã Niêm Phong'
                    : !isMovingOrDone
                    ? 'Chờ khởi hành'
                    : (selectedTransport.door_open || latestTelemetry?.door_open)
                    ? 'Cửa Mở'
                    : 'Đã Khóa'}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3.5 border-t border-orange-950/5 dark:border-orange-500/10 flex items-center justify-between">
            <div>
              <div className="text-[13px] font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                Hệ thống lốc lạnh phụ (Relay)
              </div>
              <div className="mt-1">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${
                    isRecalled
                      ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                      : effectiveRelay
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'bg-neutral-500/10 text-neutral-400'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isRecalled
                        ? 'bg-red-500'
                        : effectiveRelay
                        ? 'bg-emerald-500 animate-pulse'
                        : 'bg-neutral-400'
                    }`}
                  />
                  {isRecalled ? 'Ngắt toàn bộ' : effectiveRelay ? 'Hoạt động' : isMovingOrDone ? 'Đang nghỉ' : 'Chờ khởi hành'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleToggleRelay}
              disabled={!isRelayAllowed}
              className={`px-5 py-2.5 rounded-lg text-xs font-bold transition-all ${
                !isRelayAllowed
                  ? 'bg-neutral-200 dark:bg-neutral-800 text-neutral-400 cursor-not-allowed'
                  : effectiveRelay
                  ? 'bg-red-500 text-white shadow-sm cursor-pointer'
                  : 'bg-[#F95716] text-white shadow-sm hover:brightness-105 cursor-pointer'
              }`}
            >
              {isRecalled
                ? 'Đã thu hồi / Dừng'
                : !isMovingOrDone
                ? 'Chờ xuất bến'
                : !isRelayAllowed
                ? 'Xe đã cập bến'
                : effectiveRelay
                ? 'Dừng kích hoạt'
                : 'Kích hoạt'}
            </button>
          </div>
        </section>
      </div>

      <MetricCardsGrid
        tempCompliancePct={tempCompliancePct}
        gasSafetyPct={gasSafetyPct}
        calculatedTti={isMovingOrDone ? calculatedTti : null}
        currentTemp={isMovingOrDone ? currentTemp : null}
        currentGas={isMovingOrDone ? currentGas : null}
        minAllowedTemp={minAllowedTemp}
        maxAllowedTemp={maxAllowedTemp}
        maxAllowedGas={maxAllowedGas}
        ttiDisplay={isMovingOrDone ? ttiDisplay : '—'}
        ttiDelta={isMovingOrDone ? ttiDelta : 'Chờ chuyến xe khởi hành'}
        tempStatusText={tempStatusText}
        gasStatusText={gasStatusText}
        selectedProfile={selectedProfile}
        selectedBatch={selectedBatch}
        latestTelemetry={latestTelemetry}
        isLive={isMovingOrDone}
        isHistorical={isHistorical}
        tempSpikeCount={tempSpikeCount}
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className={`${CARD} flex flex-col justify-between`}>
          <div className="flex items-center justify-between pb-3 border-b border-orange-950/5 dark:border-orange-500/10">
            <div>
              <h3 className="text-[15px] font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                {batchStatusUpper === 'IN_TRANSIT'
                  ? 'Biểu đồ kép vi khí hậu thời gian thực'
                  : 'Biểu đồ giám sát vi khí hậu suốt hành trình'}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] tabular-nums text-neutral-400">
                {isMovingOrDone ? `${telemetryList.length} mẫu` : 'Standby'}
              </span>
              {isMovingOrDone && typeof downloadCassandraCsv === 'function' && currentUser?.role === 'ADMIN' && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const blob = await downloadCassandraCsv();
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `telemetry_${selectedBatch?.batch_code || 'cassandra'}.csv`;
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                      setTimeout(() => URL.revokeObjectURL(url), 1000);
                    } catch (e) {
                      console.warn('CSV export error:', e);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-orange-950/5 dark:border-orange-500/10 text-[11px] font-bold text-[#1A1A1A] dark:text-[#F5F5F5] hover:text-[#F95716] cursor-pointer"
                >
                  <Download size={12} /> Xuất CSV
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 min-h-[380px] w-full flex items-center justify-center">
            {isMovingOrDone ? (
              <DualAxisTelemetryChart
                telemetryList={telemetryList}
                profile={selectedProfile}
                isDark={isDark}
              />
            ) : (
              <div className="flex-1 min-h-[380px] w-full flex flex-col items-center justify-center p-8 text-center bg-neutral-50/50 dark:bg-white/[0.01] rounded-lg border border-dashed border-neutral-300 dark:border-neutral-800">
                <div className="w-12 h-12 rounded-lg bg-orange-500/10 text-[#F95716] flex items-center justify-center mb-3">
                  <Activity size={24} />
                </div>
                <div className="text-sm font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                  Chưa có dữ liệu vi khí hậu thời gian thực
                </div>
                <p className="text-xs text-neutral-400 max-w-sm mt-1 leading-relaxed">
                  Lô hàng{' '}
                  <span className="tabular-nums font-bold text-[#F95716]">
                    {selectedBatch?.batch_code}
                  </span>{' '}
                  chưa mở cửa thùng xe nhận hàng. Dữ liệu nhiệt độ DHT22, độ ẩm và nồng độ khí MQ-4 sẽ tự động kích hoạt ngay khi tài xế mở cửa thùng xe tiếp nhận lô hàng.
                </p>
                <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-neutral-200/60 dark:bg-neutral-800 text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                  Trạng thái: Lưu kho &bull; Standby
                </div>
              </div>
            )}
          </div>
        </div>

        <div className={CARD}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-[15px] font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
              Hành trình chuỗi cung ứng
            </h3>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-lg ${
                blockchainVerification?.chainValid === true
                  ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
                  : blockchainVerification
                  ? 'text-amber-600 dark:text-amber-400 bg-amber-500/10'
                  : 'text-neutral-500 bg-neutral-500/10'
              }`}
            >
              {blockchainVerification?.chainValid === true
                ? 'Đã Xác Thực'
                : blockchainVerification
                ? 'Cần Kiểm Tra'
                : 'Đang Đối Soát'}
            </span>
          </div>
          <SupplyChainGraphView
            batch={selectedBatch}
            latestTelemetry={latestTelemetry}
            currentTemp={currentTemp}
            currentGas={currentGas}
          />
        </div>
      </div>

      {onSelectBatch && (
        <div className="pt-6 pb-2 border-t border-orange-950/5 dark:border-orange-500/10 flex justify-center">
          <button
            type="button"
            onClick={() => {
              onSelectBatch(null);
              document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' });
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-lg border border-neutral-300 dark:border-neutral-700 hover:border-[#F95716] text-xs font-bold text-neutral-600 dark:text-neutral-300 hover:text-[#F95716] transition-all bg-white dark:bg-[#1C140F] shadow-sm hover:shadow cursor-pointer"
          >
            <ChevronLeft size={16} /> Quay lại danh sách tất cả các lô hàng
          </button>
        </div>
      )}
    </div>
  );
}
