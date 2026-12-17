import React from 'react';
import { SmartChainCube } from '../MomentumIcons';

export default function Sidebar({
  isSidebarCollapsed,
  setIsSidebarCollapsed,
  activeTab,
  setActiveTab,
  navItems = [],
  currentUser,
  setShowUserProfileModal,
  systemOnline = true,
  wsConnected = false,
}) {
  return (
    <aside
      className={`hidden h-full shrink-0 flex-col border-r border-black/[0.06] bg-white/60 py-6 backdrop-blur-2xl transition-all duration-300 ease-in-out dark:border-white/[0.08] dark:bg-[#17100B]/65 lg:flex ${
        isSidebarCollapsed ? 'w-[78px] px-3' : 'w-[260px] px-5'
      }`}
    >

      <div className={`flex items-center ${isSidebarCollapsed ? 'justify-center' : 'px-2'}`}>
        <div
          onClick={() => isSidebarCollapsed && setIsSidebarCollapsed(false)}
          className="flex items-center gap-3 cursor-pointer group"
          title={isSidebarCollapsed ? 'Bấm để mở rộng menu' : undefined}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white dark:bg-[#231912] border border-orange-950/10 dark:border-white/10 p-1.5 shadow-sm transition-all">
            <SmartChainCube size={28} />
          </span>
          {!isSidebarCollapsed && (
            <div className="leading-tight min-w-0">
              <p className="text-[15px] font-semibold tracking-tight text-[#1A1A1A] dark:text-[#F5F5F5] truncate">
                SmartChain
              </p>
              <p className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500 truncate">
                Enterprise Cold-Chain
              </p>
            </div>
          )}
        </div>
      </div>

      {!isSidebarCollapsed && (
        <p className="mt-8 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-400 dark:text-neutral-500">
          Phân hệ hệ thống
        </p>
      )}
      <nav className={`flex-1 overflow-y-auto overflow-x-visible px-1 space-y-1.5 ${isSidebarCollapsed ? 'mt-6' : 'mt-2'}`}>
        {navItems.map((item) => {
          const active = activeTab === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              title={isSidebarCollapsed ? item.label : undefined}
              className={`flex w-full items-center rounded-lg py-2.5 text-[13px] font-semibold transition-all duration-200 ease-out cursor-pointer ${
                isSidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-3'
              } ${
                active
                  ? 'bg-gradient-to-r from-[#F95716] to-[#DC460A] text-white shadow-sm'
                  : `text-neutral-700 dark:text-neutral-300 hover:bg-white/75 dark:hover:bg-white/10 hover:text-[#1A1A1A] dark:hover:text-white hover:shadow-sm ${
                      isSidebarCollapsed ? 'hover:scale-[1.03]' : 'hover:translate-x-1.5'
                    }`
              }`}
            >
              <Icon size={18} className="shrink-0" />
              {!isSidebarCollapsed && (
                <>
                  <span className="truncate">{item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className={`ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-md px-1.5 text-[10px] font-bold ${
                        active
                          ? 'bg-white/25 text-white'
                          : 'bg-orange-950/5 text-neutral-500 dark:bg-white/10 dark:text-neutral-300'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </nav>

      <div
        onClick={() => setShowUserProfileModal(true)}
        title="Bấm để xem hồ sơ tài khoản và phân quyền"
        className={`mt-6 rounded-lg border border-white/70 bg-white/55 backdrop-blur-md p-2.5 dark:border-white/10 dark:bg-[#231912]/65 cursor-pointer hover:border-[#F95716]/40 hover:bg-white/85 dark:hover:bg-[#231912] hover:shadow-sm transition-all ${
          isSidebarCollapsed ? 'flex justify-center' : ''
        }`}
      >
        <div className={`flex items-center ${isSidebarCollapsed ? 'justify-center' : 'gap-2.5'}`}>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#F95716]/10 text-[#F95716] text-[11px] font-bold uppercase">
            {(currentUser?.fullName || currentUser?.username || 'AD').slice(0, 2)}
          </span>
          {!isSidebarCollapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] font-bold text-[#1A1A1A] dark:text-[#F5F5F5]">
                {currentUser?.fullName || currentUser?.username || 'Người dùng'}
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="mt-auto rounded-lg border border-white/65 bg-white/45 backdrop-blur-md p-2.5 text-center dark:border-white/10 dark:bg-white/[0.03]">
        <div
          className={`flex items-center justify-center gap-2 text-[11.5px] font-bold ${
            !systemOnline
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-emerald-600 dark:text-emerald-400'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              !systemOnline ? 'bg-amber-500' : 'bg-emerald-500 animate-pulse'
            }`}
          />
          {!isSidebarCollapsed && (
            <span className="truncate">
              {!systemOnline
                ? 'Mất kết nối máy chủ'
                : wsConnected
                  ? 'Hệ thống trực tuyến (WS)'
                  : 'Đã kết nối API'}
            </span>
          )}
        </div>
      </div>
    </aside>
  );
}

