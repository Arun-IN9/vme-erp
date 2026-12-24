import { createFileRoute, useRouterState } from "@tanstack/react-router";
import React, { useMemo } from "react";
import { FaceKioskTab } from "@/components/hr/FaceKioskTab";
import { FaceRegistrationTab } from "@/components/hr/FaceRegistrationTab";
import { FaceAttendanceLogsTab } from "@/components/hr/FaceAttendanceLogsTab";

export const Route = createFileRoute("/hr/face-attendance")({
  head: () => ({ meta: [{ title: "Face Attendance · HR" }] }),
  component: FaceAttendancePage,
});

export default function FaceAttendancePage() {
  const searchStr = useRouterState({
    select: (s) => s.location.searchStr || "",
  });

  const activeTab = useMemo(() => {
    const sp = new URLSearchParams(searchStr);
    const t = sp.get("tab");
    if (t === "register" || t === "registration") return "register";
    if (t === "logs" || t === "log") return "logs";
    return "kiosk";
  }, [searchStr]);

  return (
    <div className="flex flex-col h-full flex-1 min-h-0 p-1.5 xs:p-2 sm:p-4 md:p-6 overflow-hidden">
      <div className="flex-1 min-h-0 overflow-y-auto pb-10 sm:pb-6">
        {activeTab === "kiosk" && <FaceKioskTab />}
        {activeTab === "register" && <FaceRegistrationTab />}
        {activeTab === "logs" && <FaceAttendanceLogsTab />}
      </div>
    </div>
  );
}
