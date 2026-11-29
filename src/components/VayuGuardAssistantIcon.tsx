"use client";

import React, { useId } from "react";

interface VayuGuardAssistantIconProps {
  size?: number;
  showStatusDot?: boolean;
  className?: string;
}

/**
 * Coastal One UI cloud mascot for VayuGuard Assistant with expressive eyes and smile,
 * styled in sunlit sky-white to aquamarine tones matching the coastal frosted theme.
 */
export function VayuGuardAssistantIcon({
  size = 40,
  showStatusDot = false,
  className = "",
}: VayuGuardAssistantIconProps) {
  const uid = useId().replace(/:/g, "");
  const cloudGradId = `vg-ai-cloud-${uid}`;
  const shadowGradId = `vg-ai-cloud-rim-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient
          id={cloudGradId}
          x1="18"
          y1="14"
          x2="48"
          y2="49"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="58%" stopColor="#E0F2FE" />
          <stop offset="100%" stopColor="#7DD3FC" />
        </linearGradient>
        <linearGradient
          id={shadowGradId}
          x1="20"
          y1="38"
          x2="44"
          y2="48"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#BAE6FD" stopOpacity="0" />
          <stop offset="100%" stopColor="#2DD4BF" stopOpacity="0.32" />
        </linearGradient>
      </defs>

      {/* Puffy sunlit One UI coastal cloud body */}
      <path
        d="M18.5 47C11.5 47 7 42.3 7 36.2C7 30.8 10.6 26.4 15.6 25.5C16.5 18.2 22.8 13.5 30.4 14.2C35.8 14.7 40.2 18.0 42.2 22.8C43.4 22.3 44.8 22.2 46.2 22.4C52.5 23.2 57 28.5 57 35.0C57 41.8 51.8 47 45.2 47H18.5Z"
        fill={`url(#${cloudGradId})`}
        stroke="#07213D"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Soft aquamarine under-rim tint */}
      <path
        d="M14 42.5C16.2 45 19.2 45.6 23 45.6H44.5C48.8 45.6 52.2 43.6 54.2 40.4C52.4 44.4 48.8 46.2 44.8 46.2H18.8C16.8 46.2 15.2 44.9 14 42.5Z"
        fill={`url(#${shadowGradId})`}
      />

      {/* Sunlit crest highlight */}
      <path
        d="M21.2 22.8C23.1 19.0 26.7 17.1 31.1 17.5"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity="0.92"
      />

      {/* Soft rosy-sky cheek accents */}
      <ellipse cx="20.6" cy="37.4" rx="2.3" ry="1.3" fill="#38BDF8" opacity="0.32" />
      <ellipse cx="43.4" cy="37.4" rx="2.3" ry="1.3" fill="#2DD4BF" opacity="0.32" />

      {/* Expressive deep coastal-navy eyes with sunlit glint */}
      <ellipse cx="26" cy="33.2" rx="2.6" ry="3.6" fill="#07213D" />
      <ellipse cx="38" cy="33.2" rx="2.6" ry="3.6" fill="#07213D" />
      <circle cx="25.1" cy="31.8" r="1.05" fill="#F8FAFC" />
      <circle cx="37.1" cy="31.8" r="1.05" fill="#F8FAFC" />

      {/* Warm friendly smile mouth */}
      <path
        d="M27.6 39.2Q32 43.2 36.4 39.2"
        stroke="#07213D"
        strokeWidth="2.4"
        strokeLinecap="round"
        fill="none"
      />

      {/* Live Gemini status orb */}
      {showStatusDot && (
        <circle
          cx="50.5"
          cy="46.5"
          r="5.2"
          fill="#34D399"
          stroke="#07213D"
          strokeWidth="2.4"
        />
      )}
    </svg>
  );
}
