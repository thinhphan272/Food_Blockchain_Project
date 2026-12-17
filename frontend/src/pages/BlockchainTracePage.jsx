import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  QrCode,
  ArrowUpRight,
  AlertTriangle,
  Box,
  ShieldCheck,
  Database,
} from '../components/MomentumIcons';
import { verifyBlockchainIntegrity, traceByCode } from '../services/api';
import { resolveFoodBatchMedia, CONSUMER_LOGIN_BG } from '../utils/foodMediaResolver';
import { formatBatchStatusVi, formatRoleVi, sanitizeTechnicalTokensVi } from '../utils/formatters';

const formatLedgerEventLabel = (eventType) => {
  const key = String(eventType || '').toUpperCase();
  if (key.includes('CONFIRM_RECALL')) return 'Nông trại xác nhận thu hồi';
  if (key.includes('QC') && key.includes('REJECT')) return 'Kiểm định không đạt — Thu hồi';
  if (key.includes('QC')) return 'Nghiệm thu cổng kiểm định';
  if (key.includes('RECALL')) return 'Kích hoạt lệnh thu hồi khẩn cấp';
  if (key.includes('UNAUTHORIZED_DOOR') || key.includes('BREACH')) return 'Cảnh báo mở cửa thùng xe trái phép';
  if (key.includes('GENESIS')) return 'Khởi tạo lô hàng tại nông trại';
  if (key.includes('DEPARTED')) return 'Xe lạnh xuất bến vận chuyển';
  if (key.includes('ARRIVED')) return 'Xe lạnh cập bến siêu thị';
  if (key.includes('COLD_CHAIN') || key.includes('OTA') || key.includes('DRIVER')) return 'Cập nhật hành trình vận tải';
  if (key.includes('SHELF')) return 'Trưng bày quầy kệ siêu thị';
  if (key.includes('POS') || key.includes('SOLD')) return 'Thanh toán bán lẻ & hủy tem';
  return 'Cập nhật sổ cái chuỗi cung ứng';
};

