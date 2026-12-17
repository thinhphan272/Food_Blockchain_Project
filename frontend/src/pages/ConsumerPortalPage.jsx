import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Html5QrcodeScanner } from 'html5-qrcode';
import {
  SmartChainCube,
  ShieldCheck,
  Truck,
  QrCode,
  ShoppingCart,
  UserCheck,
  CheckCircle,
  ExternalLink,
  Sun,
  Moon,
  Clock,
  MapPin,
  Crown,
  Thermometer,
  Activity,
  Camera,
  Search,
  Copy,
  Trash2,
  AlertTriangle,
  Layers,
  Box,
  X,
} from '../components/MomentumIcons';
import { resolveFoodBatchMedia, CONSUMER_LOGIN_BG } from '../utils/foodMediaResolver';
import { formatTempRangeVi } from '../utils/formatters';
import {
  traceByCode,
  fetchConsumerHistory,
  saveConsumerHistoryItem,
  deleteConsumerHistoryItem,
  clearConsumerHistory,
} from '../services/api';

const computeMemberTier = (points = 0) => {
  if (points >= 1000) {
    return {
      name: 'KIM CƯƠNG (DIAMOND)',
      label: 'Hội Viên Kim Cương',
      badgeClass: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30',
      cardGradient: 'from-amber-950 via-neutral-900 to-amber-900',
      nextTier: null,
      needed: 0,
      iconColor: 'text-amber-400',
    };
  }
  if (points >= 500) {
    return {
      name: 'Vàng',
      label: 'Hội viên Vàng',
      badgeClass: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30',
      nextTier: 'Kim cương',
      needed: 1000 - points,
      iconColor: 'text-amber-500',
    };
  }
  if (points >= 100) {
    return {
      name: 'Bạc',
      label: 'Hội viên Bạc',
      badgeClass: 'bg-neutral-500/15 text-neutral-600 dark:text-neutral-300 border border-neutral-400/30',
      nextTier: 'Vàng',
      needed: 500 - points,
      iconColor: 'text-neutral-500 dark:text-neutral-300',
    };
  }
  return {
    name: 'Tiêu chuẩn',
    label: 'Thành viên mới',
    badgeClass: 'bg-orange-500/15 text-[#F95716] border border-orange-500/30',
    nextTier: 'Bạc',
    needed: 100 - points,
    iconColor: 'text-[#F95716]',
  };
};

