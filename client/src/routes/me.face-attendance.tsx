import { createFileRoute, useRouterState } from "@tanstack/react-router";
import React, { useState, useMemo, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FaceKioskTab } from "@/components/hr/FaceKioskTab";
import { FaceAttendanceLogsTab } from "@/components/hr/FaceAttendanceLogsTab";
import { fetchLoggedInUserFaceAccess } from "@/lib/face-attendance-api";
import { Card, CardContent } from "@/components/ui/card";
import { CameraOff, Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/me/face-attendance")({
  head: () => ({ meta: [{ title: "Face Attendance System · ESS" }] }),
  component: ESSFaceAttendancePage,
});

export default function ESSFaceAttendancePage() {
  const queryClient = useQueryClient();
  const searchStr = useRouterState({
    select: (s) => s.location.searchStr || "",
  });

  const { data: accessStatus } = useQuery({
    queryKey: ["logged_in_user_face_registration"],
    queryFn: fetchLoggedInUserFaceAccess,
    staleTime: 5000,
  });

  const [liveOverride, setLiveOverride] = useState<boolean | null>(null);

  useEffect(() => {
    const handleFaceStatusUpdated = (e: any) => {
      const code = e?.detail?.code;
      const isActive = e?.detail?.isActive;
      if (accessStatus?.empCode && code) {
        const c1 = accessStatus.empCode.trim().toUpperCase();
        const c2 = String(code).trim().toUpperCase();
        const unpadded1 = !isNaN(Number(c1)) ? String(parseInt(c1, 10)) : c1;
        const unpadded2 = !isNaN(Number(c2)) ? String(parseInt(c2, 10)) : c2;
        if (c1 === c2 || unpadded1 === unpadded2) {
          setLiveOverride(isActive);
        }
      }
      queryClient.invalidateQueries({ queryKey: ["logged_in_user_face_registration"] });
    };
    window.addEventListener("face_profile_status_updated_event", handleFaceStatusUpdated);
    return () => {
      window.removeEventListener("face_profile_status_updated_event", handleFaceStatusUpdated);
    };
  }, [accessStatus?.empCode, queryClient]);

  const activeTab = useMemo(() => {
    const sp = new URLSearchParams(searchStr);
    const t = sp.get("tab");
    if (t === "logs" || t === "log") return "logs";
    return "kiosk";
  }, [searchStr]);

  const isAllowed = liveOverride !== null ? liveOverride : (accessStatus ? accessStatus.isAllowed : true);

  if (!isAllowed) {
    return (
      <div className="flex flex-col h-full flex-1 items-center justify-center p-4 sm:p-6 text-center max-w-lg mx-auto">
        <Card className="border-rose-300 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/20 shadow-lg">
          <CardContent className="p-6 sm:p-8 space-y-4">
            <div className="mx-auto w-14 h-14 rounded-full bg-rose-100 dark:bg-rose-900/60 text-rose-600 dark:text-rose-300 flex items-center justify-center border-2 border-rose-300">
              <CameraOff className="h-7 w-7" />
            </div>
            <div className="space-y-2">
              <Badge className="bg-rose-600 text-white font-bold text-xs uppercase tracking-wider">
                Module Access Disabled
              </Badge>
              <h3 className="text-lg font-bold text-foreground">Face Attendance Access Disabled</h3>
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                Your biometric face attendance profile access has been turned <strong className="text-rose-600 dark:text-rose-400">OFF</strong> by Administrator / HR.
              </p>
              <div className="p-3 bg-background rounded-lg border border-border text-xs text-muted-foreground space-y-1">
                <div className="font-semibold text-foreground flex items-center justify-center gap-1">
                  <Lock className="h-3.5 w-3.5 text-rose-500" />
                  Camera &amp; Attendance Pages Locked
                </div>
                <div>You cannot access the Face Kiosk camera or transaction logs while disabled. Please contact HR to re-enable your profile.</div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full flex-1 min-h-0 p-1 sm:p-2 md:p-4 overflow-hidden">
      <div className="flex-1 min-h-0 overflow-y-auto pb-10 sm:pb-6">
        {activeTab === "logs" ? (
          <FaceAttendanceLogsTab isESS={true} />
        ) : (
          <FaceKioskTab
            isESS={true}
            essEmployeeCode={accessStatus?.empCode}
            essEmployeeName={accessStatus?.name}
          />
        )}
      </div>
    </div>
  );
}
