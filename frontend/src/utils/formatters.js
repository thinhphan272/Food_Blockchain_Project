export function formatBatchStatusVi(status) {
  if (!status) return 'Không xác định';
  const key = String(status).trim().toUpperCase();
  const map = {
    CREATED: 'Chờ phân xe',
    ASSIGNED_PENDING: 'Chờ tài xế nhận',
    READY_FOR_PICKUP: 'Chờ khởi hành',
    IN_TRANSIT: 'Đang vận chuyển',
    DELIVERED: 'Đã tới siêu thị',
    ARRIVED_AT_STORE: 'Đã tới siêu thị',
    QC_ACCEPTED: 'Đã qua kiểm định',
    QC_REJECTED: 'Không đạt kiểm định',
    RECALL_PENDING_PRODUCER: 'Chờ thu hồi',
    RECALLED: 'Đã thu hồi',
    ON_SHELF: 'Đang bày bán',
    SOLD: 'Đã bán',
    SOLD_SEAL_VOID: 'Đã bán (hủy tem)',
    POS_SOLD_SEAL_VOID: 'Đã bán (hủy tem)',
    IN_STOCK: 'Chưa bán',
    RECALLED_BLACKLISTED: 'Đã thu hồi',
  };
  return map[key] || status;
}

export function formatRoleVi(role) {
  if (!role) return 'Thành viên';
  const key = String(role).trim().toUpperCase();
  const map = {
    ADMIN: 'Quản trị viên',
    PRODUCER: 'Nông trại sản xuất',
    LOGISTICS_DRIVER: 'Tài xế xe lạnh',
    QC_INSPECTOR: 'Kiểm định viên KCS',
    SHELF_OPERATOR: 'Quản lý kệ hàng',
    CASHIER: 'Thu ngân quầy POS',
    CONSUMER: 'Khách hàng',
  };
  return map[key] || role;
}

export function formatTempRangeVi(minTemp, maxTemp) {
  if (minTemp == null && maxTemp == null) return 'Không giới hạn';
  if (minTemp != null && maxTemp != null) {
    return `${minTemp}°C đến ${maxTemp}°C`;
  }
  if (minTemp != null) return `Từ ${minTemp}°C`;
  return `Tối đa ${maxTemp}°C`;
}

export function formatShelfLifeVi(hours) {
  if (hours == null || Number.isNaN(Number(hours))) return 'Không xác định';
  const h = Number(hours);
  if (h <= 0) return '0 giờ';
  if (h < 24) {
    const rounded = Math.round(h * 10) / 10;
    return `${rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(1)} giờ`;
  }
  let days = Math.floor(h / 24);
  let remHours = Math.round(h - days * 24);
  if (remHours >= 24) {
    days += 1;
    remHours = 0;
  }
  return remHours > 0 ? `${days} ngày ${remHours} giờ` : `${days} ngày`;
}

export function sanitizeTechnicalTokensVi(text) {
  if (!text) return '';
  let out = String(text);
  const tokenMap = [
    [/\bDRIVER_DEPARTED_IN_TRANSIT\b/g, 'Xe lạnh đã xuất bến vận chuyển'],
    [/\bTRUCK_ARRIVED_AT_SUPERMARKET\b/g, 'Xe lạnh đã tới điểm nhận siêu thị'],
    [/\bSTOCKED_FEFO_ACTIVE\b/g, 'Đã xếp lên kệ trưng bày ưu tiên hạn dùng'],
    [/\bPOS_SOLD_SEAL_VOID\b/g, 'Đã thanh toán và hủy niêm phong tem'],
    [/\bSOLD_SEAL_VOID\b/g, 'Đã bán và hủy niêm phong tem'],
    [/\bSEAL_VOID\b/g, 'Đã bán (hủy tem)'],
    [/\bRECALLED_BLACKLISTED\b/g, 'Đã thu hồi khẩn cấp'],
    [/\bRECALL_PENDING_PRODUCER\b/g, 'Chờ xác nhận thu hồi'],
    [/\bUNAUTHORIZED_DOOR_OPEN_BREACH\b/g, 'Mở cửa thùng xe khi chưa được phép'],
    [/\bQC_ACCEPTED\b/g, 'Đã qua kiểm định'],
    [/\bQC_REJECTED\b/g, 'Không đạt kiểm định'],
    [/\bARRIVED_AT_STORE\b/g, 'Đã tới siêu thị'],
    [/\bREADY_FOR_PICKUP\b/g, 'Chờ khởi hành'],
    [/\bASSIGNED_PENDING\b/g, 'Chờ tài xế nhận'],
    [/\bIN_TRANSIT\b/g, 'Đang vận chuyển'],
    [/\bON_SHELF\b/g, 'Đang bày bán'],
    [/\bCREATED\b/g, 'Chờ phân xe'],
    [/\bDELIVERED\b/g, 'Đã tới siêu thị'],
    [/\bRECALLED\b/g, 'Đã thu hồi'],
  ];
  for (const [regex, replacement] of tokenMap) {
    out = out.replace(regex, replacement);
  }
  return out;
}

export function validatePasswordPolicy(password) {
  const pwd = String(password || '');
  const minLen = pwd.length > 8;
  const hasUpper = /[A-Z]/.test(pwd);
  const hasDigit = /\d/.test(pwd);
  const hasSpecial = /[^\p{L}\p{N}\s]/u.test(pwd);
  const valid = minLen && hasUpper && hasDigit && hasSpecial;
  return {
    valid,
    checks: { minLen, hasUpper, hasDigit, hasSpecial },
    message: valid
      ? ''
      : 'Mật khẩu phải dài trên 8 ký tự (tối thiểu 9 ký tự), gồm ít nhất 1 chữ in hoa, 1 chữ số và 1 ký tự đặc biệt!',
  };
}
