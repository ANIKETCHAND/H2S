"use client";

import React, { useState, type ReactNode } from "react";
import Image from "next/image";
import type { AtmosphereTone } from "@/utils/presentation";

export type { AtmosphereTone };

interface TonePaletteConfig {
  imageSrc: string;
  baseColor: string;
  skyGradient: string;
  bottomFadeGradient: string;
  scrimGradient: string;
  imageFilter: string;
  imageOpacityClass: string;
}

const TONE_PALETTES: Record<AtmosphereTone, TonePaletteConfig> = {
  sunny: {
    imageSrc: "/images/atmosphere-sunny.jpg",
    baseColor: "#1E5B75",
    skyGradient:
      "linear-gradient(180deg, #3A8EE6 0%, #7EC2F3 34%, #88D0E4 56%, #3679B8 78%, #2E738E 90%, #1E5B75 100%)",
    bottomFadeGradient:
      "linear-gradient(180deg, rgba(46, 115, 142, 0) 0%, rgba(46, 115, 142, 0.34) 48%, #2E738E 78%, #1E5B75 100%)",
    scrimGradient:
      "linear-gradient(90deg, rgba(10, 42, 78, 0.52) 0%, rgba(10, 42, 78, 0.24) 55%, rgba(10, 42, 78, 0) 100%)",
    imageFilter: "none",
    imageOpacityClass: "opacity-100",
  },
  haze: {
    imageSrc: "/images/atmosphere-haze.jpg",
    baseColor: "#5A4622",
    skyGradient:
      "linear-gradient(180deg, #B88B44 0%, #D0A964 42%, #7E6332 76%, #634C26 90%, #5A4622 100%)",
    bottomFadeGradient:
      "linear-gradient(180deg, rgba(126, 99, 50, 0) 0%, rgba(126, 99, 50, 0.44) 50%, #7E6332 78%, #5A4622 100%)",
    scrimGradient:
      "linear-gradient(90deg, rgba(46, 33, 12, 0.38) 0%, rgba(46, 33, 12, 0.16) 55%, rgba(46, 33, 12, 0.04) 100%)",
    imageFilter: "none",
    imageOpacityClass: "opacity-95",
  },
  smog: {
    imageSrc: "/images/atmosphere-haze.jpg",
    baseColor: "#4A391C",
    skyGradient:
      "linear-gradient(180deg, #9A7236 0%, #B88B44 40%, #7E6332 76%, #4A391C 100%)",
    bottomFadeGradient:
      "linear-gradient(180deg, rgba(90, 70, 34, 0) 0%, rgba(90, 70, 34, 0.52) 48%, #634C26 78%, #4A391C 100%)",
    scrimGradient:
      "linear-gradient(90deg, rgba(38, 26, 10, 0.46) 0%, rgba(38, 26, 10, 0.22) 55%, rgba(38, 26, 10, 0.08) 100%)",
    imageFilter: "saturate(0.86) contrast(1.06) brightness(0.9)",
    imageOpacityClass: "opacity-90",
  },
  cloudy: {
    imageSrc: "/images/atmosphere-sunny.jpg",
    baseColor: "#2C3F4D",
    skyGradient:
      "linear-gradient(180deg, #5A6E7F 0%, #7E93A6 40%, #3D5566 76%, #2F4556 90%, #2C3F4D 100%)",
    bottomFadeGradient:
      "linear-gradient(180deg, rgba(61, 85, 102, 0) 0%, rgba(61, 85, 102, 0.52) 48%, #3D5566 78%, #2C3F4D 100%)",
    scrimGradient:
      "linear-gradient(180deg, rgba(42, 58, 72, 0.42) 0%, rgba(47, 69, 86, 0.34) 55%, rgba(44, 63, 77, 0.62) 100%)",
    imageFilter: "saturate(0.3) brightness(0.86) contrast(0.94)",
    imageOpacityClass: "opacity-75",
  },
  night: {
    imageSrc: "/images/atmosphere-night.jpg",
    baseColor: "#050C1B",
    skyGradient:
      "linear-gradient(180deg, #070D1D 0%, #112142 44%, #0B172F 76%, #081329 88%, #050C1B 100%)",
    bottomFadeGradient:
      "linear-gradient(180deg, rgba(11, 23, 47, 0) 0%, rgba(11, 23, 47, 0.5) 48%, #0B172F 78%, #050C1B 100%)",
    scrimGradient:
      "linear-gradient(90deg, rgba(5, 11, 24, 0.38) 0%, rgba(5, 11, 24, 0.14) 55%, rgba(5, 11, 24, 0.04) 100%)",
    imageFilter: "none",
    imageOpacityClass: "opacity-95",
  },
  rain: {
    imageSrc: "/images/atmosphere-sunny.jpg",
    baseColor: "#1D3C42",
    skyGradient:
      "linear-gradient(180deg, #2E474C 0%, #49666A 40%, #2E5E63 74%, #2B5459 86%, #1D3C42 100%)",
    bottomFadeGradient:
      "linear-gradient(180deg, rgba(43, 84, 89, 0) 0%, rgba(43, 84, 89, 0.56) 48%, #2B5459 78%, #1D3C42 100%)",
    scrimGradient:
      "linear-gradient(180deg, rgba(25, 48, 52, 0.52) 0%, rgba(35, 75, 82, 0.42) 55%, rgba(29, 60, 66, 0.72) 100%)",
    imageFilter: "saturate(0.36) hue-rotate(14deg) brightness(0.66) contrast(1.04)",
    imageOpacityClass: "opacity-70",
  },
};