export default function BlockchainTracePage({
  batches = [],
  onSelectBatch,
  currentUser,
  selectedBatch,
  recallReason,
  setRecallReason,
  handleEmergencyRecall,
  recallResult,
}) {
  const CARD =
    'rounded-xl border border-white/75 bg-white/60 p-6 shadow-[0_6px_28px_rgba(26,20,14,0.05)] backdrop-blur-xl dark:border-orange-500/15 dark:bg-[#1C140F]/70';

  const [batchSearchTerm, setBatchSearchTerm] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('ALL');
  const [ledgerData, setLedgerData] = useState(null);
  const [neo4jTrace, setNeo4jTrace] = useState(null);
  const [loadingTraceDetails, setLoadingTraceDetails] = useState(false);
  const [submittingRecall, setSubmittingRecall] = useState(false);

  const formatSafeDateTime = (raw) => {
    if (!raw) return '—';
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('vi-VN');
  };

  useEffect(() => {
    const code = selectedBatch?.batch_code;
    if (!code) {
      setLedgerData(null);
      setNeo4jTrace(null);
      return;
    }
    let cancelled = false;
    setLoadingTraceDetails(true);
    Promise.allSettled([verifyBlockchainIntegrity(code), traceByCode(code, { readonly: true })])
      .then(([bcRes, traceRes]) => {
        if (cancelled) return;
        if (bcRes.status === 'fulfilled') setLedgerData(bcRes.value);
        else setLedgerData(null);
        if (traceRes.status === 'fulfilled') setNeo4jTrace(traceRes.value);
        else setNeo4jTrace(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingTraceDetails(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedBatch?.batch_code, selectedBatch?.status]);

  const hasSelectedBatch = Boolean(selectedBatch?.batch_code);
  const selectedMedia = hasSelectedBatch ? resolveFoodBatchMedia(selectedBatch) : null;
  const isAdmin = currentUser?.role === 'ADMIN';
  const canIssueRecall = ['ADMIN', 'QC_INSPECTOR'].includes(
    String(currentUser?.role || '').toUpperCase()
  );

  const filteredBatches = React.useMemo(() => {
    return (batches || []).filter((b) => {
      const q = batchSearchTerm.trim().toLowerCase();
      const matchSearch =
        !q ||
        (b.batch_code && b.batch_code.toLowerCase().includes(q)) ||
        (b.product_name && b.product_name.toLowerCase().includes(q)) ||
        (b.productName && b.productName.toLowerCase().includes(q)) ||
        (b.farm_name && b.farm_name.toLowerCase().includes(q)) ||
        (b.farmName && b.farmName.toLowerCase().includes(q));

      const st = String(b.status || '').toUpperCase();
      const isRecalled = st.includes('RECALL') || st === 'QC_REJECTED';
      if (statusFilter === 'RECALLED') return matchSearch && isRecalled;
      if (statusFilter === 'ACTIVE') return matchSearch && !isRecalled;
      return matchSearch;
    });
  }, [batches, batchSearchTerm, statusFilter]);

  const recalledCount = React.useMemo(() => {
    return (batches || []).filter((b) => {
      const st = String(b.status || '').toUpperCase();
      return st.includes('RECALL') || st === 'QC_REJECTED';
    }).length;
  }, [batches]);

  const activeCount = batches.length - recalledCount;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1A1A1A] dark:text-[#F5F5F5]">
            Minh bạch sổ cái Blockchain & lệnh thu hồi khẩn cấp
          </h2>
        </div>
      </div>

      {batches.length > 0 && (
        <div className={`${CARD} space-y-3.5`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2.5 border-b border-orange-950/5 dark:border-orange-500/10">
            <div>
              <span className="text-xs font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                Chọn lô hàng để tra cứu & thực thi lệnh:
              </span>
              <div className="text-[11px] text-neutral-400 mt-0.5">
                Đang chọn: <strong className="tabular-nums text-[#F95716]">{selectedBatch?.batch_code || 'Chưa chọn'}</strong>
                {selectedBatch?.product_name ? ` • ${selectedBatch.product_name}` : ''}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={batchSearchTerm}
                onChange={(e) => setBatchSearchTerm(e.target.value)}
                placeholder="Tìm mã lô, tên thực phẩm, nông trại..."
                className="w-full sm:w-64 rounded-lg border border-orange-950/10 bg-orange-950/[0.02] dark:border-orange-500/10 dark:bg-white/[0.02] px-3.5 py-1.5 text-xs focus:outline-none focus:border-[#F95716]"
              />
              {batchSearchTerm && (
                <button
                  type="button"
                  onClick={() => setBatchSearchTerm('')}
                  className="text-xs text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 cursor-pointer"
                >
                  Xóa
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                statusFilter === 'ALL'
                  ? 'bg-[#F95716] text-white shadow-sm'
                  : 'bg-orange-950/[0.03] dark:bg-white/[0.03] text-neutral-500 hover:text-[#1A1A1A]'
              }`}
            >
              Tất cả ({batches.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('ACTIVE')}
              className={`px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                statusFilter === 'ACTIVE'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-orange-950/[0.03] dark:bg-white/[0.03] text-neutral-500 hover:text-[#1A1A1A]'
              }`}
            >
              Đang lưu hành ({activeCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('RECALLED')}
              className={`px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                statusFilter === 'RECALLED'
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'bg-orange-950/[0.03] dark:bg-white/[0.03] text-neutral-500 hover:text-[#1A1A1A]'
              }`}
            >
              Đã thu hồi ({recalledCount})
            </button>
          </div>

          {filteredBatches.length === 0 ? (
            <div className="text-center py-6 text-neutral-400 text-xs">
              Không tìm thấy lô hàng nào phù hợp với bộ lọc &quot;{batchSearchTerm}&quot;.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5 max-h-[300px] overflow-y-auto pr-1">
              {filteredBatches.map((b) => {
                const isSelected = selectedBatch?.batch_code === b.batch_code;
                const st = String(b.status || '').toUpperCase();
      const isRecalled = st.includes('RECALL') || st === 'QC_REJECTED';

                return (
                  <button
                    type="button"
                    key={b.batch_code}
                    onClick={() => onSelectBatch && onSelectBatch(b)}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                      isSelected
                        ? 'border-[#F95716] bg-[#F95716]/[0.08] shadow-sm ring-1 ring-[#F95716]'
                        : isRecalled
                        ? 'border-red-500/30 bg-red-500/[0.03] hover:border-red-500/60'
                        : 'border-orange-950/5 dark:border-orange-500/10 hover:border-[#F95716]/30 bg-orange-950/[0.01]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span className="text-xs tabular-nums font-bold text-[#F95716] truncate">
                        {b.batch_code}
                      </span>
                      {isRecalled ? (
                        <span className="text-[9.5px] px-2 py-0.5 rounded-lg bg-red-600 text-white font-semibold shrink-0">
                          THU HỒI
                        </span>
                      ) : (
                        <span className="text-[9.5px] px-1.5 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold shrink-0">
                          LƯU HÀNH
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-bold text-[#1A1A1A] dark:text-[#F5F5F5] truncate">
                      {b.product_name || b.productName}
                    </div>
                    <div className="text-[10.5px] text-neutral-400 truncate">
                      {b.farm_name || b.farmName || 'Nông trại công nghệ cao'}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">

        <div className="relative overflow-hidden rounded-xl border border-orange-950/10 dark:border-orange-500/20 shadow-[0_12px_36px_rgba(0,0,0,0.08)] p-6 sm:p-7 text-white flex flex-col justify-between min-h-[260px]">
          <div className="absolute inset-0 z-0 pointer-events-none">
            <img
              src={CONSUMER_LOGIN_BG}
              alt="SmartChain Consumer Portal Background"
              className="w-full h-full object-cover object-center filter brightness-[0.8] contrast-[1.05]"
            />
            <div className="absolute inset-0 bg-gradient-to-tr from-black/90 via-black/75 to-[#F95716]/45" />
          </div>

          <div className="relative z-10 space-y-2">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F95716] text-white shadow-md">
                <QrCode size={18} />
              </span>
              <h3 className="text-base sm:text-lg font-semibold text-white">
                Cổng thông tin khách hàng (Public Traceability)
              </h3>
            </div>
            <p className="text-xs text-white/85 leading-relaxed">
              Mở giao diện tra cứu dành cho người tiêu dùng quét mã QR tại siêu thị để kiểm tra chứng nhận VietGAP, biểu đồ nhiệt độ 72h và chữ ký số ECDSA.
            </p>
          </div>

          <div className="relative z-10 mt-5">
            {!hasSelectedBatch ? (
              <div className="p-5 rounded-lg bg-black/45 backdrop-blur-xl border border-white/20 text-center space-y-2">
                <div className="w-10 h-10 rounded-xl bg-[#F95716]/25 text-[#F95716] flex items-center justify-center mx-auto border border-[#F95716]/40">
                  <Box size={18} />
                </div>
                <div className="text-xs font-bold text-white">
                  Chưa chọn lô hàng
                </div>
                <p className="text-[11px] text-white/75">
                  Vui lòng chọn một lô hàng tại Trang Tổng Quan để hiển thị đường dẫn tra cứu nguồn gốc tương ứng.
                </p>
              </div>
            ) : (
              <div className="p-4 rounded-lg bg-black/45 backdrop-blur-xl border border-white/25 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3.5">
                  <div className="h-14 w-14 rounded-lg overflow-hidden border border-white/30 shrink-0 shadow-md">
                    <img
                      src={selectedMedia.thumb}
                      alt={selectedBatch.product_name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div>
                    <div className="text-[11px] text-white/75">Đường dẫn truy xuất lô hiện tại</div>
                    <div className="text-xs tabular-nums font-bold text-amber-300 mt-0.5">
                      /trace/{selectedBatch.batch_code}
                    </div>
                    <div className="text-xs font-bold text-white mt-0.5">
                      {selectedBatch.product_name}
                    </div>
                  </div>
                </div>
                <Link
                  to={`/trace/${encodeURIComponent(selectedBatch.batch_code)}?readonly=1`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-gradient-to-r from-[#F95716] to-[#DC460A] hover:from-[#EA4E10] hover:to-[#C83D08] text-white text-xs font-semibold shadow-lg hover:scale-105 transition-all shrink-0"
                >
                  <span>Mở cổng tra cứu</span>
                  <ArrowUpRight size={14} />
                </Link>
              </div>
            )}
          </div>
        </div>

        {canIssueRecall ? (
          <div className={`${CARD} space-y-4 border-red-500/20`}>
            <div className="flex items-center gap-2 text-red-500">
              <AlertTriangle size={18} />
              <h3 className="text-base font-bold">Lệnh thu hồi khẩn cấp</h3>
            </div>

            {!hasSelectedBatch ? (
              <div className="p-6 rounded-lg bg-neutral-50 dark:bg-white/[0.02] border border-dashed border-neutral-300 dark:border-neutral-800 text-center space-y-2">
                <div className="text-xs font-bold text-neutral-500 dark:text-neutral-300">
                  Chưa chọn lô hàng
                </div>
                <p className="text-[11px] text-neutral-400">
                  Vui lòng chọn lô hàng cần thu hồi ở danh sách phía trên trước khi kích hoạt lệnh thu hồi.
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between text-xs p-3 rounded-xl bg-red-500/[0.05] border border-red-500/20">
                  <span className="text-neutral-500 dark:text-neutral-300">Lô hàng mục tiêu:</span>
                  <strong className="tabular-nums text-red-600 dark:text-red-400">
                    {selectedBatch.batch_code} ({selectedBatch.product_name})
                  </strong>
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-400 block mb-1.5">
                    Lý do thu hồi khẩn cấp *
                  </label>
                  <input
                    type="text"
                    value={recallReason}
                    onChange={(e) => setRecallReason(e.target.value)}
                    placeholder="Nhập lý do thu hồi khẩn cấp..."
                    className="w-full rounded-lg border border-red-500/20 bg-red-500/[0.02] p-3 text-xs focus:outline-none focus:border-red-500"
                  />
                </div>

                <button
                  type="button"
                  disabled={submittingRecall || !recallReason || !recallReason.trim()}
                  onClick={async () => {
                    if (submittingRecall) return;
                    setSubmittingRecall(true);
                    try {
                      await handleEmergencyRecall();
                    } finally {
                      setSubmittingRecall(false);
                    }
                  }}
                  className="w-full rounded-lg bg-red-500 p-3.5 text-xs font-semibold text-white shadow-lg shadow-red-500/25 hover:bg-red-600 transition-all disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                >
                  {submittingRecall ? 'ĐANG PHÁT LỆNH...' : 'PHÁT LỆNH THU HỒI TOÀN HỆ THỐNG'}
                </button>

                {recallResult && (
                  <div className="p-4 rounded-lg bg-red-500/10 border border-red-500/30 text-xs space-y-1.5">
                    <div className="font-semibold text-red-500">
                      <span>ĐÃ PHONG TỎA LÔ HÀNG ({selectedBatch.batch_code})</span>
                    </div>
                    <div className="text-neutral-600 dark:text-neutral-300">
                      Các điểm bán bị ảnh hưởng:{' '}
                      <strong>
                        {(
                          recallResult.affectedStores ||
                          recallResult.neo4jRecallReport?.affectedSupermarkets ||
                          []
                        ).length > 0
                          ? (
                              recallResult.affectedStores ||
                              recallResult.neo4jRecallReport?.affectedSupermarkets
                            ).join(', ')
                          : 'Chưa ghi nhận điểm bán nào trong đồ thị chuỗi cung ứng'}
                      </strong>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          <div className={`${CARD} space-y-4 border-emerald-500/20`}>
            <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
              <Box size={18} />
              <h3 className="text-base font-bold">Xác thực sổ cái minh bạch (chỉ đọc)</h3>
            </div>
            {hasSelectedBatch && (
              <div className="p-3.5 rounded-lg bg-orange-950/[0.02] dark:bg-white/[0.03] border border-orange-950/5 dark:border-orange-500/10 text-xs space-y-1">
                <div>
                  Mã lô đang xem: <strong className="text-[#F95716]">{selectedBatch.batch_code}</strong>
                </div>
                <div>
                  Trạng thái hiện tại: <strong>{formatBatchStatusVi(selectedBatch.status || 'CREATED')}</strong>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {hasSelectedBatch && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className={`${CARD} space-y-4`}>
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-orange-950/5 dark:border-orange-500/10">
              <div className="flex items-center gap-2">
                <ShieldCheck size={18} className="text-[#F95716]" />
                <h3 className="text-sm sm:text-base font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                  Sổ cái Blockchain bất biến ({ledgerData?.totalBlocks ?? ledgerData?.blocks?.length ?? 0} khối)
                </h3>
              </div>
              <span
                className={`text-[10.5px] font-bold px-2.5 py-0.5 rounded-lg ${
                  loadingTraceDetails
                    ? 'bg-neutral-500/10 text-neutral-500'
                    : ledgerData?.chainValid === true
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : 'bg-red-500/10 text-red-600'
                }`}
              >
                {loadingTraceDetails
                  ? 'Đang đối soát...'
                  : ledgerData?.chainValid === true
                  ? 'ECDSA Hợp Lệ 100%'
                  : 'Cần Kiểm Tra Chữ Ký'}
              </span>
            </div>

            {Array.isArray(ledgerData?.blocks) && ledgerData.blocks.length > 0 ? (
              <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
                {ledgerData.blocks.map((blk, idx) => (
                  <div
                    key={blk.currentHash || blk.current_hash || idx}
                    className="p-3.5 rounded-lg border border-orange-950/5 dark:border-orange-500/10 bg-orange-950/[0.02] dark:bg-white/[0.02] text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#F95716]">
                        Khối #{blk.blockIndex ?? blk.index ?? idx} &bull; {formatLedgerEventLabel(blk.eventType || blk.event_type)}
                      </span>
                      <span className="text-[10.5px] text-neutral-400 tabular-nums">
                        {formatSafeDateTime(blk.timestamp)}
                      </span>
                    </div>
                    <div className="text-[11.5px] text-neutral-600 dark:text-neutral-300">
                      Tác nhân ký số: <strong>{blk.actorName || blk.actor || 'Hệ thống'}</strong> ({formatRoleVi(blk.actorRole || blk.actor_role || 'SYSTEM')})
                    </div>
                    {blk.details && (
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400">{sanitizeTechnicalTokensVi(blk.details)}</div>
                    )}
                    <div className="tabular-nums text-[10px] text-neutral-400 break-all pt-1 border-t border-orange-950/5 dark:border-white/5">
                      Mã băm: {blk.currentHash || blk.current_hash || '—'}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-xs text-neutral-400">
                {loadingTraceDetails ? 'Đang tải danh sách Block từ MongoDB...' : 'Chưa có Block nào cho lô hàng này.'}
              </div>
            )}
          </div>

          <div className={`${CARD} space-y-4`}>
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-orange-950/5 dark:border-orange-500/10">
              <div className="flex items-center gap-2">
                <Database size={18} className="text-amber-500" />
                <h3 className="text-sm sm:text-base font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                  Đồ thị phả hệ Neo4j (Lineage Graph)
                </h3>
              </div>
              <span className="text-[10.5px] tabular-nums font-bold px-2.5 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400">
                {neo4jTrace?.neo4jGraph?.mode || (neo4jTrace?.neo4jGraph ? 'LIVE' : 'ĐANG TẢI')}
              </span>
            </div>

            {neo4jTrace?.neo4jGraph?.edges?.length > 0 || neo4jTrace?.neo4jGraph?.nodes?.length > 0 ? (
              <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(neo4jTrace.neo4jGraph.nodes || []).map((nd, idx) => (
                    <div
                      key={nd.id || idx}
                      className="p-2.5 rounded-xl border border-orange-950/5 dark:border-white/10 bg-orange-950/[0.02] dark:bg-white/[0.02]"
                    >
                      <span className="text-[10px] tabular-nums font-bold uppercase text-[#F95716]">
                        {nd.type || (Array.isArray(nd.labels) ? nd.labels[0] : nd.label) || 'NODE'}
                      </span>
                      <div className="font-bold text-[#1A1A1A] dark:text-[#F5F5F5] truncate mt-0.5">
                        {nd.name || nd.label || nd.code || nd.id}
                      </div>
                    </div>
                  ))}
                </div>
                {(neo4jTrace.neo4jGraph.edges || []).length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-orange-950/5 dark:border-white/10">
                    <div className="text-[10.5px] font-bold uppercase text-neutral-400">Quan hệ chuỗi cung ứng:</div>
                    {neo4jTrace.neo4jGraph.edges.map((ed, eIdx) => (
                      <div key={eIdx} className="tabular-nums text-[11px] px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-white/[0.04]">
                        {ed.from} <span className="text-[#F95716] font-bold">-[{ed.type || ed.label}]-&gt;</span> {ed.to}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center py-8 text-xs text-neutral-400">
                {loadingTraceDetails
                  ? 'Đang truy vấn đồ thị Neo4j...'
                  : 'Chưa ghi nhận cạnh liên kết phả hệ Neo4j cho lô này.'}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
