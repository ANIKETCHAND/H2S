"use client";

import React from "react";

interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * Geometric VayuGuard civic shield & atmospheric wind emblem tuned for One UI frosted surfaces.
 */
export function BrandMark({ size = 26, className = "" }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M12 2.4L4.6 5.7V11.5C4.6 16.4 7.8 20.8 12 22.1C16.2 20.8 19.4 16.4 19.4 11.5V5.7L12 2.4Z"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinejoin="round"
      />
      <path
        d="M8.3 11.2C9.9 9.3 12.1 9.1 13.9 10.3C15.1 11.1 15.9 11 16.8 10.2"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
      />
      <path
        d="M8.3 14.6C9.8 13.2 11.7 13.1 13.5 14.1"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
      />
      <circle cx="15.8" cy="14.2" r="1.05" fill="currentColor" />
    </svg>
  );
}
