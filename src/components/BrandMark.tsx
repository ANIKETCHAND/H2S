"use client";

import React from "react";

interface BrandMarkProps {
  size?: number;
}

/**
 * Reusable geometric VayuGuard civic shield & atmospheric wind emblem.
 */
export function BrandMark({ size = 26 }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12 2.5L4.5 5.8V11.6C4.5 16.5 7.7 20.9 12 22.2C16.3 20.9 19.5 16.5 19.5 11.6V5.8L12 2.5Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M8.5 11.5C10 9.6 12.2 9.4 14 10.6C15.1 11.3 15.8 11.3 16.7 10.6"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M8.5 14.8C10 13.4 11.8 13.3 13.4 14.3"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}
