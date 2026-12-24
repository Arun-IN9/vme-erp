import { createFileRoute, Link } from "@tanstack/react-router";
import React from "react";
import { FaceKioskTab } from "@/components/hr/FaceKioskTab";
import { ScanFace, ArrowLeft, ShieldCheck, Sparkles } from "lucide-react";
import logo from "@/assets/vme-precast-logo.png.asset.json";

export const Route = createFileRoute("/face-attendance")({
  head: () => ({
    meta: [
      { title: "Face Attendance · VME Precast" },
      { name: "description", content: "Direct Biometric Mobile Face Attendance Kiosk for VME Precast workers and subcontractors." },
    ],
  }),
  component: PublicFaceAttendancePage,
});

export default function PublicFaceAttendancePage() {
  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground relative overflow-hidden">
      {/* Background Subtle Blueprint Grid */}
      <div
        aria-hidden
        className="absolute inset-0 opacity-[0.04] pointer-events-none"
        style={{
          backgroundImage:
            "linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />
      <div aria-hidden className="absolute -top-32 -right-32 w-96 h-96 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />
      <div aria-hidden className="absolute top-1/2 -left-32 w-80 h-80 rounded-full bg-primary/10 blur-3xl pointer-events-none" />

      {/* Top Navigation Bar */}
      <header className="relative z-10 flex items-center justify-between px-3 sm:px-6 py-2.5 sm:py-3 border-b border-border/60 backdrop-blur-md bg-card/60">
        <div className="flex items-center gap-2 sm:gap-4">
          <Link
            to="/"
            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground font-mono uppercase tracking-wider px-2 py-1 rounded border border-border/50 hover:bg-accent/10 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden xs:inline">Home</span>
          </Link>
          <Link to="/" className="flex items-center gap-2">
            <img src={logo.url} alt="VME Precast" className="h-7 sm:h-8 w-auto" />
          </Link>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800/60 px-2.5 py-1 rounded-full">
            <Sparkles className="h-3 w-3" />
            <span>Direct Mobile Kiosk</span>
          </div>
          <Link
            to="/auth"
            className="text-xs font-mono uppercase tracking-wider px-3 py-1.5 border border-border rounded-sm hover:bg-accent/10 transition-colors"
          >
            Sign In
          </Link>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 flex flex-col p-2 sm:p-4 md:p-6 overflow-y-auto relative z-10">
        <div className="w-full max-w-5xl mx-auto space-y-3">
          {/* Header Banner */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 p-3 sm:p-4 rounded-lg bg-gradient-to-r from-emerald-950/30 via-card to-card border border-emerald-500/20 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-600/20 text-emerald-500 flex items-center justify-center border border-emerald-500/30 shrink-0 shadow-sm">
                <ScanFace className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
                  Face Attendance Kiosk
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 uppercase tracking-wider">
                    Live GPS Verified
                  </span>
                </h1>
                <p className="text-xs text-muted-foreground">
                  Position your face inside the green guide oval to verify and mark your attendance automatically.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-muted-foreground self-end sm:self-center">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              <span className="font-mono text-[11px]">Anti-Spoofing &amp; Geofenced</span>
            </div>
          </div>

          {/* Kiosk Scanner Component */}
          <FaceKioskTab isStandalonePublic={true} />
        </div>
      </main>
    </div>
  );
}
