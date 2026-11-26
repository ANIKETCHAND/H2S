import type { Metadata } from "next";
import { VayuGuardDashboard } from "@/components/VayuGuardDashboard";

export const metadata: Metadata = {
  title: "VayuGuard Workspace — Live Air Quality, Maps & Smog Action Command",
  description:
    "Interactive command workspace with live Google Weather & AQI, smog dispersion explorer, household profile exposure modeling, and Gemini personalized action plans.",
};

export default function DashboardPage() {
  return <VayuGuardDashboard />;
}
