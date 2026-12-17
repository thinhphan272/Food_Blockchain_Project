import React from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import { MapContainer, TileLayer, Polyline, CircleMarker, Marker, Popup, Tooltip as LeafletTooltip, useMap } from 'react-leaflet';

import { Maximize, Minimize, Truck, Activity } from './MomentumIcons';

function MapResizer() {
  const map = useMap();
  React.useEffect(() => {
    const runResize = () => {
      try {
        map.invalidateSize();
      } catch (e) { }
    };
    const t1 = setTimeout(runResize, 50);
    const t2 = setTimeout(runResize, 220);
    const t3 = setTimeout(runResize, 450);
    window.addEventListener('resize', runResize);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      window.removeEventListener('resize', runResize);
    };
  }, [map]);
  return null;
}

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

class ChartCanvasErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }
  componentDidCatch(err) {
    console.warn('[ChartCanvasErrorBoundary] Caught canvas error:', err);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center p-8 text-center min-h-[340px] w-full bg-neutral-50/50 dark:bg-white/[0.01] rounded-lg border border-dashed border-neutral-300 dark:border-neutral-800">
          <Activity size={24} className="text-[#F95716] mb-2" />
          <h4 className="text-sm font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">Biểu đồ vi khí hậu đang nạp dữ liệu</h4>
          <p className="text-xs text-neutral-400 mt-1">Dữ liệu telemetry của lô hàng đang được đồng bộ.</p>
        </div>
      );
    }
    return this.props.children;
  }
}

export function sampleFullJourneyTelemetry(telemetryList = [], maxPoints = 45) {
  const arr = Array.isArray(telemetryList) ? [...telemetryList] : [];
  arr.sort((a, b) => {
    const ta = new Date(a?.recorded_at || a?.timestamp || 0).getTime() || 0;
    const tb = new Date(b?.recorded_at || b?.timestamp || 0).getTime() || 0;
    return ta - tb;
  });
  if (arr.length <= maxPoints) return arr;
  const keepIndices = new Set([0, arr.length - 1]);
  const uniformCount = Math.max(2, maxPoints - 8);
  for (let k = 1; k < uniformCount - 1; k++) {
    keepIndices.add(Math.round((k * (arr.length - 1)) / (uniformCount - 1)));
  }
  for (let i = 0; i < arr.length && keepIndices.size < maxPoints; i++) {
    const breached = Boolean(arr[i]?.is_breached ?? arr[i]?.isBreached ?? (arr[i]?.alert_triggered && arr[i]?.alert_triggered !== 'NORMAL'));
    if (breached) keepIndices.add(i);
  }
  return Array.from(keepIndices).sort((a, b) => a - b).map((idx) => arr[idx]);
}

export function DualAxisTelemetryChart({ telemetryList = [], profile = null, isDark = false }) {
  const ordered = React.useMemo(() => sampleFullJourneyTelemetry(telemetryList, 45), [telemetryList]);

  const hasMinTemp = profile?.minTemp != null && Number.isFinite(Number(profile.minTemp));
  const hasMaxTemp = profile?.maxTemp != null && Number.isFinite(Number(profile.maxTemp));
  const minTemp = hasMinTemp ? Number(profile.minTemp) : null;
  const maxTemp = hasMaxTemp ? Number(profile.maxTemp) : null;
  const gasType = profile?.gasType || 'GAS';
  const hasMaxGas = gasType !== 'NONE' && profile?.maxGas != null && Number.isFinite(Number(profile.maxGas)) && Number(profile.maxGas) > 0;
  const maxGas = hasMaxGas ? Number(profile.maxGas) : null;

  if (ordered.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center min-h-[340px] w-full bg-neutral-50/50 dark:bg-white/[0.01] rounded-lg border border-dashed border-neutral-300 dark:border-neutral-800">
        <div className="w-12 h-12 rounded-lg bg-orange-500/10 text-[#F95716] flex items-center justify-center mb-3">
          <Activity size={24} />
        </div>
        <h4 className="text-sm font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
          Chưa có dữ liệu vi khí hậu hành trình
        </h4>
        <p className="text-xs text-neutral-400 max-w-sm mt-1">
          Dữ liệu nhiệt độ và khí sinh học sẽ được cảm biến IoT ESP32 tự động ghi nhận và đồng bộ trực tiếp khi xe lạnh xuất bến.
        </p>
      </div>
    );
  }

  const labels = ordered.map((item, idx) => {
    const ts = item.recorded_at || item.timestamp;
    if (!ts) {
      return `Mẫu #${idx + 1}`;
    }
    try {
      const d = new Date(ts);
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const hours = String(d.getHours()).padStart(2, '0');
      const minutes = String(d.getMinutes()).padStart(2, '0');
      const seconds = String(d.getSeconds()).padStart(2, '0');
      return `${day}/${month} ${hours}:${minutes}:${seconds}`;
    } catch {
      return `Mẫu #${idx + 1}`;
    }
  });

  const textColor = isDark ? '#A3A3A3' : '#737373';
  const gridColor = isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.05)';

  const data = {
    labels: labels,
    datasets: [
      {
        label: 'Nhiệt độ Thực tế (°C)',
        data: ordered.map((d) => {
          const raw = d.temperature ?? d.temp;
          return raw != null && Number.isFinite(Number(raw)) ? Number(raw) : null;
        }),
        borderColor: '#F95716',
        backgroundColor: (context) => {
          const ctx = context?.chart?.ctx;
          if (!ctx) return 'rgba(249, 87, 22, 0.15)';
          try {
            const gradient = ctx.createLinearGradient(0, 0, 0, 280);
            gradient.addColorStop(0, 'rgba(249, 87, 22, 0.28)');
            gradient.addColorStop(1, 'rgba(249, 87, 22, 0.00)');
            return gradient;
          } catch {
            return 'rgba(249, 87, 22, 0.15)';
          }
        },
        yAxisID: 'yTemp',
        tension: 0.35,
        fill: true,
        pointRadius: 4,
        pointHoverRadius: 6,
        pointBackgroundColor: '#F95716',
        pointBorderColor: isDark ? '#1C140F' : '#FFFFFF',
        pointBorderWidth: 2,
        borderWidth: 2.8,
      },
      ...(hasMaxTemp
        ? [
          {
            label: `Ngưỡng Trần (${maxTemp}°C)`,
            data: labels.map(() => maxTemp),
            borderColor: '#EF4444',
            borderDash: [5, 4],
            yAxisID: 'yTemp',
            pointRadius: 0,
            borderWidth: 1.5,
            fill: false,
          },
        ]
        : []),
      ...(hasMinTemp
        ? [
          {
            label: `Ngưỡng Sàn (${minTemp}°C)`,
            data: labels.map(() => minTemp),
            borderColor: '#0284C7',
            borderDash: [4, 4],
            yAxisID: 'yTemp',
            pointRadius: 0,
            borderWidth: 1.5,
            fill: false,
          },
        ]
        : []),
      {
        label: 'Độ ẩm (%)',
        data: ordered.map((d) => {
          const raw = d.humidity ?? d.hum;
          return raw != null && Number.isFinite(Number(raw)) ? Number(raw) : null;
        }),
        borderColor: '#0EA5E9',
        backgroundColor: 'rgba(14, 165, 233, 0.08)',
        yAxisID: 'yGas',
        tension: 0.35,
        pointRadius: 3,
        pointHoverRadius: 5,
        pointBackgroundColor: '#0EA5E9',
        borderWidth: 2.1,
        borderDash: [3, 2],
        order: 1,
      },
      {
        label: `Khí ${gasType} (ppm)`,
        data: ordered.map((d) => {
          const raw = d.gas_ppm ?? d.gas_value ?? d.gasPpm ?? d.gas;
          return raw != null && Number.isFinite(Number(raw)) ? Number(raw) : null;
        }),
        borderColor: '#8B5CF6',
        backgroundColor: 'rgba(139, 92, 246, 0.12)',
        yAxisID: 'yGas',
        tension: 0.35,
        pointRadius: 4,
        pointHoverRadius: 6,
        pointBackgroundColor: '#8B5CF6',
        pointBorderColor: isDark ? '#1C140F' : '#FFFFFF',
        pointBorderWidth: 1.8,
        borderWidth: 2.6,
        order: 0,
      },
      ...(hasMaxGas
        ? [
          {
            label: `Ngưỡng Khí (${maxGas} ppm)`,
            data: labels.map(() => maxGas),
            borderColor: '#A855F7',
            borderDash: [5, 4],
            yAxisID: 'yGas',
            pointRadius: 0,
            borderWidth: 1.4,
            fill: false,
            order: 3,
          },
        ]
        : []),
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    animation: {
      duration: 250,
    },
    interaction: {
      mode: 'index',
      intersect: false,
    },
    plugins: {
      legend: {
        position: 'top',
        labels: {
          usePointStyle: true,
          boxWidth: 8,
          color: isDark ? '#E5E5E5' : '#1A1A1A',
          font: { family: "'Inter', sans-serif", size: 11, weight: '500' },
        },
      },
      tooltip: {
        backgroundColor: isDark ? '#1C140F' : '#1A1A1A',
        titleColor: '#FFFFFF',
        bodyColor: '#FFFFFF',
        borderColor: isDark ? 'rgba(249,87,22,0.3)' : 'transparent',
        borderWidth: 1,
        titleFont: { family: "'Inter', sans-serif", size: 12, weight: '600' },
        bodyFont: { family: "'IBM Plex Mono', monospace", size: 11 },
        padding: 10,
        cornerRadius: 12,
      },
    },
    scales: {
      x: {
        grid: { color: gridColor },
        ticks: {
          color: textColor,
          font: { family: "'IBM Plex Mono', monospace", size: 10 },
          maxRotation: 0,
        },
      },
      yTemp: {
        type: 'linear',
        display: true,
        position: 'left',
        suggestedMin: minTemp != null ? minTemp - 0.5 : undefined,
        suggestedMax: maxTemp != null ? maxTemp + 0.5 : undefined,
        grace: '10%',
        title: {
          display: true,
          text: 'Nhiệt độ (°C)',
          font: { family: "'Inter', sans-serif", size: 11, weight: '600' },
          color: '#F95716',
        },
        grid: { color: gridColor },
        ticks: { color: textColor },
      },
      yGas: {
        type: 'linear',
        display: true,
        position: 'right',
        suggestedMin: 0,
        suggestedMax: Math.max(100, (profile?.maxGas || 30) * 1.3),
        title: {
          display: true,
          text: `Độ ẩm (%) & Khí ${gasType} (ppm)`,
          font: { family: "'Inter', sans-serif", size: 11, weight: '600' },
          color: '#8B5CF6',
        },
        grid: { drawOnChartArea: false },
        ticks: { color: textColor },
      },
    },
  };

  const chartKey = `chart-${isDark ? 'dark' : 'light'}`;
  const chartResetKey = `${ordered.length}-${ordered[ordered.length - 1]?.recorded_at || ordered[ordered.length - 1]?.timestamp || ''}-${profile?.categoryCode || ''}`;

  return (
    <div className="w-full h-[380px] sm:h-[420px]">
      <ChartCanvasErrorBoundary resetKey={chartResetKey}>
        <Line key={chartKey} data={data} options={options} />
      </ChartCanvasErrorBoundary>
    </div>
  );
}

