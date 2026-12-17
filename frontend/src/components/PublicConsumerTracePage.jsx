import React, { useEffect, useState } from 'react';
import { useParams, Link, useNavigate, useLocation } from 'react-router-dom';
import {
  SmartChainCube,
  ShieldCheck,
  AlertTriangle,
  Thermometer,
  Truck,
  CheckCircle,
  ChevronLeft,
  QrCode,
  Lock,
  MapPin,
  Clock,
  Cpu,
  Sun,
  Moon,
  ArrowUpRight,
  Search,
} from './MomentumIcons';
import { traceByCode } from '../services/api';
import QrMatrixSvg from './QrMatrixSvg';
import { DualAxisTelemetryChart, VietnamColdChainMap } from './ColdChainWidgets';
import { resolveFoodBatchMedia, CONSUMER_LOGIN_BG } from '../utils/foodMediaResolver';
import { formatTempRangeVi, sanitizeTechnicalTokensVi } from '../utils/formatters';

const DEFAULT_FOOD_BG = CONSUMER_LOGIN_BG;

const formatBlockchainStage = (eventType, details, actor, actorRole) => {
  const normalizedType = String(eventType || '').toUpperCase();
  const normalizedRole = String(actorRole || '').toUpperCase();

  const uniformBadgeColor =
    'bg-orange-500/10 text-[#F95716] border border-orange-500/20 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/25';

  let stageName = 'Giai đoạn: Khởi tạo nguồn gốc lô hàng';
  let description = sanitizeTechnicalTokensVi(details) || 'Khai báo thông tin lô hàng tại cơ sở sản xuất và thiết lập chứng thực chuỗi lạnh.';
  let signer = actor || 'Cơ sở sản xuất nông trại';
  const badgeColor = uniformBadgeColor;

  if (normalizedType.includes('CONFIRM_RECALL')) {
    stageName = 'Giai đoạn thu hồi: Nông trại xác nhận tiếp nhận lô thu hồi';
    description = sanitizeTechnicalTokensVi(details) || 'Cơ sở sản xuất đã xác nhận tiếp nhận lại lô hàng thu hồi và khóa toàn bộ mã tem lưu hành.';
    signer = actor || 'Cơ sở sản xuất nông trại';
  } else if (normalizedType.includes('QC_SMART_CONTRACT_REJECTED') || (normalizedType.includes('QC') && normalizedType.includes('REJECT'))) {
    stageName = 'Giai đoạn 3: Kiểm định KCS từ chối nhập kho & yêu cầu thu hồi';
    description = sanitizeTechnicalTokensVi(details) || 'Lô hàng không đạt tiêu chuẩn kiểm định tại cổng tiếp nhận siêu thị, đã phát lệnh trả hàng về cơ sở sản xuất.';
    signer = actor || 'Bộ phận kiểm định KCS';
  } else if (normalizedType.includes('RECALL')) {
    stageName = 'Cảnh báo khẩn cấp: Phát lệnh thu hồi & phong tỏa lô hàng';
    description = sanitizeTechnicalTokensVi(details) || 'Phát lệnh thu hồi khẩn cấp trên toàn chuỗi cung ứng và khóa toàn bộ mã tem sản phẩm.';
    signer = actor || 'Trung tâm kiểm soát an toàn thực phẩm';
  } else if (normalizedType.includes('UNAUTHORIZED_DOOR') || normalizedType.includes('BREACH')) {
    stageName = 'Cảnh báo an ninh chuỗi lạnh: Mở cửa thùng xe trái phép';
    description = sanitizeTechnicalTokensVi(details) || 'Phát hiện sự kiện mở cửa thùng xe lạnh khi chưa tới điểm đích và chưa có phê duyệt của quản trị viên.';
    signer = actor || 'Hệ thống giám sát an ninh IoT';
  } else if (normalizedType.includes('GENESIS')) {
    stageName = 'Giai đoạn 1: Khai báo nguồn gốc tại nông trại';
    description = sanitizeTechnicalTokensVi(details) || 'Khai báo lô hàng đạt tiêu chuẩn VietGAP/GlobalGAP tại vùng trồng và niêm phong nguồn gốc điện tử.';
    signer = actor || 'Cơ sở sản xuất nông trại';
  } else if (normalizedType.includes('COLD_CHAIN') || normalizedType.includes('OTA') || normalizedType.includes('DRIVER') || normalizedType.includes('TRUCK') || normalizedRole.includes('LOGISTICS') || normalizedRole.includes('DRIVER')) {
    stageName = 'Giai đoạn 2: Bàn giao vận tải xe lạnh';
    description = sanitizeTechnicalTokensVi(details) || 'Đồng bộ quy chuẩn vi khí hậu xuống thùng xe lạnh, cảm biến IoT giám sát nhiệt độ và khí sinh học liên tục.';
    signer = actor || 'Tài xế đội xe lạnh';
  } else if (normalizedType.includes('QC') || normalizedRole.includes('QC')) {
    stageName = 'Giai đoạn 3: Kiểm định chất lượng tiếp nhận siêu thị';
    description = sanitizeTechnicalTokensVi(details) || 'Đối soát vi khí hậu hành trình xe lạnh, thẩm định chỉ số độ tươi TTI và xác nhận đủ tiêu chuẩn nhập kho.';
    signer = actor || 'Bộ phận kiểm định KCS';
  } else if (normalizedType.includes('SHELF') || normalizedRole.includes('SHELF')) {
    stageName = 'Giai đoạn 4: Trưng bày quầy kệ thông minh';
    description = sanitizeTechnicalTokensVi(details) || 'Đưa hàng lên quầy kệ thông minh, tự động phân luồng theo hạn dùng thực tế để ưu tiên bán hàng tới hạn trước.';
    signer = actor || 'Nhân viên quản lý quầy kệ';
  } else if (normalizedType.includes('POS') || normalizedRole.includes('CASHIER')) {
    stageName = 'Giai đoạn 5: Thanh toán bán lẻ & hủy niêm phong tem';
    description = sanitizeTechnicalTokensVi(details) || 'Quét mã tem tại quầy thu ngân, xác thực thanh toán chống trùng lặp và hoàn tất vòng đời sản phẩm.';
    signer = actor || 'Thu ngân quầy thanh toán';
  }

  signer = String(signer)
    .replace(/\s*\((PRODUCER|LOGISTICS_DRIVER|QC_INSPECTOR|SHELF_OPERATOR|CASHIER|ADMIN|CONSUMER)\)/gi, '')
    .trim();

  return { stageName, description, signer, badgeColor };
};

