import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  SmartChainCube,
  AdminBadge,
  ShieldCheck,
  Truck,
  QrCode,
  AlertTriangle,
  ChevronLeft,
  ArrowUpRight,
  UserCheck,
  Eye,
  EyeOff,
  UserIcon,
  X,
} from '../components/MomentumIcons';
import CustomSelect from '../components/common/CustomSelect';
import { validatePasswordPolicy } from '../utils/formatters';

function GoogleGIcon({ size = 18, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={`inline-block shrink-0 ${className}`}>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

export default function AuthPages({
  location,
  navigate,
  authError,
  setAuthError,
  authLoading,
  authView,
  setAuthView,
  authUsername,
  setAuthUsername,
  authPassword,
  setAuthPassword,
  authFullName,
  setAuthFullName,
  authPhone,
  setAuthPhone,
  authConfirmPassword,
  setAuthConfirmPassword,
  enterpriseLoginRole,
  setEnterpriseLoginRole,
  showPassword,
  setShowPassword,
  handleLoginSubmit,
  handleRegisterSubmit,
  handleGoogleSignIn,
}) {
  const isPathAdmin = location.pathname === '/admin/login' || location.pathname === '/admin';
  const isPathEnterprise = location.pathname === '/enterprise/login' || location.pathname === '/enterprise';
  const isPathConsumer = location.pathname === '/consumer/login' || location.pathname === '/consumer';

  const currentPortal = isPathAdmin ? 'admin' : isPathEnterprise ? 'enterprise' : isPathConsumer ? 'consumer' : 'gateway';

  const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
  const [footerPolicyModal, setFooterPolicyModal] = useState(null);

  useEffect(() => {
    setAuthError('');
    setAuthUsername('');
    setAuthPassword('');
    if (setAuthConfirmPassword) setAuthConfirmPassword('');
    setShowPassword(false);
  }, [currentPortal]);

  useEffect(() => {
    if (!footerPolicyModal) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setFooterPolicyModal(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [footerPolicyModal]);

  const triggerRealGoogleSignIn = () => {
    const clientId = GOOGLE_CLIENT_ID;

    if (!clientId) {
      setAuthError('Tính năng đăng nhập bằng Google hiện chưa được kích hoạt trên hệ thống.');
      return;
    }

    if (typeof window !== 'undefined' && window.location?.hostname?.endsWith('.trycloudflare.com')) {
      setAuthError('Google OAuth không hỗ trợ tên miền tạm thời Cloudflare Tunnel. Vui lòng truy cập qua địa chỉ chính thức http://localhost:5173 (hoặc đăng nhập bằng tên đăng nhập / mật khẩu).');
      return;
    }

    if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) {
      setAuthError('Đang tải thư viện Google Identity Services từ Google... Vui lòng kiểm tra kết nối mạng và thử lại sau giây lát!');
      return;
    }

    try {
      setAuthError('');
      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: 'openid email profile',
        callback: async (tokenResponse) => {
          if (tokenResponse.error) {
            setAuthError('Đăng nhập Google bị hủy hoặc thất bại: ' + (tokenResponse.error_description || tokenResponse.error));
            return;
          }
          if (!tokenResponse.access_token) {
            setAuthError('Google không phản hồi Access Token hợp lệ!');
            return;
          }

          try {
            const gRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
              headers: { Authorization: `Bearer ${tokenResponse.access_token}` },
            });
            const realUser = await gRes.json();
            if (!realUser.email) {
              throw new Error('Google không cung cấp địa chỉ email được xác thực!');
            }

            await handleGoogleSignIn({
              email: realUser.email,
              name: realUser.name || realUser.given_name || 'Khách Hàng Google',
              picture: realUser.picture || '',
              accessToken: tokenResponse.access_token,
              sub: realUser.sub,
            });
          } catch (err) {
            console.error('Lỗi khi lấy thông tin Google User:', err);
            setAuthError('Lỗi xác thực tài khoản Google: ' + err.message);
          }
        },
      });

      tokenClient.requestAccessToken({ prompt: 'select_account' });
    } catch (err) {
      console.error('Lỗi khởi tạo Google Token Client:', err);
      setAuthError('Lỗi khởi tạo Google OAuth: ' + err.message);
    }
  };

  const heroContent = {
    admin: {
      title: 'Trung tâm điều hành dữ liệu & phân quyền',
      subtitle: 'Kiểm soát 5 cơ sở dữ liệu chuyên biệt, giám sát phân quyền tài khoản doanh nghiệp và bảo toàn chuỗi khối bất biến.',
      bgImage: 'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?auto=format&fit=crop&w=2000&q=85',
      formTitle: 'Cổng quản trị hệ thống',
      formSubtitle: 'Đăng nhập bằng tài khoản quản trị viên để cấu hình và điều phối hệ thống.',
    },
    enterprise: {
      title: 'Kết nối chuỗi giá trị từ nông trại đến quầy kệ',
      subtitle: 'Đồng bộ quy chuẩn vi khí hậu đa nhiệt độ, giám sát hành trình xe lạnh IoT và phân phối theo độ tươi thực tế.',
      bgImage: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=2000&q=85',
      formTitle: 'Cổng cán bộ doanh nghiệp',
      formSubtitle: 'Chọn vai trò vận hành và đăng nhập vào hệ thống chuỗi lạnh.',
    },
    consumer: {
      title: 'Tra cứu nguồn gốc từ nông trại đến bàn ăn',
      subtitle: 'Xác thực độ tươi TTI thời gian thực, kiểm tra chứng nhận VietGAP và đối soát hành trình không thể làm giả.',
      bgImage: 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=2000&q=85',
      formTitle: authView === 'register' ? 'Tạo tài khoản khách hàng' : 'Cổng khách hàng tiêu dùng',
      formSubtitle: authView === 'register'
        ? 'Đăng ký tài khoản miễn phí để lưu lịch sử truy xuất sản phẩm.'
        : 'Đăng nhập bằng Google hoặc tài khoản để tra cứu và lưu nhật ký sản phẩm.',
    },
    gateway: {
      title: 'Hệ thống chuỗi lạnh minh bạch đa nhiệt độ',
      subtitle: 'Tích hợp IoT Telemetry, Blockchain & 5 NoSQL giải quyết trọn vẹn bài toán thất thoát sau thu hoạch.',
      bgImage: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=2000&q=85',
      formTitle: 'Cổng điều hướng trung tâm',
      formSubtitle: 'Chọn phân hệ đăng nhập phù hợp với vai trò của bạn trong chuỗi cung ứng.',
    },
  }[currentPortal];

  return (
    <div className="min-h-screen relative overflow-x-hidden font-sans antialiased text-white [font-family:'Inter',system-ui,sans-serif]">
      <div className="fixed inset-0 z-0 pointer-events-none">
        <img
          src={heroContent.bgImage}
          alt="SmartChain Background"
          className="w-full h-full object-cover object-center filter brightness-[0.62] contrast-[1.04]"
        />
        <div className="absolute inset-0 bg-gradient-to-tr from-[#0B0806]/90 via-[#150E0A]/55 to-black/30" />
      </div>

      <header className="fixed top-0 inset-x-0 h-16 sm:h-20 z-50 backdrop-blur-xl bg-black/35 border-b border-white/10 px-6 sm:px-10 flex items-center justify-between">

        <div
          onClick={() => { setAuthError(''); navigate('/'); }}
          className="flex items-center gap-3 cursor-pointer group"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/95 p-1.5 shadow-sm transition-all">
            <SmartChainCube size={28} />
          </span>
          <div className="leading-tight">
            <span className="text-[16px] font-semibold tracking-tight text-white block">
              SmartChain
            </span>
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/60">
              Enterprise Cold-Chain
            </span>
          </div>
        </div>

        <nav className="hidden md:flex items-center gap-8 text-xs font-bold text-white/70">
          <button
            type="button"
            onClick={() => { setAuthError(''); navigate('/'); }}
            className={`transition-all hover:text-white cursor-pointer ${currentPortal === 'gateway' ? 'text-white font-semibold pb-1 border-b-2 border-[#F95716]' : ''}`}
          >
            Cổng Chọn
          </button>
          <button
            type="button"
            onClick={() => { setAuthError(''); navigate('/consumer/login'); }}
            className={`transition-all hover:text-white cursor-pointer ${currentPortal === 'consumer' ? 'text-white font-semibold pb-1 border-b-2 border-[#F95716]' : ''}`}
          >
            Khách Hàng
          </button>
          <button
            type="button"
            onClick={() => { setAuthError(''); navigate('/enterprise/login'); }}
            className={`transition-all hover:text-white cursor-pointer ${currentPortal === 'enterprise' ? 'text-white font-semibold pb-1 border-b-2 border-[#F95716]' : ''}`}
          >
            Cán Bộ Doanh Nghiệp
          </button>
          <button
            type="button"
            onClick={() => { setAuthError(''); navigate('/admin/login'); }}
            className={`transition-all hover:text-white cursor-pointer ${currentPortal === 'admin' ? 'text-white font-semibold pb-1 border-b-2 border-[#F95716]' : ''}`}
          >
            Quản Trị Viên (Admin)
          </button>
        </nav>

        <div className="flex items-center gap-3">
          <Link
            to="/trace/LOT-VEG-2026-001"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-gradient-to-r from-[#F95716] to-[#DC460A] hover:from-[#EA4E10] hover:to-[#C83D08] text-white text-xs font-semibold shadow-sm active:scale-[0.98] transition-all uppercase tracking-wider"
          >
            <QrCode size={14} /> Tra Cứu Tem QR
          </Link>
        </div>
      </header>

      <div className="relative z-10 pt-16 sm:pt-20 min-h-screen flex flex-col justify-between">
        <main className="flex-1 max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-center px-6 sm:px-10 py-8 min-h-[calc(100vh-144px)]">

          <div className="lg:col-span-5 lg:order-2 flex justify-center lg:justify-end">
            <div className="w-full max-w-[440px] rounded-xl bg-white text-[#1A1A1A] border border-black/10 p-7 sm:p-9 shadow-2xl space-y-5 relative">
              {currentPortal !== 'gateway' && (
                <button
                  type="button"
                  onClick={() => { setAuthError(''); navigate('/'); }}
                  className="absolute top-5 right-6 text-xs font-semibold text-neutral-500 hover:text-[#F95716] inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <ChevronLeft size={14} /> Cổng khác
                </button>
              )}

              <div className="text-center space-y-2 pt-1">
                <img
                  src="/smartchain-logo.png"
                  alt="SmartChain"
                  className="h-14 w-auto mx-auto object-contain select-none"
                />
                <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-[#1A1A1A] pt-1">
                  {heroContent.formTitle}
                </h2>
                <p className="text-xs text-neutral-500 leading-relaxed max-w-xs mx-auto">
                  {heroContent.formSubtitle}
                </p>
              </div>

              {authError && (
                <div className="flex items-center gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                  <AlertTriangle size={16} className="shrink-0 text-red-600" />
                  <span>{authError}</span>
                </div>
              )}

              {currentPortal === 'admin' && (
                <form onSubmit={(e) => { e.preventDefault(); handleLoginSubmit(e); }} className="space-y-4">
                  <div>
                    <label className="text-xs font-semibold text-neutral-700 block mb-1.5">
                      Username *
                    </label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400">
                        <UserIcon size={16} />
                      </span>
                      <input
                        type="text"
                        required
                        value={authUsername}
                        onChange={(e) => setAuthUsername(e.target.value)}
                        placeholder="Nhập username"
                        className="w-full rounded-lg border border-neutral-200 bg-white pl-10 pr-4 py-2.5 text-sm font-medium text-[#1A1A1A] placeholder:text-neutral-400 focus:outline-none focus:border-[#F95716] transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-neutral-700 block mb-1.5">
                      Mật khẩu *
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={authPassword}
                        onChange={(e) => setAuthPassword(e.target.value)}
                        placeholder="Nhập mật khẩu"
                        className="w-full rounded-lg border border-neutral-200 bg-white pl-4 pr-10 py-2.5 text-sm font-medium text-[#1A1A1A] placeholder:text-neutral-400 focus:outline-none focus:border-[#F95716] transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-[#1A1A1A] cursor-pointer"
                        aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      >
                        {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full rounded-lg bg-gradient-to-r from-[#241C17] to-[#120D0A] hover:from-[#F95716] hover:to-[#DC460A] py-3 text-sm font-bold text-white shadow-sm active:scale-[0.99] transition-all mt-1 cursor-pointer"
                  >
                    {authLoading ? 'Đang xác thực...' : 'Đăng Nhập Quản Trị'}
                  </button>
                </form>
              )}

              {currentPortal === 'enterprise' && (
                <form onSubmit={(e) => { e.preventDefault(); handleLoginSubmit(e); }} className="space-y-4">
                  <div>
                    <label className="text-xs font-semibold text-neutral-700 block mb-1.5">
                      Vai trò doanh nghiệp *
                    </label>

                    <CustomSelect
                      variant="default"
                      fullWidth
                      size="lg"
                      value={enterpriseLoginRole}
                      onChange={(val) => {
                        setEnterpriseLoginRole(val);
                        setAuthError('');
                      }}
                      options={[
                        {
                          value: 'LOGISTICS_DRIVER',
                          label: 'Tài xế xe lạnh',
                        },
                        {
                          value: 'PRODUCER',
                          label: 'Nông trại sản xuất',
                        },
                        {
                          value: 'QC_INSPECTOR',
                          label: 'Kiểm định viên KCS',
                        },
                        {
                          value: 'SHELF_OPERATOR',
                          label: 'Quản lý kệ hàng',
                        },
                        {
                          value: 'CASHIER',
                          label: 'Thu ngân quầy POS',
                        },
                      ]}
                      placeholder="Chọn vai trò doanh nghiệp..."
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-neutral-700 block mb-1.5">
                      Username *
                    </label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400">
                        <UserIcon size={16} />
                      </span>
                      <input
                        type="text"
                        required
                        value={authUsername}
                        onChange={(e) => setAuthUsername(e.target.value)}
                        placeholder="Nhập username"
                        className="w-full rounded-lg border border-neutral-200 bg-white pl-10 pr-4 py-2.5 text-sm font-medium text-[#1A1A1A] placeholder:text-neutral-400 focus:outline-none focus:border-[#F95716] transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-neutral-700 block mb-1.5">
                      Mật khẩu *
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={authPassword}
                        onChange={(e) => setAuthPassword(e.target.value)}
                        placeholder="Nhập mật khẩu"
                        className="w-full rounded-lg border border-neutral-200 bg-white pl-4 pr-10 py-2.5 text-sm font-medium text-[#1A1A1A] placeholder:text-neutral-400 focus:outline-none focus:border-[#F95716] transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-[#1A1A1A] cursor-pointer"
                        aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      >
                        {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full rounded-lg bg-gradient-to-r from-[#241C17] to-[#120D0A] hover:from-[#F95716] hover:to-[#DC460A] py-3 text-sm font-bold text-white shadow-sm active:scale-[0.99] transition-all mt-1 cursor-pointer"
                  >
                    {authLoading ? 'Đang xác thực...' : 'Đăng Nhập Cán Bộ Doanh Nghiệp'}
                  </button>
                </form>
              )}

              {currentPortal === 'consumer' && (
                <div className="space-y-4">
                  {authView === 'login' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => triggerRealGoogleSignIn()}
                        disabled={authLoading}
                        className="w-full flex items-center justify-center gap-2.5 rounded-lg bg-gradient-to-b from-[#2F2A26] to-[#171310] hover:from-[#3C3530] hover:to-[#201A16] py-2.5 px-4 text-xs font-bold text-white shadow-sm active:scale-[0.99] transition-all cursor-pointer"
                      >
                        <GoogleGIcon size={16} />
                        <span>Đăng nhập bằng Google</span>
                      </button>

                      <div className="relative py-1 text-center">
                        <div className="absolute inset-0 flex items-center">
                          <div className="w-full border-t border-neutral-200" />
                        </div>
                        <span className="relative bg-white px-3 text-[11px] font-medium text-neutral-400">
                          hoặc đăng nhập với tài khoản
                        </span>
                      </div>

                      <form onSubmit={(e) => { e.preventDefault(); handleLoginSubmit(e); }} className="space-y-3.5">
                        <div>
                          <label className="text-xs font-semibold text-neutral-700 block mb-1.5">
                            Username *
                          </label>
                          <div className="relative">
                            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400">
                              <UserIcon size={16} />
                            </span>
                            <input
                              type="text"
                              required
                              value={authUsername}
                              onChange={(e) => setAuthUsername(e.target.value)}
                              placeholder="Nhập username"
                              className="w-full rounded-lg border border-neutral-200 bg-white pl-10 pr-4 py-2.5 text-sm font-medium text-[#1A1A1A] placeholder:text-neutral-400 focus:outline-none focus:border-[#F95716] transition-all"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="text-xs font-semibold text-neutral-700 block mb-1.5">
                            Mật khẩu *
                          </label>
                          <div className="relative">
                            <input
                              type={showPassword ? 'text' : 'password'}
                              required
                              value={authPassword}
                              onChange={(e) => setAuthPassword(e.target.value)}
                              placeholder="Nhập mật khẩu"
                              className="w-full rounded-lg border border-neutral-200 bg-white pl-4 pr-10 py-2.5 text-sm font-medium text-[#1A1A1A] placeholder:text-neutral-400 focus:outline-none focus:border-[#F95716] transition-all"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-[#1A1A1A] cursor-pointer"
                              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                            >
                              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                            </button>
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={authLoading}
                          className="w-full rounded-lg bg-gradient-to-r from-[#241C17] to-[#120D0A] hover:from-[#F95716] hover:to-[#DC460A] py-3 text-sm font-bold text-white shadow-sm transition-all cursor-pointer"
                        >
                          {authLoading ? 'Đang xử lý...' : 'Đăng Nhập'}
                        </button>
                      </form>

                      <div className="text-center text-xs text-neutral-500 pt-1">
                        Chưa có tài khoản?{' '}
                        <button
                          type="button"
                          onClick={() => { setAuthView('register'); setAuthError(''); }}
                          className="font-bold text-[#1A1A1A] hover:text-[#F95716] transition-colors cursor-pointer"
                        >
                          Đăng ký ngay
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <form onSubmit={(e) => { e.preventDefault(); handleRegisterSubmit(e); }} className="space-y-3">
                        <div>
                          <label className="text-xs font-semibold text-neutral-700 block mb-1">
                            Username *
                          </label>
                          <input
                            type="text"
                            required
                            value={authUsername}
                            onChange={(e) => setAuthUsername(e.target.value)}
                            placeholder="Nhập username"
                            className="w-full rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-sm text-[#1A1A1A] placeholder:text-neutral-400 focus:border-[#F95716] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-semibold text-neutral-700 block mb-1">
                            Họ và tên *
                          </label>
                          <input
                            type="text"
                            required
                            value={authFullName}
                            onChange={(e) => setAuthFullName(e.target.value)}
                            placeholder="Nguyễn Văn A"
                            className="w-full rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-sm text-[#1A1A1A] placeholder:text-neutral-400 focus:border-[#F95716] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-semibold text-neutral-700 block mb-1">
                            Số điện thoại
                          </label>
                          <input
                            type="tel"
                            value={authPhone}
                            onChange={(e) => setAuthPhone(e.target.value)}
                            placeholder="09xx xxx xxx"
                            className="w-full rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-sm text-[#1A1A1A] placeholder:text-neutral-400 focus:border-[#F95716] focus:outline-none"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="text-xs font-semibold text-neutral-700 block mb-1">
                              Mật khẩu *
                            </label>
                            <div className="relative">
                              <input
                                type={showPassword ? 'text' : 'password'}
                                required
                                value={authPassword}
                                onChange={(e) => setAuthPassword(e.target.value)}
                                placeholder="Nhập mật khẩu"
                                className="w-full rounded-lg border border-neutral-200 bg-white pl-3.5 pr-9 py-2 text-sm text-[#1A1A1A] placeholder:text-neutral-400 focus:border-[#F95716] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => setShowPassword(!showPassword)}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-[#1A1A1A] cursor-pointer"
                                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                              >
                                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                              </button>
                            </div>
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-neutral-700 block mb-1">
                              Xác nhận *
                            </label>
                            <div className="relative">
                              <input
                                type={showPassword ? 'text' : 'password'}
                                required
                                value={authConfirmPassword}
                                onChange={(e) => setAuthConfirmPassword(e.target.value)}
                                placeholder="Nhập lại mật khẩu"
                                className="w-full rounded-lg border border-neutral-200 bg-white pl-3.5 pr-9 py-2 text-sm text-[#1A1A1A] placeholder:text-neutral-400 focus:border-[#F95716] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => setShowPassword(!showPassword)}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-[#1A1A1A] cursor-pointer"
                                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                              >
                                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                              </button>
                            </div>
                          </div>
                        </div>

                        {(() => {
                          const { checks } = validatePasswordPolicy(authPassword);
                          const rules = [
                            { ok: checks.minLen, label: 'Trên 8 ký tự' },
                            { ok: checks.hasUpper, label: '1 chữ in hoa' },
                            { ok: checks.hasDigit, label: '1 chữ số' },
                            { ok: checks.hasSpecial, label: '1 ký tự đặc biệt' },
                          ];
                          return (
                            <div className="flex flex-wrap gap-1.5 text-[10.5px]">
                              {rules.map((r) => (
                                <span
                                  key={r.label}
                                  className={`px-2 py-0.5 rounded font-semibold ${
                                    r.ok
                                      ? 'bg-emerald-500/15 text-emerald-700'
                                      : 'bg-neutral-100 text-neutral-500'
                                  }`}
                                >
                                  {r.label}
                                </span>
                              ))}
                            </div>
                          );
                        })()}

                        <button
                          type="submit"
                          disabled={authLoading}
                          className="w-full rounded-lg bg-gradient-to-r from-[#241C17] to-[#120D0A] hover:from-[#F95716] hover:to-[#DC460A] py-3 text-sm font-bold text-white shadow-sm transition-all mt-1 cursor-pointer"
                        >
                          {authLoading ? 'Đang tạo...' : 'Đăng Ký Tài Khoản'}
                        </button>
                      </form>

                      <div className="text-center text-xs text-neutral-500 pt-1">
                        Đã có tài khoản?{' '}
                        <button
                          type="button"
                          onClick={() => { setAuthView('login'); setAuthError(''); }}
                          className="font-bold text-[#1A1A1A] hover:text-[#F95716] transition-colors cursor-pointer"
                        >
                          Đăng nhập
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {currentPortal === 'gateway' && (
                <div className="space-y-3">
                  <div
                    onClick={() => { setAuthError(''); navigate('/consumer/login'); }}
                    className="w-full p-4 rounded-lg border border-neutral-200 hover:border-[#F95716] bg-neutral-50/70 hover:bg-orange-50/40 cursor-pointer transition-all flex items-center justify-between group"
                  >
                    <div className="flex items-center gap-3.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-[#1A1A1A] border border-neutral-200 shadow-sm">
                        <UserCheck size={18} />
                      </span>
                      <div>
                        <h4 className="text-sm font-bold text-[#1A1A1A] group-hover:text-[#F95716] transition-colors">
                          Cổng khách hàng tiêu dùng
                        </h4>
                        <p className="text-xs text-neutral-500 mt-0.5">Tra cứu độ tươi TTI, đăng nhập Google & đăng ký</p>
                      </div>
                    </div>
                    <ArrowUpRight size={17} className="text-neutral-400 group-hover:text-[#F95716] transition-colors shrink-0" />
                  </div>

                  <div
                    onClick={() => { setAuthError(''); navigate('/enterprise/login'); }}
                    className="w-full p-4 rounded-lg border border-neutral-200 hover:border-[#F95716] bg-neutral-50/70 hover:bg-orange-50/40 cursor-pointer transition-all flex items-center justify-between group"
                  >
                    <div className="flex items-center gap-3.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-[#1A1A1A] border border-neutral-200 shadow-sm">
                        <Truck size={18} />
                      </span>
                      <div>
                        <h4 className="text-sm font-bold text-[#1A1A1A] group-hover:text-[#F95716] transition-colors">
                          Cổng cán bộ doanh nghiệp
                        </h4>
                        <p className="text-xs text-neutral-500 mt-0.5">Tài xế, Nông trại, KCS, Quầy kệ & Thu ngân</p>
                      </div>
                    </div>
                    <ArrowUpRight size={17} className="text-neutral-400 group-hover:text-[#F95716] transition-colors shrink-0" />
                  </div>

                  <div
                    onClick={() => { setAuthError(''); navigate('/admin/login'); }}
                    className="w-full p-4 rounded-lg border border-neutral-300 hover:border-[#F95716] bg-neutral-100/70 hover:bg-orange-50/50 cursor-pointer transition-all flex items-center justify-between group"
                  >
                    <div className="flex items-center gap-3.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#1A1A1A] text-white shadow-sm">
                        <AdminBadge size={18} />
                      </span>
                      <div>
                        <h4 className="text-sm font-bold text-[#1A1A1A] group-hover:text-[#F95716] transition-colors">
                          Cổng quản trị hệ thống (Admin)
                        </h4>
                        <p className="text-xs text-neutral-500 mt-0.5">Cấu hình 5 cơ sở dữ liệu & phân quyền cán bộ</p>
                      </div>
                    </div>
                    <ArrowUpRight size={17} className="text-neutral-500 group-hover:text-[#F95716] transition-colors shrink-0" />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 lg:order-1 flex flex-col justify-end items-start text-left h-full py-6 lg:pb-10 space-y-4">
            <div className="max-w-xl space-y-3">
              <h1 className="text-3xl sm:text-4xl xl:text-[42px] font-semibold tracking-tight leading-[1.15] text-white drop-shadow-lg">
                {heroContent.title}
              </h1>
              <p className="text-sm sm:text-base font-medium text-white/80 leading-relaxed drop-shadow">
                {heroContent.subtitle}
              </p>
              <div className="pt-2 flex flex-wrap items-center justify-start gap-2.5 text-xs font-semibold text-white/90">
                <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-black/45 backdrop-blur-md border border-white/15">
                  <ShieldCheck size={14} className="text-white" /> Sổ cái Blockchain ECDSA
                </span>
                <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-black/45 backdrop-blur-md border border-white/15">
                  <Truck size={14} className="text-white" /> Cảm biến IoT 24/7
                </span>
              </div>
              <div className="pt-2 flex items-center justify-start gap-1.5">
                {['gateway', 'consumer', 'enterprise', 'admin'].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setAuthError('');
                      navigate(p === 'gateway' ? '/' : `/${p}/login`);
                    }}
                    aria-label={p}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      currentPortal === p ? 'w-6 bg-white' : 'w-1.5 bg-white/40 hover:bg-white/70'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </main>

        <section className="relative z-10 bg-white text-[#1A1A1A] border-t border-black/10">
          <div className="max-w-7xl mx-auto px-6 sm:px-10 py-14">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-neutral-200">
              {[
                {
                  num: '01',
                  title: 'Giám sát vi khí hậu 24/7',
                  desc: 'Theo dõi liên tục nhiệt độ, độ ẩm, khí hư hỏng và trạng thái niêm phong cửa thùng xe.',
                },
                {
                  num: '02',
                  title: 'Sổ cái đối soát bất biến',
                  desc: 'Mọi chữ ký bàn giao từ nông trại tới quầy thu ngân đều được xác thực chống chỉnh sửa.',
                },
                {
                  num: '03',
                  title: 'Đánh giá độ tươi TTI',
                  desc: 'Tính toán hạn sử dụng thực tế theo lịch sử nhiệt độ nhằm ưu tiên luân chuyển kệ hợp lý.',
                },
                {
                  num: '04',
                  title: 'Truy xuất nguồn gốc tức thì',
                  desc: 'Người mua kiểm tra chứng nhận và hành trình bảo quản lạnh chỉ qua một mã sản phẩm.',
                },
              ].map((feat) => (
                <div key={feat.num} className="py-5 sm:py-2 sm:px-6 first:sm:pl-0 last:sm:pr-0 space-y-2">
                  <span className="text-xs font-semibold tabular-nums tracking-widest text-[#F95716] block">
                    {feat.num}
                  </span>
                  <h3 className="text-base font-semibold text-[#1A1A1A]">
                    {feat.title}
                  </h3>
                  <p className="text-xs text-neutral-600 leading-relaxed">
                    {feat.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="relative z-10 bg-[#FAF7F4] text-[#1A1A1A] border-t border-black/5">
          <div className="max-w-7xl mx-auto px-6 sm:px-10 py-16 space-y-10">
            <div className="max-w-2xl space-y-2.5">
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#1A1A1A]">
                Chuỗi lạnh chuyên biệt cho từng nhóm thực phẩm
              </h2>
              <p className="text-sm text-neutral-600 leading-relaxed">
                Mỗi nhóm hàng hóa áp dụng ngưỡng nhiệt độ, độ ẩm và quy chuẩn kiểm soát khí sinh học riêng xuyên suốt quá trình vận chuyển và trưng bày.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {[
                {
                  title: 'Rau củ quả tươi sống',
                  range: '8°C đến 12°C • Độ ẩm 85–95%',
                  img: '/images/batches/lettuce_head.jpg',
                },
                {
                  title: 'Thịt tươi bảo quản mát',
                  range: '0°C đến 4°C • Niêm phong kín',
                  img: '/images/batches/beef_sirloin_raw.jpg',
                },
                {
                  title: 'Thủy hải sản cấp lạnh',
                  range: '-2°C đến 2°C • Kiểm soát khí',
                  img: '/images/batches/king_crab_ice.jpg',
                },
                {
                  title: 'Sữa & chế phẩm lạnh',
                  range: '2°C đến 6°C • Giám sát liên tục',
                  img: '/images/batches/milk_fresh.jpg',
                },
              ].map((cat) => (
                <Link
                  key={cat.title}
                  to="/trace"
                  className="group bg-white rounded-lg overflow-hidden border border-black/10 shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col"
                >
                  <div className="h-48 w-full overflow-hidden bg-neutral-100">
                    <img
                      src={cat.img}
                      alt={cat.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between space-y-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[#1A1A1A] group-hover:text-[#F95716] transition-colors">
                        {cat.title}
                      </h3>
                      <p className="text-xs text-neutral-500 mt-1 tabular-nums">
                        {cat.range}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#F95716] pt-1">
                      <span>Tra cứu nguồn gốc</span>
                      <ArrowUpRight size={13} className="group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section className="relative z-10 bg-white text-[#1A1A1A] border-t border-black/5">
          <div className="max-w-7xl mx-auto px-6 sm:px-10 py-16 lg:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
              <div className="lg:col-span-5 lg:sticky lg:top-28 space-y-5">
                <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight leading-tight text-[#1A1A1A]">
                  Quy trình vận hành khép kín từ vùng trồng tới người tiêu dùng
                </h2>
                <p className="text-sm text-neutral-600 leading-relaxed">
                  Tất cả điểm chạm dữ liệu giữa nông trại, tài xế xe lạnh, bộ phận kiểm định, nhân viên quầy kệ và thu ngân đều được liên kết theo thời gian thực.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Link
                    to="/trace"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1A1A1A] hover:bg-[#F95716] text-white text-xs font-semibold transition-colors"
                  >
                    <span>Tra cứu lô hàng ngay</span>
                    <ArrowUpRight size={14} />
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-7 relative">
                <div className="space-y-8 relative before:content-[''] before:absolute before:left-[15px] before:top-4 before:bottom-4 before:w-px before:bg-neutral-300">
                  {[
                    {
                      num: '01',
                      title: 'Khai báo nguồn gốc & phát hành tem định danh',
                      desc: 'Nông trại ghi nhận sản lượng thu hoạch, tiêu chuẩn VietGAP và tạo mã QR cho lô hàng cùng từng đơn vị đóng gói.',
                    },
                    {
                      num: '02',
                      title: 'Giám sát hành trình xe tải lạnh',
                      desc: 'Cảm biến thùng xe liên tục gửi thông số nhiệt độ, độ ẩm, khí sinh học và ghi nhận cảnh báo ngay khi cửa mở trái phép.',
                    },
                    {
                      num: '03',
                      title: 'Kiểm định chất lượng & độ tươi KCS',
                      desc: 'Cán bộ kiểm định đối soát toàn bộ lịch sử vi khí hậu và chỉ số độ tươi trước khi phê duyệt nhập kho siêu thị.',
                    },
                    {
                      num: '04',
                      title: 'Phân luồng quầy kệ ưu tiên hạn dùng',
                      desc: 'Nhân viên quầy kệ sắp xếp các lô hàng tới hạn bán trước theo chuẩn FEFO nhằm giảm thiểu hao hụt.',
                    },
                    {
                      num: '05',
                      title: 'Thanh toán quầy thu ngân & minh bạch công khai',
                      desc: 'Mỗi tem sản phẩm chỉ thanh toán một lần, tự động hủy hiệu lực chống tái sử dụng và mở tra cứu cho người mua.',
                    },
                  ].map((step) => (
                    <div key={step.num} className="group relative pl-12">
                      <span className="absolute left-0 top-0.5 flex h-8 w-8 items-center justify-center rounded-full bg-[#1A1A1A] text-white text-xs font-semibold tabular-nums group-hover:bg-[#F95716] transition-colors shadow-sm">
                        {step.num}
                      </span>
                      <h3 className="text-base font-semibold text-[#1A1A1A] group-hover:text-[#F95716] transition-colors">
                        {step.title}
                      </h3>
                      <p className="text-xs sm:text-[13px] text-neutral-600 leading-relaxed mt-1.5 max-w-xl">
                        {step.desc}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="relative z-10 bg-[#16100C] text-white border-t border-white/10">
          <div className="max-w-7xl mx-auto px-6 sm:px-10 py-16 lg:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-6 space-y-5">
                <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight leading-tight text-white">
                  Kết nối mạng lưới vùng nguyên liệu tới hệ thống siêu thị toàn quốc
                </h2>
                <p className="text-sm text-white/75 leading-relaxed max-w-lg">
                  Theo dõi vị trí phương tiện lạnh theo thời gian thực trên bản đồ Việt Nam từ Lâm Đồng, Đắk Lắk, Khánh Hòa, Đồng bằng sông Cửu Long về các điểm bán bán lẻ.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <Link
                    to="/trace"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#F95716] hover:brightness-110 text-white text-xs font-semibold transition-all"
                  >
                    <QrCode size={15} />
                    <span>Cổng tra cứu sản phẩm</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                      setAuthError('');
                      navigate('/enterprise/login');
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-white/25 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-all cursor-pointer"
                  >
                    <span>Đăng nhập vận hành</span>
                    <ArrowUpRight size={14} />
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="rounded-lg overflow-hidden border border-white/15 bg-[#231912] shadow-2xl">
                  <img
                    src="https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=1400&q=85"
                    alt="Mạng lưới vận chuyển chuỗi lạnh SmartChain"
                    className="w-full h-64 sm:h-72 object-cover object-center"
                  />
                  <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10">
                    <div>
                      <span className="text-[11px] uppercase tracking-wider font-semibold text-[#F95716] block">
                        Hành lang vận tải lạnh
                      </span>
                      <span className="text-sm font-semibold text-white">
                        Đà Lạt • Đắk Lắk • Vân Phong &rarr; TP. Hồ Chí Minh
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-white/75 tabular-nums">
                      Giám sát nhiệt độ &bull; GPS liên tục
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <footer className="h-16 shrink-0 backdrop-blur-2xl bg-black/60 border-t border-white/10 text-white/50 px-6 sm:px-10 flex flex-col sm:flex-row items-center justify-between text-xs z-20">
          <div>
            &copy; 2026 SmartChain Enterprise. Nền tảng truy xuất nguồn gốc chuỗi lạnh nông sản toàn trình.
          </div>
          <div className="flex items-center gap-6 mt-2 sm:mt-0 font-medium">
            <button type="button" onClick={() => setFooterPolicyModal('privacy')} className="hover:text-white cursor-pointer transition-colors">Chính sách bảo mật</button>
            <button type="button" onClick={() => setFooterPolicyModal('terms')} className="hover:text-white cursor-pointer transition-colors">Điều khoản vận hành</button>
            <Link to="/trace" className="hover:text-white cursor-pointer transition-colors">Cổng tra cứu công khai</Link>
          </div>
        </footer>
        {footerPolicyModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#1C140F] border border-orange-950/10 dark:border-orange-500/20 p-6 shadow-2xl space-y-4 text-left text-neutral-800 dark:text-neutral-200">
              <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
                <h3 className="text-base font-bold">
                  {footerPolicyModal === 'privacy' ? 'Chính sách bảo mật SmartChain' : 'Điều khoản vận hành chuỗi lạnh'}
                </h3>
                <button type="button" onClick={() => setFooterPolicyModal(null)} className="text-neutral-400 hover:text-[#F95716] cursor-pointer">
                  <X size={16} />
                </button>
              </div>
              <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
                {footerPolicyModal === 'privacy'
                  ? 'Thông tin định danh được mã hóa qua JWT HMAC-SHA256. Nhật ký cảm biến IoT và chứng thư chất lượng được băm SHA-256 + ký số ECDSA P-256 trên sổ cái bất biến để phục vụ truy xuất nguồn gốc minh bạch.'
                  : 'Mọi thao tác vận chuyển, kiểm định TTI Arrhenius, xếp kệ FEFO và thanh toán POS đều gắn với vai trò RBAC thực tế và được lưu dấu kiểm toán theo thời gian thực.'}
              </p>
              <div className="flex justify-end">
                <button type="button" onClick={() => setFooterPolicyModal(null)} className="px-4 py-2 rounded-lg bg-gradient-to-r from-[#F95716] to-[#DC460A] text-white text-xs font-bold cursor-pointer">
                  Đóng
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