const VIETNAM_ORIGIN_COORDS = [
  { keywords: ['cầu đất', 'tuyền lâm', 'bio-fresh'], coords: [11.88225, 108.55748], label: 'Cầu Đất Farm, Xuân Trường, Đà Lạt' },
  { keywords: ['dalatmilk', 'tu tra', 'bò sữa'], coords: [11.74509, 108.42655], label: 'Dalatmilk Farm, Tu Tra, Đơn Dương' },
  { keywords: ['organica', 'đơn dương', 'don duong', 'organik'], coords: [11.76009, 108.49022], label: 'Organica, Thạnh Mỹ, Đơn Dương, Lâm Đồng' },
  { keywords: ['bảo lộc', 'bao loc'], coords: [11.54608, 107.80950], label: 'P. B\'Lao, Bảo Lộc, Lâm Đồng' },
  { keywords: ['dalat hasfarm', 'nguyên tử lực', 'đà lạt', 'da lat', 'lâm đồng', 'lam dong', 'langbiang'], coords: [11.96437, 108.45276], label: 'Dalat Hasfarm, 450 Nguyên Tử Lực, Đà Lạt' },
  { keywords: ['nha trang', 'khánh hòa', 'khanh hoa', 'cam ranh', 'vân phong', 'vạn giã'], coords: [12.69280, 109.22360], label: 'Vịnh Vân Phong, Vạn Giã, Khánh Hòa' },
  { keywords: ['thành đạt', 'đắk lắk', 'dak lak', 'buôn ma thuột', 'buon ma thuot', 'cư m\'gar'], coords: [12.89592, 108.06965], label: 'HTX Thành Đạt, Cư M\'gar, Đắk Lắk' },
  { keywords: ['ba mọi', 'ninh thuận', 'ninh thuan', 'phan rang', 'ninh phước'], coords: [11.56446, 108.98135], label: 'Vườn Nho Ba Mọi, Ninh Phước, Ninh Thuận' },
  { keywords: ['bình phước', 'binh phuoc', 'cpv', 'chơn thành', 'becamex'], coords: [11.44957, 106.64807], label: 'CPV Food, KCN Becamex, Chơn Thành, Bình Phước' },
  { keywords: ['tây ninh', 'tay ninh', 'baf', 'tân châu'], coords: [11.55173, 106.17392], label: 'BaF Tây Ninh, Tân Châu, Tây Ninh' },
  { keywords: ['long an', 'đức hòa', 'tân đức', 'bến lức', 'meatdeli'], coords: [10.88407, 106.39812], label: 'MEATDeli Sài Gòn, KCN Tân Đức, Long An' },
  { keywords: ['lái thiêu', 'bình dương', 'binh duong', 'thuận an', 'central kitchen'], coords: [10.88043, 106.69864], label: 'Lái Thiêu, Thuận An, Bình Dương' },
  { keywords: ['lothamilk', 'long thành', 'tam phước', 'đồng nai', 'dong nai'], coords: [10.86070, 106.92749], label: 'Lothamilk, Tam Phước, Đồng Nai' },
  { keywords: ['tân phú', 'tan phu', 'cầu tre', 'lương thế vinh'], coords: [10.76226, 106.62889], label: 'CJ Cầu Tre, 125/208 Lương Thế Vinh, Tân Phú' },
  { keywords: ['scsc', 'tân sơn nhất', 'tan son nhat', 'tân bình'], coords: [10.81581, 106.66780], label: 'SCSC Tân Sơn Nhất, Tân Bình, TP.HCM' },
  { keywords: ['cái bè', 'hòa lộc', 'bến tre', 'ben tre', 'tiền giang', 'tien giang', 'cần thơ', 'can tho', 'đồng tháp', 'dong thap', 'miền tây'], coords: [10.33916, 106.03906], label: 'HTX Xoài Cát Hòa Lộc, Cái Bè, Tiền Giang' },
  { keywords: ['hiệp phước', 'nhà bè'], coords: [10.64817, 106.74044], label: 'KCN Thủy sản Hiệp Phước, Nhà Bè, TP.HCM' },
  { keywords: ['cát lái', 'cat lai', 'tân cảng', 'biển đông', 'sài gòn', 'hcm', 'tp.hcm', 'quận'], coords: [10.77431, 106.77094], label: 'Tân Cảng Cát Lái, 1295B Nguyễn Thị Định, Thủ Đức' },
];

const VIETNAM_DEST_COORDS = [
  { keywords: ['huỳnh tấn phát'], coords: [10.71223, 106.73630] },
  { keywords: ['tân phong', 'sc vivocity', 'vivocity', 'phú mỹ hưng', 'nguyễn văn linh'], coords: [10.72994, 106.70339] },
  { keywords: ['quang trung', 'gò vấp'], coords: [10.83482, 106.66401] },
  { keywords: ['thắng lợi', 'trường chinh', 'tân phú', 'tân bình'], coords: [10.81805, 106.63075] },
  { keywords: ['xa lộ hà nội', 'thủ đức', 'hiệp phú'], coords: [10.84823, 106.77457] },
  { keywords: ['cống quỳnh', 'quận 1'], coords: [10.76745, 106.68637] },
  { keywords: ['nguyễn đình chiểu', 'quận 3'], coords: [10.78124, 106.69311] },
  { keywords: ['quận 7'], coords: [10.71223, 106.73630] },
];

