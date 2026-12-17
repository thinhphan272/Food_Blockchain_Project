import React, { useState, useEffect, useRef, useCallback } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import SockJS from 'sockjs-client';
import Stomp from 'stompjs';

import {
  Grid,
  Layers,
  CheckSquare,
  Truck,
  ShoppingCart,
  ShieldCheck,
  UserCheck,
  Database,
  AlertTriangle,
  Sun,
  Moon,
} from './components/MomentumIcons';

import {
  formatBatchStatusVi,
  formatRoleVi,
  formatTempRangeVi,
  validatePasswordPolicy,
} from './utils/formatters';

import {
  loginUser,
  registerUser,
  adminCreateUser,
  googleSignInApi,
  toggleUserStatus,
  updateUser,
  resetUserPassword,
  deleteUser,
  fetchAllUsers,
  fetchStorageProfiles,
  fetchAllBatches,
  createFoodBatch,
  updateFoodBatch,
  generateItemQrCodes,
  startDriverTrip,
  resumeDriverTrip,
  completeDriverTrip,
  syncIotProfileOta,
  sendRelayCommand,
  fetchTelemetryByBatch,
  verifyBlockchainIntegrity,
  runQcAudit,
  approveQcGate,
  stockShelfFefo,
  fetchFefoQueues,
  posCheckout,
  triggerEmergencyRecall,
  fetchNoSqlOverview,
  downloadCassandraCsv,
  resolveWebSocketUrl,
} from './services/api';

import DesktopHeader from './components/common/DesktopHeader';
import Sidebar from './components/common/Sidebar';
import NotificationCenter from './components/common/NotificationCenter';
import UserProfileModal from './components/common/Modals/UserProfileModal';
import UserDetailModal from './components/common/Modals/UserDetailModal';

import AuthPages from './pages/AuthPages';
import OverviewPage from './pages/OverviewPage';
import BatchesPage from './pages/BatchesPage';
import ColdChainIotPage from './pages/ColdChainIotPage';
import QcInspectionPage from './pages/QcInspectionPage';
import ShelfFefoPosPage from './pages/ShelfFefoPosPage';
import BlockchainTracePage from './pages/BlockchainTracePage';
import UserManagementPage from './pages/UserManagementPage';
import AdminSystemPage from './pages/AdminSystemPage';
import PublicConsumerTracePage from './components/PublicConsumerTracePage';
import ConsumerPortalPage from './pages/ConsumerPortalPage';

const RBAC_ACTORS = [
  { role: 'ADMIN', name: 'Quản trị hệ thống', dept: 'System Admin', desc: 'Toàn quyền cấu hình và điều hành hệ thống' },
  { role: 'PRODUCER', name: 'Nông trại sản xuất', dept: 'Producer', desc: 'Khai báo lô hàng và đúc Genesis Block' },
  { role: 'QC_INSPECTOR', name: 'Kiểm định viên KCS', dept: 'Quality Control', desc: 'Kiểm toán vi khí hậu TTI và ký duyệt tiếp nhận' },
  { role: 'LOGISTICS_DRIVER', name: 'Tài xế xe lạnh', dept: 'Logistics', desc: 'Vận chuyển và đồng bộ thông số vi khí hậu' },
  { role: 'SHELF_OPERATOR', name: 'Quản lý quầy kệ', dept: 'Shelf Operator', desc: 'Sắp xếp hàng hóa theo ưu tiên FEFO' },
  { role: 'CASHIER', name: 'Thu ngân quầy POS', dept: 'POS Cashier', desc: 'Quét mã bán hàng và hủy tem thanh toán' },
  { role: 'CONSUMER', name: 'Người tiêu dùng', dept: 'Public Consumer', desc: 'Quét tem tra cứu thông tin minh bạch' },
];

const ROLE_ALLOWED_TABS = {
  ADMIN: ['overview', 'batches', 'iot', 'qc', 'shelf', 'trace', 'users', 'admin'],
  PRODUCER: ['batches', 'trace'],
  LOGISTICS_DRIVER: ['iot'],
  QC_INSPECTOR: ['qc'],
  SHELF_OPERATOR: ['shelf'],
  CASHIER: ['shelf'],
  CONSUMER: ['trace'],
};

const AUTH_PORTAL_PATHS = new Set([
  '/',
  '/login',
  '/consumer',
  '/consumer/login',
  '/enterprise',
  '/enterprise/login',
  '/admin',
  '/admin/login',
]);

function isJwtStructurallyValid(token) {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
    const payload = JSON.parse(atob(b64 + pad));
    if (!payload || !payload.sub) return false;
    if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now()) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/trace" element={<PublicConsumerTracePage />} />
        <Route path="/trace/:code" element={<PublicConsumerTracePage />} />
        <Route path="/*" element={<MainDashboardLayout />} />
      </Routes>
    </BrowserRouter>
  );
}

