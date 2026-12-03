import React from "react";

export function KalioLogo({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Kalio mark"
      className="shrink-0"
    >
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="7.5"
        fill="#090B0C"
        stroke="#182620"
        strokeWidth="1.25"
      />
      <path
        d="M22.36 9.64A9 9 0 1 0 24.48 19.08"
        stroke="#10B981"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M16 16L23.2 8.8"
        stroke="#34D399"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="16" cy="16" r="2.2" fill="#34D399" />
    </svg>
  );
}