export function resolveCanonicalDistanceKm(farmName = '', destStore = '') {
  const farm = String(farmName || '').toLowerCase();
  const dest = String(destStore || '').toLowerCase();
  if (farm.includes('cầu đất') || farm.includes('tuyền lâm') || farm.includes('bio-fresh')) return 311;
  if (farm.includes('dalat hasfarm') || farm.includes('đà lạt') || farm.includes('langbiang')) return 301;
  if (farm.includes('dalatmilk') || farm.includes('tu tra') || farm.includes('bò sữa')) return 274;
  if (farm.includes('organica') || farm.includes('đơn dương')) return 282;
  if (farm.includes('bảo lộc')) return 186;
  if (farm.includes('nha trang') || farm.includes('vân phong') || farm.includes('khánh hòa')) return 445;
  if (farm.includes('ba mọi') || farm.includes('ninh thuận') || farm.includes('ninh phước')) return 309;
  if (farm.includes('thành đạt') || farm.includes('đắk lắk') || farm.includes('cư m\'gar')) return 384;
  if (farm.includes('bình phước') || farm.includes('cpv') || farm.includes('chơn thành')) {
    return dest.includes('quang trung') || dest.includes('gò vấp') ? 85 : 84;
  }
  if (farm.includes('tây ninh') || farm.includes('baf') || farm.includes('tân châu')) return 111;
  if (farm.includes('lothamilk') || farm.includes('long thành') || farm.includes('đồng nai')) {
    return dest.includes('thủ đức') || dest.includes('xa lộ hà nội') ? 22 : 36;
  }
  if (farm.includes('long an') || farm.includes('đức hòa') || farm.includes('tân đức') || farm.includes('meatdeli')) {
    if (dest.includes('huỳnh tấn phát')) return 48;
    if (dest.includes('nguyễn đình chiểu') || dest.includes('quận 3')) return 41;
    return 44;
  }
  if (farm.includes('lái thiêu') || farm.includes('bình dương') || farm.includes('thuận an') || farm.includes('central kitchen')) {
    if (dest.includes('huỳnh tấn phát')) return 24;
    if (dest.includes('quang trung') || dest.includes('gò vấp')) return 11;
    return 17;
  }
  if (farm.includes('cái bè') || farm.includes('hòa lộc') || farm.includes('tiền giang') || farm.includes('mekong')) return 104;
  if (farm.includes('hiệp phước') || farm.includes('nhà bè')) {
    return dest.includes('huỳnh tấn phát') ? 10 : 12;
  }
  if (farm.includes('cát lái') || farm.includes('tân cảng') || farm.includes('biển đông')) return 11;
  if (farm.includes('tân phú') || farm.includes('cầu tre')) {
    return dest.includes('thắng lợi') || dest.includes('tân phú') ? 7 : 13;
  }
  if (farm.includes('scsc') || farm.includes('tân sơn nhất') || farm.includes('tân bình')) {
    return dest.includes('nguyễn đình chiểu') || dest.includes('quận 3') ? 6 : 9;
  }
  return 0;
}

function computeHaversineKm(c1, c2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(c2[0] - c1[0]);
  const dLon = toRad(c2[1] - c1[1]);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(c1[0])) * Math.cos(toRad(c2[0])) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.max(9, Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 1.25));
}

export function getRouteForBatch(batchCode, batch = null) {
  const tj = batch?.transportJourney || batch?.transport_journey || {};
  const farmName = (batch?.farm_name || batch?.farmName || '').trim();
  const destStoreRaw = (tj.destination_store || '').trim();
  const destStore = (!destStoreRaw || destStoreRaw === 'Kho Tiếp Nhận Siêu Thị' || destStoreRaw === 'Siêu Thị Co.opmart Quận 7')
    ? 'Co.opmart Huỳnh Tấn Phát (Quận 7)'
    : destStoreRaw;
  const dbDistanceKm = Number(tj.distance_km || 0);
  const canonicalKm = resolveCanonicalDistanceKm(farmName, destStore);

  const parseCoords = (val) => {
    const isValidGeo = (lat, lng) =>
      lat != null && lat !== '' && lng != null && lng !== '' &&
      Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) &&
      Math.abs(Number(lat)) > 0.001 && Math.abs(Number(lng)) > 0.001;
    if (Array.isArray(val) && val.length >= 2 && isValidGeo(val[0], val[1])) {
      return [Number(val[0]), Number(val[1])];
    }
    if (val && typeof val === 'object') {
      const lat = val.lat ?? val.latitude;
      const lng = val.lng ?? val.longitude;
      if (isValidGeo(lat, lng)) {
        return [Number(lat), Number(lng)];
      }
    }
    return null;
  };

  const normFarm = farmName.toLowerCase();
  const matchedOrigin = VIETNAM_ORIGIN_COORDS.find((loc) =>
    loc.keywords.some((kw) => normFarm.includes(kw))
  );
  const originCoords =
    parseCoords(batch?.origin_coords) ||
    parseCoords(tj?.origin_coords) ||
    (matchedOrigin ? matchedOrigin.coords : [11.96437, 108.45276]);

  const normDest = destStore.toLowerCase();
  const matchedDest = VIETNAM_DEST_COORDS.find((loc) =>
    loc.keywords.some((kw) => normDest.includes(kw))
  );
  const destCoords =
    parseCoords(batch?.dest_coords) ||
    parseCoords(tj?.dest_coords) ||
    (matchedDest ? matchedDest.coords : [10.71223, 106.73630]);

  const midCoords = [
    Number(((originCoords[0] + destCoords[0]) / 2).toFixed(4)),
    Number(((originCoords[1] + destCoords[1]) / 2).toFixed(4)),
  ];
  const originLabel = farmName || 'Cơ sở sản xuất';
  const destLabel = destStore || 'Co.opmart Huỳnh Tấn Phát (Quận 7)';
  const computedKm = dbDistanceKm > 0 ? dbDistanceKm : (canonicalKm > 0 ? canonicalKm : computeHaversineKm(originCoords, destCoords));

  return {
    routeName: `${originLabel} → ${destLabel} (${computedKm} km)`,
    highway: `${computedKm} km • Hành lang Logistics Chuỗi Lạnh Quốc Gia`,
    totalKm: computedKm,
    center: midCoords,
    zoom: computedKm > 400 ? 6 : computedKm > 150 ? 7 : 10,
    coords: [originCoords, midCoords, destCoords],
    checkpoints: [
      { name: originLabel, coords: originCoords, type: 'origin', time: 'Xuất phát', note: 'Điểm xuất bến • Niêm phong chuỗi lạnh' },
      { name: 'Trạm Trung Chuyển Tuyến Lạnh', coords: midCoords, type: 'waypoint', time: 'Giữa tuyến', note: 'Kiểm soát vi khí hậu IoT liên tục' },
      { name: destLabel, coords: destCoords, type: 'destination', time: 'Điểm đích', note: 'Cổng tiếp nhận KCS siêu thị' },
    ],
  };
}

const ROAD_ROUTE_CACHE = new Map();
const ROAD_ROUTE_INFLIGHT = new Map();

function buildRoadCacheKey(origin, dest) {
  if (!origin || !dest) return '';
  return `${Number(origin[0]).toFixed(4)},${Number(origin[1]).toFixed(4)}->${Number(dest[0]).toFixed(4)},${Number(dest[1]).toFixed(4)}`;
}

function downsampleRoadCoords(rawCoords, maxPoints = 15000) {
  if (!Array.isArray(rawCoords) || rawCoords.length <= maxPoints) return rawCoords || [];
  const step = Math.ceil(rawCoords.length / maxPoints);
  const out = [];
  for (let i = 0; i < rawCoords.length; i += step) {
    out.push(rawCoords[i]);
  }
  const last = rawCoords[rawCoords.length - 1];
  if (out[out.length - 1] !== last) {
    out.push(last);
  }
  return out;
}

export async function fetchRealRoadRoute(originCoords, destCoords) {
  const key = buildRoadCacheKey(originCoords, destCoords);
  if (!key) return null;
  if (ROAD_ROUTE_CACHE.has(key)) return ROAD_ROUTE_CACHE.get(key);

  try {
    const cachedStr = localStorage.getItem(`smartchain_osrm_v2_${key}`);
    if (cachedStr) {
      const parsed = JSON.parse(cachedStr);
      if (Array.isArray(parsed) && parsed.length > 2) {
        ROAD_ROUTE_CACHE.set(key, parsed);
        return parsed;
      }
    }
  } catch (e) { }

  if (ROAD_ROUTE_INFLIGHT.has(key)) {
    return ROAD_ROUTE_INFLIGHT.get(key);
  }

  const p = (async () => {
    try {
      const oLat = Number(originCoords[0]);
      const oLng = Number(originCoords[1]);
      const dLat = Number(destCoords[0]);
      const dLng = Number(destCoords[1]);
      const url = `https://router.project-osrm.org/route/v1/driving/${oLng},${oLat};${dLng},${dLat}?overview=full&geometries=geojson&continue_straight=true`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const json = await res.json();
      const raw = json?.routes?.[0]?.geometry?.coordinates;
      if (!Array.isArray(raw) || raw.length < 2) return null;
      const latLngs = downsampleRoadCoords(
        raw.map(([lng, lat]) => [Number(lat.toFixed(6)), Number(lng.toFixed(6))]),
        15000
      );
      ROAD_ROUTE_CACHE.set(key, latLngs);
      try {
        localStorage.setItem(`smartchain_osrm_v2_${key}`, JSON.stringify(latLngs));
      } catch (e) { }
      return latLngs;
    } catch (e) {
      return null;
    } finally {
      ROAD_ROUTE_INFLIGHT.delete(key);
    }
  })();

  ROAD_ROUTE_INFLIGHT.set(key, p);
  return p;
}