export default function ConsumerPortalPage({
  currentUser,
  handleLogout,
  batches = [],
  profiles = [],
  selectedBatch,
  setSelectedBatch,
  isDark,
  handleToggleTheme,
}) {
  const [activeConsumerTab, setActiveConsumerTab] = useState('trace');
  const [copiedBatch, setCopiedBatch] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  const userKey =
    currentUser?.username || currentUser?.email || currentUser?.phone || currentUser?.userId || 'guest_consumer';

  const [userPoints, setUserPoints] = useState(0);
  const [userHistory, setUserHistory] = useState([]);

  useEffect(() => {
    let mounted = true;
    fetchConsumerHistory(userKey)
      .then((res) => {
        if (!mounted || !res) return;
        setUserPoints(Number(res.points || 0));
        const histList = res.items ?? res.history;
        setUserHistory(Array.isArray(histList) ? histList : []);
      })
      .catch((err) => console.warn('Consumer history fetch warning:', err.message));
    return () => {
      mounted = false;
    };
  }, [userKey]);

  const currentOriginHost =
    typeof window !== 'undefined' && window.location ? window.location.origin : '';

  const [customHost, setCustomHost] = useState(() => {
    if (typeof window !== 'undefined' && window.location.hostname && window.location.hostname.endsWith('.trycloudflare.com')) {
      return window.location.origin;
    }
    try {
      const saved = localStorage.getItem('smartchain_custom_host');
      if (saved && saved.trim()) {
        return saved.trim();
      }
    } catch (e) { }
    return currentOriginHost;
  });

  useEffect(() => {
    const syncActiveTunnel = () => {
      fetch('/active_tunnel.json?t=' + Date.now())
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data && data.tunnelUrl && data.active) {
            setCustomHost((prev) => {
              if (
                !prev ||
                prev.includes('trycloudflare.com') ||
                prev.includes('localhost') ||
                prev.includes('127.0.0.1')
              ) {
                if (prev !== data.tunnelUrl) {
                  try { localStorage.setItem('smartchain_custom_host', data.tunnelUrl); } catch (e) { }
                  return data.tunnelUrl;
                }
              }
              return prev;
            });
          }
        })
        .catch(() => { });
    };

    syncActiveTunnel();
    const interval = setInterval(syncActiveTunnel, 3000);
    return () => clearInterval(interval);
  }, []);

  const availableShelfBatches = React.useMemo(() => {
    return batches.filter((b) =>
      ['ON_SHELF', 'STOCKED_SHELF'].includes(
        String(b.status || '').toUpperCase()
      )
    );
  }, [batches]);

  const initialCode =
    selectedBatch?.batch_code ||
    (availableShelfBatches.length > 0 ? availableShelfBatches[0].batch_code : '');

  const [inputCode, setInputCode] = useState(initialCode);
  const [activeBatchCode, setActiveBatchCode] = useState(initialCode);
  const [liveTraceDetails, setLiveTraceDetails] = useState(null);
  const [isTraceLoading, setIsTraceLoading] = useState(false);
  const [traceError, setTraceError] = useState('');

  const [isCameraActive, setIsCameraActive] = useState(false);
  const [savingHistory, setSavingHistory] = useState(false);
  const scannerRef = useRef(null);
  const scannerTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (scannerTimerRef.current) {
        clearTimeout(scannerTimerRef.current);
        scannerTimerRef.current = null;
      }
      if (scannerRef.current) {
        try {
          scannerRef.current.clear();
        } catch (e) {}
        scannerRef.current = null;
      }
    };
  }, []);

  const extractCleanTraceCode = (rawInput) => {
    let code = String(rawInput || '').trim();
    if (!code) return '';
    if (code.includes('/trace/')) {
      code = code.split('/trace/').pop().split('?')[0].split('#')[0];
    } else if (code.includes('=')) {
      code = code.split('=').pop();
    }
    try {
      code = decodeURIComponent(code);
    } catch (e) {}
    return code.trim();
  };

  const copyTextSafe = async (text, onSuccess) => {
    if (!text) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      onSuccess?.();
    } catch (e) {}
  };

  const currentTier = computeMemberTier(userPoints);

  const activeBatchData = traceError
    ? null
    : (liveTraceDetails?.batch ||
       batches.find((b) => String(b.batch_code || '').toLowerCase() === String(activeBatchCode || '').toLowerCase()) ||
       null);

  const activeCategoryCode = String(
    activeBatchData?.category_code || activeBatchData?.category || ''
  ).toUpperCase();

  const matchedProfile = React.useMemo(() => {
    if (liveTraceDetails?.storageProfile) return liveTraceDetails.storageProfile;
    return (profiles || []).find(
      (p) => String(p.categoryCode || '').toUpperCase() === activeCategoryCode
    ) || null;
  }, [liveTraceDetails?.storageProfile, profiles, activeCategoryCode]);

  const activeProductName =
    activeBatchData?.product_name ||
    activeBatchData?.productName ||
    activeBatchData?.batch_name ||
    'Chưa có dữ liệu lô hàng';
  const activeFarmName =
    activeBatchData?.farm_name ||
    activeBatchData?.farmName ||
    activeBatchData?.origin_farm ||
    'Chưa ghi nhận cơ sở sản xuất';
  const activeCategoryLabel = matchedProfile?.categoryName || activeCategoryCode || 'Chưa phân loại';
  const activeTempRange = matchedProfile
    ? formatTempRangeVi(matchedProfile.minTemp, matchedProfile.maxTemp)
    : 'Theo quy chuẩn';
  const activeMedia = resolveFoodBatchMedia(activeBatchData || {});
  const activeVehiclePlate =
    activeBatchData?.transport_vehicle_plate ||
    activeBatchData?.transportJourney?.vehicle_plate ||
    activeBatchData?.transport_journey?.vehicle_plate ||
    'Chưa phân công';
  const activeStandards = Array.isArray(activeBatchData?.standards) && activeBatchData.standards.length > 0
    ? activeBatchData.standards
    : [];

  const traceUrl = React.useMemo(() => {
    const targetCode = activeBatchData?.batch_code || activeBatchCode || '';
    if (!targetCode) return '';
    const encoded = encodeURIComponent(targetCode);
    const base = (customHost || currentOriginHost || '').trim();
    if (!base) {
      return `/trace/${encoded}`;
    }
    if (base.startsWith('http://') || base.startsWith('https://')) {
      return `${base.replace(/\/+$/, '')}/trace/${encoded}`;
    }
    if (/^(localhost|\d+\.\d+\.\d+\.\d+)(:\d+)?$/i.test(base)) {
      return `http://${base.replace(/\/+$/, '')}/trace/${encoded}`;
    }
    return `https://${base.replace(/\/+$/, '')}/trace/${encoded}`;
  }, [customHost, currentOriginHost, activeBatchData?.batch_code, activeBatchCode]);

  useEffect(() => {
    if (!activeBatchCode && availableShelfBatches.length > 0) {
      setActiveBatchCode(availableShelfBatches[0].batch_code);
      setInputCode(availableShelfBatches[0].batch_code);
    }
  }, [availableShelfBatches, activeBatchCode]);

  useEffect(() => {
    if (selectedBatch?.batch_code && selectedBatch.batch_code !== activeBatchCode) {
      setActiveBatchCode(selectedBatch.batch_code);
      setInputCode(selectedBatch.batch_code);
    }
  }, [selectedBatch?.batch_code]);

  useEffect(() => {
    if (!activeBatchCode) return;
    let isMounted = true;
    setIsTraceLoading(true);
    setTraceError('');

    traceByCode(activeBatchCode)
      .then((res) => {
        if (isMounted) {
          setLiveTraceDetails(res);
          setIsTraceLoading(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          console.warn('Trace fetch warning:', err);
          setLiveTraceDetails(null);
          setTraceError(
            err?.response?.data?.message ||
              `Không tìm thấy Lô hàng hoặc Mã tem QR "${activeBatchCode}" trong hệ thống Sổ cái Blockchain!`
          );
          setIsTraceLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [activeBatchCode]);

  const handleExecuteSearch = (targetCode) => {
    const code = extractCleanTraceCode(targetCode || inputCode);
    if (!code) return;
    setInputCode(code);
    setActiveBatchCode(code);
    const match = batches.find((b) => String(b.batch_code || '').toLowerCase() === code.toLowerCase());
    if (match && setSelectedBatch) {
      setSelectedBatch(match);
    }
  };

  const handleSaveToHistory = async () => {
    if (!activeBatchData?.batch_code || savingHistory) return;
    setSavingHistory(true);
    const existsIndex = userHistory.findIndex((item) => item.batchCode === activeBatchData.batch_code);
    const nowIso = new Date().toISOString();

    const record = {
      batchCode: activeBatchData.batch_code,
      productName: activeProductName,
      farmName: activeFarmName,
      category: activeCategoryLabel,
      thumb: activeMedia.thumb,
      verifiedAt: nowIso,
      status: activeBatchData.status || 'ON_SHELF',
      tempRange: activeTempRange,
      vehiclePlate: activeVehiclePlate,
    };

    try {
      const saved = await saveConsumerHistoryItem(userKey, record);
      setUserPoints(Number(saved?.points ?? userPoints));
      const savedList = saved?.items ?? saved?.history;
      setUserHistory(Array.isArray(savedList) ? savedList : [record, ...userHistory]);
      setToastMessage(
        existsIndex >= 0
          ? `Đã cập nhật nhật ký kiểm tra lô ${activeBatchData.batch_code} vào CSDL!`
          : `Đã lưu vào sổ tay tra cứu (MongoDB)! +10 điểm tích lũy thành viên.`
      );
    } catch (err) {
      setToastMessage(`Không thể lưu sổ tay lúc này: ${err.message}`);
    } finally {
      setSavingHistory(false);
    }

    setTimeout(() => setToastMessage(''), 3500);
  };

  const handleRemoveHistoryItem = async (batchCode) => {
    try {
      const updated = await deleteConsumerHistoryItem(userKey, batchCode);
      setUserPoints(Number(updated?.points ?? userPoints));
      const updatedList = updated?.items ?? updated?.history;
      setUserHistory(Array.isArray(updatedList) ? updatedList : userHistory.filter((item) => item.batchCode !== batchCode));
    } catch (err) {
      console.warn('Delete history item failed:', err.message);
    }
  };

  const handleClearAllHistory = async () => {
    if (window.confirm('Bạn có chắc chắn muốn xóa toàn bộ lịch sử tra cứu của tài khoản này không?')) {
      try {
        const cleared = await clearConsumerHistory(userKey);
        const clearedList = cleared?.items ?? cleared?.history;
        setUserHistory(Array.isArray(clearedList) ? clearedList : []);
        setUserPoints(Number(cleared?.points ?? 0));
      } catch (err) {
        console.warn('Clear history failed:', err.message);
      }
    }
  };

  const toggleCameraScanner = () => {
    if (isCameraActive) {
      if (scannerTimerRef.current) {
        clearTimeout(scannerTimerRef.current);
        scannerTimerRef.current = null;
      }
      if (scannerRef.current) {
        try {
          scannerRef.current.clear();
        } catch (e) { }
        scannerRef.current = null;
      }
      setIsCameraActive(false);
    } else {
      setIsCameraActive(true);
      scannerTimerRef.current = setTimeout(() => {
        scannerTimerRef.current = null;
        try {
          const el = document.getElementById('consumer-qr-reader');
          if (!el) return;
          const scanner = new Html5QrcodeScanner('consumer-qr-reader', {
            fps: 10,
            qrbox: { width: 240, height: 240 },
            rememberLastUsedCamera: true,
          });
          scannerRef.current = scanner;
          scanner.render(
            (decodedText) => {
              const code = extractCleanTraceCode(decodedText);
              setInputCode(code);
              handleExecuteSearch(code);
              try { scanner.clear(); } catch (e) {}
              scannerRef.current = null;
              setIsCameraActive(false);
              setToastMessage(`Quét mã thành công: ${code}`);
              setTimeout(() => setToastMessage(''), 3000);
            },
            () => {}
          );
        } catch (err) {
          console.error('Không thể mở camera:', err);
        }
      }, 300);
    }
  };

  const handleCopyCode = () => {
    if (!activeBatchData?.batch_code) return;
    copyTextSafe(activeBatchData.batch_code, () => {
      setCopiedBatch(true);
      setTimeout(() => setCopiedBatch(false), 2000);
    });
  };

  const handleCopyTraceUrl = () => {
    copyTextSafe(traceUrl, () => {
      setToastMessage('Đã sao chép liên kết truy xuất nguồn gốc!');
      setTimeout(() => setToastMessage(''), 2500);
    });
  };

  const renderBatchStatusBadge = (status = '') => {
    const s = String(status).toUpperCase();
    if (s.includes('RECALL') || s === 'QC_REJECTED') {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-red-600 text-white shadow-md animate-pulse">
          <AlertTriangle size={13} /> Thu hồi khẩn cấp
        </span>
      );
    }
    if (s === 'SOLD') {
      return (
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs font-bold bg-neutral-600 text-white">
          <CheckCircle size={12} /> Đã bán hết tại siêu thị
        </span>
      );
    }
    if (s === 'ON_SHELF' || s === 'STOCKED_SHELF') {
      return (
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
          <CheckCircle size={12} /> Đang bày bán trên kệ siêu thị
        </span>
      );
    }
    if (s === 'QC_ACCEPTED') {
      return (
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30">
          <ShieldCheck size={12} /> Đạt chuẩn kiểm định KCS TTI
        </span>
      );
    }
    if (s === 'ARRIVED_AT_STORE' || s === 'DELIVERED') {
      return (
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30">
          <Truck size={12} /> Đã cập bến kho • Chờ KCS
        </span>
      );
    }
    if (s === 'IN_TRANSIT') {
      return (
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold bg-purple-500/15 text-purple-600 dark:text-purple-400 border border-purple-500/30">
          <Truck size={12} /> Đang vận chuyển xe lạnh IoT
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold bg-neutral-500/15 text-neutral-600 dark:text-neutral-400 border border-neutral-500/30">
        <Box size={12} /> Đã nhập hệ thống sổ cái
      </span>
    );
  };

  return (
    <div className="min-h-screen relative text-[#1A1A1A] dark:text-[#F5F5F5] font-sans antialiased flex flex-col transition-colors overflow-x-hidden [font-family:'Inter',system-ui,sans-serif]">

      <div className="fixed inset-0 z-0 pointer-events-none">
        <img
          src={CONSUMER_LOGIN_BG}
          alt="SmartChain Fresh Produce Background"
          className="w-full h-full object-cover object-center filter brightness-[0.72] contrast-[1.05]"
        />
        <div className="absolute inset-0 bg-gradient-to-tr from-black/85 via-black/75 to-stone-900/80 backdrop-blur-[1px]" />
      </div>

      {toastMessage && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-lg bg-emerald-600 text-white font-bold text-xs shadow-2xl animate-fade-in flex items-center gap-2 border border-white/20">
          <CheckCircle size={15} />
          {toastMessage}
        </div>
      )}

      <header className="sticky top-0 z-40 h-20 backdrop-blur-2xl bg-white/95 dark:bg-[#1C140F]/95 border-b border-orange-950/10 dark:border-orange-500/15 px-6 sm:px-10 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-white dark:bg-[#231912] border border-orange-950/10 dark:border-white/10 p-1.5 shadow-sm">
            <SmartChainCube size={30} />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight leading-none text-[#1A1A1A] dark:text-white">
              SmartChain Consumer
            </h1>
            <p className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mt-1">
              Cổng tra cứu nguồn gốc &amp; minh bạch nông sản chuỗi khối toàn trình
            </p>
          </div>
        </div>

        <div className="hidden md:flex items-center gap-1.5 p-1 rounded-lg bg-neutral-100 dark:bg-white/[0.06] border border-neutral-200/60 dark:border-white/10 text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveConsumerTab('trace')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all cursor-pointer ${activeConsumerTab === 'trace'
                ? 'bg-[#F95716] text-white shadow-md'
                : 'text-neutral-600 dark:text-neutral-300 hover:text-[#F95716]'
              }`}
          >
            <QrCode size={14} /> Tra cứu tem QR
          </button>
          <button
            type="button"
            onClick={() => setActiveConsumerTab('history')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all cursor-pointer ${activeConsumerTab === 'history'
                ? 'bg-[#F95716] text-white shadow-md'
                : 'text-neutral-600 dark:text-neutral-300 hover:text-[#F95716]'
              }`}
          >
            <ShoppingCart size={14} /> Sổ tay tra cứu ({userHistory.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveConsumerTab('profile')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all cursor-pointer ${activeConsumerTab === 'profile'
                ? 'bg-[#F95716] text-white shadow-md'
                : 'text-neutral-600 dark:text-neutral-300 hover:text-[#F95716]'
              }`}
          >
            <UserCheck size={14} /> Thẻ thành viên & hồ sơ
          </button>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleToggleTheme}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-neutral-200 dark:border-white/10 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 shadow-sm hover:scale-105 active:scale-95 transition-all cursor-pointer"
            title="Đổi giao diện Sáng / Tối"
          >
            {isDark ? <Sun size={16} className="text-amber-400" /> : <Moon size={16} />}
          </button>

          <div className="hidden sm:flex items-center gap-2.5 pl-2 border-l border-neutral-200 dark:border-white/10">
            <div className="h-9 w-9 rounded-lg bg-gradient-to-tr from-[#F95716] to-amber-500 flex items-center justify-center text-white font-semibold text-sm shadow-sm">
              {(currentUser?.fullName || currentUser?.username || 'K').charAt(0).toUpperCase()}
            </div>
            <div className="text-left text-xs leading-tight">
              <span className="font-semibold block text-[#1A1A1A] dark:text-white">
                {currentUser?.fullName || currentUser?.username || 'Khách Hàng Tiêu Dùng'}
              </span>
              <span className="text-[10px] text-[#F95716] font-bold">
                {currentTier.label} ({userPoints} PTS)
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="px-3.5 py-2 rounded-xl text-xs font-bold text-rose-600 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 transition-all cursor-pointer"
          >
            Đăng Xuất
          </button>
        </div>
      </header>

      <div className="md:hidden flex items-center justify-around border-b border-orange-950/10 dark:border-orange-500/10 bg-white dark:bg-[#1C140F] p-2 text-xs font-bold">
        <button
          type="button"
          onClick={() => setActiveConsumerTab('trace')}
          className={`flex items-center gap-1.5 py-2 px-3 rounded-lg ${activeConsumerTab === 'trace' ? 'bg-[#F95716] text-white' : 'text-neutral-500'
            }`}
        >
          <QrCode size={13} /> Tra Cứu
        </button>
        <button
          type="button"
          onClick={() => setActiveConsumerTab('history')}
          className={`flex items-center gap-1.5 py-2 px-3 rounded-lg ${activeConsumerTab === 'history' ? 'bg-[#F95716] text-white' : 'text-neutral-500'
            }`}
        >
          <ShoppingCart size={13} /> Sổ Tay ({userHistory.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveConsumerTab('profile')}
          className={`flex items-center gap-1.5 py-2 px-3 rounded-lg ${activeConsumerTab === 'profile' ? 'bg-[#F95716] text-white' : 'text-neutral-500'
            }`}
        >
          <UserCheck size={13} /> Thẻ Thành Viên
        </button>
      </div>

      {isCameraActive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#1C140F] p-6 shadow-2xl border border-orange-500/20 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100 dark:border-neutral-800">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-orange-500/10 text-[#F95716]">
                  <Camera size={18} />
                </span>
                <h3 className="text-sm font-semibold text-[#1A1A1A] dark:text-white">
                  Quét mã QR bằng camera thật
                </h3>
              </div>
              <button
                type="button"
                onClick={toggleCameraScanner}
                className="p-1.5 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 transition-all cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Hướng camera điện thoại hoặc webcam máy tính vào tem QR trên bao bì sản phẩm để tự động nhận diện mã.
            </p>
            <div id="consumer-qr-reader" className="w-full rounded-lg overflow-hidden border border-neutral-200 dark:border-neutral-800" />
            <button
              type="button"
              onClick={toggleCameraScanner}
              className="w-full py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 text-xs font-bold hover:bg-neutral-200 transition-all cursor-pointer"
            >
              Đóng Camera
            </button>
          </div>
        </div>
      )}

      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8">

        {activeConsumerTab === 'trace' && (
          <div className="space-y-6">

            <div className="rounded-xl border border-orange-950/5 dark:border-orange-500/10 bg-white/95 dark:bg-[#1C140F]/95 backdrop-blur-xl p-6 sm:p-8 shadow-[0_8px_30px_rgb(0,0,0,0.04)] space-y-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-orange-500/10 text-[#F95716] text-[11px] font-semibold uppercase tracking-wider mb-2">
                    <ShieldCheck size={14} /> Minh bạch chuỗi cung ứng thực phẩm
                  </div>
                  <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#1A1A1A] dark:text-white">
                    Tra cứu nguồn gốc &amp; hồ sơ lô hàng
                  </h2>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={toggleCameraScanner}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-orange-500/10 hover:bg-orange-500/20 text-[#F95716] text-xs font-bold border border-orange-500/20 transition-all cursor-pointer"
                  >
                    <Camera size={14} /> Quét bằng camera
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-1">
                <div className="relative flex-1">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400">
                    <Search size={16} />
                  </span>
                  <input
                    type="text"
                    value={inputCode}
                    onChange={(e) => setInputCode(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleExecuteSearch(inputCode)}
                    placeholder="Nhập mã lô hàng: LOT-VEG-2026-001, LOT-MEAT-2026-010..."
                    className="w-full rounded-lg border border-orange-950/10 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.03] pl-11 pr-4 py-3.5 text-xs sm:text-sm font-bold text-[#1A1A1A] dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-[#F95716] transition-all"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleExecuteSearch(inputCode)}
                  className="px-6 py-3.5 rounded-lg bg-gradient-to-r from-[#F95716] to-[#DC460A] hover:from-[#EA4E10] hover:to-[#C83D08] text-white text-xs font-semibold uppercase tracking-wider shadow-md hover:scale-[1.02] active:scale-95 transition-all cursor-pointer shrink-0"
                >
                  Kiểm Tra Ngay
                </button>
              </div>

              <div className="pt-2 border-t border-black/[0.05] dark:border-white/[0.07] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    {availableShelfBatches.length > 0
                      ? 'Sản phẩm đang bày bán trên quầy kệ'
                      : 'Hiện chưa có lô hàng nào đang bày bán — hãy nhập mã lô hoặc quét tem QR để tra cứu'}
                  </span>
                  {availableShelfBatches.length > 0 && (
                    <span className="text-[11px] font-medium text-neutral-400 tabular-nums">
                      {Math.min(availableShelfBatches.length, 6)} mặt hàng
                    </span>
                  )}
                </div>

                {availableShelfBatches.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {availableShelfBatches.slice(0, 6).map((b) => {
                      const isSelected = activeBatchData?.batch_code === b.batch_code;
                      return (
                        <button
                          key={b.batch_code}
                          type="button"
                          onClick={() => {
                            setInputCode(b.batch_code);
                            handleExecuteSearch(b.batch_code);
                          }}
                          className={`group flex flex-col justify-between rounded-lg border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                            isSelected
                              ? 'border-[#F95716] bg-[#FFF5EF] dark:border-[#F95716] dark:bg-[#F95716]/15 shadow-sm'
                              : 'border-black/[0.07] bg-neutral-50/80 hover:border-[#F95716]/45 hover:bg-white dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`tabular-nums text-[11px] font-semibold ${
                                isSelected ? 'text-[#F95716]' : 'text-neutral-500 dark:text-neutral-400 group-hover:text-[#F95716]'
                              }`}
                            >
                              {b.batch_code}
                            </span>
                            {isSelected && (
                              <span className="h-2 w-2 shrink-0 rounded-full bg-[#F95716]" />
                            )}
                          </div>
                          <div className="mt-1 text-xs font-medium text-[#1A1A1A] dark:text-[#F5F5F5] truncate">
                            {b.product_name || b.productName}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {!activeBatchData ? (
              <div className="rounded-xl border border-orange-950/5 dark:border-orange-500/10 bg-white dark:bg-[#1C140F] p-10 text-center space-y-2 shadow-sm">
                <div className={`text-sm font-bold ${traceError ? 'text-red-600 dark:text-red-400' : 'text-[#1A1A1A] dark:text-white'}`}>
                  {isTraceLoading
                    ? 'Đang tải dữ liệu truy xuất từ cơ sở dữ liệu...'
                    : traceError || 'Chưa có lô hàng nào được chọn để tra cứu'}
                </div>
                <p className="text-xs text-neutral-400">
                  Nhập đúng mã lô hàng (VD: LOT-VEG-2026-001) hoặc quét mã QR trên bao bì sản phẩm để xem hồ sơ nguồn gốc thực tế từ MongoDB &amp; Blockchain.
                </p>
              </div>
            ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

              <div className="lg:col-span-2 rounded-xl border border-orange-950/5 dark:border-orange-500/10 bg-white dark:bg-[#1C140F] p-6 sm:p-8 shadow-[0_8px_30px_rgb(0,0,0,0.04)] space-y-6">

                <div className="flex items-start justify-between gap-4 pb-5 border-b border-orange-950/5 dark:border-orange-500/10">
                  <div className="flex items-center gap-4">
                    <div className="h-20 w-20 rounded-lg overflow-hidden border border-orange-500/20 shadow-sm shrink-0 bg-neutral-100 dark:bg-neutral-800">
                      <img
                        src={activeMedia.thumb}
                        alt={activeProductName}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="inline-block px-2.5 py-0.5 rounded-lg text-[10.5px] font-semibold uppercase bg-orange-500/10 text-[#F95716]">
                          {activeCategoryLabel}
                        </span>
                        {renderBatchStatusBadge(activeBatchData.status)}
                      </div>
                      <h3 className="text-lg sm:text-xl font-semibold text-[#1A1A1A] dark:text-white">
                        {activeProductName}
                      </h3>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1">
                          <MapPin size={13} className="text-[#F95716]" /> {activeFarmName}
                        </span>
                        <span>&bull;</span>
                        <span className="font-bold text-[#F95716]">
                          Giá bán lẻ: {(() => {
                            const isSoldAlready = Boolean(liveTraceDetails?.sealVoidAlreadySold);
                            const rawP = Number(
                              (isSoldAlready ? liveTraceDetails?.itemUnit?.price : null) ||
                              activeBatchData?.unit_price ||
                              activeBatchData?.unitPrice ||
                              liveTraceDetails?.itemUnit?.price ||
                              activeBatchData?.item_qr_serials?.[0]?.price ||
                              0
                            );
                            const discountPct = Number(liveTraceDetails?.aiFreshnessEvaluation?.suggestedDiscountPercent ?? 0);
                            if (rawP <= 0) return 'Chưa niêm yết';
                            const applyDiscount = !isSoldAlready && discountPct > 0 && discountPct < 100;
                            const finalP = applyDiscount ? Math.round(rawP * (1 - discountPct / 100)) : rawP;
                            return `${finalP.toLocaleString('vi-VN')} đ${applyDiscount ? ` (-${discountPct}% FEFO)` : ''}`;
                          })()}
                        </span>
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="text-xs tabular-nums font-bold px-3 py-1.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:text-[#F95716] transition-all shrink-0 cursor-pointer"
                    title="Sao chép mã lô"
                  >
                    {copiedBatch ? 'Đã chép' : activeBatchData.batch_code}
                  </button>
                </div>

                {(String(activeBatchData.status || '').toUpperCase().includes('RECALL') ||
                  String(activeBatchData.status || '').toUpperCase() === 'QC_REJECTED') && (
                  <div className="p-4 rounded-lg bg-red-600 text-white shadow-md border border-red-400 space-y-1">
                    <div className="flex items-center gap-2 font-semibold text-sm">
                      <AlertTriangle size={18} />
                      CẢNH BÁO AN TOÀN THỰC PHẨM KHẨN CẤP (RECALL NOTICE)
                    </div>
                    <p className="text-xs text-red-100 leading-relaxed">
                      Lô hàng này đã bị hệ thống SmartChain ban hành lệnh thu hồi khẩn cấp
                      {(activeBatchData?.dynamic_attributes?.recall_reason || activeBatchData?.recall_reason || activeBatchData?.qc_inspection?.reason)
                        ? ` (${activeBatchData.dynamic_attributes?.recall_reason || activeBatchData.recall_reason || activeBatchData.qc_inspection?.reason})`
                        : ''}.
                      Quý khách vui lòng <strong>KHÔNG SỬ DỤNG</strong> sản phẩm này và liên hệ ngay với quầy Chăm Sóc Khách Hàng của siêu thị để được hoàn trả 100% giá trị.
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">

                  <div className="p-4 sm:p-5 rounded-lg bg-neutral-50/85 dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/10">
                    <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider block whitespace-nowrap">
                      Chỉ số TTI
                    </span>
                    {(() => {
                      const stUp = String(activeBatchData.status || '').toUpperCase();
                      const isRecalled = stUp.includes('RECALL') || stUp === 'QC_REJECTED';
                      const isUnshipped = ['CREATED', 'ASSIGNED_PENDING', 'READY_FOR_PICKUP'].includes(stUp);
                      const ttiScore =
                        liveTraceDetails?.aiFreshnessEvaluation?.ttiFreshnessScore ??
                        activeBatchData?.qc_inspection?.ttiFreshnessScore ??
                        activeBatchData?.qcInspection?.ttiFreshnessScore ??
                        null;
                      return (
                        <div
                          className={`mt-2 text-2xl sm:text-[28px] font-semibold tracking-tight leading-tight tabular-nums whitespace-nowrap ${
                            isRecalled
                              ? 'text-red-500'
                              : isUnshipped
                              ? 'text-amber-500'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {isRecalled
                            ? 'ĐÃ THU HỒI'
                            : isUnshipped
                            ? 'Chờ xuất bến'
                            : ttiScore != null
                            ? `${Number(ttiScore).toFixed(1)}% Tươi`
                            : 'Đang tính TTI...'}
                        </div>
                      );
                    })()}
                  </div>

                  <div className="p-4 sm:p-5 rounded-lg bg-neutral-50/85 dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/10">
                    <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider block whitespace-nowrap">
                      Nhiệt độ chuẩn
                    </span>
                    <div className="mt-2 text-2xl sm:text-[28px] font-semibold tracking-tight leading-tight text-[#F95716] tabular-nums whitespace-nowrap">
                      {activeTempRange}
                    </div>
                  </div>

                  <div className="p-4 sm:p-5 rounded-lg bg-neutral-50/85 dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/10">
                    <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider block whitespace-nowrap">
                      Xe vận chuyển
                    </span>
                    <div className="mt-2.5 inline-flex items-center justify-center rounded-md border-2 border-neutral-900 bg-[#F6C343] px-4 py-1.5 shadow-sm">
                      <span className="tabular-nums text-base sm:text-lg font-semibold tracking-wider text-neutral-950 whitespace-nowrap tabular-nums">
                        {activeVehiclePlate}
                      </span>
                    </div>
                  </div>

                  <div className="p-4 sm:p-5 rounded-lg bg-neutral-50/85 dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/10">
                    <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider block whitespace-nowrap">
                      Chứng nhận
                    </span>
                    {(() => {
                      const stdList =
                        activeStandards.length > 0
                          ? activeStandards
                          : [activeBatchData?.certification || 'SmartChain Verified'];
                      const primaryStd = stdList[0];
                      const extraStds = stdList.slice(1);
                      return (
                        <div className="mt-2">
                          <div className="flex items-center gap-2 text-2xl sm:text-[26px] font-semibold tracking-tight leading-tight text-[#1A1A1A] dark:text-[#F5F5F5]">
                            <ShieldCheck size={22} className="text-[#F95716] shrink-0" />
                            <span>{primaryStd}</span>
                          </div>
                          {extraStds.length > 0 && (
                            <div className="mt-1.5 text-[13px] font-medium text-neutral-600 dark:text-neutral-300 leading-snug">
                              {extraStds.join(' • ')}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                <div className="pt-2">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                      Lộ trình chuỗi cung ứng khép kín
                    </h4>
                    <span className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400">
                      3 giai đoạn giám sát
                    </span>
                  </div>

                  <div className="relative pl-7 space-y-3.5 before:absolute before:left-3 before:top-2 before:bottom-2 before:w-0.5 before:bg-orange-950/10 dark:before:bg-white/10">

                    <div className="relative group">
                      <span className="absolute -left-7 top-1 h-6 w-6 rounded-lg bg-[#F95716] text-white flex items-center justify-center font-semibold text-xs shadow-sm ring-4 ring-white dark:ring-[#1C140F]">
                        1
                      </span>
                      <div className="p-3.5 rounded-lg bg-neutral-50/80 dark:bg-white/[0.02] border border-orange-950/5 dark:border-white/5 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#1A1A1A] dark:text-white text-xs">
                            Cơ sở sản xuất & Ký số Genesis Block
                          </span>
                          <span className="text-[10.5px] tabular-nums text-[#F95716] font-bold">Block #0</span>
                        </div>
                        <p className="text-neutral-600 dark:text-neutral-400 text-[11px] leading-relaxed">
                          Xuất xưởng tại <strong>{activeFarmName}</strong>, đóng gói niêm phong và ghi nhận khối khởi tạo (Genesis Block) vào sổ cái chuỗi khối bất biến.
                        </p>
                      </div>
                    </div>

                    <div className="relative group">
                      <span className="absolute -left-7 top-1 h-6 w-6 rounded-lg bg-[#F95716] text-white flex items-center justify-center font-semibold text-xs shadow-sm ring-4 ring-white dark:ring-[#1C140F]">
                        2
                      </span>
                      <div className="p-3.5 rounded-lg bg-neutral-50/80 dark:bg-white/[0.02] border border-orange-950/5 dark:border-white/5 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#1A1A1A] dark:text-white text-xs">
                            Vận chuyển xe lạnh IoT đa nhiệt độ
                          </span>
                          <span className="text-[10.5px] tabular-nums text-neutral-500 font-bold">{activeVehiclePlate}</span>
                        </div>
                        <p className="text-neutral-600 dark:text-neutral-400 text-[11px] leading-relaxed">
                          {['IN_TRANSIT', 'ARRIVED_AT_STORE', 'DELIVERED', 'QC_ACCEPTED', 'ON_SHELF', 'SOLD', 'QC_REJECTED', 'RECALL_PENDING_PRODUCER', 'RECALLED'].includes(String(activeBatchData.status || '').toUpperCase())
                            ? `Đội xe lạnh chuyên dụng duy trì liên tục dải nhiệt bảo quản chuẩn ${activeTempRange}, cảm biến IoT truyền dữ liệu vi khí hậu theo thời gian thực.`
                            : `Lô hàng đang chờ xe tải lạnh tiếp nhận và khởi hành theo dải nhiệt chuẩn ${activeTempRange}.`}
                        </p>
                      </div>
                    </div>

                    <div className="relative group">
                      <span className="absolute -left-7 top-1 h-6 w-6 rounded-lg bg-[#F95716] text-white flex items-center justify-center font-semibold text-xs shadow-sm ring-4 ring-white dark:ring-[#1C140F]">
                        3
                      </span>
                      <div className="p-3.5 rounded-lg bg-neutral-50/80 dark:bg-white/[0.02] border border-orange-950/5 dark:border-white/5 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#1A1A1A] dark:text-white text-xs">
                            Nghiệm thu KCS & Trưng bày quầy kệ FEFO siêu thị
                          </span>
                          <span className={`text-[10.5px] tabular-nums font-bold ${
                            String(activeBatchData.status || '').toUpperCase().includes('RECALL') || String(activeBatchData.status || '').toUpperCase() === 'QC_REJECTED'
                              ? 'text-red-600'
                              : ['QC_ACCEPTED', 'ON_SHELF', 'SOLD'].includes(String(activeBatchData.status || '').toUpperCase())
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600'
                          }`}>
                            {String(activeBatchData.status || '').toUpperCase().includes('RECALL') || String(activeBatchData.status || '').toUpperCase() === 'QC_REJECTED'
                              ? 'Đã Thu Hồi'
                              : String(activeBatchData.status || '').toUpperCase() === 'SOLD'
                              ? 'Đã Bán Hết'
                              : String(activeBatchData.status || '').toUpperCase() === 'ON_SHELF'
                              ? 'Đang Bày Bán Trên Kệ'
                              : String(activeBatchData.status || '').toUpperCase() === 'QC_ACCEPTED'
                              ? 'Đã Kiểm Định Đạt Chuẩn'
                              : 'Đang Chờ Kiểm Định'}
                          </span>
                        </div>
                        <p className="text-neutral-600 dark:text-neutral-400 text-[11px] leading-relaxed">
                          {String(activeBatchData.status || '').toUpperCase().includes('RECALL') || String(activeBatchData.status || '').toUpperCase() === 'QC_REJECTED'
                            ? 'Lô hàng không đạt yêu cầu kiểm định hoặc có lệnh thu hồi khẩn cấp, đã bị khóa lưu thông toàn hệ thống.'
                            : ['ON_SHELF', 'SOLD'].includes(String(activeBatchData.status || '').toUpperCase())
                            ? 'KCS đã đối soát chỉ số độ tươi Arrhenius TTI, chấp thuận nhập kho và xếp lên quầy kệ bán lẻ theo thứ tự ưu tiên hạn sử dụng FEFO.'
                            : String(activeBatchData.status || '').toUpperCase() === 'QC_ACCEPTED'
                            ? 'KCS đã kiểm định đạt chuẩn chất lượng chuỗi lạnh và chuyển giao bộ phận quầy kệ chuẩn bị trưng bày.'
                            : 'Lô hàng chưa hoàn tất bước kiểm định KCS tại cổng tiếp nhận siêu thị.'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-orange-950/5 dark:border-orange-500/10">
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">
                    Lưu sản phẩm này để theo dõi quyền lợi an toàn thực phẩm và tích điểm thành viên.
                  </span>
                  <button
                    type="button"
                    disabled={savingHistory}
                    onClick={handleSaveToHistory}
                    className="w-full sm:w-auto px-5 py-2.5 rounded-lg bg-gradient-to-r from-[#F95716] to-[#DC460A] hover:from-[#EA4E10] hover:to-[#C83D08] text-white text-xs font-bold shadow-sm active:scale-[0.98] transition-all disabled:opacity-40 cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle size={14} /> {savingHistory ? 'Đang lưu...' : 'Lưu Vào Sổ Tay (+10 Điểm)'}
                  </button>
                </div>
              </div>

              <div className="space-y-6">

                <div className="rounded-xl border border-orange-950/5 dark:border-orange-500/10 bg-white dark:bg-[#1C140F] p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] text-center space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                      Tem điện tử bất biến
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      {traceUrl.includes('trycloudflare.com')
                        ? 'Cloudflare Live'
                        : (traceUrl.includes('localhost') || traceUrl.includes('127.0.0.1'))
                        ? 'Localhost Live'
                        : 'LAN Live'}
                    </span>
                  </div>

                  <h4 className="text-sm font-semibold text-[#1A1A1A] dark:text-white">
                    Mã QR truy xuất nguồn gốc
                  </h4>

                  <div className="p-4 bg-white rounded-lg border border-neutral-200 dark:border-neutral-800 shadow-inner inline-flex flex-col items-center justify-center">
                    <QRCodeSVG
                      value={traceUrl}
                      size={180}
                      level="H"
                      includeMargin={true}
                    />
                    <span className="mt-2 text-[10.5px] tabular-nums font-bold text-neutral-500 break-all max-w-[200px]">
                      {activeBatchData.batch_code}
                    </span>
                  </div>

                  <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                    Quét trực tiếp bằng camera điện thoại tại siêu thị để mở Hộ chiếu toàn trình (không cần đăng nhập).
                  </p>

                  <div className="space-y-2 pt-1">
                    <a
                      href={traceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#F95716] to-[#DC460A] hover:from-[#EA4E10] hover:to-[#C83D08] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition-all"
                    >
                      <ExternalLink size={14} /> Mở trang Passport công khai ↗
                    </a>

                    <button
                      type="button"
                      onClick={handleCopyTraceUrl}
                      className="w-full py-2 px-4 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                    >
                      <Copy size={13} /> Sao Chép Đường Dẫn Tem
                    </button>
                  </div>

                  <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 text-left space-y-2">
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span className="font-bold text-neutral-500 dark:text-neutral-400">
                        Chọn chế độ máy chủ quét mã:
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const localUrl = currentOriginHost || (typeof window !== 'undefined' ? window.location.origin : '');
                          setCustomHost(localUrl);
                          try { localStorage.setItem('smartchain_custom_host', localUrl); } catch (e) { }
                          setToastMessage(`Đã chuyển sang địa chỉ mạng nội bộ: ${localUrl}`);
                          setTimeout(() => setToastMessage(''), 2500);
                        }}
                        className={`py-1.5 px-2 rounded-xl text-[10.5px] font-bold border transition-all cursor-pointer text-center ${!customHost.includes('trycloudflare.com')
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 shadow-sm'
                            : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700'
                          }`}
                        title="Dùng địa chỉ máy chủ hiện tại trong mạng LAN / Wi-Fi"
                      >
                        📡 Mạng LAN / Nội bộ
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          fetch('/active_tunnel.json?t=' + Date.now())
                            .then((res) => (res.ok ? res.json() : null))
                            .then((data) => {
                              if (data && data.tunnelUrl) {
                                setCustomHost(data.tunnelUrl);
                                try { localStorage.setItem('smartchain_custom_host', data.tunnelUrl); } catch (e) { }
                                setToastMessage('Đã đồng bộ link Cloudflare Tunnel mới nhất');
                              } else {
                                setToastMessage('Chưa phát hiện Cloudflare Tunnel đang chạy');
                              }
                              setTimeout(() => setToastMessage(''), 2500);
                            })
                            .catch(() => {
                              setToastMessage('Chưa phát hiện Cloudflare Tunnel đang chạy');
                              setTimeout(() => setToastMessage(''), 2500);
                            });
                        }}
                        className={`py-1.5 px-2 rounded-xl text-[10.5px] font-bold border transition-all cursor-pointer text-center ${customHost.includes('trycloudflare.com')
                            ? 'bg-orange-500/15 text-[#F95716] border-orange-500/30 shadow-sm'
                            : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700'
                          }`}
                        title="Đồng bộ link Cloudflare Tunnel đang hoạt động từ /active_tunnel.json"
                      >
                        ☁️ Đồng bộ Cloudflare
                      </button>
                    </div>

                    <input
                      type="text"
                      value={customHost}
                      onChange={(e) => {
                        const val = e.target.value.trim();
                        setCustomHost(val);
                        try {
                          localStorage.setItem('smartchain_custom_host', val);
                        } catch (err) { }
                      }}
                      placeholder="Nhập IP LAN hoặc link tunnel..."
                      className="w-full rounded-xl border border-orange-950/10 dark:border-orange-500/20 bg-neutral-50 dark:bg-black/30 px-3 py-1.5 tabular-nums text-[11px] font-bold text-[#F95716] focus:outline-none focus:border-[#F95716]"
                    />

                  </div>
                </div>

                <div className="rounded-xl border border-orange-950/5 dark:border-orange-500/10 bg-neutral-50/80 dark:bg-[#1A130E] p-6 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="p-2 rounded-xl bg-[#F95716]/10 text-[#F95716]">
                        <ShieldCheck size={18} />
                      </div>
                      <div>
                        <h4 className="text-xs font-semibold uppercase text-[#1A1A1A] dark:text-white">
                          Bảo chứng thuật toán ECDSA
                        </h4>
                      </div>
                    </div>
                    {(() => {
                      const chainValid = liveTraceDetails?.blockchainVerification?.chainValid;
                      return (
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                            chainValid === true
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : chainValid === false
                              ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                              : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {chainValid === true
                            ? 'Chữ ký hợp lệ'
                            : chainValid === false
                            ? 'Cảnh báo sai lệch'
                            : 'Chờ đối soát'}
                        </span>
                      );
                    })()}
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-black/30 border border-neutral-200/60 dark:border-white/5 tabular-nums text-[10px] text-neutral-500 dark:text-neutral-400 break-all">
                    Tx: {liveTraceDetails?.blockchainVerification?.latestHash ||
                      (liveTraceDetails?.blockchainLedger?.length > 0
                        ? (liveTraceDetails.blockchainLedger[liveTraceDetails.blockchainLedger.length - 1]?.currentHash ||
                           liveTraceDetails.blockchainLedger[liveTraceDetails.blockchainLedger.length - 1]?.current_hash)
                        : null) ||
                      'Đang đồng bộ sổ cái ECDSA...'}
                  </div>
                </div>
              </div>
            </div>
            )}
          </div>
        )}

        {activeConsumerTab === 'history' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 sm:p-8 rounded-xl bg-white dark:bg-[#1C140F] border border-orange-950/5 dark:border-orange-500/10 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
              <div>
                <h2 className="text-xl sm:text-2xl font-semibold text-[#1A1A1A] dark:text-white">
                  Sổ tay tra cứu &amp; lịch sử nông sản
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-4 py-2 rounded-lg bg-orange-500/10 text-[#F95716] font-semibold text-xs">
                  {userHistory.length} sản phẩm đã lưu
                </span>
                {userHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAllHistory}
                    className="p-2 rounded-xl text-rose-500 hover:bg-rose-500/10 transition-all cursor-pointer"
                    title="Xóa toàn bộ lịch sử"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            </div>

            {userHistory.length === 0 ? (
              <div className="rounded-xl border border-dashed border-neutral-300 dark:border-neutral-800 bg-white/60 dark:bg-white/[0.01] p-10 sm:p-14 text-center space-y-4">
                <div className="w-16 h-16 rounded-xl bg-orange-500/10 text-[#F95716] flex items-center justify-center mx-auto shadow-sm">
                  <ShoppingCart size={28} />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base sm:text-lg font-semibold text-[#1A1A1A] dark:text-white">
                    Chưa có sản phẩm nào trong sổ tay
                  </h3>
                  <p className="text-xs sm:text-sm text-neutral-400 max-w-md mx-auto leading-relaxed">
                    Tài khoản của bạn chưa thực hiện lần tra cứu tem nào. Hãy nhập mã lô hoặc quét tem QR tại siêu thị để xem lý lịch nguồn gốc và tích lũy điểm thưởng thành viên!
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveConsumerTab('trace')}
                  className="px-6 py-3 rounded-lg bg-gradient-to-r from-[#F95716] to-[#DC460A] hover:from-[#EA4E10] hover:to-[#C83D08] text-white text-xs font-semibold shadow-md hover:scale-[1.02] active:scale-95 transition-all cursor-pointer inline-flex items-center gap-2"
                >
                  <QrCode size={14} /> Tra cứu sản phẩm ngay
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {userHistory.map((item) => (
                  <div
                    key={item.batchCode}
                    className="p-6 rounded-xl bg-white dark:bg-[#1C140F] border border-orange-950/5 dark:border-orange-500/10 shadow-sm hover:shadow-md transition-all flex flex-col md:flex-row md:items-center justify-between gap-5"
                  >
                    <div className="flex items-start gap-4">
                      <div className="h-16 w-16 rounded-lg overflow-hidden border border-orange-500/20 bg-neutral-100 dark:bg-neutral-800 shrink-0 shadow-sm">
                        <img
                          src={item.thumb}
                          alt={item.productName}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="tabular-nums text-xs font-semibold text-[#F95716]">{item.batchCode}</span>
                          <span className={`px-2.5 py-0.5 rounded-lg text-[10px] font-semibold ${
                            String(item.status || '').toUpperCase().includes('RECALL') || String(item.status || '').toUpperCase() === 'QC_REJECTED'
                              ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                              : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          }`}>
                            {String(item.status || '').toUpperCase().includes('RECALL') || String(item.status || '').toUpperCase() === 'QC_REJECTED'
                              ? 'Cảnh báo Thu Hồi'
                              : (item.status || 'Đã xác thực')}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-neutral-100 dark:bg-neutral-800 text-neutral-500">
                            {item.category}
                          </span>
                        </div>
                        <h3 className="text-base font-semibold text-[#1A1A1A] dark:text-white mt-1">
                          {item.productName}
                        </h3>
                        <div className="flex flex-wrap items-center gap-4 text-xs text-neutral-500 dark:text-neutral-400 mt-1.5">
                          <span className="flex items-center gap-1">
                            <MapPin size={12} className="text-[#F95716]" /> {item.farmName}
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock size={12} /> {(() => {
                              const d = item.verifiedAt ? new Date(item.verifiedAt) : null;
                              return d && !Number.isNaN(d.getTime())
                                ? `${d.toLocaleDateString('vi-VN')} ${d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
                                : '—';
                            })()}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end md:self-center">
                      <button
                        type="button"
                        onClick={() => {
                          setInputCode(item.batchCode);
                          handleExecuteSearch(item.batchCode);
                          setActiveConsumerTab('trace');
                        }}
                        className="px-4 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 text-xs font-bold transition-all cursor-pointer"
                      >
                        Xem Lại Lô
                      </button>

                      <a
                        href={customHost ? `${customHost.replace(/\/+$/, '')}/trace/${encodeURIComponent(item.batchCode)}?readonly=1` : `/trace/${encodeURIComponent(item.batchCode)}?readonly=1`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#F95716] to-[#DC460A] hover:from-[#EA4E10] hover:to-[#C83D08] text-white text-xs font-semibold shadow-sm transition-all flex items-center gap-1.5"
                      >
                        <ExternalLink size={13} /> Passport ↗
                      </a>

                      <button
                        type="button"
                        onClick={() => handleRemoveHistoryItem(item.batchCode)}
                        className="p-2 rounded-xl text-neutral-400 hover:text-rose-500 transition-all cursor-pointer"
                        title="Xóa khỏi sổ tay"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeConsumerTab === 'profile' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

            <div className="lg:col-span-1 space-y-4">
              <div className="relative overflow-hidden rounded-xl border border-orange-950/10 dark:border-orange-500/20 bg-white dark:bg-[#231912] text-[#1A1A1A] dark:text-[#F5F5F5] shadow-[0_12px_32px_rgba(26,20,14,0.08)]">
                <div className="p-6 space-y-6">
                  <div className="flex justify-between items-start gap-3">
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#F95716]">
                        Thẻ thành viên điện tử
                      </span>
                      <h3 className="text-lg font-semibold mt-1 text-[#1A1A1A] dark:text-white">
                        {currentTier.label}
                      </h3>
                    </div>
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-orange-500/10 border border-orange-500/20">
                      <Crown size={20} className={currentTier.iconColor} />
                    </span>
                  </div>

                  <div>
                    <span className="text-[11px] text-neutral-500 dark:text-neutral-400 uppercase tracking-wider block font-semibold">
                      Chủ thẻ
                    </span>
                    <span className="text-lg font-semibold block mt-0.5 text-[#1A1A1A] dark:text-white">
                      {currentUser?.fullName || currentUser?.username || 'Khách hàng'}
                    </span>
                    <span className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 block tabular-nums">
                      Mã thành viên: {currentUser?.userId || currentUser?.email || 'SC-CONSUMER-2026'}
                    </span>
                  </div>

                  <div className="flex justify-between items-end pt-4 border-t border-orange-950/10 dark:border-orange-500/15">
                    <div>
                      <span className="text-[10.5px] text-neutral-500 dark:text-neutral-400 uppercase tracking-wider block">
                        Hạng thẻ
                      </span>
                      <span className={`inline-block mt-1 px-2.5 py-0.5 rounded-md text-xs font-semibold ${currentTier.badgeClass}`}>
                        {currentTier.name}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10.5px] text-neutral-500 dark:text-neutral-400 uppercase tracking-wider block">
                        Điểm tích lũy
                      </span>
                      <span className="text-lg font-semibold tabular-nums text-[#F95716]">
                        {userPoints} điểm
                      </span>
                    </div>
                  </div>

                  {currentTier.nextTier && (
                    <div className="pt-3 border-t border-orange-950/10 dark:border-orange-500/15 space-y-1.5">
                      <div className="flex justify-between text-[11px] text-neutral-500 dark:text-neutral-400 font-semibold">
                        <span>Tiến độ lên hạng {currentTier.nextTier}</span>
                        <span className="tabular-nums">Còn {currentTier.needed} điểm</span>
                      </div>
                      <div className="h-2 w-full bg-orange-950/10 dark:bg-white/10 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#F95716] to-amber-500 rounded-full transition-all duration-500"
                          style={{ width: `${Math.min(100, (userPoints / (userPoints + currentTier.needed)) * 100)}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-orange-950/5 dark:border-orange-500/10 bg-white dark:bg-[#1C140F] p-6 space-y-3 shadow-sm">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                  Quyền lợi người tiêu dùng
                </h4>
                <ul className="space-y-2.5 text-xs text-neutral-600 dark:text-neutral-300">
                  <li className="flex items-center gap-2">
                    <CheckCircle size={14} className="text-emerald-500 shrink-0" />
                    <span>Bảo hiểm chất lượng chuỗi lạnh IoT 100%</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle size={14} className="text-emerald-500 shrink-0" />
                    <span>Tích điểm đổi quà nông sản sạch sau mỗi lần tra cứu tem</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle size={14} className="text-emerald-500 shrink-0" />
                    <span>Xem toàn bộ dữ liệu minh bạch nhiệt độ xe lạnh và KCS</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle size={14} className="text-emerald-500 shrink-0" />
                    <span>Thông báo kịp thời nếu có lệnh thu hồi từ cơ quan quản lý</span>
                  </li>
                </ul>
              </div>
            </div>

            <div className="lg:col-span-2 rounded-xl border border-orange-950/5 dark:border-orange-500/10 bg-white dark:bg-[#1C140F] p-6 sm:p-8 shadow-[0_8px_30px_rgb(0,0,0,0.04)] space-y-6">
              <div>
                <h3 className="text-xl font-semibold text-[#1A1A1A] dark:text-white">
                  Thông tin tài khoản khách hàng
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-lg bg-neutral-50/70 dark:bg-white/[0.02] border border-neutral-200/60 dark:border-white/5">
                  <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">Tên đăng nhập</span>
                  <span className="text-sm font-semibold text-[#1A1A1A] dark:text-white mt-1 block">
                    {currentUser?.username || 'Chưa đặt'}
                  </span>
                </div>

                <div className="p-4 rounded-lg bg-neutral-50/70 dark:bg-white/[0.02] border border-neutral-200/60 dark:border-white/5">
                  <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">Họ và tên</span>
                  <span className="text-sm font-semibold text-[#1A1A1A] dark:text-white mt-1 block">
                    {currentUser?.fullName || 'Khách hàng SmartChain'}
                  </span>
                </div>

                <div className="p-4 rounded-lg bg-neutral-50/70 dark:bg-white/[0.02] border border-neutral-200/60 dark:border-white/5">
                  <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">Địa chỉ Email / Liên hệ</span>
                  <span className="text-sm font-semibold text-[#1A1A1A] dark:text-white mt-1 block">
                    {currentUser?.phone || currentUser?.email || 'Chưa cung cấp'}
                  </span>
                </div>

                <div className="p-4 rounded-lg bg-neutral-50/70 dark:bg-white/[0.02] border border-neutral-200/60 dark:border-white/5">
                  <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">Sản phẩm đã tra cứu</span>
                  <span className="text-sm font-semibold text-[#1A1A1A] dark:text-white mt-1 block tabular-nums">
                    {userHistory.length} sản phẩm
                  </span>
                </div>
              </div>

              <div className="pt-4 flex items-center justify-end border-t border-orange-950/5 dark:border-orange-500/10">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="px-5 py-2.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 border border-rose-500/20 text-xs font-bold transition-all cursor-pointer"
                >
                  Đăng xuất tài khoản
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
