import type { Metadata } from "next";
import { VayuGuardDashboard } from "@/components/VayuGuardDashboard";

export const metadata: Metadata = {
  title: "VayuGuard Workspace — Live Air Quality, Forecasts & Smog Action Command",
  description:
    "Interactive command workspace with live air quality and weather telemetry (Open-Meteo / Google), multi-horizon smog forecasts, household exposure modeling, and Gemini personalized action plans.",
};

export default function DashboardPage() {
  return <VayuGuardDashboard />;
}
