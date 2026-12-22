import React, { useId } from 'react';

interface VelaLogoProps {
  size?: 'sm' | 'md' | 'lg';
  light?: boolean;
}

export const VelaLogo: React.FC<VelaLogoProps> = ({ size = 'md', light = false }) => {
  const gradId = useId();
  const iconCls = size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-10 w-10' : 'h-8 w-8';
  const textCls = size === 'sm' ? 'text-xl' : size === 'lg' ? 'text-3xl' : 'text-2xl';

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg className={`${iconCls} shrink-0`} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id={gradId} x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
            <stop stopColor="#7C6AF6" />
            <stop offset="1" stopColor="#6052D8" />
          </linearGradient>
        </defs>
        <path
          d="M7.5 8.5C9.5 6.5 13 6.5 15 8.5L18 11.5L21 8.5C23 6.5 26.5 6.5 28.5 8.5C30.5 10.5 30.5 14 28.5 16L20.5 27.5C19.2 29.4 16.8 29.4 15.5 27.5L7.5 16C5.5 14 5.5 10.5 7.5 8.5Z"
          fill={`url(#${gradId})`}
        />
        <path
          d="M14.2 14.5L18 20.2L21.8 14.5"
          stroke="white"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span
        className={`font-syne ${textCls} font-bold tracking-tight ${
          light ? 'text-white' : 'text-[#0B0B14]'
        }`}
      >
        Vela
      </span>
    </span>
  );
};
