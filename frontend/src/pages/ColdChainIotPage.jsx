import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  MapPin,
  Activity,
  Cpu,
  Repeat,
  Power,
  Truck,
  CheckCircle,
  Clock,
  AlertTriangle,
  Box,
  Search,
  Copy,
  X,
  ShieldCheck,
  Unlock,
  Lock,
  ChevronLeft,
  ChevronRight,
  Wifi,
  WifiOff,
} from '../components/MomentumIcons';
import CustomSelect from '../components/common/CustomSelect';
import {
  VietnamColdChainMap,
  DualAxisTelemetryChart,
  getRouteForBatch,
  getInterpolatedPosition,
  useRoadRoute,
} from '../components/ColdChainWidgets';
import {
  fetchDriverTrips,
  resetDriverTrip,
  assignBatchToDriver,
  revokeBatchAssignment,
  respondToBatchAssignment,
  requestDoorOpen,
  approveDoorOpen,
  openTruckDoor,
  sendRelayCommand,
} from '../services/api';

export default function ColdChainIotPage({
  latestTelemetry,
  selectedBatch,
  selectedProfile,
  telemetryList = [],
  blockchainVerification = null,
  isDark,
  currentTemp = null,
  currentHumidity = null,
  currentGas = null,
  tempStatusText = 'An toàn',
  relayState,
  handleToggleRelay,
  handleOtaSync,
  handleStartDriverTrip,
  handleResumeDriverTrip,
  handleCompleteDriverTrip,
  onClearTelemetry,
  currentUser,
  batches = [],
  onSelectBatch,
  refreshCoreData,
  enterpriseUsersList = [],
  setSystemAlert,
}) {
  const CARD =
    'rounded-xl border border-white/75 bg-white/60 p-6 shadow-[0_6px_28px_rgba(26,20,14,0.05)] backdrop-blur-xl dark:border-orange-500/15 dark:bg-[#1C140F]/70';

  const [tripData, setTripData] = useState(null);
  const [loadingTrips, setLoadingTrips] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const [transitTick, setTransitTick] = useState(0);

  const [tripSearchQuery, setTripSearchQuery] = useState('');
  const [tripPage, setTripPage] = useState(1);
  const TRIPS_PER_PAGE = 10;

  const [selectedTripDetail, setSelectedTripDetail] = useState(null);
  const [copiedTx, setCopiedTx] = useState(false);

  const [selectedDriverToAssign, setSelectedDriverToAssign] = useState('');

  const [showDoorModal, setShowDoorModal] = useState(false);
  const [doorOpenReason, setDoorOpenReason] = useState('');
  const [doorSubmitting, setDoorSubmitting] = useState(false);
  const [truckBusyAlert, setTruckBusyAlert] = useState(null);

  const [postDeliveryCountdown, setPostDeliveryCountdown] = useState(null);
  const deliveredCountdownBatchRef = React.useRef(null);

  const [isSimulatedOffline, setIsSimulatedOffline] = useState(false);

  const extractPlate = (raw) => {
    const s = String(raw || '').trim();
    if (!s || s.toUpperCase().includes('CHƯA')) return '';
    const m = s.match(/\b\d{2}[A-Z]-?\d{3,5}(?:\.\d{2})?\b/i);
    if (m) return m[0].toUpperCase();
    return s.replace(/^Xe\s*(?:tải\s*lạnh|đông\s*lạnh|lạnh|tải)?\s*/i, '').trim().toUpperCase();
  };

  useEffect(() => {
    setIsSimulatedOffline(false);
  }, [selectedBatch?.batch_code]);

  useEffect(() => {
    const onEsc = (e) => {
      if (e.key === 'Escape') {
        setShowDoorModal(false);
        setSelectedTripDetail(null);
        setTruckBusyAlert(null);
      }
    };
    if (showDoorModal || selectedTripDetail) {
      window.addEventListener('keydown', onEsc);
      return () => window.removeEventListener('keydown', onEsc);
    }
  }, [showDoorModal, selectedTripDetail]);

  const handleToggleOfflineMode = async () => {
    if (!isTripRunning) return;
    const nextState = !isSimulatedOffline;
    setIsSimulatedOffline(nextState);
    const action = nextState ? 'SIMULATE_OFFLINE' : 'SIMULATE_ONLINE';
    const reason = nextState ? 'Mô phỏng xe đi vào vùng mất sóng 4G/WiFi (Đèo/Hầm)' : 'Xe ra khỏi vùng mất sóng, khôi phục mạng';
    const targetDevId = batchTransport?.iot_device_id || latestTelemetry?.device_id || '';
    if (!targetDevId) {
      if (setSystemAlert) {
        setSystemAlert({
          type: 'warning',
          message: 'Chưa xác định được thiết bị IoT (device_id) gắn trên chuyến xe hiện tại!',
        });
      }
      setIsSimulatedOffline(!nextState);
      return;
    }
    try {
      await sendRelayCommand(targetDevId, action, reason);
      if (setSystemAlert) {
        setSystemAlert({
          type: nextState ? 'warning' : 'success',
          message: nextState
            ? '📡 ĐÃ KÍCH HOẠT CHẾ ĐỘ MẤT MẠNG 4G: Thiết bị IoT tự động chuyển sang lưu trữ cục bộ vào bộ đệm Flash (Store-and-Forward). Dàn lạnh rơ-le vẫn tiếp tục bảo vệ hàng tự động tại biên!'
            : 'ĐÃ KHÔI PHỤC KẾT NỐI 4G: Thiết bị IoT đang đồng bộ toàn bộ các bản ghi đệm lên HiveMQ, Cassandra và Blockchain!',
        });
      }
    } catch (err) {
      console.warn('Lỗi điều khiển chế độ mất mạng:', err.message);
    }
  };

  const isAdmin = currentUser?.role === 'ADMIN';
  const isDriver = currentUser?.role === 'LOGISTICS_DRIVER';
  const hasSelectedBatch = Boolean(selectedBatch && selectedBatch.batch_code);

  const driverRoster = React.useMemo(() => {
    return (enterpriseUsersList || [])
      .filter((u) => u.role === 'LOGISTICS_DRIVER' || u.role?.roleName === 'LOGISTICS_DRIVER')
      .map((u) => {
        const parsedPlate = extractPlate(u.assignedEntity);
        return {
          username: u.username,
          fullName: u.fullName || u.username,
          vehiclePlate: parsedPlate || 'CHƯA GÁN XE',
          rawVehiclePlate: parsedPlate,
        };
      });
  }, [enterpriseUsersList]);

  useEffect(() => {
    if (driverRoster.length > 0 && !driverRoster.some((d) => d.username === selectedDriverToAssign)) {
      setSelectedDriverToAssign(driverRoster[0].username);
    }
  }, [driverRoster, selectedDriverToAssign]);

  const batchTransport = selectedBatch?.transportJourney || selectedBatch?.transport_journey || {};
  const assignedDriverRaw =
    batchTransport.driver_name ||
    selectedBatch?.transport_driver_name ||
    selectedBatch?.driver_name ||
    '';
  const assignedPlateRaw =
    batchTransport.vehicle_plate ||
    selectedBatch?.transport_vehicle_plate ||
    selectedBatch?.vehicle_plate ||
    selectedBatch?.vehiclePlate ||
    '';

  const isBatchAssigned = Boolean(
    hasSelectedBatch &&
    ((assignedPlateRaw &&
      assignedPlateRaw.trim() !== '' &&
      !assignedPlateRaw.toUpperCase().includes('CHƯA')) ||
      (assignedDriverRaw &&
        assignedDriverRaw.trim() !== '' &&
        !assignedDriverRaw.toLowerCase().includes('chưa')))
  );

  const isPendingDriverAcceptance =
    hasSelectedBatch && isBatchAssigned && selectedBatch?.status === 'ASSIGNED_PENDING';

  let displayDriverName = 'Chưa chọn lô hàng';
  let displayPlate = 'Chưa chọn lô hàng';

  if (hasSelectedBatch) {
    if (isBatchAssigned) {
      const rawDriver =
        assignedDriverRaw ||
        (isDriver ? currentUser?.fullName || currentUser?.username : 'Tài xế phụ trách');
      displayDriverName = rawDriver.replace(/\s*\(Tài xế[^)]*\)/i, '').trim();
      displayPlate = (assignedPlateRaw || 'CHƯA GÁN XE').toUpperCase();
    } else {
      displayDriverName = 'Chưa có tài xế nhận lô hàng';
      displayPlate = 'CHƯA GÁN XE';
    }
  }

  const isDoorOpen = Boolean(
    batchTransport.door_open ||
    (hasSelectedBatch && isBatchAssigned && latestTelemetry?.door_open)
  );
  const isLoadingConfirmed = Boolean(batchTransport.loading_confirmed);
  const isDoorLockedAfterDelivery = Boolean(batchTransport.door_locked_after_delivery);
  const doorRequestStatus = batchTransport.door_request_status || 'NONE';
  const doorRequestReason = batchTransport.door_request_reason || '';

  const loadTrips = () => {
    setLoadingTrips(true);
    const myPlate = extractPlate(currentUser?.assignedEntity);
    const vehicleQuery = isAdmin
      ? 'all'
      : myPlate || (isBatchAssigned && displayPlate !== 'CHƯA GÁN XE' ? displayPlate : 'all');

    fetchDriverTrips(vehicleQuery)
      .then((data) => {
        if (data) setTripData(data);
      })
      .catch((err) => console.warn('Lỗi tải lịch sử chuyến xe:', err.message))
      .finally(() => setLoadingTrips(false));
  };

  useEffect(() => {
    loadTrips();
  }, [selectedBatch?.batch_code, selectedBatch?.status, isAdmin]);

  const rawStatus = String(selectedBatch?.status || 'CREATED').toUpperCase();
  const isRecalled = rawStatus.includes('RECALL') || rawStatus === 'QC_REJECTED';
  const isTripRunning = hasSelectedBatch && isBatchAssigned && rawStatus === 'IN_TRANSIT' && !isRecalled;
  const isTripPaused = Boolean(isTripRunning && (batchTransport?.trip_paused || isDoorOpen));
  const isTripDelivered =
    hasSelectedBatch &&
    isBatchAssigned &&
    ['ARRIVED_AT_STORE', 'DELIVERED', 'QC_ACCEPTED', 'ON_SHELF', 'SOLD'].includes(rawStatus) &&
    !isRecalled;
  const isReady =
    hasSelectedBatch &&
    isBatchAssigned &&
    !isPendingDriverAcceptance &&
    !isTripRunning &&
    !isTripDelivered &&
    !isRecalled;

  const currentRoute = getRouteForBatch(selectedBatch?.batch_code, selectedBatch);
  const totalKm = currentRoute.totalKm || 0;

  const isAssignedToCurrentDriver = React.useCallback(
    (b) => {
      if (!isDriver) return true;
      const tj = b?.transportJourney || b?.transport_journey || {};
      const drvUsername = String(tj.driver_username || b?.driver_username || '').toLowerCase().trim();
      const drvName = String(tj.driver_name || b?.transport_driver_name || b?.driver_name || '').toLowerCase().trim();
      const drvPlate = String(tj.vehicle_plate || b?.transport_vehicle_plate || b?.vehicle_plate || '').toUpperCase().trim();
      const myUsername = String(currentUser?.username || '').toLowerCase().trim();
      const myName = String(currentUser?.fullName || currentUser?.username || '').toLowerCase().trim();
      const myPlate = extractPlate(currentUser?.assignedEntity);
      return Boolean(
        (myUsername && drvUsername && drvUsername === myUsername) ||
        (myName && drvName && (drvName.includes(myName) || myName.includes(drvName))) ||
        (myPlate && drvPlate && (drvPlate.includes(myPlate) || myPlate.includes(drvPlate)))
      );
    },
    [isDriver, currentUser]
  );

  const myPendingBatches = React.useMemo(() => {
    if (!isDriver) return [];
    return (batches || []).filter((b) => b.status === 'ASSIGNED_PENDING' && isAssignedToCurrentDriver(b));
  }, [batches, isDriver, isAssignedToCurrentDriver]);

  const myAcceptedActiveBatches = React.useMemo(() => {
    if (!isDriver) return [];
    return (batches || []).filter(
      (b) => (b.status === 'READY_FOR_PICKUP' || b.status === 'IN_TRANSIT') && isAssignedToCurrentDriver(b)
    );
  }, [batches, isDriver, isAssignedToCurrentDriver]);

  const matchesCurrentTruckOrDriver = React.useCallback(
    (b) => {
      const bTrans = b?.transportJourney || b?.transport_journey || {};
      const bDriver = (
        bTrans.driver_name ||
        b?.transport_driver_name ||
        b?.driver_name ||
        ''
      ).toLowerCase().trim();
      const bPlate = (
        bTrans.vehicle_plate ||
        b?.transport_vehicle_plate ||
        b?.vehicle_plate ||
        b?.vehiclePlate ||
        ''
      ).toUpperCase().trim();
      const refName = isDriver
        ? (currentUser?.fullName || currentUser?.username || '').toLowerCase().trim()
        : (assignedDriverRaw || '').toLowerCase().trim();
      const refPlate = isDriver
        ? extractPlate(currentUser?.assignedEntity)
        : (displayPlate && displayPlate !== 'CHƯA GÁN XE' ? displayPlate : '');
      return Boolean(
        (bDriver && refName && (bDriver.includes(refName) || refName.includes(bDriver))) ||
        (bPlate && refPlate && (bPlate.includes(refPlate) || refPlate.includes(bPlate)))
      );
    },
    [isDriver, currentUser, assignedDriverRaw, displayPlate]
  );

  const runningBatch = (batches || []).find((b) => b.status === 'IN_TRANSIT' && matchesCurrentTruckOrDriver(b));
  const isAnotherBatchRunning = Boolean(
    isDriver && runningBatch && runningBatch.batch_code !== selectedBatch?.batch_code
  );

  const cargoOccupiedBatch = (batches || []).find((b) => {
    if (!hasSelectedBatch || b.batch_code === selectedBatch?.batch_code) return false;
    if (!matchesCurrentTruckOrDriver(b)) return false;
    const st = String(b.status || '').toUpperCase();
    if (st === 'IN_TRANSIT') return true;
    const tj = b.transportJourney || b.transport_journey || {};
    return (st === 'READY_FOR_PICKUP' || st === 'ASSIGNED_PENDING') && Boolean(tj.door_open || tj.loading_confirmed);
  });
  const isAnotherBatchOccupyingTruck = Boolean(cargoOccupiedBatch);

  useEffect(() => {
    if (!isTripRunning || isTripPaused) return;
    const interval = setInterval(() => {
      setTransitTick((t) => t + 1);
    }, 200);
    return () => clearInterval(interval);
  }, [isTripRunning, isTripPaused]);

  useEffect(() => {
    const handleStatusSync = () => {
      loadTrips();
      if (refreshCoreData) refreshCoreData();
    };
    window.addEventListener('batch-status-changed', handleStatusSync);
    return () => window.removeEventListener('batch-status-changed', handleStatusSync);
  }, []);

  const backendEstDuration = Number(batchTransport?.estimated_duration_ms || 0);
  const formulaDurationMs = Math.max(30000, Math.min(90000, Math.round((Number(totalKm) || 60) * 250)));
  const TRIP_DURATION_MS = backendEstDuration > 0
    ? Math.min(backendEstDuration, 90000)
    : formulaDurationMs;
  const batchCodeKey = selectedBatch?.batch_code || 'NONE';

  const handleDismissPostDelivery = useCallback(() => {
    const finishedBatchCode = selectedBatch?.batch_code;
    if (finishedBatchCode) {
      try {
        sessionStorage.setItem(`dismissed_delivery_${finishedBatchCode}`, 'true');
        localStorage.removeItem('smartchain_selected_batch_code');
      } catch (e) { }
    }
    setPostDeliveryCountdown(null);
    deliveredCountdownBatchRef.current = finishedBatchCode;

    if (finishedBatchCode && isDoorOpen) {
      openTruckDoor({
        batchCode: finishedBatchCode,
        action: 'CLOSE',
        driverName: displayDriverName,
        vehiclePlate: displayPlate,
      }).catch(() => { });
    }

    const nextPending = batches.find(
      (b) =>
        b.batch_code !== finishedBatchCode &&
        ['READY_FOR_PICKUP', 'ASSIGNED_PENDING', 'IN_TRANSIT'].includes(b.status) &&
        isAssignedToCurrentDriver(b)
    );

    if (nextPending && onSelectBatch) {
      onSelectBatch(nextPending);
      if (setSystemAlert) {
        setSystemAlert({
          type: 'success',
          message: `Đã hoàn tất bàn giao lô ${finishedBatchCode}. Đã tự động chuyển sang lô tiếp theo: ${nextPending.batch_code} (${nextPending.product_name})!`,
        });
      }
    } else {
      if (onSelectBatch) {
        onSelectBatch(null);
      }
      if (setSystemAlert && finishedBatchCode) {
        setSystemAlert({
          type: 'success',
          message: `Lô hàng ${finishedBatchCode} đã hoàn tất bàn giao. Giao diện đã chuyển về trạng thái "Chưa chọn lô hàng" — bạn có thể chọn lô tiếp theo trong danh sách bên dưới!`,
        });
      }
    }

    if (refreshCoreData) {
      refreshCoreData();
    }
  }, [selectedBatch?.batch_code, isDoorOpen, displayDriverName, displayPlate, batches, onSelectBatch, setSystemAlert, refreshCoreData]);

  useEffect(() => {
    if (!isDriver) {
      if (postDeliveryCountdown !== null) setPostDeliveryCountdown(null);
      return;
    }
    if (!hasSelectedBatch || !isTripDelivered) {
      if (postDeliveryCountdown !== null) setPostDeliveryCountdown(null);
      return;
    }

    if (sessionStorage.getItem(`dismissed_delivery_${selectedBatch.batch_code}`) === 'true') {
      if (postDeliveryCountdown !== null) setPostDeliveryCountdown(null);
      deliveredCountdownBatchRef.current = selectedBatch.batch_code;
      return;
    }
    if (deliveredCountdownBatchRef.current !== selectedBatch.batch_code) {
      deliveredCountdownBatchRef.current = selectedBatch.batch_code;
      setPostDeliveryCountdown(20);
    }
  }, [isDriver, hasSelectedBatch, isTripDelivered, selectedBatch?.batch_code]);

  useEffect(() => {
    if (postDeliveryCountdown === null) return;
    if (postDeliveryCountdown <= 0) {
      handleDismissPostDelivery();
      return;
    }
    const timer = setTimeout(() => {
      setPostDeliveryCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [postDeliveryCountdown, handleDismissPostDelivery]);

  let tripProgress = 0;
  if (isTripRunning && hasSelectedBatch) {
    const accumulatedMs = Number(batchTransport?.accumulated_travel_ms || 0);
    if (isTripPaused) {
      const serverPausedProg = Number(batchTransport?.paused_progress);
      if (Number.isFinite(serverPausedProg) && serverPausedProg >= 0) {
        tripProgress = Math.min(1.0, Math.max(0.0, serverPausedProg));
      } else {
        tripProgress = Math.min(1.0, accumulatedMs / TRIP_DURATION_MS);
      }
    } else {
      const serverAnchorStr =
        batchTransport?.resumed_at || batchTransport?.departed_at || selectedBatch?.departed_at || '';
      const parsedAnchorTs = serverAnchorStr ? Date.parse(serverAnchorStr) : NaN;
      let anchorTs =
        !Number.isNaN(parsedAnchorTs) && parsedAnchorTs > 0
          ? parsedAnchorTs
          : Number(localStorage.getItem(`trip_start_${batchCodeKey}`));
      if (!anchorTs || isNaN(anchorTs)) {
        anchorTs = Date.now();
      }
      try {
        localStorage.setItem(`trip_start_${batchCodeKey}`, anchorTs.toString());
      } catch (e) { }
      const segElapsed = Math.max(0, Date.now() - anchorTs);
      tripProgress = Math.min(1.0, (accumulatedMs + segElapsed) / TRIP_DURATION_MS);
    }
  } else if (isTripDelivered) {
    tripProgress = 1.0;
  } else {
    tripProgress = 0.0;
    if (hasSelectedBatch && localStorage.getItem(`trip_start_${batchCodeKey}`)) {
      localStorage.removeItem(`trip_start_${batchCodeKey}`);
    }
  }

  const isAtDestination = isTripDelivered || (isTripRunning && tripProgress >= 1.0);
  const routeCoords = currentRoute.checkpoints.map((cp) => cp.coords);
  const destCoords = routeCoords[routeCoords.length - 1];
  const originCoords = routeCoords[0];
  const realRoadCoords = useRoadRoute(
    originCoords,
    destCoords,
    hasSelectedBatch && isBatchAssigned && !isPendingDriverAcceptance
  );
  const activeRouteCoords =
    Array.isArray(realRoadCoords) && realRoadCoords.length > 2 ? realRoadCoords : routeCoords;

  let drivenKm = 0;
  let remainingKm = totalKm;
  let remainingPercent = 100;
  let currentLat = originCoords[0];
  let currentLng = originCoords[1];
  let statusDistanceText = 'Chưa xuất bến (Đang đỗ tại điểm xuất phát)';

  if (!hasSelectedBatch) {
    statusDistanceText = 'Chưa chọn lô hàng';
  } else if (isRecalled) {
    statusDistanceText = 'ĐÃ BAN HÀNH LỆNH THU HỒI KHẨN CẤP — NIÊM PHONG TOÀN BỘ PHƯƠNG TIỆN & DỪNG LƯU THÔNG!';
  } else if (!isBatchAssigned) {
    statusDistanceText = 'Lô hàng đang lưu kho, chưa phân công tài xế nhận';
  } else if (isPendingDriverAcceptance) {
    statusDistanceText = 'Đã phân công cho tài xế • Đang chờ tài xế bấm Nhận lô';
  } else if (isTripDelivered) {
    drivenKm = totalKm;
    remainingKm = 0;
    remainingPercent = 0;
    currentLat = destCoords[0];
    currentLng = destCoords[1];
    statusDistanceText = 'Đã hoàn thành toàn bộ hành trình & Bàn giao xong';
  } else if (isTripRunning) {
    drivenKm = Math.round(totalKm * tripProgress);
    remainingKm = Math.max(0, totalKm - drivenKm);
    remainingPercent = Math.max(0, Math.round((remainingKm / totalKm) * 100));

    const [iLat, iLng] = getInterpolatedPosition(activeRouteCoords, tripProgress);
    currentLat = iLat;
    currentLng = iLng;

    const numCp = currentRoute.checkpoints.length;
    const cpIdx = Math.min(Math.floor(tripProgress * (numCp - 1)), numCp - 1);
    const curCp = currentRoute.checkpoints[cpIdx];

    if (tripProgress >= 1.0 && !isTripPaused) {
      statusDistanceText = `Xe đã tới điểm đích: ${currentRoute.checkpoints[numCp - 1].name} (Có thể mở cửa xe & xác nhận hoàn thành)`;
    } else if (isDoorOpen) {
      statusDistanceText = `Xe đã dừng lại do mở cửa thùng xe (Cách điểm đích ${remainingKm} km — Đóng cửa & bấm "Khởi hành tiếp" để chạy tiếp)`;
    } else if (isTripPaused) {
      statusDistanceText = `Xe đang tạm dừng an toàn, cửa thùng đã đóng (Cách điểm đích ${remainingKm} km — Bấm "Khởi hành tiếp" để di chuyển)`;
    } else {
      statusDistanceText = `Đang di chuyển: Gần ${curCp.name} (Cách điểm đích ${remainingKm} km)`;
    }
  }

  const handleAdminAssignBatch = async () => {
    if (!hasSelectedBatch) return;
    const targetDriver =
      driverRoster.find((d) => d.username === selectedDriverToAssign) || driverRoster[0];
    if (!targetDriver) {
      if (setSystemAlert) {
        setSystemAlert({
          type: 'warning',
          message: 'Chưa có tài khoản tài xế nào được tải từ CSDL MySQL để phân công.',
        });
      }
      return;
    }
    setActionLoading(true);
    try {
      const res = await assignBatchToDriver({
        batchCode: selectedBatch.batch_code,
        driverUsername: targetDriver.username,
        driverName: targetDriver.fullName,
        vehiclePlate: targetDriver.rawVehiclePlate || '',
      });
      if (setSystemAlert) {
        setSystemAlert({
          type: 'success',
          message:
            res.message ||
            `Đã giao lô ${selectedBatch.batch_code} cho tài xế ${targetDriver.fullName} (${targetDriver.vehiclePlate})!`,
        });
      }
      if (refreshCoreData) await refreshCoreData();
    } catch (err) {
      if (setSystemAlert) {
        setSystemAlert({
          type: 'danger',
          message: err.response?.data?.message || err.message || 'Lỗi khi giao lô cho tài xế!',
        });
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleAdminRevokeBatch = async () => {
    if (!hasSelectedBatch) return;
    setActionLoading(true);
    try {
      const res = await revokeBatchAssignment(selectedBatch.batch_code);
      if (setSystemAlert) {
        setSystemAlert({
          type: 'warning',
          message: res.message || `Đã thu hồi phân công lô ${selectedBatch.batch_code}!`,
        });
      }
      if (refreshCoreData) await refreshCoreData();
    } catch (err) {
      if (setSystemAlert) {
        setSystemAlert({
          type: 'danger',
          message: err.response?.data?.message || err.message || 'Không thể thu hồi phân công!',
        });
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleDriverRespondBatch = async (batchCode, decision) => {
    setActionLoading(true);
    try {
      const myPlate = extractPlate(currentUser?.assignedEntity) || (displayPlate !== 'CHƯA GÁN XE' ? displayPlate : '');
      const res = await respondToBatchAssignment({
        batchCode,
        decision,
        driverName: currentUser?.fullName || currentUser?.username,
        vehiclePlate: myPlate,
      });
      if (setSystemAlert) {
        setSystemAlert({
          type: decision === 'ACCEPT' ? 'success' : 'warning',
          message: res.message,
        });
      }
      if (refreshCoreData) await refreshCoreData();
    } catch (err) {
      if (setSystemAlert) {
        setSystemAlert({
          type: 'danger',
          message: err.response?.data?.message || err.message || 'Lỗi xử lý nhận lô hàng!',
        });
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleStart = async () => {
    if (!hasSelectedBatch) return;
    if (isAnotherBatchRunning) {
      setTruckBusyAlert(runningBatch);
      if (setSystemAlert) {
        setSystemAlert({
          type: 'warning',
          message: `Bạn đã đang chứa lô hàng hiện tại trên thùng xe (${runningBatch.batch_code} - ${runningBatch.product_name}). Vui lòng hoàn thành giao lô này trước!`,
        });
      }
      return;
    }
    if (!isLoadingConfirmed || isDoorOpen) {
      if (setSystemAlert) {
        setSystemAlert({
          type: 'warning',
          message: isDoorOpen
            ? 'Cửa thùng xe đang mở! Vui lòng nhấn "Xác nhận vận chuyển & Đóng cửa thùng xe" trước khi bắt đầu chuyến xe!'
            : 'Ràng buộc an toàn trước giờ khởi hành: Vui lòng bấm "Mở cửa thùng xe", xác nhận bốc xếp lô hàng và đóng kín cửa thùng trước khi bắt đầu chuyến xe!',
        });
      }
      setShowDoorModal(true);
      return;
    }
    setActionLoading(true);
    try {
      localStorage.setItem(`trip_start_${batchCodeKey}`, Date.now().toString());
      if (handleStartDriverTrip) {
        await handleStartDriverTrip(selectedBatch.batch_code);
      }
      if (handleOtaSync) {
        handleOtaSync();
      }
      loadTrips();
    } finally {
      setActionLoading(false);
    }
  };

  const handleComplete = async () => {
    if (!hasSelectedBatch || !isAtDestination || actionLoading) return;
    setActionLoading(true);
    try {
      const res = handleCompleteDriverTrip
        ? await handleCompleteDriverTrip(selectedBatch.batch_code)
        : null;
      if (!res) return;
      localStorage.removeItem(`trip_start_${batchCodeKey}`);
      try {
        sessionStorage.removeItem(`dismissed_delivery_${selectedBatch.batch_code}`);
      } catch (e) { }
      deliveredCountdownBatchRef.current = selectedBatch.batch_code;
      setPostDeliveryCountdown(20);
      if (res?.tripHistory) {
        setTripData((prev) => ({
          ...prev,
          tripHistory: res.tripHistory,
        }));
      }
      loadTrips();
    } finally {
      setActionLoading(false);
    }
  };

  const handleReset = async () => {
    if (!hasSelectedBatch) return;
    setActionLoading(true);
    try {
      localStorage.removeItem(`trip_start_${batchCodeKey}`);
      try {
        sessionStorage.removeItem(`dismissed_delivery_${selectedBatch.batch_code}`);
      } catch (e) { }
      deliveredCountdownBatchRef.current = null;
      setPostDeliveryCountdown(null);
      await resetDriverTrip(selectedBatch.batch_code);
      if (onClearTelemetry) onClearTelemetry();
      loadTrips();
      if (refreshCoreData) await refreshCoreData();
      if (setSystemAlert) {
        setSystemAlert({
          type: 'success',
          message: `Đã đặt lại trạng thái chờ khởi hành và xóa sạch dữ liệu biểu đồ nhiệt độ cho lô ${selectedBatch.batch_code}!`,
        });
      }
    } catch (e) {
      console.warn('Lỗi reset:', e);
    } finally {
      setActionLoading(false);
    }
  };

  const handleResumeTrip = async () => {
    if (!hasSelectedBatch || actionLoading) return;
    if (isDoorOpen) {
      if (setSystemAlert) {
        setSystemAlert({
          type: 'warning',
          message: 'Cửa thùng xe vẫn đang mở! Vui lòng bấm "Đóng cửa thùng xe" trước khi khởi hành tiếp.',
        });
      }
      return;
    }
    setActionLoading(true);
    try {
      if (handleResumeDriverTrip) {
        await handleResumeDriverTrip(selectedBatch.batch_code);
      }
      loadTrips();
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmLoadingAndCloseDoor = async () => {
    if (!hasSelectedBatch) return;
    setDoorSubmitting(true);
    try {
      const res = await openTruckDoor({
        batchCode: selectedBatch.batch_code,
        action: 'CONFIRM_LOADING_AND_CLOSE',
        driverName: displayDriverName,
        vehiclePlate: displayPlate,
      });
      setShowDoorModal(false);
      if (setSystemAlert) {
        setSystemAlert({
          type: 'success',
          message:
            res.message ||
            `Đã xác nhận bốc xếp lô ${selectedBatch.batch_code} và đóng kín cửa thùng xe. Bạn có thể bấm "Bắt đầu chuyến xe"!`,
        });
      }
      if (refreshCoreData) await refreshCoreData();
    } catch (err) {
      if (setSystemAlert) {
        setSystemAlert({
          type: 'danger',
          message: err.response?.data?.message || err.message || 'Lỗi xác nhận bốc xếp & đóng cửa thùng xe!',
        });
      }
    } finally {
      setDoorSubmitting(false);
    }
  };

  const handleClickDoorButton = async () => {
    if (!hasSelectedBatch || !isBatchAssigned) return;

    if (isTripDelivered && !isDoorOpen) {
      if (setSystemAlert) {
        setSystemAlert({
          type: 'warning',
          message:
            'Đã hoàn thành chuyến xe và đóng khóa cửa thùng xe! Không được phép mở lại cửa thùng cho tới khi bạn chọn lô hàng tiếp theo.',
        });
      }
      return;
    }

    if (isReady) {
      const busyTruckBatch = runningBatch || cargoOccupiedBatch;
      if (busyTruckBatch && (isAnotherBatchRunning || isAnotherBatchOccupyingTruck)) {
        setTruckBusyAlert(busyTruckBatch);
        if (setSystemAlert) {
          setSystemAlert({
            type: 'warning',
            message: `Bạn đã đang chứa lô hàng hiện tại trên thùng xe (${busyTruckBatch.batch_code} - ${busyTruckBatch.product_name}). Vui lòng hoàn thành giao lô này trước khi mở cửa nhận lô khác!`,
          });
        }
        return;
      }
      if (!isDoorOpen) {
        setDoorSubmitting(true);
        try {
          const res = await openTruckDoor({
            batchCode: selectedBatch.batch_code,
            action: 'OPEN_FOR_LOADING',
            driverName: displayDriverName,
            vehiclePlate: displayPlate,
          });
          if (setSystemAlert) {
            setSystemAlert({
              type: 'success',
              message:
                res.message ||
                `Đã mở cửa thùng xe tại kho xuất phát. Vui lòng xác nhận vận chuyển lô ${selectedBatch.batch_code} và đóng cửa thùng lại để bắt đầu chuyến xe!`,
            });
          }
          if (refreshCoreData) await refreshCoreData();
          setShowDoorModal(true);
        } catch (err) {
          if (setSystemAlert) {
            setSystemAlert({
              type: 'danger',
              message: err.response?.data?.message || err.message || 'Lỗi mở cửa thùng xe nhận hàng!',
            });
          }
        } finally {
          setDoorSubmitting(false);
        }
      } else {
        await handleConfirmLoadingAndCloseDoor();
      }
      return;
    }

    if (isDoorOpen) {
      setDoorSubmitting(true);
      try {
        const res = await openTruckDoor({
          batchCode: selectedBatch.batch_code,
          action: 'CLOSE',
          driverName: displayDriverName,
          vehiclePlate: displayPlate,
        });
        if (setSystemAlert) {
          setSystemAlert({ type: 'success', message: res.message });
        }
        if (refreshCoreData) await refreshCoreData();
      } catch (err) {
        if (setSystemAlert) {
          setSystemAlert({
            type: 'danger',
            message: err.response?.data?.message || err.message || 'Lỗi đóng cửa thùng xe!',
          });
        }
      } finally {
        setDoorSubmitting(false);
      }
      return;
    }

    if (doorRequestStatus === 'APPROVED' && !isAtDestination) {
      setDoorSubmitting(true);
      try {
        const res = await openTruckDoor({
          batchCode: selectedBatch.batch_code,
          action: 'OPEN',
          isAtDestination: false,
          forceOpen: false,
          driverName: displayDriverName,
          vehiclePlate: displayPlate,
        });
        if (setSystemAlert) {
          setSystemAlert({ type: 'success', message: res.message });
        }
        if (refreshCoreData) await refreshCoreData();
      } catch (err) {
        if (setSystemAlert) {
          setSystemAlert({
            type: 'danger',
            message: err.response?.data?.message || err.message || 'Lỗi mở cửa thùng xe!',
          });
        }
      } finally {
        setDoorSubmitting(false);
      }
      return;
    }

    setShowDoorModal(true);
  };

  const handleConfirmOpenDoorAtDestination = async () => {
    if (!hasSelectedBatch) return;
    setDoorSubmitting(true);
    try {
      await openTruckDoor({
        batchCode: selectedBatch.batch_code,
        action: 'OPEN',
        isAtDestination: true,
        forceOpen: false,
        driverName: displayDriverName,
        vehiclePlate: displayPlate,
      });
      setShowDoorModal(false);
      if (!isTripDelivered) {
        await handleComplete();
      } else if (refreshCoreData) {
        await refreshCoreData();
      }
    } catch (err) {
      if (setSystemAlert) {
        setSystemAlert({
          type: 'danger',
          message: err.response?.data?.message || err.message || 'Lỗi mở cửa thùng xe tại điểm giao!',
        });
      }
    } finally {
      setDoorSubmitting(false);
    }
  };

  const handleSendDoorRequestToAdmin = async () => {
    if (!hasSelectedBatch) return;
    if (!doorOpenReason.trim()) {
      if (setSystemAlert) {
        setSystemAlert({
          type: 'warning',
          message: 'Vui lòng nhập lý do cần mở cửa thùng xe khi chưa đến nơi để gửi Admin!',
        });
      }
      return;
    }
    setDoorSubmitting(true);
    try {
      const res = await requestDoorOpen({
        batchCode: selectedBatch.batch_code,
        driverName: displayDriverName,
        vehiclePlate: displayPlate,
        reason: doorOpenReason.trim(),
      });
      setShowDoorModal(false);
      setDoorOpenReason('');
      if (setSystemAlert) {
        setSystemAlert({ type: 'success', message: res.message });
      }
      if (refreshCoreData) await refreshCoreData();
    } catch (err) {
      if (setSystemAlert) {
        setSystemAlert({
          type: 'danger',
          message: err.response?.data?.message || err.message || 'Lỗi gửi yêu cầu mở cửa tới Admin!',
        });
      }
    } finally {
      setDoorSubmitting(false);
    }
  };

  const handleForceUnauthorizedDoorOpen = async () => {
    if (!hasSelectedBatch) return;
    setDoorSubmitting(true);
    try {
      const res = await openTruckDoor({
        batchCode: selectedBatch.batch_code,
        action: 'OPEN',
        isAtDestination: false,
        forceOpen: true,
        driverName: displayDriverName,
        vehiclePlate: displayPlate,
      });
      setShowDoorModal(false);
      if (setSystemAlert) {
        setSystemAlert({
          type: 'danger',
          message: res.message,
        });
      }
      if (refreshCoreData) await refreshCoreData();
    } catch (err) {
      if (setSystemAlert) {
        setSystemAlert({
          type: 'danger',
          message: err.response?.data?.message || err.message || 'Lỗi mở cửa khẩn cấp!',
        });
      }
    } finally {
      setDoorSubmitting(false);
    }
  };

  const handleAdminDecisionDoorRequest = async (decision) => {
    if (!hasSelectedBatch) return;
    setActionLoading(true);
    try {
      const res = await approveDoorOpen({
        batchCode: selectedBatch.batch_code,
        decision,
        adminNote:
          decision === 'APPROVED'
            ? 'Admin đã phê duyệt cho phép mở cửa kiểm tra sự cố'
            : 'Admin yêu cầu giữ nguyên niêm phong cửa thùng xe',
      });
      if (setSystemAlert) {
        setSystemAlert({
          type: decision === 'APPROVED' ? 'success' : 'warning',
          message: res.message,
        });
      }
      if (refreshCoreData) await refreshCoreData();
    } finally {
      setActionLoading(false);
    }
  };

  const handleCopyTx = async (tx) => {
    if (!tx) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(tx);
      } else {
        const ta = document.createElement('textarea');
        ta.value = tx;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      setCopiedTx(true);
      setTimeout(() => setCopiedTx(false), 2000);
    } catch (e) { }
  };

  const simulatedTelemetry = {
    ...latestTelemetry,
    temperature: currentTemp ?? latestTelemetry?.temperature ?? latestTelemetry?.temp ?? null,
    humidity: currentHumidity ?? latestTelemetry?.humidity ?? latestTelemetry?.hum ?? null,
    gas_ppm: currentGas ?? latestTelemetry?.gas_ppm ?? latestTelemetry?.gas_value ?? latestTelemetry?.gasPpm ?? null,
    latitude: currentLat,
    longitude: currentLng,
    door_open: isDoorOpen,
  };

  const allTrips = tripData?.tripHistory || [];
  const filteredTrips = allTrips.filter((t) => {
    if (!tripSearchQuery.trim()) return true;
    const q = tripSearchQuery.toLowerCase();
    return (
      (t.tripId && t.tripId.toLowerCase().includes(q)) ||
      (t.batchCode && t.batchCode.toLowerCase().includes(q)) ||
      (t.productName && t.productName.toLowerCase().includes(q)) ||
      (t.driverName && t.driverName.toLowerCase().includes(q)) ||
      (t.vehiclePlate && t.vehiclePlate.toLowerCase().includes(q)) ||
      (t.supermarket && t.supermarket.toLowerCase().includes(q)) ||
      (t.route && t.route.toLowerCase().includes(q))
    );
  });

  useEffect(() => {
    setTripPage(1);
  }, [tripSearchQuery, allTrips.length]);

  const totalTripPages = Math.max(1, Math.ceil(filteredTrips.length / TRIPS_PER_PAGE));
  const safeTripPage = Math.min(tripPage, totalTripPages);
  const paginatedTrips = filteredTrips.slice(
    (safeTripPage - 1) * TRIPS_PER_PAGE,
    safeTripPage * TRIPS_PER_PAGE
  );

  return (
    <div className="space-y-6">

      {isDriver && hasSelectedBatch && isTripDelivered && postDeliveryCountdown !== null && (
        <div className="rounded-lg border-2 border-emerald-500 bg-emerald-500/10 p-5 flex flex-wrap items-center justify-between gap-4 text-emerald-950 dark:text-emerald-200 shadow-lg animate-in fade-in">
          <div className="flex items-start gap-3.5">
            <CheckCircle size={26} className="shrink-0 text-emerald-600 mt-0.5" />
            <div className="text-xs sm:text-sm">
              <div className="font-semibold text-sm sm:text-base uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                ✓ ĐÃ BÀN GIAO LÔ HÀNG {selectedBatch.batch_code} THÀNH CÔNG!
              </div>
              <p className="mt-1 leading-relaxed">
                Lô hàng <strong>{selectedBatch.product_name}</strong> đã hoàn tất bàn giao cho siêu thị và lưu vào lịch sử chuyến xe. Giao diện lô hàng này sẽ giữ trong{' '}
                <strong className="text-base tabular-nums text-emerald-700 dark:text-emerald-300 underline">
                  {postDeliveryCountdown} giây
                </strong>{' '}
                nữa rồi tự động đóng và chuyển về trạng thái <strong>"Chưa chọn lô hàng"</strong> để bạn chọn lô tiếp theo.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismissPostDelivery}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-md cursor-pointer"
          >
            Đóng ngay & Chọn lô tiếp theo ({postDeliveryCountdown}s)
          </button>
        </div>
      )}

      {isAdmin && hasSelectedBatch && doorRequestStatus === 'PENDING' && (
        <div className="rounded-lg border-2 border-amber-500 bg-amber-500/10 p-5 flex flex-wrap items-center justify-between gap-4 text-amber-950 dark:text-amber-200 shadow-lg animate-in fade-in">
          <div className="flex items-start gap-3.5">
            <AlertTriangle size={24} className="shrink-0 text-amber-600 mt-0.5" />
            <div className="text-xs sm:text-sm">
              <div className="font-semibold text-sm sm:text-base uppercase tracking-wide text-amber-700 dark:text-amber-300">
                YÊU CẦU XIN LỆNH MỞ CỬA THÙNG XE KHI CHƯA ĐẾN ĐÍCH ({selectedBatch.batch_code})
              </div>
              <p className="mt-1">
                Tài xế <strong>{displayDriverName}</strong> (Biển số: <strong>{displayPlate}</strong>) vừa gửi yêu cầu xin mở cửa thùng xe trên đường với lý do:{' '}
                <strong className="underline text-[#F95716]">"{doorRequestReason}"</strong>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleAdminDecisionDoorRequest('APPROVED')}
              disabled={actionLoading}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-md cursor-pointer"
            >
              ✓ Phê duyệt cho phép mở cửa
            </button>
            <button
              type="button"
              onClick={() => handleAdminDecisionDoorRequest('REJECTED')}
              disabled={actionLoading}
              className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-md cursor-pointer"
            >
              ✕ Từ chối yêu cầu
            </button>
          </div>
        </div>
      )}

      {isDriver && (
        <div className={CARD}>
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-orange-950/5 dark:border-orange-500/10">
            <div>
              <h3 className="text-base font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] flex items-center gap-2">
                <Box size={18} className="text-[#F95716]" />
                Quản lý lô hàng được giao & Hàng đợi vận chuyển của tôi
              </h3>
            </div>
          </div>

          {myPendingBatches.length > 0 && (
            <div className="mt-4 space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                Lô hàng được phân công ({myPendingBatches.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {myPendingBatches.map((b) => (
                  <div
                    key={b.batch_code}
                    className="p-4 rounded-lg border-2 border-amber-500/30 bg-amber-500/[0.06] flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="tabular-nums text-xs font-semibold text-[#F95716] bg-white dark:bg-[#1C140F] px-2.5 py-0.5 rounded-md border border-orange-500/20">
                          {b.batch_code}
                        </span>
                        <span className="text-[10.5px] font-bold text-amber-700 dark:text-amber-300">
                          Chờ xác nhận nhận lô
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] mt-1">
                        {b.product_name}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400">
                        Xuất xứ: {b.farm_name}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={actionLoading || myAcceptedActiveBatches.length >= 3}
                        onClick={() => handleDriverRespondBatch(b.batch_code, 'ACCEPT')}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm disabled:opacity-40 cursor-pointer"
                      >
                        ✓ Nhận lô
                      </button>
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => handleDriverRespondBatch(b.batch_code, 'REJECT')}
                        className="px-3.5 py-2 rounded-xl bg-red-500/10 hover:bg-red-500 hover:text-white text-red-600 dark:text-red-400 text-xs font-bold transition-all cursor-pointer"
                      >
                        ✕ Từ chối
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-4">
            <div className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2.5">
              Các lô hàng chờ vận chuyển ({myAcceptedActiveBatches.length}/3)
            </div>
            {myAcceptedActiveBatches.length === 0 ? (
              <div className="p-4 rounded-lg bg-neutral-50 dark:bg-white/[0.02] border border-dashed border-neutral-300 dark:border-neutral-800 text-xs text-neutral-400 text-center">
                Hiện chưa có lô hàng nào trong hàng đợi vận chuyển. Vui lòng bấm "Nhận lô" ở trên (nếu có) hoặc chờ Quản trị viên phân công.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {myAcceptedActiveBatches.map((b) => {
                  const isCurrentSelected = selectedBatch?.batch_code === b.batch_code;
                  return (
                    <div
                      key={b.batch_code}
                      onClick={() => onSelectBatch && onSelectBatch(b)}
                      className={`p-3.5 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                        isCurrentSelected
                          ? 'border-[#F95716] bg-[#F95716]/[0.08] shadow-sm'
                          : 'border-orange-950/10 dark:border-orange-500/20 bg-white dark:bg-[#1C140F] hover:border-[#F95716]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="tabular-nums text-xs font-semibold text-[#F95716]">
                            {b.batch_code}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-orange-500/10 text-[#F95716]">
                            {b.status === 'IN_TRANSIT' ? 'Đang chạy' : 'Chờ chạy'}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-[#1A1A1A] dark:text-[#F5F5F5] truncate mt-1">
                          {b.product_name}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-5 pb-5 border-b border-orange-950/5 dark:border-orange-500/10">
          <div className="flex flex-wrap items-center gap-4 sm:gap-6">

            {!hasSelectedBatch ? (
              <div className="inline-flex flex-col items-center justify-center bg-neutral-100 dark:bg-neutral-800 border-2 border-neutral-300 dark:border-neutral-700 rounded-lg px-5 py-2.5 shadow-sm shrink-0">
                <div className="text-[10px] font-semibold tracking-widest text-neutral-400 uppercase">
                  TRẠNG THÁI
                </div>
                <div className="tabular-nums text-lg sm:text-xl font-semibold tracking-wider text-neutral-500 dark:text-neutral-300 leading-none mt-1">
                  Chưa chọn lô hàng
                </div>
              </div>
            ) : isBatchAssigned ? (
              <div className="inline-flex flex-col items-center justify-center bg-[#FFD700] border-2 border-neutral-900 rounded-lg px-6 py-2.5 shadow-md shrink-0">
                <div className="text-[10.5px] font-semibold tracking-widest text-neutral-800 uppercase flex items-center gap-1.5">
                  <span>VIỆT NAM</span>
                  <span className="w-1.5 h-1.5 rounded-full bg-red-600"></span>
                </div>
                <div className="tabular-nums text-2xl sm:text-3xl font-semibold tracking-widest text-neutral-950 leading-none mt-1">
                  {displayPlate}
                </div>
              </div>
            ) : (
              <div className="inline-flex flex-col items-center justify-center bg-neutral-200 dark:bg-neutral-800 border-2 border-neutral-400 dark:border-neutral-700 rounded-lg px-5 py-2.5 shadow-sm shrink-0">
                <div className="text-[10px] font-semibold tracking-widest text-neutral-500 uppercase">
                  CHỜ ĐIỀU PHỐI
                </div>
                <div className="tabular-nums text-xl sm:text-2xl font-semibold tracking-wider text-neutral-600 dark:text-neutral-300 leading-none mt-1">
                  CHƯA GÁN XE
                </div>
              </div>
            )}

            <div>
              <div className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">
                {!hasSelectedBatch
                  ? 'Thông tin điều phối phương tiện'
                  : isBatchAssigned
                  ? 'Tài xế phụ trách phương tiện'
                  : 'Trạng thái tiếp nhận vận chuyển'}
              </div>
              <div
                className={`text-2xl sm:text-3xl font-semibold tracking-tight mt-1 ${
                  hasSelectedBatch && isBatchAssigned
                    ? 'text-[#1A1A1A] dark:text-[#F5F5F5]'
                    : 'text-neutral-400 dark:text-neutral-500'
                }`}
              >
                {displayDriverName}
              </div>
              <div className="flex items-center gap-2 mt-1 text-xs">
                {!hasSelectedBatch ? (
                  <span className="font-semibold text-neutral-400">
                    Vui lòng chọn một lô hàng tại Trang Tổng Quan để giám sát và điều phối
                  </span>
                ) : isBatchAssigned ? (
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle size={13} /> Bằng lái FC &bull; Chứng chỉ Chuỗi Lạnh IoT
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-semibold text-neutral-400">
                    Lô hàng đang lưu kho, chờ Quản trị viên phân công tài xế nhận
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!hasSelectedBatch ? (
              <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-neutral-100 dark:bg-white/5 text-neutral-400 text-xs font-bold border border-neutral-200 dark:border-neutral-800">
                <span>Chưa chọn lô hàng</span>
              </div>
            ) : !isBatchAssigned ? (
              isAdmin ? (

                <div className="flex flex-wrap items-center gap-2 bg-orange-500/[0.05] p-2 rounded-lg border border-orange-500/20">
                  <CustomSelect
                    value={selectedDriverToAssign}
                    onChange={(val) => setSelectedDriverToAssign(val)}
                    options={driverRoster.map((d) => ({
                      value: d.username,
                      label: d.fullName,
                      subLabel: d.vehiclePlate,
                    }))}
                    placeholder="Chọn tài xế & xe lạnh..."
                    dotIndicator
                    size="md"
                    className="min-w-[235px]"
                    popoverClassName="min-w-[270px]"
                  />
                  <button
                    type="button"
                    onClick={handleAdminAssignBatch}
                    disabled={actionLoading}
                    className="px-4 py-2 rounded-lg bg-gradient-to-r from-[#F95716] to-[#DC460A] hover:brightness-105 text-white text-xs font-semibold shadow-sm transition-all cursor-pointer"
                  >
                    + Giao lô cho tài xế
                  </button>
                </div>
              ) : (
                <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-neutral-100 dark:bg-white/5 text-neutral-500 dark:text-neutral-400 text-xs font-bold border border-neutral-200 dark:border-neutral-800">
                  <span>Chưa có tài xế nhận lô hàng</span>
                </div>
              )
            ) : isAdmin ? (

              <div className="flex flex-wrap items-center gap-2">
                {isPendingDriverAcceptance && (
                  <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs font-semibold border border-amber-500/25">
                    <Clock size={15} />
                    <span>Đã giao lô • Chờ tài xế xác nhận nhận lô</span>
                  </div>
                )}
                {isReady && (
                  <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs font-semibold border border-amber-500/25">
                    <Clock size={15} />
                    <span>Tài xế đã nhận lô (Chưa bắt đầu chuyến xe)</span>
                  </div>
                )}
                {isTripRunning && (
                  <div className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#F95716]/10 text-[#F95716] text-xs font-semibold border border-[#F95716]/25 animate-pulse">
                    <Truck size={15} />
                    <span>Đang vận chuyển trên tuyến</span>
                  </div>
                )}
                {isTripDelivered && (
                  <div className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-xs font-semibold border border-emerald-500/25">
                    <CheckCircle size={15} />
                    <span>Đã hoàn thành chuyến xe</span>
                  </div>
                )}

                {(isPendingDriverAcceptance || isReady) && (
                  <button
                    type="button"
                    onClick={handleAdminRevokeBatch}
                    disabled={actionLoading}
                    className="px-3.5 py-2.5 rounded-lg bg-red-500/10 hover:bg-red-500 hover:text-white text-red-600 dark:text-red-400 text-xs font-bold transition-all cursor-pointer"
                  >
                    ✕ Thu hồi phân công
                  </button>
                )}

                {(isTripRunning || isTripDelivered || isDoorOpen || isLoadingConfirmed) && (
                  <button
                    type="button"
                    onClick={handleReset}
                    disabled={actionLoading}
                    className="px-3.5 py-2.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 dark:bg-white/10 dark:hover:bg-white/15 text-neutral-700 dark:text-neutral-200 text-xs font-bold transition-all cursor-pointer shadow-sm"
                  >
                    ↺ Đặt lại (Chờ khởi hành)
                  </button>
                )}
              </div>
            ) : (

              <div className="flex flex-wrap items-center gap-2.5">
                {isPendingDriverAcceptance && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleDriverRespondBatch(selectedBatch.batch_code, 'ACCEPT')}
                      disabled={actionLoading}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-md cursor-pointer"
                    >
                      <CheckCircle size={15} /> Nhận lô hàng này
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDriverRespondBatch(selectedBatch.batch_code, 'REJECT')}
                      disabled={actionLoading}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-red-500/10 hover:bg-red-500 hover:text-white text-red-600 text-xs font-bold transition-all cursor-pointer"
                    >
                      ✕ Từ chối lô
                    </button>
                  </>
                )}

                {isRecalled && (
                  <div className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-red-600 text-white text-xs font-semibold shadow-lg">
                    LÔ HÀNG ĐÃ CÓ LỆNH THU HỒI KHẨN CẤP (KHÓA PHƯƠNG TIỆN)
                  </div>
                )}

                {isReady && (
                  <button
                    type="button"
                    onClick={handleStart}
                    disabled={
                      actionLoading ||
                      isAnotherBatchRunning ||
                      !isLoadingConfirmed ||
                      isDoorOpen
                    }
                    className={`inline-flex items-center gap-2 px-6 py-3 rounded-lg text-sm font-semibold transition-all shadow-lg active:scale-95 ${
                      isAnotherBatchRunning || !isLoadingConfirmed || isDoorOpen
                        ? 'bg-neutral-200 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 cursor-not-allowed opacity-80'
                        : 'bg-[#F95716] hover:bg-[#ea4808] text-white hover: cursor-pointer'
                    }`}
                    title={
                      !isLoadingConfirmed || isDoorOpen
                        ? 'Bắt buộc mở cửa thùng xe, xác nhận vận chuyển lô hàng và đóng cửa thùng trước khi bắt đầu chuyến xe'
                        : 'Bắt đầu khởi hành chuyến xe'
                    }
                  >
                    <Truck size={17} />
                    {actionLoading
                      ? 'Đang khởi hành...'
                      : isAnotherBatchRunning
                      ? `Khóa hàng đợi (Đang chở ${runningBatch.batch_code})`
                      : isDoorOpen
                      ? 'Khóa xuất bến (Đang mở cửa thùng xe)'
                      : !isLoadingConfirmed
                      ? 'Khóa xuất bến (Cần mở cửa & xác nhận bốc hàng)'
                      : 'Bắt đầu chuyến xe'}
                  </button>
                )}

                {isTripRunning && isTripPaused && (
                  <button
                    type="button"
                    onClick={handleResumeTrip}
                    disabled={actionLoading || isDoorOpen}
                    className={`inline-flex items-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold transition-all shadow-md ${
                      isDoorOpen
                        ? 'bg-neutral-200 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 cursor-not-allowed'
                        : 'bg-[#F95716] hover:bg-[#ea4808] text-white cursor-pointer active:scale-95'
                    }`}
                    title={
                      isDoorOpen
                        ? 'Vui lòng đóng cửa thùng xe trước khi bấm Khởi hành tiếp!'
                        : 'Tiếp tục hành trình từ vị trí đang dừng'
                    }
                  >
                    <Truck size={16} />
                    {isDoorOpen ? 'Khởi hành tiếp (Cần đóng cửa xe)' : 'Khởi hành tiếp'}
                  </button>
                )}

                {isTripRunning && (
                  <button
                    type="button"
                    onClick={handleComplete}
                    disabled={!isAtDestination || isTripPaused || actionLoading}
                    className={`inline-flex items-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold transition-all shadow-md ${
                      isAtDestination && !isTripPaused
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer active:scale-95 shadow-emerald-500/25'
                        : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-400 dark:text-neutral-500 cursor-not-allowed opacity-60'
                    }`}
                    title={
                      isTripPaused
                        ? 'Xe đang tạm dừng sau khi mở cửa — hãy đóng cửa và khởi hành tiếp đến điểm đích!'
                        : !isAtDestination
                        ? `Xe chưa tới điểm đích (còn ${remainingKm} km). Nút hoàn thành đang được khóa an toàn!`
                        : 'Bấm để xác nhận bàn giao và lưu hồ sơ chuyến xe'
                    }
                  >
                    <CheckCircle size={16} />
                    {actionLoading ? 'Đang lưu hồ sơ...' : 'Đã hoàn thành chuyến xe'}
                  </button>
                )}

                {!isPendingDriverAcceptance && (() => {
                  const isDoorLockedByOtherBatch = isReady && !isDoorOpen && (isAnotherBatchRunning || isAnotherBatchOccupyingTruck);
                  return (
                    <button
                      type="button"
                      onClick={handleClickDoorButton}
                      disabled={doorSubmitting || (isTripDelivered && !isDoorOpen)}
                      className={`inline-flex items-center gap-2 px-4 py-3 rounded-lg text-xs font-semibold transition-all shadow-sm ${
                        isTripDelivered && !isDoorOpen
                          ? 'bg-neutral-200 dark:bg-neutral-800 text-neutral-400 dark:text-neutral-500 cursor-not-allowed'
                          : isDoorLockedByOtherBatch
                          ? 'bg-neutral-200/90 hover:bg-neutral-300/90 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 border border-black/10 dark:border-white/10 cursor-pointer'
                          : isReady && isDoorOpen
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer shadow-md'
                          : isDoorOpen
                          ? 'bg-red-600 hover:bg-red-700 text-white cursor-pointer'
                          : doorRequestStatus === 'APPROVED'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 cursor-pointer'
                          : 'bg-orange-500/10 hover:bg-orange-500/20 text-[#F95716] border border-[#F95716]/25 cursor-pointer'
                      }`}
                    >
                      {(isTripDelivered && !isDoorOpen) || isDoorLockedByOtherBatch ? (
                        <Lock size={15} />
                      ) : isDoorOpen ? (
                        <Lock size={15} />
                      ) : (
                        <Unlock size={15} />
                      )}
                      <span>
                        {isTripDelivered && !isDoorOpen
                          ? 'Đã đóng cửa thùng xe (Khóa sau bàn giao)'
                          : isReady && isDoorOpen
                          ? 'Xác nhận vận chuyển & Đóng cửa thùng xe'
                          : isReady && !isLoadingConfirmed
                          ? '1. Mở cửa thùng xe nhận hàng'
                          : isReady && isLoadingConfirmed
                          ? 'Mở lại cửa thùng xe nhận hàng'
                          : isDoorOpen
                          ? 'Đóng cửa thùng xe'
                          : doorRequestStatus === 'APPROVED'
                          ? 'Mở cửa xe (Đã có lệnh Admin)'
                          : 'Mở cửa thùng xe'}
                      </span>
                    </button>
                  );
                })()}
              </div>
            )}
          </div>
        </div>

        <div className="mt-5 rounded-lg border-2 border-orange-500/25 bg-gradient-to-r from-orange-500/[0.06] via-amber-500/[0.03] to-transparent p-5 dark:border-orange-500/30">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-lg bg-[#F95716] text-white flex items-center justify-center shadow-lg font-bold shrink-0">
                <Box size={24} />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#F95716] bg-orange-500/10 dark:bg-orange-500/20 px-2.5 py-0.5 rounded-md">
                    Lô Hàng Đang Giám Sát
                  </span>
                  {hasSelectedBatch && (
                    <span className="tabular-nums text-base sm:text-lg font-semibold text-[#F95716] bg-white dark:bg-[#1C140F] px-3 py-0.5 rounded-lg border border-orange-500/25 shadow-sm">
                      {selectedBatch.batch_code}
                    </span>
                  )}
                </div>
                <div className="text-xl sm:text-2xl font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] mt-1">
                  {hasSelectedBatch ? selectedBatch.product_name : 'Chưa chọn lô hàng'}
                </div>
              </div>
            </div>

            <div className="px-4 py-2 rounded-xl bg-white dark:bg-[#1C140F] border border-orange-950/10 dark:border-orange-500/20 shadow-sm text-right">
              <div className="text-[10px] font-bold text-neutral-400 uppercase">Trạng thái lô hàng</div>
              <div className="text-sm font-semibold text-[#F95716] mt-0.5">
                {!hasSelectedBatch
                  ? 'Chưa chọn lô hàng'
                  : isRecalled
                  ? 'ĐÃ THU HỒI / TỪ CHỐI'
                  : !isBatchAssigned
                  ? 'CHƯA CÓ TÀI XẾ NHẬN'
                  : isPendingDriverAcceptance
                  ? 'CHỜ TÀI XẾ XÁC NHẬN'
                  : rawStatus === 'ARRIVED_AT_STORE' || rawStatus === 'DELIVERED'
                  ? 'ĐÃ CẬP BẾN • CHỜ KIỂM ĐỊNH KCS'
                  : rawStatus === 'QC_ACCEPTED'
                  ? 'ĐẠT KCS • CHỜ XẾP KỆ'
                  : rawStatus === 'ON_SHELF'
                  ? 'ĐANG BÀY BÁN TRÊN KỆ'
                  : rawStatus === 'SOLD'
                  ? 'ĐÃ BÁN HẾT TẠI POS'
                  : isTripRunning && isDoorOpen
                  ? 'ĐANG DỪNG (MỞ CỬA THÙNG XE)'
                  : isTripRunning && isTripPaused
                  ? 'ĐANG TẠM DỪNG (CHỜ KHỞI HÀNH TIẾP)'
                  : isTripRunning
                  ? 'ĐANG VẬN CHUYỂN'
                  : isAnotherBatchRunning
                  ? 'TRONG HÀNG ĐỢI'
                  : 'CHỜ XUẤT BẾN'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-orange-500/15 text-xs">
            <div>
              <span className="text-neutral-400 font-medium">Tải trọng & Số lượng:</span>{' '}
              <strong className="text-[#1A1A1A] dark:text-[#F5F5F5] font-semibold">
                {hasSelectedBatch
                  ? `${Number(selectedBatch.total_weight_kg || selectedBatch.weight_kg || 0).toFixed(0)} kg`
                  : '—'}
              </strong>
              {hasSelectedBatch && (
                <div className="text-[10.5px] text-neutral-500 dark:text-neutral-400 font-semibold mt-0.5">
                  {Number(selectedBatch.package_count || 0)} thùng ({Number(selectedBatch.weight_per_package_kg || 0)} kg/thùng)
                </div>
              )}
            </div>
            <div>
              <span className="text-neutral-400 font-medium">Nông trại / Xuất xứ:</span>{' '}
              <strong className="text-[#1A1A1A] dark:text-[#F5F5F5] font-bold truncate">
                {hasSelectedBatch ? selectedBatch.farm_name || '—' : '—'}
              </strong>
            </div>
            <div>
              <span className="text-neutral-400 font-medium">Dải nhiệt yêu cầu:</span>{' '}
              <strong className="text-emerald-600 dark:text-emerald-400 font-semibold">
                {hasSelectedBatch
                  ? selectedProfile && selectedProfile.minTemp != null && selectedProfile.maxTemp != null
                    ? `${selectedProfile.minTemp}°C đến ${selectedProfile.maxTemp}°C`
                    : 'Chưa có quy chuẩn'
                  : '—'}
              </strong>
            </div>
            <div>
              <span className="text-neutral-400 font-medium">Tiêu chuẩn:</span>{' '}
              <strong className="text-emerald-600 dark:text-emerald-400 font-semibold">
                {hasSelectedBatch
                  ? (Array.isArray(selectedBatch.standards) && selectedBatch.standards.length > 0
                      ? selectedBatch.standards.join(' • ')
                      : selectedBatch.certification || 'Chuẩn SmartChain Blockchain')
                  : '—'}
              </strong>
            </div>
          </div>
        </div>

        {!hasSelectedBatch ? (
          <div className="mt-5 rounded-lg bg-neutral-100/60 dark:bg-white/[0.02] border border-neutral-300/60 dark:border-white/10 p-5">
            <div className="text-xs font-semibold text-neutral-400 uppercase tracking-wider mb-1">
              Tuyến đường vận chuyển
            </div>
            <div className="text-base sm:text-xl font-semibold text-neutral-400">
              Chưa chọn lô hàng
            </div>
          </div>
        ) : isBatchAssigned && !isPendingDriverAcceptance ? (
          <div className="mt-5 rounded-lg bg-orange-500/[0.03] dark:bg-white/[0.02] border border-orange-500/15 p-5">
            <div className="text-xs font-semibold text-[#F95716] uppercase tracking-wider mb-2">
              Tuyến đường vận chuyển
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="text-lg sm:text-2xl font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] tracking-tight">
                {currentRoute.routeName}
              </div>
              {(batchTransport.loading_started_at || batchTransport.departed_at || batchTransport.arrived_at) && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                  {(batchTransport.departed_at || batchTransport.loading_started_at) && (
                    <span className="px-2.5 py-1 rounded-md bg-white/80 dark:bg-white/10 border border-black/[0.08] text-neutral-700 dark:text-neutral-200 tabular-nums">
                      Bắt đầu bảo quản & giao: {new Date(batchTransport.departed_at || batchTransport.loading_started_at).toLocaleString('vi-VN')}
                    </span>
                  )}
                  {batchTransport.arrived_at && (
                    <span className="px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 tabular-nums">
                      Kết thúc giao: {new Date(batchTransport.arrived_at).toLocaleString('vi-VN')}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4 pt-4 border-t border-orange-500/15">
              <div className="p-4 rounded-xl bg-white dark:bg-[#1C140F] border border-orange-950/10 dark:border-orange-500/20 shadow-sm flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider">
                    Tổng cự ly hành trình
                  </div>
                  <div className="text-2xl sm:text-3xl font-semibold text-[#F95716] mt-0.5">
                    {totalKm} km
                  </div>
                  <div className="text-xs font-bold text-neutral-600 dark:text-neutral-300 mt-0.5">
                    {currentRoute.highway}
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-orange-500/10 text-[#F95716] flex items-center justify-center font-bold">
                  <Truck size={20} />
                </div>
              </div>

              <div className="p-4 rounded-xl bg-white dark:bg-[#1C140F] border border-orange-950/10 dark:border-orange-500/20 shadow-sm flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider">
                    Khoảng cách còn lại tới đích
                  </div>
                  <div className="text-2xl sm:text-3xl font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] mt-0.5 flex items-center gap-2.5">
                    <span>{remainingKm} km</span>
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-lg bg-orange-500/15 text-[#F95716]">
                      {remainingPercent}%
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 mt-0.5">
                    {statusDistanceText}
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
                  <MapPin size={20} />
                </div>
              </div>
            </div>

            <div className="mt-4">
              <div className="w-full bg-neutral-200 dark:bg-neutral-800 rounded-lg h-3 overflow-hidden p-0.5">
                <div
                  className="bg-gradient-to-r from-[#F95716] to-amber-500 h-full rounded-lg transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, 100 - remainingPercent))}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] font-bold text-neutral-400 mt-1">
                <span>Đã chạy: {drivenKm} km</span>
                <span>Còn lại: {remainingKm} km</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-4 pt-4 border-t border-orange-500/10">
              <div>
                <div className="text-[11px] font-bold text-neutral-400 uppercase">
                  Vị trí GPS hiện tại của phương tiện
                </div>
                <div className="text-sm font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] mt-1 flex items-center gap-2">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      isAtDestination
                        ? 'bg-emerald-500'
                        : isTripRunning
                        ? 'bg-[#F95716] animate-pulse'
                        : 'bg-neutral-400'
                    }`}
                  />
                  {statusDistanceText}
                </div>
                <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                  {isAtDestination ? (
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                      ✓ Đã đủ điều kiện: Xe đã ở đúng vị trí điểm đích, bạn có thể nhấn "Mở cửa thùng xe" hoặc "Đã hoàn thành chuyến xe"!
                    </span>
                  ) : isTripRunning ? (
                    <span className="text-amber-600 dark:text-amber-400 font-semibold flex items-center gap-1">
                      <AlertTriangle size={13} /> Xe chưa tới điểm đích (còn {remainingKm} km). Nút hoàn thành đang được khóa an toàn!
                    </span>
                  ) : (
                    <span className="text-neutral-400">
                      Phương tiện đang đỗ tại bến xuất phát, sẵn sàng khởi hành.
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-orange-500/5 dark:bg-white/5 border border-orange-500/15 self-start sm:self-auto tabular-nums text-xs">
                <MapPin size={14} className="text-[#F95716]" />
                <span className="text-neutral-500 dark:text-neutral-400">GPS:</span>
                <span className="font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                  {currentLat.toFixed(4)}°N, {currentLng.toFixed(4)}°E
                </span>
                {isTripRunning && (
                  <span className="ml-1 text-[10px] font-sans font-bold px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 animate-pulse">
                    Live
                  </span>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-5 rounded-lg bg-neutral-100/60 dark:bg-white/[0.02] border border-neutral-300/60 dark:border-white/10 p-5">
            <div className="text-xs font-semibold text-neutral-400 uppercase tracking-wider mb-2">
              Tuyến đường vận chuyển
            </div>
            <div className="text-base sm:text-xl font-semibold text-neutral-500 dark:text-neutral-400">
              {isPendingDriverAcceptance
                ? 'Đang chờ tài xế xác nhận nhận lô hàng để kích hoạt lộ trình GPS'
                : 'Tuyến đường chưa kích hoạt (Chưa có tài xế nhận lô hàng)'}
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">

        <div className={`${CARD} flex flex-col h-full`}>
          <div className="flex items-center justify-between mb-3 shrink-0">
            <h3 className="text-base font-bold text-[#1A1A1A] dark:text-[#F5F5F5] flex items-center gap-2">
              <MapPin size={18} className="text-[#F95716]" />
              Định vị vệ tinh GPS
            </h3>
            <span className="text-xs font-bold px-3 py-1 rounded-lg bg-orange-500/10 text-[#F95716]">
              {!hasSelectedBatch
                ? 'Chưa chọn lô hàng'
                : isRecalled
                ? 'Đã thu hồi / Từ chối'
                : !isBatchAssigned
                ? 'Chưa có tài xế nhận'
                : isPendingDriverAcceptance
                ? 'Chờ tài xế nhận'
                : isTripRunning
                ? 'Đang vận chuyển'
                : rawStatus === 'ARRIVED_AT_STORE' || rawStatus === 'DELIVERED'
                ? 'Chờ kiểm định KCS'
                : rawStatus === 'QC_ACCEPTED'
                ? 'Đạt KCS • Chờ xếp kệ'
                : rawStatus === 'ON_SHELF'
                ? 'Đang bày bán trên kệ'
                : rawStatus === 'SOLD'
                ? 'Đã bán hết'
                : 'Chờ xuất bến'}
            </span>
          </div>
          <div className="flex-1 min-h-[420px] w-full">
            <VietnamColdChainMap
              latestTelemetry={simulatedTelemetry}
              telemetryList={telemetryList}
              batchCode={selectedBatch?.batch_code || ''}
              batch={selectedBatch}
              profile={selectedProfile}
              blockchainVerification={blockchainVerification}
              vehiclePlate={hasSelectedBatch && isBatchAssigned ? displayPlate : ''}
              isTripStarted={isTripRunning}
              isTripDelivered={isTripDelivered}
              isAtDestination={isAtDestination}
              isBatchAssigned={isBatchAssigned && !isPendingDriverAcceptance}
              currentLat={currentLat}
              currentLng={currentLng}
              tripProgress={tripProgress}
            />
          </div>
        </div>

        <div className={`${CARD} flex flex-col h-full`}>
          <div className="flex items-center justify-between mb-3 shrink-0">
            <h3 className="text-base font-bold text-[#1A1A1A] dark:text-[#F5F5F5] flex items-center gap-2">
              <Activity size={18} className="text-[#F95716]" />
              Biểu đồ kép vi khí hậu thời gian thực
            </h3>
            <span className="text-xs text-neutral-400">
              {hasSelectedBatch && isBatchAssigned && (isDoorOpen || isLoadingConfirmed || isTripRunning || isTripDelivered)
                ? `${telemetryList.length} mẫu đo`
                : 'Chế độ chờ'}
            </span>
          </div>

          <div className="flex-1 min-h-[420px] w-full flex items-center justify-center">
            {hasSelectedBatch && isBatchAssigned && (isDoorOpen || isLoadingConfirmed || isTripRunning || isTripDelivered) ? (
              <DualAxisTelemetryChart
                telemetryList={telemetryList}
                profile={selectedProfile}
                isDark={isDark}
              />
            ) : (
              <div className="flex-1 min-h-[420px] w-full flex flex-col items-center justify-center p-8 text-center bg-neutral-50/50 dark:bg-white/[0.01] rounded-lg border border-dashed border-neutral-300 dark:border-neutral-800">
                <div className="w-14 h-14 rounded-lg bg-orange-500/10 text-[#F95716] flex items-center justify-center mb-3">
                  <Activity size={28} />
                </div>
                <div className="text-sm font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                  {!hasSelectedBatch
                    ? 'Chưa chọn lô hàng'
                    : 'Chưa có dữ liệu vi khí hậu thời gian thực'}
                </div>
                <p className="text-xs text-neutral-400 max-w-sm mt-1 leading-relaxed">
                  {!hasSelectedBatch
                    ? 'Vui lòng chọn một lô hàng tại Trang Tổng Quan để theo dõi biểu đồ nhiệt độ DHT22, độ ẩm và nồng độ khí sinh học MQ-4.'
                    : `Lô hàng ${selectedBatch.batch_code} chưa mở cửa thùng xe nhận hàng. Biểu đồ nhiệt độ DHT22, độ ẩm và nồng độ khí MQ-4 sẽ tự động kích hoạt ngay khi tài xế bấm "1. Mở cửa thùng xe nhận hàng".`}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-bold text-[#1A1A1A] dark:text-[#F5F5F5] flex items-center gap-2">
              <Cpu size={18} className="text-[#F95716]" />
              Bảng giám sát phần cứng & điều khiển thiết bị IoT xe lạnh
            </h3>
            {hasSelectedBatch && isBatchAssigned && (
              <p className="text-xs text-neutral-400 mt-1 tabular-nums">
                MQTT: <span className="text-[#F95716]">smartchain/telemetry/{selectedBatch.batch_code}</span>
              </p>
            )}
          </div>
          {hasSelectedBatch && isBatchAssigned && !isPendingDriverAcceptance && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleOtaSync}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-950/5 dark:bg-white/10 hover:bg-orange-950/10 text-xs font-bold text-[#1A1A1A] dark:text-[#F5F5F5] transition-all cursor-pointer"
              >
                <Repeat size={13} className="text-[#F95716]" />
                Nạp cấu hình OTA xuống ESP32
              </button>
              <button
                type="button"
                disabled={!isTripRunning || actionLoading}
                onClick={handleToggleOfflineMode}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                  isSimulatedOffline
                    ? 'bg-amber-500 hover:bg-amber-600 text-white shadow-md animate-pulse'
                    : 'bg-orange-950/5 dark:bg-white/10 hover:bg-orange-950/10 text-[#1A1A1A] dark:text-[#F5F5F5]'
                }`}
                title={
                  !isTripRunning
                    ? 'Chỉ khả dụng khi chuyến xe đang chạy (IN_TRANSIT)'
                    : isSimulatedOffline
                    ? 'Bấm để khôi phục kết nối 4G và đồng bộ các gói tin đã lưu trong bộ đệm Flash lên Blockchain'
                    : 'Bấm để mô phỏng xe đi qua đèo/hầm mất kết nối Internet 4G (Kích hoạt Store-and-Forward)'
                }
              >
                <WifiOff size={13} className={isSimulatedOffline ? 'text-white' : 'text-amber-500'} />
                {isSimulatedOffline ? 'Khôi phục 4G & Đồng bộ đệm' : 'Mô phỏng Mất mạng 4G'}
              </button>
              <button
                type="button"
                disabled={!isTripRunning || actionLoading}
                onClick={handleToggleRelay}
                title={
                  !isTripRunning
                    ? 'Chỉ khả dụng khi chuyến xe đang chạy (IN_TRANSIT)'
                    : relayState
                    ? 'Đang bật lốc lạnh phụ (GPIO 14) để kéo & giữ nhiệt độ trong vùng an toàn. Bấm để tắt.'
                    : 'Bật thủ công lốc lạnh phụ (GPIO 14) khi nhiệt độ/khí vượt ngưỡng để hạ dần về vùng chuẩn'
                }
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold text-white transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                  relayState
                    ? 'bg-red-500 hover:bg-red-600'
                    : 'bg-[#F95716] shadow-sm hover:brightness-105'
                }`}
              >
                <Power size={13} />
                {relayState ? 'Tắt lốc phụ (GPIO 14)' : 'Bật lốc phụ (GPIO 14)'}
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">

          <div className="p-3.5 rounded-lg border border-orange-950/5 dark:border-orange-500/10 bg-orange-950/[0.02] dark:bg-white/[0.02]">
            <div className="text-[11px] font-bold text-neutral-400 uppercase">Cảm biến DHT22</div>
            <div className="text-xl font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] mt-1">
              {hasSelectedBatch &&
              isBatchAssigned &&
              (isTripRunning || isTripDelivered) &&
              currentTemp != null
                ? `${Number(currentTemp).toFixed(1)}°C${
                    (currentHumidity ?? latestTelemetry?.humidity) != null
                      ? ` • ${Number(currentHumidity ?? latestTelemetry.humidity).toFixed(1)}%`
                      : ''
                  }`
                : '—'}
            </div>
            <div className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 font-medium">
              {!hasSelectedBatch
                ? 'Chưa chọn lô hàng'
                : isBatchAssigned && (isTripRunning || isTripDelivered)
                ? tempStatusText
                : 'Chờ chuyến xe khởi hành'}
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-orange-950/5 dark:border-orange-500/10 bg-orange-950/[0.02] dark:bg-white/[0.02]">
            <div className="text-[11px] font-bold text-neutral-400 uppercase">
              Cảm biến khí MQ-4/135
            </div>
            <div className="text-xl font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] mt-1">
              {hasSelectedBatch &&
              isBatchAssigned &&
              (isTripRunning || isTripDelivered) &&
              currentGas != null
                ? `${Number(currentGas).toFixed(1)} ppm${selectedProfile?.gasType ? ` ${selectedProfile.gasType}` : ''}`
                : '—'}
            </div>
            <div className="text-[11px] text-neutral-400 mt-1 font-medium">
              {!hasSelectedBatch
                ? 'Chưa chọn lô hàng'
                : isBatchAssigned && (isTripRunning || isTripDelivered)
                ? selectedProfile?.maxGas != null
                  ? `Ngưỡng an toàn ≤ ${selectedProfile.maxGas} ppm`
                  : 'Đang theo dõi vi khí hậu'
                : 'Chờ chuyến xe khởi hành'}
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-orange-950/5 dark:border-orange-500/10 bg-orange-950/[0.02] dark:bg-white/[0.02]">
            <div className="text-[11px] font-bold text-neutral-400 uppercase">
              Khối lượng &amp; Load Cell
            </div>
            <div className="text-xl font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] mt-1">
              {hasSelectedBatch
                ? `${Number(selectedBatch.total_weight_kg || selectedBatch.weight_kg || 0).toFixed(0)} kg`
                : '—'}
            </div>
            <div className="text-[11px] text-neutral-400 mt-1 font-medium">
              {!hasSelectedBatch
                ? 'Chưa chọn lô hàng'
                : isBatchAssigned && (isTripRunning || isTripDelivered) && latestTelemetry?.weight_kg != null && Number(latestTelemetry.weight_kg) > 0
                ? `Cảm biến cân thực tế: ${Number(latestTelemetry.weight_kg).toFixed(1)} kg`
                : 'Khối lượng lô hàng khai báo'}
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-orange-950/5 dark:border-orange-500/10 bg-orange-950/[0.02] dark:bg-white/[0.02]">
            <div className="text-[11px] font-bold text-neutral-400 uppercase">
              Cảm biến khóa cửa
            </div>
            <div
              className={`text-xl font-semibold mt-1 ${
                !hasSelectedBatch || !isBatchAssigned
                  ? 'text-neutral-400'
                  : isDoorOpen
                  ? 'text-red-500'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {!hasSelectedBatch || !isBatchAssigned
                ? '—'
                : isDoorOpen
                ? 'CỬA THÙNG MỞ'
                : 'KHÓA BẢO MẬT ĐÓNG'}
            </div>
            <div className="text-[11px] text-neutral-400 mt-1 font-medium">
              {!hasSelectedBatch
                ? 'Chưa chọn lô hàng'
                : doorRequestStatus === 'PENDING'
                ? 'Đang chờ Admin duyệt mở cửa'
                : doorRequestStatus === 'APPROVED'
                ? 'Đã có lệnh duyệt mở cửa từ Admin'
                : 'Cảm biến từ trường Reed Switch'}
            </div>
          </div>
        </div>
      </div>

      <div className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-bold text-[#1A1A1A] dark:text-[#F5F5F5] flex items-center gap-2">
              <Clock size={18} className="text-[#F95716]" />
              Lịch sử các chuyến xe đã vận chuyển & tuân thủ chuỗi lạnh
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              {isAdmin
                ? `Giám sát toàn bộ ${filteredTrips.length} chuyến xe trong cơ sở dữ liệu • Trang ${safeTripPage} / ${totalTripPages} (Tối đa 10 chuyến/trang)`
                : `Hồ sơ các chuyến xe đã vận chuyển • Trang ${safeTripPage} / ${totalTripPages}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[280px]">
              <Search
                size={14}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400"
              />
              <input
                type="text"
                value={tripSearchQuery}
                onChange={(e) => setTripSearchQuery(e.target.value)}
                placeholder="Tìm mã chuyến, mã lô, tài xế, biển số, siêu thị..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-neutral-100 dark:bg-white/5 border border-orange-950/10 dark:border-orange-500/10 text-xs font-medium text-[#1A1A1A] dark:text-[#F5F5F5] placeholder:text-neutral-400 focus:outline-none focus:border-[#F95716] transition-colors"
              />
              {tripSearchQuery && (
                <button
                  type="button"
                  onClick={() => setTripSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-orange-500/10 text-[#F95716] whitespace-nowrap">
              Hiển thị {paginatedTrips.length} / {filteredTrips.length} Chuyến
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-orange-950/10 dark:border-orange-500/10 text-neutral-400 uppercase text-[10.5px]">
                <th className="py-3 px-3 font-bold">Mã chuyến & Lô</th>
                <th className="py-3 px-3 font-bold">Hàng hóa</th>
                <th className="py-3 px-3 font-bold">Tài xế & Biển số</th>
                <th className="py-3 px-3 font-bold">Điểm đến & Tuyến đường</th>
                <th className="py-3 px-3 font-bold">Khởi hành &rarr; Bàn giao</th>
                <th className="py-3 px-3 font-bold text-center">Nhiệt độ TB</th>
                <th className="py-3 px-3 font-bold text-center">Tuân thủ chuỗi lạnh</th>
                <th className="py-3 px-3 font-bold">Mã băm Blockchain (TxHash)</th>
                <th className="py-3 px-3 font-bold text-center">Thao tác</th>
              </tr>
            </thead>
              <tbody className="divide-y divide-orange-950/5 dark:divide-orange-500/5">
                {paginatedTrips.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 px-3 text-center text-neutral-400">
                      Không tìm thấy chuyến xe nào phù hợp.
                    </td>
                  </tr>
                ) : (
                  paginatedTrips.map((t, idx) => (
                    <tr
                      key={t.tripId || idx}
                      onClick={() => setSelectedTripDetail(t)}
                      className="hover:bg-[#F95716]/[0.07] dark:hover:bg-[#F95716]/[0.12] transition-colors cursor-pointer group"
                    >
                      <td className="py-3 px-3 tabular-nums font-bold text-[#F95716]">
                        <div className="group-hover:underline flex items-center gap-1">
                          <span>{t.tripId}</span>
                        </div>
                        <div className="text-[10px] text-neutral-400 font-normal">{t.batchCode}</div>
                      </td>
                      <td className="py-3 px-3 font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] max-w-[180px] truncate">
                        {t.productName}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                          {t.driverName}
                        </div>
                        <div className="tabular-nums text-[10px] text-neutral-500">
                          {t.vehiclePlate}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-neutral-600 dark:text-neutral-300 max-w-[220px]">
                        <div className="font-semibold text-emerald-600 dark:text-emerald-400 truncate">
                          {t.supermarket}
                        </div>
                        <div className="text-[10px] text-neutral-400 truncate">{t.route}</div>
                      </td>
                      <td className="py-3 px-3 text-neutral-500 whitespace-nowrap">
                        <div>{t.departureTime}</div>
                        <div className="text-[10px] text-neutral-400">&rarr; {t.arrivalTime}</div>
                      </td>
                      <td className="py-3 px-3 text-center font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                        {t.avgTemp}°C
                      </td>
                      <td className="py-3 px-3 text-center">
                        {(() => {
                          const score = Number(t.complianceScore ?? 0);
                          const isLow = score < 80;
                          const isWarn = score >= 80 && score < 100;
                          return (
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-bold text-[11px] ${isLow
                                ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                                : isWarn
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                }`}
                            >
                              <CheckCircle size={11} />
                              {score}% {isLow ? 'Vi phạm' : isWarn ? 'Cảnh báo' : 'Đạt'}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-3 tabular-nums text-[11px] text-neutral-400">
                        <span
                          title={t.blockchainHash}
                          className="group-hover:text-[#F95716] transition-colors"
                        >
                          {t.blockchainHash
                            ? `${t.blockchainHash.slice(0, 8)}...${t.blockchainHash.slice(-6)}`
                            : '0x...'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setSelectedTripDetail(t)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F95716]/10 hover:bg-[#F95716]/20 text-[#F95716] font-bold text-[11px] transition-colors cursor-pointer"
                        >
                          Chi tiết
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {totalTripPages > 1 && (
            <div className="mt-5 pt-4 border-t border-orange-950/5 dark:border-orange-500/10 flex flex-wrap items-center justify-between gap-4">
              <div className="text-xs text-neutral-500 dark:text-neutral-400">
                Đang xem chuyến thứ <strong>{(safeTripPage - 1) * TRIPS_PER_PAGE + 1}</strong> đến{' '}
                <strong>{Math.min(safeTripPage * TRIPS_PER_PAGE, filteredTrips.length)}</strong> trong tổng số{' '}
                <strong>{filteredTrips.length}</strong> chuyến xe lịch sử
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTripPage((p) => Math.max(1, p - 1))}
                  disabled={safeTripPage <= 1}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-orange-950/5 dark:border-orange-500/10 bg-white dark:bg-[#1C140F] text-xs font-bold text-[#1A1A1A] dark:text-[#F5F5F5] hover:border-[#F95716] hover:text-[#F95716] disabled:opacity-40 disabled:pointer-events-none transition-all cursor-pointer"
                >
                  <ChevronLeft size={14} /> Trang trước
                </button>
                {Array.from({ length: totalTripPages }, (_, i) => i + 1).map((pageNum) => (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => setTripPage(pageNum)}
                    className={`w-9 h-9 rounded-xl text-xs font-bold transition-all cursor-pointer ${pageNum === safeTripPage
                      ? 'bg-[#F95716] text-white shadow-md'
                      : 'border border-orange-950/10 dark:border-orange-500/20 bg-white dark:bg-[#1C140F] text-neutral-600 dark:text-neutral-300 hover:border-[#F95716]'
                      }`}
                  >
                    {pageNum}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setTripPage((p) => Math.min(totalTripPages, p + 1))}
                  disabled={safeTripPage >= totalTripPages}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-orange-950/5 dark:border-orange-500/10 bg-white dark:bg-[#1C140F] text-xs font-bold text-[#1A1A1A] dark:text-[#F5F5F5] hover:border-[#F95716] hover:text-[#F95716] disabled:opacity-40 disabled:pointer-events-none transition-all cursor-pointer"
                >
                  Trang tiếp theo <ChevronRight size={14} />
                </button>
            </div>
          </div>
        )}
      </div>

      {showDoorModal && hasSelectedBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="max-w-lg w-full rounded-xl bg-white dark:bg-[#1C140F] border border-orange-950/10 dark:border-orange-500/20 shadow-2xl p-6 sm:p-7 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-orange-950/10 dark:border-orange-500/10">
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-lg flex items-center justify-center font-bold ${isAtDestination
                    ? 'bg-emerald-500/15 text-emerald-600'
                    : 'bg-red-500/15 text-red-500'
                    }`}
                >
                  <Unlock size={20} />
                </div>
                <div>
                  <h4 className="text-base font-semibold text-[#1A1A1A] dark:text-[#F5F5F5]">
                    {isAtDestination
                      ? 'Xác nhận mở cửa thùng xe & Bàn giao'
                      : 'Cảnh báo an ninh khóa cửa thùng xe lạnh'}
                  </h4>
                  <p className="text-xs text-neutral-400">
                    Phương tiện {displayPlate} &bull; Lô {selectedBatch.batch_code}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDoorModal(false)}
                className="w-8 h-8 rounded-lg bg-neutral-100 dark:bg-white/10 flex items-center justify-center text-neutral-500 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {isReady ? (

              <div className="space-y-4">
                <div className="p-4 rounded-lg bg-orange-500/10 border border-orange-500/25 text-xs text-orange-950 dark:text-orange-200 leading-relaxed">
                  <strong className="block text-sm font-semibold text-[#F95716] mb-1">
                    Quy trình bắt buộc trước khi khởi hành chuyến xe
                  </strong>
                  Để đảm bảo an toàn chuỗi lạnh cho lô hàng <strong>{selectedBatch.batch_code} ({selectedBatch.product_name})</strong>, tài xế bắt buộc phải:
                  <ul className="list-disc pl-5 mt-1.5 space-y-1">
                    <li>
                      Mở cửa thùng xe <strong>{displayPlate}</strong> tại kho xuất phát:{' '}
                      <strong className={isDoorOpen ? 'text-emerald-600' : 'text-amber-600'}>
                        {isDoorOpen ? 'Đã mở cửa thùng xe' : 'Chưa mở cửa'}
                      </strong>
                    </li>
                    <li>
                      Xác nhận vận chuyển lô hàng, đóng kín cửa thùng xe và đồng bộ cấu hình cảm biến xuống thiết bị Wokwi ESP32 trước khi bấm <strong>"Bắt đầu chuyến xe"</strong>.
                    </li>
                  </ul>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowDoorModal(false)}
                    className="px-4 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-bold text-neutral-600 dark:text-neutral-300 cursor-pointer"
                  >
                    Đóng hộp thoại
                  </button>
                  {!isDoorOpen && (
                    <button
                      type="button"
                      disabled={doorSubmitting}
                      onClick={async () => {
                        setDoorSubmitting(true);
                        try {
                          await openTruckDoor({
                            batchCode: selectedBatch.batch_code,
                            action: 'OPEN_FOR_LOADING',
                            driverName: displayDriverName,
                            vehiclePlate: displayPlate,
                          });
                          if (refreshCoreData) await refreshCoreData();
                        } finally {
                          setDoorSubmitting(false);
                        }
                      }}
                      className="px-4 py-2.5 rounded-xl bg-[#F95716] hover:bg-[#ea4808] text-white text-xs font-semibold shadow-md cursor-pointer"
                    >
                      1. Mở cửa thùng xe nhận hàng
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={doorSubmitting}
                    onClick={handleConfirmLoadingAndCloseDoor}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-md cursor-pointer"
                  >
                    {doorSubmitting
                      ? 'Đang xác nhận & đóng cửa...'
                      : 'Xác nhận vận chuyển lô hàng & Đóng cửa thùng xe'}
                  </button>
                </div>
              </div>
            ) : isAtDestination ? (

              <div className="space-y-4">
                <div className="p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
                  ✓ Phương tiện <strong>{displayPlate}</strong> đã đến đúng vị trí điểm đích giao hàng. Bạn có xác nhận mở khóa cửa thùng xe để bốc dỡ và hoàn thành bàn giao lô hàng{' '}
                  <strong>{selectedBatch.batch_code}</strong> không?
                </div>
                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowDoorModal(false)}
                    className="px-4 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-bold text-neutral-600 dark:text-neutral-300 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    disabled={doorSubmitting}
                    onClick={handleConfirmOpenDoorAtDestination}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-md cursor-pointer"
                  >
                    {doorSubmitting
                      ? 'Đang xử lý...'
                      : 'Xác nhận mở cửa & Hoàn thành chuyến xe'}
                  </button>
                </div>
              </div>
            ) : (

              <div className="space-y-4">
                <div className="p-4 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                  <strong className="block text-sm font-semibold text-amber-700 dark:text-amber-300 mb-1">
                    Bạn có chắc muốn mở cửa thùng xe khi chưa hoàn thành chuyến không?
                  </strong>
                  Phương tiện hiện còn cách điểm đích <strong>{remainingKm} km</strong>. Theo quy định an ninh chuỗi lạnh, tài xế cần <strong>xin lệnh phê duyệt từ Quản trị viên (Admin)</strong> trước khi mở cửa giữa đường. Nếu tự ý mở cửa khi chưa được Admin phê duyệt, hệ thống sẽ lập tức phát báo động đỏ vi phạm!
                </div>

                <div className="p-4 rounded-lg bg-orange-500/[0.04] border border-orange-500/20 space-y-2.5">
                  <label className="text-xs font-semibold text-[#F95716] block">
                    1. Xin lệnh mở cửa khẩn cấp gửi đến Admin (Khuyến nghị khi gặp sự cố)
                  </label>
                  <textarea
                    rows={2}
                    value={doorOpenReason}
                    onChange={(e) => setDoorOpenReason(e.target.value)}
                    placeholder="Nhập lý do cần mở cửa thùng xe khi chưa đến nơi (VD: Kiểm tra sự cố quạt gió lốc lạnh, gia cố lại kiện hàng bị nghiêng...)"
                    className="w-full rounded-xl border border-orange-950/15 bg-white dark:bg-[#1C140F] p-2.5 text-xs focus:outline-none focus:border-[#F95716]"
                  />
                  <button
                    type="button"
                    disabled={doorSubmitting}
                    onClick={handleSendDoorRequestToAdmin}
                    className="w-full py-2.5 rounded-xl bg-[#F95716] hover:bg-[#ea4808] text-white text-xs font-semibold shadow-md transition-all cursor-pointer"
                  >
                    📩 Gửi yêu cầu xin lệnh mở cửa đến Admin
                  </button>
                </div>

                <div className="pt-3 border-t border-orange-950/10 dark:border-orange-500/10 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowDoorModal(false)}
                    className="px-4 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-bold text-neutral-600 dark:text-neutral-300 cursor-pointer"
                  >
                    Đóng lại
                  </button>
                  <button
                    type="button"
                    disabled={doorSubmitting}
                    onClick={handleForceUnauthorizedDoorOpen}
                    className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-md cursor-pointer"
                  >
                    Vẫn mở cửa ngay (Không chờ lệnh Admin)
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {truckBusyAlert &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9995] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm animate-[fadeIn_160ms_ease-out]"
            onClick={() => setTruckBusyAlert(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-xl border border-black/10 bg-white p-6 shadow-[0_24px_60px_rgba(26,20,14,0.25)] dark:border-orange-500/25 dark:bg-[#1C140F]"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F95716]/12 text-[#F95716]">
                  <AlertTriangle size={20} />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-semibold text-[#1A1A1A] dark:text-[#F5F5F5]">
                    Thùng xe đang chứa lô hàng khác
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
                    Bạn đã đang chứa lô hiện tại trên thùng xe:{' '}
                    <strong className="font-semibold text-[#F95716]">
                      {truckBusyAlert.batch_code} ({truckBusyAlert.product_name})
                    </strong>
                    . Vui lòng hoàn thành giao lô này trước khi mở cửa thùng xe nhận lô khác.
                  </p>
                </div>
              </div>
              <div className="mt-5 flex items-center justify-end gap-2.5">
                {onSelectBatch && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = truckBusyAlert;
                      setTruckBusyAlert(null);
                      onSelectBatch(target);
                    }}
                    className="rounded-lg border border-[#F95716]/30 bg-[#F95716]/10 px-3.5 py-2 text-xs font-semibold text-[#F95716] hover:bg-[#F95716]/15 cursor-pointer"
                  >
                    Chuyển tới {truckBusyAlert.batch_code}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setTruckBusyAlert(null)}
                  className="rounded-lg bg-gradient-to-r from-[#F95716] to-[#DC460A] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:brightness-105 cursor-pointer"
                >
                  Đã hiểu
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {selectedTripDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="max-w-2xl w-full rounded-xl bg-white dark:bg-[#1C140F] border border-orange-950/10 dark:border-orange-500/20 shadow-2xl p-6 sm:p-8 animate-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-orange-950/10 dark:border-orange-500/10">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-orange-500/10 text-[#F95716] flex items-center justify-center font-bold">
                  <Truck size={20} />
                </div>
                <div>
                  <div className="text-xs font-bold text-neutral-400 uppercase">
                    Hồ sơ chuyến xe chi tiết
                  </div>
                  <div className="text-lg sm:text-xl font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] tabular-nums">
                    {selectedTripDetail.tripId}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTripDetail(null)}
                className="w-9 h-9 rounded-lg bg-neutral-100 hover:bg-neutral-200 dark:bg-white/10 dark:hover:bg-white/15 flex items-center justify-center text-neutral-500 dark:text-neutral-300 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div className="p-4 rounded-lg bg-orange-500/[0.04] border border-orange-500/20">
                <div className="text-[11px] font-semibold uppercase text-[#F95716]">
                  Lô hàng vận chuyển
                </div>
                <div className="text-base sm:text-lg font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] mt-0.5">
                  {selectedTripDetail.productName}
                </div>
                <div className="flex items-center gap-2 mt-1 text-xs">
                  <span className="tabular-nums font-bold text-[#F95716]">
                    {selectedTripDetail.batchCode}
                  </span>
                  <span className="text-neutral-400">&bull;</span>
                  <span className="text-neutral-500">
                    {selectedTripDetail.category || 'Nông sản chuỗi lạnh'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-lg bg-neutral-50 dark:bg-white/[0.02] border border-neutral-200 dark:border-white/5">
                  <div className="text-neutral-400 font-bold uppercase text-[10px]">
                    Tài xế phụ trách
                  </div>
                  <div className="text-sm font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] mt-0.5">
                    {selectedTripDetail.driverName}
                  </div>
                </div>

                <div className="p-3.5 rounded-lg bg-neutral-50 dark:bg-white/[0.02] border border-neutral-200 dark:border-white/5">
                  <div className="text-neutral-400 font-bold uppercase text-[10px]">
                    Biển số phương tiện
                  </div>
                  <div className="text-sm font-semibold tabular-nums text-[#F95716] mt-0.5">
                    {selectedTripDetail.vehiclePlate}
                  </div>
                </div>

                <div className="p-3.5 rounded-lg bg-neutral-50 dark:bg-white/[0.02] border border-neutral-200 dark:border-white/5">
                  <div className="text-neutral-400 font-bold uppercase text-[10px]">
                    Điểm đến bàn giao
                  </div>
                  <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {selectedTripDetail.supermarket}
                  </div>
                </div>

                <div className="p-3.5 rounded-lg bg-neutral-50 dark:bg-white/[0.02] border border-neutral-200 dark:border-white/5">
                  <div className="text-neutral-400 font-bold uppercase text-[10px]">
                    Nhiệt độ TB & Tuân thủ
                  </div>
                  <div className="text-sm font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] mt-0.5 flex items-center gap-2">
                    <span>{selectedTripDetail.avgTemp}°C</span>
                    <span className="text-emerald-600 dark:text-emerald-400 text-xs font-bold">
                      ({selectedTripDetail.complianceScore}% Đạt chuẩn)
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-neutral-50 dark:bg-white/[0.02] border border-neutral-200 dark:border-white/5 text-xs">
                <div className="text-neutral-400 font-bold uppercase text-[10px]">
                  Lộ trình vận chuyển
                </div>
                <div className="text-sm font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] mt-0.5">
                  {selectedTripDetail.route}
                </div>
                <div className="flex flex-wrap items-center gap-4 mt-2 pt-2 border-t border-neutral-200 dark:border-white/5 text-neutral-500">
                  <div>
                    <span className="text-neutral-400">Xuất phát:</span>{' '}
                    <strong className="text-neutral-700 dark:text-neutral-300 font-bold">
                      {selectedTripDetail.departureTime}
                    </strong>
                  </div>
                  <div>
                    <span className="text-neutral-400">Đến nơi:</span>{' '}
                    <strong className="text-neutral-700 dark:text-neutral-300 font-bold">
                      {selectedTripDetail.arrivalTime}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-emerald-500/[0.05] border border-emerald-500/20">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 uppercase">
                    <ShieldCheck size={16} /> Bằng chứng sổ cái Blockchain (TxHash)
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyTx(selectedTripDetail.blockchainHash)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    <Copy size={13} />
                    {copiedTx ? 'Đã sao chép!' : 'Sao chép mã TxHash'}
                  </button>
                </div>
                <div className="tabular-nums text-xs text-neutral-600 dark:text-neutral-300 break-all bg-white/70 dark:bg-black/30 p-2.5 rounded-xl border border-emerald-500/20 mt-2 select-all">
                  {selectedTripDetail.blockchainHash || 'Chưa có TxHash trên Sổ cái'}
                </div>
                <div className="text-[11px] text-neutral-400 mt-1.5 flex items-center gap-1">
                  <span>Đã xác thực chữ ký ECDSA & đồng thuận khối chuỗi lạnh.</span>
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedTripDetail(null)}
                className="px-6 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:text-neutral-900 font-bold text-xs transition-all shadow-md active:scale-95 cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