export function useRoadRoute(originCoords, destCoords, enabled = true) {
  const key = buildRoadCacheKey(originCoords, destCoords);
  const [roadCoords, setRoadCoords] = React.useState(() => {
    if (!enabled || !key) return null;
    if (ROAD_ROUTE_CACHE.has(key)) return ROAD_ROUTE_CACHE.get(key);
    return null;
  });

  React.useEffect(() => {
    if (!enabled || !key) {
      setRoadCoords(null);
      return;
    }
    if (ROAD_ROUTE_CACHE.has(key)) {
      setRoadCoords(ROAD_ROUTE_CACHE.get(key));
      return;
    }
    let cancelled = false;
    fetchRealRoadRoute(originCoords, destCoords).then((coords) => {
      if (!cancelled && Array.isArray(coords) && coords.length > 2) {
        setRoadCoords(coords);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [key, enabled]);

  return roadCoords;
}

function buildCumulativeDistances(coords) {
  const cum = [0];
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const dLat = coords[i][0] - coords[i - 1][0];
    const avgLatRad = (((coords[i][0] + coords[i - 1][0]) * 0.5) * Math.PI) / 180;
    const dLon = (coords[i][1] - coords[i - 1][1]) * Math.cos(avgLatRad);
    total += Math.hypot(dLat, dLon);
    cum.push(total);
  }
  return { cum, total };
}

function computeBearingDeg(p1, p2) {
  if (!p1 || !p2) return 0;
  const dLat = p2[0] - p1[0];
  const avgLatRad = (((p1[0] + p2[0]) * 0.5) * Math.PI) / 180;
  const dLon = (p2[1] - p1[1]) * Math.cos(avgLatRad);
  if (Math.abs(dLat) < 1e-8 && Math.abs(dLon) < 1e-8) return 0;
  return (Math.atan2(dLon, dLat) * 180) / Math.PI;
}

export function getRoadPointAndBearing(coords, progress) {
  if (!coords || coords.length === 0) {
    return { position: [10.76, 106.69], bearingDeg: 0, traveledCoords: [], remainingCoords: [] };
  }
  if (coords.length === 1) {
    return { position: coords[0], bearingDeg: 0, traveledCoords: coords, remainingCoords: coords };
  }
  const p = Math.max(0, Math.min(1, Number(progress) || 0));
  if (p <= 0) {
    const lookIdx = Math.min(3, coords.length - 1);
    return {
      position: coords[0],
      bearingDeg: computeBearingDeg(coords[0], coords[lookIdx]),
      traveledCoords: [coords[0]],
      remainingCoords: coords,
    };
  }
  if (p >= 1) {
    const backIdx = Math.max(0, coords.length - 4);
    return {
      position: coords[coords.length - 1],
      bearingDeg: computeBearingDeg(coords[backIdx], coords[coords.length - 1]),
      traveledCoords: coords,
      remainingCoords: [coords[coords.length - 1]],
    };
  }

  const { cum, total } = buildCumulativeDistances(coords);
  if (total <= 0) {
    return { position: coords[0], bearingDeg: 0, traveledCoords: [coords[0]], remainingCoords: coords };
  }
  const targetDist = p * total;
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= targetDist) lo = mid;
    else hi = mid;
  }
  const segLen = cum[lo + 1] - cum[lo];
  const frac = segLen > 1e-12 ? (targetDist - cum[lo]) / segLen : 0;
  const lat = coords[lo][0] + frac * (coords[lo + 1][0] - coords[lo][0]);
  const lng = coords[lo][1] + frac * (coords[lo + 1][1] - coords[lo][1]);
  const pos = [Number(lat.toFixed(6)), Number(lng.toFixed(6))];

  const aheadIdx = Math.min(coords.length - 1, lo + 2);
  const behindIdx = Math.max(0, lo - 1);
  const bearingDeg = computeBearingDeg(coords[behindIdx], coords[aheadIdx]);

  return {
    position: pos,
    bearingDeg,
    traveledCoords: [...coords.slice(0, lo + 1), pos],
    remainingCoords: [pos, ...coords.slice(lo + 1)],
  };
}

export function getInterpolatedPosition(coords, progress) {
  return getRoadPointAndBearing(coords, progress).position;
}

function createTruckDivIcon({ color, bearingDeg, size = 38, isMoving = false }) {
  const pulseHtml = isMoving
    ? `<span style="position:absolute;inset:-4px;border-radius:9999px;border:2px solid ${color};opacity:0.45;animation:ping 1.6s cubic-bezier(0,0,0.2,1) infinite;"></span>`
    : '';
  const html = `
    <div style="position:relative;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;">
      ${pulseHtml}
      <div style="width:${size}px;height:${size}px;border-radius:9999px;background:#FFFFFF;border:2.5px solid ${color};box-shadow:0 6px 16px rgba(15,23,42,0.28);display:flex;align-items:center;justify-content:center;transform:rotate(${Math.round(bearingDeg)}deg);transition:transform 0.22s linear;">
        <svg width="${Math.round(size * 0.62)}" height="${Math.round(size * 0.62)}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <!-- Thân thùng xe lạnh nhìn từ trên xuống (đầu xe hướng lên 12h) -->
          <rect x="6.5" y="2.5" width="11" height="5.5" rx="2" fill="${color}" />
          <rect x="7.8" y="3.5" width="8.4" height="2" rx="0.8" fill="#FFFFFF" fill-opacity="0.88" />
          <rect x="5.8" y="8.2" width="12.4" height="13.2" rx="1.8" fill="${color}" fill-opacity="0.16" stroke="${color}" stroke-width="1.6" />
          <line x1="8.5" y1="11" x2="15.5" y2="11" stroke="${color}" stroke-width="1.3" stroke-linecap="round" />
          <line x1="8.5" y1="14.5" x2="15.5" y2="14.5" stroke="${color}" stroke-width="1.3" stroke-linecap="round" />
          <line x1="8.5" y1="18" x2="15.5" y2="18" stroke="${color}" stroke-width="1.3" stroke-linecap="round" />
        </svg>
      </div>
    </div>
  `;
  return L.divIcon({
    className: 'smartchain-truck-marker',
    html,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2)],
  });
}

