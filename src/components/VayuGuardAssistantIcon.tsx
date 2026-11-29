"use client";

import React, { useId } from "react";

interface VayuGuardAssistantIconProps {
  size?: number;
  showStatusDot?: boolean;
  className?: string;
}

/**
 * Custom coastal-breeze spirit mascot for VayuGuard Assistant, echoing the sunlit
 * cerulean-to-mint One UI palette across both the floating launcher and header.
 */
export function VayuGuardAssistantIcon({
  size = 40,
  showStatusDot = false,
  className = "",
}: VayuGuardAssistantIconProps) {
  const uid = useId().replace(/:/g, "");
  const hoodGradId = `vg-ai-hood-${uid}`;
  const visorGradId = `vg-ai-visor-${uid}`;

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
        <linearGradient id={hoodGradId} x1="12" y1="10" x2="54" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#93E5FF" />
          <stop offset="52%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#2DD4BF" />
        </linearGradient>
        <linearGradient id={visorGradId} x1="20" y1="26" x2="42" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#071930" />
          <stop offset="100%" stopColor="#0B2A4A" />
        </linearGradient>
      </defs>

      {/* Breeze-hood cloak with playful top-right air swirl wisp */}
      <path
        d="M30.5 14C22.2 14.5 13 24.4 12.2 35.8C11.6 44.3 18.6 51.5 31 51.5C43.2 51.5 49.4 44.4 49 35.5C48.7 28.8 45.4 23.2 40.9 19.6C44.8 18.8 49.5 19.8 52.8 15.8C54.6 13.7 52.6 11.4 50.2 13.1C47.7 14.9 43.2 13.8 39.2 14.2C36.4 13.7 33.4 13.8 30.5 14Z"
        fill={`url(#${hoodGradId})`}
        stroke="#07213D"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Sunlit crest highlight */}
      <path
        d="M19.5 28.5C21.2 23.1 25.4 19.5 30.8 19.1"
        stroke="#E0F7FF"
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity="0.85"
      />

      {/* Calm deep ocean-navy visor recess */}
      <path
        d="M31 24.8C24.2 24.8 18.8 30.1 18.8 36.8C18.8 42.3 24 45.8 31 45.8C38 45.8 42.8 42.3 42.8 36.8C42.8 30.1 37.6 24.8 31 24.8Z"
        fill={`url(#${visorGradId})`}
        stroke="#BAE6FD"
        strokeWidth="1.2"
        strokeOpacity="0.45"
      />

      {/* Expressive friendly luminous eyes */}
      <ellipse cx="26.3" cy="35.6" rx="2.7" ry="4.2" fill="#F0FDFA" />
      <ellipse cx="35.5" cy="35.6" rx="2.7" ry="4.2" fill="#F0FDFA" />
      <circle cx="25.5" cy="34.1" r="1" fill="#7DD3FC" />
      <circle cx="34.7" cy="34.1" r="1" fill="#7DD3FC" />

      {/* Live Gemini status orb */}
      {showStatusDot && (
        <circle
          cx="49.5"
          cy="48.5"
          r="5.5"
          fill="#34D399"
          stroke="#07213D"
          strokeWidth="2.6"
        />
      )}
    </svg>
  );
}