function MainDashboardLayout() {
  const location = useLocation();
  const navigate = useNavigate();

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
    } catch (e) { }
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
    } catch (e) { }
  }, [isDark]);

  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const token = localStorage.getItem('smartchain_jwt_token');
      const stored = localStorage.getItem('smartchain_user');
      const parsed = stored ? JSON.parse(stored) : null;
      if (!isJwtStructurallyValid(token) || !parsed?.username || !parsed?.role) {
        localStorage.removeItem('smartchain_jwt_token');
        localStorage.removeItem('smartchain_user');
        return null;
      }
      return parsed;
    } catch (e) {
      return null;
    }
  });
  const [jwtToken, setJwtToken] = useState(() => {
    try {
      const token = localStorage.getItem('smartchain_jwt_token');
      const stored = localStorage.getItem('smartchain_user');
      const parsed = stored ? JSON.parse(stored) : null;
      if (!isJwtStructurallyValid(token) || !parsed?.username || !parsed?.role) {
        return null;
      }
      return token;
    } catch (e) {
      return null;
    }
  });

  const initialRole = currentUser?.role || '';
  const initialAllowedTabs = ROLE_ALLOWED_TABS[initialRole] || ['trace'];
  const [activeTab, setActiveTab] = useState(() => {
    try {
      const savedTab = localStorage.getItem('smartchain_active_tab');
      if (savedTab && initialAllowedTabs.includes(savedTab)) {
        return savedTab;
      }
    } catch (e) { }
    return initialAllowedTabs[0] || 'overview';
  });
  const [activeRole, setActiveRole] = useState(() => RBAC_ACTORS.find((r) => r.role === initialRole) || RBAC_ACTORS[0]);

  useEffect(() => {
    if (activeTab) {
      try {
        localStorage.setItem('smartchain_active_tab', activeTab);
      } catch (e) { }
    }
  }, [activeTab]);

  const [authPortalMode, setAuthPortalMode] = useState('gateway');
  const [enterpriseLoginRole, setEnterpriseLoginRole] = useState('LOGISTICS_DRIVER');
  const [authView, setAuthView] = useState('login');
  const [authUsername, setAuthUsername] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authFullName, setAuthFullName] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [showUserProfileModal, setShowUserProfileModal] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  const [wsNotifications, setWsNotifications] = useState([]);
  const [readNotificationIds, setReadNotificationIds] = useState([]);
  const currentUserRef = useRef(currentUser);
  useEffect(() => {
    currentUserRef.current = currentUser;
    if (!currentUser?.username) {
      setReadNotificationIds([]);
      setWsNotifications([]);
      return;
    }
    try {
      const saved = localStorage.getItem(`smartchain_read_notifs_${currentUser.username}`);
      setReadNotificationIds(saved ? JSON.parse(saved) : []);
    } catch (e) {
      setReadNotificationIds([]);
    }
  }, [currentUser?.username]);

  const [enterpriseUsersList, setEnterpriseUsersList] = useState([]);
  const [userFilterRole, setUserFilterRole] = useState('ALL');
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [selectedUserDetail, setSelectedUserDetail] = useState(null);

  const [newEnterpriseRole, setNewEnterpriseRole] = useState('LOGISTICS_DRIVER');
  const [newEnterpriseUsername, setNewEnterpriseUsername] = useState('');
  const [newEnterprisePassword, setNewEnterprisePassword] = useState('');
  const [newEnterpriseFullName, setNewEnterpriseFullName] = useState('');
  const [newEnterpriseDept, setNewEnterpriseDept] = useState('Logistics');
  const [newEnterprisePhone, setNewEnterprisePhone] = useState('');
  const [newEnterpriseIdentityCard, setNewEnterpriseIdentityCard] = useState('');
  const [newEnterpriseAssignedEntity, setNewEnterpriseAssignedEntity] = useState('');
  const [newEnterpriseNotes, setNewEnterpriseNotes] = useState('');

  const [searchHistory, setSearchHistory] = useState(() => {
    try {
      const stored = localStorage.getItem('smartchain_search_history');
      return stored ? JSON.parse(stored) : [];
    } catch (e) {
      return [];
    }
  });
  const [isSearchHistoryOpen, setIsSearchHistoryOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [batches, setBatches] = useState([]);
  const batchesRef = useRef(batches);
  batchesRef.current = batches;
  const [selectedBatch, setSelectedBatch] = useState(null);
  const selectedBatchRef = useRef(selectedBatch);
  const prevBatchCodeRef = useRef(null);
  const userClearedBatchRef = useRef(false);
  const hasAutoRestoredRef = useRef(false);
  const alertTimerRef = useRef(null);

  const handleSelectBatch = useCallback((batchOrUpdater) => {
    setSelectedBatch((prev) => {
      const next = typeof batchOrUpdater === 'function' ? batchOrUpdater(prev) : batchOrUpdater;
      if (next && next.batch_code) {
        userClearedBatchRef.current = false;
        hasAutoRestoredRef.current = true;
        try {
          localStorage.setItem('smartchain_selected_batch_code', next.batch_code);
        } catch (e) { }
      } else {
        userClearedBatchRef.current = true;
        hasAutoRestoredRef.current = true;
        try {
          localStorage.removeItem('smartchain_selected_batch_code');
        } catch (e) { }
      }
      return next;
    });
  }, []);
  const inFlightOpsRef = useRef({});
  const refreshCoreDataRef = useRef(null);

  const accessibleBatches = React.useMemo(() => {
    if (!Array.isArray(batches) || batches.length === 0) return [];
    const role = currentUser?.role || '';
    if (!role) return [];
    if (role === 'ADMIN') return batches;

    if (role === 'PRODUCER') {
      const assigned = (currentUser?.assignedEntity || currentUser?.department || '').toLowerCase().trim();
      const uname = (currentUser?.username || '').toLowerCase().trim();

      if (!uname && !assigned) {
        return [];
      }

      return batches.filter((b) => {
        const farm = String(b.farm_name || b.farmName || '').toLowerCase().trim();
        const createdBy = String(b.created_by || b.createdBy || b.producer_username || '').toLowerCase().trim();
        if (uname && createdBy && createdBy !== 'admin') {
          return createdBy === uname;
        }
        if (assigned && farm && farm === assigned) {
          return true;
        }
        return false;
      });
    }
    if (role === 'LOGISTICS_DRIVER') {
      const currentDriverName = (currentUser?.fullName || currentUser?.username || '').toLowerCase().trim();
      const currentUsername = (currentUser?.username || '').toLowerCase().trim();
      const rawEntity = (currentUser?.assignedEntity || currentUser?.assignedVehicle || '').toUpperCase().trim();
      const userAssignedPlate = rawEntity.replace(/^XE[^0-9A-Z]*/i, '').trim();

      return batches.filter((b) => {
        const batchTransport = b.transportJourney || b.transport_journey || {};
        const assignedDriver = (
          batchTransport.driver_name ||
          b.transport_driver_name ||
          b.driver_name ||
          ''
        ).toLowerCase().trim();
        const assignedDriverUsername = (
          batchTransport.driver_username ||
          b.driver_username ||
          ''
        ).toLowerCase().trim();
        const assignedPlate = (
          batchTransport.vehicle_plate ||
          b.transport_vehicle_plate ||
          b.vehicle_plate ||
          b.vehiclePlate ||
          ''
        ).toUpperCase().trim();

        const hasAssigned = Boolean(
          (assignedDriver && !assignedDriver.includes('chưa') && assignedDriver !== '') ||
          (assignedPlate && !assignedPlate.includes('CHƯA') && assignedPlate !== '')
        );

        if (!hasAssigned) {
          return false;
        }

        if (currentUsername && assignedDriverUsername && assignedDriverUsername === currentUsername) {
          return true;
        }
        if (currentDriverName && assignedDriver && (assignedDriver.includes(currentDriverName) || currentDriverName.includes(assignedDriver))) {
          return true;
        }
        if (userAssignedPlate && assignedPlate && (assignedPlate.includes(userAssignedPlate) || userAssignedPlate.includes(assignedPlate))) {
          return true;
        }

        return false;
      });
    }
    if (role === 'QC_INSPECTOR') {
      return batches.filter((b) =>
        [
          'DELIVERED',
          'ARRIVED_AT_STORE',
          'IN_TRANSIT',
          'QC_ACCEPTED',
          'QC_REJECTED',
          'ON_SHELF',
          'SOLD',
          'RECALL_PENDING_PRODUCER',
          'RECALLED',
        ].includes(String(b.status || '').toUpperCase())
      );
    }
    if (role === 'SHELF_OPERATOR') {
      return batches.filter((b) =>
        ['QC_ACCEPTED', 'ON_SHELF', 'SOLD', 'RECALLED', 'RECALL_PENDING_PRODUCER'].includes(
          String(b.status || '').toUpperCase()
        )
      );
    }
    if (role === 'CASHIER') {
      return batches.filter((b) =>
        ['ON_SHELF', 'SOLD', 'RECALLED', 'RECALL_PENDING_PRODUCER'].includes(
          String(b.status || '').toUpperCase()
        )
      );
    }
    return batches;
  }, [batches, currentUser]);

  useEffect(() => {

    if (selectedBatch) {
      const matched = accessibleBatches.find((b) => b.batch_code === selectedBatch.batch_code);
      if (!matched) {
        setSelectedBatch(null);
        try { localStorage.removeItem('smartchain_selected_batch_code'); } catch (e) { }
      } else if (matched !== selectedBatch) {
        setSelectedBatch(matched);
      }
      return;
    }

    if (!selectedBatch && accessibleBatches.length > 0 && !hasAutoRestoredRef.current && !userClearedBatchRef.current) {
      hasAutoRestoredRef.current = true;
      const running = accessibleBatches.find((b) => String(b.status || '').toUpperCase() === 'IN_TRANSIT');
      const isDriver = currentUser?.role === 'LOGISTICS_DRIVER';
      const isAdmin = currentUser?.role === 'ADMIN';

      try {
        const savedCode = localStorage.getItem('smartchain_selected_batch_code');
        if (savedCode) {
          const matched = accessibleBatches.find((b) => b.batch_code === savedCode);
          if (matched) {
            const st = String(matched.status || '').toUpperCase();
            if (!isDriver || ['IN_TRANSIT', 'READY_FOR_PICKUP', 'ASSIGNED_PENDING'].includes(st)) {
              setSelectedBatch(matched);
              return;
            }
          }
        }
      } catch (e) { }

      if (isDriver) {
        if (running) {
          setSelectedBatch(running);
          return;
        }
        const pending = accessibleBatches.find((b) =>
          ['READY_FOR_PICKUP', 'ASSIGNED_PENDING'].includes(String(b.status || '').toUpperCase())
        );
        if (pending) {
          setSelectedBatch(pending);
          return;
        }
        setSelectedBatch(null);
        return;
      }

      if (isAdmin && running) {
        setSelectedBatch(running);
        return;
      }
    }
  }, [accessibleBatches, currentUser]);

  const [profiles, setProfiles] = useState([]);
  const profilesRef = useRef([]);
  useEffect(() => {
    profilesRef.current = profiles;
  }, [profiles]);
  const foodCategories = React.useMemo(() => {
    if (!Array.isArray(profiles) || profiles.length === 0) return [];
    return profiles.map((p) => ({
      code: p.categoryCode,
      name: p.categoryName,
      temp: formatTempRangeVi(p.minTemp, p.maxTemp),
      gas: p.maxGas && Number(p.maxGas) > 0
        ? `${p.gasType || 'GAS'} ≤ ${p.maxGas} ppm`
        : (p.gasType || 'Không yêu cầu'),
      rule: `Độ ẩm ${p.minHumidity ?? 0}%–${p.maxHumidity ?? 100}% • HSD chuẩn ${p.shelfLifeDays ?? '—'} ngày`,
    }));
  }, [profiles]);
  const [telemetryList, setTelemetryList] = useState([]);
  const [latestTelemetry, setLatestTelemetry] = useState(null);
  const [relayState, setRelayState] = useState(false);
  const [fefoQueues, setFefoQueues] = useState([]);
  const [nosqlOverview, setNosqlOverview] = useState(null);
  const [systemAlert, setSystemAlert] = useState(null);
  const showTimedAlert = (alertObj, ms = 5000) => {
    if (alertTimerRef.current) {
      clearTimeout(alertTimerRef.current);
      alertTimerRef.current = null;
    }
    setSystemAlert(alertObj);
    if (alertObj && ms > 0) {
      alertTimerRef.current = setTimeout(() => {
        setSystemAlert(null);
        alertTimerRef.current = null;
      }, ms);
    }
  };
  const [wsConnected, setWsConnected] = useState(false);
  const [systemOnline, setSystemOnline] = useState(true);

  useEffect(() => {
    const onAuthExpired = () => {
      setCurrentUser(null);
      setJwtToken(null);
      setSelectedBatch(null);
      setSystemAlert({
        type: 'warning',
        message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại!',
      });
    };
    window.addEventListener('smartchain-auth-expired', onAuthExpired);
    return () => window.removeEventListener('smartchain-auth-expired', onAuthExpired);
  }, []);

  const [newBatchCode, setNewBatchCode] = useState('');
  const [newBatchCategory, setNewBatchCategory] = useState('VEG_FRUIT');
  const [newBatchName, setNewBatchName] = useState('');
  const [newBatchFarm, setNewBatchFarm] = useState('');
  const [newBatchWeight, setNewBatchWeight] = useState('');
  const [newBatchPrice, setNewBatchPrice] = useState('');
  const [newBatchVehicle, setNewBatchVehicle] = useState('');
  const [newBatchDestination, setNewBatchDestination] = useState('Co.opmart Huỳnh Tấn Phát (Quận 7)');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [newBatchPolyFields, setNewBatchPolyFields] = useState({
    brix: '',
    neemPpm: '',
    ph: '',
    tmaPpm: '',
    lacticAcidPct: '',
    coreTemp: '',
    cookingTemp: '',
  });

  const [generatedQrs, setGeneratedQrs] = useState(null);
  const [qrQuantity, setQrQuantity] = useState(12);
  const [qcAuditResult, setQcAuditResult] = useState(null);
  const [qcSignatureNote, setQcSignatureNote] = useState('');

  const [posSerialInput, setPosSerialInput] = useState('');
  const [posCheckoutResult, setPosCheckoutResult] = useState(null);
  const [scannerActive, setScannerActive] = useState(false);

  const [recallReason, setRecallReason] = useState('');
  const [recallResult, setRecallResult] = useState(null);

  const [blockchainVerification, setBlockchainVerification] = useState(null);

  useEffect(() => {
    if (currentUser) {
      refreshCoreData();
    }
  }, [currentUser, jwtToken]);

  const refreshCoreData = async () => {
    try {
      const callerRole = String(currentUser?.role || '').toUpperCase();
      const canReadFefo = ['ADMIN', 'SHELF_OPERATOR', 'CASHIER', 'QC_INSPECTOR'].includes(callerRole);
      const canReadNoSql = callerRole === 'ADMIN';

      const [batchRes, profRes, fefoRes, nosqlRes] = await Promise.allSettled([
        fetchAllBatches(),
        fetchStorageProfiles(),
        canReadFefo ? fetchFefoQueues() : Promise.resolve([]),
        canReadNoSql ? fetchNoSqlOverview() : Promise.resolve(null),
      ]);

      if (batchRes.status === 'fulfilled' && Array.isArray(batchRes.value)) {
        setBatches(batchRes.value);
      } else if (batchRes.status === 'rejected') {
        console.warn('Lần gọi fetchAllBatches đầu tiên gặp lỗi, đang thử lại...');
        try {
          const directBatches = await fetchAllBatches();
          if (Array.isArray(directBatches)) setBatches(directBatches);
        } catch (e) {
          console.error('Không thể tải danh sách lô hàng:', e);
        }
      }
      if (profRes.status === 'fulfilled') setProfiles(profRes.value);
      if (fefoRes.status === 'fulfilled') setFefoQueues(fefoRes.value);
      if (nosqlRes.status === 'fulfilled') setNosqlOverview(nosqlRes.value);
      setSystemOnline(batchRes.status === 'fulfilled' || profRes.status === 'fulfilled');
    } catch (err) {
      setSystemOnline(false);
      console.error('Error refreshing core data:', err);
    }
  };
  refreshCoreDataRef.current = refreshCoreData;

  useEffect(() => {
    const onEscMobileNav = (e) => {
      if (e.key === 'Escape') setMobileNavOpen(false);
    };
    if (mobileNavOpen) {
      window.addEventListener('keydown', onEscMobileNav);
      return () => window.removeEventListener('keydown', onEscMobileNav);
    }
  }, [mobileNavOpen]);

  useEffect(() => {
    selectedBatchRef.current = selectedBatch;
    if (selectedBatch?.batch_code) {
      try {
        localStorage.setItem('smartchain_selected_batch_code', selectedBatch.batch_code);
      } catch (e) { }
    } else {
      try {
        localStorage.removeItem('smartchain_selected_batch_code');
      } catch (e) { }
    }
    if (!selectedBatch?.batch_code) {
      prevBatchCodeRef.current = null;
      setTelemetryList([]);
      setLatestTelemetry(null);
      setBlockchainVerification(null);
      setQcAuditResult(null);
      setGeneratedQrs(null);
      setRecallResult(null);
      setPosCheckoutResult(null);
      return;
    }
    let cancelled = false;
    const activeBatchCode = selectedBatch.batch_code;
    const batchChanged = prevBatchCodeRef.current !== activeBatchCode;
    prevBatchCodeRef.current = activeBatchCode;
    if (batchChanged) {
      setQcAuditResult(null);
      setGeneratedQrs(null);
      setRecallResult(null);
      setPosCheckoutResult(null);
    }

    const pullTelemetrySnapshot = () => {
      fetchTelemetryByBatch(activeBatchCode)
        .then((data) => {
          if (cancelled || !Array.isArray(data)) return;
          if (data.length === 0) {
            setTelemetryList([]);
            setLatestTelemetry(null);
            return;
          }
          setTelemetryList((prev) => {
            const normTarget = String(activeBatchCode).trim().toUpperCase();
            const existingForBatch = (prev || []).filter(
              (item) => String(item?.batch_code || item?.batchCode || '').trim().toUpperCase() === normTarget
            );
            const merged = [...data, ...existingForBatch];
            const seen = new Set();
            const deduped = [];
            for (const item of merged) {
              const key = `${item?.recorded_at || item?.timestamp || ''}|${item?.temperature ?? ''}|${item?.gas_ppm ?? item?.gasPpm ?? ''}`;
              if (!seen.has(key)) {
                seen.add(key);
                deduped.push(item);
              }
            }
            deduped.sort((a, b) => {
              const ta = new Date(a?.recorded_at || a?.timestamp || 0).getTime() || 0;
              const tb = new Date(b?.recorded_at || b?.timestamp || 0).getTime() || 0;
              return tb - ta;
            });
            return deduped.slice(0, 2000);
          });
          if (data.length > 0) {
            const sortedNewest = [...data].sort((a, b) => {
              const ta = new Date(a?.recorded_at || a?.timestamp || 0).getTime() || 0;
              const tb = new Date(b?.recorded_at || b?.timestamp || 0).getTime() || 0;
              return tb - ta;
            });
            setLatestTelemetry(sortedNewest[0]);
            const snapRelay = sortedNewest[0].relay_state ?? sortedNewest[0].relay_cooling ?? sortedNewest[0].relayCooling;
            if (snapRelay !== undefined) {
              setRelayState(Boolean(snapRelay));
            }
          }
        })
        .catch((err) => console.warn('Telemetry fetch error:', err.message));
    };

    pullTelemetrySnapshot();

    const activeStatus = String(selectedBatch?.status || '').trim().toUpperCase();
    const tjPoll = selectedBatch?.transportJourney || selectedBatch?.transport_journey || {};
    const isChamberLoadingPolling =
      (activeStatus === 'READY_FOR_PICKUP' || activeStatus === 'ASSIGNED_PENDING') &&
      Boolean(tjPoll.door_open || tjPoll.loading_confirmed);
    const telemetryPollTimer =
      activeStatus === 'IN_TRANSIT' || isChamberLoadingPolling ? setInterval(pullTelemetrySnapshot, 2500) : null;

    verifyBlockchainIntegrity(selectedBatch.batch_code)
      .then((data) => {
        if (!cancelled) setBlockchainVerification(data);
      })
      .catch((err) => console.warn('Blockchain verify error:', err.message));

    const callerRoleForAudit = String(currentUser?.role || '').toUpperCase();
    if (['ADMIN', 'QC_INSPECTOR'].includes(callerRoleForAudit)) {
      runQcAudit(selectedBatch.batch_code)
        .then((data) => {
          if (!cancelled) setQcAuditResult(data);
        })
        .catch((err) => console.warn('Auto QC audit fetch error:', err.message));
    }
    return () => {
      cancelled = true;
      if (telemetryPollTimer) {
        clearInterval(telemetryPollTimer);
      }
    };
  }, [selectedBatch?.batch_code, selectedBatch?.status]);

  useEffect(() => {
    if (!jwtToken || !currentUser || currentUser.role === 'CONSUMER') {
      setWsConnected(false);
      return;
    }

    let stompClient = null;
    let activeSocket = null;
    let reconnectTimer = null;
    let isUnmounted = false;

    const scheduleReconnect = () => {
      if (isUnmounted || reconnectTimer) return;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (!isUnmounted) {
          connectStomp();
        }
      }, 3000);
    };

    const connectStomp = () => {
      if (isUnmounted) return;
      let handledDisconnect = false;
      const onDisconnectOnce = () => {
        if (handledDisconnect) return;
        handledDisconnect = true;
        setWsConnected(false);
        scheduleReconnect();
      };
      try {
        const socket = new SockJS(resolveWebSocketUrl());
        activeSocket = socket;
        socket.onclose = () => {
          onDisconnectOnce();
        };
        const client = Stomp.over(socket);
        client.debug = () => { };
        client.heartbeat.outgoing = 10000;
        client.heartbeat.incoming = 10000;
        stompClient = client;

        client.connect(
          { Authorization: `Bearer ${jwtToken}` },
          () => {
            if (isUnmounted) {
              try { client.disconnect(); } catch (e) { }
              try { socket.close(); } catch (e) { }
              return;
            }
            setWsConnected(true);
            setSystemOnline(true);
            client.subscribe('/topic/telemetry', (message) => {
              try {
                const body = JSON.parse(message.body);
                const incomingBatch = body.batch_code || body.batchCode;

                const currentCode = selectedBatchRef.current?.batch_code;
                if (
                  !currentCode ||
                  !incomingBatch ||
                  String(incomingBatch).trim().toUpperCase() !== String(currentCode).trim().toUpperCase()
                ) {
                  return;
                }

                setLatestTelemetry(body);
                setTelemetryList((prev) => {
                  const bodyKey = `${body?.recorded_at || body?.timestamp || ''}|${body?.temperature ?? ''}|${body?.gas_ppm ?? body?.gasPpm ?? ''}`;
                  const normTarget = String(currentCode).trim().toUpperCase();
                  const sameBatchOnly = (prev || []).filter(
                    (item) =>
                      String(item?.batch_code || item?.batchCode || '').trim().toUpperCase() === normTarget &&
                      `${item?.recorded_at || item?.timestamp || ''}|${item?.temperature ?? ''}|${item?.gas_ppm ?? item?.gasPpm ?? ''}` !== bodyKey
                  );
                  const next = [body, ...sameBatchOnly];
                  next.sort((a, b) => {
                    const ta = new Date(a?.recorded_at || a?.timestamp || 0).getTime() || 0;
                    const tb = new Date(b?.recorded_at || b?.timestamp || 0).getTime() || 0;
                    return tb - ta;
                  });
                  return next.slice(0, 2000);
                });
                const rState = body.relay_state ?? body.relay_cooling ?? body.relayCooling;
                if (rState !== undefined) {
                  setRelayState(Boolean(rState));
                }

                const isBreached = Boolean(body.is_breached || (body.alert_status && body.alert_status !== 'NORMAL'));
                const alt = String(body.alert_status || '').toUpperCase();
                const gasVal = body.gas_ppm ?? body.gas_value ?? body.gasPpm ?? null;
                const tempVal = body.temperature ?? body.temp ?? null;
                const humVal = body.humidity ?? body.hum ?? null;
                const incomingCat = String(body.category_code || body.category || selectedBatchRef.current?.category || '').toUpperCase();
                const dynamicProf = (profilesRef.current || []).find(
                  (p) => String(p.categoryCode || p.category_code || '').toUpperCase() === incomingCat
                );
                const gasType = body.gas_type || dynamicProf?.gasType || 'NONE';
                const minT = dynamicProf?.minTemp != null ? Number(dynamicProf.minTemp) : null;
                const maxT = dynamicProf?.maxTemp != null ? Number(dynamicProf.maxTemp) : null;
                const maxG = dynamicProf?.maxGas != null ? Number(dynamicProf.maxGas) : null;
                const batch = body.batch_code || selectedBatchRef.current?.batch_code || 'Lô hàng';
                const normPlateStr = (s) => String(s || '').replace(/^Xe[^0-9A-Z]*/i, '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
                const isAlertRelevant = (() => {
                  const u = currentUserRef.current;
                  if (!u) return false;
                  const role = String(u.role || '').toUpperCase();
                  if (!['ADMIN', 'LOGISTICS_DRIVER', 'QC_INSPECTOR'].includes(role)) return false;
                  if (role === 'ADMIN' || role === 'QC_INSPECTOR') return true;
                  const matched = (batchesRef.current || []).find((x) => x.batch_code === batch);
                  const targetPlate = normPlateStr(body.vehiclePlate || body.vehicle_id || matched?.transport_journey?.vehicle_plate || matched?.transportJourney?.vehicle_plate);
                  const targetDrv = String(body.driverName || body.driver_name || matched?.transport_journey?.driver_name || matched?.transportJourney?.driver_name || '').trim().toLowerCase();
                  const myPlate = normPlateStr(u.assignedEntity);
                  const myUser = String(u.username || '').trim().toLowerCase();
                  const myFull = String(u.fullName || '').trim().toLowerCase();
                  const plateMatch = Boolean(myPlate && targetPlate && (targetPlate.includes(myPlate) || myPlate.includes(targetPlate)));
                  const nameMatch = Boolean(targetDrv && ((myFull && targetDrv.includes(myFull)) || (myUser && targetDrv.includes(myUser))));
                  return plateMatch || nameMatch;
                })();

                if (isBreached) {
                  if (!isAlertRelevant) return;
                  let alertMsg = '';
                  if (alt.includes('SPOILAGE_GAS') || alt.includes('GAS') || (!alt.includes('TEMP') && !alt.includes('CHILLING') && maxG != null && maxG > 0 && gasVal != null && gasVal > maxG)) {
                    alertMsg = `CẢNH BÁO KHÍ SINH HỌC: ${batch} phát hiện khí ${gasType} (${gasVal ?? '--'} ppm) vượt ngưỡng ${maxG != null ? `${maxG} ppm` : 'an toàn'}!`;
                  } else if (alt.includes('HUMIDITY')) {
                    alertMsg = `CẢNH BÁO ĐỘ ẨM: ${batch} độ ẩm (${humVal ?? '--'}%) nằm ngoài dải quy chuẩn!`;
                  } else if (alt.includes('DOOR') || body.door_open) {
                    alertMsg = `CẢNH BÁO MỞ CỬA: Thùng xe ${body.vehicle_id || 'lạnh'} chở lô ${batch} bị mở cửa bất thường!`;
                  } else if (alt.includes('CHILLING') || (incomingCat === 'VEG_FRUIT' && minT != null && tempVal != null && tempVal < minT)) {
                    alertMsg = `CẢNH BÁO TỔN THƯƠNG LẠNH: ${batch} nhiệt độ ${tempVal ?? '--'}°C thấp hơn ${minT != null ? `ngưỡng tối thiểu ${minT}°C` : 'ngưỡng tối thiểu'}!`;
                  } else if (alt.includes('DEFROST') || (incomingCat === 'DEEP_FROZEN' && maxT != null && tempVal != null && tempVal > maxT)) {
                    alertMsg = `CẢNH BÁO NGUY CƠ RÃ ĐÔNG: ${batch} nhiệt độ ${tempVal ?? '--'}°C vượt ${maxT != null ? `ngưỡng đông sâu ${maxT}°C` : 'ngưỡng đông sâu'}!`;
                  } else {
                    alertMsg = `CẢNH BÁO VI PHẠM NHIỆT ĐỘ: ${batch} nhiệt độ ${tempVal ?? '--'}°C vượt ngưỡng an toàn (${minT != null && maxT != null ? formatTempRangeVi(minT, maxT) : `${minT ?? '--'}°C đến ${maxT ?? '--'}°C`})!`;
                  }
                  showTimedAlert({ type: 'danger', message: alertMsg }, 0);
                  const breachNotifId = `ws:breach:${batch}:${Math.floor(Date.now() / 15000)}`;
                  setWsNotifications((prev) => {
                    if (prev.some((n) => n.id === breachNotifId)) return prev;
                    const uRole = String(currentUserRef.current?.role || '').toUpperCase();
                    return [
                      {
                        id: breachNotifId,
                        subject: `CẢNH BÁO VI KHÍ HẬU • ${batch}`,
                        message: alertMsg,
                        categoryLabel: 'IoT Telemetry',
                        tone: 'danger',
                        batchCode: batch,
                        targetTab: uRole === 'QC_INSPECTOR' ? 'qc' : 'iot',
                        actionLabel: 'Giám sát xe lạnh',
                        timestamp: body.timestamp || new Date().toISOString(),
                      },
                      ...prev,
                    ].slice(0, 20);
                  });
                } else if (isAlertRelevant) {
                  setSystemAlert((prev) => {
                    const wasDanger = prev && (typeof prev === 'string' ? prev.includes('CẢNH BÁO') : prev.type === 'danger');
                    if (wasDanger) {
                      if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
                      alertTimerRef.current = setTimeout(() => {
                        setSystemAlert(null);
                        alertTimerRef.current = null;
                      }, 5000);
                      return {
                        type: 'success',
                        message: `TRẠNG THÁI AN TOÀN: ${batch} vi khí hậu đã trở về vị trí cân bằng đạt chuẩn (${tempVal ?? '--'}°C${gasType && gasType !== 'NONE' && gasVal != null ? `, ${gasVal} ppm ${gasType}` : ''})!`,
                      };
                    }
                    return prev;
                  });
                }
              } catch (e) {
                console.error('STOMP parse error:', e);
              }
            });

            client.subscribe('/topic/batch-status', (message) => {
              try {
                const body = JSON.parse(message.body);
                if (body.batchCode) {
                  if (body.status === 'READY_FOR_PICKUP' || body.event === 'DRIVER_RESET' || body.status === 'CREATED') {
                    localStorage.removeItem(`trip_start_${body.batchCode}`);
                  }
                  if (body.event === 'DRIVER_RESET' && selectedBatchRef.current?.batch_code === body.batchCode) {
                    setTelemetryList([]);
                    setLatestTelemetry(null);
                  }

                  refreshCoreDataRef.current?.();

                  window.dispatchEvent(new CustomEvent('batch-status-changed', { detail: body }));

                  const normPlate = (s) => String(s || '').replace(/^Xe[^0-9A-Z]*/i, '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
                  const isRelevantToUser = (allowedRoles) => {
                    const u = currentUserRef.current;
                    if (!u) return false;
                    const role = String(u.role || '').toUpperCase();
                    if (role === 'CONSUMER') return false;
                    if (Array.isArray(allowedRoles) && !allowedRoles.includes(role)) return false;
                    if (role === 'ADMIN') return true;
                    const matchedBatch = (batchesRef.current || []).find((x) => x.batch_code === body.batchCode);
                    if (role === 'PRODUCER') {
                      if (!matchedBatch) return false;
                      const creator = String(matchedBatch.created_by || '').trim().toLowerCase();
                      const farm = String(matchedBatch.farm_name || '').trim().toLowerCase();
                      const uname = String(u.username || '').trim().toLowerCase();
                      const ent = String(u.assignedEntity || '').trim().toLowerCase();
                      const full = String(u.fullName || '').trim().toLowerCase();
                      return (creator && creator === uname)
                        || (ent && farm && (farm.includes(ent) || ent.includes(farm)))
                        || (full && farm && farm.includes(full));
                    }
                    if (role === 'LOGISTICS_DRIVER') {
                      const targetPlate = normPlate(body.vehiclePlate || body.vehicle_id || matchedBatch?.transport_journey?.vehicle_plate || matchedBatch?.transportJourney?.vehicle_plate);
                      const targetDrv = String(body.driverName || body.driver_name || matchedBatch?.transport_journey?.driver_name || matchedBatch?.transportJourney?.driver_name || '').trim().toLowerCase();
                      const myPlate = normPlate(u.assignedEntity);
                      const myUser = String(u.username || '').trim().toLowerCase();
                      const myFull = String(u.fullName || '').trim().toLowerCase();
                      const plateMatches = Boolean(myPlate && targetPlate && (targetPlate.includes(myPlate) || myPlate.includes(targetPlate)));
                      const nameMatches = Boolean(targetDrv && ((myFull && targetDrv.includes(myFull)) || (myUser && targetDrv.includes(myUser))));
                      return plateMatches || nameMatches;
                    }
                    return true;
                  };

                  const showBannerIfRelevant = (allowedRoles, alertObj, autoHideMs = 6000) => {
                    if (!isRelevantToUser(allowedRoles)) return;
                    showTimedAlert(alertObj, autoHideMs);
                  };

                  const pushWsNotif = (cfg) => {
                    const u = currentUserRef.current;
                    if (!isRelevantToUser(cfg.roles)) return;
                    const role = String(u.role || '').toUpperCase();
                    const allowed = ROLE_ALLOWED_TABS[role] || ['overview'];
                    const targetTab = allowed.includes(cfg.targetTab) ? cfg.targetTab : allowed[0];
                    const nId = `ws:${body.event}:${body.batchCode}:${Math.floor(Date.now() / 5000)}`;
                    setWsNotifications((prev) => {
                      if (prev.some((n) => n.id === nId)) return prev;
                      return [
                        {
                          id: nId,
                          batchCode: body.batchCode,
                          subject: cfg.subject,
                          message: cfg.message,
                          categoryLabel: cfg.categoryLabel,
                          tone: cfg.tone,
                          targetTab,
                          actionLabel: cfg.actionLabel,
                          timestamp: body.timestamp || new Date().toISOString(),
                        },
                        ...prev,
                      ].slice(0, 20);
                    });
                  };

                  if (body.event === 'DRIVER_DEPARTED') {
                    showBannerIfRelevant(['ADMIN', 'LOGISTICS_DRIVER', 'QC_INSPECTOR'], {
                      type: 'success',
                      message: `XE LẠNH ĐÃ KHỞI HÀNH: Tài xế ${body.driverName || ''} (${body.vehiclePlate || ''}) đã bắt đầu vận chuyển lô ${body.batchCode}. Dữ liệu chuỗi lạnh đang cập nhật!`,
                    });
                    pushWsNotif({
                      roles: ['ADMIN', 'QC_INSPECTOR'],
                      subject: `XUẤT BẾN VẬN TẢI • ${body.batchCode}`,
                      message: `Tài xế ${body.driverName || ''} (${body.vehiclePlate || ''}) đã bắt đầu vận chuyển lô ${body.batchCode}.`,
                      categoryLabel: 'Vận tải lạnh',
                      tone: 'logistics',
                      targetTab: 'iot',
                      actionLabel: 'Theo dõi hành trình',
                    });
                  } else if (body.event === 'DRIVER_ARRIVED') {
                    showBannerIfRelevant(['ADMIN', 'LOGISTICS_DRIVER', 'QC_INSPECTOR', 'PRODUCER'], {
                      type: 'success',
                      message: `XE LẠNH ĐÃ CẬP BẾN: Lô ${body.batchCode} đã hoàn thành chuyến xe đến ${body.supermarket || 'Siêu thị'} an toàn!`,
                    });
                    pushWsNotif({
                      roles: ['ADMIN', 'QC_INSPECTOR', 'PRODUCER'],
                      subject: `CẬP BẾN KHO KCS • ${body.batchCode}`,
                      message: `Lô ${body.batchCode} đã cập bến ${body.supermarket || 'Siêu thị'} và sẵn sàng kiểm định KCS.`,
                      categoryLabel: 'Kiểm định KCS',
                      tone: 'qc',
                      targetTab: 'qc',
                      actionLabel: 'Kiểm định KCS',
                    });
                  } else if (body.event === 'DRIVER_RESET') {
                    showBannerIfRelevant(['ADMIN', 'LOGISTICS_DRIVER'], {
                      type: 'success',
                      message: `ĐÃ ĐẶT LẠI TRẠNG THÁI: Lô ${body.batchCode} đã trở về trạng thái Chờ khởi hành và xóa sạch biểu đồ nhiệt độ!`,
                    });
                  } else if (body.event === 'DRIVER_RESUMED') {
                    showBannerIfRelevant(['ADMIN', 'LOGISTICS_DRIVER'], {
                      type: 'success',
                      message: `TIẾP TỤC HÀNH TRÌNH: Lô ${body.batchCode} đã đóng cửa an toàn và tiếp tục di chuyển!`,
                    });
                  } else if (body.event === 'BATCH_ASSIGNED') {
                    showBannerIfRelevant(['ADMIN', 'LOGISTICS_DRIVER'], {
                      type: 'success',
                      message: `ĐIỀU PHỐI LÔ HÀNG: Admin đã phân công lô ${body.batchCode} cho tài xế ${body.driverName} (${body.vehiclePlate}). Đang chờ tài xế xác nhận!`,
                    });
                    pushWsNotif({
                      roles: ['ADMIN', 'LOGISTICS_DRIVER'],
                      subject: `PHÂN CÔNG VẬN TẢI • ${body.batchCode}`,
                      message: `Lô ${body.batchCode} vừa được phân công cho tài xế ${body.driverName || ''} (${body.vehiclePlate || ''}).`,
                      categoryLabel: 'Điều phối xe',
                      tone: 'logistics',
                      targetTab: 'iot',
                      actionLabel: 'Xem & Nhận lô',
                    });
                  } else if (body.event === 'BATCH_REVOKED') {
                    showBannerIfRelevant(['ADMIN', 'LOGISTICS_DRIVER'], {
                      type: 'warning',
                      message: `THU HỒI ĐIỀU PHỐI: Lô ${body.batchCode} đã được hủy phân công và đưa về kho chờ điều phối lại.`,
                    });
                    pushWsNotif({
                      roles: ['ADMIN', 'LOGISTICS_DRIVER'],
                      subject: `THU HỒI PHÂN CÔNG • ${body.batchCode}`,
                      message: `Phân công vận chuyển lô ${body.batchCode} đã được Admin thu hồi.`,
                      categoryLabel: 'Điều phối xe',
                      tone: 'warning',
                      targetTab: 'iot',
                      actionLabel: 'Xem điều phối',
                    });
                  } else if (body.event === 'DRIVER_ACCEPTED_BATCH') {
                    showBannerIfRelevant(['ADMIN', 'LOGISTICS_DRIVER'], {
                      type: 'success',
                      message: `TÀI XẾ ĐÃ NHẬN LÔ: Tài xế ${body.driverName} (${body.vehiclePlate}) đã xác nhận nhận lô ${body.batchCode} vào hàng đợi vận chuyển!`,
                    });
                    pushWsNotif({
                      roles: ['ADMIN'],
                      subject: `TÀI XẾ ĐÃ NHẬN LÔ • ${body.batchCode}`,
                      message: `Tài xế ${body.driverName || ''} (${body.vehiclePlate || ''}) đã nhận lô ${body.batchCode}.`,
                      categoryLabel: 'Vận tải lạnh',
                      tone: 'success',
                      targetTab: 'iot',
                      actionLabel: 'Xem trạng thái xe',
                    });
                  } else if (body.event === 'DRIVER_REJECTED_BATCH') {
                    showBannerIfRelevant(['ADMIN', 'LOGISTICS_DRIVER'], {
                      type: 'warning',
                      message: `TÀI XẾ TỪ CHỐI LÔ: Tài xế ${body.driverName} đã từ chối nhận lô ${body.batchCode}${body.reason ? ` (${body.reason})` : ''}. Vui lòng phân công tài xế khác!`,
                    });
                    pushWsNotif({
                      roles: ['ADMIN'],
                      subject: `TÀI XẾ TỪ CHỐI LÔ • ${body.batchCode}`,
                      message: `Tài xế ${body.driverName || ''} đã từ chối nhận lô ${body.batchCode}. Cần điều phối lại xe khác.`,
                      categoryLabel: 'Điều phối xe',
                      tone: 'warning',
                      targetTab: 'iot',
                      actionLabel: 'Phân công lại',
                    });
                  } else if (body.event === 'DOOR_OPEN_REQUESTED') {
                    showBannerIfRelevant(['ADMIN', 'LOGISTICS_DRIVER'], {
                      type: 'warning',
                      message: `YÊU CẦU MỞ CỬA KHẨN CẤP: Tài xế ${body.driverName} (${body.vehiclePlate}) xin phép mở cửa thùng xe lô ${body.batchCode} trên đường — Lý do: "${body.reason}"`,
                    });
                    pushWsNotif({
                      roles: ['ADMIN'],
                      subject: `XIN LỆNH MỞ CỬA • ${body.batchCode}`,
                      message: `Tài xế ${body.driverName || ''} (${body.vehiclePlate || ''}) xin mở cửa thùng xe: "${body.reason || 'Kiểm tra hàng'}"`,
                      categoryLabel: 'Phê duyệt khẩn cấp',
                      tone: 'warning',
                      targetTab: 'iot',
                      actionLabel: 'Phê duyệt / Từ chối',
                    });
                  } else if (body.event === 'DOOR_OPEN_APPROVED') {
                    showBannerIfRelevant(['ADMIN', 'LOGISTICS_DRIVER'], {
                      type: 'success',
                      message: `ĐÃ PHÊ DUYỆT MỞ CỬA: Admin đã cấp phép mở cửa khẩn cấp cho xe ${body.vehiclePlate} (Lô ${body.batchCode})!`,
                    });
                    pushWsNotif({
                      roles: ['LOGISTICS_DRIVER', 'ADMIN'],
                      subject: `LỆNH MỞ CỬA ĐƯỢC DUYỆT • ${body.batchCode}`,
                      message: `Admin đã phê duyệt cho phép mở cửa thùng xe ${body.vehiclePlate || ''} kiểm tra lô ${body.batchCode}.`,
                      categoryLabel: 'Lệnh điều hành',
                      tone: 'success',
                      targetTab: 'iot',
                      actionLabel: 'Mở màn hình xe',
                    });
                  } else if (body.event === 'DOOR_OPEN_REJECTED') {
                    showBannerIfRelevant(['ADMIN', 'LOGISTICS_DRIVER'], {
                      type: 'danger',
                      message: `TỪ CHỐI MỞ CỬA: Admin không cho phép mở cửa thùng xe lô ${body.batchCode} khi chưa tới điểm đích!`,
                    });
                    pushWsNotif({
                      roles: ['LOGISTICS_DRIVER', 'ADMIN'],
                      subject: `TỪ CHỐI MỞ CỬA • ${body.batchCode}`,
                      message: `Admin đã từ chối yêu cầu mở cửa thùng xe lô ${body.batchCode} giữa đường.`,
                      categoryLabel: 'Lệnh điều hành',
                      tone: 'danger',
                      targetTab: 'iot',
                      actionLabel: 'Xem chi tiết',
                    });
                  } else if (body.event === 'UNAUTHORIZED_DOOR_OPEN') {
                    showBannerIfRelevant(['ADMIN', 'QC_INSPECTOR', 'LOGISTICS_DRIVER'], {
                      type: 'danger',
                      message: body.message || `CẢNH BÁO AN NINH NGHIÊM TRỌNG: Tài xế ${body.driverName} (${body.vehiclePlate}) đã tự ý mở cửa thùng xe lô ${body.batchCode} khi chưa tới điểm giao và chưa có lệnh Admin!`,
                    }, 0);
                    pushWsNotif({
                      roles: ['ADMIN', 'QC_INSPECTOR', 'LOGISTICS_DRIVER'],
                      subject: `VI PHẠM NIÊM PHONG CỬA • ${body.batchCode}`,
                      message: `Xe ${body.vehiclePlate || ''} tự ý mở cửa thùng xe lô ${body.batchCode} khi chưa có lệnh phê duyệt!`,
                      categoryLabel: 'An ninh chuỗi lạnh',
                      tone: 'danger',
                      targetTab: 'iot',
                      actionLabel: 'Kiểm tra vi phạm',
                    });
                  } else if (body.event === 'DOOR_OPENED_AT_DESTINATION') {
                    showBannerIfRelevant(['ADMIN', 'LOGISTICS_DRIVER'], {
                      type: 'success',
                      message: `ĐÃ MỞ CỬA TẠI ĐIỂM GIAO: Xe ${body.vehiclePlate} đã mở cửa thùng xe tại điểm đích để bốc dỡ lô ${body.batchCode}.`,
                    });
                  } else if (body.event === 'DOOR_OPENED_FOR_LOADING') {
                    showBannerIfRelevant(['ADMIN', 'LOGISTICS_DRIVER'], {
                      type: 'success',
                      message: `MỞ CỬA NHẬN HÀNG: Tài xế ${body.driverName || ''} (${body.vehiclePlate || ''}) đã mở cửa thùng xe tại kho xuất phát để xếp lô ${body.batchCode} lên xe.`,
                    });
                  } else if (body.event === 'LOADING_CONFIRMED_DOOR_CLOSED') {
                    showBannerIfRelevant(['ADMIN', 'LOGISTICS_DRIVER'], {
                      type: 'success',
                      message: `ĐÃ XÁC NHẬN VẬN CHUYỂN & ĐÓNG CỬA: Lô ${body.batchCode} đã được bốc xếp lên xe ${body.vehiclePlate || ''} và khóa niêm phong cửa thùng xe. Sẵn sàng khởi hành!`,
                    });
                  } else if (body.event === 'DOOR_CLOSED') {
                    showBannerIfRelevant(['ADMIN', 'LOGISTICS_DRIVER'], {
                      type: 'success',
                      message: body.message || `ĐÃ ĐÓNG CỬA THÙNG XE: Cửa thùng xe ${body.vehiclePlate || ''} (Lô ${body.batchCode}) đã được đóng kín và khóa an toàn.`,
                    });
                  } else if (body.event === 'QC_APPROVED') {
                    showBannerIfRelevant(['ADMIN', 'QC_INSPECTOR', 'SHELF_OPERATOR', 'PRODUCER'], {
                      type: 'success',
                      message: `KIỂM ĐỊNH KCS ĐẠT: Lô hàng ${body.batchCode} đã được KCS nghiệm thu đạt chuẩn! Sẵn sàng đưa lên quầy kệ bán hàng.`,
                    });
                    pushWsNotif({
                      roles: ['ADMIN', 'SHELF_OPERATOR', 'PRODUCER'],
                      subject: `NGHIỆM THU ĐẠT KCS • ${body.batchCode}`,
                      message: `Lô ${body.batchCode} đã được KCS ký duyệt đạt chuẩn và sẵn sàng xếp lên quầy kệ FEFO.`,
                      categoryLabel: 'Quầy kệ FEFO',
                      tone: 'shelf',
                      targetTab: 'shelf',
                      actionLabel: 'Xếp lên kệ',
                    });
                  } else if (body.event === 'QC_REJECTED' || body.event === 'QC_REJECTED_RECALL_SENT') {
                    showBannerIfRelevant(['ADMIN', 'QC_INSPECTOR', 'PRODUCER', 'SHELF_OPERATOR'], {
                      type: 'danger',
                      message: `KIỂM ĐỊNH KCS TỪ CHỐI: Lô hàng ${body.batchCode} không đạt chuẩn chất lượng và đã chuyển thu hồi!`,
                    }, 0);
                    pushWsNotif({
                      roles: ['ADMIN', 'PRODUCER', 'SHELF_OPERATOR', 'QC_INSPECTOR'],
                      subject: `YÊU CẦU THU HỒI TỪ KCS • ${body.batchCode}`,
                      message: `KCS đã từ chối nhận lô ${body.batchCode} và phát lệnh thu hồi về nông trại.`,
                      categoryLabel: 'Thu hồi chất lượng',
                      tone: 'danger',
                      targetTab: 'batches',
                      actionLabel: 'Xem & Xử lý',
                    });
                  } else if (body.event === 'BATCH_SOLD_OUT') {
                    showBannerIfRelevant(['ADMIN', 'CASHIER', 'SHELF_OPERATOR', 'PRODUCER'], {
                      type: 'success',
                      message: `LÔ HÀNG ĐÃ BÁN HẾT: Toàn bộ tem bán lẻ của lô ${body.batchCode} đã hoàn tất giao dịch POS!`,
                    });
                    pushWsNotif({
                      roles: ['ADMIN', 'PRODUCER', 'SHELF_OPERATOR'],
                      subject: `BÁN HẾT LÔ HÀNG • ${body.batchCode}`,
                      message: `Toàn bộ tem bán lẻ của lô ${body.batchCode} đã được thanh toán hết tại quầy POS.`,
                      categoryLabel: 'Doanh thu POS',
                      tone: 'success',
                      targetTab: 'batches',
                      actionLabel: 'Xem doanh thu',
                    });
                  } else if (body.event === 'SHELF_STOCKED') {
                    showBannerIfRelevant(['ADMIN', 'SHELF_OPERATOR', 'CASHIER', 'PRODUCER'], {
                      type: 'success',
                      message: `ĐÃ LÊN KỆ THÔNG MINH: Lô hàng ${body.batchCode} đã được xếp vào "${body.shelfName || 'Kệ FEFO'}" và mở bán!`,
                    });
                    pushWsNotif({
                      roles: ['ADMIN', 'CASHIER', 'PRODUCER'],
                      subject: `MỞ BÁN TRÊN KỆ • ${body.batchCode}`,
                      message: `Lô ${body.batchCode} đã được xếp vào ${body.shelfName || 'Quầy kệ FEFO'} và sẵn sàng thanh toán POS.`,
                      categoryLabel: 'Quầy thu ngân POS',
                      tone: 'shelf',
                      targetTab: 'shelf',
                      actionLabel: 'Mở quầy POS',
                    });
                  } else if (body.event === 'POS_ITEM_SOLD') {
                    showBannerIfRelevant(['ADMIN', 'CASHIER', 'SHELF_OPERATOR', 'PRODUCER'], {
                      type: 'success',
                      message: `THANH TOÁN THÀNH CÔNG: Tem QR ${body.serialCode} của lô ${body.batchCode} đã được bán và hủy niêm phong hợp lệ!`,
                    });
                  } else if (body.event === 'EMERGENCY_RECALL') {
                    showBannerIfRelevant(['ADMIN', 'PRODUCER', 'QC_INSPECTOR', 'SHELF_OPERATOR', 'CASHIER', 'LOGISTICS_DRIVER'], {
                      type: 'danger',
                      message: `BÁO ĐỘNG THU HỒI KHẨN CẤP: Lô hàng ${body.batchCode} đã bị kích hoạt lệnh thu hồi trên toàn hệ thống!${body.reason ? ` (${body.reason})` : ''}`,
                    }, 0);
                    pushWsNotif({
                      roles: ['ADMIN', 'PRODUCER', 'QC_INSPECTOR', 'SHELF_OPERATOR', 'CASHIER', 'LOGISTICS_DRIVER'],
                      subject: `THU HỒI KHẨN CẤP • ${body.batchCode}`,
                      message: `Lô ${body.batchCode} đã bị phong tỏa thu hồi toàn hệ thống (${body.reason || 'An toàn thực phẩm'}).`,
                      categoryLabel: 'Thu hồi khẩn cấp',
                      tone: 'danger',
                      targetTab: 'trace',
                      actionLabel: 'Xem lệnh thu hồi',
                    });
                  }
                }
              } catch (e) {
                console.error('STOMP batch-status parse error:', e);
              }
            });
          },
          (error) => {
            console.warn('STOMP connection error (retrying in 3s):', error);
            onDisconnectOnce();
          }
        );
      } catch (e) {
        console.warn('SockJS init error (retrying in 3s):', e);
        onDisconnectOnce();
      }
    };

    connectStomp();

    return () => {
      isUnmounted = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (stompClient) {
        try { stompClient.disconnect(); } catch (e) { }
      }
      if (activeSocket) {
        try { activeSocket.close(); } catch (e) { }
      }
    };
  }, [jwtToken, currentUser?.role]);

  const handleLoginSubmit = async (e, customUser, customPass) => {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }
    if (e && typeof e.stopPropagation === 'function') {
      e.stopPropagation();
    }

    let uName = authUsername;
    let uPass = authPassword;

    if (typeof e === 'string' && e.trim()) {
      uName = e;
      if (typeof customUser === 'string') uPass = customUser;
    } else if (typeof customUser === 'string' && customUser.trim()) {
      uName = customUser;
      if (typeof customPass === 'string') uPass = customPass;
    }

    uName = (uName || '').trim();
    uPass = uPass || '';

    if (!uName || !uPass) {
      setAuthError('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu!');
      return;
    }
    setAuthLoading(true);
    setAuthError('');
    try {
      const res = await loginUser(uName, uPass);
      if (res?.token) {
        const effectivePortal =
          location.pathname.startsWith('/admin') ? 'admin' :
            location.pathname.startsWith('/enterprise') ? 'enterprise' :
              location.pathname.startsWith('/consumer') ? 'consumer' : authPortalMode;

        if (effectivePortal === 'admin' && res.role !== 'ADMIN') {
          localStorage.removeItem('smartchain_jwt_token');
          setAuthError(`Cổng Quản trị chỉ chấp nhận Quản trị viên! Tài khoản của bạn thuộc vai trò ${formatRoleVi(res.role)}, vui lòng chọn đúng cổng đăng nhập.`);
          setAuthLoading(false);
          return;
        }
        if (effectivePortal === 'enterprise') {
          if (res.role === 'ADMIN') {
            localStorage.removeItem('smartchain_jwt_token');
            setAuthError('Tài khoản Quản trị viên vui lòng đăng nhập tại Cổng Quản trị hệ thống riêng biệt!');
            setAuthLoading(false);
            return;
          }
          if (res.role === 'CONSUMER') {
            localStorage.removeItem('smartchain_jwt_token');
            setAuthError('Tài khoản Khách hàng tiêu dùng vui lòng đăng nhập tại Cổng Khách hàng tiêu dùng!');
            setAuthLoading(false);
            return;
          }
          if (enterpriseLoginRole && res.role !== enterpriseLoginRole) {
            localStorage.removeItem('smartchain_jwt_token');
            setAuthError(`Tài khoản "${uName}" thuộc vai trò ${formatRoleVi(res.role)}, không khớp với vai trò đã chọn (${formatRoleVi(enterpriseLoginRole)}).`);
            setAuthLoading(false);
            return;
          }
        }
        if (effectivePortal === 'consumer' && res.role !== 'CONSUMER') {
          localStorage.removeItem('smartchain_jwt_token');
          setAuthError(`Cổng này dành riêng cho Khách hàng tiêu dùng! Tài khoản của bạn thuộc vai trò ${formatRoleVi(res.role)}, vui lòng đăng nhập tại Cổng Cán bộ doanh nghiệp.`);
          setAuthLoading(false);
          return;
        }

        setJwtToken(res.token);
        localStorage.setItem('smartchain_jwt_token', res.token);

        const usr = {
          userId: res.userId,
          username: res.username || uName,
          fullName: res.fullName || uName,
          role: res.role || 'CONSUMER',
          department: res.department || 'Operations',
          phone: res.phone || '',
          identityCard: res.identityCard || '',
          assignedEntity: res.assignedEntity || '',
          notes: res.notes || '',
          createdAt: res.createdAt,
        };
        setCurrentUser(usr);
        localStorage.setItem('smartchain_user', JSON.stringify(usr));
        const matchingActor = RBAC_ACTORS.find((r) => r.role === usr.role) || RBAC_ACTORS[0];
        setActiveRole(matchingActor);

        const allowed = ROLE_ALLOWED_TABS[usr.role] || ['overview'];
        let targetTab = allowed[0];
        try {
          const savedTab = localStorage.getItem('smartchain_active_tab');
          if (savedTab && allowed.includes(savedTab)) {
            targetTab = savedTab;
          }
        } catch (e) { }
        setActiveTab(targetTab);
        try {
          localStorage.setItem('smartchain_active_tab', targetTab);
        } catch (e) { }
        navigate('/');
        setSystemAlert({
          type: 'success',
          message: `Xác thực thành công! Đã đăng nhập: ${usr.fullName} (${usr.role})`,
        });
        setTimeout(() => setSystemAlert(null), 5000);
      } else {
        setAuthError(res?.message || 'Đăng nhập không thành công.');
      }
    } catch (err) {
      const errData = err.response?.data;
      if (errData?.error === 'USER_NOT_FOUND' || err.response?.status === 404) {
        setAuthError(`Tài khoản "${uName}" không tồn tại trên hệ thống! Vui lòng kiểm tra lại tên đăng nhập hoặc liên hệ Quản trị viên cấp phát.`);
      } else if (errData?.error === 'INVALID_CREDENTIALS') {
        setAuthError('Mật khẩu không chính xác! Vui lòng kiểm tra lại mật khẩu.');
      } else if (errData?.error === 'ACCOUNT_DISABLED') {
        setAuthError('Tài khoản này đã bị tạm khóa hoặc vô hiệu hóa bởi Quản trị viên!');
      } else {
        setAuthError(errData?.message || err.message || 'Lỗi xác thực người dùng!');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegisterConsumer = async (e) => {
    e.preventDefault();
    if (!authUsername.trim() || !authPassword) {
      setAuthError('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu!');
      return;
    }
    const pwdCheck = validatePasswordPolicy(authPassword);
    if (!pwdCheck.valid) {
      setAuthError(pwdCheck.message);
      return;
    }
    if (authPassword !== authConfirmPassword) {
      setAuthError('Mật khẩu xác nhận không khớp! Vui lòng kiểm tra lại.');
      return;
    }
    setAuthLoading(true);
    setAuthError('');
    try {
      const res = await registerUser({
        username: authUsername.trim(),
        password: authPassword,
        fullName: authFullName.trim() || authUsername.trim(),
        department: 'Khách Hàng Tiêu Dùng',
        role: 'CONSUMER',
        phone: authPhone.trim(),
      });
      if (res?.token) {
        setJwtToken(res.token);
        const usr = {
          userId: res.userId,
          username: res.username || authUsername.trim(),
          fullName: res.fullName || authFullName.trim() || authUsername.trim(),
          role: 'CONSUMER',
          department: 'Khách Hàng Tiêu Dùng',
          phone: res.phone || authPhone.trim(),
        };
        setCurrentUser(usr);
        localStorage.setItem('smartchain_user', JSON.stringify(usr));
        const matchingActor = RBAC_ACTORS.find((r) => r.role === 'CONSUMER') || RBAC_ACTORS[6];
        setActiveRole(matchingActor);
        setActiveTab('trace');
        navigate('/');
        setSystemAlert({
          type: 'success',
          message: `Đăng ký thành công tài khoản Khách Hàng: ${usr.username}! Chào mừng bạn đến với SmartChain.`,
        });
        setTimeout(() => setSystemAlert(null), 5000);
      } else {
        setAuthError(res?.message || 'Đăng ký tài khoản thất bại.');
      }
    } catch (err) {
      setAuthError(err.response?.data?.message || err.message || 'Lỗi khi tạo tài khoản khách hàng!');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleSignIn = async (googlePayload = {}) => {
    setAuthLoading(true);
    setAuthError('');
    try {
      const res = await googleSignInApi(googlePayload);
      if (res && res.token) {
        setJwtToken(res.token);
        localStorage.setItem('smartchain_jwt_token', res.token);

        const email = res.email || googlePayload.email || '';
        const usr = {
          userId: res.userId,
          username: res.username || email.split('@')[0],
          fullName: res.fullName || googlePayload.name || 'Khách Hàng Google',
          role: 'CONSUMER',
          department: res.department || 'Public Consumer',
          phone: email,
          picture: res.picture || googlePayload.picture || '',
          assignedEntity: 'Xác thực Google Gmail Chính Chủ',
          authProvider: 'GOOGLE_GMAIL',
          createdAt: res.createdAt,
        };
        setCurrentUser(usr);
        localStorage.setItem('smartchain_user', JSON.stringify(usr));

        const matchingActor = RBAC_ACTORS.find((r) => r.role === 'CONSUMER') || RBAC_ACTORS[6];
        setActiveRole(matchingActor);
        setActiveTab('trace');
        navigate('/');
        setSystemAlert({
          type: 'success',
          message: `Đăng nhập thành công với Google Gmail (${email})! Chào mừng ${usr.fullName} đến với Cổng người tiêu dùng SmartChain.`,
        });
        setTimeout(() => setSystemAlert(null), 5000);
      } else {
        setAuthError(res?.message || 'Đăng nhập Google thất bại');
      }
    } catch (err) {
      console.error('Lỗi đăng nhập Google Gmail:', err);
      setAuthError(err.response?.data?.message || 'Không thể kết nối đến máy chủ xác thực Google!');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('smartchain_jwt_token');
    localStorage.removeItem('smartchain_user');
    localStorage.removeItem('smartchain_active_tab');
    localStorage.removeItem('smartchain_selected_batch_code');
    userClearedBatchRef.current = false;
    hasAutoRestoredRef.current = false;
    setCurrentUser(null);
    setJwtToken('');
    setSelectedBatch(null);
    setWsNotifications([]);
    setReadNotificationIds([]);
    setAuthError('');
    setShowUserProfileModal(false);
    navigate('/');
    setSystemAlert({
      type: 'warning',
      message: 'Đã đăng xuất khỏi hệ thống an toàn.',
    });
    setTimeout(() => setSystemAlert(null), 4000);
  };

  const handleExecuteSearch = (query) => {
    const q = (query !== undefined ? query : searchQuery || '').trim();
    if (!q) {
      setSearchQuery('');
      return;
    }
    setSearchQuery(q);
    setSearchHistory((prev) => {
      const next = [q, ...prev.filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(0, 8);
      try { localStorage.setItem('smartchain_search_history', JSON.stringify(next)); } catch (e) { }
      return next;
    });
    setIsSearchHistoryOpen(false);

    if (activeTab === 'overview') {
      if (selectedBatch) {
        handleSelectBatch(null);
      }
      return;
    }

    const matched = accessibleBatches.find((b) => {
      const tj = b.transportJourney || b.transport_journey || {};
      const qLower = q.toLowerCase();
      return (
        b.batch_code?.toLowerCase().includes(qLower) ||
        b.product_name?.toLowerCase().includes(qLower) ||
        b.farm_name?.toLowerCase().includes(qLower) ||
        String(tj.vehicle_plate || b.transport_vehicle_plate || '').toLowerCase().includes(qLower) ||
        String(tj.driver_name || '').toLowerCase().includes(qLower)
      );
    });
    if (matched) {
      handleSelectBatch(matched);
      setSystemAlert({
        type: 'success',
        message: `Đã tìm thấy và chuyển sang lô: ${matched.batch_code} (${matched.product_name})`,
      });
      setTimeout(() => setSystemAlert(null), 4000);
    } else {
      setSystemAlert({
        type: 'warning',
        message: `Không tìm thấy lô hàng nào khớp với từ khóa "${q}".`,
      });
      setTimeout(() => setSystemAlert(null), 4000);
    }
  };

  const handleClearSearchHistory = () => {
    setSearchHistory([]);
    try { localStorage.removeItem('smartchain_search_history'); } catch (e) { }
  };

  const loadEnterpriseUsers = async () => {
    try {
      const users = await fetchAllUsers();
      if (Array.isArray(users)) {
        setEnterpriseUsersList(users);
      }
    } catch (err) {
      console.warn('Lỗi tải danh sách người dùng:', err.message);
    }
  };

  useEffect(() => {
    if (currentUser?.role === 'ADMIN' && (activeTab === 'admin' || activeTab === 'users' || activeTab === 'iot' || activeTab === 'batches')) {
      loadEnterpriseUsers();
    }
  }, [currentUser, activeTab]);

  const handleCreateEnterpriseUser = async (e) => {
    e.preventDefault();
    if (!newEnterpriseUsername.trim() || !newEnterprisePassword) {
      const msg = 'Tên đăng nhập và mật khẩu không được để trống!';
      setSystemAlert({ type: 'warning', message: msg });
      throw new Error(msg);
    }
    const createPwdCheck = validatePasswordPolicy(newEnterprisePassword);
    if (!createPwdCheck.valid) {
      setSystemAlert({ type: 'warning', message: createPwdCheck.message });
      throw new Error(createPwdCheck.message);
    }
    try {
      const res = await adminCreateUser({
        username: newEnterpriseUsername.trim(),
        password: newEnterprisePassword,
        fullName: newEnterpriseFullName.trim() || newEnterpriseUsername.trim(),
        department: newEnterpriseDept.trim() || 'Doanh Nghiệp',
        role: newEnterpriseRole,
        phone: newEnterprisePhone.trim(),
        identityCard: newEnterpriseIdentityCard.trim(),
        assignedEntity: newEnterpriseAssignedEntity.trim(),
        notes: newEnterpriseNotes.trim(),
      });
      showTimedAlert({
        type: 'success',
        message: `Đã cấp phát thành công tài khoản Doanh nghiệp: ${res.username} (${res.role})!`,
      }, 6000);
      setNewEnterpriseUsername('');
      setNewEnterpriseFullName('');
      setNewEnterprisePassword('');
      setNewEnterprisePhone('');
      setNewEnterpriseIdentityCard('');
      setNewEnterpriseAssignedEntity('');
      setNewEnterpriseNotes('');
      loadEnterpriseUsers();
      return res;
    } catch (err) {
      const msg = err.response?.data?.message || err.message;
      setSystemAlert({
        type: 'danger',
        message: `Lỗi cấp phát tài khoản: ${msg}`,
      });
      throw err;
    }
  };

  const handleUpdateUserSubmit = async (e) => {
    e.preventDefault();
    if (!selectedUserDetail?.userId) return;
    if (selectedUserDetail.newPassword && selectedUserDetail.newPassword.trim()) {
      const updatePwdCheck = validatePasswordPolicy(selectedUserDetail.newPassword);
      if (!updatePwdCheck.valid) {
        setSystemAlert({ type: 'warning', message: updatePwdCheck.message });
        return;
      }
    }
    try {
      await updateUser(selectedUserDetail.userId, {
        fullName: selectedUserDetail.fullName,
        department: selectedUserDetail.department,
        role: selectedUserDetail.role,
        phone: selectedUserDetail.phone,
        identityCard: selectedUserDetail.identityCard,
        assignedEntity: selectedUserDetail.assignedEntity,
        notes: selectedUserDetail.notes,
        password: selectedUserDetail.newPassword || '',
        isActive: String(selectedUserDetail.isActive),
      });
      setSystemAlert({
        type: 'success',
        message: `Đã cập nhật thành công hồ sơ tài khoản: ${selectedUserDetail.username}!`,
      });
      setTimeout(() => setSystemAlert(null), 5000);
      setSelectedUserDetail(null);
      loadEnterpriseUsers();
    } catch (err) {
      setSystemAlert({
        type: 'danger',
        message: `Lỗi cập nhật tài khoản: ${err.response?.data?.message || err.message}`,
      });
    }
  };

  const handleResetUserPassword = async (userId, newPassword) => {
    const check = validatePasswordPolicy(newPassword);
    if (!check.valid) {
      setSystemAlert({ type: 'warning', message: check.message });
      throw new Error(check.message);
    }
    const res = await resetUserPassword(userId, newPassword);
    setSelectedUserDetail((prev) =>
      prev && prev.userId === userId
        ? { ...prev, visiblePassword: res?.visiblePassword || newPassword, newPassword: '' }
        : prev
    );
    showTimedAlert({
      type: 'success',
      message: res?.message || 'Đã cấp lại mật khẩu mới cho tài khoản!',
    }, 5000);
    loadEnterpriseUsers();
    return res;
  };

  const handleDeleteUserSubmit = async (userId, username) => {
    if (String(username || '').toLowerCase() === 'admin' || username === currentUser?.username) {
      setSystemAlert({
        type: 'warning',
        message: 'Không thể xóa tài khoản quản trị hệ thống hoặc tài khoản đang đăng nhập!',
      });
      return;
    }
    if (!window.confirm(`Bạn có chắc chắn muốn xóa vĩnh viễn tài khoản "${username}" không?`)) return;
    try {
      await deleteUser(userId);
      setSystemAlert({
        type: 'success',
        message: `Đã xóa tài khoản "${username}" thành công!`,
      });
      setTimeout(() => setSystemAlert(null), 5000);
      setSelectedUserDetail(null);
      loadEnterpriseUsers();
    } catch (err) {
      setSystemAlert({
        type: 'danger',
        message: `Lỗi xóa tài khoản: ${err.response?.data?.message || err.message}`,
      });
    }
  };

  const handleToggleUserStatus = async (user) => {
    const nextStatus = !user.isActive;
    try {
      await toggleUserStatus(user.userId, nextStatus);
      setSelectedUserDetail((prev) =>
        prev && prev.userId === user.userId ? { ...prev, isActive: nextStatus } : prev
      );
      setSystemAlert({
        type: 'success',
        message: `Đã ${nextStatus ? 'mở khóa' : 'khóa'} thành công tài khoản ${user.username}!`,
      });
      setTimeout(() => setSystemAlert(null), 4000);
      loadEnterpriseUsers();
    } catch (err) {
      setSystemAlert({
        type: 'danger',
        message: `Lỗi cập nhật trạng thái tài khoản: ${err.response?.data?.message || err.message}`,
      });
    }
  };

  const handleToggleRelay = async () => {
    const nextAction = relayState ? 'COOLING_OFF' : 'COOLING_ON';
    const targetDevId =
      selectedBatch?.transportJourney?.iot_device_id ||
      selectedBatch?.transport_journey?.iot_device_id ||
      latestTelemetry?.device_id ||
      '';
    if (!targetDevId) {
      setSystemAlert({
        type: 'warning',
        message: 'Chưa xác định được thiết bị IoT (device_id) gắn trên chuyến xe hiện tại!',
      });
      return;
    }
    try {
      const res = await sendRelayCommand(targetDevId, nextAction, 'Cưỡng bức hạ nhiệt độ thủ công từ Dashboard');
      setRelayState(!relayState);
      setSystemAlert({
        type: 'success',
        message: `Đã gửi lệnh Relay GPIO 14 (${targetDevId}): ${nextAction} (${res.message || 'Thành công'})`,
      });
      setTimeout(() => setSystemAlert(null), 4000);
    } catch (err) {
      setSystemAlert({ type: 'danger', message: `Lỗi gửi lệnh Relay: ${err.message}` });
    }
  };

  const handleCreateBatch = async (e) => {
    e.preventDefault();
    if (inFlightOpsRef.current.createBatch) return;
    const prefixMap = {
      VEG_FRUIT: 'LOT-VEG-2026-',
      CHILLED_MEAT: 'LOT-MEAT-2026-',
      FRESH_SEAFOOD: 'LOT-SEA-2026-',
      DAIRY: 'LOT-DAIRY-2026-',
      DEEP_FROZEN: 'LOT-FROZEN-2026-',
      DELI_HOT: 'LOT-DELI-2026-',
    };
    const defaultPrefix = prefixMap[newBatchCategory] || 'LOT-NEW-2026-';
    let maxSeq = 0;
    for (const b of batches || []) {
      const code = String(b?.batch_code || b?.batchCode || '').toUpperCase();
      if (code.startsWith(defaultPrefix)) {
        const tailMatch = code.slice(defaultPrefix.length).match(/^(\d+)/);
        if (tailMatch) {
          const num = parseInt(tailMatch[1], 10);
          if (num > maxSeq) maxSeq = num;
        }
      }
    }
    const finalBatchCode = newBatchCode.trim() || `${defaultPrefix}${String(maxSeq + 1).padStart(3, '0')}`;

    const resolvedWeight = Number(newBatchWeight);
    if (!Number.isFinite(resolvedWeight) || resolvedWeight <= 0) {
      setSystemAlert({
        type: 'warning',
        message: 'Vui lòng nhập khối lượng lô hàng hợp lệ (> 0 kg)!',
      });
      return;
    }
    if (!Number.isFinite(Number(newBatchPrice)) || Number(newBatchPrice) <= 0) {
      setSystemAlert({
        type: 'warning',
        message: 'Vui lòng nhập đơn giá sản phẩm hợp lệ (> 0 VNĐ)!',
      });
      return;
    }
    const resolvedPrice = Number(newBatchPrice);

    let categoryPolyMetadata = {};
    const optNum = (val) => (val !== '' && val !== null && val !== undefined && Number.isFinite(Number(val)) ? Number(val) : undefined);
    if (newBatchCategory === 'VEG_FRUIT') {
      const brixVal = optNum(newBatchPolyFields.brix);
      const neemVal = optNum(newBatchPolyFields.neemPpm);
      if (brixVal !== undefined) categoryPolyMetadata.brix = brixVal;
      if (neemVal !== undefined) categoryPolyMetadata.neemPpm = neemVal;
    } else if (newBatchCategory === 'CHILLED_MEAT') {
      const phVal = optNum(newBatchPolyFields.ph);
      if (phVal !== undefined) categoryPolyMetadata.ph = phVal;
    } else if (newBatchCategory === 'FRESH_SEAFOOD') {
      const tmaVal = optNum(newBatchPolyFields.tmaPpm);
      if (tmaVal !== undefined) categoryPolyMetadata.tmaPpm = tmaVal;
    } else if (newBatchCategory === 'DAIRY') {
      const lacticVal = optNum(newBatchPolyFields.lacticAcidPct);
      if (lacticVal !== undefined) categoryPolyMetadata.lacticAcidPct = lacticVal;
    } else if (newBatchCategory === 'DEEP_FROZEN') {
      const coreVal = optNum(newBatchPolyFields.coreTemp);
      if (coreVal !== undefined) categoryPolyMetadata.coreTemp = coreVal;
    } else if (newBatchCategory === 'DELI_HOT') {
      const cookVal = optNum(newBatchPolyFields.cookingTemp);
      if (cookVal !== undefined) categoryPolyMetadata.cookingTemp = cookVal;
    }

    const matchedProducer = (enterpriseUsersList || []).find((u) => {
      if (u.role !== 'PRODUCER') return false;
      const uFarm = (u.assignedEntity || '').trim().toLowerCase();
      const inputFarm = newBatchFarm.trim().toLowerCase();
      return (uFarm && inputFarm && uFarm === inputFarm) || u.username.toLowerCase() === inputFarm;
    });
    const isCallerProducer = currentUser?.role === 'PRODUCER';
    const resolvedCreator = isCallerProducer
      ? currentUser?.username || ''
      : matchedProducer?.username || '';
    const resolvedFarmOrigin = isCallerProducer
      ? (currentUser?.assignedEntity || newBatchFarm).trim()
      : (matchedProducer?.assignedEntity || newBatchFarm).trim();

    if (!isCallerProducer && !resolvedCreator) {
      setSystemAlert({
        type: 'warning',
        message: 'Vui lòng chọn Cơ sở sản xuất / Nông trại từ danh sách tài khoản PRODUCER đã cấp phát!',
      });
      return;
    }

    const payload = {
      batchCode: finalBatchCode,
      categoryCode: newBatchCategory,
      productName: newBatchName.trim(),
      farmOrigin: resolvedFarmOrigin,
      createdBy: resolvedCreator,
      weightKg: resolvedWeight,
      total_weight_kg: resolvedWeight,
      unitPrice: resolvedPrice,
      unit_price: resolvedPrice,
      destinationStore: newBatchDestination || 'Co.opmart Huỳnh Tấn Phát (Quận 7)',
      destination_store: newBatchDestination || 'Co.opmart Huỳnh Tấn Phát (Quận 7)',
      transportVehiclePlate: newBatchVehicle.trim(),
      polymorphicMetadata: categoryPolyMetadata,
    };
    inFlightOpsRef.current.createBatch = true;
    try {
      const created = await createFoodBatch(payload);
      const createdBatch = created?.batch || created;
      setSystemAlert({
        type: 'success',
        message: `Tạo thành công Lô hàng ${createdBatch?.batch_code || finalBatchCode} (${createdBatch?.product_name || newBatchName.trim()}) & Đúc Genesis Block #0!`,
      });
      setTimeout(() => setSystemAlert(null), 6000);
      setNewBatchCode('');
      setNewBatchName('');
      setNewBatchFarm(isCallerProducer ? (currentUser?.assignedEntity || '') : '');
      setNewBatchWeight('');
      setNewBatchPrice('');
      setNewBatchVehicle('');
      setNewBatchDestination('Co.opmart Huỳnh Tấn Phát (Quận 7)');
      setNewBatchPolyFields({
        brix: '',
        neemPpm: '',
        ph: '',
        tmaPpm: '',
        lacticAcidPct: '',
        coreTemp: '',
        cookingTemp: '',
      });
      await refreshCoreData();
      if (createdBatch?.batch_code) {
        handleSelectBatch(createdBatch);
      }
      setActiveTab('batches');
    } catch (err) {
      setSystemAlert({
        type: 'danger',
        message: `Lỗi tạo lô hàng: ${err.response?.data?.message || err.message}`,
      });
    } finally {
      inFlightOpsRef.current.createBatch = false;
    }
  };

  const handleUpdateBatch = async (batchCode, payload) => {
    try {
      const updated = await updateFoodBatch(batchCode, payload);
      const updatedBatch = updated?.batch || updated;
      setSystemAlert({
        type: 'success',
        message: `Đã cập nhật thành công thông tin Lô hàng ${batchCode}!`,
      });
      setTimeout(() => setSystemAlert(null), 5000);
      await refreshCoreData();
      if (updatedBatch?.batch_code) {
        setSelectedBatch(updatedBatch);
      }
      return updatedBatch;
    } catch (err) {
      setSystemAlert({
        type: 'danger',
        message: `Lỗi cập nhật lô hàng: ${err.response?.data?.message || err.message}`,
      });
    }
  };

  const handleGenerateDualQr = async () => {
    if (!selectedBatch?.batch_code || inFlightOpsRef.current.generateQr) return;
    inFlightOpsRef.current.generateQr = true;
    try {
      const qty = Math.max(1, Number(qrQuantity) || 5);
      const res = await generateItemQrCodes(selectedBatch.batch_code, { quantity: qty, count: qty });
      setGeneratedQrs(res);
      showTimedAlert({
        type: 'success',
        message: `Đã sinh ${res.generatedCount ?? res.total_items ?? qty} mã tem QR Kép cho lô ${selectedBatch.batch_code}!`,
      }, 5000);
      await refreshCoreData();
    } catch (err) {
      setSystemAlert({ type: 'danger', message: `Lỗi sinh mã QR: ${err.message}` });
    } finally {
      inFlightOpsRef.current.generateQr = false;
    }
  };

  const handleOtaSync = async () => {
    if (!selectedBatch?.batch_code) return;
    const batchTransport = selectedBatch?.transportJourney || selectedBatch?.transport_journey || {};
    const plate = (
      batchTransport.vehicle_plate ||
      selectedBatch?.transport_vehicle_plate ||
      selectedBatch?.vehiclePlate ||
      ''
    ).trim();
    if (!plate || plate.toUpperCase().includes('CHƯA')) {
      setSystemAlert({
        type: 'warning',
        message: `Lô hàng ${selectedBatch.batch_code} chưa được phân công xe lạnh! Vui lòng gán biển số xe trước khi nạp cấu hình OTA.`,
      });
      return;
    }
    try {
      const res = await syncIotProfileOta({
        batchCode: selectedBatch.batch_code,
        categoryCode: selectedBatch.category_code || selectedBatch.category,
        vehiclePlate: plate,
      });
      const isTransit = selectedBatch?.status === 'IN_TRANSIT';
      setSystemAlert({
        type: isTransit ? 'success' : 'warning',
        message: isTransit
          ? `OTA SYNC THÀNH CÔNG: Đã nạp Profile ${res.categoryCode || selectedBatch.category_code} của lô ${selectedBatch.batch_code} xuống ESP32 xe lạnh ${plate} (nhiệt độ mục tiêu đã đồng bộ theo ngưỡng thực phẩm)!`
          : `ĐÃ NẠP CẤU HÌNH OTA XUỐNG ESP32 XE ${plate}: Thông số bảo quản lô ${selectedBatch.batch_code} đã sẵn sàng. Dữ liệu bảo quản & biểu đồ cảm biến sẽ tự động kích hoạt khi tài xế bấm 'Bắt đầu chuyến xe'!`,
      });
      setTimeout(() => setSystemAlert(null), 8000);
    } catch (err) {
      setSystemAlert({
        type: 'danger',
        message: `Lỗi đồng bộ OTA: ${err.message}`,
      });
    }
  };

  const handleStartDriverTrip = async (batchCode = selectedBatch?.batch_code) => {
    try {
      const code = batchCode || selectedBatch?.batch_code;
      if (!code) return;
      const targetBatch = batches.find((b) => b.batch_code === code) || selectedBatch;
      const batchTransport = targetBatch?.transportJourney || targetBatch?.transport_journey || {};
      const plate =
        batchTransport.vehicle_plate ||
        targetBatch?.transport_vehicle_plate ||
        targetBatch?.vehiclePlate ||
        currentUser?.assignedEntity ||
        '';
      const driver =
        batchTransport.driver_name ||
        (currentUser?.role === 'LOGISTICS_DRIVER'
          ? currentUser?.fullName || currentUser?.username
          : '');

      const res = await startDriverTrip({
        batchCode: code,
        vehiclePlate: plate,
        driverName: driver,
      });
      setSystemAlert({
        type: 'success',
        message: `ĐÃ KHỞI HÀNH THÀNH CÔNG: Chuyến xe ${plate} (Tài xế ${driver}) chở lô ${code} đã bắt đầu lăn bánh! Cảm biến IoT đang kích hoạt.`,
      });
      refreshCoreData();
      return res;
    } catch (err) {
      const errDetail = err.response?.data?.message || err.message;
      setSystemAlert({
        type: 'danger',
        message: `Lỗi khởi hành chuyến xe: ${errDetail}`,
      });
    }
  };

  const handleResumeDriverTrip = async (batchCode = selectedBatch?.batch_code) => {
    try {
      const code = batchCode || selectedBatch?.batch_code;
      if (!code) return;
      const res = await resumeDriverTrip({ batchCode: code });
      setSystemAlert({
        type: 'success',
        message: res?.message || `Xe chở lô ${code} đã đóng cửa an toàn và tiếp tục di chuyển!`,
      });
      refreshCoreData();
      return res;
    } catch (err) {
      setSystemAlert({
        type: 'danger',
        message: `Không thể tiếp tục khởi hành: ${err.response?.data?.message || err.message}`,
      });
    }
  };

  const handleCompleteDriverTrip = async (batchCode = selectedBatch?.batch_code) => {
    try {
      const code = batchCode || selectedBatch?.batch_code;
      if (!code) return;
      const targetBatch = batches.find((b) => b.batch_code === code) || selectedBatch;
      const batchTransport = targetBatch?.transportJourney || targetBatch?.transport_journey || {};
      const rawSupermarket = batchTransport.destination_store;
      const supermarket = (!rawSupermarket || rawSupermarket === 'Kho Tiếp Nhận Siêu Thị' || rawSupermarket === 'Siêu Thị Co.opmart Quận 7')
        ? 'Co.opmart Huỳnh Tấn Phát (Quận 7)'
        : rawSupermarket;
      const driver =
        batchTransport.driver_name ||
        (currentUser?.role === 'LOGISTICS_DRIVER'
          ? currentUser?.fullName || currentUser?.username
          : '');

      const res = await completeDriverTrip({
        batchCode: code,
        supermarketName: supermarket,
        driverName: driver,
      });
      setSystemAlert({
        type: 'success',
        message: `ĐÃ BÀN GIAO THÀNH CÔNG: Chuyến xe chở lô ${code} đã đến ${supermarket} an toàn!`,
      });
      refreshCoreData();
      return res;
    } catch (err) {
      setSystemAlert({
        type: 'danger',
        message: `Lỗi bàn giao chuyến xe: ${err.response?.data?.message || err.message}`,
      });
    }
  };

  const handleRunQcAudit = async () => {
    const targetCode = selectedBatch?.batch_code;
    if (!targetCode || inFlightOpsRef.current.qcAudit) return;
    inFlightOpsRef.current.qcAudit = true;
    try {
      const res = await runQcAudit(targetCode);
      if (selectedBatchRef.current?.batch_code === targetCode) {
        setQcAuditResult(res);
      }
      return res;
    } catch (err) {
      setSystemAlert({
        type: 'danger',
        message: `Lỗi kiểm toán QC: ${err.response?.data?.message || err.message}`,
      });
    } finally {
      inFlightOpsRef.current.qcAudit = false;
    }
  };

  const handleApproveQc = async (decision) => {
    const targetCode = selectedBatch?.batch_code;
    if (!targetCode || inFlightOpsRef.current.approveQc) return false;
    inFlightOpsRef.current.approveQc = true;
    try {
      const inspectorName = currentUser?.fullName
        ? `${currentUser.fullName} (QA/QC)`
        : `${currentUser?.username || 'Kiểm định viên'} (QA/QC)`;
      const res = await approveQcGate(targetCode, {
        decision,
        inspector: inspectorName,
        actorRole: currentUser?.role || 'QC_INSPECTOR',
        inspectorNotes: qcSignatureNote,
      });
      const newStatus = res.status || (['ACCEPT', 'ACCEPTED', 'APPROVE'].includes(decision) ? 'QC_ACCEPTED' : 'RECALL_PENDING_PRODUCER');
      setSelectedBatch((prev) => prev && prev.batch_code === targetCode ? {
        ...prev,
        status: newStatus,
        qc_inspection: res.qcInspection || { decision: ['ACCEPT', 'ACCEPTED', 'APPROVE'].includes(decision) ? 'ACCEPTED' : 'REJECTED' },
        qcInspection: res.qcInspection || { decision: ['ACCEPT', 'ACCEPTED', 'APPROVE'].includes(decision) ? 'ACCEPTED' : 'REJECTED' },
      } : prev);
      const isAcceptDecision = ['ACCEPT', 'ACCEPTED', 'APPROVE'].includes(decision);
      showTimedAlert({
        type: 'success',
        message: `Đã ký duyệt ${isAcceptDecision ? 'đạt chuẩn' : 'không đạt — thu hồi'} lô hàng ${targetCode}. Trạng thái hiện tại: ${formatBatchStatusVi(newStatus)}.`,
      }, 7000);
      setQcSignatureNote('');
      handleRunQcAudit();
      await refreshCoreData();
      return true;
    } catch (err) {
      setSystemAlert({
        type: 'danger',
        message: `Lỗi ký duyệt Smart Contract: ${err.response?.data?.message || err.message}`,
      });
      return false;
    } finally {
      inFlightOpsRef.current.approveQc = false;
    }
  };

  const handleStockShelf = async (customShelfName) => {
    if (!selectedBatch?.batch_code || inFlightOpsRef.current.stockShelf) return;
    inFlightOpsRef.current.stockShelf = true;
    try {
      const staffName = currentUser?.fullName || currentUser?.username || 'Nhân viên kệ';
      const defaultShelf = `KE-${String(selectedBatch.category || selectedBatch.category_code || 'FRESH').toUpperCase()}-01`;
      const targetShelf = (typeof customShelfName === 'string' && customShelfName.trim()) ? customShelfName.trim() : defaultShelf;
      await stockShelfFefo(selectedBatch.batch_code, targetShelf, staffName);
      setSelectedBatch((prev) => prev ? { ...prev, status: 'ON_SHELF' } : prev);
      showTimedAlert({
        type: 'success',
        message: `Đã nhập lô ${selectedBatch.batch_code} vào quầy ${targetShelf} (Redis ZSET FEFO)! Trạng thái: Đang trên kệ`,
      }, 5000);
      await refreshCoreData();
    } catch (err) {
      setSystemAlert({
        type: 'danger',
        message: `Lỗi nhập kệ FEFO: ${err.response?.data?.message || err.message}`,
      });
    } finally {
      inFlightOpsRef.current.stockShelf = false;
    }
  };

  const handlePosCheckout = async (codeToPay) => {
    const code = (codeToPay || posSerialInput || '').trim();
    if (!code || inFlightOpsRef.current.posCheckout) return;
    inFlightOpsRef.current.posCheckout = true;
    try {
      const cashierName = currentUser?.fullName
        ? `${currentUser.fullName} (${currentUser.username})`
        : activeRole.role;
      const res = await posCheckout(code, cashierName);
      setPosCheckoutResult(res);
      if (res.status === 200) {
        showTimedAlert({
          type: 'success',
          message: `POS CHECKOUT THÀNH CÔNG: Tem ${code} đã bán & hủy tem hợp lệ.`,
        }, 7000);
      } else if (res.status === 409) {
        showTimedAlert({
          type: 'danger',
          message: `CHỐNG GIAN LẬN REDLOCK: Tem ${code} đã bán trước đó! Từ chối thanh toán.`,
        }, 7000);
      } else if (res.status === 423) {
        showTimedAlert({
          type: 'danger',
          message: `CHẶN GIAO DỊCH THU HỒI (423): ${res.data?.message || `Tem ${code} thuộc lô đang thu hồi!`}`,
        }, 7000);
      } else {
        showTimedAlert({
          type: 'danger',
          message: res.data?.message || `Không thể thanh toán tem ${code} (HTTP ${res.status}).`,
        }, 7000);
      }
      refreshCoreData();
    } catch (err) {
      setPosCheckoutResult({ status: err.response?.status || 500, data: { message: err.response?.data?.message || err.message } });
      setSystemAlert({
        type: 'danger',
        message: `Lỗi thanh toán POS: ${err.response?.data?.message || err.message}`,
      });
    } finally {
      inFlightOpsRef.current.posCheckout = false;
    }
  };

  const handleEmergencyRecall = async () => {
    if (!selectedBatch?.batch_code) return;
    try {
      const actorName = currentUser?.fullName
        ? `${currentUser.fullName} (${currentUser.role || 'ADMIN'})`
        : 'Trung tâm kiểm soát an toàn thực phẩm (Admin/QC)';
      const res = await triggerEmergencyRecall(selectedBatch.batch_code, recallReason, actorName);
      setRecallResult(res);
      showTimedAlert({
        type: 'danger',
        message: 'ĐÃ KÍCH HOẠT LỆNH THU HỒI KHẨN CẤP TOÀN HỆ THỐNG!',
      }, 8000);
      refreshCoreData();
    } catch (err) {
      setSystemAlert({
        type: 'danger',
        message: `Lỗi thu hồi khẩn cấp: ${err.response?.data?.message || err.message}`,
      });
    }
  };

  const selectedCategoryCode = String(selectedBatch?.category || selectedBatch?.category_code || selectedBatch?.categoryCode || '').toUpperCase();
  const selectedProfile = profiles.find((p) => String(p.categoryCode || p.category_code || p.id || '').toUpperCase() === selectedCategoryCode) || null;

  const batchStatusUpper = String(selectedBatch?.status || '').toUpperCase();
  const isHistoricalBatch = [
    'ARRIVED_AT_STORE',
    'DELIVERED',
    'QC_ACCEPTED',
    'QC_REJECTED',
    'ON_SHELF',
    'SOLD',
    'RECALLED',
    'RECALL_PENDING_PRODUCER',
  ].includes(batchStatusUpper);

  const validTempSamples = (telemetryList || [])
    .map((t) => t.temperature ?? t.temp)
    .filter((v) => v != null && Number.isFinite(Number(v)));
  const validHumSamples = (telemetryList || [])
    .map((t) => t.humidity ?? t.hum)
    .filter((v) => v != null && Number.isFinite(Number(v)));
  const validGasSamples = (telemetryList || [])
    .map((t) => t.gas_ppm ?? t.gas_value ?? t.gasPpm)
    .filter((v) => v != null && Number.isFinite(Number(v)));

  const avgHistoricalTemp = validTempSamples.length > 0
    ? Number((validTempSamples.reduce((acc, v) => acc + Number(v), 0) / validTempSamples.length).toFixed(1))
    : null;
  const avgHistoricalHumidity = validHumSamples.length > 0
    ? Number((validHumSamples.reduce((acc, v) => acc + Number(v), 0) / validHumSamples.length).toFixed(1))
    : null;
  const avgHistoricalGas = validGasSamples.length > 0
    ? Number((validGasSamples.reduce((acc, v) => acc + Number(v), 0) / validGasSamples.length).toFixed(1))
    : null;

  const minAllowedTemp = selectedProfile?.minTemp != null ? Number(selectedProfile.minTemp) : null;
  const maxAllowedTemp = selectedProfile?.maxTemp != null ? Number(selectedProfile.maxTemp) : null;
  const maxAllowedGas = selectedProfile?.maxGas != null ? Number(selectedProfile.maxGas) : 0;

  const rawLiveTemp = latestTelemetry?.temperature ?? latestTelemetry?.temp ?? null;
  const rawLiveHum = latestTelemetry?.humidity ?? latestTelemetry?.hum ?? null;
  const rawLiveGas = latestTelemetry?.gas_ppm ?? latestTelemetry?.gas_value ?? latestTelemetry?.gasPpm ?? null;

  const currentTemp = isHistoricalBatch && avgHistoricalTemp !== null
    ? avgHistoricalTemp
    : (rawLiveTemp != null ? Number(rawLiveTemp) : null);

  const currentHumidity = isHistoricalBatch && avgHistoricalHumidity !== null
    ? avgHistoricalHumidity
    : (rawLiveHum != null ? Number(rawLiveHum) : null);

  const currentGas = isHistoricalBatch && avgHistoricalGas !== null
    ? avgHistoricalGas
    : (rawLiveGas != null ? Number(rawLiveGas) : null);

  const tempSpikeCount = (telemetryList || []).filter((t) => {
    if (minAllowedTemp == null || maxAllowedTemp == null) return false;
    const temp = Number(t.temperature ?? t.temp ?? 0);
    return temp > maxAllowedTemp || temp < minAllowedTemp;
  }).length;

  let tempCompliancePct = null;
  if ((telemetryList || []).length > 0 && minAllowedTemp != null && maxAllowedTemp != null) {
    const breachedSamplesCount = telemetryList.filter((t) => Boolean(t.is_breached || t.isBreached)).length;
    const outTempCount = Math.max(tempSpikeCount, breachedSamplesCount);
    tempCompliancePct = Math.max(0, Math.round(((telemetryList.length - outTempCount) * 100) / telemetryList.length));
  } else if (currentTemp != null && minAllowedTemp != null && maxAllowedTemp != null) {
    if (currentTemp > maxAllowedTemp) {
      tempCompliancePct = Math.max(10, Math.round(100 - (currentTemp - maxAllowedTemp) * 9));
    } else if (currentTemp < minAllowedTemp) {
      tempCompliancePct = Math.max(10, Math.round(100 - (minAllowedTemp - currentTemp) * 12));
    } else {
      tempCompliancePct = 100;
    }
  }

  let gasSafetyPct = null;
  if (currentGas != null && maxAllowedGas > 0) {
    if (currentGas <= maxAllowedGas) {
      gasSafetyPct = Math.max(40, Math.round(100 - (currentGas / maxAllowedGas) * 20));
    } else {
      gasSafetyPct = Math.max(0, Math.round(100 - (currentGas / maxAllowedGas) * 65));
    }
  } else if (currentGas != null && maxAllowedGas === 0) {
    gasSafetyPct = 100;
  }

  const authoritativeTtiRaw =
    qcAuditResult?.aiTtiEvaluation?.ttiFreshnessScore ??
    qcAuditResult?.ttiScore ??
    qcAuditResult?.freshness_score ??
    selectedBatch?.qc_inspection?.ttiFreshnessScore ??
    selectedBatch?.qcInspection?.ttiFreshnessScore ??
    selectedBatch?.qc_inspection?.ttiScore ??
    selectedBatch?.qcInspection?.ttiScore ??
    null;

  const calculatedTti = authoritativeTtiRaw != null && Number.isFinite(Number(authoritativeTtiRaw))
    ? Math.max(0.0, Math.min(100.0, Math.round(Number(authoritativeTtiRaw) * 10) / 10))
    : null;

  const ttiDisplay = calculatedTti != null ? `${calculatedTti.toFixed(1)}%` : '—';
  const ttiDelta = calculatedTti == null
    ? 'Đang tính TTI...'
    : calculatedTti >= 90
      ? 'Tối ưu'
      : calculatedTti >= 75
        ? 'Khá'
        : calculatedTti >= 60
          ? 'Cần chú ý'
          : 'Nguy cơ hủy';

  let tempStatusText = 'Chưa có dữ liệu';
  if (currentTemp != null) {
    tempStatusText = 'An toàn';
    if (isHistoricalBatch) {
      if (tempSpikeCount > 0) {
        tempStatusText = `Ghi nhận ${tempSpikeCount} lần vượt ngưỡng`;
      } else if (minAllowedTemp != null && maxAllowedTemp != null) {
        tempStatusText = `Đạt chuẩn (${formatTempRangeVi(minAllowedTemp, maxAllowedTemp)})`;
      }
    } else if (maxAllowedTemp != null && currentTemp > maxAllowedTemp) {
      tempStatusText = `Vượt ngưỡng trần (${maxAllowedTemp}°C)`;
    } else if (minAllowedTemp != null && currentTemp < minAllowedTemp) {
      tempStatusText = `Thấp hơn ngưỡng sàn (${minAllowedTemp}°C)`;
    }
  }

  let gasStatusText = 'Chưa có dữ liệu';
  if (currentGas != null) {
    gasStatusText = 'Ổn định';
    if (isHistoricalBatch) {
      gasStatusText = `Khí ${selectedProfile?.gasType || 'an toàn'} ổn định`;
    } else if (maxAllowedGas > 0 && currentGas > maxAllowedGas) {
      gasStatusText = `Vượt ngưỡng (${maxAllowedGas} ppm)`;
    }
  }

  const userRole = currentUser?.role || '';
  const allowedTabIds = ROLE_ALLOWED_TABS[userRole] || ['trace'];
  const NAV_ITEMS = [
    { id: 'overview', label: 'Tổng quan', icon: Grid },
    { id: 'batches', label: 'Lô hàng & QR kép', icon: Layers, badge: accessibleBatches.length },
    { id: 'iot', label: 'Xe lạnh & IoT', icon: Truck, badge: 'Live' },
    { id: 'qc', label: 'Cổng KCS & TTI', icon: CheckSquare },
    { id: 'shelf', label: 'Kệ FEFO & POS', icon: ShoppingCart },
    { id: 'trace', label: 'Minh bạch & Recall', icon: ShieldCheck },
    { id: 'users', label: 'Cấp phát tài khoản', icon: UserCheck },
    { id: 'admin', label: 'Quản lý hệ thống', icon: Database },
  ].filter((item) => allowedTabIds.includes(item.id));

  const systemNotifications = React.useMemo(() => {
    const role = String(currentUser?.role || '').toUpperCase();
    if (!role || role === 'CONSUMER') return [];
    const allowed = ROLE_ALLOWED_TABS[role] || ['overview'];
    const safeTab = (preferred) => (allowed.includes(preferred) ? preferred : allowed[0]);
    const derived = [];

    for (const b of accessibleBatches || []) {
      const code = b.batch_code;
      const st = String(b.status || '').toUpperCase();
      const tj = b.transportJourney || b.transport_journey || {};
      const doorReq = String(tj.door_request_status || '').toUpperCase();
      const tsBase = tj.door_approved_time || tj.door_request_time || tj.arrived_at || tj.departed_at || b.created_at || b.createdAt;

      if (role === 'ADMIN' && doorReq === 'PENDING') {
        derived.push({
          id: `state:door-req:${code}:${tj.door_request_time || ''}`,
          batchCode: code,
          subject: `XIN LỆNH MỞ CỬA • ${code}`,
          message: `Tài xế ${tj.driver_name || ''} (${tj.vehicle_plate || ''}) xin mở cửa thùng xe: "${tj.door_request_reason || 'Kiểm tra sự cố'}"`,
          categoryLabel: 'Phê duyệt khẩn cấp',
          tone: 'warning',
          targetTab: safeTab('iot'),
          actionLabel: 'Xem & Phê duyệt',
          timestamp: tj.door_request_time || tsBase,
        });
      }

      if (role === 'LOGISTICS_DRIVER' && (doorReq === 'APPROVED' || doorReq === 'REJECTED')) {
        derived.push({
          id: `state:door-dec:${code}:${doorReq}:${tj.door_approved_time || ''}`,
          batchCode: code,
          subject: `PHẢN HỒI MỞ CỬA • ${code}`,
          message: doorReq === 'APPROVED'
            ? `Admin đã phê duyệt cho phép mở cửa thùng xe lô ${code}.`
            : `Admin đã từ chối yêu cầu mở cửa thùng xe lô ${code}.`,
          categoryLabel: 'Lệnh điều hành',
          tone: doorReq === 'APPROVED' ? 'success' : 'danger',
          targetTab: safeTab('iot'),
          actionLabel: 'Mở điều khiển xe',
          timestamp: tj.door_approved_time || tsBase,
        });
      }

      if (role === 'LOGISTICS_DRIVER' && st === 'ASSIGNED_PENDING') {
        derived.push({
          id: `state:assigned:${code}`,
          batchCode: code,
          subject: `PHÂN CÔNG MỚI • ${code}`,
          message: `Admin vừa giao lô ${b.product_name || code} cho xe của bạn. Vui lòng xác nhận nhận lô.`,
          categoryLabel: 'Chờ tài xế nhận',
          tone: 'logistics',
          targetTab: safeTab('iot'),
          actionLabel: 'Nhận / Từ chối lô',
          timestamp: tsBase,
        });
      }

      if (role === 'LOGISTICS_DRIVER' && st === 'READY_FOR_PICKUP') {
        derived.push({
          id: `state:ready:${code}`,
          batchCode: code,
          subject: `SẴN SÀNG XUẤT BẾN • ${code}`,
          message: tj.loading_confirmed
            ? `Lô ${code} đã đóng cửa niêm phong và đang giám sát lạnh. Bấm để khởi hành.`
            : `Lô ${code} chờ mở cửa bốc hàng và xác nhận vận chuyển.`,
          categoryLabel: 'Vận tải lạnh',
          tone: 'logistics',
          targetTab: safeTab('iot'),
          actionLabel: 'Vào chuyến xe',
          timestamp: tj.loading_confirmed_at || tsBase,
        });
      }

      if (role === 'ADMIN' && st === 'CREATED') {
        derived.push({
          id: `state:created:${code}`,
          batchCode: code,
          subject: `CHỜ PHÂN XE • ${code}`,
          message: `Lô ${b.product_name || code} vừa khai báo tại nông trại và đang chờ phân công xe lạnh.`,
          categoryLabel: 'Điều phối xe',
          tone: 'logistics',
          targetTab: safeTab('iot'),
          actionLabel: 'Phân xe ngay',
          timestamp: tsBase,
        });
      }

      if ((role === 'QC_INSPECTOR' || role === 'ADMIN') && (st === 'ARRIVED_AT_STORE' || st === 'DELIVERED')) {
        derived.push({
          id: `state:qc:${code}`,
          batchCode: code,
          subject: `CHỜ NGHIỆM THU KCS • ${code}`,
          message: `Lô ${b.product_name || code} đã cập bến kho tiếp nhận, cần kiểm toán TTI và ký duyệt.`,
          categoryLabel: 'Kiểm định KCS',
          tone: 'qc',
          targetTab: safeTab('qc'),
          actionLabel: 'Kiểm định KCS',
          timestamp: tsBase,
        });
      }

      if ((role === 'SHELF_OPERATOR' || role === 'ADMIN') && st === 'QC_ACCEPTED') {
        derived.push({
          id: `state:shelf:${code}`,
          batchCode: code,
          subject: `CHỜ XẾP KỆ FEFO • ${code}`,
          message: `Lô ${b.product_name || code} đã đạt chuẩn KCS và đang chờ đưa lên quầy kệ.`,
          categoryLabel: 'Quầy kệ FEFO',
          tone: 'shelf',
          targetTab: safeTab('shelf'),
          actionLabel: 'Xếp lên kệ',
          timestamp: tsBase,
        });
      }

      if (st === 'RECALL_PENDING_PRODUCER' && (role === 'PRODUCER' || role === 'ADMIN')) {
        derived.push({
          id: `state:recall-pend:${code}`,
          batchCode: code,
          subject: `YÊU CẦU THU HỒI • ${code}`,
          message: role === 'PRODUCER'
            ? `Siêu thị / KCS từ chối lô ${b.product_name || code}. Vui lòng xác nhận thu hồi về nông trại.`
            : `Lô ${code} đang chờ nông trại xác nhận thu hồi về cơ sở sản xuất.`,
          categoryLabel: 'Thu hồi chất lượng',
          tone: 'danger',
          targetTab: safeTab(role === 'PRODUCER' ? 'batches' : 'trace'),
          actionLabel: role === 'PRODUCER' ? 'Xác nhận thu hồi' : 'Theo dõi thu hồi',
          timestamp: tsBase,
        });
      }

      if (st === 'RECALLED' && ['ADMIN', 'SHELF_OPERATOR', 'CASHIER'].includes(role)) {
        derived.push({
          id: `state:recalled:${code}`,
          batchCode: code,
          subject: `CẢNH BÁO THU HỒI • ${code}`,
          message: `Lô ${b.product_name || code} đang có lệnh thu hồi khẩn cấp — cấm bán lẻ trên toàn hệ thống.`,
          categoryLabel: 'Thu hồi khẩn cấp',
          tone: 'danger',
          targetTab: safeTab(role === 'ADMIN' ? 'trace' : 'shelf'),
          actionLabel: 'Xem chi tiết',
          timestamp: tsBase,
        });
      }
    }

    const readSet = new Set(readNotificationIds || []);
    const mergedMap = new Map();
    for (const item of [...wsNotifications, ...derived]) {
      if (!mergedMap.has(item.id)) {
        mergedMap.set(item.id, item);
      }
    }
    return Array.from(mergedMap.values())
      .sort((a, b) => {
        const ua = readSet.has(a.id) ? 1 : 0;
        const ub = readSet.has(b.id) ? 1 : 0;
        if (ua !== ub) return ua - ub;
        const ta = new Date(a.timestamp || 0).getTime() || 0;
        const tb = new Date(b.timestamp || 0).getTime() || 0;
        return tb - ta;
      })
      .slice(0, 25);
  }, [accessibleBatches, currentUser?.role, wsNotifications, readNotificationIds]);

  const handleMarkNotificationRead = useCallback((id) => {
    if (!id) return;
    setReadNotificationIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id].slice(-120);
      if (currentUser?.username) {
        try { localStorage.setItem(`smartchain_read_notifs_${currentUser.username}`, JSON.stringify(next)); } catch (e) { }
      }
      return next;
    });
  }, [currentUser?.username]);

  const handleMarkAllNotificationsRead = useCallback(() => {
    setReadNotificationIds((prev) => {
      const next = Array.from(new Set([...prev, ...systemNotifications.map((n) => n.id)])).slice(-120);
      if (currentUser?.username) {
        try { localStorage.setItem(`smartchain_read_notifs_${currentUser.username}`, JSON.stringify(next)); } catch (e) { }
      }
      return next;
    });
  }, [systemNotifications, currentUser?.username]);

  const handleNotificationAction = useCallback((item) => {
    if (!item) return;
    if (item.batchCode) {
      const target = (batches || []).find((b) => b.batch_code === item.batchCode);
      if (target) {
        handleSelectBatch(target);
      }
    }
    const allowed = ROLE_ALLOWED_TABS[currentUser?.role] || ['overview'];
    if (item.targetTab && allowed.includes(item.targetTab)) {
      setActiveTab(item.targetTab);
    }
  }, [batches, currentUser?.role, handleSelectBatch]);

  useEffect(() => {
    if (currentUser && !allowedTabIds.includes(activeTab)) {
      setActiveTab(allowedTabIds[0] || 'overview');
    }
  }, [currentUser, activeTab, allowedTabIds]);

  const hasValidSession = Boolean(currentUser && jwtToken && isJwtStructurallyValid(jwtToken));

  useEffect(() => {
    if (!hasValidSession) {
      if (currentUser || jwtToken) {
        localStorage.removeItem('smartchain_jwt_token');
        localStorage.removeItem('smartchain_user');
        setCurrentUser(null);
        setJwtToken(null);
      }
      if (!AUTH_PORTAL_PATHS.has(location.pathname)) {
        navigate('/', { replace: true });
      }
      return;
    }

    if (location.pathname !== '/') {
      navigate('/', { replace: true });
    }
  }, [hasValidSession, currentUser, jwtToken, location.pathname, navigate]);

  if (!hasValidSession) {
    if (!AUTH_PORTAL_PATHS.has(location.pathname)) {
      return <Navigate to="/" replace />;
    }
    return (
      <AuthPages
        location={location}
        navigate={navigate}
        authError={authError}
        setAuthError={setAuthError}
        authLoading={authLoading}
        authView={authView}
        setAuthView={setAuthView}
        authUsername={authUsername}
        setAuthUsername={setAuthUsername}
        authPassword={authPassword}
        setAuthPassword={setAuthPassword}
        authFullName={authFullName}
        setAuthFullName={setAuthFullName}
        authPhone={authPhone}
        setAuthPhone={setAuthPhone}
        authConfirmPassword={authConfirmPassword}
        setAuthConfirmPassword={setAuthConfirmPassword}
        enterpriseLoginRole={enterpriseLoginRole}
        setEnterpriseLoginRole={setEnterpriseLoginRole}
        showPassword={showPassword}
        setShowPassword={setShowPassword}
        handleLoginSubmit={handleLoginSubmit}
        handleRegisterSubmit={handleRegisterConsumer}
        handleGoogleSignIn={handleGoogleSignIn}
      />
    );
  }

  if (currentUser.role === 'CONSUMER') {
    return (
      <ConsumerPortalPage
        currentUser={currentUser}
        handleLogout={handleLogout}
        batches={batches}
        profiles={profiles}
        selectedBatch={selectedBatch}
        setSelectedBatch={setSelectedBatch}
        isDark={isDark}
        handleToggleTheme={handleToggleTheme}
      />
    );
  }

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-[#F5EFEA] text-[#1A1A1A] antialiased selection:bg-[#F95716] selection:text-white dark:bg-[#100B08] dark:text-[#F5F5F5]">

      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -left-32 -top-32 h-[640px] w-[640px] rounded-full bg-[#F95716]/[0.11] blur-[150px] dark:bg-[#F95716]/[0.12]" />
        <div className="absolute left-[28%] top-[10%] h-[520px] w-[580px] rounded-full bg-[#EAD9CA]/75 blur-[140px] dark:bg-[#2B1D14]/55" />
        <div className="absolute -right-24 top-[6%] h-[560px] w-[560px] rounded-full bg-[#D7DEE6]/60 blur-[140px] dark:bg-[#1D242C]/45" />
        <div className="absolute bottom-[-160px] left-[36%] h-[540px] w-[640px] rounded-full bg-[#F3A871]/[0.14] blur-[150px] dark:bg-[#7A3516]/[0.18]" />
      </div>

      <div className="relative z-10 flex shrink-0">
        <Sidebar
          isSidebarCollapsed={isSidebarCollapsed}
          setIsSidebarCollapsed={setIsSidebarCollapsed}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          navItems={NAV_ITEMS}
          currentUser={currentUser}
          setShowUserProfileModal={setShowUserProfileModal}
          systemOnline={systemOnline}
          wsConnected={wsConnected}
        />
      </div>

      <div className="relative z-10 flex flex-1 flex-col overflow-hidden">

        <div className="sticky top-0 z-30 flex lg:hidden items-center justify-between gap-2 border-b border-orange-950/5 bg-[#F6F3F0]/90 px-4 py-3 backdrop-blur-xl dark:border-orange-500/10 dark:bg-[#120C08]/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-orange-950/5 bg-white text-[#F95716] shadow-sm dark:border-orange-500/10 dark:bg-[#1C140F]"
              aria-label="Mở menu điều hướng"
            >
              <Grid size={18} />
            </button>
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight text-[#1A1A1A] dark:text-[#F5F5F5] truncate">
                SmartChain
              </div>
              <div className="text-[10px] font-bold text-[#F95716] truncate">
                {selectedBatch?.batch_code || currentUser?.fullName || currentUser?.username || 'Hệ thống'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <NotificationCenter
              compact
              notifications={systemNotifications}
              batches={batches}
              readIds={readNotificationIds}
              onMarkRead={handleMarkNotificationRead}
              onMarkAllRead={handleMarkAllNotificationsRead}
              onActionClick={handleNotificationAction}
            />
            <button
              type="button"
              onClick={handleToggleTheme}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-orange-950/10 bg-white text-xs dark:border-orange-500/10 dark:bg-[#1C140F] cursor-pointer"
              title="Chuyển giao diện Sáng / Tối"
            >
              {isDark ? <Sun size={15} className="text-amber-400" /> : <Moon size={15} />}
            </button>
            <button
              type="button"
              onClick={() => setShowUserProfileModal(true)}
              className="px-2.5 py-1.5 rounded-lg bg-[#F95716]/10 text-[#F95716] text-[11px] font-semibold truncate max-w-[110px]"
            >
              {currentUser?.username || 'Hồ sơ'}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 text-rose-600 text-[11px] font-bold"
            >
              Thoát
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-sm"
              onClick={() => setMobileNavOpen(false)}
            />
            <div className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white dark:bg-[#1C140F] p-5 shadow-2xl border-r border-orange-950/5 dark:border-orange-500/10">
              <div className="flex items-center justify-between pb-4 border-b border-orange-950/5 dark:border-orange-500/10">
                <div>
                  <p className="text-base font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">SmartChain</p>
                  <p className="text-[11px] text-neutral-400">
                    {currentUser?.fullName || currentUser?.username}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  className="px-2.5 py-1 rounded-xl text-xs font-bold text-neutral-400 hover:text-[#F95716]"
                >
                  Đóng
                </button>
              </div>
              <nav className="mt-4 space-y-1.5 flex-1 overflow-y-auto">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-3.5 py-2.5 text-xs font-bold transition-all ${active
                        ? 'bg-gradient-to-r from-[#F95716] to-[#DC460A] text-white shadow-sm'
                        : 'text-neutral-600 dark:text-neutral-300 hover:bg-orange-950/[0.04] dark:hover:bg-white/5 hover:translate-x-1'
                        }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon size={17} className="shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge !== undefined && item.badge !== null && (
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${active ? 'bg-white/20 text-white' : 'bg-[#F95716]/10 text-[#F95716]'
                          }`}>
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
              <div className="pt-4 mt-3 border-t border-orange-950/5 dark:border-orange-500/10">
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    handleLogout();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-500/20 bg-red-500/10 px-3.5 py-2.5 text-xs font-bold text-red-500 hover:bg-red-500 hover:text-white transition-all"
                >
                  Đăng xuất ({currentUser?.username})
                </button>
              </div>
            </div>
          </div>
        )}

        <DesktopHeader
          isSidebarCollapsed={isSidebarCollapsed}
          setIsSidebarCollapsed={setIsSidebarCollapsed}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          searchHistory={searchHistory}
          isSearchHistoryOpen={isSearchHistoryOpen}
          setIsSearchHistoryOpen={setIsSearchHistoryOpen}
          handleExecuteSearch={handleExecuteSearch}
          handleClearSearchHistory={handleClearSearchHistory}
          batches={accessibleBatches}
          selectedBatch={selectedBatch}
          setSelectedBatch={handleSelectBatch}
          currentUser={currentUser}
          setShowUserProfileModal={setShowUserProfileModal}
          handleLogout={handleLogout}
          isDark={isDark}
          handleToggleTheme={handleToggleTheme}
          notifications={systemNotifications}
          readNotificationIds={readNotificationIds}
          onMarkNotificationRead={handleMarkNotificationRead}
          onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
          onNotificationAction={handleNotificationAction}
        />

        {systemAlert && (
          <div
            className={`mx-6 mt-4 flex items-center justify-between gap-3 rounded-lg px-5 py-3 text-sm font-semibold shadow-md transition-all ${typeof systemAlert === 'object' && systemAlert.type === 'danger'
              ? 'bg-rose-500/15 text-rose-600 border border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-400'
              : typeof systemAlert === 'object' && systemAlert.type === 'warning'
                ? 'bg-amber-500/15 text-amber-700 border border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-400'
                : 'bg-emerald-500/15 text-emerald-700 border border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-400'
              }`}
          >
            <div className="flex items-center gap-2.5">
              <AlertTriangle size={18} className="shrink-0" />
              <span>{typeof systemAlert === 'string' ? systemAlert : systemAlert.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setSystemAlert(null)}
              className="text-xs font-bold opacity-75 hover:opacity-100"
            >
              Đóng
            </button>
          </div>
        )}

        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
          {activeTab === 'overview' && (
            <OverviewPage
              batches={accessibleBatches}
              selectedBatch={selectedBatch}
              onSelectBatch={handleSelectBatch}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              selectedProfile={selectedProfile}
              latestTelemetry={latestTelemetry}
              telemetryList={telemetryList}
              relayState={relayState}
              handleToggleRelay={handleToggleRelay}
              handleOtaSync={handleOtaSync}
              setActiveTab={setActiveTab}
              blockchainVerification={blockchainVerification}
              isDark={isDark}
              tempCompliancePct={tempCompliancePct}
              gasSafetyPct={gasSafetyPct}
              calculatedTti={calculatedTti}
              currentTemp={currentTemp}
              currentHumidity={currentHumidity}
              currentGas={currentGas}
              minAllowedTemp={minAllowedTemp}
              maxAllowedTemp={maxAllowedTemp}
              maxAllowedGas={maxAllowedGas}
              ttiDisplay={ttiDisplay}
              ttiDelta={ttiDelta}
              tempStatusText={tempStatusText}
              gasStatusText={gasStatusText}
              isHistorical={isHistoricalBatch}
              tempSpikeCount={tempSpikeCount}
              currentUser={currentUser}
              downloadCassandraCsv={downloadCassandraCsv}
            />
          )}

          {activeTab === 'batches' && (
            <BatchesPage
              batches={accessibleBatches}
              onSelectBatch={handleSelectBatch}
              currentUser={currentUser}
              handleCreateBatch={handleCreateBatch}
              handleUpdateBatch={handleUpdateBatch}
              newBatchCode={newBatchCode}
              setNewBatchCode={setNewBatchCode}
              newBatchCategory={newBatchCategory}
              setNewBatchCategory={setNewBatchCategory}
              newBatchName={newBatchName}
              setNewBatchName={setNewBatchName}
              newBatchFarm={newBatchFarm}
              setNewBatchFarm={setNewBatchFarm}
              newBatchWeight={newBatchWeight}
              setNewBatchWeight={setNewBatchWeight}
              newBatchPrice={newBatchPrice}
              setNewBatchPrice={setNewBatchPrice}
              newBatchVehicle={newBatchVehicle}
              setNewBatchVehicle={setNewBatchVehicle}
              newBatchDestination={newBatchDestination}
              setNewBatchDestination={setNewBatchDestination}
              newBatchPolyFields={newBatchPolyFields}
              setNewBatchPolyFields={setNewBatchPolyFields}
              selectedBatch={selectedBatch}
              qrQuantity={qrQuantity}
              setQrQuantity={setQrQuantity}
              handleGenerateDualQr={handleGenerateDualQr}
              generatedQrs={generatedQrs}
              handleOtaSync={handleOtaSync}
              foodCategories={foodCategories}
              enterpriseUsersList={enterpriseUsersList}
              refreshCoreData={refreshCoreData}
              setSystemAlert={setSystemAlert}
            />
          )}

          {activeTab === 'iot' && (
            <ColdChainIotPage
              latestTelemetry={latestTelemetry}
              selectedBatch={selectedBatch}
              selectedProfile={selectedProfile}
              telemetryList={telemetryList}
              blockchainVerification={blockchainVerification}
              isDark={isDark}
              currentTemp={currentTemp}
              currentHumidity={currentHumidity}
              currentGas={currentGas}
              tempStatusText={tempStatusText}
              relayState={relayState}
              handleToggleRelay={handleToggleRelay}
              handleOtaSync={handleOtaSync}
              handleStartDriverTrip={handleStartDriverTrip}
              handleResumeDriverTrip={handleResumeDriverTrip}
              handleCompleteDriverTrip={handleCompleteDriverTrip}
              onClearTelemetry={() => {
                setTelemetryList([]);
                setLatestTelemetry(null);
              }}
              currentUser={currentUser}
              batches={accessibleBatches}
              onSelectBatch={handleSelectBatch}
              refreshCoreData={refreshCoreData}
              enterpriseUsersList={enterpriseUsersList}
              setSystemAlert={setSystemAlert}
            />
          )}

          {activeTab === 'qc' && (
            <QcInspectionPage
              batches={accessibleBatches}
              onSelectBatch={handleSelectBatch}
              currentUser={currentUser}
              selectedBatch={selectedBatch}
              handleRunQcAudit={handleRunQcAudit}
              qcAuditResult={qcAuditResult}
              calculatedTti={calculatedTti}
              qcSignatureNote={qcSignatureNote}
              setQcSignatureNote={setQcSignatureNote}
              handleApproveQc={handleApproveQc}
            />
          )}

          {activeTab === 'shelf' && (
            <ShelfFefoPosPage
              batches={accessibleBatches}
              selectedBatch={selectedBatch}
              onSelectBatch={handleSelectBatch}
              currentUser={currentUser}
              scannerActive={scannerActive}
              setScannerActive={setScannerActive}
              posSerialInput={posSerialInput}
              setPosSerialInput={setPosSerialInput}
              handlePosCheckout={handlePosCheckout}
              posCheckoutResult={posCheckoutResult}
              handleStockShelf={handleStockShelf}
              fefoQueues={fefoQueues}
            />
          )}

          {activeTab === 'trace' && (
            <BlockchainTracePage
              batches={accessibleBatches}
              onSelectBatch={handleSelectBatch}
              currentUser={currentUser}
              selectedBatch={selectedBatch}
              recallReason={recallReason}
              setRecallReason={setRecallReason}
              handleEmergencyRecall={handleEmergencyRecall}
              recallResult={recallResult}
            />
          )}

          {activeTab === 'users' && (
            <UserManagementPage
              userFilterRole={userFilterRole}
              setUserFilterRole={setUserFilterRole}
              userSearchQuery={userSearchQuery}
              setUserSearchQuery={setUserSearchQuery}
              enterpriseUsersList={enterpriseUsersList}
              setSelectedUserDetail={setSelectedUserDetail}
              loadEnterpriseUsers={loadEnterpriseUsers}
              newEnterpriseRole={newEnterpriseRole}
              setNewEnterpriseRole={setNewEnterpriseRole}
              newEnterpriseUsername={newEnterpriseUsername}
              setNewEnterpriseUsername={setNewEnterpriseUsername}
              newEnterprisePassword={newEnterprisePassword}
              setNewEnterprisePassword={setNewEnterprisePassword}
              newEnterpriseFullName={newEnterpriseFullName}
              setNewEnterpriseFullName={setNewEnterpriseFullName}
              newEnterprisePhone={newEnterprisePhone}
              setNewEnterprisePhone={setNewEnterprisePhone}
              newEnterpriseIdentityCard={newEnterpriseIdentityCard}
              setNewEnterpriseIdentityCard={setNewEnterpriseIdentityCard}
              newEnterpriseAssignedEntity={newEnterpriseAssignedEntity}
              setNewEnterpriseAssignedEntity={setNewEnterpriseAssignedEntity}
              newEnterpriseNotes={newEnterpriseNotes}
              setNewEnterpriseNotes={setNewEnterpriseNotes}
              newEnterpriseDept={newEnterpriseDept}
              setNewEnterpriseDept={setNewEnterpriseDept}
              handleCreateEnterpriseUser={handleCreateEnterpriseUser}
            />
          )}

          {activeTab === 'admin' && (
            <AdminSystemPage
              nosqlOverview={nosqlOverview}
              profiles={profiles}
              onRefreshNoSql={refreshCoreData}
            />
          )}
        </main>
      </div>

      <UserProfileModal
        showUserProfileModal={showUserProfileModal}
        setShowUserProfileModal={setShowUserProfileModal}
        currentUser={currentUser}
        handleLogout={handleLogout}
      />

      <UserDetailModal
        selectedUserDetail={selectedUserDetail}
        setSelectedUserDetail={setSelectedUserDetail}
        currentUser={currentUser}
        handleToggleStatus={handleToggleUserStatus}
        handleDeleteEnterpriseUser={handleDeleteUserSubmit}
        handleSaveUserDetail={handleUpdateUserSubmit}
        handleResetUserPassword={handleResetUserPassword}
      />
    </div>
  );
}
