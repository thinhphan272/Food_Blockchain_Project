import React from 'react';
import { BlockchainShield, ArrowUpRight } from '../MomentumIcons';

export default function BlockchainPanel({
  blockchainVerification,
  setActiveTab,
}) {
  const isLoaded = blockchainVerification != null;
  const isChainValid = isLoaded ? (blockchainVerification.chainValid === true) : null;
  const totalBlocks = blockchainVerification?.totalBlocks ?? 0;

  return (
    <div className="relative overflow-hidden rounded-xl border border-white/75 bg-white/60 p-6 shadow-[0_6px_28px_rgba(26,20,14,0.05)] backdrop-blur-xl dark:border-orange-500/15 dark:bg-[#1C140F]/70">

      <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-lg bg-[#F95716]/[0.08] blur-3xl dark:bg-[#F95716]/[0.10]" />

      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">

        <div className="flex items-start sm:items-center gap-4 sm:gap-5">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#F95716] to-[#D94208] text-white shadow-sm">
            <BlockchainShield size={30} />
          </span>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="px-2.5 py-1 rounded-md text-[10.5px] font-semibold uppercase tracking-wider bg-orange-500/10 text-[#F95716] border border-[#F95716]/20">
                Trụ cột chuỗi khối bất biến
              </span>
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10.5px] font-bold border ${!isLoaded
                  ? 'bg-neutral-500/10 text-neutral-500 border-neutral-500/20'
                  : isChainValid
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                    : 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20'
                }`}>
                <span className={`w-1.5 h-1.5 rounded-full ${!isLoaded ? 'bg-neutral-400' : isChainValid ? 'bg-emerald-500 animate-pulse' : 'bg-red-500 animate-ping'
                  }`} />
                {!isLoaded ? 'Đang đối soát sổ cái...' : isChainValid ? 'Sổ cái đồng bộ 100%' : 'Cảnh báo sai lệch'}
              </span>
            </div>
            <h3 className="text-base sm:text-lg font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] mt-1.5">
              Bảo chứng toàn vẹn chuỗi khối & chống gian lận
            </h3>
          </div>
        </div>

        <div className="flex items-center gap-3 sm:gap-4 flex-wrap lg:flex-nowrap border-t lg:border-t-0 pt-4 lg:pt-0 border-orange-950/5 dark:border-white/5">
          <div className="px-4 py-2.5 rounded-lg bg-orange-950/[0.02] dark:bg-white/[0.03] border border-orange-950/5 dark:border-white/10 min-w-[125px]">
            <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Trạng thái đối soát</div>
            <div className={`text-lg font-bold mt-0.5 ${
              !isLoaded ? 'text-neutral-400' : isChainValid ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
            }`}>
              {!isLoaded ? 'Đang tải...' : isChainValid ? '100% Khớp' : '0% Sai lệch'}
            </div>
          </div>
          <div className="px-4 py-2.5 rounded-lg bg-orange-950/[0.02] dark:bg-white/[0.03] border border-orange-950/5 dark:border-white/10 min-w-[100px]">
            <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Khối sổ cái</div>
            <div className="text-lg font-semibold text-[#1A1A1A] dark:text-[#F5F5F5] mt-0.5">
              {totalBlocks} khối
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('trace')}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-gradient-to-r from-[#F95716] to-[#DC460A] hover:from-[#EA4E10] hover:to-[#C83D08] text-white text-xs font-bold shadow-sm transition-all whitespace-nowrap cursor-pointer"
          >
            Tra cứu sổ cái
            <ArrowUpRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

