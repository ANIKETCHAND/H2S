import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "VayuGuard — Urban Air Quality & Winter Smog Assistant",
  description:
    "Atmospheric frosted-glass command center for live urban air quality, thermal inversion detection, personalized GenAI smog protection routines, indoor air quality hacks, and household exposure modeling.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1E5B75",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-[#1E5B75] font-sans text-slate-900 antialiased selection:bg-sky-300/35 selection:text-white">
        {children}
      </body>
    </html>
  );
}
