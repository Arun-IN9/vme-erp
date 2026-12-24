import React, { useState, useRef, useEffect, useMemo } from "react";
import Webcam from "react-webcam";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Camera,
  CheckCircle2,
  AlertCircle,
  Trash2,
  UserCheck,
  Search,
  ScanFace,
  Loader2,
  RefreshCw,
  Sparkles,
  Eye,
  Pencil,
  Calendar,
  ShieldCheck,
  CameraOff,
  X,
  MapPin,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useDatabaseEmployees, DatabaseEmployee, getDatabaseEmployee } from "@/lib/db-employees";
import { getEmployeeEffectiveStatus } from "@/lib/hr-status";
import {
  fetchAllFaceRegistrations,
  saveFaceRegistration,
  deleteFaceRegistration,
  updateFaceRegistrationStatus,
  updateFaceRegistrationLocation,
  getFaceProfileEffectiveStatus,
  FaceRegistrationRecord,
  fetchAllWorkLocations,
  WorkLocationItem,
} from "@/lib/face-attendance-api";
import {
  extractSingleFaceDescriptorStrict,
  extractAlignedFaceDescriptor,
  verifyFaceLivenessStrict,
  loadFaceApiModels,
  detectFaceCountStatus,
  FaceCountStatus,
  findBestFaceMatch,
} from "@/lib/face-recognition";
import {
  triggerCooldownAlert,
  isAlertInCooldown,
  getAlertRemainingCooldownSec,
} from "@/lib/audio-feedback";
import { SquareEdgeFaceTracker } from "@/components/hr/SquareEdgeFaceTracker";