export interface AtmosphereBackdropProps {
  /** Atmospheric visual mood matching live weather, daylight, and AQI severity. */
  tone?: AtmosphereTone;
  /** Optional height class for the illustrated horizon band (e.g. "h-[560px]" or "min-h-[520px]"). */
  heroHeightClass?: string;
  /** Render a fixed full-viewport backdrop canvas (ideal for /dashboard); defaults to true when children are omitted. */
  fixed?: boolean;
  /** Disable decorative sky photography and render solid high-contrast surface instead. */
  highContrast?: boolean;
  /** Render the backdrop photograph once ready; deferring avoids double-fetching during initial report load. */
  showPhotography?: boolean;
  className?: string;
  children?: ReactNode;
}

function BackdropLayers({
  tone,
  heroHeightClass,
  highContrast,
  showPhotography,
  contained,
}: {
  tone: AtmosphereTone;
  heroHeightClass?: string;
  highContrast: boolean;
  showPhotography: boolean;
  contained: boolean;
}) {
  const palette = TONE_PALETTES[tone];
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = showPhotography && !highContrast && failedSrc !== palette.imageSrc;

  const bandClass = contained
    ? "absolute inset-0"
    : `relative w-full ${heroHeightClass ?? "h-[68vh] min-h-[440px] max-h-[760px]"}`;

  return (
    <div
      aria-hidden="true"
      className="atmos-backdrop-media pointer-events-none absolute inset-0 overflow-hidden"
      style={{
        backgroundColor: palette.baseColor,
      }}
    >
      <div
        className={bandClass}
        style={{
          backgroundImage: palette.skyGradient,
        }}
      >
        {showImage && (
          <Image
            src={palette.imageSrc}
            alt=""
            fill
            sizes="100vw"
            loading="eager"
            quality={75}
            onError={() => setFailedSrc(palette.imageSrc)}
            className={`object-cover object-[center_36%] transition-opacity duration-500 ${palette.imageOpacityClass}`}
            style={{ filter: palette.imageFilter }}
          />
        )}
        <div
          className="absolute inset-0"
          style={{ backgroundImage: palette.scrimGradient }}
        />
        <div
          className="absolute inset-x-0 bottom-0 h-44 sm:h-56"
          style={{ backgroundImage: palette.bottomFadeGradient }}
        />
      </div>
    </div>
  );
}

/**
 * Full-bleed One UI Concept C atmospheric landscape canvas with tone-matched
 * CSS gradient fallbacks, smooth bottom fade, and fixed or hero-container modes.
 */
export function AtmosphereBackdrop({
  tone = "sunny",
  heroHeightClass,
  fixed,
  highContrast = false,
  showPhotography = true,
  className = "",
  children,
}: AtmosphereBackdropProps) {
  const isBackgroundOnly = children === undefined;
  const useFixedCanvas = fixed ?? isBackgroundOnly;

  if (isBackgroundOnly) {
    return (
      <div
        aria-hidden="true"
        data-atmos-tone={tone}
        className={`atmos-backdrop pointer-events-none ${
          useFixedCanvas ? "fixed inset-0 z-0" : "absolute inset-0 z-0"
        } overflow-hidden ${className}`}
      >
        <BackdropLayers
          tone={tone}
          heroHeightClass={heroHeightClass}
          highContrast={highContrast}
          showPhotography={showPhotography}
          contained={false}
        />
      </div>
    );
  }

  if (useFixedCanvas) {
    return (
      <div
        data-atmos-tone={tone}
        className={`atmos-surface relative min-h-screen ${className}`}
      >
        <div
          aria-hidden="true"
          className="atmos-backdrop pointer-events-none fixed inset-0 z-0 overflow-hidden"
        >
          <BackdropLayers
            tone={tone}
            heroHeightClass={heroHeightClass}
            highContrast={highContrast}
            showPhotography={showPhotography}
            contained={false}
          />
        </div>
        <div className="relative z-10">{children}</div>
      </div>
    );
  }

  return (
    <div
      data-atmos-tone={tone}
      className={`atmos-surface relative overflow-hidden ${heroHeightClass ?? ""} ${className}`}
    >
      <div
        aria-hidden="true"
        className="atmos-backdrop pointer-events-none absolute inset-0 z-0 overflow-hidden"
      >
        <BackdropLayers
          tone={tone}
          heroHeightClass={heroHeightClass}
          highContrast={highContrast}
          showPhotography={showPhotography}
          contained
        />
      </div>
      <div className="relative z-10">{children}</div>
    </div>
  );
}