export function VietnamColdChainMap({
  latestTelemetry = null,
  telemetryList = [],
  batchCode = '',
  batch = null,
  profile = null,
  blockchainVerification = null,
  vehiclePlate = '',
  isTripStarted = false,
  isTripDelivered = false,
  isAtDestination = false,
  isBatchAssigned = false,
  currentLat = null,
  currentLng = null,
  tripProgress = 0,
}) {
  const [isExpanded, setIsExpanded] = React.useState(false);

  React.useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsExpanded(false);
    };
    if (isExpanded) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isExpanded]);

  const hasBatchSelected = Boolean(batch && (batch.batch_code || batchCode));

  const routeData = getRouteForBatch(batchCode, batch);
  const fallbackCoords = routeData.checkpoints.map((cp) => cp.coords);
  const originCoord = fallbackCoords[0];
  const destCoord = fallbackCoords[fallbackCoords.length - 1];
  const liveRoadCoords = useRoadRoute(originCoord, destCoord, hasBatchSelected && isBatchAssigned);
  const activeRoadCoords = (Array.isArray(liveRoadCoords) && liveRoadCoords.length > 2) ? liveRoadCoords : fallbackCoords;

  const originLat = originCoord[0];
  const originLng = originCoord[1];
  const destLat = destCoord[0];
  const destLng = destCoord[1];

  const roadSample = getRoadPointAndBearing(
    activeRoadCoords,
    isTripDelivered || isAtDestination ? 1.0 : (isTripStarted ? tripProgress : 0.0)
  );
  let vehicleLat = originLat;
  let vehicleLng = originLng;
  const vehicleBearing = roadSample.bearingDeg;

  const hasValidCoords = (lat, lng) =>
    lat != null && lat !== '' && lng != null && lng !== '' &&
    Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) &&
    Math.abs(Number(lat)) > 0.001 && Math.abs(Number(lng)) > 0.001;

  if (isTripDelivered) {
    vehicleLat = destLat;
    vehicleLng = destLng;
  } else if (isTripStarted && isBatchAssigned && hasBatchSelected) {
    if (isAtDestination) {
      vehicleLat = destLat;
      vehicleLng = destLng;
    } else if (Array.isArray(liveRoadCoords) && liveRoadCoords.length > 2) {
      vehicleLat = roadSample.position[0];
      vehicleLng = roadSample.position[1];
    } else if (hasValidCoords(currentLat, currentLng)) {
      vehicleLat = Number(currentLat);
      vehicleLng = Number(currentLng);
    } else if (tripProgress > 0) {
      vehicleLat = roadSample.position[0];
      vehicleLng = roadSample.position[1];
    } else if (hasValidCoords(latestTelemetry?.latitude, latestTelemetry?.longitude)) {
      vehicleLat = Number(latestTelemetry.latitude);
      vehicleLng = Number(latestTelemetry.longitude);
    } else {
      vehicleLat = originLat;
      vehicleLng = originLng;
    }
  } else {
    vehicleLat = originLat;
    vehicleLng = originLng;
  }
  if (!Number.isFinite(vehicleLat) || !Number.isFinite(vehicleLng)) {
    vehicleLat = originLat;
    vehicleLng = originLng;
  }

  const currentTemp = latestTelemetry?.temperature ?? latestTelemetry?.temp ?? null;
  const currentGasVal = latestTelemetry?.gas_ppm ?? latestTelemetry?.gas_value ?? latestTelemetry?.gasPpm ?? null;
  const gasLabel = profile?.gasType ? `Khí ${profile.gasType}` : 'Khí sinh học MQ';
  const gasThresholdText = profile?.maxGas && Number(profile.maxGas) > 0
    ? `≤ ${profile.maxGas} ppm`
    : 'Theo quy chuẩn';
  const alertStatus = latestTelemetry?.alert_status ?? latestTelemetry?.alertTriggered ?? 'NORMAL';
  const isBreach = Boolean(alertStatus && alertStatus !== 'NORMAL');
  const batchTrans = batch?.transportJourney || batch?.transport_journey || {};
  const isChamberActive = Boolean(batchTrans.door_open || batchTrans.loading_confirmed);
  const showLiveMetrics = hasBatchSelected && isBatchAssigned && (isTripStarted || isTripDelivered || isChamberActive);

  const truckMarkerColor = isBreach
    ? '#EF4444'
    : isTripDelivered
    ? '#10B981'
    : isTripStarted
    ? '#F95716'
    : '#F59E0B';
  const isTruckMovingNow = Boolean(
    isTripStarted && !isAtDestination && !batchTrans?.trip_paused && !batchTrans?.door_open
  );
  const roundedBearing = Math.round((Number(vehicleBearing) || 0) / 3) * 3;
  const truckIconCompact = React.useMemo(
    () =>
      createTruckDivIcon({
        color: truckMarkerColor,
        bearingDeg: roundedBearing,
        size: 36,
        isMoving: isTruckMovingNow,
      }),
    [truckMarkerColor, roundedBearing, isTruckMovingNow]
  );
  const truckIconExpanded = React.useMemo(
    () =>
      createTruckDivIcon({
        color: truckMarkerColor,
        bearingDeg: roundedBearing,
        size: 42,
        isMoving: isTruckMovingNow,
      }),
    [truckMarkerColor, roundedBearing, isTruckMovingNow]
  );

  const resolvedCheckpoints = React.useMemo(() => {
    const cps = routeData.checkpoints || [];
    if (!Array.isArray(liveRoadCoords) || liveRoadCoords.length <= 2) return cps;
    const roadMid = liveRoadCoords[Math.floor(liveRoadCoords.length / 2)];
    const roadStart = liveRoadCoords[0];
    const roadEnd = liveRoadCoords[liveRoadCoords.length - 1];
    return cps.map((cp, idx) => {
      if (idx === 0 && roadStart) return { ...cp, coords: roadStart };
      if (idx === cps.length - 1 && roadEnd) return { ...cp, coords: roadEnd };
      if (cp.type === 'waypoint' && roadMid) return { ...cp, coords: roadMid };
      return cp;
    });
  }, [routeData.checkpoints, liveRoadCoords]);

  const telemetryMilestones = React.useMemo(() => {
    if (!hasBatchSelected || !isBatchAssigned) return [];
    const sorted = sampleFullJourneyTelemetry(telemetryList, 80);
    if (sorted.length === 0) return [];
    const maxPosProgress = isTripDelivered || isAtDestination
      ? 1.0
      : isTripStarted
      ? Math.max(0.05, Math.min(1.0, Number(tripProgress) || 0.5))
      : 0.0;
    const pickIndices = new Set();
    const targetSlots = Math.min(6, sorted.length);
    for (let k = 0; k < targetSlots; k++) {
      const idx = targetSlots === 1 ? 0 : Math.round((k * (sorted.length - 1)) / (targetSlots - 1));
      pickIndices.add(idx);
    }
    let extraBreaches = 0;
    for (let i = 0; i < sorted.length && extraBreaches < 2; i++) {
      const b = Boolean(sorted[i]?.is_breached ?? sorted[i]?.isBreached);
      if (b && !pickIndices.has(i)) {
        pickIndices.add(i);
        extraBreaches++;
      }
    }
    return Array.from(pickIndices).sort((a, b) => a - b).map((idx, rank, arr) => {
      const item = sorted[idx];
      const frac = sorted.length > 1 ? idx / (sorted.length - 1) : 0;
      const roadProgress = frac * maxPosProgress;
      const roadPt = getRoadPointAndBearing(activeRoadCoords, roadProgress).position;
      const tVal = item?.temperature ?? item?.temp;
      const hVal = item?.humidity ?? item?.hum;
      const gVal = item?.gas_ppm ?? item?.gas_value ?? item?.gasPpm;
      const breached = Boolean(
        item?.is_breached ??
        item?.isBreached ??
        (item?.alert_triggered && item?.alert_triggered !== 'NORMAL')
      );
      const tsRaw = item?.recorded_at || item?.timestamp;
      let tsLabel = `Mốc #${idx + 1}`;
      if (tsRaw) {
        const d = new Date(tsRaw);
        if (!Number.isNaN(d.getTime())) {
          tsLabel = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        }
      }
      const stageLabel = rank === 0
        ? 'Xuất bến'
        : rank === arr.length - 1 && (isTripDelivered || isAtDestination)
        ? 'Cập bến KCS'
        : `Mốc ${Math.round(frac * 100)}%`;
      return {
        key: `ms-${idx}-${tsRaw || rank}`,
        coords: roadPt,
        temp: tVal != null && Number.isFinite(Number(tVal)) ? Number(tVal).toFixed(1) : '--',
        hum: hVal != null && Number.isFinite(Number(hVal)) ? Number(hVal).toFixed(0) : '--',
        gas: gVal != null && Number.isFinite(Number(gVal)) ? Number(gVal).toFixed(1) : '0.0',
        isBreached: breached,
        tsLabel,
        stageLabel,
      };
    });
  }, [hasBatchSelected, isBatchAssigned, telemetryList, activeRoadCoords, isTripDelivered, isAtDestination, isTripStarted, tripProgress]);

  const renderMapCore = (expandedMode = false) => (
    <div className={`w-full h-full relative z-0 ${expandedMode ? 'min-h-[380px] lg:min-h-0' : 'min-h-[380px]'}`}>
      <MapContainer
        key={`${batchCode || 'NONE'}-${expandedMode}-${isBatchAssigned}-${hasBatchSelected}`}
        center={routeData.center}
        zoom={expandedMode ? routeData.zoom + 1 : routeData.zoom}
        scrollWheelZoom={expandedMode}
        style={{ height: '100%', width: '100%', minHeight: expandedMode ? '380px' : '380px' }}
      >
        <TileLayer
          attribution="&copy; Google Maps (VN)"
          url="https://mt{s}.google.com/vt/lyrs=m&gl=VN&hl=vi&x={x}&y={y}&z={z}"
          subdomains={['0', '1', '2', '3']}
          maxZoom={20}
        />
        <MapResizer />

        {hasBatchSelected && isBatchAssigned && (
          <>
            <Polyline
              positions={activeRoadCoords}
              pathOptions={{
                color: '#F95716',
                opacity: 0.42,
                weight: expandedMode ? 5 : 4,
                dashArray: '8, 6',
                smoothFactor: 0,
              }}
            />
            {(isTripStarted || isTripDelivered) && roadSample.traveledCoords.length > 1 && (
              <Polyline
                positions={roadSample.traveledCoords}
                pathOptions={{
                  color: '#F95716',
                  opacity: 0.95,
                  weight: expandedMode ? 5 : 4,
                  smoothFactor: 0,
                }}
              />
            )}
          </>
        )}

        {hasBatchSelected && !isBatchAssigned && (
          <CircleMarker
            center={fallbackCoords[0]}
            radius={expandedMode ? 10 : 8}
            pathOptions={{ color: '#1A1A1A', fillColor: '#9CA3AF', fillOpacity: 0.95, weight: 2.5 }}
          >
            <Popup>
              <div className="text-xs font-sans p-1">
                <strong className="text-neutral-800">Kho lưu trữ: {routeData.checkpoints[0].name}</strong>
                <div className="text-[11px] text-amber-600 font-bold mt-1">Chưa có tài xế nhận lô hàng</div>
                <div className="text-[10px] text-neutral-400 mt-0.5">Tuyến đường vận chuyển sẽ được vẽ khi xe tiếp nhận.</div>
              </div>
            </Popup>
          </CircleMarker>
        )}

        {hasBatchSelected && isBatchAssigned && (
          <>
            {resolvedCheckpoints.map((cp, idx) => {
              const isOrigin = idx === 0;
              const isDest = idx === resolvedCheckpoints.length - 1;
              const fillColor = isOrigin ? '#10B981' : isDest ? '#0284C7' : '#F59E0B';
              const radius = (isOrigin || isDest) ? (expandedMode ? 9 : 7) : 5.5;

              return (
                <CircleMarker
                  key={idx}
                  center={cp.coords}
                  radius={radius}
                  pathOptions={{ color: '#1A1A1A', fillColor, fillOpacity: 0.95, weight: 2 }}
                >
                  <Popup>
                    <div className="text-xs font-sans">
                      <strong className={isOrigin ? 'text-emerald-700' : isDest ? 'text-sky-700' : 'text-[#F95716]'}>
                        {cp.name}
                      </strong>
                      <div className="text-[11px] text-neutral-500 mt-0.5">{cp.note}</div>
                      <div className="text-[10px] text-neutral-400 tabular-nums mt-0.5">Dự kiến: {cp.time}</div>
                    </div>
                  </Popup>
                </CircleMarker>
              );
            })}

            {telemetryMilestones.map((ms) => (
              <CircleMarker
                key={ms.key}
                center={ms.coords}
                radius={expandedMode ? 6.5 : 5}
                pathOptions={{
                  color: '#FFFFFF',
                  fillColor: ms.isBreached ? '#EF4444' : '#F95716',
                  fillOpacity: 0.95,
                  weight: 2,
                }}
              >
                <LeafletTooltip
                  permanent
                  direction="top"
                  offset={[0, -6]}
                  className="smartchain-temp-tooltip"
                >
                  <span style={{
                    fontFamily: "'IBM Plex Mono', monospace",
                    fontSize: expandedMode ? '10px' : '9px',
                    fontWeight: 700,
                    color: ms.isBreached ? '#DC2626' : '#C2410C',
                  }}>
                    {ms.temp}°C
                  </span>
                </LeafletTooltip>
                <Popup>
                  <div className="text-xs font-sans space-y-0.5">
                    <div className={`font-bold ${ms.isBreached ? 'text-red-600' : 'text-[#F95716]'}`}>
                      {ms.stageLabel} &bull; {ms.temp}°C
                    </div>
                    <div className="text-[11px] text-neutral-600">
                      Độ ẩm: <strong>{ms.hum}%</strong> &bull; Khí: <strong>{ms.gas} ppm</strong>
                    </div>
                    <div className="text-[10px] text-neutral-400 tabular-nums">
                      Thời gian: {ms.tsLabel} &bull; {ms.isBreached ? 'CẢNH BÁO VI PHẠM' : 'Đạt chuẩn chuỗi lạnh'}
                    </div>
                  </div>
                </Popup>
              </CircleMarker>
            ))}

            <Marker
              position={[vehicleLat, vehicleLng]}
              icon={expandedMode ? truckIconExpanded : truckIconCompact}
            >
              <Popup>
                <div className="text-xs font-sans p-1">
                  <div className="font-bold text-[#F95716]">
                    {vehiclePlate}
                  </div>
                  <div className="text-[11px] font-semibold mt-0.5">
                    {isTripDelivered
                      ? 'Đã cập bến cổng tiếp nhận'
                      : isTripStarted
                        ? (isAtDestination
                          ? 'Đã tới bến đích'
                          : batchTrans?.door_open
                          ? 'Xe đang dừng (Mở cửa thùng xe)'
                          : batchTrans?.trip_paused
                          ? 'Xe đang tạm dừng chờ khởi hành tiếp'
                          : 'Xe đang chạy trên tuyến đường bộ')
                        : 'Xe đang đỗ tại bến xuất phát'}
                  </div>
                  <div className="mt-1">Mã lô: <strong>{batchCode}</strong></div>
                  <div>Nhiệt độ hiện tại: <strong>{showLiveMetrics && currentTemp != null ? `${currentTemp}°C` : '-- °C'}</strong></div>
                  <div className="text-[10px] text-neutral-400 tabular-nums mt-0.5">
                    Tọa độ GPS: {vehicleLat.toFixed(4)}°N, {vehicleLng.toFixed(4)}°E
                  </div>
                </div>
              </Popup>
            </Marker>
          </>
        )}
      </MapContainer>

      <div className="absolute bottom-3 left-3 z-[1000] bg-white/95 dark:bg-[#1C140F]/95 backdrop-blur-md px-3.5 py-1.5 rounded-full border border-orange-950/10 dark:border-orange-500/20 text-[11px] font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] shadow-sm flex items-center gap-2">
        <span
          className={`w-2 h-2 rounded-full ${!hasBatchSelected || !isBatchAssigned
            ? 'bg-neutral-400'
            : isTripStarted
              ? 'bg-[#F95716] animate-pulse'
              : isTripDelivered
                ? 'bg-emerald-500'
                : 'bg-amber-400'
            }`}
        />
        <span>
          {!hasBatchSelected
            ? 'Chưa chọn lô hàng'
            : !isBatchAssigned
              ? 'Chưa có tài xế nhận lô hàng'
              : routeData.routeName}
        </span>
      </div>
    </div>
  );

  return (
    <>
      <div className="w-full h-full min-h-[420px] rounded-xl overflow-hidden border border-orange-950/5 dark:border-orange-500/10 shadow-[0_8px_30px_rgb(0,0,0,0.04)] relative z-0 flex flex-col">
        <button
          type="button"
          onClick={() => setIsExpanded(true)}
          className="absolute top-3 right-3 z-[1000] bg-white/95 dark:bg-[#1C140F]/95 hover:bg-[#F95716] hover:text-white dark:hover:bg-[#F95716] text-[#F95716] backdrop-blur-md px-3.5 py-1.5 rounded-lg border border-orange-950/10 dark:border-orange-500/20 text-xs font-semibold transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
          title="Phóng to giao diện bản đồ để theo dõi toàn tuyến"
        >
          <Maximize size={13} />
          Phóng to giao diện bản đồ
        </button>
        <div className="flex-1 w-full h-full min-h-[380px]">
          {renderMapCore(false)}
        </div>
      </div>

      {isExpanded &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 w-screen h-screen z-[9999] bg-[#0E0704]/85 backdrop-blur-md flex flex-col p-3 md:p-6 animate-[fadeIn_160ms_ease-out]">

            <div className="flex flex-wrap items-center justify-between gap-4 mb-3 bg-white dark:bg-[#1C140F] px-5 py-3.5 rounded-lg border border-orange-950/10 dark:border-orange-500/20 shadow-lg shrink-0">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-orange-500/10 text-[#F95716] flex items-center justify-center font-bold">
                    <Truck size={22} />
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] flex items-center gap-2.5">
                      <span>Giám sát hành trình xe lạnh chuỗi cung ứng</span>
                      {hasBatchSelected && isBatchAssigned && isTripStarted && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 animate-pulse">
                          <span className="w-2 h-2 rounded-full bg-emerald-500" />
                          Live
                        </span>
                      )}
                    </h3>
                    {hasBatchSelected && isBatchAssigned && (
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                        {routeData.highway} &bull; {routeData.routeName}
                      </p>
                    )}
                  </div>
                </div>

                {!hasBatchSelected ? (
                  <span className="px-4 py-2 rounded-xl bg-neutral-100 dark:bg-white/5 border border-neutral-200 dark:border-white/10 text-xs font-bold text-neutral-500">
                    Chưa chọn lô hàng
                  </span>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    {isBatchAssigned && vehiclePlate ? (
                      <div className="inline-flex flex-col items-center justify-center bg-[#FFD700] border-2 border-neutral-900 rounded-xl px-4 py-1.5 shadow-sm">
                        <div className="text-[9px] font-semibold tracking-widest text-neutral-800 uppercase flex items-center gap-1">
                          <span>VIỆT NAM</span>
                          <span className="w-1 h-1 rounded-lg bg-red-600" />
                        </div>
                        <div className="tabular-nums text-lg sm:text-xl font-semibold tracking-widest text-neutral-950 leading-none mt-0.5">
                          {vehiclePlate}
                        </div>
                      </div>
                    ) : (
                      <span className="px-3.5 py-1.5 rounded-xl bg-neutral-100 dark:bg-white/5 border border-neutral-200 dark:border-white/10 text-xs font-bold text-neutral-500">
                        Chưa có tài xế nhận lô hàng
                      </span>
                    )}

                    <div className="px-4 py-2 rounded-xl bg-orange-500/10 border border-[#F95716]/30 flex items-center gap-2">
                      <span className="text-[11px] font-semibold uppercase text-neutral-500 dark:text-neutral-400">
                        Mã lô:
                      </span>
                      <span className="tabular-nums text-lg sm:text-xl font-semibold text-[#F95716]">
                        {batchCode}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsExpanded(false)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 active:scale-95 text-white text-xs font-bold transition-all shadow-sm cursor-pointer shrink-0"
                title="Thu nhỏ bản đồ (phím ESC)"
              >
                <Minimize size={15} />
                <span>Thu nhỏ bản đồ</span>
              </button>
            </div>

            <div className="flex-1 min-h-0 w-full rounded-lg overflow-hidden border border-orange-950/10 dark:border-orange-500/20 shadow-2xl relative flex flex-col lg:flex-row">
              <div className="flex-1 min-w-0 h-full min-h-[360px] lg:min-h-0">
                {renderMapCore(true)}
              </div>

              <div className="w-full lg:w-[380px] bg-white/95 dark:bg-[#1C140F]/95 backdrop-blur-md p-5 border-t lg:border-t-0 lg:border-l border-orange-950/10 dark:border-orange-500/20 flex flex-col justify-between overflow-y-auto">
                <div className="space-y-4">
                  <div>
                    <div className="text-xs font-bold text-neutral-400 uppercase tracking-wider">
                      Thông số vi khí hậu thời gian thực
                    </div>
                    <div className="grid grid-cols-2 gap-2 mt-2">
                      <div className="p-3 rounded-xl bg-orange-500/5 dark:bg-white/5 border border-orange-950/5 dark:border-orange-500/10">
                        <div className="text-[10px] font-bold text-neutral-400">Nhiệt độ thùng</div>
                        <div className="text-xl font-semibold text-[#F95716] mt-0.5">
                          {showLiveMetrics && currentTemp != null ? `${Number(currentTemp).toFixed(1)}°C` : '—'}
                        </div>
                        <div className="text-[10px] text-neutral-400 mt-0.5 font-medium">
                          {showLiveMetrics
                            ? (isBreach ? 'Cảnh báo vi phạm' : (profile ? `${profile.minTemp}°C đến ${profile.maxTemp}°C` : 'Đạt chuẩn'))
                            : !hasBatchSelected ? 'Chưa chọn lô hàng' : 'Chưa kích hoạt'}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-orange-500/5 dark:bg-white/5 border border-orange-950/5 dark:border-orange-500/10">
                        <div className="text-[10px] font-bold text-neutral-400">{gasLabel}</div>
                        <div className="text-xl font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] mt-0.5">
                          {showLiveMetrics && currentGasVal != null ? `${Number(currentGasVal).toFixed(1)} ppm` : '—'}
                        </div>
                        <div className="text-[10px] text-neutral-400 mt-0.5 font-medium">
                          {showLiveMetrics ? gasThresholdText : !hasBatchSelected ? 'Chưa chọn lô hàng' : 'Chưa kích hoạt'}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-bold text-neutral-400 uppercase tracking-wider">
                      Các trạm kiểm soát của tuyến
                    </div>
                    {!hasBatchSelected ? (
                      <div className="mt-3 p-4 rounded-xl bg-neutral-100/70 dark:bg-white/5 border border-dashed border-neutral-300 dark:border-neutral-700 text-center text-xs font-bold text-neutral-500">
                        Chưa chọn lô hàng
                      </div>
                    ) : !isBatchAssigned ? (
                      <div className="mt-3 p-4 rounded-xl bg-neutral-100/70 dark:bg-white/5 border border-dashed border-neutral-300 dark:border-neutral-700 text-center text-xs font-bold text-neutral-500">
                        Chưa có tài xế nhận lô hàng
                      </div>
                    ) : (
                      <div className="mt-3 space-y-3">
                        {routeData.checkpoints.map((cp, idx) => {
                          const isOrigin = idx === 0;
                          const isDest = idx === routeData.checkpoints.length - 1;
                          const isCurrent = isTripDelivered
                            ? isDest
                            : isTripStarted
                              ? (isAtDestination ? isDest : idx === 1)
                              : isOrigin;

                          return (
                            <div key={idx} className="flex items-start gap-2.5 text-xs">
                              <span
                                className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${isCurrent
                                  ? 'bg-[#F95716] animate-ping'
                                  : isOrigin
                                    ? 'bg-emerald-500'
                                    : isDest
                                      ? 'bg-sky-500'
                                      : 'bg-neutral-300 dark:bg-neutral-600'
                                  }`}
                              />
                              <div>
                                <div className={`font-bold ${isCurrent ? 'text-[#F95716]' : 'text-[#1A1A1A] dark:text-[#F5F5F5]'}`}>
                                  {cp.name}
                                </div>
                                <div className="text-[11px] text-neutral-400">
                                  {cp.time} &bull; {cp.note}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {hasBatchSelected && isBatchAssigned && telemetryMilestones.length > 0 && (
                      <div className="mt-4 pt-3 border-t border-orange-950/5 dark:border-orange-500/10">
                        <div className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider mb-2">
                          Các mốc nhiệt độ dọc hành trình ({telemetryMilestones.length} mốc)
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {telemetryMilestones.map((ms) => (
                            <div
                              key={ms.key}
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] ${
                                ms.isBreached
                                  ? 'border-red-500/25 bg-red-500/5 text-red-600 dark:text-red-400'
                                  : 'border-orange-950/5 dark:border-white/10 bg-orange-950/[0.02] dark:bg-white/[0.02] text-[#1A1A1A] dark:text-[#F5F5F5]'
                              }`}
                            >
                              <div className="flex items-center justify-between font-bold">
                                <span className="truncate">{ms.stageLabel}</span>
                                <span className="tabular-nums">{ms.temp}°C</span>
                              </div>
                              <div className="text-[10px] text-neutral-400 tabular-nums truncate">
                                {ms.tsLabel} &bull; {ms.hum}%
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-4 border-t border-orange-950/5 dark:border-orange-500/10 flex items-center justify-between text-xs">
                  <span className="text-neutral-400">Bảo chứng sổ cái:</span>
                  <span className="tabular-nums text-[11px] text-[#F95716] font-bold">
                    {!hasBatchSelected
                      ? 'Chưa chọn lô hàng'
                      : blockchainVerification == null
                        ? 'Đang xác thực sổ cái...'
                        : blockchainVerification.chainValid === true
                          ? `100% Khớp ECDSA (${blockchainVerification.totalBlocks ?? 0} khối)`
                          : 'CẢNH BÁO SAI LỆCH SỔ CÁI'}
                  </span>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

export function SupplyChainGraphView({ batch = {}, stages = [], latestTelemetry = null, currentTemp = null, currentGas = null }) {
  const batchStatus = (batch?.status || 'CREATED').toUpperCase();
  const farmName = batch?.farm_name || batch?.producer_name || 'Nông Trại Sản Xuất';
  const rawVehicle =
    batch?.transportJourney?.vehicle_plate ||
    batch?.transport_journey?.vehicle_plate ||
    batch?.transport_vehicle_plate ||
    batch?.vehicle_plate ||
    '';
  const hasVehicle = Boolean(rawVehicle && rawVehicle.trim() !== '' && !rawVehicle.toUpperCase().includes('CHƯA'));
  const vehicleLabel = hasVehicle ? rawVehicle : 'Chưa phân công xe';
  const rawCreatedAt = batch?.created_at || batch?.createdAt;
  const formatSafeDate = (raw, mode = 'datetime', fallback = null) => {
    if (!raw) return fallback;
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return fallback;
    return mode === 'time'
      ? d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
      : d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  };
  const createdAt = formatSafeDate(rawCreatedAt, 'datetime', 'Đã đúc Block #0');
  const latestTs = latestTelemetry?.recorded_at || latestTelemetry?.timestamp;
  const currentTime = formatSafeDate(latestTs, 'time', null);

  const isRecalled =
    batchStatus.includes('RECALL') ||
    batchStatus === 'QC_REJECTED';

  const isTransporting =
    isRecalled ||
    batchStatus === 'IN_TRANSIT' ||
    batchStatus === 'ARRIVED_AT_STORE' ||
    batchStatus === 'DELIVERED' ||
    batchStatus === 'QC_ACCEPTED' ||
    batchStatus === 'ON_SHELF' ||
    batchStatus === 'SOLD';
  const isArrivedOrLater =
    isRecalled ||
    batchStatus === 'ARRIVED_AT_STORE' ||
    batchStatus === 'DELIVERED' ||
    batchStatus === 'QC_ACCEPTED' ||
    batchStatus === 'ON_SHELF' ||
    batchStatus === 'SOLD';
  const isQcDone = batchStatus === 'QC_ACCEPTED' || batchStatus === 'ON_SHELF' || batchStatus === 'SOLD';
  const isOnShelf = batchStatus === 'ON_SHELF' || batchStatus === 'SOLD';
  const isSold = batchStatus === 'SOLD';

  const dynamicStages = [
    {
      id: 1,
      name: farmName,
      desc: `Khai báo nguồn gốc & Đúc Genesis Block (${batch?.batch_code || 'Lô hàng'}) • ${Number(batch?.total_weight_kg || batch?.weight_kg || 0).toFixed(0)} kg`,
      status: 'COMPLETED',
      time: createdAt,
    },
    {
      id: 2,
      name: `Vận chuyển xe lạnh (${vehicleLabel})`,
      desc: isRecalled
        ? 'Hoàn tất vận chuyển đến cổng tiếp nhận • Đã lưu trữ lịch sử vi khí hậu trên Blockchain'
        : isTransporting
          ? (() => {
            const rawT = currentTemp ?? latestTelemetry?.temperature ?? latestTelemetry?.temp;
            const rawG = currentGas ?? latestTelemetry?.gas_ppm ?? latestTelemetry?.gas_value;
            const hasT = rawT != null && Number.isFinite(Number(rawT));
            const gasText = rawG != null && Number.isFinite(Number(rawG)) ? `${Number(rawG).toFixed(1)} ppm` : '--';
            return hasT
              ? `Nhiệt độ ${isArrivedOrLater ? 'trung bình' : 'hiện tại'}: ${Number(rawT).toFixed(1)}°C • Khí: ${gasText}`
              : 'Đang chờ cảm biến IoT truyền gói tin vi khí hậu...';
          })()
          : hasVehicle
            ? 'Chờ tài xế khởi hành chuyến xe • Cảm biến nhiệt độ & khí ở chế độ chờ'
            : 'Chưa phân công xe vận chuyển • Cảm biến chưa kích hoạt',
      status: isArrivedOrLater ? 'COMPLETED' : batchStatus === 'IN_TRANSIT' ? 'ACTIVE' : 'PENDING',
      time: isRecalled ? 'Đã giao tới cổng' : batchStatus === 'IN_TRANSIT' ? (currentTime ? `Cập nhật ${currentTime}` : 'Đang vận chuyển') : isArrivedOrLater ? 'Đã cập bến kho' : hasVehicle ? 'Chờ rời bến' : 'Chưa phân công',
    },
    {
      id: 3,
      name: 'Cổng tiếp nhận QC siêu thị',
      desc: isRecalled
        ? 'Kiểm định không đạt chuẩn • Đã phát lệnh thu hồi khẩn cấp về nông trại'
        : isQcDone
          ? 'Đã nghiệm thu đạt chuẩn & Ký số tiếp nhận'
          : 'Chờ kiểm định đối soát chất lượng 72h',
      status: isRecalled
        ? 'REJECTED'
        : isOnShelf
          ? 'COMPLETED'
          : isQcDone
            ? 'COMPLETED'
            : batchStatus === 'ARRIVED_AT_STORE' || batchStatus === 'DELIVERED'
              ? 'ACTIVE'
              : 'PENDING',
      time: isRecalled ? 'Đã thu hồi' : isQcDone ? 'Đã nghiệm thu' : batchStatus === 'ARRIVED_AT_STORE' || batchStatus === 'DELIVERED' ? 'Chờ KCS duyệt' : 'Chờ xe đến cổng',
    },
    {
      id: 4,
      name: 'Kệ hàng thông minh FEFO',
      desc: isRecalled
        ? 'Đình chỉ nhập kệ • Toàn bộ tem niêm phong số đã bị thu hồi và hủy hiệu lực'
        : isOnShelf || isSold
          ? 'Đã hoàn tất lên quầy kệ • Sắp xếp tối ưu hạn dùng FEFO'
          : 'Chờ phân luồng nhập quầy kệ',
      status: isRecalled ? 'BLOCKED' : (isOnShelf || isSold) ? 'COMPLETED' : 'PENDING',
      time: isRecalled ? 'Đã hủy' : (isOnShelf || isSold) ? 'Đã xếp kệ' : 'Chờ xếp kệ',
    },
    {
      id: 5,
      name: 'Quầy thu ngân POS',
      desc: isRecalled
        ? 'Đã đưa vào Redis Blacklist • Khóa quẹt mã thanh toán trên toàn hệ thống'
        : isSold
          ? 'Đã hoàn tất thanh toán & Hủy tem niêm phong số'
          : isOnShelf
            ? 'Đang mở bán tại quầy kệ • Sẵn sàng quét mã thanh toán POS'
            : 'Sẵn sàng phục vụ người tiêu dùng',
      status: isRecalled ? 'BLOCKED' : isSold ? 'COMPLETED' : isOnShelf ? 'ACTIVE' : 'PENDING',
      time: isRecalled ? 'Khóa POS' : isSold ? 'Đã bán hết' : isOnShelf ? 'Sẵn sàng bán' : 'Sẵn sàng',
    },
  ];

  const currentStages = stages.length > 0 ? stages : dynamicStages;

  return (
    <div className="space-y-2.5">
      {currentStages.map((st, idx) => {
        const isDone = st.status === 'COMPLETED';
        const isActive = st.status === 'ACTIVE';
        const isRejected = st.status === 'REJECTED';
        const isBlocked = st.status === 'BLOCKED';
        const statusLabel = isDone
          ? 'Hoàn thành'
          : isActive
            ? 'Đang thực hiện'
            : isRejected
              ? 'Đã thu hồi'
              : isBlocked
                ? 'Đã khóa / Hủy'
                : 'Chờ xử lý';
        return (
          <div
            key={st.id || idx}
            className={`flex items-center gap-3.5 p-3.5 rounded-lg border transition-all ${isActive
              ? 'border-[#F95716]/30 dark:border-[#F95716]/30 bg-[#F95716]/[0.03] dark:bg-[#F95716]/[0.03] shadow-[0_4px_16px_rgba(249, 87, 22,0.08)]'
              : isRejected || isBlocked
                ? 'border-red-500/20 bg-red-500/[0.03]'
                : 'border-orange-950/5 dark:border-orange-500/10 bg-white/40 dark:bg-white/[0.02]'
              }`}
          >
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[12px] font-bold ${isDone
                ? 'bg-emerald-500 text-white shadow-sm'
                : isActive
                  ? 'bg-[#F95716] text-white shadow-sm'
                  : isRejected || isBlocked
                    ? 'bg-red-500 text-white shadow-sm'
                    : 'bg-orange-950/[0.02] dark:bg-white/10 text-neutral-400'
                }`}
            >
              {idx + 1}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-[13px] font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                  {st.name}
                </h4>
                <span className="text-[11px] font-medium text-neutral-400 shrink-0 tabular-nums">
                  {st.time}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-bold ${isDone
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : isActive
                      ? 'bg-[#F95716]/10 text-[#F95716]'
                      : isRejected || isBlocked
                        ? 'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20'
                        : 'bg-orange-950/[0.02] dark:bg-white/5 text-neutral-400'
                    }`}
                >
                  {statusLabel}
                </span>
                <span className="text-[11.5px] text-neutral-400 dark:text-neutral-500 truncate">
                  {st.desc}
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
