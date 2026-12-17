import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, CheckCircle } from '../MomentumIcons';

export default function CustomSelect({
  value,
  onChange,
  options = [],
  placeholder = 'Chọn một mục...',
  className = '',
  popoverClassName = '',
  align = 'left',
  size = 'md',
  dotIndicator = false,
  fullWidth = false,
  variant = 'default',
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState({});
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);

  useLayoutEffect(() => {
    if (!isOpen || !triggerRef.current) return undefined;
    const updatePosition = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const width = Math.max(rect.width, 240);
      const nextStyle = {
        position: 'fixed',
        top: Math.round(rect.bottom + 6),
        minWidth: `${Math.round(rect.width)}px`,
        maxWidth: '380px',
        zIndex: 9992,
      };
      if (align === 'right') {
        nextStyle.right = `${Math.max(12, Math.round(window.innerWidth - rect.right))}px`;
      } else {
        const maxLeft = Math.max(12, window.innerWidth - width - 12);
        nextStyle.left = `${Math.min(Math.round(rect.left), maxLeft)}px`;
      }
      setMenuStyle(nextStyle);
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, align]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target) &&
        (!popoverRef.current || !popoverRef.current.contains(event.target))
      ) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const selectedOption = options.find((opt) => String(opt.value) === String(value));

  const sizeClasses = {
    sm: 'py-1.5 px-3 text-[11.5px]',
    md: 'py-2 px-3.5 text-xs',
    lg: 'py-2.5 px-4 text-[13px]',
  }[size] || 'py-2 px-3.5 text-xs';

  const isDarkGlass = variant === 'darkGlass';

  return (
    <div className={`relative text-left ${fullWidth ? 'block w-full' : 'inline-block'}`} ref={containerRef}>

      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`inline-flex items-center justify-between gap-2.5 max-w-full overflow-hidden rounded-lg border font-semibold transition-all focus:outline-none cursor-pointer ${
          fullWidth ? 'w-full' : ''
        } ${
          isDarkGlass
            ? 'border-white/20 bg-white/[0.10] text-white backdrop-blur-md hover:border-[#F95716] hover:bg-white/[0.15]'
            : 'border-black/10 bg-white text-[#1A1A1A] shadow-sm hover:border-[#F95716]/55 hover:bg-[#FFF9F6] dark:border-orange-500/20 dark:bg-[#1C140F] dark:text-[#F5F5F5]'
        } ${sizeClasses} ${isOpen && !isDarkGlass ? 'border-[#F95716] ring-2 ring-[#F95716]/15' : ''} ${className}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1 truncate">
          {dotIndicator && (
            <span className="h-2 w-2 rounded-full bg-[#F95716] shrink-0" />
          )}
          <span className="truncate">
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          {selectedOption?.subLabel && (
            <span className={`hidden sm:inline tabular-nums text-[11px] font-medium truncate ${isDarkGlass ? 'text-white/65' : 'text-neutral-500 dark:text-neutral-400'}`}>
              &bull; {selectedOption.subLabel}
            </span>
          )}
        </div>
        <ChevronDown
          size={14}
          className={`shrink-0 transition-transform duration-200 ${
            isDarkGlass ? 'text-white/70' : 'text-neutral-400'
          } ${isOpen ? 'rotate-180 text-[#F95716]' : ''}`}
        />
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            style={menuStyle}
            className={`rounded-xl border p-1.5 shadow-[0_18px_48px_rgba(26,20,14,0.18)] ${
              isDarkGlass
                ? 'border-white/20 bg-[#1B120C] text-white'
                : 'border-black/10 bg-white dark:border-orange-500/25 dark:bg-[#1C140F]'
            } ${popoverClassName}`}
            role="listbox"
          >
            <div className="max-h-64 overflow-y-auto space-y-0.5 overscroll-contain custom-scrollbar">
              {options.map((opt) => {
                const isSelected = String(opt.value) === String(value);
                return (
                  <button
                    type="button"
                    key={opt.value}
                    onClick={() => {
                      onChange(opt.value);
                      setIsOpen(false);
                    }}
                    role="option"
                    aria-selected={isSelected}
                    className={`w-full text-left flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
                      isDarkGlass
                        ? isSelected
                          ? 'bg-[#F95716]/25 text-white font-semibold'
                          : 'text-white/85 hover:bg-white/10 hover:text-white'
                        : isSelected
                          ? 'bg-[#FFF3EC] text-[#F95716] font-semibold dark:bg-[#F95716]/15'
                          : 'text-[#1A1A1A] hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-white/[0.06] dark:hover:text-white'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 truncate">
                        <span className="truncate">{opt.label}</span>
                      </div>
                      {opt.subLabel && (
                        <div className={`tabular-nums text-[10.5px] font-normal truncate mt-0.5 ${isDarkGlass ? 'text-white/55' : 'text-neutral-500 dark:text-neutral-400'}`}>
                          {opt.subLabel}
                        </div>
                      )}
                    </div>
                    {isSelected && (
                      <span className="text-[#F95716] shrink-0">
                        <CheckCircle size={15} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

