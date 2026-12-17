import React, { useState, useEffect, useMemo } from 'react';
import { ShieldCheck, CheckSquare, Layers, Truck, Box, CheckCircle, AlertTriangle } from '../components/MomentumIcons';
import { formatBatchStatusVi, formatRoleVi, formatShelfLifeVi } from '../utils/formatters';

export default function QcInspectionPage({
  batches = [],
  onSelectBatch,
  currentUser,
  selectedBatch,
  handleRunQcAudit,
  qcAuditResult,
  calculatedTti = null,
  qcSignatureNote,
  setQcSignatureNote,
  handleApproveQc,
}) {
  const CARD =
    'rounded-xl border border-white/75 bg-white/60 p-6 shadow-[0_6px_28px_rgba(26,20,14,0.05)] backdrop-blur-xl dark:border-orange-500/15 dark:bg-[#1C140F]/70';

  const [qcTab, setQcTab] = useState('pending');
  const [submittingQc, setSubmittingQc] = useState(false);

  const pendingBatches = useMemo(() => {
    return batches.filter((b) => {
      const st = String(b.status || '').toUpperCase();
      return st === 'DELIVERED' || st === 'ARRIVED_AT_STORE' || st === 'IN_TRANSIT';
    });
  }, [batches]);

  const completedBatches = useMemo(() => {
    return batches.filter((b) => {
      const st = String(b.status || '').toUpperCase();
      return (
        st === 'QC_ACCEPTED' ||
        st === 'QC_REJECTED' ||
        st === 'ON_SHELF' ||
        st === 'SOLD' ||
        st === 'RECALL_PENDING_PRODUCER' ||
        st === 'RECALLED'
      );
    });
  }, [batches]);

  const displayedBatches = qcTab === 'pending' ? pendingBatches : completedBatches;

  useEffect(() => {
    if (!selectedBatch || !onSelectBatch) return;
    const allQcBatches = [...pendingBatches, ...completedBatches];
    const existsInQc = allQcBatches.some((b) => b.batch_code === selectedBatch.batch_code);
    if (!existsInQc) {
      onSelectBatch(null);
    }
  }, [pendingBatches, completedBatches, selectedBatch, onSelectBatch]);

  return (
    <div className="space-y-6">

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1A1A1A] dark:text-[#F5F5F5]">
            Kiểm định chất lượng &amp; cổng KCS TTI (Arrhenius)
          </h2>
          <p className="text-xs text-neutral-400 mt-1">
            Nhân sự: <span className="font-bold text-[#F95716]">{currentUser?.fullName || currentUser?.username || 'Kiểm định viên'}</span> ({formatRoleVi(currentUser?.role || 'QC_INSPECTOR')})
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            if (submittingQc) return;
            setSubmittingQc(true);
            try {
              await handleRunQcAudit();
            } finally {
              setSubmittingQc(false);
            }
          }}
          disabled={!selectedBatch || submittingQc}
          className="px-5 py-2.5 rounded-lg bg-[#F95716] text-white text-xs font-bold shadow-md hover:brightness-105 transition-all disabled:opacity-40 cursor-pointer self-start sm:self-auto flex items-center gap-2"
        >
          <ShieldCheck size={16} />
          <span>Kiểm toán TTI 72h ngay</span>
        </button>
      </div>

      <div className="p-4 rounded-lg bg-orange-500/[0.06] border border-[#F95716]/20 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[#F95716] text-white font-bold">
            i
          </span>
          <span className="text-[#1A1A1A] dark:text-[#F5F5F5]">
            <strong>Luồng nghiệp vụ KCS:</strong> Lô hàng được Nông trại xuất phát &rarr; Xe lạnh IoT vận chuyển &rarr; Cập bến cổng kho &rarr; KCS thẩm định nhiệt độ TTI & ký duyệt &rarr; Chuyển sang Quản lý kệ để xếp quầy bán.
          </span>
        </div>
        <div className="text-[11px] tabular-nums text-neutral-400 shrink-0">
          * Các lô hàng còn ở nông trại chưa xuất phát sẽ không xuất hiện tại cổng kiểm định này.
        </div>
      </div>

      <div className={`${CARD} space-y-4`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-orange-950/5 dark:border-orange-500/10">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setQcTab('pending')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                qcTab === 'pending'
                  ? 'bg-[#F95716] text-white shadow-sm'
                  : 'bg-orange-950/[0.04] dark:bg-white/[0.05] text-neutral-500 hover:text-[#1A1A1A] dark:hover:text-white'
              }`}
            >
              Lô hàng chờ KCS ({pendingBatches.length})
            </button>
            <button
              type="button"
              onClick={() => setQcTab('completed')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                qcTab === 'completed'
                  ? 'bg-[#F95716] text-white shadow-sm'
                  : 'bg-orange-950/[0.04] dark:bg-white/[0.05] text-neutral-500 hover:text-[#1A1A1A] dark:hover:text-white'
              }`}
            >
              Lịch sử đã nghiệm thu ({completedBatches.length})
            </button>
          </div>

          <div className="text-xs">
            <span className="text-neutral-400">Đang chọn kiểm định: </span>
            <span className="tabular-nums font-bold text-[#F95716]">
              {selectedBatch?.batch_code || 'Chưa chọn'}
            </span>
          </div>
        </div>

        {displayedBatches.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
            {displayedBatches.map((b) => {
              const isSelected = selectedBatch?.batch_code === b.batch_code;
              const st = String(b.status || 'CREATED').toUpperCase();
              let stText = 'Chờ kiểm';
              let stColor = 'bg-neutral-500/10 text-neutral-500';

              if (st.includes('RECALL')) {
                stText = 'Đã thu hồi';
                stColor = 'bg-red-600 text-white font-semibold';
              } else if (st === 'DELIVERED' || st === 'ARRIVED_AT_STORE') {
                stText = 'Đã cập bến (Chờ KCS)';
                stColor = 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 font-bold';
              } else if (st === 'IN_TRANSIT') {
                stText = 'Xe đang tới kho';
                stColor = 'bg-purple-500/15 text-purple-600 font-bold';
              } else if (st === 'QC_ACCEPTED') {
                stText = 'Đã duyệt đạt chuẩn';
                stColor = 'bg-emerald-500/15 text-emerald-600 font-bold';
              } else if (st === 'ON_SHELF') {
                stText = 'Đã duyệt & Đang trên kệ';
                stColor = 'bg-emerald-500/15 text-emerald-600 font-bold';
              } else if (st === 'SOLD') {
                stText = 'Đã duyệt & Đã bán lẻ';
                stColor = 'bg-blue-500/15 text-blue-600 font-bold';
              } else if (st === 'QC_REJECTED') {
                stText = 'Đã từ chối nhận';
                stColor = 'bg-red-500/15 text-red-600 font-bold';
              }

              const vehicle =
                b.transportJourney?.vehicle_plate ||
                b.transport_journey?.vehicle_plate ||
                b.transport_vehicle_plate ||
                b.vehicle_plate ||
                b.vehiclePlate ||
                'Xe lạnh IoT';

              return (
                <button
                  type="button"
                  key={b.batch_code}
                  onClick={() => onSelectBatch && onSelectBatch(b)}
                  className={`p-4 rounded-lg border text-left transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                    isSelected
                      ? 'border-[#F95716] bg-[#F95716]/[0.08] shadow-sm ring-1 ring-[#F95716]'
                      : 'border-orange-950/5 dark:border-orange-500/10 hover:border-[#F95716]/40 bg-orange-950/[0.01] hover:bg-orange-950/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span className="text-xs tabular-nums font-bold text-[#F95716] truncate">
                      {b.batch_code}
                    </span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-lg shrink-0 ${stColor}`}>
                      {stText}
                    </span>
                  </div>

                  <div>
                    <div className="text-xs font-bold text-[#1A1A1A] dark:text-[#F5F5F5] line-clamp-1">
                      {b.product_name || b.productName}
                    </div>
                    <div className="text-[11px] text-neutral-400 line-clamp-1 mt-0.5">
                      Nông trại: {b.farm_name || b.farmName || 'Chưa cập nhật'}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-orange-950/5 dark:border-orange-500/10 flex items-center justify-between text-[10.5px] text-neutral-400">
                    <span className="flex items-center gap-1 tabular-nums">
                      <Truck size={12} className="text-[#F95716]" />
                      {vehicle}
                    </span>
                    <span className="font-semibold text-[#1A1A1A] dark:text-neutral-300">
                      {Number(b.total_weight_kg || b.weight_kg || 0)} kg
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-8 text-neutral-400 text-xs">
            {qcTab === 'pending'
              ? 'Hiện không có lô hàng nào đang chờ kiểm định tại cổng tiếp nhận. Khi tài xế xe lạnh khởi hành hoặc giao hàng tới cổng kho (IN_TRANSIT / ARRIVED_AT_STORE), lô hàng sẽ tự động xuất hiện tại đây.'
              : 'Chưa có lịch sử lô hàng nào được kiểm định.'}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">

        <div className={`${CARD} xl:col-span-2 space-y-4`}>
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
              Kết quả đối soát toàn vẹn chuỗi lạnh lô {selectedBatch?.batch_code || '---'}
            </h3>
            {selectedBatch && (
              <span className="text-xs tabular-nums text-neutral-400">
                Nguồn: {selectedBatch.farm_name || selectedBatch.farmName}
              </span>
            )}
          </div>

          {qcAuditResult ? (() => {
            const rawTti =
              qcAuditResult.freshness_score ??
              qcAuditResult.ttiScore ??
              qcAuditResult.aiTtiEvaluation?.ttiFreshnessScore ??
              calculatedTti;
            const hasTti = rawTti != null && Number.isFinite(Number(rawTti));
            const numericTti = hasTti ? Number(rawTti) : null;
            const breachCount = Number(qcAuditResult.breachCount ?? qcAuditResult.violations_count ?? 0);
            const isMerkleFailed = qcAuditResult.merkle_valid === false;
            const backendRejected =
              Number(qcAuditResult.suggestedDiscountPercent ?? qcAuditResult.aiTtiEvaluation?.suggestedDiscountPercent ?? 0) >= 100 ||
              String(qcAuditResult.aiTtiEvaluation?.fefoPriority || qcAuditResult.fefoPriority || '').toUpperCase() === 'CRITICAL_REJECT';
            const isQualityFailed = (hasTti && numericTti < 50) || backendRejected;
            const isFailed = isQualityFailed || isMerkleFailed;
            const hasMinorWarning = !isFailed && (breachCount > 0 || (hasTti && numericTti < 80));
            const rawShelfHours =
              qcAuditResult.remainingShelfLifeHours ??
              qcAuditResult.aiTtiEvaluation?.remainingShelfLifeHours ??
              qcAuditResult.remaining_hours ??
              qcAuditResult.shelf_life_hours;
            const shelfHoursText =
              rawShelfHours != null && Number.isFinite(Number(rawShelfHours))
                ? formatShelfLifeVi(rawShelfHours)
                : '—';
            const auditDoorViolations = Array.isArray(qcAuditResult.doorViolations)
              ? qcAuditResult.doorViolations
              : Array.isArray(selectedBatch?.transport_journey?.door_violations)
              ? selectedBatch.transport_journey.door_violations
              : [];
            const doorViolationCount = Number(
              qcAuditResult.unauthorizedDoorCount ?? auditDoorViolations.length ?? 0
            );

            return (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-4 rounded-lg bg-orange-950/[0.02] dark:bg-white/[0.02] border border-orange-950/5 dark:border-orange-500/10">
                    <div className="text-[10.5px] font-bold text-neutral-400 uppercase">Điểm độ tươi TTI</div>
                    <div className="text-2xl font-semibold text-[#F95716] mt-1">
                      {hasTti ? `${numericTti.toFixed(1)}%` : '—'}
                    </div>
                    <div className="text-[10px] text-neutral-400 mt-0.5">
                      {qcAuditResult.aiTtiEvaluation?.activationEnergyJPerMol != null
                        ? `Mô hình Arrhenius Ea=${Math.round(qcAuditResult.aiTtiEvaluation.activationEnergyJPerMol / 1000)} kJ/mol`
                        : 'Mô hình Arrhenius TTI'}
                    </div>
                  </div>
                  <div className="p-4 rounded-lg bg-orange-950/[0.02] dark:bg-white/[0.02] border border-orange-950/5 dark:border-orange-500/10">
                    <div className="text-[10.5px] font-bold text-neutral-400 uppercase">Tính toàn vẹn sổ cái</div>
                    <div
                      className={`text-2xl font-semibold mt-1 ${
                        qcAuditResult.merkle_valid === true
                          ? 'text-emerald-600'
                          : qcAuditResult.merkle_valid === false
                          ? 'text-red-600'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {qcAuditResult.merkle_valid === true
                        ? 'KHỚP 100%'
                        : qcAuditResult.merkle_valid === false
                        ? 'KIỂM TRA LẠI'
                        : 'CHƯA ĐỐI SOÁT'}
                    </div>
                    <div className="text-[10px] text-neutral-400 mt-0.5">Merkle Tree xác thực toàn bộ điểm đo</div>
                  </div>
                  <div className="p-4 rounded-lg bg-orange-950/[0.02] dark:bg-white/[0.02] border border-orange-950/5 dark:border-orange-500/10">
                    <div className="text-[10.5px] font-bold text-neutral-400 uppercase">Khuyến nghị nhận hàng</div>
                    <div className={`text-sm font-semibold mt-2 leading-snug ${isFailed ? 'text-red-600' : hasMinorWarning || !hasTti ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600'}`}>
                      {qcAuditResult.recommendation || qcAuditResult.aiTtiEvaluation?.qcRecommendation || (hasTti ? 'Đang phân tích...' : 'Chưa có dữ liệu cảm biến hành trình')}
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-lg bg-orange-950/[0.02] dark:bg-white/[0.02] border border-orange-950/5 dark:border-orange-500/10 text-xs leading-relaxed tabular-nums">
                  <div>Mã băm xác thực sổ cái: {qcAuditResult.merkleRoot || qcAuditResult.merkle_root || 'Đang đồng bộ Merkle Root'}</div>
                  <div className="mt-1">
                    Số mẫu vi phạm trên đường: {breachCount} / {qcAuditResult.aiTtiEvaluation?.totalSamplesAnalyzed ?? qcAuditResult.telemetryCount ?? breachCount} điểm đo
                    {(qcAuditResult.aiTtiEvaluation?.tempBreachCount != null || qcAuditResult.aiTtiEvaluation?.humidityBreachCount != null) && (
                      <span className="text-neutral-400">
                        {' '}(Nhiệt: {qcAuditResult.aiTtiEvaluation?.tempBreachCount ?? 0}, Ẩm: {qcAuditResult.aiTtiEvaluation?.humidityBreachCount ?? 0}, Khí: {qcAuditResult.aiTtiEvaluation?.gasBreachCount ?? 0})
                      </span>
                    )}
                  </div>
                  <div className="mt-1">Thời gian lưu kệ ước tính: {shelfHoursText}</div>
                  <div className={`mt-1 font-bold ${isFailed ? 'text-red-600' : hasMinorWarning || !hasTti ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600'}`}>
                    Trạng thái:{' '}
                    {isQualityFailed
                      ? 'Không đạt chuẩn chuỗi lạnh - Cần phát lệnh thu hồi về nông trại.'
                      : isMerkleFailed
                      ? `Sai lệch toàn vẹn sổ cái Blockchain / Merkle Root (TTI đạt ${hasTti ? numericTti.toFixed(1) : '—'}%) - Cần đối soát hoặc thu hồi.`
                      : !hasTti
                      ? 'Chưa ghi nhận dữ liệu cảm biến hành trình — KCS kiểm tra cảm quan trước khi quyết định.'
                      : hasMinorWarning
                      ? `Có ${breachCount} mẫu dao động nhiệt đã khắc phục trên đường (TTI đạt ${numericTti.toFixed(1)}%) - KCS kiểm tra cảm quan trước khi quyết định.`
                      : 'Cho phép nhập kho và phân bổ quầy kệ theo chuẩn FEFO.'}
                  </div>
                </div>

                {doorViolationCount > 0 && (
                  <div className="p-4 rounded-lg bg-red-500/10 border border-red-500/30 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs font-bold text-red-600 dark:text-red-400">
                      <span className="flex items-center gap-1.5">
                        <AlertTriangle size={15} />
                        <span>Cảnh báo an ninh: Tài xế mở cửa thùng xe không có phép của Quản trị viên ({doorViolationCount} lần)</span>
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {auditDoorViolations.map((dv, dvIdx) => (
                        <div key={dvIdx} className="text-[11.5px] text-red-700 dark:text-red-300 bg-white/60 dark:bg-black/20 rounded-md px-3 py-2 border border-red-500/20 flex flex-wrap items-center justify-between gap-2">
                          <span>
                            Tài xế <strong>{dv.driverName || 'Không rõ'}</strong> {dv.vehiclePlate ? `(${dv.vehiclePlate})` : ''} &bull; {dv.reason || 'Mở cửa trái phép khi đang vận chuyển'}
                          </span>
                          <span className="text-[11px] text-red-600/80 dark:text-red-300/80 tabular-nums">
                            {dv.timestamp ? new Date(dv.timestamp).toLocaleString('vi-VN') : ''}
                            {dv.temperatureC != null ? ` • ${dv.temperatureC}°C` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })() : (
            <div className="text-center py-12 text-neutral-400 text-xs">
              <ShieldCheck size={32} className="mx-auto text-neutral-300 dark:text-neutral-600 mb-2" />
              Bấm nút <span className="font-bold text-[#F95716]">"Kiểm toán TTI 72h ngay"</span> ở góc trên để đối soát hồ sơ vi khí hậu chuỗi lạnh của lô hàng này.
            </div>
          )}
        </div>

        <div className={`${CARD} space-y-4`}>
          <h3 className="text-base font-bold text-[#1A1A1A] dark:text-[#F5F5F5] flex items-center gap-2">
            <ShieldCheck size={18} className="text-[#F95716]" />
            Ký số Smart Contract cổng tiếp nhận
          </h3>

          {(() => {
            const rawTti =
              qcAuditResult?.freshness_score ??
              qcAuditResult?.ttiScore ??
              qcAuditResult?.aiTtiEvaluation?.ttiFreshnessScore ??
              calculatedTti;
            const hasTti = rawTti != null && Number.isFinite(Number(rawTti));
            const effectiveTti = hasTti ? Number(rawTti) : null;
            const violationsCount = Number(qcAuditResult?.breachCount ?? qcAuditResult?.violations_count ?? 0);
            const isMerkleFailed = qcAuditResult && qcAuditResult.merkle_valid === false;
            const backendRejected =
              Number(qcAuditResult?.suggestedDiscountPercent ?? qcAuditResult?.aiTtiEvaluation?.suggestedDiscountPercent ?? 0) >= 100 ||
              String(qcAuditResult?.aiTtiEvaluation?.fefoPriority || qcAuditResult?.fefoPriority || '').toUpperCase() === 'CRITICAL_REJECT';
            const isQualityFailed = (hasTti && effectiveTti < 50) || backendRejected;
            const isSevereDamage = isQualityFailed || isMerkleFailed;
            const isAlreadyRecalled = String(selectedBatch?.status || '').toUpperCase().includes('RECALL');

            if (isSevereDamage && !isAlreadyRecalled) {
              return (
                <div className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400 space-y-2">
                  <div className="flex items-center gap-2 font-semibold">
                    <AlertTriangle size={16} className="text-red-500 shrink-0" />
                    <span>
                      {isQualityFailed ? 'LÔ HÀNG KHÔNG ĐẠT CHẤT LƯỢNG TƯƠI' : 'SAI LỆCH TOÀN VẸN SỔ CÁI MERKLE'}
                    </span>
                  </div>
                  <p className="leading-relaxed text-[11.5px]">
                    {isQualityFailed ? (
                      <>
                        Độ tươi TTI: <strong>{hasTti ? `${effectiveTti.toFixed(1)}%` : '—'}</strong> (
                        {hasTti && effectiveTti < 50 ? 'Dưới 50%' : `Ghi nhận ${violationsCount} vi phạm ngưỡng chuỗi lạnh`}). Smart Contract tự động{' '}
                        <strong>KHÓA quyền ký nhận kho</strong>. Kiểm định viên chỉ được phép phát lệnh thu hồi về nông trại!
                      </>
                    ) : (
                      <>
                        Độ tươi TTI đạt <strong>{hasTti ? `${effectiveTti.toFixed(1)}%` : '—'}</strong> nhưng chữ ký khối / Merkle Root không khớp với nhật ký cảm biến. Smart Contract{' '}
                        <strong>KHÓA quyền ký nhận kho</strong> để ngăn dữ liệu bị sửa đổi trái phép!
                      </>
                    )}
                  </p>
                </div>
              );
            }
            return null;
          })()}

          <div>
            <label className="text-xs font-bold text-neutral-400 block mb-1">Ghi chú biên bản KCS</label>
            <textarea
              rows={3}
              value={qcSignatureNote}
              onChange={(e) => setQcSignatureNote(e.target.value)}
              placeholder="Nhập ghi chú kiểm tra ngoại quan, cảm quan, bao bì..."
              className="w-full rounded-lg border border-orange-950/10 dark:border-orange-500/10 bg-orange-950/[0.02] dark:bg-white/[0.02] p-3 text-xs focus:outline-none focus:border-[#F95716]"
            />
          </div>

          {(() => {
            const rawTti =
              qcAuditResult?.freshness_score ??
              qcAuditResult?.ttiScore ??
              qcAuditResult?.aiTtiEvaluation?.ttiFreshnessScore ??
              calculatedTti;
            const hasTti = rawTti != null && Number.isFinite(Number(rawTti));
            const effectiveTti = hasTti ? Number(rawTti) : null;
            const violationsCount = Number(qcAuditResult?.breachCount ?? qcAuditResult?.violations_count ?? 0);
            const isMerkleFailed = qcAuditResult && qcAuditResult.merkle_valid === false;
            const backendRejected =
              Number(qcAuditResult?.suggestedDiscountPercent ?? qcAuditResult?.aiTtiEvaluation?.suggestedDiscountPercent ?? 0) >= 100 ||
              String(qcAuditResult?.aiTtiEvaluation?.fefoPriority || qcAuditResult?.fefoPriority || '').toUpperCase() === 'CRITICAL_REJECT';
            const isSevereDamage = (hasTti && effectiveTti < 50) || isMerkleFailed || backendRejected;
            const isAlreadyRecalled = String(selectedBatch?.status || '').toUpperCase().includes('RECALL');

            const batchSt = String(selectedBatch?.status || '').toUpperCase();
            const isStillInTransit = batchSt === 'IN_TRANSIT';
            const isAlreadyCompleted = ['QC_ACCEPTED', 'QC_REJECTED', 'ON_SHELF', 'SOLD'].includes(batchSt);

            if (isAlreadyRecalled) {
              return (
                <div className="p-3 rounded-lg bg-neutral-100 dark:bg-white/5 text-center text-xs font-bold text-neutral-500">
                  Lô hàng này đã được phát lệnh thu hồi khẩn cấp.
                </div>
              );
            }

            if (isStillInTransit) {
              return (
                <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs font-bold text-amber-700 dark:text-amber-400">
                  Xe tải đang trên đường vận chuyển, chưa cập bến cổng kho siêu thị. Nút ký duyệt Smart Contract sẽ tự động mở khóa ngay khi tài xế hoàn tất bàn giao chuyến xe!
                </div>
              );
            }

            if (isAlreadyCompleted) {
              return (
                <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-center text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  Lô hàng này đã hoàn tất nghiệm thu KCS ({formatBatchStatusVi(batchSt)}).
                </div>
              );
            }

            if (isSevereDamage) {
              return (
                <div className="pt-1">
                  <button
                    type="button"
                    disabled={!selectedBatch || submittingQc}
                    onClick={async () => {
                      if (submittingQc) return;
                      setSubmittingQc(true);
                      try {
                        const ok = await handleApproveQc('REJECT');
                        if (ok) setQcTab('completed');
                      } finally {
                        setSubmittingQc(false);
                      }
                    }}
                    className="w-full rounded-lg bg-red-600 hover:bg-red-700 p-3 text-xs font-bold text-white shadow-md transition-all disabled:opacity-40 cursor-pointer flex items-center justify-center gap-2"
                  >
                    <AlertTriangle size={15} />
                    <span>{submittingQc ? 'ĐANG XỬ LÝ...' : 'PHÁT LỆNH THU HỒI VỀ NÔNG TRẠI'}</span>
                  </button>
                </div>
              );
            }

            return (
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={!selectedBatch || submittingQc}
                  onClick={async () => {
                    if (submittingQc) return;
                    setSubmittingQc(true);
                    try {
                      const ok = await handleApproveQc('REJECT');
                      if (ok) setQcTab('completed');
                    } finally {
                      setSubmittingQc(false);
                    }
                  }}
                  className="flex-1 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs font-bold text-red-500 hover:bg-red-500 hover:text-white transition-all disabled:opacity-40 cursor-pointer"
                >
                  {submittingQc ? 'ĐANG KÝ...' : 'TỪ CHỐI NHẬN'}
                </button>
                <button
                  type="button"
                  disabled={!selectedBatch || submittingQc}
                  onClick={async () => {
                    if (submittingQc) return;
                    setSubmittingQc(true);
                    try {
                      const ok = await handleApproveQc('ACCEPT');
                      if (ok) setQcTab('completed');
                    } finally {
                      setSubmittingQc(false);
                    }
                  }}
                  className="flex-1 rounded-lg bg-emerald-600 p-3 text-xs font-bold text-white shadow-sm hover:brightness-105 transition-all disabled:opacity-40 cursor-pointer"
                >
                  {submittingQc ? 'ĐANG KÝ...' : 'KÝ DUYỆT NHẬN'}
                </button>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