export default function PublicConsumerTracePage() {
  const { code } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isReadonlyPreview = new URLSearchParams(location.search).get('readonly') === '1';
  const [traceData, setTraceData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [searchCodeInput, setSearchCodeInput] = useState(code || '');
  const [isDark, setIsDark] = useState(() => {
    try {
      return localStorage.getItem('smartchain_theme_v2') === 'dark';
    } catch (e) {
      return false;
    }
  });

  const handleToggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    try {
      if (nextDark) {
        document.documentElement.classList.add('dark');
        if (document.body) document.body.classList.add('dark');
        localStorage.setItem('smartchain_theme_v2', 'dark');
      } else {
        document.documentElement.classList.remove('dark');
        if (document.body) document.body.classList.remove('dark');
        localStorage.setItem('smartchain_theme_v2', 'light');
      }
    } catch (e) {}
  };

  useEffect(() => {
    try {
      if (isDark) {
        document.documentElement.classList.add('dark');
        if (document.body) document.body.classList.add('dark');
        localStorage.setItem('smartchain_theme_v2', 'dark');
      } else {
        document.documentElement.classList.remove('dark');
        if (document.body) document.body.classList.remove('dark');
        localStorage.setItem('smartchain_theme_v2', 'light');
      }
    } catch (e) {}
  }, [isDark]);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setErrorMsg('');

    const loadTrace = async () => {
      try {
        const targetCode = (code || '').trim();
        if (!targetCode) {
          if (mounted) {
            setTraceData(null);
            setErrorMsg('Vui lòng nhập hoặc quét mã lô / tem QR sản phẩm để tra cứu nguồn gốc.');
            setLoading(false);
          }
          return;
        }
        if (mounted) setSearchCodeInput(targetCode);
        const res = await traceByCode(targetCode, { readonly: isReadonlyPreview });
        if (mounted) {
          setTraceData(res);
          setLoading(false);
        }
      } catch (err) {
        if (mounted) {
          setErrorMsg(err?.response?.data?.message || 'Không tìm thấy mã lô hàng hoặc tem QR sản phẩm này.');
          setLoading(false);
        }
      }
    };

    loadTrace();
    return () => {
      mounted = false;
    };
  }, [code, isReadonlyPreview]);

  const CARD =
    'rounded-xl border border-white/60 bg-white/90 p-6 shadow-[0_12px_40px_rgba(0,0,0,0.08)] backdrop-blur-xl dark:border-orange-500/15 dark:bg-[#1C140F]/90';

  if (loading) {
    return (
      <div className={`min-h-screen relative flex items-center justify-center p-6 ${isDark ? 'dark' : ''}`}>
        <div className="fixed inset-0 z-0 pointer-events-none">
          <img
            src={DEFAULT_FOOD_BG}
            alt="Fresh Food Background"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/55 to-black/75 backdrop-blur-[2px]" />
        </div>
        <div className="relative z-10 rounded-xl bg-white/95 dark:bg-[#1C140F]/95 backdrop-blur-xl border border-white/30 dark:border-orange-500/20 p-8 shadow-2xl text-center max-w-md w-full">
          <div className="w-12 h-12 border-[3px] border-[#F95716] border-t-transparent rounded-lg animate-spin mx-auto mb-4" />
          <h3 className="font-bold text-[#1A1A1A] dark:text-[#F5F5F5] text-base">
            Đang xác thực sổ cái Blockchain ECDSA...
          </h3>
          <p className="text-xs tabular-nums text-neutral-500 dark:text-neutral-400 mt-2">
            Mã truy xuất: {code}
          </p>
        </div>
      </div>
    );
  }

  if (errorMsg || !traceData) {
    return (
      <div className={`min-h-screen relative flex items-center justify-center p-6 ${isDark ? 'dark' : ''}`}>
        <div className="fixed inset-0 z-0 pointer-events-none">
          <img
            src={DEFAULT_FOOD_BG}
            alt="Fresh Food Background"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/55 to-black/75 backdrop-blur-[2px]" />
        </div>
        <div className="relative z-10 rounded-xl bg-white/95 dark:bg-[#1C140F]/95 backdrop-blur-xl border border-orange-500/20 p-8 shadow-2xl text-center max-w-md w-full space-y-4">
          <div className="w-12 h-12 rounded-lg bg-[#F95716]/10 dark:bg-[#F95716]/15 text-[#F95716] flex items-center justify-center mx-auto">
            {code ? <AlertTriangle size={24} /> : <QrCode size={24} />}
          </div>
          <h2 className="text-lg font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
            {code ? 'Không tìm thấy dữ liệu truy xuất' : 'Cổng tra cứu nguồn gốc SmartChain'}
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
            {errorMsg}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (searchCodeInput.trim()) {
                navigate(`/trace/${encodeURIComponent(searchCodeInput.trim())}`);
              }
            }}
            className="flex items-center gap-2 pt-1"
          >
            <input
              type="text"
              value={searchCodeInput}
              onChange={(e) => setSearchCodeInput(e.target.value)}
              placeholder="Nhập mã lô hoặc tem QR..."
              className="flex-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black/30 px-4 py-2 text-xs tabular-nums font-bold text-[#1A1A1A] dark:text-white focus:outline-none focus:border-[#F95716]"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#F95716] text-white text-xs font-bold hover:brightness-105 cursor-pointer"
            >
              Tra cứu
            </button>
          </form>
          <Link
            to="/"
            className="mt-2 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 text-xs font-bold hover:border-[#F95716] hover:text-[#F95716]"
          >
            <ChevronLeft size={16} /> Quay về trang chủ điều hành
          </Link>
        </div>
      </div>
    );
  }

  const batch = traceData.batch || {};
  const profile = traceData.storageProfile || {};
  const ai = traceData.aiFreshnessEvaluation || {};
  const verify = traceData.blockchainVerification || {};
  const ledger = traceData.blockchainLedger || [];
  const telemetry = traceData.coldChainTelemetry || [];

  const batchStatusUpper = String(batch.status || '').toUpperCase();
  const isRecalled =
    Boolean(traceData.emergencyRecalled) ||
    batchStatusUpper.includes('RECALL') ||
    batchStatusUpper === 'QC_REJECTED';
  const isStockedOnShelf = batchStatusUpper === 'ON_SHELF' || batchStatusUpper === 'SOLD';
  const isQcApproved = isStockedOnShelf || batchStatusUpper === 'QC_ACCEPTED';
  const isTransported =
    isQcApproved ||
    isRecalled ||
    batchStatusUpper === 'IN_TRANSIT' ||
    batchStatusUpper === 'DELIVERED' ||
    batchStatusUpper === 'ARRIVED_AT_STORE';
  const isChainValid = Boolean(verify.chainValid ?? verify.valid);
  const resolvedTransport = batch.transportJourney || batch.transport_journey || {};
  const resolvedVehiclePlate =
    resolvedTransport.vehicle_plate || batch.transport_vehicle_plate || batch.vehicle_plate || '';
  const hasVehiclePlate =
    Boolean(resolvedVehiclePlate) &&
    !String(resolvedVehiclePlate).toUpperCase().includes('CHƯA') &&
    String(resolvedVehiclePlate).trim() !== '';
  const resolvedWeightKg = Number(batch.total_weight_kg || batch.weight_kg || 0);
  const resolvedPackageCount = Number(batch.package_count || 0);

  const foodMedia = resolveFoodBatchMedia(batch);

  const handleTraceSubmit = (e) => {
    e.preventDefault();
    let trimmed = (searchCodeInput || '').trim();
    if (trimmed.includes('/trace/')) {
      trimmed = trimmed.split('/trace/').pop().split('?')[0].split('#')[0].trim();
    }
    if (trimmed) {
      navigate(`/trace/${encodeURIComponent(trimmed.toUpperCase())}`);
    }
  };

  return (
    <div className={isDark ? 'dark' : ''}>
      <div className="min-h-screen relative text-[#1A1A1A] dark:text-[#F5F5F5] font-sans antialiased overflow-x-hidden flex flex-col">
        <div className="fixed inset-0 z-0 pointer-events-none">
          <img
            src={CONSUMER_LOGIN_BG}
            alt="SmartChain Consumer Portal Background"
            className="w-full h-full object-cover object-center filter brightness-[0.78] contrast-[1.05]"
          />
          {isDark ? (
            <div className="absolute inset-0 bg-gradient-to-tr from-black/92 via-black/80 to-[#F95716]/30 backdrop-blur-[1px]" />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-tr from-black/85 via-black/70 to-[#F95716]/25 backdrop-blur-[1px]" />
          )}
        </div>

        <header className="sticky top-0 z-50 w-full backdrop-blur-2xl bg-black/40 dark:bg-black/60 border-b border-white/15 px-4 sm:px-8 lg:px-12 py-3.5 shadow-[0_8px_32px_rgba(0,0,0,0.30)] flex flex-wrap items-center justify-between gap-4 transition-all">
          <div className="flex items-center gap-4">
            <Link to="/" className="flex items-center gap-3 group shrink-0">
              <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/95 p-1.5 shadow-sm group-hover:scale-105 transition-all">
                <SmartChainCube size={30} />
              </span>
              <div className="leading-tight">
                <div className="flex items-center gap-2">
                  <span className="text-[17px] font-semibold tracking-tight text-white block">
                    SmartChain
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#F95716] bg-[#F95716]/15 px-2 py-0.5 rounded-md border border-[#F95716]/30">
                    Cold-Chain Trace
                  </span>
                </div>
                <p className="text-[11.5px] font-medium text-white/70 mt-0.5">
                  Cổng tra cứu nguồn gốc &amp; chuỗi cung ứng lạnh
                </p>
              </div>
            </Link>

            <div className="hidden xl:flex items-center gap-2 pl-4 border-l border-white/15 text-xs text-white/80 shrink-0">
              {traceData?.blockchainVerification?.chainValid === true ? (
                <>
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-lg h-2 w-2 bg-emerald-500"></span>
                  </span>
                  <span className="font-semibold text-[11px] tracking-wide text-emerald-300/90">
                    Sổ cái Blockchain hợp lệ ({traceData.blockchainVerification.totalBlocks ?? 0} khối)
                  </span>
                </>
              ) : traceData?.blockchainVerification?.chainValid === false ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-red-500" />
                  <span className="font-semibold text-[11px] tracking-wide text-red-300">
                    Cảnh báo toàn vẹn sổ cái
                  </span>
                </>
              ) : (
                <>
                  <span className="h-2 w-2 rounded-full bg-amber-400" />
                  <span className="font-semibold text-[11px] tracking-wide text-amber-200">
                    Chờ đối soát sổ cái
                  </span>
                </>
              )}
            </div>
          </div>

          <form
            onSubmit={handleTraceSubmit}
            className="flex items-center gap-2 flex-1 max-w-xs sm:max-w-sm"
          >
            <div className="relative flex-1">
              <Search
                size={14}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/50"
              />
              <input
                type="text"
                value={searchCodeInput}
                onChange={(e) => setSearchCodeInput(e.target.value)}
                placeholder="Nhập mã lô (VD: LOT-VEG-2026-001)..."
                className="w-full rounded-lg border border-white/20 bg-white/10 backdrop-blur-xl pl-9 pr-3.5 py-2 text-xs font-bold text-white placeholder:text-white/50 focus:outline-none focus:border-[#F95716] focus:bg-white/15 transition-all"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-[#F95716] to-[#DC460A] hover:from-[#EA4E10] hover:to-[#C83D08] text-white text-xs font-semibold shadow-sm hover:scale-105 active:scale-95 transition-all cursor-pointer shrink-0"
            >
              Tra cứu
            </button>
          </form>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
              title={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-white/10 backdrop-blur-xl text-white shadow-sm transition-all hover:bg-white/20 hover:scale-105 active:scale-95 hover:border-white/40 cursor-pointer"
            >
              {isDark ? (
                <Sun size={16} className="text-amber-300" />
              ) : (
                <Moon size={16} className="text-white" />
              )}
            </button>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/20 backdrop-blur-xl text-[12px] font-semibold shadow-md hover:scale-105 active:scale-95 transition-all"
            >
              Trang chủ
              <ArrowUpRight size={14} />
            </Link>
          </div>
        </header>

        <main className="relative z-10 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">

          <section className="relative overflow-hidden rounded-xl p-6 sm:p-9 text-white shadow-[0_20px_50px_rgba(0,0,0,0.30)] border border-white/25">

            <div className="absolute inset-0 z-0 pointer-events-none">
              <img
                src={foodMedia.banner}
                alt={batch.product_name || 'Thực phẩm chuỗi lạnh'}
                className="w-full h-full object-cover object-center transform hover:scale-105 transition-transform duration-700"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/70 to-[#F95716]/65" />
            </div>

            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6 lg:gap-8">
              <div className="flex flex-col sm:flex-row sm:items-center gap-5 flex-1 min-w-0">

                <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-xl overflow-hidden border-2 border-white/40 shadow-2xl shrink-0 bg-black/30">
                  <img
                    src={foodMedia.thumb}
                    alt={batch.product_name || 'Food Thumbnail'}
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#F95716] text-white text-[10.5px] font-semibold uppercase tracking-wider shadow-md">
                      <ShieldCheck size={13} />
                      Hộ chiếu thực phẩm chuỗi khối
                    </span>
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-white/20 backdrop-blur-md text-[10.5px] font-bold text-white border border-white/20">
                      {foodMedia.label}
                    </span>
                  </div>

                  <h2 className="mt-2.5 text-2xl sm:text-3xl font-semibold tracking-tight drop-shadow-md">
                    {batch.product_name || batch.productName || batch.batch_code || 'Sản phẩm truy xuất'}
                  </h2>

                  <p className="mt-1 text-xs sm:text-sm text-white/85 font-medium flex items-center gap-1.5">
                    <MapPin size={14} className="text-[#F95716] shrink-0" />
                    <span>
                      Xuất xứ: <strong>{batch.farm_name || batch.farmName || 'Chưa cập nhật'}</strong>
                    </span>
                  </p>

                  <div className="mt-4 pt-3.5 border-t border-white/15 space-y-3">
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <span className="text-xs font-medium uppercase tracking-wider text-white/65">
                        Giá bán lẻ:
                      </span>
                      <span className="text-xl sm:text-2xl font-semibold tracking-tight text-white tabular-nums">
                        {(() => {
                          const isSoldAlready = Boolean(traceData.sealVoidAlreadySold);
                          const rawP = Number(
                            (isSoldAlready ? traceData.itemUnit?.price : null) ||
                            batch.unit_price ||
                            batch.unitPrice ||
                            traceData.itemUnit?.price ||
                            batch.item_qr_serials?.[0]?.price ||
                            0
                          );
                          const discountPct = Number(ai.suggestedDiscountPercent ?? 0);
                          if (rawP <= 0) return 'Chưa niêm yết';
                          const applyDiscount = !isSoldAlready && discountPct > 0 && discountPct < 100;
                          const finalP = applyDiscount ? Math.round(rawP * (1 - discountPct / 100)) : rawP;
                          return `${finalP.toLocaleString('vi-VN')} đ${applyDiscount ? ` (-${discountPct}% FEFO)` : ''}`;
                        })()}
                      </span>
                    </div>

                    <div className="inline-grid w-full sm:w-auto grid-cols-1 sm:grid-cols-[max-content_max-content_max-content] rounded-lg border border-white/15 bg-black/30 backdrop-blur-md divide-y sm:divide-y-0 sm:divide-x divide-white/15">
                      <div className="px-4 py-2.5">
                        <div className="text-[10.5px] font-medium uppercase tracking-wider text-white/55 whitespace-nowrap">
                          Mã lô
                        </div>
                        <div className="mt-1 tabular-nums text-xs font-medium text-white whitespace-nowrap">
                          {batch.batch_code}
                        </div>
                      </div>
                      <div className="px-4 py-2.5">
                        <div className="text-[10.5px] font-medium uppercase tracking-wider text-white/55 whitespace-nowrap">
                          Tải trọng
                        </div>
                        <div className="mt-1 text-xs font-medium text-white tabular-nums whitespace-nowrap">
                          {resolvedWeightKg.toFixed(0)} kg ({resolvedPackageCount} thùng)
                        </div>
                      </div>
                      <div className="px-4 py-2.5">
                        <div className="text-[10.5px] font-medium uppercase tracking-wider text-white/55 whitespace-nowrap">
                          Xe lạnh
                        </div>
                        <div className="mt-1 tabular-nums text-xs font-medium text-white whitespace-nowrap">
                          {hasVehiclePlate ? resolvedVehiclePlate : 'Chưa phân công xe'}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="shrink-0 lg:w-[270px] xl:w-[290px] lg:text-right pt-3 lg:pt-0 lg:pl-6 border-t lg:border-t-0 lg:border-l border-white/15">
                <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/75">
                  Độ tươi thực tế (TTI)
                </div>
                {(() => {
                  const isWaitingTransport = !isRecalled && !isTransported && telemetry.length === 0;
                  const sizeCls =
                    isRecalled || isWaitingTransport
                      ? 'text-2xl sm:text-[28px] lg:text-[26px] tracking-tight leading-tight mt-2'
                      : 'text-5xl sm:text-6xl lg:text-[64px] tracking-tighter leading-none mt-1.5';
                  return (
                    <div className={`font-bold drop-shadow-[0_4px_24px_rgba(0,0,0,0.35)] break-words ${sizeCls} ${isRecalled ? 'text-red-300' : 'text-white'}`}>
                      {isRecalled
                        ? 'THU HỒI'
                        : isWaitingTransport
                        ? 'CHỜ VẬN CHUYỂN'
                        : (ai.ttiFreshnessScore != null || ai.freshness_score != null)
                        ? `${Number(ai.ttiFreshnessScore ?? ai.freshness_score).toFixed(1)}%`
                        : '—'}
                    </div>
                  );
                })()}
                <div className="mt-2.5 text-xs sm:text-[13px] font-medium text-white/90 inline-flex items-start lg:justify-end gap-1.5 max-w-xs">
                  {isRecalled ? (
                    <>
                      <AlertTriangle size={14} className="text-red-300 shrink-0" />
                      <span>Không đạt chuẩn an toàn — Lệnh thu hồi đang có hiệu lực</span>
                    </>
                  ) : !isTransported && telemetry.length === 0 ? (
                    <>
                      <Clock size={14} className="text-amber-300 shrink-0" />
                      <span>Chưa xuất bến — Sẵn sàng kích hoạt giám sát chuỗi lạnh khi xe khởi hành</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle size={14} className="text-white shrink-0" />
                      <span>{ai.qcRecommendation || ai.recommendation || 'Đang thẩm định chuỗi lạnh'}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </section>

          {isRecalled ? (
          <div className="rounded-xl border border-red-400/40 bg-black/60 backdrop-blur-2xl p-6 text-white shadow-[0_16px_44px_rgba(0,0,0,0.34)] flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-start gap-4 min-w-0 flex-1">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-red-400/40 bg-red-500/20 text-red-200">
                <AlertTriangle size={20} />
              </span>
              <div className="space-y-2.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="text-base sm:text-lg font-semibold text-red-200">
                    Cảnh báo khẩn cấp: Lô hàng đang bị thu hồi
                  </h3>
                  <span className="rounded-md border border-red-400/35 bg-red-500/25 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider text-red-100">
                    Cấm sử dụng &amp; thanh toán
                  </span>
                </div>

                <div className="rounded-lg border border-white/15 bg-white/[0.06] px-4 py-2.5 space-y-0.5">
                  <div className="text-[10.5px] font-medium uppercase tracking-wider text-white/55">
                    Mã định danh sản phẩm bị thu hồi
                  </div>
                  <div className="tabular-nums text-base sm:text-lg font-medium text-red-200">
                    {traceData.scannedCode}
                  </div>
                </div>

                <p className="text-xs sm:text-[13px] text-white/80 leading-relaxed max-w-2xl">
                  Sản phẩm này thuộc lô hàng đã bị phát lệnh thu hồi khẩn cấp do vi phạm quy chuẩn an toàn chuỗi lạnh hoặc không đạt kiểm định KCS
                  {(batch?.dynamic_attributes?.recall_reason || batch?.recall_reason || batch?.qc_inspection?.reason)
                    ? ` — Lý do: "${batch.dynamic_attributes?.recall_reason || batch.recall_reason || batch.qc_inspection?.reason}"`
                    : ''}
                  . Vui lòng KHÔNG tiêu thụ và mang trả lại quầy dịch vụ khách hàng của siêu thị ngay lập tức!
                </p>
              </div>
            </div>

            <div className="shrink-0 text-left md:text-right border-t md:border-t-0 md:border-l border-white/15 pt-4 md:pt-0 md:pl-6 w-full md:w-auto">
              <span className="text-[11px] uppercase tracking-wider font-medium text-white/60 block">
                Lượt quét cảnh báo
              </span>
              <span className="text-3xl font-semibold text-red-200 tabular-nums">
                {traceData.scanCount || 1}
              </span>
              <span className="text-xs text-white/55 block mt-0.5">lần</span>
            </div>
          </div>
          ) : traceData.sealVoidAlreadySold ? (
          <div className="rounded-xl border border-amber-400/35 bg-black/55 backdrop-blur-2xl p-6 text-white shadow-[0_16px_44px_rgba(0,0,0,0.32)] flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-start gap-4 min-w-0 flex-1">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-amber-300/35 bg-amber-500/20 text-amber-200">
                <AlertTriangle size={20} />
              </span>
              <div className="space-y-2.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="text-base sm:text-lg font-semibold text-white">
                    Cảnh báo: Tem đã hủy niêm phong
                  </h3>
                  <span className="rounded-md border border-white/20 bg-white/12 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider text-white/90">
                    Đã thanh toán tại POS
                  </span>
                </div>

                <div className="rounded-lg border border-white/15 bg-white/[0.06] px-4 py-2.5 space-y-0.5">
                  <div className="text-[10.5px] font-medium uppercase tracking-wider text-white/55">
                    Mã định danh sản phẩm
                  </div>
                  <div className="tabular-nums text-base sm:text-lg font-medium text-white">
                    {traceData.scannedCode}
                  </div>
                </div>

                <p className="text-xs sm:text-[13px] text-white/80 leading-relaxed max-w-2xl">
                  Sản phẩm mang mã tem này đã được quét thanh toán qua quầy thu ngân siêu thị trước đó và kết thúc vòng đời niêm phong. Nếu sản phẩm này đang ở trên kệ bán hàng, hãy cảnh giác nguy cơ tem bị bóc dán lại hoặc sao chép lậu!
                </p>
              </div>
            </div>

            <div className="shrink-0 text-left md:text-right border-t md:border-t-0 md:border-l border-white/15 pt-4 md:pt-0 md:pl-6 w-full md:w-auto">
              <span className="text-[11px] uppercase tracking-wider font-medium text-white/60 block">
                Lượt quét phát hiện
              </span>
              <span className="text-3xl font-semibold text-white tabular-nums">
                {traceData.scanCount || 1}
              </span>
              <span className="text-xs text-white/55 block mt-0.5">lần</span>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-white/20 bg-black/50 backdrop-blur-2xl p-6 text-white shadow-[0_16px_44px_rgba(0,0,0,0.28)] flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-start gap-4 min-w-0 flex-1">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-white/10 text-white">
                <ShieldCheck size={20} />
              </span>
              <div className="space-y-2.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="text-base sm:text-lg font-semibold text-white">
                    Tem niêm phong hợp lệ &bull; Nguồn gốc chính hãng
                  </h3>
                  <span className="rounded-md border border-white/20 bg-white/12 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider text-white/90">
                    Chưa bán
                  </span>
                </div>

                <div className="rounded-lg border border-white/15 bg-white/[0.06] px-4 py-2.5 space-y-0.5">
                  <div className="text-[10.5px] font-medium uppercase tracking-wider text-white/55">
                    Mã định danh sản phẩm ({traceData.scanType === 'ITEM_UNIT_QR' ? 'Tem đơn vị lẻ dán khay' : 'Mã lô tổng'})
                  </div>
                  <div className="tabular-nums text-base sm:text-lg font-medium text-white">
                    {traceData.scannedCode}
                  </div>
                </div>

                <p className="text-xs sm:text-[13px] text-white/80 leading-relaxed max-w-2xl">
                  {batchStatusUpper === 'ON_SHELF'
                    ? 'Sản phẩm đang được bày bán chính thức trên quầy kệ siêu thị, bảo đảm còn nguyên niêm phong chuỗi lạnh.'
                    : batchStatusUpper === 'SOLD'
                    ? 'Lô hàng đã hoàn tất phân phối và thanh toán tại quầy thu ngân siêu thị.'
                    : batchStatusUpper === 'QC_ACCEPTED'
                    ? 'Sản phẩm đã vượt qua kiểm định chất lượng KCS và đang chuẩn bị trưng bày lên quầy kệ.'
                    : batchStatusUpper === 'IN_TRANSIT'
                    ? 'Sản phẩm đang trong lộ trình vận chuyển xe lạnh giám sát IoT thời gian thực.'
                    : batchStatusUpper === 'DELIVERED' || batchStatusUpper === 'ARRIVED_AT_STORE'
                    ? 'Sản phẩm đã cập bến kho siêu thị và đang chờ cổng kiểm định KCS thẩm định.'
                    : 'Sản phẩm chính hãng đã khai báo nguồn gốc trên Sổ cái Blockchain.'}
                </p>
              </div>
            </div>

            <div className="shrink-0 text-left md:text-right border-t md:border-t-0 md:border-l border-white/15 pt-4 md:pt-0 md:pl-6 w-full md:w-auto">
              <span className="text-[11px] uppercase tracking-wider font-medium text-white/60 block">
                Lượt quét tra cứu
              </span>
              <span className="text-3xl font-semibold text-white tabular-nums">
                {traceData.scanCount || 1}
              </span>
              <span className="text-xs text-white/55 block mt-0.5">lần</span>
            </div>
          </div>
        )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className={`${CARD} !p-5`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Nhiệt độ bảo quản
                </span>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-500/10 text-[#F95716]">
                  <Thermometer size={17} />
                </span>
              </div>
              <div className="mt-2.5 text-2xl sm:text-[28px] font-semibold tracking-tight leading-tight text-[#1A1A1A] dark:text-[#F5F5F5] tabular-nums">
                {profile.minTemp != null && profile.maxTemp != null
                  ? formatTempRangeVi(profile.minTemp, profile.maxTemp)
                  : 'Chưa có quy chuẩn'}
              </div>
            </div>

            <div className={`${CARD} !p-5`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Kiểm toán cổng QC
                </span>
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${isRecalled ? 'bg-red-500/10 text-red-600' : isQcApproved ? 'bg-emerald-500/10 text-emerald-600' : 'bg-amber-500/10 text-amber-500'}`}>
                  <CheckCircle size={17} />
                </span>
              </div>
              <div className={`mt-2.5 font-semibold tracking-tight leading-tight ${isRecalled ? 'text-2xl sm:text-[26px] text-red-600' : isQcApproved ? 'text-3xl sm:text-[34px] text-emerald-600' : 'text-2xl sm:text-[28px] text-amber-500'}`}>
                {isRecalled
                  ? 'KHÔNG ĐẠT / THU HỒI'
                  : isQcApproved
                  ? isChainValid
                    ? 'HỢP LỆ'
                    : 'ĐÃ PHÊ DUYỆT'
                  : 'CHỜ TIẾP NHẬN'}
              </div>
            </div>

            <div className={`${CARD} !p-5`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Thời gian lưu kệ
                </span>
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${isStockedOnShelf ? 'bg-blue-500/10 text-blue-500' : 'bg-orange-500/10 text-[#F95716]'}`}>
                  <Clock size={17} />
                </span>
              </div>
              <div className="mt-2.5 text-3xl sm:text-[34px] font-semibold tracking-tight leading-tight text-[#1A1A1A] dark:text-[#F5F5F5] tabular-nums">
                {isRecalled
                  ? 'ĐÃ KHÓA KỆ'
                  : isStockedOnShelf
                  ? (() => {
                      const rawHours =
                        ai.remainingShelfLifeHours ??
                        ai.remaining_shelf_life_hours ??
                        ai.remainingHours ??
                        (profile.shelfLifeDays ? profile.shelfLifeDays * 24 : profile.shelf_life_days ? profile.shelf_life_days * 24 : null);
                      return rawHours != null ? `${Math.round(Number(rawHours))} giờ` : '—';
                    })()
                  : 'CHƯA LÊN KỆ'}
              </div>
            </div>
          </div>

          {hasVehiclePlate && (
            <div className={CARD}>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                  Bản đồ hành trình &amp; các mốc nhiệt độ chuỗi lạnh
                </h3>
                <span className="px-3 py-1 rounded-lg bg-orange-500/10 text-[#F95716] text-[11px] font-bold tabular-nums">
                  {resolvedVehiclePlate}
                </span>
              </div>
              <div className="min-h-[400px]">
                <VietnamColdChainMap
                  latestTelemetry={telemetry.length > 0 ? telemetry[telemetry.length - 1] : null}
                  telemetryList={telemetry}
                  batchCode={batch.batch_code || batch.batchCode || ''}
                  batch={batch}
                  profile={profile}
                  blockchainVerification={verify}
                  vehiclePlate={resolvedVehiclePlate}
                  isTripStarted={batchStatusUpper === 'IN_TRANSIT'}
                  isTripDelivered={isQcApproved || isRecalled || batchStatusUpper === 'ARRIVED_AT_STORE' || batchStatusUpper === 'DELIVERED'}
                  isAtDestination={isQcApproved || isRecalled || batchStatusUpper === 'ARRIVED_AT_STORE' || batchStatusUpper === 'DELIVERED'}
                  isBatchAssigned={hasVehiclePlate}
                  tripProgress={1}
                />
              </div>
            </div>
          )}

          <div className={CARD}>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                  {isTransported ? 'Phổ đo vi khí hậu xe lạnh' : 'Nhật ký vi khí hậu chuỗi lạnh'}
                </h3>
              </div>
              <span className="px-3 py-1 rounded-lg bg-emerald-500/10 text-emerald-600 text-[11px] font-bold">
                {telemetry.length} điểm giám sát
              </span>
            </div>
            {telemetry.length > 0 ? (
              <DualAxisTelemetryChart telemetryList={telemetry} profile={profile} isDark={isDark} />
            ) : (
              <div className="p-8 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-800 text-center text-xs text-neutral-400">
                Chưa có bản ghi cảm biến vi khí hậu cho lô hàng này. Dữ liệu sẽ hiển thị ngay khi xe tải lạnh khởi hành.
              </div>
            )}
          </div>

          <div className={CARD}>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                  Hành trình sổ cái Blockchain
                </h3>
              </div>
              <span className="px-3 py-1 rounded-lg bg-orange-950/[0.04] dark:bg-white/10 text-neutral-500 text-[11px] font-bold">
                {ledger.length} khối sổ cái
              </span>
            </div>

            <div className="space-y-3">
              {ledger.map((blk, idx) => {
                const stage = formatBlockchainStage(
                  blk.event_type || blk.eventType,
                  blk.details,
                  blk.actorName || blk.actor,
                  blk.actor_role || blk.actorRole
                );
                const parsedTs = blk.timestamp ? new Date(blk.timestamp) : null;
                const tsLabel = parsedTs && !Number.isNaN(parsedTs.getTime()) ? parsedTs.toLocaleString('vi-VN') : '—';
                return (
                  <div
                    key={blk.current_hash || blk.currentHash || blk.blockIndex || blk.block_index || idx}
                    className="p-4 rounded-lg border border-orange-950/5 dark:border-orange-500/10 bg-orange-950/[0.02] dark:bg-white/[0.02]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-[#F95716] text-white flex items-center justify-center text-[10px] font-semibold">
                          #{blk.blockIndex ?? blk.block_index ?? blk.index ?? idx}
                        </span>
                        <span className="text-[13px] font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                          {stage.stageName}
                        </span>
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${stage.badgeColor}`}>
                          Đã ký số
                        </span>
                      </div>
                      <span className="text-[11px] tabular-nums text-neutral-400">
                        {tsLabel}
                      </span>
                    </div>
                    <div className="mt-2 text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                      {stage.description}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[10.5px] text-neutral-400">
                      <span className="truncate max-w-[280px] tabular-nums">Mã băm: {blk.current_hash || blk.currentHash || 'Đang chờ đồng bộ'}</span>
                      <span>&bull;</span>
                      <span className="text-[#F95716] font-sans font-semibold">Tác nhân ký: {stage.signer}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