export function FaceRegistrationTab() {
  const queryClient = useQueryClient();
  const webcamRef = useRef<Webcam>(null);

  const [mounted, setMounted] = useState(false);
  const [isCameraOn, setIsCameraOn] = useState(true);

  // Model loading state
  const [modelReady, setModelReady] = useState(false);
  const [modelLoadingError, setModelLoadingError] = useState<string | null>(null);
  const [faceStatus, setFaceStatus] = useState<FaceCountStatus>({
    count: 0,
    isSingleFace: false,
    isMultiple: false,
    isAligned: false,
    statusMessage: "Initializing camera...",
  });

  // Form states
  const [selectedLocation, setSelectedLocation] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedEmpCode, setSelectedEmpCode] = useState("");
  const [selectedEmp, setSelectedEmp] = useState<DatabaseEmployee | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);
  const [capturedDescriptor, setCapturedDescriptor] = useState<number[] | null>(null);

  // Modal states for View, Edit Location and Delete
  const [viewingProfile, setViewingProfile] = useState<FaceRegistrationRecord | null>(null);
  const [editingLocationProfile, setEditingLocationProfile] = useState<FaceRegistrationRecord | null>(null);
  const [editLocationValue, setEditLocationValue] = useState<string>("");
  const [deletingProfile, setDeletingProfile] = useState<FaceRegistrationRecord | null>(null);
  const [localStatusOverrides, setLocalStatusOverrides] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setMounted(true);
  }, []);

  // Fetch Locations from DB `locations` table & API
  const { data: locationsList = [] } = useQuery<WorkLocationItem[]>({
    queryKey: ["all_work_locations_db"],
    queryFn: fetchAllWorkLocations,
    staleTime: 10 * 60 * 1000,
  });

  // Auto-fetch working location for signed in user (e.g. subcontractor labour)
  useEffect(() => {
    async function fetchLoggedInUserLocation() {
      try {
        const { data: userData } = await supabase.auth.getUser();
        if (userData?.user?.email?.endsWith("@employee.precast.erp")) {
          const empCode = userData.user.email.split("@")[0].toUpperCase();
          const unpadded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)) : empCode;
          const padded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)).padStart(5, "0") : empCode;

          // Check subcontractor_labour first
          const { data: sub } = await (supabase as any)
            .from("subcontractor_labour")
            .select("working_location")
            .or(`employee_code.ilike.${empCode},employee_code.ilike.${unpadded},employee_code.ilike.${padded}`)
            .maybeSingle();

          if (sub?.working_location) {
            setSelectedLocation(sub.working_location);
            return;
          }

          // Check vme_staff
          const { data: staff } = await (supabase as any)
            .from("vme_staff")
            .select("location")
            .or(`emp_id.ilike.${empCode},emp_id.ilike.${unpadded},emp_id.ilike.${padded}`)
            .maybeSingle();

          if (staff?.location) {
            setSelectedLocation(staff.location);
            return;
          }

          // Check blue_collar_employees
          const { data: bc } = await (supabase as any)
            .from("blue_collar_employees")
            .select("location")
            .or(`emp_id.ilike.${empCode},emp_id.ilike.${unpadded},emp_id.ilike.${padded}`)
            .maybeSingle();

          if (bc?.location) {
            setSelectedLocation(bc.location);
          }
        }
      } catch (err) {
        console.warn("Auto-fetch employee location notice:", err);
      }
    }
    fetchLoggedInUserLocation();
  }, []);

  // Load all DB employees across the 4 tables
  const {
    data: dbEmployeesMap,
    isLoading: isEmployeesLoading,
    refetch: refetchDbEmployees,
  } = useDatabaseEmployees();

  // Load registered faces list
  const {
    data: registeredFaces = [],
    isLoading: isFacesLoading,
    refetch: refetchRegisteredFaces,
  } = useQuery({
    queryKey: ["face_registrations_list"],
    queryFn: fetchAllFaceRegistrations,
  });

  // Real-time synchronization when HR toggles active/inactive in Employee / Workforce page or Face Access
  useEffect(() => {
    const handleStatusUpdate = () => {
      refetchDbEmployees();
      refetchRegisteredFaces();
    };
    window.addEventListener("hr_status_updated_event", handleStatusUpdate);
    window.addEventListener("vme_reactivations_updated", handleStatusUpdate);
    window.addEventListener("face_profile_status_updated_event", handleStatusUpdate);
    return () => {
      window.removeEventListener("hr_status_updated_event", handleStatusUpdate);
      window.removeEventListener("vme_reactivations_updated", handleStatusUpdate);
      window.removeEventListener("face_profile_status_updated_event", handleStatusUpdate);
    };
  }, [refetchDbEmployees, refetchRegisteredFaces]);

  // Helper to match employee location with support for KPR <-> Coimbatore alias
  const matchesLocation = (empLoc?: string | null, targetLoc?: string | null): boolean => {
    if (!targetLoc || targetLoc === "all") return true;
    const loc = (empLoc || "Factory").trim().toLowerCase();
    const target = targetLoc.trim().toLowerCase();

    if (loc === target) return true;

    // Coimbatore is known as KPR
    const isTargetCoimbatoreOrKpr = target.includes("coimbatore") || target.includes("kpr");
    const isEmpCoimbatoreOrKpr = loc.includes("coimbatore") || loc.includes("kpr");
    if (isTargetCoimbatoreOrKpr && isEmpCoimbatoreOrKpr) {
      return true;
    }

    // Substring or word matches (e.g. "KPR Site" or "KPR-Factory")
    if (loc.includes(target) || target.includes(loc)) {
      return true;
    }

    return false;
  };

  // Unique list of all employees filtered by selected location
  const employeeOptions = useMemo(() => {
    if (!dbEmployeesMap) return [];
    const list: DatabaseEmployee[] = [];
    const seenCodes = new Set<string>();

    dbEmployeesMap.forEach((emp) => {
      const code = emp.emp_id?.trim().toUpperCase();
      if (code && !seenCodes.has(code) && code !== "—") {
        const empLoc = (emp.location || emp.working_location || "Factory").trim();
        if (!matchesLocation(empLoc, selectedLocation)) {
          return;
        }
        seenCodes.add(code);
        list.push(emp);
      }
    });

    return list.sort((a, b) => a.emp_id.localeCompare(b.emp_id));
  }, [dbEmployeesMap, selectedLocation]);

  // Filtered dropdown options
  const filteredEmployees = useMemo(() => {
    if (!searchQuery.trim()) return employeeOptions.slice(0, 30);
    const q = searchQuery.toLowerCase().trim();
    return employeeOptions
      .filter(
        (emp) =>
          emp.emp_id.toLowerCase().includes(q) ||
          emp.name.toLowerCase().includes(q) ||
          (emp.department && emp.department.toLowerCase().includes(q))
      )
      .slice(0, 50);
  }, [employeeOptions, searchQuery]);

  // Set of registered codes for quick lookup
  const registeredCodeSet = useMemo(() => {
    return new Set(registeredFaces.map((f) => f.employee_code.trim().toUpperCase()));
  }, [registeredFaces]);

  // Filtered enrolled face profiles respecting primary vs active location resolution
  const filteredEnrolledFaces = useMemo(() => {
    return registeredFaces.filter((face) => {
      if (!selectedLocation || selectedLocation === "all") return true;
      const dbEmp = dbEmployeesMap ? getDatabaseEmployee(dbEmployeesMap, face.employee_code) : null;
      const primaryLoc =
        (dbEmp?.location && dbEmp.location !== "—" ? dbEmp.location : null) ||
        (dbEmp?.working_location && dbEmp.working_location !== "—" ? dbEmp.working_location : null) ||
        "Factory";
      const activeLoc = (face.location && face.location !== "—" ? face.location : null) || primaryLoc;

      // Rule: When primary and active location are same -> display under primary location card
      // When primary and active location are different -> display under active location card
      const effectiveLoc = primaryLoc.trim().toLowerCase() === activeLoc.trim().toLowerCase() ? primaryLoc : activeLoc;
      return matchesLocation(effectiveLoc, selectedLocation);
    });
  }, [registeredFaces, dbEmployeesMap, selectedLocation]);

  // Preload face models on mount
  useEffect(() => {
    let active = true;
    loadFaceApiModels()
      .then(() => {
        if (active) setModelReady(true);
      })
      .catch((err) => {
        if (active) {
          console.error("Model load error:", err);
          setModelLoadingError(err.message || "Failed to initialize face recognition models.");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const isCapturingRef = useRef(false);
  const duplicateRegisteredNameRef = useRef<string>("");
  const duplicateDismissedRef = useRef<boolean>(false);
  const recentFaceCountsRef = useRef<number[]>([]);

  const selectedEmpRef = useRef(selectedEmp);
  useEffect(() => {
    selectedEmpRef.current = selectedEmp;
  }, [selectedEmp]);

  const registeredFacesRef = useRef(registeredFaces);
  useEffect(() => {
    registeredFacesRef.current = registeredFaces;
  }, [registeredFaces]);


  // Real-time live face detection & alignment loop for Dynamic Green/Red Oval border & Auto-Capture
  useEffect(() => {
    if (!mounted || !modelReady || previewPhoto || !isCameraOn) {
      setFaceStatus((prev) => {
        const msg = !isCameraOn
          ? "Camera is turned off"
          : previewPhoto
            ? "Biometrics Extracted"
            : "Looking for face...";
        if (prev.count === 0 && !prev.isSingleFace && !prev.isAligned && prev.statusMessage === msg) {
          return prev;
        }
        return {
          count: 0,
          isSingleFace: false,
          isMultiple: false,
          isAligned: false,
          statusMessage: msg,
        };
      });
      return;
    }

    let intervalId: any;
    let isChecking = false;

    intervalId = setInterval(async () => {
      if (isChecking) return;
      if (webcamRef.current?.video && webcamRef.current.video.readyState === 4) {
        isChecking = true;
        try {
          const status = await detectFaceCountStatus(webcamRef.current.video);

          // Multi-frame smoothing
          recentFaceCountsRef.current = [...recentFaceCountsRef.current.slice(-3), status.count];
          const hasMultiple =
            status.count > 1 ||
            status.isMultiple ||
            (status.boxes && status.boxes.length > 1) ||
            recentFaceCountsRef.current.some((c) => c > 1);

          // If no face in frame, reset duplicate dismissed state so new person can scan
          if (status.count === 0 && !hasMultiple) {
            duplicateDismissedRef.current = false;
            setFaceStatus((prev) => {
              if (
                prev.count === status.count &&
                prev.isSingleFace === status.isSingleFace &&
                prev.isMultiple === status.isMultiple &&
                prev.isAligned === status.isAligned &&
                prev.statusMessage === status.statusMessage
              ) {
                return prev;
              }
              return status;
            });
            return;
          }

          if (hasMultiple) {
            const multiCount = Math.max(status.count, ...recentFaceCountsRef.current, 2);
            setFaceStatus({
              ...status,
              count: multiCount,
              isSingleFace: false,
              isMultiple: true,
              isAligned: false,
              statusMessage: `❌ Multiple Faces Detected (${multiCount} People)! Enrollment Blocked`,
            });
            const alertKey = `multiple_faces_reg_${multiCount}`;
            triggerCooldownAlert(alertKey, {
              toastMessage: `❌ Multiple faces detected (${multiCount} people)! Enrollment is strictly blocked. Only 1 person allowed in camera frame.`,
              toastType: "error",
              cooldownMs: 5000,
            });
            return;
          }

          if (status.isAligned && !previewPhoto) {
            const currentSelectedEmp = selectedEmpRef.current;
            const currentRegistered = registeredFacesRef.current;

            if (!currentSelectedEmp) {
              if (status.descriptor && currentRegistered.length > 0) {
                const duplicateMatch = findBestFaceMatch(status.descriptor, currentRegistered, 0.42);
                if (duplicateMatch) {
                  const matchedProfile = currentRegistered.find(
                    (p) => p.employee_code.trim().toUpperCase() === duplicateMatch.employee_code.trim().toUpperCase()
                  );
                  const enrolledName = matchedProfile?.employee_name || duplicateMatch.employee_code;
                  const nameText = matchedProfile
                    ? `${matchedProfile.employee_name} (${matchedProfile.employee_code})`
                    : duplicateMatch.employee_code;

                  setFaceStatus({
                    ...status,
                    isAligned: false,
                    statusMessage: `⚠️ Already Enrolled: ${enrolledName} (${duplicateMatch.employee_code})`,
                  });

                  triggerCooldownAlert(`duplicate_face_${duplicateMatch.employee_code}`, {
                    toastMessage: `❌ Duplicate Face: This face is already enrolled to ${nameText}.`,
                  });
                } else {
                  setFaceStatus({
                    ...status,
                    statusMessage: "⚠️ Select an employee above to auto-capture",
                  });
                }
              } else {
                setFaceStatus({
                  ...status,
                  statusMessage: "⚠️ Select an employee above to auto-capture",
                });
              }
            } else if (!isCapturingRef.current && status.descriptor && webcamRef.current?.video) {
              try {
                isCapturingRef.current = true;
                setIsCapturing(true);
                const duplicateMatch = findBestFaceMatch(status.descriptor, currentRegistered, 0.42);

                if (
                  duplicateMatch &&
                  duplicateMatch.employee_code.trim().toUpperCase() !== currentSelectedEmp.emp_id.trim().toUpperCase()
                ) {
                  const matchedProfile = currentRegistered.find(
                    (p) => p.employee_code.trim().toUpperCase() === duplicateMatch.employee_code.trim().toUpperCase()
                  );
                  const enrolledName = matchedProfile?.employee_name || duplicateMatch.employee_code;
                  const nameText = matchedProfile
                    ? `${matchedProfile.employee_name} (${matchedProfile.employee_code})`
                    : duplicateMatch.employee_code;

                  setFaceStatus({
                    ...status,
                    isAligned: false,
                    statusMessage: `⚠️ Already Enrolled to ${enrolledName} (${duplicateMatch.employee_code})`,
                  });

                  triggerCooldownAlert(`duplicate_face_${duplicateMatch.employee_code}`, {
                    toastMessage: `❌ Duplicate Face: This face is already enrolled to ${nameText}.`,
                  });
                } else {
                  // Face is NOT in face_registration table (unenrolled person) or belongs to selected employee -> Auto-Capture
                  const videoEl = webcamRef.current.video;
                  const strictResult = await extractSingleFaceDescriptorStrict(videoEl);
                  const finalDescriptor = strictResult.descriptor || status.descriptor;
                  const screenshot = webcamRef.current.getScreenshot();

                  setCapturedDescriptor(finalDescriptor);
                  setPreviewPhoto(screenshot);
                  setFaceStatus({
                    ...status,
                    isAligned: true,
                    statusMessage: `✓ Face Captured for ${currentSelectedEmp.name}`,
                  });
                  toast.success(
                    `Biometric portrait auto-captured for ${currentSelectedEmp.name}! Click "Save Face Registration" to confirm.`
                  );
                }
              } catch (e) {
                setFaceStatus(status);
              } finally {
                isCapturingRef.current = false;
                setIsCapturing(false);
              }
            } else {
              setFaceStatus(status);
            }
          } else {
            setFaceStatus((prev) => {
              if (
                prev.count === status.count &&
                prev.isSingleFace === status.isSingleFace &&
                prev.isMultiple === status.isMultiple &&
                prev.isAligned === status.isAligned &&
                prev.statusMessage === status.statusMessage
              ) {
                return prev;
              }
              return status;
            });
          }
        } catch (e) {
          // ignore
        } finally {
          isChecking = false;
        }
      }
    }, 140);

    return () => {
      clearInterval(intervalId);
    };
  }, [mounted, modelReady, previewPhoto, isCameraOn]);

  // Handle employee selection
  const handleSelectEmployee = (emp: DatabaseEmployee) => {
    setSelectedEmpCode(emp.emp_id);
    setSelectedEmp(emp);
    setSearchQuery(`${emp.emp_id} - ${emp.name}`);
    setPreviewPhoto(null);
    setCapturedDescriptor(null);
    duplicateRegisteredNameRef.current = "";
    duplicateDismissedRef.current = false;
  };

  // Save mutation
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!selectedEmp || !capturedDescriptor) {
        throw new Error("Missing employee details or face descriptor.");
      }

      // Re-verify against face_registration table in DB with 0.42 precision threshold
      const freshProfiles = await fetchAllFaceRegistrations();
      const duplicateMatch = findBestFaceMatch(capturedDescriptor, freshProfiles, 0.42);
      if (
        duplicateMatch &&
        duplicateMatch.employee_code.trim().toUpperCase() !== selectedEmp.emp_id.trim().toUpperCase()
      ) {
        const matchedProfile = freshProfiles.find(
          (p) => p.employee_code.trim().toUpperCase() === duplicateMatch.employee_code.trim().toUpperCase()
        );
        const enrolledName = matchedProfile?.employee_name || duplicateMatch.employee_code;
        const nameText = matchedProfile
          ? `${matchedProfile.employee_name} (${matchedProfile.employee_code})`
          : duplicateMatch.employee_code;

        triggerCooldownAlert(`duplicate_face_${duplicateMatch.employee_code}`, {
          toastMessage: `❌ Duplicate Face: The User is Already registered to ${nameText}.`,
        });

        throw new Error(`Duplicate Face: The User is Already registered to ${nameText}.`);
      }

      const initialLocation =
        selectedLocation && selectedLocation !== "all"
          ? selectedLocation
          : selectedEmp.location || selectedEmp.working_location || "Factory";

      const payload: FaceRegistrationRecord = {
        employee_code: selectedEmp.emp_id,
        employee_name: selectedEmp.name,
        employee_category: selectedEmp.sourceTable || "staff",
        location: initialLocation,
        face_descriptor: capturedDescriptor,
        photo_url: previewPhoto || undefined,
      };

      return await saveFaceRegistration(payload);
    },
    onSuccess: () => {
      toast.success(`Face registered successfully for ${selectedEmp?.name} (${selectedEmp?.emp_id})`);
      queryClient.invalidateQueries({ queryKey: ["face_registrations_list"] });
      setSelectedEmpCode("");
      setSelectedEmp(null);
      setSearchQuery("");
      setPreviewPhoto(null);
      setCapturedDescriptor(null);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to save face profile.");
    },
  });

  // Edit location mutation
  const updateLocationMutation = useMutation({
    mutationFn: async ({ employeeCode, location }: { employeeCode: string; location: string }) => {
      await updateFaceRegistrationLocation(employeeCode, location);
      return { employeeCode, location };
    },
    onSuccess: (data) => {
      toast.success(`Location updated to "${data.location || "Factory"}" for ${editingLocationProfile?.employee_name || data.employeeCode}`);
      queryClient.invalidateQueries({ queryKey: ["face_registrations_list"] });
      queryClient.invalidateQueries({ queryKey: ["face_registrations_active"] });
      setEditingLocationProfile(null);
      setEditLocationValue("");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to update location.");
    },
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: async (empCode: string) => {
      await deleteFaceRegistration(empCode);
    },
    onSuccess: () => {
      toast.success("Face registration removed.");
      queryClient.invalidateQueries({ queryKey: ["face_registrations_list"] });
      queryClient.invalidateQueries({ queryKey: ["face_registrations_active"] });
      setDeletingProfile(null);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to remove face registration.");
    },
  });

  // Toggle active status mutation (Instant 0ms update)
  const toggleStatusMutation = useMutation({
    mutationFn: async ({ employeeCode, isActive }: { employeeCode: string; isActive: boolean }) => {
      await updateFaceRegistrationStatus(employeeCode, isActive);
      return { employeeCode, isActive };
    },
    onMutate: async ({ employeeCode, isActive }) => {
      const clean = employeeCode.trim().toUpperCase();
      const unpadded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)) : clean;
      const padded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)).padStart(5, "0") : clean;

      setLocalStatusOverrides((prev) => ({
        ...prev,
        [clean]: isActive,
        [unpadded]: isActive,
        [padded]: isActive,
        [employeeCode]: isActive,
      }));

      queryClient.setQueryData<FaceRegistrationRecord[]>(["face_registrations_list"], (old) => {
        if (!old) return [];
        return old.map((item) => {
          const iClean = item.employee_code.trim().toUpperCase();
          const iUnpadded = !isNaN(Number(iClean)) ? String(parseInt(iClean, 10)) : iClean;
          const iPadded = !isNaN(Number(iClean)) ? String(parseInt(iClean, 10)).padStart(5, "0") : iClean;
          if (
            iClean === clean ||
            iUnpadded === unpadded ||
            iPadded === padded ||
            item.employee_code === employeeCode
          ) {
            return { ...item, is_active: isActive };
          }
          return item;
        });
      });
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["logged_in_user_face_registration"] });
      queryClient.invalidateQueries({ queryKey: ["face_registrations_active"] });
      if (data.isActive) {
        toast.success(`Face attendance access ENABLED for ${data.employeeCode}`);
      } else {
        toast.warning(`Face attendance access DISABLED for ${data.employeeCode}`);
      }
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to update employee access status.");
    },
  });

  const getCategoryBadgeColor = (cat?: string) => {
    switch (cat) {
      case "vme_management":
        return "bg-purple-100 text-purple-800 border-purple-300";
      case "vme_staff":
      case "staff":
        return "bg-blue-100 text-blue-800 border-blue-300";
      case "blue_collar_employees":
      case "blue_collar":
        return "bg-amber-100 text-amber-800 border-amber-300";
      case "subcontractor_labour":
        return "bg-emerald-100 text-emerald-800 border-emerald-300";
      default:
        return "bg-gray-100 text-gray-800 border-gray-300";
    }
  };

  return (
    <div className="space-y-4">
      {/* Model Loading Status Alert */}
      {!modelReady && !modelLoadingError && (
        <div className="flex items-center gap-3 p-3 bg-blue-50/80 border border-blue-200 text-blue-800 rounded-lg text-xs animate-pulse">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600 shrink-0" />
          <span>Loading AI Face Recognition Neural Models in browser... Please wait a few seconds.</span>
        </div>
      )}

      {modelLoadingError && (
        <div className="flex items-center gap-3 p-3 bg-red-50 border border-red-200 text-red-800 rounded-lg text-xs">
          <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
          <span>Error loading neural models: {modelLoadingError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Column: Registration Setup & Camera */}
        <div className="lg:col-span-7 space-y-4">
          <Card className="border-border shadow-sm">
            <CardHeader className="py-3 px-4 border-b border-border/60">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <ScanFace className="h-4 w-4 text-primary" />
                    One-Time Face Enrollment
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Select an employee by code to auto-populate their name, then capture their portrait.
                  </CardDescription>
                </div>
                {selectedEmp && (
                  <Badge variant="outline" className={`text-xs ${getCategoryBadgeColor(selectedEmp.sourceTable)}`}>
                    {selectedEmp.contractor || selectedEmp.sourceTable}
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="p-4 space-y-3.5">
              {/* Work Location Filter */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-primary" /> Work Location
                  </Label>
                  {selectedLocation && selectedLocation !== "all" && (
                    <span className="text-[11px] text-primary font-medium">
                      Filtering: {selectedLocation}
                    </span>
                  )}
                </div>
                <Select
                  value={selectedLocation}
                  onValueChange={(val) => {
                    setSelectedLocation(val);
                    if (selectedEmp) {
                      const empLoc = selectedEmp.location || selectedEmp.working_location || "Factory";
                      if (!matchesLocation(empLoc, val)) {
                        setSelectedEmp(null);
                        setSelectedEmpCode("");
                        setSearchQuery("");
                        setPreviewPhoto(null);
                        setCapturedDescriptor(null);
                      }
                    }
                  }}
                >
                  <SelectTrigger className="h-9 text-xs bg-background">
                    <SelectValue placeholder="All Locations" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Locations (Show All Employees)</SelectItem>
                    {locationsList.map((loc) => (
                      <SelectItem key={loc.code || loc.name} value={loc.name}>
                        {loc.name} {loc.code && loc.code !== loc.name ? `(${loc.code})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Search & Select Employee */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="emp-search" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Search & Select Employee Code
                  </Label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        refetchDbEmployees();
                        toast.success("Employee master status synced from database.");
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline transition-colors"
                      title="Sync active/inactive status from database"
                    >
                      <RefreshCw className={`h-3 w-3 ${isEmployeesLoading ? "animate-spin" : ""}`} />
                      <span>Sync Status</span>
                    </button>
                    <span className="text-muted-foreground text-[10px]">|</span>
                    <span className="text-[11px] text-muted-foreground">
                      <span className="font-semibold text-foreground">{registeredFaces.length}</span> Enrolled
                    </span>
                  </div>
                </div>
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="emp-search"
                    type="text"
                    placeholder="Type code (e.g. 00045) or employee name..."
                    value={searchQuery}
                    onFocus={() => refetchDbEmployees()}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9 text-sm h-9"
                  />
                </div>

                {/* Search suggestions dropdown list */}
                {searchQuery.trim() && !selectedEmp && (
                  <div className="max-h-52 overflow-y-auto border border-border rounded-md bg-popover shadow-md divide-y divide-border/60">
                    {filteredEmployees.length === 0 ? (
                      <div className="p-3 text-xs text-muted-foreground text-center">No employee found matching your search.</div>
                    ) : (
                      filteredEmployees.map((emp) => {
                        const isRegistered = registeredCodeSet.has(emp.emp_id.toUpperCase());
                        const effStatus = getEmployeeEffectiveStatus(emp.emp_id);
                        const isInactive = effStatus === "inactive" || (emp.status?.toLowerCase() === "inactive" && effStatus !== "active");
                        return (
                          <div
                            key={emp.emp_id}
                            onClick={() => {
                              if (isRegistered) {
                                toast.info(
                                  `⚠️ ${emp.name} (${emp.emp_id}) is already enrolled! To re-register, delete their existing profile from the Enrolled table below.`,
                                  { duration: 4000 }
                                );
                                return;
                              }
                              handleSelectEmployee(emp);
                            }}
                            className={`p-2.5 flex items-center justify-between transition-colors text-xs ${
                              isRegistered
                                ? "bg-muted/30 opacity-55 cursor-not-allowed select-none border-l-2 border-slate-400"
                                : "hover:bg-muted/70 cursor-pointer"
                            }`}
                            title={
                              isRegistered
                                ? `${emp.name} is already enrolled (Disabled)`
                                : isInactive
                                ? `${emp.name} is Inactive (Click to select for registration)`
                                : "Click to select for registration"
                            }
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className={`font-mono font-bold ${
                                  isRegistered
                                    ? "text-muted-foreground"
                                    : "text-primary"
                                }`}
                              >
                                {emp.emp_id}
                              </span>
                              <span className={`font-medium ${isRegistered ? "text-muted-foreground" : "text-foreground"}`}>
                                {emp.name}
                              </span>
                              <span className="text-muted-foreground text-[11px]">({emp.department})</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {isInactive ? (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] bg-rose-50 text-rose-700 border-rose-300 gap-1 font-medium dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800"
                                >
                                  <AlertCircle className="h-3 w-3 text-rose-600 shrink-0" />
                                  Inactive
                                </Badge>
                              ) : isRegistered ? (
                                <Badge
                                  variant="secondary"
                                  className="text-[10px] bg-slate-100 text-slate-700 border-slate-300 gap-1 font-semibold dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                                >
                                  <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                                  Enrolled (Disabled)
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] text-amber-700 border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800"
                                >
                                  Pending
                                </Badge>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              {/* Selected Employee Info Box */}
              {selectedEmp && (
                <div className="p-2.5 sm:p-3 bg-muted/40 rounded-lg border border-border space-y-1.5">
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="text-[11px] text-muted-foreground">Selected Employee</div>
                      <div className="font-bold text-xs sm:text-sm text-foreground flex items-center gap-1.5 sm:gap-2 truncate">
                        <span>{selectedEmp.name}</span>
                        <span className="font-mono font-semibold text-[10px] sm:text-xs text-primary px-1.5 py-0.2 bg-primary/10 rounded shrink-0">
                          {selectedEmp.emp_id}
                        </span>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSelectedEmp(null);
                        setSelectedEmpCode("");
                        setSearchQuery("");
                        setPreviewPhoto(null);
                        setCapturedDescriptor(null);
                      }}
                      className="text-xs text-muted-foreground h-7 px-2"
                    >
                      Change
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 gap-1.5 sm:gap-2 text-xs pt-1 border-t border-border/50 text-muted-foreground">
                    <div className="truncate">
                      <span className="font-medium text-foreground">Department:</span> {selectedEmp.department || "—"}
                    </div>
                    <div className="truncate">
                      <span className="font-medium text-foreground">Designation:</span> {selectedEmp.designation || "—"}
                    </div>
                    <div className="truncate">
                      <span className="font-medium text-foreground">Location:</span> {selectedEmp.location || selectedEmp.working_location || "Factory"}
                    </div>
                  </div>
                </div>
              )}

              {/* Live Camera Feed */}
              <div className="relative rounded-xl overflow-hidden bg-slate-950 flex flex-col border border-border shadow-inner">
                {/* Camera Top Control Bar */}
                <div className="bg-slate-900 border-b border-slate-800 px-3 sm:px-3.5 py-2 flex items-center justify-between text-xs text-white z-10">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${isCameraOn && !previewPhoto ? "bg-emerald-500 animate-pulse" : "bg-rose-500"}`} />
                    <span className="font-semibold text-xs tracking-wide truncate max-w-[160px] sm:max-w-none">
                      {previewPhoto ? "Biometric Portrait Preview" : isCameraOn ? "Camera Active (Live)" : "Camera Off (Paused)"}
                    </span>
                  </div>
                  {!previewPhoto && (
                    <Button
                      variant={isCameraOn ? "outline" : "default"}
                      size="sm"
                      onClick={() => setIsCameraOn((prev) => !prev)}
                      className={`h-7 text-xs font-semibold gap-1.5 px-2.5 sm:px-3 transition-all ${isCameraOn
                          ? "bg-slate-800 hover:bg-slate-700 text-rose-300 border-rose-500/30 hover:text-rose-200"
                          : "bg-emerald-600 hover:bg-emerald-700 text-white shadow"
                        }`}
                    >
                      {isCameraOn ? (
                        <>
                          <CameraOff className="h-3.5 w-3.5" /> <span className="hidden xs:inline">Turn Camera</span> Off
                        </>
                      ) : (
                        <>
                          <Camera className="h-3.5 w-3.5" /> <span className="hidden xs:inline">Turn Camera</span> On
                        </>
                      )}
                    </Button>
                  )}
                </div>

                <div className={`relative bg-slate-950 h-[360px] xs:h-[390px] sm:h-[430px] w-full flex items-center justify-center overflow-hidden transition-all duration-300 border-2 ${isCameraOn && !previewPhoto && faceStatus.isAligned
                    ? "border-emerald-500 shadow-[inset_0_0_24px_rgba(16,185,129,0.3)]"
                    : isCameraOn && !previewPhoto && faceStatus.isMultiple
                      ? "border-rose-500 shadow-[inset_0_0_24px_rgba(244,63,94,0.3)]"
                      : "border-slate-800"
                  }`}>
                  {previewPhoto ? (
                    <div className="relative w-full h-full">
                      <img src={previewPhoto} alt="Captured Face" className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-black/40 flex flex-col items-center justify-center text-white p-4 text-center">
                        <CheckCircle2 className="h-9 w-9 sm:h-10 sm:w-10 text-emerald-400 mb-1.5 drop-shadow-md" />
                        <span className="font-semibold text-xs sm:text-sm drop-shadow">Biometric Vector Generated</span>
                      </div>
                    </div>
                  ) : isCameraOn ? (
                    <>
                      {mounted ? (
                        <Webcam
                          ref={webcamRef}
                          audio={false}
                          mirrored={true}
                          screenshotFormat="image/jpeg"
                          videoConstraints={{
                            facingMode: "user",
                            width: { ideal: 1280 },
                            height: { ideal: 720 },
                          }}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="flex items-center justify-center text-xs text-muted-foreground">
                          <Loader2 className="h-4 w-4 animate-spin mr-2" /> Initializing camera...
                        </div>
                      )}

                      {/* Mobile Camera Glass Lens Reflection & Vignette Overlay */}
                      {isCameraOn && (
                        <>
                          <div className="absolute inset-0 pointer-events-none bg-gradient-to-tr from-black/25 via-transparent to-white/[0.08] mix-blend-screen z-[5]" />
                          <div className="absolute inset-0 pointer-events-none shadow-[inset_0_0_60px_rgba(0,0,0,0.45)] z-[5]" />
                        </>
                      )}

                      {/* Real-time Square-Edge Face Tracking Overlay */}
                      {isCameraOn && (
                        <SquareEdgeFaceTracker
                          boxes={faceStatus.boxes}
                          isAligned={faceStatus.isAligned}
                          isMultiple={faceStatus.isMultiple}
                          isCameraOn={isCameraOn}
                          employeeName={faceStatus.isMultiple ? undefined : selectedEmp?.name}
                          isCapturing={isCapturing}
                          mirrored={true}
                          statusMessage={faceStatus.statusMessage}
                        />
                      )}

                      {/* Bottom Dynamic Status Badge */}
                      <div className="absolute bottom-2.5 sm:bottom-3 left-0 right-0 flex justify-center pointer-events-none px-3 z-20">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 backdrop-blur-md text-white text-[11px] sm:text-xs rounded-full font-semibold transition-all duration-300 shadow-lg text-center max-w-[92%] ${faceStatus.isAligned
                              ? "bg-emerald-600/95 border border-emerald-400/70"
                              : faceStatus.isMultiple || faceStatus.statusMessage?.includes("Covered")
                                ? "bg-rose-600/95 border border-rose-400/70 animate-bounce"
                                : faceStatus.statusMessage?.includes("⚠️")
                                  ? "bg-amber-600/95 border border-amber-400/70"
                                  : "bg-slate-800/95 border border-slate-700"
                            }`}
                        >
                          {faceStatus.statusMessage || (faceStatus.isAligned ? "✓ Face Detected - Ready" : "✕ Looking for Face...")}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-col items-center justify-center text-center p-5 sm:p-6 space-y-2.5 text-slate-300">
                      <div className="p-3.5 sm:p-4 rounded-full bg-slate-900 border border-slate-800 text-slate-400">
                        <CameraOff className="h-8 w-8 sm:h-10 sm:w-10 text-slate-400" />
                      </div>
                      <div>
                        <h4 className="font-semibold text-white text-xs sm:text-sm">Camera is Turned Off</h4>
                        <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5 max-w-xs">Turn on the camera to capture the employee portrait.</p>
                      </div>
                      <Button
                        onClick={() => setIsCameraOn(true)}
                        size="sm"
                        className="bg-emerald-600 hover:bg-emerald-700 text-white h-8 text-xs font-semibold gap-1.5 shadow"
                      >
                        <Camera className="h-3.5 w-3.5" /> Turn Camera On
                      </Button>
                    </div>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col xs:flex-row gap-2 pt-1">
                {!previewPhoto ? (
                  <div className="w-full p-2.5 sm:p-3 bg-muted/40 rounded-lg border border-border flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-emerald-600 animate-pulse shrink-0" />
                      <span className="text-muted-foreground">
                        {selectedEmp ? (
                          <>
                            Align face in camera view &mdash; portrait will <strong className="text-foreground">auto-capture</strong> when ready.
                          </>
                        ) : (
                          <>Select an employee above to activate auto-capture.</>
                        )}
                      </span>
                    </div>
                    {isCapturing && (
                      <Badge className="bg-emerald-600 text-white gap-1 animate-pulse shrink-0 text-[10px]">
                        <Loader2 className="h-3 w-3 animate-spin" /> Auto-Capturing...
                      </Badge>
                    )}
                  </div>
                ) : (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setPreviewPhoto(null);
                        setCapturedDescriptor(null);
                      }}
                      className="gap-1.5 h-9 sm:h-10 text-xs sm:text-sm"
                    >
                      <RefreshCw className="h-4 w-4" /> Retake
                    </Button>
                    <Button
                      onClick={() => saveMutation.mutate()}
                      disabled={saveMutation.isPending}
                      className="flex-1 h-9 sm:h-10 gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs sm:text-sm"
                    >
                      {saveMutation.isPending ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" /> Saving Face Profile...
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-4 w-4" /> Save Face Registration
                        </>
                      )}
                    </Button>
                  </>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Currently Registered Employees */}
        <div className="lg:col-span-5 space-y-4">
          <Card className="border-border shadow-sm h-full flex flex-col">
            <CardHeader className="py-3 px-4 border-b border-border/60">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <UserCheck className="h-4 w-4 text-emerald-600" />
                    Enrolled Face Profiles
                  </CardTitle>
                  <CardDescription className="text-xs">
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      {filteredEnrolledFaces.filter((f) => {
                        const clean = f.employee_code.trim().toUpperCase();
                        const unpadded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)) : clean;
                        const padded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)).padStart(5, "0") : clean;
                        const override =
                          localStatusOverrides[clean] ??
                          localStatusOverrides[unpadded] ??
                          localStatusOverrides[padded] ??
                          localStatusOverrides[f.employee_code] ??
                          getFaceProfileEffectiveStatus(f.employee_code);
                        return override !== undefined ? override : (f.is_active !== false);
                      }).length} Active
                    </span>{" "}
                    / {filteredEnrolledFaces.length} {selectedLocation !== "all" ? `in ${selectedLocation}` : "Total Enrolled"}
                  </CardDescription>
                </div>
                <Button variant="ghost" size="icon" onClick={() => refetchRegisteredFaces()} className="h-7 w-7" title="Refresh Enrolled Faces">
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="flex-1 p-0 overflow-hidden flex flex-col">
              <div className="overflow-y-auto max-h-[520px] divide-y divide-border/60">
                {isFacesLoading ? (
                  <div className="p-8 text-center text-sm text-muted-foreground flex items-center justify-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" /> Loading enrolled faces...
                  </div>
                ) : filteredEnrolledFaces.length === 0 ? (
                  <div className="p-8 text-center text-sm text-muted-foreground">
                    {selectedLocation !== "all"
                      ? `No face profiles enrolled under ${selectedLocation} active card.`
                      : "No registered faces yet. Select an employee to begin enrollment."}
                  </div>
                ) : (
                  filteredEnrolledFaces.map((face) => {
                    const clean = face.employee_code.trim().toUpperCase();
                    const unpadded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)) : clean;
                    const padded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)).padStart(5, "0") : clean;
                    const override =
                      localStatusOverrides[clean] ??
                      localStatusOverrides[unpadded] ??
                      localStatusOverrides[padded] ??
                      localStatusOverrides[face.employee_code] ??
                      getFaceProfileEffectiveStatus(face.employee_code);

                    const isFaceActive = override !== undefined ? override : (face.is_active !== false);
                    return (
                      <div
                        key={face.employee_code}
                        className={`p-3 transition-colors flex items-center justify-between gap-3 ${
                          isFaceActive ? "hover:bg-muted/40" : "bg-rose-50/30 dark:bg-rose-950/10 opacity-75 hover:opacity-100"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-full overflow-hidden bg-muted shrink-0 border border-border relative">
                            {face.photo_url ? (
                              <img src={face.photo_url} alt={face.employee_name} className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-xs font-bold text-muted-foreground">
                                {face.employee_name.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            {!isFaceActive && (
                              <div className="absolute inset-0 bg-rose-950/50 flex items-center justify-center">
                                <CameraOff className="h-4 w-4 text-rose-300" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-foreground truncate flex items-center gap-1.5">
                              <span>{face.employee_name}</span>
                              {!isFaceActive && (
                                <Badge variant="secondary" className="text-[9px] px-1 py-0 bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-300">
                                  Disabled
                                </Badge>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
                              <span className="font-mono text-primary font-bold">{face.employee_code}</span>
                              <span>•</span>
                              <span className="capitalize">{face.employee_category || "Staff"}</span>
                              <span>•</span>
                              {(() => {
                                const dbEmp = dbEmployeesMap ? getDatabaseEmployee(dbEmployeesMap, face.employee_code) : null;
                                const primaryLoc =
                                  (dbEmp?.location && dbEmp.location !== "—" ? dbEmp.location : null) ||
                                  (dbEmp?.working_location && dbEmp.working_location !== "—" ? dbEmp.working_location : null) ||
                                  "—";
                                const activeLoc = (face.location && face.location !== "—" ? face.location : null) || primaryLoc;
                                const isSame = primaryLoc !== "—" && activeLoc !== "—" && primaryLoc.trim().toLowerCase() === activeLoc.trim().toLowerCase();

                                return isSame ? (
                                  <div className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300" title="Primary and Active locations are the same (Shows on Primary card)">
                                    <MapPin className="h-3 w-3 text-emerald-600 shrink-0" />
                                    <span className="text-[10px] uppercase font-semibold text-muted-foreground">Card:</span>
                                    <span className="font-semibold text-foreground">{primaryLoc}</span>
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center gap-1.5 flex-wrap">
                                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500" title="Primary Location (from Employee Master)">
                                      <span className="text-[10px] uppercase font-semibold text-muted-foreground">Primary:</span>
                                      <span className="font-medium text-foreground">{primaryLoc}</span>
                                    </span>
                                    <span className="text-muted-foreground/60 text-[10px]">➔</span>
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-1 py-0.2 rounded border border-emerald-200 dark:border-emerald-800" title="Active Punch Location (Shows on Active card)">
                                      <MapPin className="h-3 w-3 text-emerald-600 shrink-0" />
                                      <span className="text-[10px] uppercase font-semibold">Active Card:</span>
                                      <span>{activeLoc}</span>
                                    </span>
                                  </div>
                                );
                              })()}
                            </div>
                          </div>
                        </div>

                        {/* Action Column: Toggle Access + View & Delete */}
                        <div className="flex items-center gap-2 shrink-0">
                          {/* Toggle ON/OFF Switch */}
                          <div className="flex items-center gap-1.5 bg-background border border-border/80 rounded-md px-2 py-1 shadow-xs">
                            <span
                              className={`text-[10px] font-bold ${
                                isFaceActive ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              {isFaceActive ? "ON" : "OFF"}
                            </span>
                            <Switch
                              checked={isFaceActive}
                              onCheckedChange={(checked) => {
                                setLocalStatusOverrides((prev) => ({
                                  ...prev,
                                  [clean]: checked,
                                  [unpadded]: checked,
                                  [padded]: checked,
                                  [face.employee_code]: checked,
                                }));
                                toggleStatusMutation.mutate({
                                  employeeCode: face.employee_code,
                                  isActive: checked,
                                });
                              }}
                              title={
                                isFaceActive
                                  ? `Access is ON for ${face.employee_name}. Click to turn OFF (disables camera & attendance).`
                                  : `Access is OFF for ${face.employee_name}. Click to turn ON (enables camera & attendance).`
                              }
                              className="scale-90 data-[state=checked]:bg-emerald-600"
                            />
                          </div>

                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setViewingProfile(face)}
                            className="h-7 w-7 text-muted-foreground hover:text-primary hover:bg-primary/10"
                            title="View Profile"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              const dbEmp = dbEmployeesMap ? getDatabaseEmployee(dbEmployeesMap, face.employee_code) : null;
                              const currentLoc = (face.location && face.location !== "—" ? face.location : null) || (dbEmp?.location && dbEmp.location !== "—" ? dbEmp.location : null) || (dbEmp?.working_location && dbEmp.working_location !== "—" ? dbEmp.working_location : null) || "Factory";
                              setEditLocationValue(currentLoc);
                              setEditingLocationProfile(face);
                            }}
                            className="h-7 w-7 text-muted-foreground hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                            title="Edit Biometric Punch Location"
                          >
                            <Pencil className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeletingProfile(face)}
                            className="h-7 w-7 text-muted-foreground hover:text-red-600 hover:bg-red-50"
                            title="Delete Profile"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* View Enrolled Face Profile Modal */}
      {viewingProfile && (
        <Dialog open={!!viewingProfile} onOpenChange={(open) => !open && setViewingProfile(null)}>
          <DialogContent className="w-[95vw] sm:max-w-md max-h-[90vh] overflow-y-auto p-4 sm:p-6">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <ScanFace className="h-4 w-4 text-primary" />
                Enrolled Biometric Profile
              </DialogTitle>
              <DialogDescription className="text-xs">
                Stored face vector profile details
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 pt-2">
              <div className="flex items-center gap-3.5 p-3 bg-muted/40 rounded-lg border border-border">
                {viewingProfile.photo_url ? (
                  <img
                    src={viewingProfile.photo_url}
                    alt={viewingProfile.employee_name}
                    className="w-16 h-16 rounded-lg object-cover border border-border shadow-sm shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold text-lg shrink-0">
                    {viewingProfile.employee_name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="space-y-1">
                  <div className="font-bold text-base text-foreground">{viewingProfile.employee_name}</div>
                  <div className="flex items-center gap-2 text-xs flex-wrap">
                    <span className="font-mono font-bold text-primary">{viewingProfile.employee_code}</span>
                    <span>•</span>
                    <Badge variant="outline" className={`text-[10px] ${getCategoryBadgeColor(viewingProfile.employee_category)}`}>
                      {viewingProfile.employee_category || "Staff"}
                    </Badge>
                    <span>•</span>
                    {(() => {
                      const dbEmp = dbEmployeesMap ? getDatabaseEmployee(dbEmployeesMap, viewingProfile.employee_code) : null;
                      const primaryLoc =
                        (dbEmp?.location && dbEmp.location !== "—" ? dbEmp.location : null) ||
                        (dbEmp?.working_location && dbEmp.working_location !== "—" ? dbEmp.working_location : null) ||
                        "—";
                      const activeLoc = (viewingProfile.location && viewingProfile.location !== "—" ? viewingProfile.location : null) || primaryLoc;
                      return (
                        <div className="flex items-center gap-2 text-xs flex-wrap">
                          <span className="text-muted-foreground text-[11px]">
                            Primary: <span className="font-medium text-foreground">{primaryLoc}</span>
                          </span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                            <MapPin className="h-3 w-3" />
                            Active: {activeLoc}
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <div className="p-2.5 bg-muted/30 rounded border border-border/60">
                  <div className="text-muted-foreground text-[11px] mb-0.5">Enrolled Date</div>
                  <div className="font-mono font-semibold text-foreground">
                    {viewingProfile.created_at ? format(new Date(viewingProfile.created_at), "dd MMM yyyy, hh:mm a") : "—"}
                  </div>
                </div>

                <div className="p-2.5 bg-muted/30 rounded border border-border/60">
                  <div className="text-muted-foreground text-[11px] mb-0.5">Vector Status</div>
                  <div className="font-semibold text-emerald-700 flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5" /> 128-D Embedding
                  </div>
                </div>

                <div className="p-2.5 bg-muted/30 rounded border border-border/60">
                  <div className="text-muted-foreground text-[11px] mb-0.5">Access Status</div>
                  <div
                    className={`font-semibold flex items-center gap-1 ${
                      viewingProfile.is_active !== false
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {viewingProfile.is_active !== false ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> ON (Active)
                      </>
                    ) : (
                      <>
                        <CameraOff className="h-3.5 w-3.5 text-rose-600" /> OFF (Disabled)
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button variant="outline" size="sm" onClick={() => setViewingProfile(null)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Edit Biometric Location Modal */}
      {editingLocationProfile && (
        <Dialog open={!!editingLocationProfile} onOpenChange={(open) => !open && setEditingLocationProfile(null)}>
          <DialogContent className="w-[95vw] sm:max-w-md p-4 sm:p-6">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <MapPin className="h-4 w-4 text-emerald-600" />
                Edit Biometric Punch Location
              </DialogTitle>
              <DialogDescription className="text-xs">
                Change the assigned punch site for {editingLocationProfile.employee_name} ({editingLocationProfile.employee_code}). This updates the biometric attendance geofence without altering HR master records.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              {(() => {
                const dbEmp = dbEmployeesMap ? getDatabaseEmployee(dbEmployeesMap, editingLocationProfile.employee_code) : null;
                const primaryLoc =
                  (dbEmp?.location && dbEmp.location !== "—" ? dbEmp.location : null) ||
                  (dbEmp?.working_location && dbEmp.working_location !== "—" ? dbEmp.working_location : null) ||
                  "—";
                const currentActiveLoc = (editingLocationProfile.location && editingLocationProfile.location !== "—" ? editingLocationProfile.location : null) || primaryLoc;

                return (
                  <div className="p-3 bg-muted/40 rounded-lg border border-border space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-semibold text-foreground text-sm">{editingLocationProfile.employee_name}</div>
                        <div className="text-muted-foreground font-mono">{editingLocationProfile.employee_code}</div>
                      </div>
                      <Badge variant="outline" className={`text-[10px] ${getCategoryBadgeColor(editingLocationProfile.employee_category)}`}>
                        {editingLocationProfile.employee_category || "Staff"}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/60">
                      <div>
                        <div className="text-[10px] uppercase font-semibold text-muted-foreground">Primary Location (Master)</div>
                        <div className="font-medium text-foreground text-xs mt-0.5">{primaryLoc}</div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase font-semibold text-emerald-600 dark:text-emerald-400">Active Location</div>
                        <div className="font-semibold text-emerald-700 dark:text-emerald-300 text-xs mt-0.5 flex items-center gap-1">
                          <MapPin className="h-3 w-3 shrink-0" />
                          {currentActiveLoc}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Select Work Location <span className="text-red-500">*</span>
                </Label>
                <Select value={editLocationValue} onValueChange={setEditLocationValue}>
                  <SelectTrigger className="w-full text-xs sm:text-sm font-medium h-9">
                    <SelectValue placeholder="Select Location" />
                  </SelectTrigger>
                  <SelectContent>
                    {locationsList
                      .filter((loc) => loc.code && loc.code !== "CLEAR_SELECTION")
                      .map((loc) => (
                        <SelectItem key={loc.code} value={loc.name || loc.code}>
                          {loc.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter className="pt-2 flex flex-row gap-2 justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditingLocationProfile(null)}
                disabled={updateLocationMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-1.5"
                disabled={updateLocationMutation.isPending || !editLocationValue}
                onClick={() => {
                  updateLocationMutation.mutate({
                    employeeCode: editingLocationProfile.employee_code,
                    location: editLocationValue,
                  });
                }}
              >
                {updateLocationMutation.isPending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...
                  </>
                ) : (
                  <>Save Location</>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Delete Profile Alert Dialog */}
      {deletingProfile && (
        <AlertDialog open={!!deletingProfile} onOpenChange={(open) => !open && setDeletingProfile(null)}>
          <AlertDialogContent className="w-[95vw] sm:max-w-md p-4 sm:p-6">
            <AlertDialogHeader>
              <AlertDialogTitle>Delete Face Enrollment?</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to remove the registered face profile for{" "}
                <strong>{deletingProfile.employee_name}</strong> ({deletingProfile.employee_code})? The employee will not be able to mark attendance with face recognition until re-enrolled.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="flex-col sm:flex-row gap-2">
              <AlertDialogCancel onClick={() => setDeletingProfile(null)}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => deleteMutation.mutate(deletingProfile.employee_code)}
                className="bg-red-600 hover:bg-red-700 text-white"
              >
                {deleteMutation.isPending ? "Deleting..." : "Delete Face Profile"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}
