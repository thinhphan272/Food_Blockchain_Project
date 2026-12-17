import React from 'react';
import { QRCodeSVG } from 'qrcode.react';

export default function QrMatrixSvg({ value = '', size = 136, accentColor = '#0f172a' }) {
  const qrValue = String(value || 'SMARTCHAIN');

  return (
    <div className="inline-flex flex-col items-center bg-white p-2.5 rounded-xl border border-slate-200 shadow-sm">
      <QRCodeSVG
        value={qrValue}
        size={size}
        level="M"
        fgColor={accentColor}
        bgColor="#ffffff"
        includeMargin={false}
        aria-label={`QR Code for ${qrValue}`}
      />
      <span className="mt-1.5 tabular-nums text-[10px] font-semibold text-slate-600 tracking-tight truncate max-w-[140px]">
        {qrValue}
      </span>
    </div>
  );
}

